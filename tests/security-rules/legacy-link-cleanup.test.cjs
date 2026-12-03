const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { PROJECT, ROOT, VERSION, AT, nanos, planExpiredCleanup, cleanupSummary, assertCommit, emulatorCleanupTransport } = require('./legacy-link-cleanup.cjs');
const now = '2026-11-28T12:00:00.000000001Z';
function input(expiry = now) {
  return { project: PROJECT, readTime: now, documents: [{ name: `${ROOT}/public_links/${'T'.repeat(20)}`,
    updateTime: '2026-11-01T12:00:00Z', fields: { expiresAt: { timestampValue: expiry }, status: { stringValue: 'active' } } }] };
}
test('expiry boundary is nanosecond strict, no status-only or malformed-date authorization', () => {
  assert.equal(cleanupSummary(planExpiredCleanup(input())).plannedWrites, 1);
  assert.equal(cleanupSummary(planExpiredCleanup(input('2026-11-28T12:00:00.000000002Z'))).plannedWrites, 0);
  for (const expiry of [null, '2026-02-30T00:00:00Z', '2026-11-28', 'malformed']) {
    const i = input(expiry); i.documents[0].fields.status.stringValue = 'expired';
    assert.equal(cleanupSummary(planExpiredCleanup(i)).plannedWrites, 0);
  }
  assert.equal(nanos('2026-11-28T12:00:00.000000001Z') + 1n, nanos('2026-11-28T12:00:00.000000002Z'));
});
test('closed project/path/projection/snapshot validation before writes or secret getter evaluation', () => {
  for (const change of [i => i.project = 'ejstore-web', i => i.partial = true,
    i => i.documents[0].name = `${ROOT}/services/s/accounts/a`, i => i.documents.push(i.documents[0]),
    i => i.documents[0].updateTime = '2027-01-01T00:00:00Z', i => i.readTime = null]) {
    const i = input(); change(i); assert.throws(() => planExpiredCleanup(i), /FAILED_CLOSED/);
  }
  const i = input(); Object.defineProperty(i.documents[0].fields, 'credential', { enumerable: true, get() { throw new Error('SECRET_GETTER'); } });
  assert.throws(() => planExpiredCleanup(i), /FAILED_CLOSED/);
});
test('conditional deletes preserve all unrelated fields and exports omit bearer identifiers', () => {
  const i = input(), plan = planExpiredCleanup(i), w = plan.decisions[0].write;
  assertCommit({ writes: [w] });
  assert.deepEqual(w.currentDocument, { updateTime: i.documents[0].updateTime });
  for (const field of ['expiresAt', 'status', 'tenantId', 'accountId', 'purchaseId', 'createdAt']) assert.ok(!w.updateMask.fieldPaths.includes(field));
  assert.ok(!JSON.stringify(cleanupSummary(plan)).includes('T'.repeat(20)));
  for (const mutate of [w => w.updateMask.fieldPaths.push('expiresAt'), w => delete w.currentDocument,
    w => w.delete = w.update.name, w => w.update.fields.password = { stringValue: 'forbidden' }]) {
    const copy = structuredClone(w); mutate(copy); assert.throws(() => assertCommit({ writes: [copy] }), /FAILED_CLOSED/);
  }
});
test('idempotent only at marker update version; later writers require cleanup again', () => {
  const i = input(), d = i.documents[0];
  d.fields[VERSION] = { integerValue: '1' }; d.fields[AT] = { timestampValue: d.updateTime };
  // A timestamp marker alone is not an exact-version receipt.
  assert.equal(cleanupSummary(planExpiredCleanup(i)).plannedWrites, 1);
  i.cleanedVersions = new Map([[d.name, d.updateTime]]);
  assert.equal(cleanupSummary(planExpiredCleanup(i)).plannedWrites, 0);
  d.updateTime = '2026-11-02T12:00:00Z';
  assert.equal(cleanupSummary(planExpiredCleanup(i)).plannedWrites, 1);
  d.fields[VERSION].integerValue = '999';
  assert.equal(cleanupSummary(planExpiredCleanup(i)).plannedWrites, 0);
});
test('CLI defaults to offline zero writes; production/host/project/apply flags rejected', () => {
  const cli = require.resolve('./legacy-links-cleanup.cjs');
  const r = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(r.status, 0); assert.equal(JSON.parse(r.stdout).applied, 0);
  for (const args of [['--apply'], ['--project', 'ejstore-web'], ['--host', 'localhost'], ['--yes'], ['--prod']]) {
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 1); assert.equal(r.stdout, '');
  }
  for (const options of [{ project: 'ejstore-web' }, { endpoint: 'https://firestore.googleapis.com' }, { port: 8080 }, { host: 'localhost' }]) {
    assert.throws(() => emulatorCleanupTransport(options), /FAILED_CLOSED/);
  }
});
