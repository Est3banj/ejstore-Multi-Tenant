const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync, mkdtempSync, mkdirSync, writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { resolve, dirname, join } = require('node:path');
const { tmpdir } = require('node:os');
const { createHash } = require('node:crypto');
const { posix: path } = require('node:path');
const vm = require('node:vm');
const { reader, overlayReader, inspectCandidate, sourceInputs, environmentGate, evaluate, reviewPatch } = require('./release-readiness.cjs');
const manifest = JSON.parse(readFileSync(`${__dirname}/release-candidate.json`));
const base = reader(manifest.baseCommit);
const selected = overlayReader(base, manifest.overlays);
const candidate = inspectCandidate(manifest, base);
const frontend = sourceInputs(manifest.baseCommit, base);

test('historical reconstructed graph, descriptors and frontend inputs match frozen reviewed hashes only', () => {
  assert.deepEqual(candidate.errors, []);
  assert.equal(evaluate(manifest, candidate, frontend).sourceGate, 'PASS');
  assert.ok(frontend.files['vite.config.js']);
  assert.ok(frontend.files['src/services/apiClient.ts']);
  assert.equal(base('.vercelignore'), null);
  const actual = inspectCandidate({ ...manifest, overlays: [] }, selected);
  assert.equal(evaluate(manifest, actual, frontend).sourceGate, 'PASS');
  const drift = inspectCandidate({ ...manifest, overlays: [] }, name => name === 'functions/accounts.js'
    ? Buffer.concat([selected(name), Buffer.from('\n// unreviewed drift\n')]) : selected(name));
  assert.equal(evaluate(manifest, drift, frontend).sourceGate, 'FAIL');
  // The old operator recipe's SHA is not the base+overlay reconstruction.
  const oldRecipeRef = 'ca87f97ed8b3047374f929b103c565f4d24803e2';
  const oldRecipe = reader(oldRecipeRef);
  assert.equal(evaluate(manifest, inspectCandidate({ ...manifest, overlays: [] }, oldRecipe),
    sourceInputs(oldRecipeRef, oldRecipe)).sourceGate, 'FAIL');
});
test('missing transitive helper is detected rather than trusting module count', () => {
  const result = inspectCandidate(manifest, name => name === 'functions/services/publicLinks.js' ? null : base(name));
  assert.ok(result.errors.some(x => x.startsWith('MISSING_DEPENDENCY:')));
});
test('entry builder and API routing drift fail closed', () => {
  const result = inspectCandidate(manifest, name => name === 'vercel.json' ? Buffer.from('{"builds":[],"routes":[]}') : base(name));
  assert.ok(result.errors.includes('API_ENTRY_ROUTING_MISMATCH'));
});
test('unreviewed ignore file cannot silently exclude a server helper', () => {
  const result = inspectCandidate(manifest, name => name === '.vercelignore' ? Buffer.from('functions/services/') : base(name));
  assert.ok(result.errors.includes('VERCELIGNORE_REQUIRES_REVIEW'));
});
test('overlay is context-bound and cannot pick arbitrary dirty files', () => {
  assert.throws(() => overlayReader(base, [{ path: 'package.json', before: 'x', after: 'y' }]), /UNREVIEWED_OVERLAY/);
  assert.throws(() => overlayReader(base, [{ ...manifest.overlays[0], before: 'no such context' }]), /OVERLAY_CONTEXT/);
});
test('current source drift is rejected by frozen inspector, never rebaselined as reviewed', () => {
  const current = name => {
    try { return readFileSync(resolve(__dirname, '../..', name)); } catch { return null; }
  };
  const result = inspectCandidate({ ...manifest, overlays: [] }, current);
  assert.equal(evaluate(manifest, result, frontend).sourceGate, 'FAIL');
  assert.notEqual(result.files['api/src/registry.js'], candidate.files['api/src/registry.js']);
});
test('missing and preview-only credentials fail production presence; no alias accepted', () => {
  for (const entries of [[], [{ key: 'FIREBASE_SERVICE_ACCOUNT', target: ['preview'] }], [{ key: 'FIREBASE_CONFIG', target: ['production'] }], [{ key: 'FIREBASE_SERVICE_ACCOUNT', target: ['production'], gitBranch: 'feature/landing-page' }]]) {
    assert.equal(environmentGate(entries, ['FIREBASE_SERVICE_ACCOUNT']).required[0].status, 'MISSING');
  }
  const result = environmentGate([{ key: 'FIREBASE_SERVICE_ACCOUNT', target: ['production', 'preview'] }], ['FIREBASE_SERVICE_ACCOUNT']);
  assert.equal(result.required[0].status, 'PRESENT_NOT_VALIDATED');
});
test('names-only input rejects values and detects emulator configuration', () => {
  assert.throws(() => environmentGate([{ key: 'FIREBASE_SERVICE_ACCOUNT', target: ['production'], value: 'FICTIONAL' }], []), /NAMES_ONLY/);
  assert.deepEqual(environmentGate([{ key: 'FIRESTORE_EMULATOR_HOST', target: ['production'] }], []).forbidden, ['FIRESTORE_EMULATOR_HOST']);
});
test('source pass and environment presence can never authorize an absent artifact', () => {
  const result = evaluate(manifest, candidate, frontend, { envs: [{ key: 'FIREBASE_SERVICE_ACCOUNT', target: ['production'] }] });
  assert.equal(result.sourceGate, 'PASS');
  assert.equal(result.releaseReady, false);
  assert.equal(result.contractReady, false);
  assert.ok(result.blockers.includes('API_ARTIFACT_PROVENANCE_MISSING'));
  assert.equal(evaluate({ ...manifest, expected: {} }, candidate, frontend).sourceGate, 'FAIL');
});
test('explicit historical CLI distinguishes reconstruction PASS from release NO-GO', () => {
  for (const [flag, expected] of [['--source-only', 0], ['--require-release-ready', 1]]) {
    const result = spawnSync(process.execPath, [resolve(__dirname, 'release-readiness.cjs'), '--historical-frozen', flag], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.equal(result.status, expected);
    const report = JSON.parse(result.stdout);
    assert.equal(report.sourceGate, 'PASS');
    assert.equal(report.releaseReady, false);
    assert.equal(report.scope, 'HISTORICAL_FROZEN_RECONSTRUCTION_NOT_CURRENT_DELIVERY');
  }
  const current = spawnSync(process.execPath, [resolve(__dirname, 'release-readiness.cjs'), '--source-only'], {
    encoding: 'utf8', env: { PATH: process.env.PATH },
  });
  assert.equal(current.status, 1, 'Default must not silently substitute the historical draft for HEAD');
  assert.equal(JSON.parse(current.stdout).sourceGate, 'FAIL');
});

// Load only selected Git source, never application config/Admin or working tree.
function handlerFixture(overrides = {}) {
  const token = 'A'.repeat(20);
  const records = {
    [`public_links/${token}`]: { status: 'active', purchaseId: 'p', serviceId: 's', accountId: 'c', accountIndex: 0, expiresAt: new Date('2099-01-01'), credential: { password: 'NEVER_COPY' } },
    'purchases/p': { status: 'active', customerId: 'owner', tenantId: 'a', serviceId: 's', accountId: 'c' },
    'tenants/a': {}, 'services/s': { tenantId: 'a' },
    'services/s/accounts/c': { status: 'sold', soldTo: 'owner', purchaseId: 'p', credential: { password: 'NEVER_COPY' } },
    ...overrides,
  };
  let writes = 0;
  const ref = name => ({ doc: id => ref(`${name}/${id}`), collection: id => ref(`${name}/${id}`),
    get: async () => ({ exists: !!records[name], data: () => records[name] }),
    set: () => { writes++; throw new Error('WRITE_FORBIDDEN'); } });
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name).exports;
    const module = { exports: {} }; cache.set(name, module);
    const requireSelected = spec => {
      if (name === 'functions/accounts.js' && spec === './config') return { db: { collection: ref }, createModuleLogger: () => ({}) };
      if (name === 'functions/accounts.js' && ['./auth', './services/notificationTriggers'].includes(spec)) return {};
      if (!spec.startsWith('.')) {
        if (['crypto', 'node:crypto'].includes(spec)) return require(spec);
        throw new Error('UNREVIEWED_IMPORT');
      }
      return load(`${path.normalize(path.join(path.dirname(name), spec))}.js`);
    };
    vm.runInThisContext(`(function(require,module,exports){${selected(name).toString()}\n})`, { filename: name })(requireSelected, module, module.exports);
    return module.exports;
  }
  return { handler: load('functions/accounts.js').getPublicAccount, token, writes: () => writes, load };
}
test('actual selected public handler satisfies the old consumer enumeration without returning secrets', async () => {
  const f = handlerFixture();
  const response = await f.handler({ token: f.token }, {});
  const oldClient = reader('7c0d85e02d05e3884b9dff2ff44a9f8c3e428086')('src/pages/public/VerCuenta.tsx').toString();
  const expression = oldClient.match(/Object\.keys\(result\.account\.credential\)/)?.[0];
  assert.ok(expression, 'reproduce the actual historical consumer expression');
  assert.equal(vm.runInNewContext(`${expression}.length`, { result: response }), 0);
  assert.deepEqual(response.account.credential, {});
  assert.equal(response.success, true);
  assert.equal(JSON.stringify(response).includes('NEVER_COPY'), false);
  assert.equal(f.writes(), 0);
});
test('empty compatibility object never bypasses revoked/expired/cross-tenant proof', async () => {
  for (const overrides of [
    { [`public_links/${'A'.repeat(20)}`]: { status: 'revoked' } },
    { [`public_links/${'A'.repeat(20)}`]: { status: 'active', expiresAt: new Date('2000-01-01') } },
    { 'services/s': { tenantId: 'b' } },
  ]) {
    const f = handlerFixture(overrides);
    await assert.rejects(f.handler({ token: f.token }, {}), { code: 'not-found' });
    assert.equal(f.writes(), 0);
  }
});
test('selected CORS covers main/admin exactly and preserves additive custom domains', () => {
  const module = { exports: {} };
  vm.runInNewContext(`(function(module,process){${selected('api/src/config.js')}\n})`, {})(module, { env: { NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://tenant.example.invalid' } });
  const origins = module.exports.getAllowedOrigins();
  for (const origin of ['https://ejstreaming.shop', 'https://admin.ejstreaming.shop', 'https://tenant.example.invalid']) assert.ok(origins.includes(origin));
  for (const origin of ['*', 'https://evil.ejstreaming.shop', 'https://ejstreaming.shop.evil.invalid', 'http://localhost:5173']) assert.equal(origins.includes(origin), false);
});
test('existing HTTP and link suites execute against a selected frozen source copy', () => {
  mkdirSync(join(tmpdir(), 'opencode'), { recursive: true });
  const fixture = mkdtempSync(join(tmpdir(), 'opencode', 'release-compat-'));
  const suites = ['tests/security-rules/runtime.test.cjs', 'tests/security-rules/public-links.test.cjs'];
  for (const name of [...Object.keys(candidate.files), 'api/package-lock.json', ...suites]) {
    const bytes = selected(name);
    assert.ok(bytes, `Missing frozen source ${name}`);
    mkdirSync(dirname(join(fixture, name)), { recursive: true });
    writeFileSync(join(fixture, name), bytes);
  }
  const patch = reviewPatch(manifest, base);
  const patchCheck = spawnSync('git', ['apply', '--reverse', '--check', '-'], { cwd: fixture, input: patch, encoding: 'utf8' });
  assert.equal(patchCheck.status, 0, 'Review patch must exactly reverse the selected frozen sources');
  writeFileSync(join(fixture, 'release-compat-reviewed.patch'), patch);
  const emitted = spawnSync(process.execPath, [resolve(__dirname, 'release-readiness.cjs'), '--historical-frozen', '--emit-manifest'], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: fixture } });
  assert.equal(emitted.status, 0);
  const expanded = JSON.parse(emitted.stdout);
  assert.deepEqual(expanded.api.files, candidate.files);
  assert.deepEqual(expanded.frontend.files, frontend.files);
  writeFileSync(join(fixture, 'release-manifest.json'), emitted.stdout);
  const guard = resolve(__dirname, 'loopback-only.cjs');
  const result = spawnSync(process.execPath, ['--require', guard, '--test', ...suites], {
    cwd: fixture, encoding: 'utf8', timeout: 60000,
    env: { PATH: process.env.PATH, HOME: fixture, NODE_PATH: resolve(__dirname, 'node_modules') },
  });
  writeFileSync(join(fixture, 'tests.log'), `${result.stdout || ''}${result.stderr || ''}`);
  assert.equal(result.status, 0, `Frozen suites failed; see ${fixture}/tests.log`);
  assert.match(result.stdout, /# tests 32/);
  assert.match(result.stdout, /# fail 0/);
  assert.match(result.stdout, /# skipped 0/);
  assert.match(result.stdout, /# cancelled 0/);
  const hash = text => createHash('sha256').update(text).digest('hex');
  console.log(JSON.stringify({ frozenFixture: fixture, result: result.stdout.match(/# tests \d+/)?.[0], noBuild: true,
    patchSha256: hash(patch), expandedManifestSha256: hash(emitted.stdout) }));
});
