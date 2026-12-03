// CI source gate only. No auth/session imports, installs or production requests.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
assert.equal(process.versions.node.split('.')[0], '22');
assert.equal(process.argv.length, 2);
for (const [expected, args] of [
  [44, ['--require', './tests/security-rules/loopback-only.cjs', '--test',
    ...['plan', 'reader', 'cleanup'].map(name => `tests/security-rules/legacy-link-${name}.test.cjs`)]],
  [2, ['tests/security-rules/legacy-link-cleanup-emulator.mjs']],
]) {
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 1024 * 1024 });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  assert.ifError(r.error); assert.equal(r.status, 0);
  for (const [key, count] of Object.entries({ tests: expected, pass: expected, fail: 0, cancelled: 0, skipped: 0, todo: 0 })) {
    const matches = [...r.stdout.matchAll(new RegExp(`^# ${key} (\\d+)\\r?$`, 'gm'))];
    assert.equal(matches.length, 1); assert.equal(Number(matches[0][1]), count);
  }
}
console.log('PASS legacy gate: 44 offline + 2 isolated emulator; production execution unavailable.');
