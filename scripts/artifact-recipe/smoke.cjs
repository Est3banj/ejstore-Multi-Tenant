// Artifact smoke, optionally through the published @vercel/node SDK adapter.
// This is not the hosted Vercel launcher or a production credential check.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { performance } = require('node:perf_hooks');
const { fork } = require('node:child_process');

const [output, source, reportFile, sdkAdapter] = process.argv.slice(2).map(p => p && path.resolve(p));
assert(output && source && reportFile, 'output source report [published SDK adapter] required');
require(path.join(source, 'tests/security-rules/loopback-only.cjs'));
assert(!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.GOOGLE_APPLICATION_CREDENTIALS);
// Explicit synthetic profile; NEVER report these as discovered remote settings.
process.env.NODE_ENV = 'production';
process.env.VERCEL = '1';
delete process.env.SKIP_GCP_MONITORING;
process.env.GOOGLE_CLOUD_PROJECT = 'demo-ejstore-artifact';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:1';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:1';

async function main() {
  const dir = path.join(output, 'functions/api.func');
  const entry = path.join(dir, 'api.cjs');
  const config = JSON.parse(fs.readFileSync(path.join(dir, '.vc-config.json')));
  assert.equal(config.handler, 'api.cjs');
  assert.equal(config.launcherType, 'Nodejs');
  assert.equal(config.runtime, 'nodejs22.x');
  const req = createRequire(entry);
  const started = performance.now();
  // Match platform import semantics: CJS app resolves as namespace.default.
  const namespace = await import(pathToFileURL(entry).href);
  assert.equal(typeof namespace.default, 'function');
  assert.equal(typeof namespace.default.listen, 'function');
  const importMs = performance.now() - started;
  assert.equal(req('firebase-admin').app().options.projectId, 'demo-ejstore-artifact');
  const db = req('firebase-admin').firestore();
  assert.equal(db.collection('smoke').doc('fixture').path, 'smoke/fixture');
  const { SecretManagerServiceClient } = req('@google-cloud/secret-manager');
  const sm = new SecretManagerServiceClient({ projectId: 'demo-ejstore-artifact', fallback: true });
  const grpc = new SecretManagerServiceClient({ projectId: 'demo-ejstore-artifact' });
  const { createHash } = require('node:crypto');
  const farmhash = req('farmhash-modern');
  assert.equal(typeof farmhash.fingerprint32('offline-artifact'), 'number');
  assert.equal(typeof grpc.pathTemplates, 'object');
  for (const filename of Object.keys(require.cache)) {
    if (filename.startsWith(source + path.sep) && !filename.endsWith('loopback-only.cjs')) {
      throw new Error(`Runtime borrowed source module: ${filename}`);
    }
  }
  let child;
  let sdkLog = '';
  let port;
  if (sdkAdapter) {
    // Published dev-server embeds createServerlessEventHandler; run unmodified.
    child = fork(sdkAdapter, [], {
      cwd: dir, execPath: process.execPath,
      execArgv: ['--require', path.join(source, 'tests/security-rules/loopback-only.cjs')],
      env: { ...process.env, VERCEL_DEV_ENTRYPOINT: 'api.cjs', VERCEL_DEV_CONFIG: '{}', VERCEL_DEV_BUILD_ENV: '{}' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    child.stdout.on('data', chunk => { sdkLog += chunk; });
    child.stderr.on('data', chunk => { sdkLog += chunk; });
    port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error('SDK startup timeout: ' + sdkLog)); }, 15000);
      child.once('message', message => { clearTimeout(timer); resolve(message.port); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`SDK exited ${code}: ${sdkLog}`)); });
      child.once('error', error => { clearTimeout(timer); reject(error); });
    });
  }
  const server = sdkAdapter ? null : http.createServer(namespace.default);
  const checks = [];
  let chunkedDiagnostic;
  if (server) {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  }
  try {
    const probes = [
      ['health', 'GET', '/api/health', {}, null, 200],
      ['query-url', 'GET', '/api/health?probe=local', {}, null, 200],
      ['head', 'HEAD', '/api/health', {}, null, 200],
      ['route-missing', 'POST', '/api/nonexistent', {}, '{}', 404],
      ['excluded', 'POST', '/api/migrateCustomersTenantId', {}, '{}', 404],
      ['no-auth', 'POST', '/api/getUserRole', { 'Content-Type': 'application/json' }, '{"data":{}}', 401],
      ['no-store', 'POST', '/api/getPurchaseCredentials', { 'Content-Type': 'application/json' }, '{"data":{}}', 401],
      ['cors-allowed', 'OPTIONS', '/api/processPurchase', { Origin: 'https://ejstore-web.web.app' }, null, 204],
      ['cors-rejected', 'POST', '/api/getUserRole', { Origin: 'https://artifact-sandbox.invalid' }, null, 403],
      ['cors-rejected-preflight', 'OPTIONS', '/api/processPurchase', { Origin: 'https://artifact-sandbox.invalid' }, null, 204],
      ['json-invalid', 'POST', '/api/getUserRole', { 'Content-Type': 'application/json' }, '{', 400],
      ['root-not-rewritten', 'GET', '/', {}, null, 404],
    ];
    for (const [name, method, url, headers, body, expected] of probes) {
      const result = await new Promise((resolve, reject) => {
        const request = http.request({ hostname: '127.0.0.1', port, path: url, method,
          headers: { 'x-forwarded-host': 'artifact-sandbox.invalid',
            ...(body !== null ? { 'Content-Length': Buffer.byteLength(body) } : {}), ...headers } }, response => {
          let data = '';
          response.on('data', chunk => { data += chunk; });
          response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: data }));
        });
        request.on('error', reject);
        if (body) request.write(body);
        request.end();
      });
      assert.equal(result.status, expected, `${name}: ${result.body}; SDK log: ${sdkLog}`);
      if (['health', 'query-url'].includes(name)) assert.deepEqual(JSON.parse(result.body), { status: 'ok' });
      if (name === 'no-store') assert.equal(result.headers['cache-control'], 'private, no-store');
      if (name === 'no-auth') assert.equal(JSON.parse(result.body).error.code, 'unauthenticated');
      if (name === 'cors-allowed') assert.equal(result.headers['access-control-allow-origin'], 'https://ejstore-web.web.app');
      if (name.startsWith('cors-rejected')) assert(!result.headers['access-control-allow-origin']);
      checks.push({ name, method, url, status: result.status });
    }
    // Preserve the transport distinction instead of hiding the SDK limitation.
    chunkedDiagnostic = await new Promise((resolve, reject) => {
      const request = http.request({ hostname: '127.0.0.1', port, path: '/api/nonexistent', method: 'POST',
        headers: { 'x-forwarded-host': 'artifact-sandbox.invalid', 'Transfer-Encoding': 'chunked' } }, response => {
        let body = '';
        response.on('data', chunk => { body += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, body,
          scope: 'Explicit chunked request; diagnostic, not an accepted platform contract' }));
      });
      request.on('error', reject);
      request.write('{}');
      request.end();
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (child && child.exitCode === null) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { child.kill(); reject(new Error('SDK shutdown timeout')); }, 5000);
        child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`SDK shutdown ${code}`)); });
        child.send('shutdown');
      });
    }
    await db.terminate();
    await Promise.all([sm.close(), grpc.close()]);
  }
  const report = {
    node: process.version, platform: process.platform, arch: process.arch, cwd: process.cwd(),
    mode: sdkAdapter ? 'published SDK dev-server (unmodified)' : 'raw Node HTTP',
    sdkLog,
    sdkAdapterSHA256: sdkAdapter ? createHash('sha256').update(fs.readFileSync(sdkAdapter)).digest('hex') : null,
    hostedLauncherExecuted: false, linuxInferred: false, importMs: Number(importMs.toFixed(2)),
    syntheticEnv: { VERCEL: '1', SKIP_GCP_MONITORING: 'unset', project: 'demo-ejstore-artifact', emulators: 'loopback unreachable' },
    sdkAssets: 'Firestore + SecretManager fallback/gRPC constructors and WASM fingerprint executed offline',
    network: 'loopback-only transport guard; no service/metadata/provider requests', checks, chunkedDiagnostic,
  };
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
