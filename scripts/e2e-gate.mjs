// Opt-in release-domain gate. Running it may write staging data and send messages.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

assert.equal(process.argv.length, 2, 'The complete E2E gate does not accept test filters; use npm run e2e for diagnostics');
assert.ok(process.env.E2E_STAGING_URL, 'E2E pending: explicit E2E_STAGING_URL and separately authorized staging fixtures required; use npm run e2e for local browser diagnostics');
assert.equal(process.env.E2E_DOMAIN_AUTHORIZED, '1', 'Set E2E_DOMAIN_AUTHORIZED=1 only after authorization for staging writes/notifications');
const url = new URL(process.env.E2E_STAGING_URL);
assert.equal(url.protocol, 'https:');
const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--reporter=json'], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024,
});
process.stdout.write(result.stdout ?? '');
assert.ifError(result.error);
assert.equal(result.status, 0, 'Playwright domain gate failed');
const report = JSON.parse(result.stdout);
assert.ok(report.stats.expected > 0, 'Empty E2E run');
assert.equal(report.stats.skipped, 0, 'Skipped domain tests cannot certify release');
assert.equal(report.stats.unexpected, 0);
assert.equal(report.stats.flaky, 0, 'Flaky domain tests require investigation');
