const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const { createRequire } = require('node:module');
const vm = require('node:vm');
const http = require('node:http');

const root = resolve(__dirname, '../..');
const origins = [
  'https://ejstore-web.web.app',
  'https://ejstore-web.firebaseapp.com',
  'https://admin.ejstreaming.shop',
  'https://ejstreaming.shop',
];

// Run the actual root wrapper, index, app, middleware, config and registry.
// Only infrastructure and legacy handlers are replaced. No Admin SDK or .env
// is loaded. Real EXPAND handlers use a read-only synthetic Firestore boundary.
function runtime(env = {}, databaseFails = false, overrides = {}) {
  const calls = { db: 0, auth: 0, init: 0 };
  const records = {
    'tenants/a': {},
    'services/s': { tenantId: 'a' },
    'purchases/p': { status: 'active', customerId: 'owner', tenantId: 'a', serviceId: 's', accountId: 'c' },
    [`public_links/${'A'.repeat(20)}`]: { status: 'active', purchaseId: 'p', serviceId: 's', accountId: 'c', accountIndex: 0,
      createdAt: new Date('2026-01-01'), expiresAt: new Date('2099-01-01'), credential: { password: 'NEVER-RETURN' } },
    'services/s/accounts/c': {
      status: 'sold', soldTo: 'owner', purchaseId: 'p',
      credential: { email: 'fixture@example.invalid', password: 'FICTIONAL', pin: 'EXCLUDED' },
    },
    ...overrides,
  };
  const ref = path => ({
    doc: id => ref(`${path}/${id}`),
    collection: name => ref(`${path}/${name}`),
    get: async () => {
      calls.db++;
      if (databaseFails) throw new Error('SYNTHETIC PRIVATE DB DETAIL');
      return { exists: path in records, data: () => records[path] };
    },
    where: () => ({ select: () => ({ get: async () => {
      calls.db++;
      return { docs: [] };
    } }) }),
  });
  const db = { collection: ref };
  db.runTransaction = async fn => fn({ get: r => r.get(),
    create: () => {}, update: () => {},
  });
  const admin = {
    getAdmin: () => { calls.init++; },
    auth: () => ({ verifyIdToken: async token => {
      calls.auth++;
      if (token === 'synthetic-other') return { uid: 'other', tenantId: 'b' };
      if (token !== 'synthetic-owner') throw new Error('fixture invalid token');
      return { uid: 'owner' };
    } }),
  };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const localRequire = createRequire(file);
    const requireIsolated = name => {
      if (name === 'express') return require('express');
      const target = localRequire.resolve(name);
      if (target === resolve(root, 'api/src/firebaseAdmin.js')) return admin;
      if (target === resolve(root, 'functions/config.js')) return { db, createModuleLogger: () => ({}) };
      if (file === resolve(root, 'functions/accounts.js') && ['../auth', './auth', './services/notificationTriggers'].includes(name)) return {};
      if (file === resolve(root, 'api/src/registry.js') && !['../../functions/availability', '../../functions/accounts'].includes(name)) {
        return new Proxy({}, { get: () => () => { throw new Error('Legacy handler must not run'); } });
      }
      if (target.startsWith(`${root}/api/`) || target === resolve(root, 'api.cjs') ||
          target === resolve(root, 'functions/availability.js') || target === resolve(root, 'functions/accounts.js')) return load(target);
      return localRequire(name);
    };
    const execute = vm.runInThisContext(`(function(require,module,exports,process,__dirname){${readFileSync(file, 'utf8')}\n})`, { filename: file });
    execute(requireIsolated, module, module.exports, { env: { NODE_ENV: 'production', ...env } }, dirname(file));
    return module.exports;
  }
  const app = load(resolve(root, 'api.cjs'));
  return { app, calls, config: load(resolve(root, 'api/src/config.js')), middleware: load(resolve(root, 'api/src/middleware.js')), registry: load(resolve(root, 'api/src/registry.js')).FN_REGISTRY };
}

async function request(instance, options = {}) {
  const server = instance.app.listen(0, '127.0.0.1');
  await new Promise((yes, no) => { server.once('listening', yes); server.once('error', no); });
  try {
    return await new Promise((yes, no) => {
      const req = http.request({
        hostname: '127.0.0.1', port: server.address().port,
        path: options.path || '/api/getStockAvailability', method: options.method || 'POST',
        headers: { 'Content-Type': 'application/json', ...options.headers },
      }, res => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { text += chunk; });
        res.on('end', () => yes({ status: res.statusCode, headers: res.headers, text, body: text ? JSON.parse(text) : null }));
      });
      req.on('error', no);
      req.end(options.raw ?? JSON.stringify(options.body ?? { data: { tenantId: 'a', serviceId: 's' } }));
    });
  } finally {
    await new Promise((yes, no) => server.close(error => error ? no(error) : yes()));
  }
}

test('real public account handler remains anonymous and returns only existing consumer contract after validation', async () => {
  const r = runtime({ ALLOWED_ORIGINS: 'https://tenant.example.invalid' });
  const response = await request(r, { path: '/api/getPublicAccount', headers: { Origin: 'https://tenant.example.invalid' }, body: { data: { token: 'A'.repeat(20) } } });
  assert.equal(response.status, 200);
  assert.equal(response.body.result.success, true);
  assert.deepEqual(Object.keys(response.body.result).sort(), ['success', 'account', 'lastEmail', 'codeAvailability'].sort());
  assert.deepEqual(Object.keys(response.body.result.account).sort(), ['credential', 'serviceName', 'status', 'createdAt', 'expiresAt'].sort());
  assert.deepEqual(response.body.result.account.credential, { email: 'fixture@example.invalid', password: 'FICTIONAL' });
  assert.equal(response.body.result.lastEmail, null);
  assert.equal(response.body.result.codeAvailability, 'unavailable');
  assert.equal(response.text.includes('NEVER-RETURN'), false);
  assert.equal(response.headers['cache-control'], 'private, no-store');
  assert.match(response.headers.vary, /Origin/);
  assert.equal(r.calls.auth, 0);
});

test('public capability is independent of another signed session, while selectors and expiry fail generically', async () => {
  const base = { path: '/api/getPublicAccount', headers: { Authorization: 'Bearer synthetic-other' },
    body: { data: { token: 'A'.repeat(20) } } };
  const r = runtime();
  assert.equal((await request(r, base)).status, 200);
  assert.equal(r.calls.auth, 1, 'optional Bearer verification remains unchanged; it cannot override capability scope');
  const privateResult = await request(runtime(), { path: '/api/getPurchaseCredentials', headers: base.headers, body: { data: { purchaseId: 'p' } } });
  assert.equal(privateResult.status, 404, 'another signed user still cannot use private purchase recovery');
  for (const body of [{ data: { token: 'A'.repeat(20), tenantId: 'b' } }, { data: { token: '../bad' } }]) {
    const rejected = await request(runtime(), { ...base, body });
    assert.equal(rejected.status, 404);
    assert.equal(rejected.body.error.message, 'Link no disponible');
    assert.equal(rejected.text.includes('FICTIONAL'), false);
  }
  const expired = runtime({}, false, { [`public_links/${'A'.repeat(20)}`]: { status: 'active', expiresAt: new Date('2000-01-01') } });
  const result = await request(expired, base);
  assert.equal(result.status, 404); assert.equal(expired.calls.db, 1);
  assert.equal(result.text.includes('FICTIONAL'), false);
});

test('public HTTP response scopes bulk shared-parent PINs and never returns SMTP or link payload', async () => {
  const r = runtime({}, false, {
    'purchases/p': { status: 'active', customerId: 'owner', tenantId: 'a', serviceId: 's', profiles: [
      { accountId: 'c', profileId: 'own', assignmentId: 'p_0' },
      { accountId: 'c', profileId: 'sibling', assignmentId: 'p_1', credential: { password: 'SIBLING-PRIVATE' } },
    ] },
    [`public_links/${'A'.repeat(20)}`]: { status: 'active', purchaseId: 'p', serviceId: 's', accountId: 'c',
      profileId: 'own', accountIndex: 0, assignmentId: 'p_0', expiresAt: new Date('2099-01-01'), credential: { password: 'OLD-PAYLOAD' } },
    'services/s/accounts/c': { status: 'available', credential: { email: 'fixture@example.invalid', password: 'FICTIONAL', smtp: 'SMTP-PRIVATE', profilePin: 'PARENT-PRIVATE' } },
    'services/s/accounts/c/profiles/own': { status: 'sold', soldTo: 'owner', purchaseId: 'p_0', name: 'Own profile', pin: 'OWN-PIN' },
    'services/s/accounts/c/profiles/sibling': { status: 'sold', soldTo: 'owner', purchaseId: 'p_1', pin: 'SIBLING-PIN' },
  });
  const response = await request(r, { path: '/api/getPublicAccount', body: { data: { token: 'A'.repeat(20) } } });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.result.account.credential, { email: 'fixture@example.invalid', password: 'FICTIONAL', profileName: 'Own profile', profilePin: 'OWN-PIN' });
  for (const hidden of ['SIBLING-', 'SMTP-PRIVATE', 'PARENT-PRIVATE', 'OLD-PAYLOAD']) assert.equal(response.text.includes(hidden), false);
});

test('missing public credential returns unavailable without a fake code; private role endpoint still requires auth', async () => {
  const r = runtime({}, false, { 'services/s/accounts/c': { status: 'sold', soldTo: 'owner', purchaseId: 'p' } });
  const response = await request(r, { path: '/api/getPublicAccount', body: { data: { token: 'A'.repeat(20) } } });
  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, 'unavailable');
  assert.equal('result' in response.body, false);
  const role = runtime();
  assert.equal((await request(role, { path: '/api/getUserRole', body: { data: {} } })).status, 401);
  assert.equal(role.calls.db, 0);
});

test('public link errors, JSON errors, CORS and preflight all carry no-store; unavailable links are indistinguishable', async () => {
  for (const options of [
    { body: { data: null }, status: 404 },
    { body: { data: { token: '../bad' } }, status: 404 },
    { body: { data: { token: 'Z'.repeat(20) } }, status: 404 },
    { raw: '{', status: 400 },
    { headers: { Origin: 'https://evil.example.invalid' }, status: 403 },
    { method: 'OPTIONS', headers: { Origin: origins[0] }, status: 204 },
  ]) {
    const r = runtime();
    const response = await request(r, { path: '/api/getPublicAccount', ...options });
    assert.equal(response.status, options.status);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.match(response.headers.vary, /Origin/);
    if (options.status === 404) assert.equal(response.body.error.message, 'Link no disponible');
  }
  const response = await request(runtime({}, true), { path: '/api/getPublicAccount', body: { data: { token: 'A'.repeat(20) } } });
  assert.equal(response.status, 503); assert.equal(response.headers['cache-control'], 'private, no-store');
  assert.equal(response.text.includes('PRIVATE'), false);
  const privateResponse = await request(runtime(), { path: '/api/createPublicLink', body: { data: { purchaseId: 'p', accountIndex: 0 } } });
  assert.equal(privateResponse.status, 401); assert.equal(privateResponse.headers['cache-control'], 'private, no-store');
});

test('public lookup process limiter bounds repeated guesses, ignores spoofed forwarding and resets at window boundary', async () => {
  let now = 1000, next = 0;
  const limiter = runtime().middleware.createPublicLookupLimiter(() => now, 2);
  const response = { setHeader: () => {}, status(code) { this.code = code; return this; }, json() {} };
  const req = { method: 'POST', path: '/api/getPublicAccount', ip: '127.0.0.1', headers: { 'x-forwarded-for': 'spoof' } };
  limiter(req, response, () => next++); limiter(req, response, () => next++);
  limiter({ ...req, path: '/api/%67etPublicAccount/', headers: { 'x-forwarded-for': 'different-spoof' } }, response, () => next++);
  assert.equal(next, 2); assert.equal(response.code, 429);
  now += 60000; limiter(req, response, () => next++); assert.equal(next, 3);
});

test('actual HTTP creation requires the purchase owner and returns only an opaque token', async () => {
  const options = { path: '/api/createPublicLink', headers: { Authorization: 'Bearer synthetic-owner' }, body: { data: { purchaseId: 'p', accountIndex: 0 } } };
  const response = await request(runtime(), options);
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(response.body.result), ['token']);
  assert.match(response.body.result.token, /^[a-f0-9]{64}$/);
  assert.equal(response.headers['cache-control'], 'private, no-store');
  const other = runtime({}, false, { 'purchases/p': { status: 'active', customerId: 'other', tenantId: 'a', serviceId: 's', accountId: 'c' } });
  assert.equal((await request(other, options)).status, 404);
});

test('root wrapper initializes once and exposes 54 callable routes including server ticket writers', () => {
  const lock = JSON.parse(readFileSync(resolve(root, 'api/package-lock.json'), 'utf8'));
  assert.equal(require('express/package.json').version, lock.packages['node_modules/express'].version);
  const r = runtime();
  assert.equal(r.calls.init, 1);
  assert.equal(Object.keys(r.registry).length, 54);
  for (const name of ['getWompiConfig', 'saveWompiConfig', 'getWompiAvailability',
    'getWompiQuote', 'createWompiCheckout', 'reconcileWompiPayment', 'createTicket', 'closeTicket']) {
    assert.equal(r.registry[name].auth, 'bearer');
    assert.equal(typeof r.registry[name].handler, 'function');
  }
  assert.equal(r.registry.getStockAvailability.auth, 'none');
  assert.equal(r.registry.getPurchaseCredentials.auth, 'bearer');
});

test('production env is additive, trimmed and deduplicated; custom domains remain exact', () => {
  const r = runtime({ ALLOWED_ORIGINS: ` https://tenant.example.invalid, ${origins[2]},,` });
  assert.deepEqual(r.config.getAllowedOrigins(), [...origins, 'https://tenant.example.invalid']);
  assert.deepEqual(runtime({ ALLOWED_ORIGINS: '' }).config.getAllowedOrigins(), origins);
  assert.equal(r.config.getAllowedOrigins().some(origin => origin.includes('localhost')), false);
  assert.ok(runtime({ NODE_ENV: 'development' }).config.getAllowedOrigins().includes('http://localhost:5173'));
});

for (const origin of origins) {
  test(`production preflight accepts POST + Authorization + Content-Type: ${origin}`, async () => {
    const r = runtime();
    const response = await request(r, { method: 'OPTIONS', path: '/api/getPurchaseCredentials', headers: {
      Origin: origin, 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type',
    } });
    assert.equal(response.status, 204);
    assert.equal(response.headers['access-control-allow-origin'], origin);
    assert.equal(response.headers['access-control-allow-methods'], 'POST, OPTIONS');
    assert.equal(response.headers['access-control-allow-headers'], 'Content-Type, Authorization');
    assert.equal(response.headers['access-control-allow-credentials'], undefined);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.match(response.headers.vary, /Origin/);
    assert.equal(r.calls.db + r.calls.auth, 0);
  });
}

test('foreign, suffix-spoofed, opaque, non-TLS and localhost origins never reach handlers', async () => {
  for (const origin of ['https://evil.example.invalid', `${origins[2]}.evil.invalid`, 'null', 'http://admin.ejstreaming.shop', 'http://localhost:5173']) {
    const r = runtime();
    for (const method of ['POST', 'OPTIONS']) {
      const response = await request(r, { method, headers: { Origin: origin } });
      assert.equal(response.status, method === 'POST' ? 403 : 204);
      assert.equal(response.headers['access-control-allow-origin'], undefined);
      assert.equal(response.text.includes(origin), false);
      assert.match(response.headers.vary, /Origin/);
    }
    assert.equal(r.calls.db + r.calls.auth, 0);
  }
});

test('explicit custom origin works; its siblings and suffixes do not', async () => {
  const origin = 'https://tenant.example.invalid';
  const r = runtime({ ALLOWED_ORIGINS: origin });
  assert.equal((await request(r, { headers: { Origin: origin } })).status, 200);
  for (const other of ['https://other.example.invalid', `${origin}.evil.invalid`]) {
    assert.equal((await request(r, { headers: { Origin: other } })).status, 403);
  }
});

test('public POST uses actual aggregate, no credentials or wildcard CORS', async () => {
  for (const origin of [origins[2], origins[3]]) {
    const response = await request(runtime(), { headers: { Origin: origin } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { result: { available: 0 } });
    assert.equal(response.headers['access-control-allow-origin'], origin);
    assert.equal(response.headers['access-control-allow-credentials'], undefined);
    assert.equal(response.headers['cache-control'], undefined);
  }
});

test('absent Origin preserves server-to-server public and authenticated access', async () => {
  const r = runtime();
  const publicResponse = await request(r);
  assert.equal(publicResponse.status, 200);
  assert.equal(publicResponse.headers['access-control-allow-origin'], undefined);
  const privateResponse = await request(r, { path: '/api/getPurchaseCredentials',
    headers: { Authorization: 'Bearer synthetic-owner' }, body: { data: { purchaseId: 'p' } } });
  assert.equal(privateResponse.status, 200);
  assert.deepEqual(privateResponse.body, { result: { credential: { email: 'fixture@example.invalid', password: 'FICTIONAL' } } });
  assert.equal(privateResponse.headers['cache-control'], 'private, no-store');
});

test('private missing/invalid Bearer fails before database access, with no-store and CORS', async () => {
  for (const origin of [origins[2], origins[3]]) {
    for (const authorization of [undefined, 'Bearer invalid', 'Basic synthetic-owner']) {
      const r = runtime();
      const response = await request(r, { path: '/api/getPurchaseCredentials', headers: {
        Origin: origin, ...(authorization ? { Authorization: authorization } : {}),
      } });
      assert.equal(response.status, 401);
      assert.equal(response.body.error.code, 'unauthenticated');
      assert.equal(response.headers['cache-control'], 'private, no-store');
      assert.equal(response.headers['access-control-allow-origin'], origin);
      assert.equal(r.calls.db, 0);
    }
  }
});

test('private auth success, not-found, invalid JSON and rejected origin all stay no-store', async () => {
  for (const scenario of [
    { status: 200, body: { data: { purchaseId: 'p' } } },
    { status: 404, body: { data: { purchaseId: 'missing' } } },
    { status: 400, raw: '{' },
    { status: 403, headers: { Origin: 'https://evil.invalid' } },
  ]) {
    const response = await request(runtime(), { ...scenario, path: '/api/getPurchaseCredentials', headers: {
      Origin: origins[2], Authorization: 'Bearer synthetic-owner', ...scenario.headers,
    } });
    assert.equal(response.status, scenario.status);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    if (scenario.status === 403) assert.equal(response.headers['access-control-allow-origin'], undefined);
  }
});

test('HTTP envelope validation does not turn invalid inputs into zero stock', async () => {
  const r = runtime();
  const response = await request(r, { body: { tenantId: 'a', serviceId: 's' } });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'invalid-argument');
  assert.equal(r.calls.db, 0);
});

test('Express trailing slash and encoded route aliases cannot bypass private no-store', async () => {
  for (const path of ['/api/getPurchaseCredentials/', '/api/%67etPurchaseCredentials']) {
    const response = await request(runtime(), { path, headers: { Authorization: 'Bearer synthetic-owner' }, body: { data: { purchaseId: 'p' } } });
    assert.equal(response.status, 200);
    assert.equal(response.headers['cache-control'], 'private, no-store');
  }
});

test('real HTTP database failures map to generic 503, never zero or leaked detail', async () => {
  for (const path of ['/api/getStockAvailability', '/api/getPurchaseCredentials']) {
    const response = await request(runtime({}, true), { path, headers: {
      Origin: origins[2], Authorization: 'Bearer synthetic-owner',
    }, body: { data: path.endsWith('Credentials') ? { purchaseId: 'p' } : { tenantId: 'a', serviceId: 's' } } });
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, 'unavailable');
    assert.equal(response.text.includes('PRIVATE DB DETAIL'), false);
    assert.equal(response.headers['access-control-allow-origin'], origins[2]);
    if (path.endsWith('Credentials')) assert.equal(response.headers['cache-control'], 'private, no-store');
  }
});

test('health and OPTIONS do not establish that a POST route exists', async () => {
  const r = runtime();
  assert.equal((await request(r, { path: '/api/health', method: 'GET' })).status, 200);
  assert.equal((await request(r, { path: '/api/notRegistered', method: 'OPTIONS', headers: { Origin: origins[0] } })).status, 204);
  assert.equal((await request(r, { path: '/api/notRegistered' })).status, 404);
});
