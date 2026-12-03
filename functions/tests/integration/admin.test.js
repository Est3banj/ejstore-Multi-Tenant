// B14 (T1.11) — strict admin amount parsing + F16 server bounds (createReseller).
// Requires: Firebase Auth/Firestore emulators (claims read via getUserRole).

jest.mock('../../telegram', () => ({ sendTelegramAdminNotification: jest.fn().mockResolvedValue(true) }));
const admin = require('firebase-admin');
const { loadCustomerBalance, loadResellerBalance, createReseller, adminDeleteResellerByEmail } = require('../../admin');

const runId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

describe('B14/F16 — admin handlers strict validation (T1.11)', () => {
  let db;
  let auth;
  let adminUid;
  let customerId;
  let resellerId;
  const createdUids = [];
  const createdDocs = [];

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  beforeEach(async () => {
    adminUid = `admin-b14-${runId}-${Math.random().toString(36).slice(2, 8)}`;
    const user = await auth.createUser({
      email: `${adminUid}@test.com`,
      password: 'testpassword',
    });
    createdUids.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role: 'admin', tenantId: 'tenant-b14' });

    customerId = `customer-b14-${runId}`;
    await db.collection('customers').doc(customerId).set({
      tenantId: 'tenant-b14',
      email: 'customer-b14@test.com',
      balance: 1000,
    });
    createdDocs.push(db.collection('customers').doc(customerId));
    await db.collection('users').doc(customerId).set({ customerTenantId: 'tenant-b14' });
    createdDocs.push(db.collection('users').doc(customerId));

    resellerId = `reseller-b14-${runId}`;
    await db.collection('resellers').doc(resellerId).set({
      tenantId: 'tenant-b14',
      email: 'reseller-b14@test.com',
      name: 'Reseller B14',
      balance: 5000,
      isActive: true,
      commissionPercent: 10,
    });
    createdDocs.push(db.collection('resellers').doc(resellerId));
  });

  afterAll(async () => {
    for (const uid of createdUids) {
      await auth.deleteUser(uid).catch(() => {});
    }
    for (const ref of createdDocs) {
      await ref.delete().catch(() => {});
    }
    const txnSnap = await db.collection('balanceTransactions')
      .where('processedBy', '==', createdUids[0]).get().catch(() => null);
    if (txnSnap) {
      const batch = db.batch();
      txnSnap.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit().catch(() => {});
    }
  });

  const ctx = () => ({ auth: { uid: createdUids[createdUids.length - 1], token: { email: 'admin-b14@test.com' } } });

  describe('loadCustomerBalance — strict integer parse', () => {
    test('amount "1000abc" → MONTO_INVALIDO (no silent 1000)', async () => {
      await expect(loadCustomerBalance({ customerId, amount: '1000abc' }, ctx()))
        .rejects.toMatchObject({
          code: 'invalid-argument',
          message: 'Monto inválido; debe ser un número entero',
          details: { code: 'MONTO_INVALIDO' },
        });

      const doc = await db.collection('customers').doc(customerId).get();
      expect(doc.data().balance).toBe(1000);
    });

    test('amount 999 → MONTO_INVALIDO (below minimum)', async () => {
      await expect(loadCustomerBalance({ customerId, amount: 999 }, ctx()))
        .rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'MONTO_INVALIDO' } });
    });

    test('amount 1500.5 → MONTO_INVALIDO (non-integer)', async () => {
      await expect(loadCustomerBalance({ customerId, amount: 1500.5 }, ctx()))
        .rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'MONTO_INVALIDO' } });
    });

    test('valid amount loads balance as today', async () => {
      const result = await loadCustomerBalance({ customerId, amount: 5000, requestId: 'b14-stable-request' }, ctx());
      expect(result).toMatchObject({ success: true, newAmount: 5000, newBalance: 6000 });

      const doc = await db.collection('customers').doc(customerId).get();
      expect(doc.data().balance).toBe(6000);
    });
  });

  describe('loadResellerBalance — strict integer parse', () => {
    test('amount "1000abc" → MONTO_INVALIDO (no silent 1000)', async () => {
      await expect(loadResellerBalance({ resellerId, amount: '1000abc' }, ctx()))
        .rejects.toMatchObject({
          code: 'invalid-argument',
          message: 'Monto inválido; debe ser un número entero',
          details: { code: 'MONTO_INVALIDO' },
        });

      const doc = await db.collection('resellers').doc(resellerId).get();
      expect(doc.data().balance).toBe(5000);
    });
  });

  describe('createReseller — password strength + commission bounds', () => {
    test('weak password "123" → PASSWORD_DEBIL, no user created', async () => {
      await expect(createReseller({
        email: `weak-${runId}@test.com`,
        password: '123',
        name: 'Weak',
      }, ctx())).rejects.toMatchObject({
        code: 'invalid-argument',
        message: 'La contraseña debe tener mínimo 8 caracteres con letras y números',
        details: { code: 'PASSWORD_DEBIL' },
      });

      await expect(auth.getUserByEmail(`weak-${runId}@test.com`)).rejects.toMatchObject({ code: 'auth/user-not-found' });
    });

    test('commissionPercent 150 → COMISION_INVALIDA', async () => {
      await expect(createReseller({
        email: `comm-${runId}@test.com`,
        password: 'abcd1234',
        name: 'Comm',
        commissionPercent: 150,
      }, ctx())).rejects.toMatchObject({
        code: 'invalid-argument',
        message: 'La comisión debe estar entre 0 y 100',
        details: { code: 'COMISION_INVALIDA' },
      });

      await expect(auth.getUserByEmail(`comm-${runId}@test.com`)).rejects.toMatchObject({ code: 'auth/user-not-found' });
    });

    test('non-numeric commission "abc" → COMISION_INVALIDA', async () => {
      await expect(createReseller({
        email: `comm2-${runId}@test.com`,
        password: 'abcd1234',
        name: 'Comm',
        commissionPercent: 'abc',
      }, ctx())).rejects.toMatchObject({ details: { code: 'COMISION_INVALIDA' } });
    });

    test('valid reseller is created', async () => {
      const result = await createReseller({
        email: `ok-${runId}@test.com`,
        password: 'abcd1234',
        name: 'Valid Reseller',
        commissionPercent: 15,
      }, ctx());

      expect(result).toMatchObject({ success: true, email: `ok-${runId}@test.com` });
      createdUids.push(result.uid);

      const doc = await db.collection('resellers').doc(result.uid).get();
      expect(doc.exists).toBe(true);
      expect(doc.data().commissionPercent).toBe(15);
    });
  });

  describe('P0-4 — adminDeleteResellerByEmail: tenant + rol destino (auditoría A1)', () => {
    const p04Uids = [];
    const p04Docs = [];

    afterAll(async () => {
      for (const uid of p04Uids) {
        await auth.deleteUser(uid).catch(() => {});
      }
      for (const ref of p04Docs) {
        await ref.delete().catch(() => {});
      }
    });

    async function makeUser(role, tenantId, prefix) {
      const id = `${prefix}-${runId}-${Math.random().toString(36).slice(2, 6)}`;
      const user = await auth.createUser({ email: `${id}@test.com`, password: 'testpassword' });
      p04Uids.push(user.uid);
      await auth.setCustomUserClaims(user.uid, { role, tenantId });
      return user;
    }

    function ctxFor(uid, email) {
      return { auth: { uid, token: { email } } };
    }

    async function assertUserIntact(uid, { reseller = false, user = false } = {}) {
      await expect(auth.getUser(uid)).resolves.toMatchObject({ uid });
      if (reseller) expect((await db.collection('resellers').doc(uid).get()).exists).toBe(true);
      if (user) expect((await db.collection('users').doc(uid).get()).exists).toBe(true);
    }

    async function assertUserGone(uid) {
      await expect(auth.getUser(uid)).rejects.toMatchObject({ code: 'auth/user-not-found' });
      expect((await db.collection('resellers').doc(uid).get()).exists).toBe(false);
      expect((await db.collection('users').doc(uid).get()).exists).toBe(false);
    }

    test('admin tenant A borra reseller tenant B → rechazado, nada borrado', async () => {
      const caller = await makeUser('admin', 'tenant-a-p04', 'caller-a');
      const target = await makeUser('reseller', 'tenant-b-p04', 'target-b');
      await db.collection('resellers').doc(target.uid).set({ tenantId: 'tenant-b-p04', email: target.email, balance: 0, isActive: true });
      await db.collection('users').doc(target.uid).set({ tenantId: 'tenant-b-p04', role: 'reseller', email: target.email });
      p04Docs.push(db.collection('resellers').doc(target.uid), db.collection('users').doc(target.uid));

      await expect(adminDeleteResellerByEmail({ email: target.email }, ctxFor(caller.uid, caller.email)))
        .rejects.toMatchObject({
          code: 'permission-denied',
          details: { code: 'TENANT_DESTINO_NO_COINCIDE' },
        });

      await assertUserIntact(target.uid, { reseller: true, user: true });
    });

    test('admin tenant A borra un admin por email → DESTINO_NO_RESELLER, nada borrado', async () => {
      const caller = await makeUser('admin', 'tenant-a-p04', 'caller-a2');
      const target = await makeUser('admin', 'tenant-a-p04', 'target-admin');
      await db.collection('users').doc(target.uid).set({ tenantId: 'tenant-a-p04', role: 'admin', email: target.email });
      p04Docs.push(db.collection('users').doc(target.uid));

      await expect(adminDeleteResellerByEmail({ email: target.email }, ctxFor(caller.uid, caller.email)))
        .rejects.toMatchObject({
          code: 'permission-denied',
          details: { code: 'DESTINO_NO_RESELLER' },
        });

      await assertUserIntact(target.uid, { user: true });
      expect((await db.collection('resellers').doc(target.uid).get()).exists).toBe(false);
    });

    test('admin tenant A borra customer por email → DESTINO_NO_RESELLER', async () => {
      const caller = await makeUser('admin', 'tenant-a-p04', 'caller-a3');
      const target = await makeUser('customer', 'tenant-a-p04', 'target-cust');
      await db.collection('users').doc(target.uid).set({ tenantId: 'tenant-a-p04', role: 'customer', email: target.email });
      p04Docs.push(db.collection('users').doc(target.uid));

      await expect(adminDeleteResellerByEmail({ email: target.email }, ctxFor(caller.uid, caller.email)))
        .rejects.toMatchObject({ code: 'permission-denied', details: { code: 'DESTINO_NO_RESELLER' } });

      await assertUserIntact(target.uid, { user: true });
    });

    test('admin tenant A borra reseller A → OK (Auth + docs borrados)', async () => {
      const caller = await makeUser('admin', 'tenant-a-p04', 'caller-a4');
      const target = await makeUser('reseller', 'tenant-a-p04', 'target-a');
      await db.collection('resellers').doc(target.uid).set({ tenantId: 'tenant-a-p04', email: target.email, balance: 0, isActive: true });
      await db.collection('users').doc(target.uid).set({ tenantId: 'tenant-a-p04', role: 'reseller', email: target.email });
      p04Docs.push(db.collection('resellers').doc(target.uid), db.collection('users').doc(target.uid));

      const result = await adminDeleteResellerByEmail({ email: target.email }, ctxFor(caller.uid, caller.email));
      expect(result).toMatchObject({ success: true, message: expect.stringContaining(target.email) });

      await assertUserGone(target.uid);
    });

    test('superadmin borra reseller de OTRO tenant → OK (exención de tenant)', async () => {
      const superadmin = await makeUser('superadmin', null, 'super-p04');
      const target = await makeUser('reseller', 'tenant-x-p04', 'target-x');
      await db.collection('resellers').doc(target.uid).set({ tenantId: 'tenant-x-p04', email: target.email, balance: 0, isActive: true });
      await db.collection('users').doc(target.uid).set({ tenantId: 'tenant-x-p04', role: 'reseller', email: target.email });
      p04Docs.push(db.collection('resellers').doc(target.uid), db.collection('users').doc(target.uid));

      const result = await adminDeleteResellerByEmail({ email: target.email }, ctxFor(superadmin.uid, superadmin.email));
      expect(result).toMatchObject({ success: true });

      await assertUserGone(target.uid);
    });

    test('email inexistente → not-found (sin borrados parciales)', async () => {
      const caller = await makeUser('admin', 'tenant-a-p04', 'caller-a5');

      await expect(adminDeleteResellerByEmail({ email: 'nobody-here@test.com' }, ctxFor(caller.uid, caller.email)))
        .rejects.toMatchObject({ code: 'not-found', message: 'Usuario no encontrado' });
    });

    test('rol caller customer → permission-denied (sin tocar nada)', async () => {
      const caller = await makeUser('customer', 'tenant-a-p04', 'cust-caller');
      const target = await makeUser('reseller', 'tenant-a-p04', 'target-a2');
      await db.collection('resellers').doc(target.uid).set({ tenantId: 'tenant-a-p04', email: target.email, balance: 0, isActive: true });
      p04Docs.push(db.collection('resellers').doc(target.uid));

      await expect(adminDeleteResellerByEmail({ email: target.email }, ctxFor(caller.uid, caller.email)))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene permisos de admin' });

      await assertUserIntact(target.uid, { reseller: true });
    });
  });
});
