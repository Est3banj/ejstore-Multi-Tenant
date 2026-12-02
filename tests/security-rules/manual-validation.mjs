// Runs existing isolated tests only: no install, build, packaging or publication.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const gates = {
  candidate: ['test', '--prefix', 'tests/security-rules'],
  recharges: ['run', 'test:recharges', '--prefix', 'tests/security-rules'],
  membership: null,
  handlers: ['run', 'test:handlers', '--prefix', 'tests/security-rules'],
  frontend: ['--silent', 'test', '--prefix', 'tests/security-frontend', '--', '--reporter=json'],
  runtime: ['run', 'test:runtime', '--prefix', 'tests/security-rules'],
  events: null,
  readiness: null,
};
const counts = { candidate: 31, recharges: 14, membership: 20, handlers: 29, runtime: 23, events: 5 };
// 197 focused cases (including 19 added Wompi regressions) plus 43 real
// SDK/HTTP-boundary contracts. Keep exact totals and zero-skip checks below.
const frontendTestCount = 240;
const selected = process.argv.slice(2);
// Membership is explicitly run by validate:vercel; preserve the historical seven-gate default.
if (selected.length === 0) selected.push(...Object.keys(gates).filter(name => name !== 'membership'));
assert.ok(selected.every(name => Object.hasOwn(gates, name)), 'Unknown validation gate');

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root, encoding: 'utf8', timeout: 300000, maxBuffer: 16 * 1024 * 1024,
  });
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${command} failed (signal: ${result.signal ?? 'none'})`);
  return result.stdout;
}

for (const name of selected) {
  console.log(`\nManual validation gate: ${name}`);
  if (name === 'readiness') {
    for (const script of ['contract-dry-run.mjs', 'expand-readiness.mjs']) {
      run(process.execPath, [`tests/security-rules/${script}`, '--dry-run']);
    }
    continue;
  }
  const output = name === 'membership'
    ? run(process.execPath, ['tests/security-rules/run.mjs', '--membership'])
    : name === 'events'
    ? run(process.execPath, ['--require', './tests/security-rules/loopback-only.cjs', '--test', 'tests/security-rules/notification-events.test.cjs'])
    : run('npm', gates[name]);
  if (name === 'frontend') {
    const report = JSON.parse(output);
    assert.equal(report.success, true);
    assert.equal(report.numTotalTests, frontendTestCount);
    assert.equal(report.numPassedTests, frontendTestCount);
    assert.equal(report.numFailedTests, 0);
    assert.equal(report.numPendingTests, 0);
    assert.equal(report.numTodoTests, 0);
    const cases = report.testResults.flatMap(file => file.assertionResults);
    assert.equal(cases.length, frontendTestCount);
    assert.ok(cases.every(test => test.status === 'passed'), 'Skipped/todo frontend tests cannot pass this gate');
    const contracts = report.testResults.filter(file => file.name.endsWith('/tests/security-frontend/contracts.test.tsx'));
    assert.equal(contracts.length, 1, 'The real unified-auth contract must execute exactly once');
    assert.equal(contracts[0].assertionResults.length, 43);
  } else {
    for (const [field, expected] of Object.entries({
      tests: counts[name], pass: counts[name], fail: 0, cancelled: 0, skipped: 0, todo: 0,
    })) {
      const values = [...output.matchAll(new RegExp(`^# ${field} (\\d+)\\r?$`, 'gm'))];
      assert.equal(values.length, 1, `Missing or ambiguous TAP summary: ${field}`);
      assert.equal(Number(values[0][1]), expected, `Unexpected TAP ${field}: ${name}`);
    }
  }
}
console.log('\nRequested source validation gates passed. Release remains NO-GO; see MANUAL_VALIDATION.md.');
