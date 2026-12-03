// Full document reads below are ONLY of invented data in a fixed isolated demo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const vm = require('node:vm');
const { ROOT, ENDPOINT, AT, VERSION, DELETE_FIELDS, planExpiredCleanup, cleanupSummary, emulatorCleanupTransport } = require('./legacy-link-cleanup.cjs');
const { createPublicLinkHandlers } = require('../../functions/services/publicLinks');
const base = `${ENDPOINT}/v1/${ROOT}`;
async function rest(path, method = 'GET', body) {
  const r = await fetch(base + path, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
  const data = await r.json();
  assert.equal(r.status, 200, 'Isolated synthetic REST operation failed');
  return data;
}
const str = stringValue => ({ stringValue });
const ts = timestampValue => ({ timestampValue });
const expired = '2000-01-01T00:00:00Z', future = '2099-01-01T00:00:00Z';
const token = letter => letter.repeat(20);
const transport = emulatorCleanupTransport();
test('real emulator: masked read, delete-if-present, expiry/ref preservation, no-op rerun, legacy rewrite and stale-precondition conflict', async () => {
  const seed = async (id, fields) => rest(`/public_links/${id}`, 'PATCH', { fields });
  const preserved = { expiresAt: ts(expired), status: str('active'), tenantId: str('tenant'), purchaseId: str('purchase'),
    accountId: str('account'), serviceId: str('service'), createdAt: ts(expired), customMetadata: str('KEEP') };
  await seed(token('E'), { ...preserved, token: str('FICTIONAL_TOKEN'), profileName: str('FICTIONAL_NAME'), profilePin: str('FICTIONAL_PIN'),
    credential: { mapValue: { fields: { email: str('fictional@example.invalid'), password: str('FICTIONAL_SECRET') } } } });
  await seed(token('A'), { ...preserved, expiresAt: ts(future), credential: str('ACTIVE_UNTOUCHED') });
  await seed(token('M'), { ...preserved, expiresAt: str('bad-date'), credential: str('INVALID_UNTOUCHED') });
  await seed(token('C'), { ...preserved, credential: str('CONFLICT_UNTOUCHED') });
  const snapshot = await transport.snapshot();
  assert.ok(!JSON.stringify(snapshot).includes('FICTIONAL_SECRET'));
  assert.ok(snapshot.documents.every(d => !Object.keys(d.fields).some(k => DELETE_FIELDS.includes(k))));
  const plan = planExpiredCleanup(snapshot);
  assert.equal(cleanupSummary(plan).plannedWrites, 2);
  // A concurrent producer extends this test document BEFORE commit. No auto retry.
  await seed(token('C'), { ...preserved, expiresAt: ts(future), credential: str('CONFLICT_UNTOUCHED') });
  assert.deepEqual(await transport.apply(plan), { applied: 1, conflicts: 1 });
  const cleaned = await rest(`/public_links/${token('E')}`);
  for (const field of DELETE_FIELDS) assert.ok(!Object.hasOwn(cleaned.fields, field));
  for (const [field, value] of Object.entries(preserved)) assert.deepEqual(cleaned.fields[field], value);
  assert.equal(cleaned.fields[VERSION].integerValue, '1');
  assert.ok(cleaned.fields[AT].timestampValue);
  const again = planExpiredCleanup(await transport.snapshot());
  assert.equal(cleanupSummary(again).plannedWrites, 0);
  assert.deepEqual(await transport.apply(again), { applied: 0, conflicts: 0 });
  assert.equal((await rest(`/public_links/${token('E')}`)).updateTime, cleaned.updateTime);
  assert.equal((await rest(`/public_links/${token('C')}`)).fields.credential.stringValue, 'CONFLICT_UNTOUCHED');
  assert.equal((await rest(`/public_links/${token('A')}`)).fields.credential.stringValue, 'ACTIVE_UNTOUCHED');
  assert.equal((await rest(`/public_links/${token('M')}`)).fields.credential.stringValue, 'INVALID_UNTOUCHED');
  // Legacy rewrite retaining the marker must not masquerade as already-clean.
  await rest(`/public_links/${token('E')}?updateMask.fieldPaths=credential`, 'PATCH', { fields: { credential: str('REINTRODUCED_SYNTHETIC') } });
  const rewritten = planExpiredCleanup(await transport.snapshot());
  assert.equal(cleanupSummary(rewritten).plannedWrites, 1);
  assert.deepEqual(await transport.apply(rewritten), { applied: 1, conflicts: 0 });
  assert.ok(!(await rest(`/public_links/${token('E')}`)).fields.credential);
});
test('real public resolver/handler: cleaned expired link stays generic not-found; fresh valid bearer needs no auth and is unchanged', async () => {
  await rest('/tenants/tenant', 'PATCH', { fields: { isActive: { booleanValue: true } } });
  await rest('/services/service', 'PATCH', { fields: { tenantId: str('tenant'), name: str('Synthetic service') } });
  const inventory = await rest('/services/service/accounts/account', 'PATCH', { fields: {
    status: str('sold'), soldTo: str('owner'), purchaseId: str('purchase'),
    credential: { mapValue: { fields: { email: str('assigned@example.invalid'),
      password: str('ASSIGNED-FIXTURE'), smtp: str('INVENTORY_UNTOUCHED') } } },
  } });
  await rest('/purchases/purchase', 'PATCH', { fields: {
    status: str('active'), tenantId: str('tenant'), serviceId: str('service'), accountId: str('account'), customerId: str('owner'),
  } });
  const fresh = await rest(`/public_links/${token('N')}`, 'PATCH', { fields: {
    status: str('active'), tenantId: str('tenant'), serviceId: str('service'), purchaseId: str('purchase'), accountId: str('account'),
    assignmentId: str('purchase'), accountIndex: { integerValue: '0' }, createdAt: ts(expired), expiresAt: ts(future),
  } });
  const decode = fields => Object.fromEntries(Object.entries(fields).map(([key, v]) => [key,
    v.stringValue ?? v.timestampValue ?? v.booleanValue ?? (v.mapValue ? decode(v.mapValue.fields)
      : v.integerValue ? Number(v.integerValue) : null)]));
  const ref = path => ({ doc: id => ref(`${path}/${id}`), collection: name => ref(`${path}/${name}`), get: async () => {
    const d = await rest(`/${path}`); return { exists: true, data: () => decode(d.fields) };
  } });
  const db = { collection: ref };
  const filename = require.resolve('../../functions/accounts');
  const mod = { exports: {} }, localRequire = createRequire(filename);
  vm.runInThisContext(`(function(require,module,exports){${readFileSync(filename, 'utf8')}\n})`, { filename })(name => {
    if (name === './config') return { db, createModuleLogger: () => ({}) };
    if (name === './services/notificationTriggers' || name === './auth') return {};
    return localRequire(name);
  }, mod, mod.exports);
  await assert.rejects(mod.exports.getPublicAccount({ token: token('E') }, {}), { code: 'not-found', message: 'Link no disponible' });
  const active = await mod.exports.getPublicAccount({ token: token('N') }, {});
  assert.equal(active.success, true); assert.equal(active.account.status, 'active');
  assert.deepEqual(active.account.credential, { email: 'assigned@example.invalid', password: 'ASSIGNED-FIXTURE' });
  assert.ok(!JSON.stringify(active).includes('INVENTORY_UNTOUCHED'));
  assert.deepEqual(await createPublicLinkHandlers(db).resolvePublicLink({ token: token('N') }), active.account);
  const plan = planExpiredCleanup(await transport.snapshot());
  assert.deepEqual(await transport.apply(plan), { applied: 0, conflicts: 0 });
  assert.deepEqual(await rest(`/public_links/${token('N')}`), fresh);
  assert.deepEqual(await rest('/services/service/accounts/account'), inventory);
});
