const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createReader, decode, kindOf, FIELDS, PROJECT_URL, API, ROOT } = require('./legacy-link-reader.cjs');
const { productionRequest, cachedSession, firebaseToolsRoot } = require('./legacy-links-read-only.cjs');
const { planLegacyLinks, planProjectedMetadata } = require('./legacy-link-plan.cjs');
const NOW = '2026-11-28T18:00:00.000Z';
const token = 'BEARER_SENTINEL_NEVER_EXPORT_123456';
const secret = 'SECRET_SENTINEL_NEVER_DOWNLOAD';
const value = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v };
const doc = (path, data) => ({ name: `${ROOT}/${path}`, fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)])) });
function fixture({ bulk = false, missingPurchase = false } = {}) {
  const links = [doc(`public_links/${token}`, { tenantId: 'tenant', serviceId: 'svc', purchaseId: 'purchase',
    accountId: 'acct', profileId: 'prof', assignmentId: bulk ? 'purchase_0' : 'purchase', accountIndex: 0,
    resellerId: null, status: 'active', expiresAt: '2026-12-20T00:00:00.000Z' })];
  const docs = new Map([
    ['purchases/purchase', { tenantId: 'tenant', serviceId: 'svc', customerId: 'owner-internal',
      status: 'active', accountId: 'acct', profileId: 'prof', ...(bulk ? { type: 'bulk' } : {}) }],
    ['tenants/tenant', { isActive: true }], ['services/svc', { tenantId: 'tenant' }],
    ['services/svc/accounts/acct', { tenantId: 'tenant', status: 'active' }],
    ['services/svc/accounts/acct/profiles/prof', { status: 'sold', soldTo: 'owner-internal', purchaseId: bulk ? 'purchase_0' : 'purchase' }],
  ]);
  if (missingPurchase) docs.delete('purchases/purchase');
  const calls = [];
  const request = async call => {
    calls.push(call);
    if (call.url === PROJECT_URL) { assert.equal(call.method, 'GET'); return { projectId: 'ejstore-web' }; }
    assert.equal(call.method, 'POST');
    if (call.url === `${API}:runQuery`) {
      const q = call.body.structuredQuery;
      assert.deepEqual(q.select.fields, FIELDS.public_links.map(fieldPath => ({ fieldPath })));
      assert.deepEqual(q.orderBy, [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }]);
      assert.ok(q.limit <= 100);
      if (q.startAt) { assert.equal(call.body.readTime, NOW); return [{ readTime: NOW }]; }
      return links.length ? links.slice(0, q.limit).map(document => ({ document, readTime: NOW })) : [{ readTime: NOW }];
    }
    assert.equal(call.url, `${API}:batchGet`);
    assert.equal(call.body.readTime, NOW);
    const name = call.body.documents[0], path = name.slice(ROOT.length + 1), kind = kindOf(path);
    assert.deepEqual(call.body.mask.fieldPaths, FIELDS[kind]);
    // Simulate server projection before returning the document. A mixed profiles
    // array and credentials exist but MUST NEVER be selected, including children.
    const stored = { ...docs.get(path), profiles: [{ credential: secret, profilePin: secret }], credential: secret, email: secret, pin: secret };
    if (!docs.has(path)) return [{ missing: name, readTime: NOW }];
    const selected = Object.fromEntries(call.body.mask.fieldPaths.filter(k => Object.hasOwn(stored, k)).map(k => [k, stored[k]]));
    return [{ found: doc(path, selected), readTime: NOW }];
  };
  return { request, calls, links, docs };
}

test('exact server projection, unique scalar joins, shared snapshot and aggregate-only output', async () => {
  const f = fixture();
  const report = await createReader({ request: f.request, pageSize: 1 }).audit();
  assert.equal(report.partial, false); assert.equal(report.counts['already-safe'], 1);
  assert.equal(report.metrics.applicationWrites, 0); assert.equal(report.metrics.batchReads, 5);
  assert.equal(report.snapshot, 'shared-firestore-readTime');
  const output = JSON.stringify(report);
  for (const forbidden of [token, secret, 'owner-internal', 'public_links/', 'services/', 'tenantId', 'patch']) assert.ok(!output.includes(forbidden));
  assert.equal(report.asOf, NOW);
});
test('bulk scalar receipt is corroboration, never proof of an unread array row', async () => {
  const report = await createReader({ request: fixture({ bulk: true }).request }).audit();
  assert.equal(report.counts['manual-review'], 1);
  assert.equal(report.reasons.BULK_ASSIGNMENT_NOT_PROJECTED, 1);
  assert.equal(report.evidence.bulkScalarReceiptMatches, 1);
});
test('missing documents only become orphan after explicit masked missing response', async () => {
  const report = await createReader({ request: fixture({ missingPurchase: true }).request }).audit();
  assert.equal(report.counts.orphan, 1); assert.equal(report.partial, false);
});
test('read cap never turns unjoined links into false orphans', async () => {
  const report = await createReader({ request: fixture().request, maxRecords: 2 }).audit();
  assert.equal(report.partial, true); assert.equal(report.linksRead, 1);
  assert.equal(report.linksClassified, 0); assert.equal(report.unclassified, 1);
  assert.equal(report.counts.orphan, 0); assert.equal(report.metrics.documentReads, 2);
});
test('empty scan uses server time without inventing current dates', async () => {
  const f = fixture(); f.links.length = 0;
  const r = await createReader({ request: f.request }).audit();
  assert.equal(r.linksRead, 0); assert.equal(r.partial, false); assert.equal(r.asOf, NOW);
});
test('cursor pagination is strict and repeats fail closed', async () => {
  const f = fixture();
  const request = c => c.url === `${API}:runQuery` ? [{ document: f.links[0], readTime: NOW }] : f.request(c);
  await assert.rejects(createReader({ request, pageSize: 1 }).audit(), /INVALID_PAGINATION/);
});
test('unknown fields and nested scalar impostors fail closed without serialization', () => {
  assert.throws(() => decode(doc('purchases/p', { credential: secret }), 'purchases'), /UNSAFE_RESPONSE_FIELD/);
  const d = doc('purchases/p', {}); d.fields.accountId = { mapValue: { fields: { email: value(secret) } } };
  assert.throws(() => decode(d, 'purchases'), /UNSAFE_RESPONSE_TYPE/);
  for (const field of Object.values(FIELDS).flat()) assert.ok(!/profiles|credential|password|email|pin|name|\*/i.test(field));
});
test('wrong projects, namespaces, record limits and missing readTime are rejected', async () => {
  assert.throws(() => kindOf('users/p'), /INVALID_DOCUMENT_PATH/);
  assert.throws(() => kindOf('services/../accounts/p'), /INVALID_DOCUMENT_PATH/);
  assert.throws(() => decode({ name: 'projects/other/databases/(default)/documents/purchases/p' }, 'purchases'), /INVALID_RESPONSE/);
  assert.throws(() => createReader({ maxRecords: 10001 }), /INVALID_LIMIT/);
  assert.throws(() => createReader({ pageSize: 101 }), /INVALID_LIMIT/);
  await assert.rejects(createReader({ request: async () => ({ projectId: 'other' }) }).audit(), /PROJECT_MISMATCH/);
  await assert.rejects(createReader({ request: async c => c.url === PROJECT_URL ? { projectId: 'ejstore-web' } : [] }).audit(), /MISSING_SNAPSHOT_TIME/);
});
test('offline planner retains demo-only gate; explicit projected gate rejects other projects', () => {
  assert.throws(() => planLegacyLinks({ project: 'ejstore-web' }), /INVALID_LOCAL_METADATA_INPUT/);
  assert.throws(() => planProjectedMetadata({ project: 'other' }), /INVALID_AUDIT_PROJECT/);
});
test('malicious transport exceptions and HTTP errors never leak their payload', async () => {
  await assert.rejects(createReader({ request: async () => { throw new Error(secret + token); } }).audit(), e => e.message === 'READ_TRANSPORT_FAILED');
  const t = productionRequest({ session: { token: async () => secret }, fetchImpl: async () => { throw new Error(token); } });
  await assert.rejects(t.request({ url: PROJECT_URL, method: 'GET' }), e => e.message === 'READ_TRANSPORT_FAILED');
});
test('HTTP401 uses silent session refresh once; bearer and error body are never exported', async () => {
  let n = 0;
  const t = productionRequest({ session: { token: async () => 'old', refresh: async () => 'new' }, fetchImpl: async (url, opts) => {
    assert.equal(url, PROJECT_URL); assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization, n++ === 0 ? 'Bearer old' : 'Bearer new');
    return new Response(n === 1 ? token : JSON.stringify({ projectId: 'ejstore-web' }), { status: n === 1 ? 401 : 200 });
  } });
  await t.request({ url: PROJECT_URL, method: 'GET' });
  assert.deepEqual(t.metrics, { httpStatuses: { 200: 1, 401: 1 }, refreshAttempts: 1, projectConfirmed: true });
});
test('403 halts without scope escalation; 429 retries are bounded reads', async () => {
  const session = { token: async () => secret, refresh: async () => assert.fail('unexpected refresh') };
  const t = productionRequest({ session, fetchImpl: async () => new Response(token, { status: 403 }) });
  await assert.rejects(t.request({ url: PROJECT_URL, method: 'GET' }), /HTTP_403/);
  let n = 0;
  const q = productionRequest({ session, sleep: async () => {}, fetchImpl: async () => { n++; return new Response(token, { status: 429 }); } });
  await assert.rejects(q.request({ url: PROJECT_URL, method: 'GET' }), /HTTP_429/);
  assert.equal(n, 4);
});
test('CLI rejects implicit targets, mutations and extra flags before auth imports', () => {
  for (const args of [[], ['--project', 'other', '--read-only-audit'], ['--project', 'ejstore-web', '--read-only-audit', '--apply']]) {
    const r = spawnSync(process.execPath, [require.resolve('./legacy-links-read-only.cjs'), ...args], { encoding: 'utf8' });
    assert.equal(r.status, 1); assert.equal(r.stdout, '');
    assert.equal(r.stderr.trim(), 'EXPLICIT_TARGET_AND_READ_ONLY_AUDIT_REQUIRED');
  }
});
test('transport rejects arbitrary hosts and write verbs before obtaining credentials', async () => {
  const t = productionRequest({ session: { token: async () => assert.fail('auth touched') } });
  for (const c of [{ url: 'https://evil.invalid', method: 'GET' }, { url: `${API}:commit`, method: 'POST' }, { url: PROJECT_URL, method: 'DELETE' }]) {
    await assert.rejects(t.request(c), /FORBIDDEN_OPERATION/);
  }
});
test('official CLI executable resolves package root without loading auth', () => {
  const path = require('node:path');
  const { execFileSync } = require('node:child_process');
  const executable = execFileSync('/usr/bin/which', ['firebase'], { encoding: 'utf8' }).trim();
  assert.equal(require(path.join(firebaseToolsRoot(executable), 'package.json')).name, 'firebase-tools');
});
test('official refresh fallback never becomes a resource Bearer and auth errors stay sanitized', async () => {
  const account = { tokens: { refresh_token: secret, access_token: secret } };
  const session = cachedSession({ getAccessToken: async () => ({ access_token: secret }) }, account);
  await assert.rejects(session.token(), e => e.auditCode === 'CLI_REAUTH_REQUIRED' && !e.message.includes(secret));
  const broken = cachedSession({ getAccessToken: async () => { throw new Error(token); } }, account);
  await assert.rejects(broken.refresh(), e => e.auditCode === 'CLI_REAUTH_REQUIRED' && !e.message.includes(token));
  const request = async () => { throw Object.assign(new Error(secret), { auditCode: 'CLI_REAUTH_REQUIRED' }); };
  await assert.rejects(createReader({ request }).audit(), e => e.message === 'CLI_REAUTH_REQUIRED');
});
test('transport itself rejects omitted, wildcard, array-child and arbitrary projections before auth', async () => {
  const t = productionRequest({ session: { token: async () => assert.fail('auth touched') } });
  const goodQuery = { select: { fields: FIELDS.public_links.map(fieldPath => ({ fieldPath })) },
    from: [{ collectionId: 'public_links' }], orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: 50 };
  for (const field of [null, '*', 'profiles', 'profiles.profileId', 'credential', 'customerEmail']) {
    const q = structuredClone(goodQuery);
    if (field === null) delete q.select; else q.select.fields = [{ fieldPath: field }];
    await assert.rejects(t.request({ url: `${API}:runQuery`, method: 'POST', body: { structuredQuery: q } }), /FORBIDDEN_OPERATION/);
    await assert.rejects(t.request({ url: `${API}:batchGet`, method: 'POST', body: {
      documents: [`${ROOT}/purchases/p`], mask: field === null ? undefined : { fieldPaths: [field] }, readTime: NOW,
    } }), /FORBIDDEN_OPERATION/);
  }
  const q = structuredClone(goodQuery); q.from = [{ collectionId: 'users' }];
  await assert.rejects(t.request({ url: `${API}:runQuery`, method: 'POST', body: { structuredQuery: q } }), /FORBIDDEN_OPERATION/);
});
test('REST nanosecond timestamps normalize without accepting impossible calendar dates', () => {
  const d = doc('public_links/t', {});
  d.fields.expiresAt = { timestampValue: '2026-11-28T16:09:53.253317Z' };
  assert.equal(decode(d, 'public_links').data.expiresAt, '2026-11-28T16:09:53.253Z');
  d.fields.expiresAt.timestampValue = '2026-02-30T00:00:00Z';
  assert.throws(() => decode(d, 'public_links'), /UNSAFE_RESPONSE_TYPE/);
});
