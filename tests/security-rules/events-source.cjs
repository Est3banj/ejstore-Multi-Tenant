// Adapt the existing fail-closed literal CommonJS inspector; no application imports.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { inspectSource } = require('./api-source-preflight.cjs');

const root = resolve(__dirname, '../..');
const sourceSha = 'ca87f97ed8b3047374f929b103c565f4d24803e2';
const digest = text => createHash('sha256').update(text).digest('hex');
const local = name => readFileSync(resolve(root, name), 'utf8');
const committed = name => execFileSync('git', ['show', `${sourceSha}:${name}`],
  { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function inspectEvents(mode, readRecipe = local, readSource = mode === '--ref' ? committed : local) {
  assert.ok(['--ref', '--working-tree'].includes(mode), 'Explicit source selection required');
  const pkg = JSON.parse(readRecipe('events/package.json'));
  const lockText = readRecipe('events/package-lock.json');
  const lock = JSON.parse(lockText);
  assert.equal(pkg.main, 'functions/notificationEvents.js');
  assert.equal(pkg.type, 'commonjs');
  assert.equal(pkg.engines.node, '22');
  assert.equal(pkg.private, true);
  assert.equal(pkg.scripts, undefined, 'No lifecycle/build hooks');
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(lock.lockfileVersion, 3);
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
  assert.deepEqual(lock.packages[''].engines, pkg.engines);
  for (const [name, version] of Object.entries(pkg.dependencies)) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(lock.packages[`node_modules/${name}`].version, version);
  }
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (!name) continue;
    assert.ok(!entry.link && !entry.dev, `Non-runtime dependency: ${name}`);
    assert.ok(entry.resolved?.startsWith('https://registry.npmjs.org/'), `Non-registry dependency: ${name}`);
    assert.match(entry.integrity, /^sha512-/);
  }
  const cache = new Map();
  const read = name => {
    if (name === 'api.cjs') return "module.exports = require('./functions/notificationEvents');";
    if (name === 'vercel.json') return JSON.stringify({ builds: [{ src: 'api.cjs', use: '@vercel/node' }], routes: [{ src: '/api/(.*)', dest: '/api.cjs' }] });
    if (name === 'package.json' || name === 'api/package.json') return JSON.stringify(pkg);
    if (name === 'package-lock.json') return lockText;
    if (name === 'functions/package.json') return readRecipe('events/functions.package.json');
    if (!/^functions\/(?:services\/|utils\/)?[A-Za-z0-9_-]+\.js$/.test(name)) return null;
    if (!cache.has(name)) {
      try { cache.set(name, readSource(name)); } catch { cache.set(name, null); }
    }
    return cache.get(name);
  };
  const graph = inspectSource(read, '.');
  assert.deepEqual(graph.errors, []);
  assert.equal(graph.optionalMonitoringRequiresVercel, false, 'No Vercel-only dependency exemption');
  assert.deepEqual(graph.externalDependencies, Object.keys(pkg.dependencies).sort((a, b) => a < b ? -1 : a > b ? 1 : 0));
  const inputs = graph.sources.filter(name => name !== 'api.cjs').map(path => {
    const text = read(path);
    return { path, sha256: digest(text), matchesFrozenSource: text === committed(path) };
  });
  const mappings = [
    ['events/package.json', 'package.json'], ['events/package-lock.json', 'package-lock.json'],
    ['events/functions.package.json', 'functions/package.json'], ['events/firebase.template.json', 'firebase.json'],
  ].map(([from, to]) => ({ from, to, sha256: digest(readRecipe(from)) }));
  assert.deepEqual(JSON.parse(readRecipe('events/firebase.template.json')), {
    functions: { source: '.', runtime: 'nodejs22', ignore: ['node_modules', '.git', 'home', '*.log', '*-evidence.json', 'boot.cjs'] },
  });
  return { sourceGate: 'PASS', source: mode === '--ref' ? sourceSha : 'working-tree',
    frozenComparison: sourceSha, allMatchFrozenSource: inputs.every(x => x.matchesFrozenSource),
    recipe: 'working-tree-uncommitted', inputs, mappings, dependencies: pkg.dependencies,
    releaseReady: false, contractReady: false, artifact: 'NOT_GENERATED' };
}

if (require.main === module) {
  const [mode, value, ...extra] = process.argv.slice(2);
  assert.equal(extra.length, 0);
  assert.equal(value, mode === '--ref' ? sourceSha : '.');
  console.log(JSON.stringify(inspectEvents(mode), null, 2));
}
module.exports = { inspectEvents, root, sourceSha, local, committed, digest };
