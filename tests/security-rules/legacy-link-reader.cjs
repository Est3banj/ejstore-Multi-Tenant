// Authorized metadata READ adapter. No Admin SDK, ADC, dotenv or mutation paths.
// Only the returned aggregate is serializable; raw document names stay in memory.
const { planProjectedMetadata, auditSummary } = require('./legacy-link-plan.cjs');
const { validId } = require('../../functions/services/stockAvailability');
const PROJECT = 'ejstore-web';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const API = `https://firestore.googleapis.com/v1/${ROOT}`;
const PROJECT_URL = `https://firebase.googleapis.com/v1beta1/projects/${PROJECT}`;
const FIELDS = Object.freeze({
  public_links: Object.freeze(['tenantId', 'serviceId', 'purchaseId', 'accountId', 'profileId', 'assignmentId', 'accountIndex', 'resellerId', 'status', 'revoked', 'revokedAt', 'createdAt', 'expiresAt']),
  purchases: Object.freeze(['tenantId', 'serviceId', 'customerId', 'resellerId', 'status', 'accountId', 'profileId', 'createdAt', 'expiresAt', 'type']),
  tenants: Object.freeze(['isActive']),
  services: Object.freeze(['tenantId']),
  accounts: Object.freeze(['tenantId', 'status', 'soldTo', 'purchaseId', 'assignedAt', 'expiresAt']),
  profiles: Object.freeze(['tenantId', 'status', 'soldTo', 'purchaseId', 'assignedAt', 'expiresAt']),
});
const fail = code => { const e = new Error(code); e.auditCode = code; throw e; };
function normalizedTimestamp(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(raw)) return null;
  const iso = raw.includes('.') ? raw.replace(/\.(\d+)Z$/, (_, n) => `.${n.padEnd(3, '0').slice(0, 3)}Z`) : raw.replace(/Z$/, '.000Z');
  const n = Date.parse(iso);
  return Number.isFinite(n) && new Date(n).toISOString() === iso ? iso : null;
}
function kindOf(path) {
  const p = path.split('/');
  if (!p.every(validId)) return fail('INVALID_DOCUMENT_PATH');
  if (p.length === 2 && ['public_links', 'purchases', 'tenants', 'services'].includes(p[0])) return p[0];
  if (p[0] === 'services' && p[2] === 'accounts') {
    if (p.length === 4) return 'accounts';
    if (p.length === 6 && p[4] === 'profiles') return 'profiles';
  }
  return fail('INVALID_DOCUMENT_PATH');
}
function assertReadRequest({ url, method, body }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const keys = (obj, allowed) => obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).every(k => allowed.includes(k));
  if (url === PROJECT_URL && method === 'GET' && body === undefined) return;
  if (method !== 'POST') return fail('FORBIDDEN_OPERATION');
  if (url === `${API}:runQuery` && keys(body, ['structuredQuery', 'readTime'])) {
    const q = body.structuredQuery;
    if (!keys(q, ['select', 'from', 'orderBy', 'limit', 'startAt'])
        || !same(q.select, { fields: FIELDS.public_links.map(fieldPath => ({ fieldPath })) })
        || !same(q.from, [{ collectionId: 'public_links' }])
        || !same(q.orderBy, [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }])
        || !Number.isSafeInteger(q.limit) || q.limit < 1 || q.limit > 100) return fail('FORBIDDEN_OPERATION');
    if (body.readTime !== undefined && !normalizedTimestamp(body.readTime)) return fail('FORBIDDEN_OPERATION');
    if (q.startAt !== undefined) {
      const name = q.startAt?.values?.[0]?.referenceValue;
      if (typeof name !== 'string' || !name.startsWith(`${ROOT}/public_links/`)
          || kindOf(name.slice(ROOT.length + 1)) !== 'public_links'
          || !same(q.startAt, { values: [{ referenceValue: name }], before: false })) return fail('FORBIDDEN_OPERATION');
    }
    return;
  }
  if (url === `${API}:batchGet` && keys(body, ['documents', 'mask', 'readTime'])
      && Array.isArray(body.documents) && body.documents.length === 1 && normalizedTimestamp(body.readTime)) {
    const name = body.documents[0];
    if (typeof name !== 'string' || !name.startsWith(`${ROOT}/`)) return fail('FORBIDDEN_OPERATION');
    const kind = kindOf(name.slice(ROOT.length + 1));
    if (kind !== 'public_links' && same(body.mask, { fieldPaths: FIELDS[kind] })) return;
  }
  return fail('FORBIDDEN_OPERATION');
}
function decode(doc, kind) {
  if (!doc || typeof doc.name !== 'string' || !doc.name.startsWith(`${ROOT}/`)) return fail('INVALID_RESPONSE');
  const path = doc.name.slice(ROOT.length + 1);
  if (kindOf(path) !== kind) return fail('INVALID_RESPONSE');
  const data = {};
  for (const [key, value] of Object.entries(doc.fields || {})) {
    if (!FIELDS[kind].includes(key) || !value || Object.keys(value).length !== 1) return fail('UNSAFE_RESPONSE_FIELD');
    const [type] = Object.keys(value), raw = value[type];
    // Objects/arrays/references/bytes are never accepted, even on allowed keys.
    if (type === 'stringValue' && typeof raw === 'string') data[key] = raw;
    else if (type === 'booleanValue' && typeof raw === 'boolean') data[key] = raw;
    else if (type === 'nullValue' && raw === null) data[key] = null;
    else if (type === 'integerValue' && /^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw))) data[key] = Number(raw);
    else if (type === 'timestampValue' && normalizedTimestamp(raw)) {
      // REST Timestamp may carry micro/nanoseconds; normalize to planner millis.
      data[key] = normalizedTimestamp(raw);
    } else return fail('UNSAFE_RESPONSE_TYPE');
  }
  return { path, data };
}

function createReader({ request, maxRecords = 1000, pageSize = 50 }) {
  if (!Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 10000
      || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) return fail('INVALID_LIMIT');
  const metrics = { projectReads: 0, queryReads: 0, batchReads: 0, documentReads: 0, applicationWrites: 0 };
  let readTime, remaining = maxRecords;
  const documents = new Map();
  async function send(url, method, body) {
    // The adapter exposes NO arbitrary URL/method interface to database values.
    assertReadRequest({ url, method, body });
    let result;
    try { result = await request({ url, method, body }); }
    catch (error) {
      // Never pass transport errors (may contain Authorization, paths, payloads).
      if (/^HTTP_(401|403|404|429|500|502|503|504)$/.test(error?.auditCode)) return fail(error.auditCode);
      if (['CLI_REAUTH_REQUIRED', 'CLI_SESSION_MISSING'].includes(error?.auditCode)) return fail(error.auditCode);
      return fail('READ_TRANSPORT_FAILED');
    }
    return result;
  }
  async function lookup(path) {
    if (documents.has(path)) return documents.get(path);
    const kind = kindOf(path);
    if (kind === 'public_links') return fail('FORBIDDEN_LOOKUP');
    if (remaining <= 0) return fail('AUDIT_RECORD_CAP');
    remaining--; metrics.batchReads++; metrics.documentReads++;
    const rows = await send(`${API}:batchGet`, 'POST', {
      documents: [`${ROOT}/${path}`], mask: { fieldPaths: [...FIELDS[kind]] }, readTime,
    });
    if (!Array.isArray(rows) || rows.length !== 1) return fail('INVALID_RESPONSE');
    const row = rows[0];
    if (row.missing === `${ROOT}/${path}` && !row.found) { documents.set(path, null); return null; }
    if (row.found?.name !== `${ROOT}/${path}` || row.missing) return fail('INVALID_RESPONSE');
    const doc = decode(row.found, kind);
    documents.set(path, doc);
    return doc;
  }
  async function audit() {
    metrics.projectReads++;
    const project = await send(PROJECT_URL, 'GET');
    if (project?.projectId !== PROJECT) return fail('PROJECT_MISMATCH');
    const links = []; let cursor, complete = false;
    while (remaining > 0) {
      const limit = Math.min(pageSize, remaining);
      const structuredQuery = {
        select: { fields: FIELDS.public_links.map(fieldPath => ({ fieldPath })) },
        from: [{ collectionId: 'public_links' }],
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit,
      };
      if (cursor) structuredQuery.startAt = { values: [{ referenceValue: cursor }], before: false };
      metrics.queryReads++;
      const rows = await send(`${API}:runQuery`, 'POST', { structuredQuery, ...(readTime ? { readTime } : {}) });
      if (!Array.isArray(rows) || rows.length > limit + 1) return fail('INVALID_RESPONSE');
      if (!readTime) {
        readTime = rows.find(row => row.readTime)?.readTime;
        if (!normalizedTimestamp(readTime)) return fail('MISSING_SNAPSHOT_TIME');
      }
      let n = 0;
      for (const row of rows) {
        if (!row.document) continue;
        const doc = decode(row.document, 'public_links');
        if (cursor && row.document.name <= cursor) return fail('INVALID_PAGINATION');
        cursor = row.document.name;
        links.push({ id: doc.path.slice('public_links/'.length), data: doc.data }); n++;
      }
      if (n > limit) return fail('INVALID_RESPONSE');
      remaining -= n; metrics.documentReads += n;
      if (n < limit) { complete = true; break; }
    }
    // Read exact purchase references first, then their exact resource paths.
    // No inventory scans, email matching, array projection, or inferred bulk IDs.
    let joined = 0, capReached = false;
    const evidence = { missingExpiry: 0, missingPurchaseReference: 0, bulkPurchases: 0,
      bulkScalarReceiptMatches: 0, unverifiedCreationTime: 0 };
    for (const link of links) {
      const l = link.data;
      if (l.expiresAt == null) evidence.missingExpiry++;
      if (l.createdAt != null) evidence.unverifiedCreationTime++;
      if (!validId(l.purchaseId)) { evidence.missingPurchaseReference++; joined++; continue; }
      try {
        const purchase = await lookup(`purchases/${l.purchaseId}`);
        if (purchase) {
          const p = purchase.data;
          if (p.type === 'bulk') evidence.bulkPurchases++;
          if (validId(p.tenantId)) await lookup(`tenants/${p.tenantId}`);
          if (validId(p.serviceId)) {
            await lookup(`services/${p.serviceId}`);
            const accountId = p.type === 'bulk' ? l.accountId : p.accountId;
            const profileId = p.type === 'bulk' ? l.profileId : p.profileId;
            if (validId(accountId)) {
              const accountPath = `services/${p.serviceId}/accounts/${accountId}`;
              const account = await lookup(accountPath);
              const assignment = validId(profileId) ? await lookup(`${accountPath}/profiles/${profileId}`) : account;
              if (p.type === 'bulk' && assignment?.data.status === 'sold' && validId(l.assignmentId)
                  && assignment.data.purchaseId === l.assignmentId && assignment.data.soldTo === p.customerId) evidence.bulkScalarReceiptMatches++;
            }
          }
        }
        joined++;
      } catch (error) {
        if (error.auditCode !== 'AUDIT_RECORD_CAP') throw error;
        capReached = true; break;
      }
    }
    // Only fully joined links enter the planner. Missing due to caps is NOT orphan.
    const plan = planProjectedMetadata({ project: PROJECT, now: Date.parse(readTime),
      links: links.slice(0, joined), documents: [...documents.values()].filter(Boolean) });
    const summary = auditSummary(plan);
    return { version: 1, mode: 'AUTHORIZED_PRODUCTION_METADATA_READ_ONLY', project: PROJECT,
      asOf: readTime, observedAt: new Date().toISOString(), partial: !complete || capReached,
      snapshot: 'shared-firestore-readTime', linksRead: links.length, linksClassified: joined,
      unclassified: links.length - joined, counts: summary.counts, reasons: summary.reasons,
      tenants: summary.tenants, evidence, limits: { maxRecords, pageSize }, metrics: { ...metrics },
      contract: 'NO_MIGRATION_OR_ROLLOUT_AUTHORIZED', sensitiveFieldPresence: 'not-inspected' };
  }
  return { audit, metrics };
}
module.exports = { createReader, decode, kindOf, assertReadRequest, FIELDS, PROJECT, ROOT, API, PROJECT_URL };
