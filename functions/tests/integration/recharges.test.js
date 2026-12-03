// Recharges Integration Tests - Run with Firebase Emulator

// Delivery channels are tested in notificationTriggers.test.js. This boundary
// mock verifies awaiting, committed-success semantics, and business deduplication.
jest.mock('../../services/notificationTriggers', () => ({
  notifyNewRechargeOnce: jest.fn().mockResolvedValue({ notified: false }),
}));

jest.mock('../../services/connectionPool', () => ({
  imapPool: {
    getConnection: jest.fn(),
    releaseConnection: jest.fn(),
    getPoolKey: jest.fn((tenantId) => `imap-${tenantId}`),
  },
  smtpPool: {
    getTransporter: jest.fn(),
    releaseTransporter: jest.fn(),
  },
  shutdownAll: jest.fn(),
}));

// Boundary mock (mismo patrón notificationTriggers/diamondOrders): builders
// reales vía requireActual para golden-parity; sendEmail mockeado para asserts.
jest.mock('../../email', () => {
  const actual = jest.requireActual('../../email');
  return {
    ...actual,
    sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  };
});

const admin = require('firebase-admin');
const { imapPool } = require('../../services/connectionPool');
const { notifyNewRechargeOnce } = require('../../services/notificationTriggers');
const { sendEmail, buildRechargeApprovedEmail } = require('../../email');
const {
  createRechargeRequest,
  processRecharge,
  checkRechargePayment,
  getRechargeHistory,
} = require('../../recharges');

describe('Recharges Integration Tests', () => {
  let db;
  let auth;
  let tenantId;
  let customerId;
  let resellerId;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  beforeEach(async () => {
    // T5.1 (R-B fix): whole-collection wipes removed — customerId/resellerId are
    // fresh unique doc ids per test and every query in this suite is scoped to
    // them, so wiping shared collections only raced other suites.
    sendEmail.mockClear();
    sendEmail.mockResolvedValue({ ok: true });
    notifyNewRechargeOnce.mockReset();
    notifyNewRechargeOnce.mockResolvedValue({ notified: false });

    tenantId = 'tenant-test-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);

    // createRechargeRequest valida que el tenant resuelto exista (fix post-cutover).
    await db.collection('tenants').doc(tenantId).set({
      name: 'Test Tenant',
      isActive: true,
      createdAt: admin.firestore.Timestamp.now(),
    });

    const customerRef = await db.collection('customers').add({
      tenantId,
      email: 'customer@test.com',
      phone: '+573001234567',
      balance: 10000,
      createdAt: admin.firestore.Timestamp.now(),
    });
    customerId = customerRef.id;
    await db.collection('users').doc(customerId).set({ customerTenantId: tenantId });

    const resellerRef = await db.collection('resellers').add({
      tenantId,
      email: 'reseller@test.com',
      name: 'Test Reseller',
      balance: 100000,
      isActive: true,
      commissionPercent: 10,
      createdAt: admin.firestore.Timestamp.now(),
    });
    resellerId = resellerRef.id;
  });

  describe('Recharge Request Flow', () => {
    test('creates recharge request from customer', async () => {
      const requestData = {
        customerId,
        tenantId,
        amount: 50000,
        method: 'nequi',
        phoneNumber: '+573001234567',
        reference: 'REF123456',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      };

      const requestRef = await db.collection('rechargeRequests').add(requestData);
      const requestDoc = await requestRef.get();

      expect(requestDoc.exists).toBe(true);
      expect(requestDoc.data()).toMatchObject({
        customerId,
        tenantId,
        amount: 50000,
        status: 'pending',
      });
    });

    test('admin approves recharge request', async () => {
      const requestRef = await db.collection('rechargeRequests').add({
        customerId,
        tenantId,
        amount: 50000,
        method: 'nequi',
        phoneNumber: '+573001234567',
        reference: 'REF123456',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      await requestRef.update({
        status: 'approved',
        approvedBy: 'admin@test.com',
        approvedAt: admin.firestore.Timestamp.now(),
      });

      await db.runTransaction(async (transaction) => {
        const customerRef = db.collection('customers').doc(customerId);
        const customerDoc = await transaction.get(customerRef);
        const currentBalance = customerDoc.data().balance || 0;
        transaction.update(customerRef, { balance: currentBalance + 50000 });
      });

      await db.collection('balanceTransactions').add({
        customerId,
        amount: 50000,
        type: 'recharge',
        description: 'Recarga aprobada - Nequi',
        reference: 'REF123456',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(60000);

      const requestDoc = await requestRef.get();
      expect(requestDoc.data().status).toBe('approved');

      const txnSnap = await db.collection('balanceTransactions')
        .where('customerId', '==', customerId)
        .where('type', '==', 'recharge')
        .get();
      expect(txnSnap.size).toBe(1);
      expect(txnSnap.docs[0].data().amount).toBe(50000);
    });

    test('admin rejects recharge request', async () => {
      const requestRef = await db.collection('rechargeRequests').add({
        customerId,
        tenantId,
        amount: 50000,
        method: 'nequi',
        phoneNumber: '+573001234567',
        reference: 'REF123456',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      await requestRef.update({
        status: 'rejected',
        rejectedBy: 'admin@test.com',
        rejectedAt: admin.firestore.Timestamp.now(),
        rejectionReason: 'Invalid reference',
      });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(10000);

      const requestDoc = await requestRef.get();
      expect(requestDoc.data().status).toBe('rejected');
    });
  });

  describe('Reseller Balance Load', () => {
    test('admin loads balance to reseller', async () => {
      await db.runTransaction(async (transaction) => {
        const resellerRef = db.collection('resellers').doc(resellerId);
        const resellerDoc = await transaction.get(resellerRef);
        const currentBalance = resellerDoc.data().balance || 0;
        transaction.update(resellerRef, { balance: currentBalance + 200000 });
      });

      await db.collection('balanceTransactions').add({
        customerId: resellerId,
        amount: 200000,
        type: 'reseller_load',
        description: 'Carga de saldo manual',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const resellerDoc = await db.collection('resellers').doc(resellerId).get();
      expect(resellerDoc.data().balance).toBe(300000);
    });
  });

  describe('Balance Transaction History', () => {
    test('maintains transaction history for customer', async () => {
      // Distinct createdAt: identical Timestamp.now() ties make orderBy('createdAt','asc')
      // order by doc path (auto-IDs are not monotonic) — deterministic timestamps required.
      const base = Date.now();
      const transactions = [
        { customerId, amount: 50000, type: 'recharge', createdAt: admin.firestore.Timestamp.fromMillis(base) },
        { customerId, amount: -10000, type: 'purchase', createdAt: admin.firestore.Timestamp.fromMillis(base + 1000) },
        { customerId, amount: 25000, type: 'recharge', createdAt: admin.firestore.Timestamp.fromMillis(base + 2000) },
      ];

      const batch = db.batch();
      transactions.forEach(txn => {
        const ref = db.collection('balanceTransactions').doc();
        batch.set(ref, txn);
      });
      await batch.commit();

      const txnSnap = await db.collection('balanceTransactions')
        .where('customerId', '==', customerId)
        .orderBy('createdAt', 'asc')
        .get();

      expect(txnSnap.size).toBe(3);
      const amounts = txnSnap.docs.map(d => d.data().amount);
      expect(amounts).toEqual([50000, -10000, 25000]);
    });
  });

  describe('Concurrent Recharge Handling', () => {
    test('handles multiple pending requests for same customer', async () => {
      const batch = db.batch();
      for (let i = 0; i < 3; i++) {
        const ref = db.collection('rechargeRequests').doc();
        batch.set(ref, {
          customerId,
          tenantId,
          amount: 10000 * (i + 1),
          method: 'nequi',
          reference: `REF${i}`,
          status: 'pending',
          createdAt: admin.firestore.Timestamp.now(),
        });
      }
      await batch.commit();

      const pendingSnap = await db.collection('rechargeRequests')
        .where('customerId', '==', customerId)
        .where('status', '==', 'pending')
        .get();

      expect(pendingSnap.size).toBe(3);
    });
  });

  describe('Pure handlers — trio create/process/check (T4.4)', () => {
    const customerContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    async function createAdminContext() {
      const adminUser = await auth.createUser({
        email: `admin-handler-${Date.now()}@test.com`,
        password: 'testpassword',
      });
      await auth.setCustomUserClaims(adminUser.uid, { role: 'admin', tenantId });
      return { auth: { uid: adminUser.uid, token: { email: adminUser.email } } };
    }

    test('all three reject unauthenticated with original message', async () => {
      const ctx = { auth: null };
      await expect(createRechargeRequest({}, ctx))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
      await expect(processRecharge({}, ctx))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
      await expect(checkRechargePayment({}, ctx))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('createRechargeRequest: creates pending doc with resolved tenantId, returns {success, rechargeId}', async () => {
      const result = await createRechargeRequest(
        { amount: 50000, customerName: 'Test Customer', customerPhone: '+573001234567' },
        customerContext()
      );

      expect(result.success).toBe(true);
      expect(result.rechargeId).toEqual(expect.any(String));

      const rechargeDoc = await db.collection('recharges').doc(result.rechargeId).get();
      expect(rechargeDoc.exists).toBe(true);
      expect(rechargeDoc.data()).toMatchObject({
        userId: customerId,
        amount: 50000,
        tenantId,
        status: 'pending',
      });
    });

    test('createRechargeRequest: missing params → invalid-argument', async () => {
      await expect(createRechargeRequest({ amount: 50000 }, customerContext()))
        .rejects.toMatchObject({ code: 'invalid-argument' });
    });

    test('processRecharge: customer role → permission-denied with original message', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, tenantId, amount: 50000, status: 'pending',
      });
      await expect(processRecharge({ rechargeId: rechargeRef.id, action: 'approve' }, customerContext()))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene permisos de admin' });
    });

    test('processRecharge: admin approves → {success, status:approved}, balance incremented, notification written', async () => {
      await db.collection('customers').doc(customerId).update({ email: '' });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer', tenantId, amount: 50000, status: 'pending',
      });

      const adminCtx = await createAdminContext();
      const result = await processRecharge({ rechargeId: rechargeRef.id, action: 'approve' }, adminCtx);

      expect(result).toEqual({ success: true, status: 'approved' });

      const rechargeDoc = await rechargeRef.get();
      expect(rechargeDoc.data().status).toBe('approved');
      expect(rechargeDoc.data().processedBy).toBe(adminCtx.auth.uid);

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(60000);

      const notifSnap = await db.collection('notifications')
        .where('userId', '==', customerId)
        .where('type', '==', 'recharge_status')
        .get();
      expect(notifSnap.size).toBe(1);
    });

    test('processRecharge: not found → not-found', async () => {
      const adminCtx = await createAdminContext();
      await expect(processRecharge({ rechargeId: 'nope-does-not-exist', action: 'approve' }, adminCtx))
        .rejects.toMatchObject({ code: 'not-found', message: 'Recarga no encontrada' });
    });

    test('checkRechargePayment: approved doc → {found, processed, status:approved, message}', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, tenantId, amount: 50000, status: 'approved',
      });
      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());
      expect(result).toEqual({
        found: true,
        processed: true,
        status: 'approved',
        message: 'Pago confirmado. Saldo actualizado.',
      });
    });

    test('checkRechargePayment: pending without IMAP config → pending shape (parity preserved)', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, tenantId, amount: 50000, status: 'pending',
      });
      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());
      expect(result).toEqual({
        found: true,
        processed: false,
        status: 'pending',
        message: 'Recarga pendiente de aprobación.',
      });
    });

    test('checkRechargePayment: unknown id → found:false soft shape (no throw)', async () => {
      const result = await checkRechargePayment({ rechargeId: 'missing-recharge-id' }, customerContext());
      expect(result).toEqual({ found: false, processed: false, status: null, message: 'Recarga no encontrada' });
    });

    test('getRechargeHistory: customer role returns own recharges', async () => {
      await createRechargeRequest(
        { amount: 25000, customerName: 'Hist', customerPhone: '+573000000001' },
        customerContext()
      );
      const result = await getRechargeHistory({}, customerContext());
      expect(result.success).toBe(true);
      expect(result.recharges.length).toBeGreaterThanOrEqual(1);
      expect(result.recharges[0]).toMatchObject({ userId: customerId, amount: 25000, status: 'pending' });
    });
  });

  describe('B6 — recharge amount + action guards (T1.3)', () => {
    const customerContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    async function createAdminContext(tenant = tenantId) {
      const adminUser = await auth.createUser({
        email: `admin-b6-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.com`,
        password: 'testpassword',
      });
      await auth.setCustomUserClaims(adminUser.uid, { role: 'admin', tenantId: tenant });
      return { auth: { uid: adminUser.uid, token: { email: adminUser.email } } };
    }

    async function ownRechargeCount() {
      const snap = await db.collection('recharges').where('userId', '==', customerId).get();
      return snap.size;
    }

    test.each([
      ['negative', -5000],
      ['zero', 0],
      ['NaN', NaN],
      ['string coercion', '1000abc'],
      ['below minimum', 999],
      ['over maximum', 5_000_001],
    ])('createRechargeRequest amount %s → MONTO_INVALIDO, no record created', async (_label, amount) => {
      const before = await ownRechargeCount();

      await expect(createRechargeRequest(
        { amount, customerName: 'Test Customer', customerPhone: '+573001234567' },
        customerContext()
      )).rejects.toMatchObject({
        code: 'invalid-argument',
        message: expect.stringContaining('Monto inválido'),
        details: { code: 'MONTO_INVALIDO' },
      });

      expect(await ownRechargeCount()).toBe(before);
    });

    test('processRecharge: invalid action enum → ACCION_INVALIDA, status unchanged', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, tenantId, amount: 50000, status: 'pending',
      });
      const adminCtx = await createAdminContext();

      await expect(processRecharge({ rechargeId: rechargeRef.id, action: 'deleteAll' }, adminCtx))
        .rejects.toMatchObject({
          code: 'invalid-argument',
          message: 'Acción no válida',
          details: { code: 'ACCION_INVALIDA' },
        });

      expect((await rechargeRef.get()).data().status).toBe('pending');
    });

    test('processRecharge: legacy out-of-range amount blocked on approve (status unchanged, no increment)', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, tenantId, amount: 9_999_999, status: 'pending',
      });
      const adminCtx = await createAdminContext();

      await expect(processRecharge({ rechargeId: rechargeRef.id, action: 'approve' }, adminCtx))
        .rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'MONTO_INVALIDO' } });

      expect((await rechargeRef.get()).data().status).toBe('pending');
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(10000);
    });
  });

  describe('B5 — checkRechargePayment ownership (T1.4) + IMAP amount guard (T1.3)', () => {
    const customerContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    beforeEach(() => {
      imapPool.getConnection.mockReset();
      imapPool.releaseConnection.mockReset();
    });

    async function createAdminContext(tenant = tenantId) {
      const adminUser = await auth.createUser({
        email: `admin-b5-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.com`,
        password: 'testpassword',
      });
      await auth.setCustomUserClaims(adminUser.uid, { role: 'admin', tenantId: tenant });
      return { auth: { uid: adminUser.uid, token: { email: adminUser.email } } };
    }

    async function seedImapConfig() {
      await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfigPayments').set({
        email: 'payments@test.com',
        password: 'secret',
        host: 'imap.test.com',
        port: 993,
        // P0-2: la auto-aprobación IMAP exige allowlist de remitentes
        // (fail-closed sin este campo).
        allowedSenders: ['pagos@banco.com'],
      });
    }

    function mockImapMatch(rechargeAmount) {
      const source = [
        'From: pagos@banco.com',
        'Subject: Recibo de pago',
        '',
        `Recibiste un pago de Test Customer por $${rechargeAmount}`,
      ].join('\r\n');

      imapPool.getConnection.mockResolvedValue({
        getMailboxLock: jest.fn().mockResolvedValue({ release: jest.fn() }),
        search: jest.fn().mockResolvedValue([101]),
        fetchOne: jest.fn().mockResolvedValue({ source: Buffer.from(source) }),
      });
    }

    test('non-owner poll → NO_AUTORIZADO, no recharge PII, no IMAP triggered', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: 'someone-else', customerName: 'Otro Cliente', amount: 77777,
        status: 'approved', tenantId,
      });

      await expect(checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext()))
        .rejects.toMatchObject({
          code: 'permission-denied',
          message: 'No autorizado para esta operación',
          details: { code: 'NO_AUTORIZADO' },
        });

      expect(imapPool.getConnection).not.toHaveBeenCalled();
    });

    test('admin of the recharge tenant polls normally', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: 'someone-else', amount: 50000, status: 'approved', tenantId,
      });
      const adminCtx = await createAdminContext(tenantId);

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, adminCtx);
      expect(result).toMatchObject({ found: true, processed: true, status: 'approved' });
    });

    test('admin of ANOTHER tenant → NO_AUTORIZADO', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: 'someone-else', amount: 50000, status: 'approved', tenantId,
      });
      const adminCtx = await createAdminContext('tenant-other-b5');

      await expect(checkRechargePayment({ rechargeId: rechargeRef.id }, adminCtx))
        .rejects.toMatchObject({ code: 'permission-denied', details: { code: 'NO_AUTORIZADO' } });
    });

    test('IMAP matched email but amount out of range → skipped, stays pending, no increment', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 9_999_999, status: 'pending',
      });
      await seedImapConfig();
      mockImapMatch(9999999);

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: false, status: 'pending' });
      expect(imapPool.getConnection).toHaveBeenCalledTimes(1);
      expect(imapPool.getConnection).toHaveBeenCalledWith(tenantId, 'emailConfigPayments');
      expect((await rechargeRef.get()).data().status).toBe('pending');
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(10000);
    });

    test('IMAP matched email with in-range amount → auto-approved + increment', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'pending',
      });
      await seedImapConfig();
      mockImapMatch(50000);

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: true, status: 'approved' });
      expect((await rechargeRef.get()).data().status).toBe('approved');
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(60000);
    });

    test('auto-approve sends approved email (golden parity with manual path)', async () => {
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'pending',
      });
      await seedImapConfig();
      mockImapMatch(50000);

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());

      expect(result).toMatchObject({ processed: true, status: 'approved' });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      const [emailTenant, emailTo, emailSubject, emailHtml] = sendEmail.mock.calls[0];
      expect(emailTenant).toBe(tenantId);
      expect(emailTo).toBe('customer@test.com');
      expect(emailSubject).toBe('Recarga Aprobada');
      // Golden parity: MISMO builder/contenido que processRecharge (approved).
      // newBalance = 10000 (fixture) + 50000 (increment) = 60000.
      expect(emailHtml).toBe(buildRechargeApprovedEmail({ amount: 50000, newBalance: 60000 }));
      expect(emailHtml).toContain('Recarga Aprobada');
      expect(emailHtml).toContain('50.000');
      expect(emailHtml).toContain('60.000');
    });

    test('auto-approve: sendEmail failure does NOT break approval', async () => {
      sendEmail.mockRejectedValueOnce(new Error('SMTP down'));
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'pending',
      });
      await seedImapConfig();
      mockImapMatch(50000);

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: true, status: 'approved' });
      expect((await rechargeRef.get()).data().status).toBe('approved');
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(60000);
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    test('auto-approve: no email when customer has no address', async () => {
      await db.collection('customers').doc(customerId).update({ email: '' });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'pending',
      });
      await seedImapConfig();
      mockImapMatch(50000);

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());

      expect(result).toMatchObject({ processed: true, status: 'approved' });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test('non-approve poll outcomes send NO email (pending / amount-guard / no-match)', async () => {
      // 1) amount out of range → stays pending
      const guardedRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 9_999_999, status: 'pending',
      });
      await seedImapConfig();
      mockImapMatch(9999999);
      const guarded = await checkRechargePayment({ rechargeId: guardedRef.id }, customerContext());
      expect(guarded).toMatchObject({ processed: false, status: 'pending' });
      expect(sendEmail).not.toHaveBeenCalled();

      // 2) no matching payment email → stays pending
      sendEmail.mockClear();
      const noMatchRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'pending',
      });
      imapPool.getConnection.mockResolvedValue({
        getMailboxLock: jest.fn().mockResolvedValue({ release: jest.fn() }),
        search: jest.fn().mockResolvedValue([202]),
        fetchOne: jest.fn().mockResolvedValue({
          source: Buffer.from('From: x@y.z\r\nSubject: hola\r\n\r\ncontenido sin coincidencia'),
        }),
      });
      const noMatch = await checkRechargePayment({ rechargeId: noMatchRef.id }, customerContext());
      expect(noMatch).toMatchObject({ processed: false, status: 'pending' });
      expect(sendEmail).not.toHaveBeenCalled();

      // 3) already-approved short-circuit → no re-email
      sendEmail.mockClear();
      const approvedRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'approved',
      });
      const already = await checkRechargePayment({ rechargeId: approvedRef.id }, customerContext());
      expect(already).toMatchObject({ processed: true, status: 'approved' });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test('only emailConfig (codes mailbox) seeded → payments doc IS the source, IMAP not triggered', async () => {
      // Regression Task C: antes ambos buzones pisaban el mismo secret imap-{t}.
      // El poll de pagos debe leer emailConfigPayments ESPECÍFICAMENTE.
      const rechargeRef = await db.collection('recharges').add({
        userId: customerId, customerName: 'Test Customer',
        tenantId, amount: 50000, status: 'pending',
      });
      await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfig').set({
        email: 'codes@test.com',
        password: 'secret',
        host: 'imap.test.com',
        port: 993,
      });

      const result = await checkRechargePayment({ rechargeId: rechargeRef.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: false, status: 'pending' });
      expect(imapPool.getConnection).not.toHaveBeenCalled();
      expect((await rechargeRef.get()).data().status).toBe('pending');
    });
  });

  describe('B3 — server phone fallback (T2.2)', () => {
    const customerContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    test('empty payload phone falls back to customers/{uid}.phone', async () => {
      const result = await createRechargeRequest(
        { amount: 50000, customerName: 'Test Customer', customerPhone: '' },
        customerContext()
      );

      expect(result.success).toBe(true);
      const rechargeDoc = await db.collection('recharges').doc(result.rechargeId).get();
      expect(rechargeDoc.data().customerPhone).toBe('+573001234567');
    });

    test('no phone anywhere → TELEFONO_REQUERIDO, no record created', async () => {
      await db.collection('customers').doc(customerId).update({ phone: '' });
      const before = (await db.collection('recharges').where('userId', '==', customerId).get()).size;

      await expect(createRechargeRequest(
        { amount: 50000, customerName: 'Test Customer', customerPhone: '' },
        customerContext()
      )).rejects.toMatchObject({
        code: 'invalid-argument',
        message: 'El teléfono es requerido',
        details: { code: 'TELEFONO_REQUERIDO' },
      });

      const after = (await db.collection('recharges').where('userId', '==', customerId).get()).size;
      expect(after).toBe(before);
    });
  });

  describe('Post-cutover — createRechargeRequest tenant resolution (fix tenantId null)', () => {
    async function seedTenant(id) {
      await db.collection('tenants').doc(id).set({ name: `Tenant ${id}`, isActive: true });
    }

    async function seedCustomerWithoutTenant() {
      const uid = 'cust-no-tenant-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
      await db.collection('customers').doc(uid).set({
        email: `${uid}@test.com`,
        phone: '+573009999999',
        balance: 10000,
        createdAt: admin.firestore.Timestamp.now(),
      });
      return uid;
    }

    const ctxFor = (uid) => ({ auth: { uid, token: { email: `${uid}@test.com`, email_verified: true } } });

    test('payment payload cannot assign membership or backfill customer without authoritative bootstrap', async () => {
      const payloadTenant = 'tenant-payload-' + Date.now();
      await seedTenant(payloadTenant);
      const uid = await seedCustomerWithoutTenant();

      await expect(createRechargeRequest(
        { amount: 50000, customerName: 'Sin Tenant', customerPhone: '+573009999999', tenantId: payloadTenant },
        ctxFor(uid)
      )).rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' } });
      expect((await db.collection('recharges').where('userId', '==', uid).get()).empty).toBe(true);

      const customerDoc = await db.collection('customers').doc(uid).get();
      expect(customerDoc.data().tenantId).toBeUndefined();
    });

    test('authoritative customer membership rejects a differing payment tenant', async () => {
      const docTenant = 'tenant-doc-' + Date.now();
      const otherTenant = 'tenant-other-' + Date.now();
      await seedTenant(docTenant);
      await seedTenant(otherTenant);
      const uid = 'cust-doc-tenant-' + Date.now();
      await db.collection('customers').doc(uid).set({
        email: `${uid}@test.com`,
        phone: '+573009999998',
        balance: 10000,
        tenantId: docTenant,
        createdAt: admin.firestore.Timestamp.now(),
      });
      await db.collection('users').doc(uid).set({ customerTenantId: docTenant });

      await expect(createRechargeRequest(
        { amount: 50000, customerName: 'Doc Tenant', customerPhone: '+573009999998', tenantId: otherTenant },
        ctxFor(uid)
      )).rejects.toMatchObject({ code: 'permission-denied' });
      expect((await db.collection('recharges').where('userId', '==', uid).get()).empty).toBe(true);
    });

    test('neither customer doc nor payload → FAIL EARLY failed-precondition, no zombie recharge', async () => {
      const uid = await seedCustomerWithoutTenant();
      const before = (await db.collection('recharges').where('userId', '==', uid).get()).size;

      await expect(createRechargeRequest(
        { amount: 50000, customerName: 'Zombie', customerPhone: '+573009999999' },
        ctxFor(uid)
      )).rejects.toMatchObject({
        code: 'failed-precondition',
        details: { code: 'MEMBRESIA_PENDIENTE' },
      });

      const after = (await db.collection('recharges').where('userId', '==', uid).get()).size;
      expect(after).toBe(before);
    });

    test('nonexistent payment tenant cannot bypass missing membership', async () => {
      const uid = await seedCustomerWithoutTenant();
      const before = (await db.collection('recharges').where('userId', '==', uid).get()).size;

      await expect(createRechargeRequest(
        { amount: 50000, customerName: 'Ghost Tenant', customerPhone: '+573009999999', tenantId: 'tenant-ghost-' + Date.now() },
        ctxFor(uid)
      )).rejects.toMatchObject({
        code: 'failed-precondition',
        details: { code: 'MEMBRESIA_PENDIENTE' },
      });

      const after = (await db.collection('recharges').where('userId', '==', uid).get()).size;
      expect(after).toBe(before);
    });

    test('getRecharges visibility parity: created recharge matches frontend where(tenantId==X) query', async () => {
      const result = await createRechargeRequest(
        { amount: 50000, customerName: 'Visibilidad', customerPhone: '+573001234567' },
        { auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } }
      );

      // Mismo filtro que usa el front (src/services/firestore.ts getRecharges).
      const visibleSnap = await db.collection('recharges').where('tenantId', '==', tenantId).get();
      const visibleIds = visibleSnap.docs.map((d) => d.id);
      expect(visibleIds).toContain(result.rechargeId);

      const otherSnap = await db.collection('recharges').where('tenantId', '==', 'tenant-not-matching').get();
      expect(otherSnap.docs.map((d) => d.id)).not.toContain(result.rechargeId);
    });
  });

  describe('L1 — pending dedupe + idempotencyKey (double-submit/return/replay)', () => {
    const customerContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });
    const basePayload = () => ({ amount: 50000, customerName: 'Test Customer', customerPhone: '+573001234567' });

    async function ownRechargeDocs() {
      const snap = await db.collection('recharges').where('userId', '==', customerId).get();
      return snap.docs;
    }

    test.each(['once', 'unrelated', 'no-emulator', 'exhausted'])('transaction invalidation control: %s', async mode => {
      const run = db.runTransaction.bind(db);
      const host = process.env.FIRESTORE_EMULATOR_HOST;
      const error = Object.assign(new Error('3 INVALID_ARGUMENT: Transaction is invalid or closed.'), {
        code: 3, details: mode === 'unrelated' ? 'Invalid field' : 'Transaction is invalid or closed.',
      });
      let attempts = 0;
      const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
        attempts++;
        // Fault-injection exhaustion tests the real SDK's attempt bound, not
        // randomized wall-clock backoff. Keep the existing 5s test deadline.
        if (mode === 'exhausted') { tx._backoff.initialDelayMs = 0; tx._backoff.currentBaseMs = 0; }
        if (mode !== 'once' || attempts === 1) {
          const get = tx.get;
          tx.get = async () => {
            tx.get = get;
            if (mode === 'no-emulator') delete process.env.FIRESTORE_EMULATOR_HOST;
            throw error;
          };
        }
        return callback(tx);
      }));
      try {
        const request = createRechargeRequest({ ...basePayload(), idempotencyKey: 'invalidation-control-key' }, customerContext());
        if (mode === 'once') await expect(request).resolves.toMatchObject({ success: true });
        else if (mode === 'exhausted') await expect(request).rejects.toMatchObject({ code: 10, cause: error });
        else await expect(request).rejects.toBe(error);
      } finally { process.env.FIRESTORE_EMULATOR_HOST = host; spy.mockRestore(); }
      expect(attempts).toBe(mode === 'once' ? 2 : mode === 'exhausted' ? 5 : 1);
      expect((await ownRechargeDocs()).length).toBe(mode === 'once' ? 1 : 0);
      expect((await db.collection('recharge_locks').doc(customerId).get()).exists).toBe(mode === 'once');
      expect(notifyNewRechargeOnce).toHaveBeenCalledTimes(mode === 'once' ? 1 : 0);
      expect((await db.collection('customers').doc(customerId).get()).data().balance).toBe(10000);
      expect((await db.collection('balanceTransactions').where('customerId', '==', customerId).get()).size).toBe(0);
    });

    test('post-write notification failure preserves success; pending replay retries notice without another recharge', async () => {
      notifyNewRechargeOnce.mockRejectedValueOnce(new Error('delivery store down'));
      const first = await createRechargeRequest(basePayload(), customerContext());
      expect(first).toMatchObject({ success: true, notification: { notified: false, status: 'pending' } });
      expect((await ownRechargeDocs()).length).toBe(1);
      const replay = await createRechargeRequest(basePayload(), customerContext());
      expect(replay).toMatchObject({ success: true, alreadyPending: true, rechargeId: first.rechargeId });
      expect(notifyNewRechargeOnce).toHaveBeenCalledTimes(2);
      expect((await ownRechargeDocs()).length).toBe(1);
      expect((await db.collection('customers').doc(customerId).get()).data().balance).toBe(10000);
    });

    test('create waits for notification attempt to settle before returning', async () => {
      let release;
      notifyNewRechargeOnce.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
      let returned = false;
      const request = createRechargeRequest(basePayload(), customerContext()).then((result) => { returned = true; return result; });
      while (!release) await new Promise((resolve) => setTimeout(resolve, 10));
      expect(returned).toBe(false);
      release({ notified: true });
      expect(await request).toMatchObject({ success: true });
    });

    async function createAdminContext() {
      const adminUser = await auth.createUser({
        email: `admin-dedupe-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.com`,
        password: 'testpassword',
      });
      await auth.setCustomUserClaims(adminUser.uid, { role: 'admin', tenantId });
      return { auth: { uid: adminUser.uid, token: { email: adminUser.email } } };
    }

    test('existing pending → second create returns alreadyPending with first doc data, NO second doc', async () => {
      const first = await createRechargeRequest(basePayload(), customerContext());
      expect(first).toEqual({ success: true, rechargeId: first.rechargeId });

      const second = await createRechargeRequest(
        { ...basePayload(), amount: 75000 },
        customerContext()
      );

      expect(second).toMatchObject({
        success: true,
        alreadyPending: true,
        rechargeId: first.rechargeId,
        status: 'pending',
        amount: 50000,
      });
      expect(typeof second.createdAt).toBe('string');
      expect((await ownRechargeDocs()).length).toBe(1);
    });

    test('pending lookup scoped per uid — another user pending does NOT block', async () => {
      const otherUid = 'other-dedupe-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
      await db.collection('customers').doc(otherUid).set({ tenantId, phone: '+573001112222' });
      await db.collection('recharges').add({
        userId: otherUid, customerName: 'Otro Cliente', tenantId, amount: 9000,
        status: 'pending', createdAt: admin.firestore.Timestamp.now(),
      });

      const result = await createRechargeRequest(basePayload(), customerContext());

      expect(result.success).toBe(true);
      expect(result.alreadyPending).toBeUndefined();
      expect((await ownRechargeDocs()).length).toBe(1);
    });

    test('idempotencyKey replay after approval → same rechargeId returned, still one doc', async () => {
      const idempotencyKey = `dedupe-key-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const first = await createRechargeRequest({ ...basePayload(), idempotencyKey }, customerContext());
      expect(first).toEqual({ success: true, rechargeId: first.rechargeId });
      // Doc-id determinístico: clave viva en el propio doc, sin colección aparte.
      expect(first.rechargeId).toBe(`${customerId}__${idempotencyKey}`);
      expect((await db.collection('recharges').doc(first.rechargeId).get()).data().idempotencyKey).toBe(idempotencyKey);

      // Procesada (fuera de pending): el replay del MISMO key sigue devolviendo
      // el mismo doc — el pending-lookup solo no cubriría este caso.
      await db.collection('recharges').doc(first.rechargeId).update({ status: 'approved' });

      const replay = await createRechargeRequest({ ...basePayload(), idempotencyKey }, customerContext());
      expect(replay).toMatchObject({
        success: true,
        alreadyPending: true,
        rechargeId: first.rechargeId,
        status: 'approved',
        amount: 50000,
      });
      expect((await ownRechargeDocs()).length).toBe(1);
    });

    test('invalid idempotencyKey format → IDEMPOTENCIA_INVALIDA (Spanish), no doc created', async () => {
      await expect(createRechargeRequest(
        { ...basePayload(), idempotencyKey: 'bad key!' },
        customerContext()
      )).rejects.toMatchObject({
        code: 'invalid-argument',
        message: 'La clave de idempotencia es inválida',
        details: { code: 'IDEMPOTENCIA_INVALIDA' },
      });
      expect((await ownRechargeDocs()).length).toBe(0);
    });

    test('concurrent creates with the SAME idempotencyKey → exactly one doc', async () => {
      const idempotencyKey = `conc-key-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const payload = { ...basePayload(), idempotencyKey };

      const results = await Promise.all([
        createRechargeRequest(payload, customerContext()),
        createRechargeRequest(payload, customerContext()),
        createRechargeRequest(payload, customerContext()),
      ]);

      const ids = new Set(results.map((r) => r.rechargeId));
      expect(ids.size).toBe(1);
      expect((await ownRechargeDocs()).length).toBe(1);
    }, 20000);

    test('concurrent creates WITHOUT key → exactly one doc (per-uid lock serializes)', async () => {
      const results = await Promise.all([
        createRechargeRequest(basePayload(), customerContext()),
        createRechargeRequest(basePayload(), customerContext()),
      ]);

      const createdCount = results.filter((r) => !r.alreadyPending).length;
      const pendingCount = results.filter((r) => r.alreadyPending).length;
      expect(createdCount).toBe(1);
      expect(pendingCount).toBe(1);
      expect((await ownRechargeDocs()).length).toBe(1);
    }, 20000);

    test('processRecharge approve clears the lock → next create allowed (fresh key)', async () => {
      await db.collection('customers').doc(customerId).update({ email: '' });
      const first = await createRechargeRequest(basePayload(), customerContext());

      const adminCtx = await createAdminContext();
      await processRecharge({ rechargeId: first.rechargeId, action: 'approve' }, adminCtx);

      const second = await createRechargeRequest(
        { ...basePayload(), amount: 25000 },
        customerContext()
      );
      expect(second.alreadyPending).toBeUndefined();
      expect(second.rechargeId).not.toBe(first.rechargeId);
      expect((await ownRechargeDocs()).length).toBe(2);
    });
  });

  describe("B2' — email verification enforcement (E2)", () => {
    const ctxWith = (token) => ({ auth: { uid: customerId, token: { email: 'customer@test.com', ...token } } });
    const payload = () => ({ amount: 50000, customerName: 'Test Customer', customerPhone: '+573001234567' });

    test('unauthenticated → 401 unchanged', async () => {
      await expect(createRechargeRequest(payload(), { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('unverified client → failed-precondition, no side effects (no doc, no lock, no notify)', async () => {
      notifyNewRechargeOnce.mockClear();

      await expect(createRechargeRequest(payload(), ctxWith({ email_verified: false })))
        .rejects.toMatchObject({ code: 'failed-precondition', message: 'Email no verificado' });

      const rechargesSnap = await db.collection('recharges')
        .where('userId', '==', customerId).get();
      expect(rechargesSnap.size).toBe(0);

      const lockDoc = await db.collection('recharge_locks').doc(customerId).get();
      expect(lockDoc.exists).toBe(false);

      expect(notifyNewRechargeOnce).not.toHaveBeenCalled();

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(10000);
    });

    test('verified client (email_verified claim post-OTP) passes the gate', async () => {
      const result = await createRechargeRequest(payload(), ctxWith({ email_verified: true }));

      expect(result).toMatchObject({ success: true, rechargeId: expect.any(String) });
      const rechargeDoc = await db.collection('recharges').doc(result.rechargeId).get();
      expect(rechargeDoc.exists).toBe(true);
      expect(rechargeDoc.data()).toMatchObject({ userId: customerId, status: 'pending' });
    });

    test.each(['admin', 'reseller', 'superadmin'])(
      'exempt role %s unverified → proceeds past the gate',
      async (role) => {
        await auth.createUser({ uid: customerId });
        await auth.setCustomUserClaims(customerId, { role, tenantId });
        const result = await createRechargeRequest(payload(), ctxWith({ role, email_verified: false }));

        expect(result).toMatchObject({ success: true, rechargeId: expect.any(String) });
        const rechargeDoc = await db.collection('recharges').doc(result.rechargeId).get();
        expect(rechargeDoc.exists).toBe(true);
      }
    );
  });

  describe('P0-1/P0-2 — settle transaccional + IMAP endurecido (auditoría A1)', () => {
    const customerContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    beforeEach(() => {
      imapPool.getConnection.mockReset();
      imapPool.releaseConnection.mockReset();
      sendEmail.mockClear();
      sendEmail.mockResolvedValue({ ok: true });
    });

    async function createAdminContext(tenant = tenantId) {
      const adminUser = await auth.createUser({
        email: `admin-p0-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.com`,
        password: 'testpassword',
      });
      await auth.setCustomUserClaims(adminUser.uid, { role: 'admin', tenantId: tenant });
      return { auth: { uid: adminUser.uid, token: { email: adminUser.email } } };
    }

    async function seedPendingRecharge(overrides = {}) {
      return db.collection('recharges').add({
        userId: customerId,
        customerName: 'Test Customer',
        tenantId,
        amount: 50000,
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
        ...overrides,
      });
    }

    async function balanceOf(uid = customerId) {
      const doc = await db.collection('customers').doc(uid).get();
      return doc.exists ? doc.data().balance : null;
    }

    async function ledgerFor(rechargeId) {
      const doc = await db.collection('balanceTransactions').doc(rechargeId).get();
      return doc.exists ? doc.data() : null;
    }

    async function seedPaymentsConfig(overrides = {}) {
      await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfigPayments').set({
        email: 'payments@test.com',
        password: 'secret',
        host: 'imap.test.com',
        port: 993,
        ...overrides,
      });
    }

    function mockImapEmails(emails) {
      imapPool.getConnection.mockResolvedValue({
        getMailboxLock: jest.fn().mockResolvedValue({ release: jest.fn() }),
        search: jest.fn().mockResolvedValue(emails.map((e) => e.uid)),
        fetchOne: jest.fn().mockImplementation(async (uid) => {
          const email = emails.find((e) => e.uid === uid);
          return {
            source: Buffer.from(`From: ${email.from}\r\nSubject: Recibo de pago\r\n\r\n${email.body}`),
          };
        }),
        mailbox: { uidValidity: 777 },
      });
    }

    const paymentBody = (name, amount) => `Recibiste un pago de ${name} por $${amount}`;

    // ── P0-1 ────────────────────────────────────────────────────────────────

    test('P0-1: doble aprobación secuencial → exactamente 1 crédito + RECARGA_YA_PROCESADA', async () => {
      const ref = await seedPendingRecharge();
      const adminCtx = await createAdminContext();

      const first = await processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx);
      expect(first).toEqual({ success: true, status: 'approved' });
      expect(await balanceOf()).toBe(60000);

      await expect(processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'La recarga ya fue procesada',
          details: { code: 'RECARGA_YA_PROCESADA' },
        });

      expect((await ref.get()).data().status).toBe('approved');
      expect(await balanceOf()).toBe(60000); // NUNCA 110000
      expect(await ledgerFor(ref.id)).toMatchObject({
        type: 'recharge',
        amount: 50000,
        customerId,
        tenantId,
      });
    });

    test('P0-1: aprobaciones concurrentes → 1 transición gana y 1 solo crédito', async () => {
      const ref = await seedPendingRecharge();
      const adminCtx = await createAdminContext();

      const results = await Promise.allSettled([
        processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx),
        processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toMatchObject({
        code: 'failed-precondition',
        details: { code: 'RECARGA_YA_PROCESADA' },
      });

      expect((await ref.get()).data().status).toBe('approved');
      expect(await balanceOf()).toBe(60000); // 1 crédito, no 2
      expect(await ledgerFor(ref.id)).toMatchObject({ amount: 50000 });
    }, 30000);

    test('P0-1: fallo a mitad de la transacción → NO deja approved sin crédito', async () => {
      // Beneficiario inexistente: el update del balance revienta y TODO se
      // revierte (status, ledger, lock) — jamás 'approved' sin acreditación.
      const ghostUid = `ghost-p01-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const ref = await seedPendingRecharge({ userId: ghostUid });
      const adminCtx = await createAdminContext();

      await expect(processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx)).rejects.toThrow();

      expect((await ref.get()).data().status).toBe('pending');
      expect(await ledgerFor(ref.id)).toBeNull();
      expect((await db.collection('customers').doc(ghostUid).get()).exists).toBe(false);
      expect((await db.collection('resellers').doc(ghostUid).get()).exists).toBe(false);
      expect(await balanceOf()).toBe(10000); // saldo del customer real intacto
    });

    test('P0-1: aprobar sobre una recarga ya rechazada → rechazada, sin crédito', async () => {
      const ref = await seedPendingRecharge();
      const adminCtx = await createAdminContext();

      await processRecharge({ rechargeId: ref.id, action: 'reject', reason: 'sin pago' }, adminCtx);
      expect((await ref.get()).data().status).toBe('rejected');

      await expect(processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'RECARGA_YA_PROCESADA' } });

      expect((await ref.get()).data().status).toBe('rejected');
      expect(await balanceOf()).toBe(10000);
      expect(await ledgerFor(ref.id)).toBeNull();
    });

    test('P0-1: rechazar una recarga ya aprobada → rechazada, saldo intacto', async () => {
      const ref = await seedPendingRecharge();
      const adminCtx = await createAdminContext();

      await processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx);
      expect(await balanceOf()).toBe(60000);

      await expect(processRecharge({ rechargeId: ref.id, action: 'reject', reason: 'x' }, adminCtx))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'RECARGA_YA_PROCESADA' } });

      expect((await ref.get()).data().status).toBe('approved');
      expect(await balanceOf()).toBe(60000);
    });

    test('P0-1: auto-recarga de reseller acredita resellers/{uid} + ledger con tenantId', async () => {
      const resellerUid = `reseller-p01-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      await db.collection('resellers').doc(resellerUid).set({
        tenantId,
        email: 'reseller-p01@test.com',
        name: 'Reseller P01',
        balance: 100000,
        isActive: true,
        commissionPercent: 10,
      });
      const ref = await seedPendingRecharge({ userId: resellerUid, resellerId: resellerUid });
      const adminCtx = await createAdminContext();

      const result = await processRecharge({ rechargeId: ref.id, action: 'approve' }, adminCtx);
      expect(result).toEqual({ success: true, status: 'approved' });

      expect((await db.collection('resellers').doc(resellerUid).get()).data().balance).toBe(150000);
      // No se crea un customer fantasma para el reseller
      expect((await db.collection('customers').doc(resellerUid).get()).exists).toBe(false);
      expect(await ledgerFor(ref.id)).toMatchObject({
        customerId: resellerUid,
        type: 'recharge',
        amount: 50000,
        tenantId,
      });
    });

    // ── P0-2 ────────────────────────────────────────────────────────────────

    test('P0-2: remitente no autorizado → no aprueba, saldo y UID intactos', async () => {
      const ref = await seedPendingRecharge();
      await seedPaymentsConfig({ allowedSenders: ['pagos@banco.com'] });
      mockImapEmails([{ uid: 101, from: 'atacante@evil.example', body: paymentBody('Test Customer', 50000) }]);

      const result = await checkRechargePayment({ rechargeId: ref.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: false, status: 'pending' });
      expect((await ref.get()).data().status).toBe('pending');
      expect(await balanceOf()).toBe(10000);
      expect(await ledgerFor(ref.id)).toBeNull();
      expect((await db.collection('recharge_payment_consumptions').doc(`${tenantId}__777__101`).get()).exists).toBe(false);
    });

    test('P0-2: sin allowedSenders configurado → fail-closed, no aprueba y ni abre IMAP', async () => {
      const ref = await seedPendingRecharge();
      await seedPaymentsConfig(); // sin allowlist
      mockImapEmails([{ uid: 101, from: 'pagos@banco.com', body: paymentBody('Test Customer', 50000) }]);

      const result = await checkRechargePayment({ rechargeId: ref.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: false, status: 'pending' });
      expect(imapPool.getConnection).not.toHaveBeenCalled();
      expect(await balanceOf()).toBe(10000);
      expect((await ref.get()).data().status).toBe('pending');
    });

    test('P0-2: remitente válido + monto exacto → aprueba UNA vez, consume UID y escribe ledger', async () => {
      const ref = await seedPendingRecharge();
      await seedPaymentsConfig({ allowedSenders: ['pagos@banco.com'] });
      mockImapEmails([{ uid: 101, from: 'Pagos Banco <pagos@banco.com>', body: paymentBody('Test Customer', 50000) }]);

      const result = await checkRechargePayment({ rechargeId: ref.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: true, status: 'approved' });
      expect((await ref.get()).data()).toMatchObject({ status: 'approved', emailUid: '101' });
      expect(await balanceOf()).toBe(60000);

      const consumption = await db.collection('recharge_payment_consumptions').doc(`${tenantId}__777__101`).get();
      expect(consumption.exists).toBe(true);
      expect(consumption.data()).toMatchObject({ rechargeId: ref.id, emailUid: '101', uidValidity: 777 });

      expect(await ledgerFor(ref.id)).toMatchObject({ type: 'recharge', amount: 50000 });
    });

    test('P0-2: segunda recarga con el MISMO UID → rechazada (UID ya consumido, 1 solo crédito)', async () => {
      const refA = await seedPendingRecharge();
      await seedPaymentsConfig({ allowedSenders: ['pagos@banco.com'] });
      const emails = [{ uid: 101, from: 'pagos@banco.com', body: paymentBody('Test Customer', 50000) }];
      mockImapEmails(emails);

      const first = await checkRechargePayment({ rechargeId: refA.id }, customerContext());
      expect(first).toMatchObject({ processed: true, status: 'approved' });
      expect(await balanceOf()).toBe(60000);

      // Reutilización del mismo email para otra recarga pendiente → el consumo
      // del UID vive en la MISMA transacción del primer approve.
      const refB = await seedPendingRecharge();
      mockImapEmails(emails);
      const second = await checkRechargePayment({ rechargeId: refB.id }, customerContext());

      expect(second).toMatchObject({ found: true, processed: false, status: 'pending' });
      expect((await refB.get()).data().status).toBe('pending');
      expect(await balanceOf()).toBe(60000); // sigue siendo 1 crédito
      expect(await ledgerFor(refB.id)).toBeNull();
    });

    test('P0-2: monto con tolerancia histórica ±200 (50100 vs 50000) → NO aprueba', async () => {
      const ref = await seedPendingRecharge({ amount: 50000 });
      await seedPaymentsConfig({ allowedSenders: ['pagos@banco.com'] });
      mockImapEmails([{ uid: 101, from: 'pagos@banco.com', body: paymentBody('Test Customer', 50100) }]);

      const result = await checkRechargePayment({ rechargeId: ref.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: false, status: 'pending' });
      expect(await balanceOf()).toBe(10000);
      expect((await ref.get()).data().status).toBe('pending');
    });

    test('P0-2: allowlist por dominio @banco.com acepta remitente de ese dominio', async () => {
      const ref = await seedPendingRecharge();
      await seedPaymentsConfig({ allowedSenders: ['@banco.com'] });
      mockImapEmails([{ uid: 105, from: 'avisos@banco.com', body: paymentBody('Test Customer', 50000) }]);

      const result = await checkRechargePayment({ rechargeId: ref.id }, customerContext());

      expect(result).toMatchObject({ found: true, processed: true, status: 'approved' });
      expect(await balanceOf()).toBe(60000);
      expect((await db.collection('recharge_payment_consumptions').doc(`${tenantId}__777__105`).get()).exists).toBe(true);
    });
  });
});
