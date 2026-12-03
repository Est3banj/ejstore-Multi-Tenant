const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { inspectSource } = require('./api-source-preflight.cjs');

const root = require('node:path').resolve(__dirname, '../..');
const cli = require.resolve('./api-source-preflight.cjs');
const run = ref => spawnSync(process.execPath, [cli, '--ref', ref, '--root-directory', '.'], { cwd: root, encoding: 'utf8' });

test('historical workflow-only commit fails: tree has no API inputs', () => {
  const result = run('69c4ecd41c1830f5942fd0e75c032ea2cce89428');
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  for (const file of ['vercel.json', 'api.cjs', 'api/package.json']) assert.ok(report.errors.includes(`MISSING:${file}`));
});

test('historical commits fail root install contract; selected source tree satisfies it', () => {
  for (const ref of ['6dd1d1afb3c1115403686707e5b12fc2073f7067', '2aec04aa3a9a3fb6fc88be0742802440c4a872df']) {
    const result = run(ref);
    assert.equal(result.status, 1, result.stderr + result.stdout);
    const report = JSON.parse(result.stdout);
    assert.ok(report.sourceCount > 40);
    assert.ok(report.sources.includes('functions/services/publicLinks.js'));
    assert.ok(report.errors.includes('UNDECLARED_ROOT_DEPENDENCY:express'));
    assert.ok(report.errors.includes('UNDECLARED_ROOT_DEPENDENCY:firebase-admin'));
    assert.match(report.releaseGate, /^NO-GO:/);
  }
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const report = inspectSource(name => {
    try { return readFileSync(resolve(root, name), 'utf8'); } catch { return null; }
  }, '.');
  assert.equal(report.sourceGate, 'PASS', JSON.stringify(report.errors));
  // The reviewed server-writer/membership closure adds three real dependencies
  // to the historical API48: ticket writer, authority and recoverable delivery.
  for (const name of ['functions/tickets.js', 'functions/services/customerMembership.js', 'functions/services/notificationDelivery.js']) {
    assert.ok(report.sources.includes(name), name);
  }
  assert.equal(report.sourceCount, 51);
});

function tree() {
  const config = { builds: [{ src: 'api.cjs', use: '@vercel/node' }], routes: [{ src: '/api/(.*)', dest: '/api.cjs' }] };
  return { 'vercel.json': JSON.stringify(config), 'api.cjs': "module.exports = require('./api/index');",
    'package.json': '{"type":"module","dependencies":{}}', 'package-lock.json': '{"packages":{"":{"dependencies":{}}}}',
    'api/index.js': 'module.exports = {};', 'api/package.json': JSON.stringify({ engines: { node: '22' }, dependencies: {} }),
    'api/package-lock.json': JSON.stringify({ packages: { '': { dependencies: {} } } }), 'functions/package.json': '{}' };
}
const check = files => inspectSource(name => files[name] ?? null, '.');

test('missing transitive module and invalid startup syntax fail without executing source', () => {
  const files = tree();
  files['api/index.js'] = "throw new Error('MUST NEVER EXECUTE'); require('../functions/missing');";
  assert.ok(check(files).errors.some(error => error.startsWith('MISSING_DEPENDENCY:')));
  files['api/index.js'] = 'const duplicate = 1; const duplicate = 2;';
  assert.ok(check(files).errors.includes('INVALID_CJS:api/index.js'));
});

test('wrong route destination and unknown dynamic loader fail closed', () => {
  const files = tree();
  files['vercel.json'] = files['vercel.json'].replace('/api.cjs', '/wrong.cjs');
  files['api/index.js'] = 'require(process.env.UNSAFE_MODULE)';
  assert.deepEqual(check(files).errors.sort(), ['API_ENTRY_ROUTING_MISMATCH', 'UNREVIEWED_LOADER:api/index.js']);
});

test('rootDirectory is explicit and cannot escape; nested project resolves relative to root', () => {
  const files = tree(), nested = Object.fromEntries(Object.entries(files).map(([name, value]) => [`server/${name}`, value]));
  assert.equal(inspectSource(name => nested[name] ?? null, 'server').sourceGate, 'PASS');
  assert.equal(inspectSource(name => nested[name] ?? null, '.').sourceGate, 'FAIL');
  for (const root of ['../server', '/server', 'server/../other', undefined]) assert.throws(() => inspectSource(() => null, root));
  files['api/index.js'] = "require('../../outside');";
  assert.ok(check(files).errors.includes('DEPENDENCY_ESCAPES_ROOT'));
});

test('root lock mismatch, nested ESM boundary and root dependency omission fail', () => {
  for (const name of ['package.json', 'package-lock.json', 'api/package.json', 'functions/package.json', 'vercel.json']) {
    for (const value of ['null', '[]', '42', '"invalid"']) {
      assert.ok(check({ ...tree(), [name]: value }).errors.includes(`INVALID_DESCRIPTOR:${name}`));
    }
  }
  const files = tree();
  files['api/package.json'] = JSON.stringify({ type: 'module', engines: { node: '20' }, dependencies: { express: '5' } });
  files['api/index.js'] = "require('undeclared-runtime');";
  files['package.json'] = '{"dependencies":{"express":"5"}}';
  const errors = check(files).errors;
  for (const error of ['ROOT_LOCK_MISMATCH', 'CJS_PACKAGE_BOUNDARY_MISMATCH', 'API_NODE22_DESCRIPTOR_REQUIRED', 'UNDECLARED_ROOT_DEPENDENCY:undeclared-runtime']) assert.ok(errors.includes(error));
});

test('CLI rejects extra flags and invalid refs; inspection leaves Git index and HEAD intact', () => {
  // An in-progress integration can stage the entire reviewed source history.
  // Preserve exact before/after comparison without the default 1 MiB truncation.
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const before = [git(['rev-parse', 'HEAD']), git(['diff', '--cached', '--binary'])];
  assert.equal(spawnSync(process.execPath, [cli, '--ref', 'HEAD', '--root-directory', '.', '--deploy'], { cwd: root }).status, 1);
  assert.equal(run('--bad-ref').status, 1);
  assert.deepEqual([git(['rev-parse', 'HEAD']), git(['diff', '--cached', '--binary'])], before);
});
