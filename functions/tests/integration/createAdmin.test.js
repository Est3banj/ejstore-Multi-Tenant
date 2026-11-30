// createAdmin — integration bajo emuladores (firestore + auth).
// Verifica el contrato HTTP real vía errorStatusFor (api/src/errors.js):
// unauthenticated→401, permission-denied→403, invalid-argument→400, already-exists→409.

const admin = require('firebase-admin');
const { createAdmin } = require('../../auth');
const { errorStatusFor } = require('../../../api/src/errors');

const runId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

describe('createAdmin (emulator)', () => {
  let db;
  let auth;
  const tenantId = `tenant-ca-${runId}`;
  const missingTenantId = `no-existe-ca-${runId}`;
  const createdUids = [];
  const createdDocRefs = [];

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  beforeEach(async () => {
    const tenantRef = db.collection('tenants').doc(tenantId);
    await tenantRef.set({ name: 'CA Tenant', subdomain: tenantId, isActive: true });
    createdDocRefs.push(tenantRef);
  });

  afterAll(async () => {
    for (const uid of createdUids) {
      await auth.deleteUser(uid).catch(() => {});
    }
    for (const ref of createdDocRefs) {
      await ref.delete().catch(() => {});
    }
  });

  const superCtx = () => ({ auth: { uid: `sa-${runId}`, token: { role: 'superadmin' } } });
  const emailFor = (suffix) => `ca-${runId}-${suffix}@test.com`;

  const expectStatus = async (promise, code, status) => {
    const error = await promise.then(() => null, (e) => e);
    expect(error).not.toBeNull();
    expect(error.code).toBe(code);
    expect(errorStatusFor(error.code)).toBe(status);
    return error;
  };

  test('unauthenticated → unauthenticated (401)', async () => {
    await expectStatus(
      createAdmin({ email: emailFor('unauth'), password: 'password123', tenantId }, { auth: null }),
      'unauthenticated',
      401
    );
  });

  test('non-superadmin → permission-denied (403)', async () => {
    const context = { auth: { uid: `not-sa-${runId}`, token: { role: 'admin' } } };
    await expectStatus(
      createAdmin({ email: emailFor('notsa'), password: 'password123', tenantId }, context),
      'permission-denied',
      403
    );
  });

  test('missing fields → invalid-argument (400)', async () => {
    await expectStatus(
      createAdmin({ password: 'password123', tenantId }, superCtx()),
      'invalid-argument',
      400
    );
    await expectStatus(
      createAdmin({ email: emailFor('shortpw'), password: '1234567', tenantId }, superCtx()),
      'invalid-argument',
      400
    );
    await expectStatus(
      createAdmin({ email: emailFor('notenant'), password: 'password123' }, superCtx()),
      'invalid-argument',
      400
    );
  });

  test('tenant inexistente → invalid-argument (400), sin usuario creado', async () => {
    const email = emailFor('badtenant');
    await expectStatus(
      createAdmin({ email, password: 'password123', tenantId: missingTenantId }, superCtx()),
      'invalid-argument',
      400
    );

    await expect(auth.getUserByEmail(email)).rejects.toMatchObject({ code: 'auth/user-not-found' });
  });

  test('email ya registrado → already-exists (409)', async () => {
    const email = emailFor('dupe');
    const existing = await auth.createUser({ email, password: 'password123' });
    createdUids.push(existing.uid);

    const error = await expectStatus(
      createAdmin({ email, password: 'password123', tenantId }, superCtx()),
      'already-exists',
      409
    );
    expect(error.message).toBe('Ese email ya está registrado');
  });

  test('happy path: usuario creado + claims + users/{uid} escrito (role default admin)', async () => {
    const email = emailFor('happy');
    const result = await createAdmin({ email, password: 'password123', tenantId }, superCtx());
    createdUids.push(result.uid);

    expect(result).toMatchObject({ success: true });
    expect(typeof result.uid).toBe('string');

    const user = await auth.getUser(result.uid);
    expect(user.email).toBe(email);
    expect(user.customClaims).toEqual({ role: 'admin', tenantId });

    const userDoc = await db.collection('users').doc(result.uid).get();
    expect(userDoc.exists).toBe(true);
    expect(userDoc.data()).toMatchObject({ email, role: 'admin', tenantId });
    expect(userDoc.data().createdAt).toBeDefined();
    expect(userDoc.data().updatedAt).toBeDefined();
    createdDocRefs.push(db.collection('users').doc(result.uid));
  });

  test('role reseller → claims y users doc con role reseller', async () => {
    const email = emailFor('reseller');
    const result = await createAdmin(
      { email, password: 'password123', tenantId, role: 'reseller' },
      superCtx()
    );
    createdUids.push(result.uid);

    const user = await auth.getUser(result.uid);
    expect(user.customClaims).toEqual({ role: 'reseller', tenantId });

    const userDoc = await db.collection('users').doc(result.uid).get();
    expect(userDoc.data()).toMatchObject({ role: 'reseller', tenantId });
    createdDocRefs.push(db.collection('users').doc(result.uid));
  });
});
