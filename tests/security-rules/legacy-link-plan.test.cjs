const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { Timestamp } = require('firebase/firestore');
const { planLegacyLinks, auditSummary, millis, TTL } = require('./legacy-link-plan.cjs');
const { projectMetadata } = require('./legacy-link-metadata.cjs');
const { syntheticFixture } = require('./legacy-link-fixture.cjs');
const { createPublicLinkHandlers } = require('../../functions/services/publicLinks');

function one() { const f = syntheticFixture(); f.links = [f.links[0]]; return f; }
const classify = f => planLegacyLinks(f).results[0];
const doc = (f, path) => f.documents.find(d => d.path === path).data;
const purchase = f => doc(f, 'purchases/purchase-a');
const assignment = f => doc(f, 'services/service-a/accounts/account-a/profiles/profile-a');

test('synthetic batch covers all six classes, with deterministic per-tenant counts', () => {
  const f = syntheticFixture(), original = structuredClone(f);
  const a = auditSummary(planLegacyLinks(f));
  assert.deepEqual(a.counts, { 'already-safe': 1, repairable: 1, expired: 1, 'revoked-or-invalidated': 1, 'manual-review': 1, orphan: 1 });
  assert.deepEqual(a, auditSummary(planLegacyLinks(f)));
  assert.deepEqual(f, original);
  assert.equal(Object.values(a.tenants).reduce((sum, counts) => sum + Object.values(counts).reduce((a, b) => a + b, 0), 0), 6);
});

test('stable references need no metadata changes; secret presence remains unknown', () => {
  const result = classify(one());
  assert.equal(result.classification, 'already-safe'); assert.deepEqual(result.patch, {});
  assert.equal(result.sensitiveFieldPresence, 'not-inspected');
  assert.ok(result.removeLegacySecretsOnApply.includes('credential'));
});

test('unique legacy auto profile alias repairs parent only with explicit format provenance', () => {
  const f = one(); f.links[0].data.accountId = 'profile-a';
  assert.equal(classify(f).classification, 'manual-review');
  f.links[0].provenance = { format: 'legacy-auto-v1' };
  const result = classify(f);
  assert.equal(result.classification, 'repairable'); assert.equal(result.patch.accountId, 'account-a');
  assert.equal(result.provenance.accountId.path, 'purchases/purchase-a');
  assert.equal(result.provenance.accountId.verifiedBy, 'services/service-a/accounts/account-a/profiles/profile-a');
});

test('single purchase can prove missing refs; bulk index or shared parent alone cannot', () => {
  const f = one(), link = f.links[0].data;
  delete link.profileId; delete link.assignmentId;
  assert.equal(classify(f).reason, 'AMBIGUOUS_ASSIGNMENT');
  delete link.accountId;
  assert.equal(classify(f).reason, 'AMBIGUOUS_ASSIGNMENT');
  Object.assign(purchase(f), { accountId: 'account-a', profileId: 'profile-a' });
  delete purchase(f).profiles; assignment(f).purchaseId = 'purchase-a';
  assert.equal(classify(f).classification, 'repairable');
  assert.equal(classify(f).patch.assignmentId, 'purchase-a');
});

test('bulk receipt is not the purchase document ID and is never derived from array position', () => {
  const f = one(); delete f.links[0].data.assignmentId;
  assert.equal(classify(f).patch.assignmentId, 'receipt-7');
  purchase(f).profiles[0].assignmentId = undefined;
  assert.equal(classify(f).reason, 'INCOMPLETE_ASSIGNMENT_REFERENCE');
});

test('shared email cannot affect stable bulk profile identity; swapped indices fail closed', () => {
  const f = one();
  for (const row of purchase(f).profiles) Object.defineProperty(row, 'credential', { get() { throw new Error('NO SECRET ACCESS'); } });
  const link = f.links[0].data;
  link.profileId = 'profile-b'; link.assignmentId = 'receipt-19'; link.accountIndex = 1;
  assert.equal(classify(f).classification, 'already-safe');
  link.accountIndex = 0; assert.equal(classify(f).reason, 'INDEX_MISMATCH');
});

test('duplicate paths and receipt IDs fail closed, even with a matching profile', () => {
  const f = one(); f.documents.push({ path: 'purchases/purchase-a', data: { ...purchase(f) } });
  assert.equal(classify(f).reason, 'DUPLICATE_METADATA_PATH');
  f.documents.pop(); purchase(f).profiles[1].assignmentId = 'receipt-7';
  assert.equal(classify(f).reason, 'AMBIGUOUS_RECEIPT');
  f.links.push(f.links[0]); assert.equal(classify(f).reason, 'DUPLICATE_LINK_ID');
});

test('corrupt bulk rows and absent metadata do not abort classification or select another row', () => {
  const f = one(); purchase(f).profiles = [null, {}];
  assert.equal(classify(f).classification, 'manual-review');
  f.links[0].data = null;
  assert.equal(classify(f).reason, 'UNKNOWN_LINK_STATUS');
});

test('ISO/SDK Timestamp/Date expiry preserve original duration and reject exact boundary', () => {
  for (const make of [n => new Date(n), n => new Date(n).toISOString(), n => Timestamp.fromMillis(n)]) {
    const f = one(); f.links[0].data.expiresAt = make(f.now + 1);
    assert.equal(classify(f).classification, 'already-safe');
    assert.ok(!Object.hasOwn(classify(f).patch, 'expiresAt'));
    f.links[0].data.expiresAt = make(f.now);
    assert.equal(classify(f).classification, 'expired');
  }
});

test('only verified creation allows missing expiry; canonical 30d never resurrects old links', () => {
  const f = one(), link = f.links[0]; delete link.data.expiresAt;
  assert.equal(classify(f).reason, 'UNTRUSTED_CREATION_TIME');
  link.provenance = { createdAt: 'verified-server-timestamp' };
  assert.equal(classify(f).patch.expiresAt, new Date(millis(link.data.createdAt) + TTL).toISOString());
  link.data.createdAt = Timestamp.fromMillis(f.now - TTL);
  assert.equal(classify(f).reason, 'CANONICAL_TTL_EXPIRED');
  link.data.createdAt = new Date(f.now + 1); assert.equal(classify(f).classification, 'manual-review');
});

test('malformed times never fall back to now or to trusted createdAt', () => {
  for (const value of ['2026-02-30T00:00:00Z', '2026-11-28', '1', 1, {}, new Date(NaN), { toMillis() { throw Error('private'); } }]) {
    assert.ok(Number.isNaN(millis(value)));
    const f = one(); f.links[0].data.expiresAt = value;
    f.links[0].provenance = { createdAt: 'verified-server-timestamp' };
    assert.equal(classify(f).reason, 'MALFORMED_EXPIRY');
  }
});

test('reassigned, unavailable, revoked account, cancelled parent and disabled tenant never repair', () => {
  const mutations = [
    f => { assignment(f).soldTo = 'other'; }, f => { assignment(f).purchaseId = 'other'; },
    f => { assignment(f).status = 'available'; }, f => { purchase(f).status = 'revoked'; },
    f => { doc(f, 'tenants/tenant-a').isActive = false; },
    f => { doc(f, 'services/service-a/accounts/account-a').status = 'revoked'; },
  ];
  for (const mutate of mutations) { const f = one(); mutate(f); const r = classify(f); assert.equal(r.classification, 'revoked-or-invalidated'); assert.equal(r.patch, undefined); }
});

test('explicit parent expiry is separate from link TTL and no plan duration invents expiry', () => {
  const f = one(); purchase(f).durationDays = 1;
  assert.equal(classify(f).classification, 'already-safe');
  purchase(f).expiresAt = new Date(f.now);
  assert.equal(classify(f).reason, 'PARENT_EXPIRED');
  purchase(f).expiresAt = 'invalid'; assert.equal(classify(f).reason, 'MALFORMED_PARENT_EXPIRY');
});

test('path injection, cross-tenant and reseller mismatches have no repair patch', () => {
  for (const mutate of [
    f => { f.links[0].data.accountId = '../other'; },
    f => { f.links[0].data.tenantId = 'tenant-b'; },
    f => { f.links[0].data.resellerId = 'other'; },
    f => { doc(f, 'services/service-a').tenantId = 'tenant-b'; },
    f => { doc(f, 'services/service-a/accounts/account-a').tenantId = 'tenant-b'; },
    f => { purchase(f).profiles[0].accountId = 'x/y'; },
  ]) { const f = one(); mutate(f); assert.equal(classify(f).classification, 'manual-review'); assert.equal(classify(f).patch, undefined); }
});

test('missing purchase differs from missing reference; missing profile is orphan, no global lookup', () => {
  const f = one(); f.links[0].data.purchaseId = 'absent';
  assert.equal(classify(f).classification, 'orphan');
  delete f.links[0].data.purchaseId; assert.equal(classify(f).reason, 'MISSING_PURCHASE_REFERENCE');
  f.links[0].data.purchaseId = 'purchase-a'; f.documents.pop(); f.documents.pop();
  assert.equal(classify(f).reason, 'RESOURCE_NOT_IN_SNAPSHOT');
});

test('revoked flags override valid references and missing-expiry derivation', () => {
  for (const flags of [{ revoked: true }, { revokedAt: 'not-inspected' }, { status: 'inactive' }]) {
    const f = one(); Object.assign(f.links[0].data, flags); delete f.links[0].data.expiresAt;
    assert.equal(classify(f).reason, 'LINK_REVOKED');
  }
});

test('projection never evaluates credentials/PIN/email/name/token getters, including nested profiles', () => {
  const f = one();
  for (const data of [...f.documents.map(d => d.data), ...purchase(f).profiles, f.links[0].data]) {
    for (const field of ['credential', 'credentials', 'pin', 'profilePin', 'email', 'name', 'token']) {
      Object.defineProperty(data, field, { enumerable: true, get() { throw Error('SECRET_SENTINEL'); } });
    }
  }
  assert.equal(classify(f).classification, 'already-safe');
  assert.throws(() => projectMetadata('private_wompi/x', {}), /UNSUPPORTED_METADATA_PATH/);
});

test('audit output excludes tokens, URLs, raw reference IDs and synthetic secret sentinels', () => {
  const f = syntheticFixture(); f.links[1].data.credential = { email: 'SENTINEL@invalid', password: 'SECRET_SENTINEL' };
  const output = JSON.stringify(auditSummary(planLegacyLinks(f)));
  for (const value of [...f.links.map(l => l.id), 'tenant-a', 'owner-a', 'purchase-a', 'receipt-7', 'SECRET_SENTINEL', 'SENTINEL@invalid', 'https://']) assert.equal(output.includes(value), false);
});

function resolverFixture(f) {
  const records = Object.fromEntries(f.documents.map(d => [d.path, d.data]));
  const reads = [];
  const ref = path => ({ collection: id => ref(`${path}/${id}`), doc: id => ref(`${path}/${id}`), get: async () => {
    reads.push(path); return { exists: Object.hasOwn(records, path), data: () => records[path] };
  } });
  return { records, reads, db: { collection: ref } };
}

test('planned repair feeds real resolver, exact receipt/owner/profile only, deterministic second preview is empty', async () => {
  const f = one(); delete f.links[0].data.tenantId; delete f.links[0].data.assignmentId;
  delete f.links[0].data.expiresAt; f.links[0].provenance = { createdAt: 'verified-server-timestamp' };
  const planned = classify(f); assert.equal(planned.classification, 'repairable');
  const repaired = { ...f.links[0].data, ...planned.patch };
  const r = resolverFixture(f), token = f.links[0].id;
  // Current resolver returns only the assigned credential; SMTP extras stay private.
  // The metadata planner still never reads credentials (separate getter regression).
  const assigned = { email: 'assigned@example.invalid', password: 'ASSIGNED-FIXTURE' };
  const account = r.records['services/service-a/accounts/account-a'];
  account.credential = { ...assigned, smtp: 'SECRET_SENTINEL' };
  r.records['public_links/' + token] = repaired;
  const response = await createPublicLinkHandlers(r.db, () => f.now).resolvePublicLink({ token });
  assert.equal(response.status, 'active');
  assert.deepEqual(Object.keys(response).sort(), ['createdAt', 'credential', 'expiresAt', 'serviceName', 'status']);
  assert.deepEqual(response.credential, assigned);
  assert.equal(JSON.stringify(response).includes('SECRET_SENTINEL'), false);
  assert.equal(r.reads.some(path => path.endsWith('profile-b')), false);
  delete account.credential;
  await assert.rejects(createPublicLinkHandlers(r.db, () => f.now).resolvePublicLink({ token }), { code: 'unavailable' });
  account.credential = { ...assigned, smtp: 'SECRET_SENTINEL' };
  f.links[0].data = repaired;
  assert.equal(classify(f).classification, 'already-safe'); assert.deepEqual(classify(f).patch, {});
  const file = require.resolve('../../functions/accounts'), localRequire = createRequire(file), module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${readFileSync(file, 'utf8')}\n})`, { filename: file })(name => {
    if (name === './config') return { db: r.db, admin: {}, createModuleLogger: () => ({ error() {} }) };
    if (name === './auth') return {};
    if (name === './services/notificationTriggers') return {};
    if (name === './utils/crypto') return { generateVerificationCode: () => '123456' };
    if (name === './services/publicLinks') return { createPublicLinkHandlers: db => createPublicLinkHandlers(db, () => f.now) };
    return localRequire(name);
  }, module, module.exports);
  const publicResponse = await module.exports.getPublicAccount({ token }, {});
  assert.deepEqual(publicResponse.account.credential, assigned);
  assert.equal(JSON.stringify(publicResponse).includes('SECRET_SENTINEL'), false);
});

test('unrepairable plans never alter resolver 404s, including unknown token and changed ownership', async () => {
  const f = one(); assignment(f).soldTo = 'other';
  assert.equal(classify(f).classification, 'revoked-or-invalidated');
  const r = resolverFixture(f); r.records['public_links/' + f.links[0].id] = f.links[0].data;
  const resolver = createPublicLinkHandlers(r.db, () => f.now);
  for (const token of [f.links[0].id, 'UnknownSyntheticToken000']) await assert.rejects(resolver.resolvePublicLink({ token }), { code: 'not-found', message: 'Link no disponible' });
});

test('CLI supports only exact synthetic dry-run and ignores ambient production project/ADC settings', () => {
  const cli = require.resolve('./legacy-links-dry-run.cjs');
  const env = { ...process.env, GCLOUD_PROJECT: 'production-not-allowed', GOOGLE_APPLICATION_CREDENTIALS: '/must-not-read', FIRESTORE_EMULATOR_HOST: 'remote.invalid:443' };
  const run = args => spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
  const ok = run(['--dry-run', '--synthetic']); assert.equal(ok.status, 0); assert.equal(JSON.parse(ok.stdout).total, 6);
  for (const args of [[], ['--apply'], ['--dry-run'], ['--dry-run', '--synthetic', '--project', 'ejstore-web'], ['--dry-run', '--fixture', '/must-not-read']]) {
    const bad = run(args); assert.equal(bad.status, 2); assert.equal(bad.stdout, '');
  }
  const f = one(); f.project = 'ejstore-web'; assert.throws(() => planLegacyLinks(f), /INVALID_LOCAL_METADATA_INPUT/);
});
