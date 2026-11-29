'use strict';
const assert = require('node:assert/strict');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
let port, attemptedExternalConnections = 0;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = Array.isArray(args[0]) ? args[0][0] : net._normalizeArgs(args)[0];
  if (!port || opts.host !== '127.0.0.1' || Number(opts.port) !== port) {
    attemptedExternalConnections++;
    throw new Error('PACKAGED_API_TEST_FORBIDS_EXTERNAL_NETWORK');
  }
  return connect.apply(this, args);
};
// Block alternative outbound APIs before loading any application dependency.
const dgram = require('node:dgram');
dgram.createSocket = () => { attemptedExternalConnections++; throw new Error('UDP_FORBIDDEN'); };
globalThis.fetch = () => { attemptedExternalConnections++; throw new Error('FETCH_FORBIDDEN'); };
async function main() {
  assert.equal(process.platform, 'linux');
  assert.equal(process.arch, 'x64');
  const root = path.resolve(process.argv[2]);
  const config = require(path.join(root, '.vc-config.json'));
  assert.equal(config.runtime, 'nodejs22.x');
  assert.equal(config.architecture, 'x86_64');
  assert.deepEqual(config.environment, {});
  const entry = path.resolve(root, config.handler);
  assert.ok(entry.startsWith(`${root}${path.sep}`));
  const app = require(entry);
  const admin = require(path.join(root, 'node_modules/firebase-admin'));
  assert.equal(admin.apps.length, 1);
  assert.equal(admin.app().options.projectId, 'demo-ejstore-boot');
  const { FN_REGISTRY } = require(path.join(root, 'api/src/registry.js'));
  assert.equal(Object.keys(FN_REGISTRY).length, 52);
  for (const row of Object.values(FN_REGISTRY)) assert.equal(typeof row.handler, 'function');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((yes, no) => { server.once('listening', yes); server.once('error', no); });
  port = server.address().port;
  const request = (method, url, headers = {}, body) => new Promise((yes, no) => {
    const req = http.request({hostname:'127.0.0.1', port, method, path:url, headers, agent:false}, res => {
      let body = '';
      res.on('data', part => { body += part; });
      res.on('end', () => yes({status:res.statusCode, headers:res.headers, body}));
    });
    req.on('error', no); req.end(body);
  });
  const probes = [];
  try {
    const health = await request('GET', '/api/health');
    assert.equal(health.status, 200); assert.deepEqual(JSON.parse(health.body), {status:'ok'});
    probes.push({name:'health', status:health.status});
    const unauth = await request('POST', '/api/getUserRole');
    assert.equal(unauth.status, 401); probes.push({name:'unauthenticated',status:unauth.status});
    for (const origin of ['https://ejstreaming.shop', 'https://admin.ejstreaming.shop', 'https://ejstore-web.web.app']) {
      const cors = await request('OPTIONS', '/api/getUserRole', {Origin:origin, 'Access-Control-Request-Method':'POST'});
      assert.equal(cors.status, 204); assert.equal(cors.headers['access-control-allow-origin'], origin);
      probes.push({name:'cors',origin,status:cors.status});
    }
    const bad = await request('POST', '/api/getUserRole', {Origin:'https://untrusted.invalid'});
    assert.equal(bad.status,403); assert.equal(bad.headers['access-control-allow-origin'],undefined);
    probes.push({name:'untrusted-origin',status:bad.status});
    assert.equal((await request('POST','/api/nonexistent')).status,404);
    const recovery = await request('POST','/api/getPurchaseCredentials');
    assert.equal(recovery.status,401); assert.equal(recovery.headers['cache-control'],'private, no-store');
    probes.push({name:'private-recovery-no-store',status:recovery.status});
    const malformed = await request('POST','/api/getPublicAccount',{'Content-Type':'application/json'},JSON.stringify({data:{token:'bad'}}));
    assert.equal(malformed.status,404); assert.equal(malformed.headers['cache-control'],'private, no-store');
    probes.push({name:'malformed-public-capability-no-store',status:malformed.status});
    assert.equal(attemptedExternalConnections,0);
    // Ensure require() did not silently resolve dependencies from recipe/source ancestors.
    for (const loaded of Object.keys(require.cache)) {
      if (loaded !== __filename) assert.ok(loaded.startsWith(`${root}${path.sep}`), loaded);
    }
    console.log(JSON.stringify({status:'PASS', node:process.version, platform:process.platform,
      packagedHandler:config.handler, runtime:config.runtime, architecture:config.architecture,
      registry:52, realAdminApps:admin.apps.length, attemptedExternalConnections, probes},null,2));
  } finally {
    await new Promise(yes => server.close(yes));
    await Promise.all(admin.apps.map(a => a.delete()));
  }
}
main().catch(e => { console.error(e); process.exitCode=1; });
