// Preparation ONLY. No production project, auth, environment or transport support.
const PROJECT = 'demo-ejstore-legacy-cleanup';
const ENDPOINT = 'http://127.0.0.1:8091';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
// Proven d0644bc7 automatic writer + deployed MisClientes writer. No wildcard.
const DELETE_FIELDS = Object.freeze(['token', 'credential', 'profilePin', 'profileName']);
const VERSION = 'legacyPayloadCleanupVersion', AT = 'legacyPayloadCleanupAt';
const READ_FIELDS = Object.freeze(['expiresAt', 'status', VERSION, AT]);
const MASK = Object.freeze([...DELETE_FIELDS, VERSION, AT]);
const fail = () => { throw new Error('CLEANUP_FAILED_CLOSED'); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function nanos(raw) {
  if (typeof raw !== 'string') return null;
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(raw);
  if (!match) return null;
  const ms = Date.parse(match[1] + '.000Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== match[1] + '.000Z') return null;
  return BigInt(ms) * 1000000n + BigInt((match[2] || '').padEnd(9, '0'));
}
function linkName(name) {
  return typeof name === 'string' && name.startsWith(`${ROOT}/public_links/`)
    && /^[A-Za-z0-9_-]{20,128}$/.test(name.slice(`${ROOT}/public_links/`.length));
}
function planExpiredCleanup({ project, readTime, documents, partial = false, cleanedVersions = new Map() }) {
  if (project !== PROJECT || nanos(readTime) === null || !Array.isArray(documents) || documents.length > 100 || partial) fail();
  const seen = new Set();
  const decisions = documents.map(doc => {
    if (!linkName(doc.name) || seen.has(doc.name) || nanos(doc.updateTime) === null
        || nanos(doc.updateTime) > nanos(readTime)) fail();
    seen.add(doc.name);
    const fields = doc.fields || {};
    if (Object.keys(fields).some(k => !READ_FIELDS.includes(k))) fail();
    for (const value of Object.values(fields)) {
      if (!value || typeof value !== 'object' || Object.keys(value).length !== 1
          || !Object.keys(value).every(k => ['timestampValue', 'stringValue', 'integerValue'].includes(k))) fail();
    }
    const expiry = nanos(fields.expiresAt?.timestampValue ?? fields.expiresAt?.stringValue);
    if (expiry === null) return { decision: 'review-invalid-expiry' };
    // Even status=expired alone is NOT proof of expiry; never derive/extend TTL.
    if (expiry > nanos(readTime)) return { decision: 'skip-not-expired' };
    if (fields[VERSION] && fields[VERSION].integerValue !== '1') return { decision: 'review-marker-version' };
    if (fields[AT] && nanos(fields[AT].timestampValue) === null) return { decision: 'review-marker-time' };
    // REQUEST_TIME is millisecond precision; it is NOT the document updateTime.
    // Only a commit receipt from this transport session proves the exact version.
    if (fields[VERSION]?.integerValue === '1' && cleanedVersions.get(doc.name) === doc.updateTime) {
      return { decision: 'already-clean-at-current-version' };
    }
    return { decision: 'delete-known-fields-if-present', write: {
      update: { name: doc.name, fields: { [VERSION]: { integerValue: '1' } } },
      updateMask: { fieldPaths: [...MASK] },
      updateTransforms: [{ fieldPath: AT, setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { updateTime: doc.updateTime },
    } };
  });
  return { project, decisions };
}
function cleanupSummary(plan) {
  if (plan.project !== PROJECT) fail();
  const counts = {};
  for (const row of plan.decisions) counts[row.decision] = (counts[row.decision] || 0) + 1;
  return { mode: 'SYNTHETIC_EMULATOR_ONLY', total: plan.decisions.length, counts,
    plannedWrites: plan.decisions.filter(row => row.write).length, deleteFields: DELETE_FIELDS,
    sensitiveFieldPresence: 'not-inspected', preservesExpiryAndReferences: true,
    productionApply: 'UNIMPLEMENTED' };
}
function assertCommit(body) {
  if (!body || !same(Object.keys(body), ['writes']) || !Array.isArray(body.writes) || body.writes.length !== 1) fail();
  const w = body.writes[0];
  if (!w || !same(Object.keys(w), ['update', 'updateMask', 'updateTransforms', 'currentDocument'])
      || !linkName(w.update?.name)
      || !same(w.update, { name: w.update.name, fields: { [VERSION]: { integerValue: '1' } } })
      || !same(w.updateMask, { fieldPaths: MASK })
      || !same(w.updateTransforms, [{ fieldPath: AT, setToServerValue: 'REQUEST_TIME' }])
      || nanos(w.currentDocument?.updateTime) === null
      || !same(w.currentDocument, { updateTime: w.currentDocument.updateTime })) fail();
}
function emulatorCleanupTransport(options = {}) {
  // No arbitrary endpoints, ports, projects, env, credentials or injected fetch.
  if (Object.keys(options).length) fail();
  const cleanedVersions = new Map(); // Never serialized; new process re-cleans conservatively.
  async function request(suffix, body) {
    const r = await fetch(`${ENDPOINT}/v1/${ROOT}:${suffix}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) {
      if (r.status === 409 || result.error?.status === 'FAILED_PRECONDITION' || result.error?.status === 'ABORTED') {
        throw new Error('CLEANUP_CONFLICT_REQUIRES_FRESH_REVIEW');
      }
      fail();
    }
    return result;
  }
  return {
    async snapshot() {
      const rows = await request('runQuery', { structuredQuery: {
        select: { fields: READ_FIELDS.map(fieldPath => ({ fieldPath })) },
        from: [{ collectionId: 'public_links' }],
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: 100,
      } });
      if (!Array.isArray(rows)) fail();
      const documents = rows.filter(r => r.document).map(r => r.document);
      const readTime = rows.find(r => r.readTime)?.readTime;
      return { project: PROJECT, readTime, documents, partial: documents.length >= 100, cleanedVersions: new Map(cleanedVersions) };
    },
    async apply(plan) {
      if (plan.project !== PROJECT) fail();
      const report = { applied: 0, conflicts: 0 };
      for (const row of plan.decisions) {
        if (!row.write) continue;
        const body = { writes: [row.write] };
        assertCommit(body);
        try {
          const result = await request('commit', body);
          const version = result.writeResults?.[0]?.updateTime;
          if (nanos(version) === null) fail();
          cleanedVersions.set(row.write.update.name, version); report.applied++;
        }
        catch (e) {
          if (e.message !== 'CLEANUP_CONFLICT_REQUIRES_FRESH_REVIEW') throw new Error('CLEANUP_FAILED_CLOSED');
          report.conflicts++;
        }
      }
      return report; // Never log response bodies, document names or transport errors.
    },
  };
}
module.exports = { PROJECT, ENDPOINT, ROOT, DELETE_FIELDS, READ_FIELDS, VERSION, AT,
  nanos, planExpiredCleanup, cleanupSummary, assertCommit, emulatorCleanupTransport };
