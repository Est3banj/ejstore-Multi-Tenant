// Executed only inside a fresh source fixture with real installed dependencies.
// No SDK/module substitutions; no credentials, .env, ADC or remote application IO.
const assert = require('node:assert/strict');
const net = require('node:net');
const http = require('node:http');
const { resolve } = require('node:path');

let port;
let blockedConnections = 0;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : net._normalizeArgs(args)[0];
  if (options.host !== '127.0.0.1' || Number(options.port) !== port || !port) {
    blockedConnections++;
    throw new Error('BOOT_TEST_FORBIDS_APPLICATION_NETWORK');
  }
  return connect.apply(this, args);
};

async function main() {
  const root = process.cwd();
  const app = require(resolve(root, 'api.cjs'));
  assert.equal(typeof app, 'function');
  const admin = require(resolve(root, 'node_modules/firebase-admin'));
  assert.equal(admin.apps.length, 1);
  assert.equal(admin.app().options.projectId, 'demo-ejstore-boot');
  const { FN_REGISTRY } = require(resolve(root, 'api/src/registry'));
  for (const [name, definition] of Object.entries(FN_REGISTRY)) {
    assert.equal(typeof definition.handler, 'function', `Missing handler: ${name}`);
  }
  const server = app.listen(0, '127.0.0.1');
  await new Promise((yes, no) => { server.once('listening', yes); server.once('error', no); });
  port = server.address().port;
  const request = (method, path, headers = {}) => new Promise((yes, no) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers, agent: false }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => yes({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', no);
    req.end();
  });
  try {
    const health = await request('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(JSON.parse(health.body), { status: 'ok' });
    const unauth = await request('POST', '/api/getUserRole');
    assert.equal(unauth.status, 401);
    const cors = await request('OPTIONS', '/api/getUserRole', {
      Origin: 'https://ejstore-web.web.app', 'Access-Control-Request-Method': 'POST',
    });
    assert.equal(cors.status, 204);
    assert.equal(cors.headers['access-control-allow-origin'], 'https://ejstore-web.web.app');
    const forbidden = await request('POST', '/api/getUserRole', {
      Origin: 'https://untrusted.invalid',
    });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.headers['access-control-allow-origin'], undefined);
    assert.equal((await request('POST', '/api/nonexistent')).status, 404);
    assert.equal(blockedConnections, 0);
    console.log(JSON.stringify({ boot: 'PASS', node: process.version, registry: Object.keys(FN_REGISTRY).length,
      health: 200, unauth: 401, cors: 204, forbiddenOrigin: 403, unknownRoute: 404,
      realAdminApps: admin.apps.length, blockedConnections }));
  } finally {
    await new Promise((yes, no) => server.close(error => error ? no(error) : yes()));
    await Promise.all(admin.apps.map(instance => instance.delete()));
  }
}

main().catch(error => {
  // Output only loader diagnostics and local source frames; never arbitrary SDK data.
  console.error(JSON.stringify({ boot: 'FAIL', name: error.name, code: error.code,
    missingModule: /^Cannot find module '([^']+)'/.exec(error.message)?.[1],
    assertion: error.code === 'ERR_ASSERTION' ? error.message : undefined,
    frames: error.stack?.split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8) }));
  process.exitCode = 1;
});
