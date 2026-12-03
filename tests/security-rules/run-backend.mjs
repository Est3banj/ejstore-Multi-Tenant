import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
for (const port of [8088, 9098, 4408, 4508, 9158]) {
  await new Promise((resolve, reject) => {
    const server = createServer(); server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}
const scratch = await mkdtemp(join(tmpdir(), 'ejstore-membership-backend-'));
const config = join(scratch, 'firebase.json');
await writeFile(config, JSON.stringify({
  firestore: { rules: join(root, 'firestore.rules') },
  emulators: {
    firestore: { host: '127.0.0.1', port: 8088 }, auth: { host: '127.0.0.1', port: 9098 },
    hub: { host: '127.0.0.1', port: 4408 }, logging: { host: '127.0.0.1', port: 4508 },
    ui: { enabled: false }, singleProjectMode: true,
  },
}));
const env = {
  PATH: process.env.PATH, HOME: scratch, XDG_CONFIG_HOME: scratch, TMPDIR: scratch,
  ...(process.env.JAVA_HOME ? { JAVA_HOME: process.env.JAVA_HOME } : {}),
  CI: 'true', NO_UPDATE_NOTIFIER: '1', FIREBASE_CLI_DISABLE_TELEMETRY: '1',
  FIREBASE_EMULATORS_PATH: join(homedir(), '.cache/firebase/emulators'),
  GCE_METADATA_HOST: '127.0.0.1:9', GCLOUD_PROJECT: 'demo-ejstore', GOOGLE_CLOUD_PROJECT: 'demo-ejstore',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8088', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9098',
  SKIP_GCP_MONITORING: '1', NODE_OPTIONS: `--require=${root}/tests/security-rules/loopback-only.cjs`,
};
const rechargeOnly = process.argv.includes('--recharges');
const balanceOnly = process.argv.includes('--balance');
const mailAuthOnly = process.argv.includes('--mail-auth');
assert.ok([balanceOnly, rechargeOnly, mailAuthOnly].filter(Boolean).length <= 1, 'Backend selectors are mutually exclusive');
if (process.argv.slice(2).some(arg => !['--recharges', '--balance', '--mail-auth'].includes(arg))) throw new Error('Unknown backend suite selector');
const suites = mailAuthOnly ? 'auth|imap' : balanceOnly ? 'resellerBalance|customerBalance|admin' : rechargeOnly ? 'rechargeApi|recharges|notificationTriggers' : 'resellerBalance|customerBalance|admin|rechargeApi|membershipConsumers|customerMembership|notificationTriggers|adminUpdateTicket|recharges|tickets|purchases|idempotency|diamondOrders|roulette|otp|otpSlice|rateLimit';
const reportPath = join(scratch, 'jest-results.json');
const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
const pattern = `(${suites})\\.test\\.js$`;
// Jest's testPathPattern is case-insensitive (also selects createAdmin.test.js).
const expected = (await readdir(join(root, 'functions/tests/integration'))).filter(name => new RegExp(pattern, 'i').test(name));
const command = [process.execPath, `${root}/functions/node_modules/jest/bin/jest.js`, '--config', `${root}/functions/jest.config.js`, '--selectProjects', 'integration', '--runInBand', `--testPathPattern=${pattern}`, '--json', `--outputFile=${reportPath}`].map(quote).join(' ');
let child;
const stop = () => { if (child?.pid) try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } };
const interrupt = () => { stop(); process.exitCode = 130; };
process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
let timer;
try {
  child = spawn(process.execPath, [join(root, 'tests/security-tools/node_modules/firebase-tools/lib/bin/firebase.js'), 'emulators:exec', '--config', config, '--project', 'demo-ejstore', '--only', 'firestore,auth', command], { cwd: scratch, env, stdio: 'inherit', detached: true });
  timer = setTimeout(stop, 300000);
  process.exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject); child.once('exit', code => resolve(code ?? 1));
  });
  assert.equal(process.exitCode, 0, 'Backend emulator command failed');
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.success, true);
  assert.ok(expected.length > 0 && report.numTotalTests > 0, 'Empty backend selection');
  assert.equal(report.numTotalTestSuites, expected.length);
  assert.equal(report.numPassedTestSuites, expected.length);
  assert.equal(report.numPassedTests, report.numTotalTests);
  assert.equal(report.numPendingTests, 0);
  assert.equal(report.numTodoTests, 0);
  assert.deepEqual(report.testResults.map(file => file.name.split('/').at(-1)).sort(), expected.sort());
  assert.ok(report.testResults.every(file => file.assertionResults.length > 0 && file.assertionResults.every(test => test.status === 'passed')), 'Skipped/todo backend cases cannot pass');
  console.log(`Backend source gate: ${expected.length} suites, ${report.numPassedTests}/${report.numTotalTests} passed, zero skipped/todo.`);
} finally {
  clearTimeout(timer); stop();
  process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);
  await rm(scratch, { recursive: true, force: true });
}
