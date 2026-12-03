// Source-only gate for the reviewed Vercel financial/auth block; never a release gate.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { ESLint } from 'eslint';

const root = fileURLToPath(new URL('../', import.meta.url));
assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--lint'), 'Unknown validation selector');
// Explicit zero-debt selection, independent of git staging, temporary fixtures or events artifacts.
// Adding a route/UI to this block requires reviewing this list, not changing a suppression baseline.
export const lintFiles = [
  'api/index.js', 'api/vitest.config.js', 'api/src', 'api/tests',
  'functions/{accounts,admin,tickets,recharges,purchases,diamondOrders,roulette,otp}.js',
  'functions/services/{customerMembership,notificationTriggers,notificationDelivery,purchaseService}.js',
  'src/pages/admin/{AdminResellers,Clientes}.tsx',
  'src/services/{marketplace,apiClient}.ts', 'src/types/marketplace.ts',
  'src/test/LegacyAdapters.test.tsx',
  'scripts/{validate-vercel,vercel-source-boundary,e2e-gate,delivery-inventory,sonar-regressions.test}.mjs',
  'tests/security-rules/{manual-validation,run-backend}.mjs',
  'tests/security-rules/{public-links,runtime,notification-events}.test.cjs',
];
const eslint = new ESLint({ cwd: root, reportUnusedDisableDirectives: 'error', errorOnUnmatchedPattern: true });
const results = await eslint.lintFiles(lintFiles);
process.stdout.write(await (await eslint.loadFormatter('stylish')).format(results));
assert.ok(results.every(file => file.errorCount === 0 && file.warningCount === 0), 'Selected lint must have zero errors AND warnings');
console.log(`Selected lint: ${results.length} files, zero errors/warnings (not global lint).`);
if (process.argv[2] !== '--lint') {
  assert.equal(process.versions.node.split('.')[0], '22', 'Use Node 22 on PATH; no runtime is downloaded by this gate');
  const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
  assert.ifError(java.error);
  assert.equal(java.status, 0, 'Java 21+ must be on PATH');
  const javaVersion = Number(`${java.stderr}${java.stdout}`.match(/version "(\d+)/)?.[1]);
  assert.ok(javaVersion >= 21, 'Java 21+ required for the Firestore emulator');
  assert.ok(existsSync(join(homedir(), '.cache/firebase/emulators/cloud-firestore-emulator-v1.20.4.jar')), 'Prepare official Firestore emulator v1.20.4 before running the gate; see docs/delivery-closure.md');
  console.log(`Runtime: Node ${process.versions.node}, Java ${javaVersion}; cached Firestore emulator 1.20.4`);
  const env = { ...process.env, PATH: [dirname(process.execPath), join(root, 'tests/security-tools/node_modules/.bin'), process.env.PATH].join(delimiter) };
  const steps = [
    ['npm', ['run', 'lint']],
    [process.execPath, ['--test', 'scripts/delivery-inventory.test.mjs', 'scripts/sonar-regressions.test.mjs']],
    [process.execPath, ['scripts/vercel-source-boundary.mjs']],
    [process.execPath, ['scripts/delivery-inventory.mjs', '--check']],
    // Regression of the historical inspector AND negative current drift check;
    // current delivery uses boundary/inventory/readiness, never frozen hashes.
    [process.execPath, ['--require', './tests/security-rules/loopback-only.cjs', '--test', 'tests/security-rules/release-readiness.test.cjs']],
    ['npm', ['run', 'typecheck']],
    ['npm', ['--prefix', 'functions', 'run', 'typecheck']],
    ['npm', ['run', 'test:api']],
    [process.execPath, ['tests/security-rules/run-backend.mjs']],
    [process.execPath, ['tests/security-p0/run.mjs']],
    [process.execPath, ['tests/security-rules/manual-validation.mjs', 'membership']],
    [process.execPath, ['tests/security-rules/manual-validation.mjs']],
    ['npm', ['run', 'test:run']],
    ['python3', ['tests/security-tools/check-workflow.py']],
    ['python3', ['-m', 'unittest', 'discover', '-s', 'tests/security-tools', '-p', 'test_check_workflow.py']],
  ];
  for (const [command, args] of steps) {
    console.log(`\nSource gate: ${command} ${args.join(' ')}`);
    const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
    assert.ifError(result.error);
    assert.equal(result.status, 0, `Source gate failed (signal ${result.signal ?? 'none'}): ${args.join(' ')}`);
  }
  console.log('Vercel source selection passed, including global lint. Release/artifact/historical-policy gates remain separate; no publication authorized.');
}
