// Offline source-only gate. No provider CLI, environment secrets or builders.
const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const { resolve } = require('node:path');

const root = resolve(__dirname, '../..');
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
if (process.env.GITHUB_SHA) assert.equal(sha, process.env.GITHUB_SHA);
function run(args, status) {
  const result = spawnSync(process.execPath, args, {
    cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
    env: { PATH: process.env.PATH, ...(process.env.TMPDIR ? { TMPDIR: process.env.TMPDIR } : {}),
      ...(process.env.GITHUB_SHA ? { GITHUB_SHA: process.env.GITHUB_SHA } : {}) },
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  assert.ifError(result.error);
  assert.equal(result.status, status, `Unexpected validation exit (${result.signal || 'no signal'})`);
  return result.stdout;
}
const tests = run(['--test', 'tests/security-rules/release-readiness.test.cjs'], 0);
for (const [field, count] of Object.entries({ tests: 14, pass: 14, fail: 0, skipped: 0, cancelled: 0, todo: 0 })) {
  const matches = [...tests.matchAll(new RegExp(`^# ${field} (\\d+)\\r?$`, 'gm'))];
  assert.equal(matches.length, 1, `Ambiguous/missing ${field}`);
  assert.equal(Number(matches[0][1]), count);
}
for (const [mode, status] of [['--source-only', 0], ['--require-release-ready', 1]]) {
  const report = JSON.parse(run(['tests/security-rules/release-readiness.cjs', mode], status));
  assert.equal(report.sourceHead, sha);
  assert.equal(report.sourceGate, 'PASS');
  assert.deepEqual(report.sourceErrors, []);
  assert.equal(report.releaseReady, false);
  assert.equal(report.contractReady, false);
  assert.equal(report.remoteMetadata, null);
  assert.ok(report.environment.required.every(item => item.status === 'NOT_CHECKED'));
  assert.ok(report.blockers.includes('API_ARTIFACT_PROVENANCE_MISSING'));
  assert.ok(report.blockers.includes('FRONTEND_ARTIFACT_PROVENANCE_MISSING'));
}
console.log(JSON.stringify({ sourceHead: sha, sourceGate: 'PASS', releaseReady: false, validatorTests: 14, expectedReleaseExit: 1 }));
