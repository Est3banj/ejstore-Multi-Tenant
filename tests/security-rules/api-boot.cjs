// Source + locked install + actual Node cold start. This never invokes a builder.
// Fixtures contain only the API source graph, package boundaries and public npm deps.
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, dirname, join } = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { inspectSource } = require('./api-source-preflight.cjs');

const root = resolve(__dirname, '../..');
const args = process.argv.slice(2);
if (args.length !== 2 || !['--ref', '--working-tree'].includes(args[0]) || (args[0] === '--working-tree' && args[1] !== '.')) {
  throw new Error('Usage: node tests/security-rules/api-boot.cjs --ref <commit> | --working-tree .');
}
if (process.versions.node.split('.')[0] !== '22') throw new Error('Node 22 required');
const sha = args[0] !== '--working-tree'
  ? execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${args[1]}^{commit}`], { cwd: root, encoding: 'utf8' }).trim() : null;
const read = name => {
  if (!/\.(?:js|cjs|json)$/.test(name) || name.split('/').some(part => part.startsWith('.') || part === '..')) return null;
  try {
    const fromGit = sha !== null;
    return fromGit ? execFileSync('git', ['show', `${sha}:${name}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      : readFileSync(resolve(root, name), 'utf8');
  } catch { return null; }
};
const report = inspectSource(read, '.');
if (report.sourceGate !== 'PASS') throw new Error(JSON.stringify(report.errors));
const temp = join(tmpdir(), 'opencode');
mkdirSync(temp, { recursive: true });
const fixture = mkdtempSync(join(temp, 'ejstore-api-boot-'));
const hashes = {};
for (const name of new Set([...report.sources, 'package.json', 'package-lock.json',
  'api/package.json', 'functions/package.json', 'src/dataconnect-generated/package.json'])) {
  const text = read(name);
  if (text === null) throw new Error(`Missing fixture source: ${name}`);
  mkdirSync(dirname(join(fixture, name)), { recursive: true });
  writeFileSync(join(fixture, name), text);
  hashes[name] = createHash('sha256').update(text).digest('hex');
}
writeFileSync(join(fixture, 'source-hashes.json'), JSON.stringify(hashes, null, 2));
copyFileSync(join(__dirname, 'api-boot-child.cjs'), join(fixture, 'boot.cjs'));
mkdirSync(join(fixture, 'home'));
writeFileSync(join(fixture, 'npm-user-config'), '');
writeFileSync(join(fixture, 'npm-global-config'), '');
const env = { PATH: `${dirname(process.execPath)}:${process.env.PATH}`, HOME: join(fixture, 'home'), NODE_ENV: 'production', CI: 'true',
  npm_config_registry: 'https://registry.npmjs.org/', npm_config_userconfig: join(fixture, 'npm-user-config'),
  npm_config_globalconfig: join(fixture, 'npm-global-config') };
const install = spawnSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
  { cwd: fixture, env, encoding: 'utf8', timeout: 180000 });
writeFileSync(join(fixture, 'install.log'), install.stdout + install.stderr);
if (install.status !== 0) throw new Error(`Locked install failed; inspect ${fixture}/install.log`);
const boot = spawnSync(process.execPath, ['boot.cjs'], { cwd: fixture,
  env: { ...env, VERCEL: '1', FIRESTORE_EMULATOR_HOST: '127.0.0.1:1', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:1',
    GOOGLE_CLOUD_PROJECT: 'demo-ejstore-boot' }, encoding: 'utf8', timeout: 20000 });
writeFileSync(join(fixture, 'boot.log'), boot.stdout + boot.stderr);
console.log(JSON.stringify({ fixture, source: sha || 'working-tree', mode: args[0], sourceErrors: report.errors, install: install.status,
  boot: boot.status, signal: boot.signal, diagnostics: (boot.stdout + boot.stderr).trim() }));
process.exitCode = boot.status === 0 ? 0 : 1;
