const { createHash } = require('node:crypto');
const { validId } = require('../../functions/services/stockAvailability');
const { projectMetadata } = require('./legacy-link-metadata.cjs');

const TTL = 30 * 86400000;
const classes = ['already-safe', 'repairable', 'expired', 'revoked-or-invalidated', 'manual-review', 'orphan'];
const digest = (project, value) => createHash('sha256').update(JSON.stringify([project, value])).digest('hex');
// Strict ISO calendar validation: Date.parse normalizes invalid dates like Feb 30.
function millis(value) {
  try {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : NaN;
    if (typeof value?.toMillis === 'function') {
      const n = value.toMillis();
      return Number.isSafeInteger(n) && Math.abs(n) <= 8640000000000000 ? n : NaN;
    }
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
    const n = Date.parse(value);
    return Number.isFinite(n) && new Date(n).toISOString() === value.replace(/Z$/, value.includes('.') ? 'Z' : '.000Z') ? n : NaN;
  } catch { return NaN; }
}

// Pure, bounded input. The caller must supply an authorized, complete metadata
// snapshot; no network, clock fallback, writes, inventory search or email matching.
function planLegacyLinks(input) {
  if (!/^demo-[a-z0-9-]+$/.test(input.project)) throw new Error('INVALID_LOCAL_METADATA_INPUT');
  return planMetadata(input);
}

// Separate, explicit entry for the metadata-only reader. No SDK or credentials.
function planProjectedMetadata(input) {
  if (input.project !== 'ejstore-web') throw new Error('INVALID_AUDIT_PROJECT');
  return planMetadata(input, true);
}

function planMetadata(input, projectedOnly = false) {
  if (!Number.isFinite(input.now)
      || !Array.isArray(input.links) || !Array.isArray(input.documents)
      || input.links.length > 10000 || input.documents.length > 100000) throw new Error('INVALID_LOCAL_METADATA_INPUT');
  const docs = new Map(), duplicates = new Set();
  for (const doc of input.documents) {
    if (docs.has(doc.path)) duplicates.add(doc.path);
    docs.set(doc.path, projectMetadata(doc.path, doc.data));
  }
  const linkIds = new Set(), duplicateLinks = new Set();
  for (const link of input.links) {
    if (linkIds.has(link.id)) duplicateLinks.add(link.id);
    linkIds.add(link.id);
  }
  const results = input.links.map(source => {
    const link = projectMetadata('public_links/metadata', source.data);
    const base = { link: digest(input.project, source.id), tenant: validId(link.tenantId) ? digest(input.project, link.tenantId) : 'unknown' };
    const done = (classification, reason, extra = {}) => ({ ...base, classification, reason, ...extra });
    if (typeof source.id !== 'string' || !/^[A-Za-z0-9_-]{20,128}$/.test(source.id)) return done('manual-review', 'INVALID_CAPABILITY_ID');
    if (duplicateLinks.has(source.id)) return done('manual-review', 'DUPLICATE_LINK_ID');
    if (link.revoked === true || link.revokedAt != null || ['revoked', 'inactive', 'invalidated'].includes(link.status)) return done('revoked-or-invalidated', 'LINK_REVOKED');
    if (link.status === 'expired') return done('expired', 'LINK_EXPIRED');
    if (link.status !== 'active') return done('manual-review', 'UNKNOWN_LINK_STATUS');
    let expiry = millis(link.expiresAt), derivedExpiry = false;
    if (!Number.isFinite(expiry)) {
      if (link.expiresAt != null) return done('manual-review', 'MALFORMED_EXPIRY');
      const created = millis(link.createdAt);
      if (source.provenance?.createdAt !== 'verified-server-timestamp' || !Number.isFinite(created) || created > input.now) return done('manual-review', 'UNTRUSTED_CREATION_TIME');
      expiry = created + TTL;
      if (!Number.isFinite(millis(new Date(expiry)))) return done('manual-review', 'MALFORMED_EXPIRY');
      derivedExpiry = true;
    }
    if (expiry <= input.now) return done('expired', derivedExpiry ? 'CANONICAL_TTL_EXPIRED' : 'LINK_EXPIRED');
    for (const key of ['tenantId', 'serviceId', 'purchaseId', 'accountId', 'profileId', 'assignmentId', 'resellerId']) {
      if (link[key] != null && link[key] !== '' && !validId(link[key])) return done('manual-review', 'INVALID_REFERENCE');
    }
    if (!validId(link.purchaseId)) return done('manual-review', 'MISSING_PURCHASE_REFERENCE');
    const purchasePath = `purchases/${link.purchaseId}`;
    if (duplicates.has(purchasePath)) return done('manual-review', 'DUPLICATE_METADATA_PATH');
    const purchase = docs.get(purchasePath);
    if (!purchase) return done('orphan', 'PURCHASE_NOT_IN_SNAPSHOT');
    if (purchase.status !== 'active') return done('revoked-or-invalidated', 'PURCHASE_INACTIVE');
    if (![purchase.tenantId, purchase.serviceId, purchase.customerId].every(validId)
        || (purchase.resellerId != null && !validId(purchase.resellerId))) return done('manual-review', 'INCOMPLETE_PURCHASE_SCOPE');
    base.tenant = digest(input.project, purchase.tenantId);
    if (link.tenantId != null && link.tenantId !== purchase.tenantId || link.serviceId != null && link.serviceId !== purchase.serviceId
        || link.resellerId != null && link.resellerId !== purchase.resellerId) return done('manual-review', 'SCOPE_MISMATCH');
    const bulk = Array.isArray(purchase.profiles) && purchase.profiles.length > 0;
    // The remote reader MUST NOT download mixed credential-bearing arrays.
    // Scalar receipts cannot prove a historical bulk row/index on their own.
    if (projectedOnly && purchase.type === 'bulk' && !bulk) return done('manual-review', 'BULK_ASSIGNMENT_NOT_PROJECTED');
    const rows = bulk ? purchase.profiles : [purchase];
    // A historical deduplicated accountIndex is not proof. Require a stable
    // account/profile/receipt selector for bulk, then demand exactly one match.
    const selectors = ['accountId', 'profileId', 'assignmentId'].filter(key => validId(link[key]));
    const legacyAlias = source.provenance?.format === 'legacy-auto-v1';
    const matches = rows.map((row, index) => ({ row, index, assignmentId: bulk ? row.assignmentId : link.purchaseId }))
      .filter(({ row, assignmentId }) => selectors.every(key => {
        if (key === 'assignmentId') return link[key] === assignmentId;
        if (key === 'accountId' && legacyAlias && link.accountId === row.profileId) return true;
        return link[key] === row[key];
      }));
    if (bulk && selectors.length === 0 || matches.length > 1) return done('manual-review', 'AMBIGUOUS_ASSIGNMENT');
    if (matches.length === 0) return done('manual-review', 'INCONSISTENT_ASSIGNMENT');
    const { row, index, assignmentId } = matches[0];
    if (!validId(row.accountId) || row.profileId != null && !validId(row.profileId) || !validId(assignmentId)) return done('manual-review', 'INCOMPLETE_ASSIGNMENT_REFERENCE');
    if (bulk && rows.filter(candidate => candidate.assignmentId === assignmentId).length !== 1) return done('manual-review', 'AMBIGUOUS_RECEIPT');
    if (link.accountIndex != null && (!Number.isSafeInteger(link.accountIndex) || link.accountIndex !== index)) return done('manual-review', 'INDEX_MISMATCH');
    const tenantPath = `tenants/${purchase.tenantId}`, servicePath = `services/${purchase.serviceId}`;
    const accountPath = `${servicePath}/accounts/${row.accountId}`;
    const assignmentPath = row.profileId ? `${accountPath}/profiles/${row.profileId}` : accountPath;
    const paths = [...new Set([tenantPath, servicePath, accountPath, assignmentPath])];
    if (paths.some(path => duplicates.has(path))) return done('manual-review', 'DUPLICATE_METADATA_PATH');
    if (paths.some(path => !docs.has(path))) return done('orphan', 'RESOURCE_NOT_IN_SNAPSHOT');
    const tenant = docs.get(tenantPath), service = docs.get(servicePath), account = docs.get(accountPath), assignment = docs.get(assignmentPath);
    if (tenant.isActive === false) return done('revoked-or-invalidated', 'TENANT_DISABLED');
    if (['revoked', 'inactive', 'invalidated', 'expired'].includes(account.status)) return done('revoked-or-invalidated', 'ACCOUNT_INVALIDATED');
    if (service.tenantId !== purchase.tenantId || [account, assignment].some(doc => doc.tenantId != null && doc.tenantId !== purchase.tenantId)) return done('manual-review', 'TENANT_MISMATCH');
    if (assignment.status !== 'sold' || assignment.soldTo !== purchase.customerId || assignment.purchaseId !== assignmentId) return done('revoked-or-invalidated', 'ASSIGNMENT_CHANGED');
    // Explicit purchase/assignment expiry is independent from capability TTL.
    for (const doc of [purchase, account, assignment]) {
      if (doc.expiresAt != null) {
        if (!Number.isFinite(millis(doc.expiresAt))) return done('manual-review', 'MALFORMED_PARENT_EXPIRY');
        if (millis(doc.expiresAt) <= input.now) return done('revoked-or-invalidated', 'PARENT_EXPIRED');
      }
    }
    const canonical = { tenantId: purchase.tenantId, serviceId: purchase.serviceId, purchaseId: link.purchaseId,
      accountId: row.accountId, profileId: row.profileId || null, assignmentId, accountIndex: index, resellerId: purchase.resellerId || null };
    const patch = {}, provenance = {};
    for (const [key, value] of Object.entries(canonical)) {
      if (link[key] !== value) {
        patch[key] = value;
        provenance[key] = { path: purchasePath, field: bulk && ['accountId', 'profileId', 'assignmentId', 'accountIndex'].includes(key) ? `profiles[${index}]` : key, verifiedBy: assignmentPath };
      }
    }
    if (derivedExpiry) { patch.expiresAt = new Date(expiry).toISOString(); provenance.expiresAt = { field: 'createdAt', policy: 'verified-creation-plus-30d-v1' }; }
    return done(Object.keys(patch).length ? 'repairable' : 'already-safe', Object.keys(patch).length ? 'UNIQUE_ASSIGNMENT_PROOF' : 'REFERENCES_VERIFIED', {
      patch, provenance,
      // Presence cannot be determined without reading secrets. A FUTURE approved
      // apply must unconditionally delete known legacy fields, including on safe refs.
      removeLegacySecretsOnApply: ['token', 'credential', 'credentials', 'profilePin', 'pin', 'password', 'email', 'profileName'],
      sensitiveFieldPresence: 'not-inspected',
    });
  }).sort((a, b) => a.link.localeCompare(b.link));
  return { version: 1, project: input.project, asOf: new Date(input.now).toISOString(), results };
}

// Only this allowlisted view may be logged/serialized. Internal patches contain
// reference IDs and are intentionally not a deployable migration manifest.
function auditSummary(plan) {
  const counts = Object.fromEntries(classes.map(key => [key, 0])), reasons = {}, tenants = {};
  const records = plan.results.map(row => {
    counts[row.classification]++;
    reasons[row.reason] = (reasons[row.reason] || 0) + 1;
    tenants[row.tenant] ??= Object.fromEntries(classes.map(key => [key, 0]));
    tenants[row.tenant][row.classification]++;
    return { link: row.link, tenant: row.tenant, classification: row.classification, reason: row.reason, patchFields: Object.keys(row.patch || {}).sort((a, b) => a < b ? -1 : a > b ? 1 : 0) };
  });
  return { version: plan.version, mode: 'LOCAL_SYNTHETIC_DRY_RUN', asOf: plan.asOf, total: records.length, counts, reasons, tenants, records, contract: 'STOP_PRODUCTION_METADATA_AND_ROLLOUT_PENDING' };
}
module.exports = { planLegacyLinks, planProjectedMetadata, auditSummary, millis, TTL };
