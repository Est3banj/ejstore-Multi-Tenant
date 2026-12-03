// B7.5 regression — getUserRole wiring: el registry debe despachar al handler
// puro getUserRoleHandler(data, context) (uid = data.uid || context.auth.uid),
// NO al helper getUserRole(uid). El bug pre-fix llamaba al helper como handler
// → uid = data = {} → auth.getUser({}) → role:null SIEMPRE, incluso con
// customClaims (evidencia smoke B7: "The uid must be a non-empty string").
//
// Unit: setup.js ya mockea firebase-admin globalmente → auth().getUser es un
// jest.fn() que devolvemos con customClaims (fixture barato, sin emulador).
// createApp + FN_REGISTRY reales → el dispatch Express y el envelope {result}
// corren intactos (mismo patrón que otpSlice: requirea api/src por CJS).
const { createApp } = require('../../../api/src/app');
const { FN_REGISTRY } = require('../../../api/src/registry');
const admin = require('firebase-admin');

const getUser = admin.auth().getUser;

function appFor(uid) {
  return createApp(FN_REGISTRY, {
    verifyBearer: async () => ({ uid, token: { email: `${uid}@test.com` } }),
  });
}

async function callGetUserRole(app) {
  const http = require('http');
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/getUserRole`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer stub' },
    body: JSON.stringify({ data: {} }),
  });
  const body = await res.json();
  await new Promise((r) => server.close(r));
  return { status: res.status, body };
}

describe('getUserRole wiring (regresión B7.5)', () => {
  it('el registry despacha a getUserRoleHandler (arity 2), no al helper (arity 1)', () => {
    const def = FN_REGISTRY.getUserRole;
    expect(def.auth).toBe('bearer');
    expect(typeof def.handler).toBe('function');
    expect(def.handler.length).toBe(2);
  });

  it('Bearer de usuario CON customClaims role → 200 {result:{role, tenantId, permissions}}', async () => {
    getUser.mockResolvedValue({
      customClaims: { role: 'admin', tenantId: 'tenant-1', permissions: ['recharge'] },
    });
    const { status, body } = await callGetUserRole(appFor('u-admin'));
    expect(status).toBe(200);
    expect(body).toEqual({
      result: { role: 'admin', tenantId: 'tenant-1', permissions: ['recharge'] },
    });
    // El uid viene del contexto bearer (context.auth.uid), NO de data={} → esto
    // fallaba con el helper: recibía {} y getUser devolvía role:null.
    expect(getUser).toHaveBeenCalledWith('u-admin');
  });

  it('Bearer de usuario SIN claims → 200 {result:{role:null,...}} (paridad callable)', async () => {
    getUser.mockResolvedValue({ customClaims: undefined });
    const { status, body } = await callGetUserRole(appFor('u-fresh'));
    expect(status).toBe(200);
    expect(body).toEqual({ result: { role: null, tenantId: null, permissions: [] } });
    expect(getUser).toHaveBeenCalledWith('u-fresh');
  });
});
