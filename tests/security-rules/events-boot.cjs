// Test fixtures only: no bundler, Firebase discovery, archive or release output.
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname } = require('node:path');
const { spawnSync } = require('node:child_process');
const { inspectEvents, sourceSha, local, committed, digest } = require('./events-source.cjs');

assert.equal(process.versions.node.split('.')[0], '22', 'Node 22 required');
const [mode, value, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.equal(value, mode === '--ref' ? sourceSha : '.');
const report = inspectEvents(mode);
const parent = join(tmpdir(), 'opencode');
mkdirSync(parent, { recursive: true });
const fixture = mkdtempSync(join(parent, 'ejstore-events-boot-'));
const read = mode === '--ref' ? committed : local;
function put(path, text) {
  mkdirSync(dirname(join(fixture, path)), { recursive: true });
  writeFileSync(join(fixture, path), text);
}
for (const input of report.inputs) {
  const text = read(input.path);
  assert.equal(digest(text), input.sha256, 'Source changed during inspection');
  put(input.path, text);
}
for (const mapping of report.mappings) {
  const text = local(mapping.from);
  assert.equal(digest(text), mapping.sha256, 'Recipe changed during inspection');
  put(mapping.to, text);
}
copyFileSync(join(__dirname, 'events-boot-child.cjs'), join(fixture, 'boot.cjs'));
mkdirSync(join(fixture, 'home'));
put('npm-user-config', ''); put('npm-global-config', '');
const env = { PATH: `${dirname(process.execPath)}:${process.env.PATH}`, HOME: join(fixture, 'home'),
  CI: 'true', NODE_ENV: 'production', npm_config_registry: 'https://registry.npmjs.org/',
  npm_config_userconfig: join(fixture, 'npm-user-config'), npm_config_globalconfig: join(fixture, 'npm-global-config') };
const install = spawnSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
  { cwd: fixture, env, encoding: 'utf8', timeout: 180000 });
put('install.log', (install.stdout || '') + (install.stderr || ''));
assert.equal(install.status, 0, `Install failed: ${fixture}/install.log`);
const boot = spawnSync(process.execPath, ['boot.cjs'], { cwd: fixture,
  env: { ...env, GOOGLE_CLOUD_PROJECT: 'demo-ejstore-events', GCLOUD_PROJECT: 'demo-ejstore-events',
    FIREBASE_CONFIG: JSON.stringify({ projectId: 'demo-ejstore-events' }),
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' }, encoding: 'utf8', timeout: 20000 });
put('boot.log', (boot.stdout || '') + (boot.stderr || ''));
// Confirm install and boot did not rewrite inspected fixture sources or locks.
for (const input of report.inputs) assert.equal(digest(readFileSync(join(fixture, input.path))), input.sha256);
for (const mapping of report.mappings) assert.equal(digest(readFileSync(join(fixture, mapping.to))), mapping.sha256);
const evidence = { ...report, fixture, generatedAt: new Date().toISOString(), platform: `${process.platform}-${process.arch}`,
  toolingSha256: Object.fromEntries(['events-source.cjs', 'events-boot.cjs', 'events-boot-child.cjs', 'api-source-preflight.cjs']
    .map(name => [name, digest(local(`tests/security-rules/${name}`))])),
  install: install.status, boot: boot.status, signal: boot.signal,
  diagnostics: (boot.stdout || '') + (boot.stderr || '') };
put('local-evidence.json', JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
process.exitCode = boot.status === 0 ? 0 : 1;
