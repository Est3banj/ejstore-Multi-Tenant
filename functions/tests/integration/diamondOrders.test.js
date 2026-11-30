// B3' — Diamantes backend (D1/D2/D4): createDiamondOrder + processDiamondOrder
// + guards de exclusión mayorista. Handlers puros + emuladores Firestore/Auth.
// Requiere: firebase emulators:exec --only firestore,auth --project demo-ejstore
//   "cd functions && npx jest --config=jest.config.js --runInBand diamondOrders.test.js"
//
// Sin hoisting de jest.mock (transform: {}) — los mocks van ANTES de los requires.

const mockAccessLog = { telegram: [], email: [] };

jest.mock('../../telegram', () => {
  const actual = jest.requireActual('../../telegram');
  return {
    ...actual,
    sendTelegramAdminNotification: jest.fn((...args) => {
      mockAccessLog.telegram.push(args);
      return Promise.resolve(true);
    }),
  };
});

jest.mock('../../email', () => {
  const actual = jest.requireActual('../../email');
  return {
    ...actual,
    sendEmail: jest.fn((...args) => {
      mockAccessLog.email.push(args);
      return Promise.resolve({ ok: true });
    }),
  };
});

const admin = require('firebase-admin');
const { createDiamondOrder, processDiamondOrder } = require('../../diamondOrders');
const { sendTelegramAdminNotification } = require('../../telegram');
const {
  sendEmail,
  buildDiamondOrderReceivedEmail,
  buildDiamondOrderCompletedEmail,
  buildDiamondOrderRejectedEmail,
} = require('../../email');
const { processPurchase } = require('../../services/purchaseService');
const {
  processPurchase: rawPurchaseHandler,
  processBulkPurchase: rawBulkHandler,
} = require('../../purchases');
const processPurchaseHandler = (data, context) => rawPurchaseHandler({ idempotencyKey: uniqueKey(), ...data }, context);
const processBulkPurchaseHandler = (data, context) => rawBulkHandler({ idempotencyKey: uniqueKey(), ...data }, context);

function uniqueKey(prefix = 'diamond-key') {
  return `fin2_${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

describe("B3' — diamond orders (emulator)", () => {
  let db;
  let auth;
  let tenantId;
  let otherTenantId;
  let serviceId;
  let customerId;
  let customerBalance;

  const customerCtx = () => ({
    auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } },
  });

  const basePayload = (overrides = {}) => ({
    serviceId,
    tenantId,
    freeFireId: '123456789',
    idempotencyKey: uniqueKey(),
    ...overrides,
  });

  async function createAdminContext(tenant = tenantId, role = 'admin') {
    const adminUser = await auth.createUser({
      email: `diamond-admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`,
      password: 'testpassword',
    });
    await auth.setCustomUserClaims(adminUser.uid, { role, ...(role === 'superadmin' ? {} : { tenantId: tenant }) });
    return { auth: { uid: adminUser.uid, token: { email: adminUser.email, role, tenantId: tenant } } };
  }

  async function ownOrderDocs() {
    const snap = await db.collection('diamondOrders').where('tenantId', '==', tenantId).get();
    return snap.docs;
  }

  async function ownBalanceTx() {
    const snap = await db.collection('balanceTransactions')
      .where('customerId', '==', customerId)
      .get();
    return snap.docs;
  }

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  beforeEach(async () => {
    // Docs/tenants únicos por test (patrón T5.1): sin wipes de colecciones
    // compartidas (correría en paralelo con las demás suites).
    mockAccessLog.telegram.length = 0;
    mockAccessLog.email.length = 0;
    sendTelegramAdminNotification.mockClear();
    sendEmail.mockClear();

    tenantId = 'tenant-diamond-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
    otherTenantId = 'tenant-diamond-other-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);

    const serviceRef = await db.collection('services').add({
      name: 'Diamantes 100',
      price: 15000,
      serviceType: 'diamond',
      active: true,
      terms: 'Términos y condiciones del servicio de diamantes',
      description: 'Recarga de diamantes Free Fire',
      tenantId,
      createdAt: admin.firestore.Timestamp.now(),
    });
    serviceId = serviceRef.id;

    const customerRef = await db.collection('customers').add({
      tenantId,
      email: 'customer@test.com',
      balance: 50000,
      createdAt: admin.firestore.Timestamp.now(),
    });
    customerId = customerRef.id;
    await db.collection('users').doc(customerId).set({ customerTenantId: tenantId });
    customerBalance = 50000;
  });

  describe('createDiamondOrder (D1)', () => {
    test('happy path: atomic deduction, pending order, balanceTx — server-authoritative', async () => {
      const payload = basePayload();
      const result = await createDiamondOrder(payload, customerCtx());

      expect(result).toMatchObject({
        success: true,
        orderId: `${tenantId}_${payload.idempotencyKey}`,
        status: 'pending',
        price: 15000,
        newBalance: 35000,
        idempotent: false,
      });

      const orderDoc = await db.collection('diamondOrders').doc(result.orderId).get();
      expect(orderDoc.exists).toBe(true);
      expect(orderDoc.data()).toMatchObject({
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        serviceId,
        serviceName: 'Diamantes 100',
        price: 15000,
        freeFireId: '123456789',
        status: 'pending',
        idempotencyKey: payload.idempotencyKey,
      });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);

      const txDoc = await db.collection('balanceTransactions').doc(result.orderId).get();
      expect(txDoc.exists).toBe(true);
      expect(txDoc.data()).toMatchObject({
        customerId,
        amount: -15000,
        type: 'diamond_purchase',
        serviceId,
        tenantId,
        diamondOrderId: result.orderId,
      });
    });

    test('unauthenticated → unauthenticated', async () => {
      await expect(createDiamondOrder(basePayload(), { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
      expect(await ownOrderDocs()).toHaveLength(0);
    });

    test('unverified client → failed-precondition "Email no verificado", no side effects', async () => {
      await expect(
        createDiamondOrder(basePayload(), {
          auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: false } },
        })
      ).rejects.toMatchObject({ code: 'failed-precondition', message: 'Email no verificado' });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
      expect(await ownOrderDocs()).toHaveLength(0);
      expect(await ownBalanceTx()).toHaveLength(0);
      expect(sendEmail).not.toHaveBeenCalled();
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
    });

    test.each([
      ['7 digits', '1234567'],
      ['14 digits', '12345678901234'],
      ['letters', 'abc12345'],
      ['empty', ''],
      ['missing', undefined],
      ['non-string', 123456789],
    ])('invalid FF ID (%s) → failed-precondition FF_ID_INVALIDO, no side effects', async (_label, freeFireId) => {
      await expect(createDiamondOrder(basePayload({ freeFireId }), customerCtx()))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          details: { code: 'FF_ID_INVALIDO' },
        });

      expect(await ownOrderDocs()).toHaveLength(0);
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
    });

    test('missing idempotencyKey → invalid-argument; malformed key → IDEMPOTENCIA_INVALIDA', async () => {
      await expect(
        createDiamondOrder(basePayload({ idempotencyKey: undefined }), customerCtx())
      ).rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'IDEMPOTENCIA_REQUERIDA' } });

      await expect(
        createDiamondOrder(basePayload({ idempotencyKey: 'short' }), customerCtx())
      ).rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'IDEMPOTENCIA_INVALIDA' } });

      expect(await ownOrderDocs()).toHaveLength(0);
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
    });

    test('foreign service (other tenant) → failed-precondition SERVICIO_NO_DISPONIBLE, nothing written', async () => {
      const foreignRef = await db.collection('services').add({
        name: 'Diamantes Ajeno',
        price: 10000,
        serviceType: 'diamond',
        active: true,
        terms: 'Términos',
        tenantId: otherTenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });

      await expect(createDiamondOrder(basePayload({ serviceId: foreignRef.id }), customerCtx()))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'SERVICIO_NO_DISPONIBLE' } });

      expect(await ownOrderDocs()).toHaveLength(0);
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
    });

    test('impersonating payload tenantId of the foreign service → permission-denied TENANT_INVALIDO', async () => {
      const foreignRef = await db.collection('services').add({
        name: 'Diamantes Ajeno 2',
        price: 10000,
        serviceType: 'diamond',
        active: true,
        terms: 'Términos',
        tenantId: otherTenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });

      await expect(
        createDiamondOrder(basePayload({ serviceId: foreignRef.id, tenantId: otherTenantId }), customerCtx())
      ).rejects.toMatchObject({ code: 'permission-denied', details: { code: 'TENANT_INVALIDO' } });

      expect(await ownOrderDocs()).toHaveLength(0);
    });

    test('non-diamond service → failed-precondition SERVICIO_NO_DIAMANTE', async () => {
      const subRef = await db.collection('services').add({
        name: 'Suscripción Test',
        price: 8000,
        durationDays: 30,
        tenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });

      await expect(createDiamondOrder(basePayload({ serviceId: subRef.id }), customerCtx()))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'SERVICIO_NO_DIAMANTE' } });

      expect(await ownOrderDocs()).toHaveLength(0);
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
    });

    test('inactive diamond service → failed-precondition SERVICIO_NO_DISPONIBLE', async () => {
      await db.collection('services').doc(serviceId).update({ active: false });

      await expect(createDiamondOrder(basePayload(), customerCtx()))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'SERVICIO_NO_DISPONIBLE' } });

      expect(await ownOrderDocs()).toHaveLength(0);
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
    });

    test('insufficient balance → SALDO_INSUFICIENTE, nothing written', async () => {
      await db.collection('customers').doc(customerId).update({ balance: 10000 });

      await expect(createDiamondOrder(basePayload(), customerCtx()))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'SALDO_INSUFICIENTE' } });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(10000);
      expect(await ownOrderDocs()).toHaveLength(0);
      expect(await ownBalanceTx()).toHaveLength(0);
    });

    test('double submit same key → exactly one deduction + one order, idempotent:true', async () => {
      const payload = basePayload();

      const first = await createDiamondOrder(payload, customerCtx());
      const second = await createDiamondOrder(payload, customerCtx());

      expect(first.idempotent).toBe(false);
      expect(second).toMatchObject({
        success: true,
        orderId: first.orderId,
        status: 'pending',
        price: 15000,
        idempotent: true,
      });
      expect(second.newBalance).toBe(35000);

      expect(await ownOrderDocs()).toHaveLength(1);
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);
      expect(await ownBalanceTx()).toHaveLength(1);

      // Las notificaciones de creación NO se duplican en el replay.
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    test('durable diamond binding rejects target reuse and replays after cache deletion/price changes', async () => {
      const payload = basePayload();
      const first = await createDiamondOrder(payload, customerCtx());
      await db.collection('idempotency').doc(`${tenantId}:${payload.idempotencyKey}`).delete();
      await db.collection('services').doc(serviceId).update({ price: 999999 });
      expect(await createDiamondOrder(payload, customerCtx())).toMatchObject({ orderId: first.orderId, price: 15000, newBalance: 35000, idempotent: true });
      await expect(createDiamondOrder({ ...payload, freeFireId: '987654321' }, customerCtx())).rejects.toMatchObject({
        code: 'already-exists', details: { code: 'IDEMPOTENCY_CONFLICT' },
      });
      expect(await ownOrderDocs()).toHaveLength(1);
      expect(await ownBalanceTx()).toHaveLength(1);
      expect((await db.collection('customers').doc(customerId).get()).data().balance).toBe(35000);
    });

    test('pre-existing unbound order is not promoted to a durable receipt', async () => {
      const payload = basePayload();
      const orderId = `${tenantId}_${payload.idempotencyKey}`;
      await db.collection('diamondOrders').doc(orderId).set({
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        serviceId,
        serviceName: 'Diamantes 100',
        price: 15000,
        freeFireId: '987654321',
        status: 'pending',
        idempotencyKey: payload.idempotencyKey,
        createdAt: admin.firestore.Timestamp.now(),
      });

      await expect(createDiamondOrder(payload, customerCtx())).rejects.toMatchObject({
        code: 'failed-precondition', details: { code: 'IDEMPOTENCY_LEGACY_UNVERIFIABLE' },
      });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);
      expect(await ownOrderDocs()).toHaveLength(1);
      expect(await ownBalanceTx()).toHaveLength(0);
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test('creation notifications: Telegram to tenant admin chat + email to account email (folds)', async () => {
      const payload = basePayload();
      const result = await createDiamondOrder(payload, customerCtx());

      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      const [tgTenant, tgMessage] = sendTelegramAdminNotification.mock.calls[0];
      expect(tgTenant).toBe(tenantId);
      expect(tgMessage).toContain('Nuevo Pedido de Diamantes');
      expect(tgMessage).toContain('Diamantes 100');
      expect(tgMessage).toContain('123456789');
      expect(tgMessage).toContain(result.orderId);
      expect(tgMessage).toContain('customer@test.com');
      expect(tgMessage).toContain('COP');

      expect(sendEmail).toHaveBeenCalledTimes(1);
      const [emailTenant, emailTo, emailSubject, emailHtml] = sendEmail.mock.calls[0];
      expect(emailTenant).toBe(tenantId);
      expect(emailTo).toBe('customer@test.com');
      expect(emailSubject).toContain('diamantes');
      expect(emailHtml).toContain('Pedido Recibido');
      expect(emailHtml).toContain('123456789');
      expect(emailHtml).toContain(result.orderId);

      // Ningún reseller ni otro tenant es notificado.
      expect(mockAccessLog.telegram).toHaveLength(1);
      expect(mockAccessLog.email).toHaveLength(1);
    });

    test('SMTP failure does not fail the purchase → order stays pending (logged path)', async () => {
      sendEmail.mockResolvedValueOnce({ ok: false, error: 'SMTP_NOT_CONFIGURED' });

      const result = await createDiamondOrder(basePayload(), customerCtx());

      expect(result).toMatchObject({ success: true, status: 'pending', newBalance: 35000 });

      const orderDoc = await db.collection('diamondOrders').doc(result.orderId).get();
      expect(orderDoc.exists).toBe(true);
      expect(orderDoc.data().status).toBe('pending');
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);
      // El intento de envío existió y falló (no se traga sin intento).
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });
  });

  describe('processDiamondOrder (D2)', () => {
    async function createPendingOrder() {
      const payload = basePayload();
      const result = await createDiamondOrder(payload, customerCtx());
      // La creación ya notificó (email "recibido"); aislar lo que afirma cada test.
      sendEmail.mockClear();
      sendTelegramAdminNotification.mockClear();
      mockAccessLog.email.length = 0;
      mockAccessLog.telegram.length = 0;
      return result.orderId;
    }

    test('admin confirms → completed + processedAt/processedBy + confirmation email', async () => {
      const orderId = await createPendingOrder();
      const adminCtx = await createAdminContext();

      const result = await processDiamondOrder({ orderId, action: 'confirm' }, adminCtx);

      expect(result).toMatchObject({ success: true, orderId, status: 'completed' });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('completed');
      expect(orderDoc.data().processedBy).toBe(adminCtx.auth.uid);
      expect(orderDoc.data().processedAt).toBeTruthy();

      // Sin refund en confirm: el saldo sigue descontado.
      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);

      expect(sendEmail).toHaveBeenCalledTimes(1);
      const [, emailTo, subject, html] = sendEmail.mock.calls[0];
      expect(emailTo).toBe('customer@test.com');
      expect(subject).toContain('completado');
      expect(html).toContain('Pedido Completado');
      expect(html).toContain('Diamantes 100');
    });

    test('admin rejects → rejected + automatic refund exactly once + refund email', async () => {
      const orderId = await createPendingOrder();
      const adminCtx = await createAdminContext();

      const result = await processDiamondOrder(
        { orderId, action: 'reject', reason: 'ID de jugador inválido' },
        adminCtx
      );

      expect(result).toMatchObject({ success: true, orderId, status: 'rejected', newBalance: 50000 });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('rejected');
      expect(orderDoc.data().processedBy).toBe(adminCtx.auth.uid);
      expect(orderDoc.data().rejectReason).toBe('ID de jugador inválido');

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(50000);

      const refundTx = await db.collection('balanceTransactions').doc(`${orderId}_refund`).get();
      expect(refundTx.exists).toBe(true);
      expect(refundTx.data()).toMatchObject({
        customerId,
        amount: 15000,
        type: 'diamond_refund',
        diamondOrderId: orderId,
        tenantId,
      });

      expect(sendEmail).toHaveBeenCalledTimes(1);
      const [, emailTo, subject, html] = sendEmail.mock.calls[0];
      expect(emailTo).toBe('customer@test.com');
      expect(subject).toContain('rechazado');
      expect(html).toContain('Pedido Rechazado');
      expect(html).toContain('reembolsado');
      expect(html).toContain('ID de jugador inválido');
    });

    test('double-confirm → failed-precondition, order stays unchanged', async () => {
      const orderId = await createPendingOrder();
      const adminCtx = await createAdminContext();

      await processDiamondOrder({ orderId, action: 'confirm' }, adminCtx);
      const afterFirst = (await db.collection('diamondOrders').doc(orderId).get()).data();

      await expect(processDiamondOrder({ orderId, action: 'confirm' }, adminCtx))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'PEDIDO_YA_PROCESADO' } });

      const afterSecond = (await db.collection('diamondOrders').doc(orderId).get()).data();
      expect(afterSecond.status).toBe('completed');
      expect(afterSecond.processedAt).toEqual(afterFirst.processedAt);
      expect(afterSecond.processedBy).toBe(adminCtx.auth.uid);

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);
    });

    test('reject-after-confirm → failed-precondition, balance unchanged (no reversal)', async () => {
      const orderId = await createPendingOrder();
      const adminCtx = await createAdminContext();

      await processDiamondOrder({ orderId, action: 'confirm' }, adminCtx);

      await expect(processDiamondOrder({ orderId, action: 'reject', reason: 'ahora no' }, adminCtx))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'PEDIDO_YA_PROCESADO' } });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('completed');
      expect(orderDoc.data().rejectReason).toBeUndefined();

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);
      const refundTx = await db.collection('balanceTransactions').doc(`${orderId}_refund`).get();
      expect(refundTx.exists).toBe(false);
    });

    test('confirm-after-reject → failed-precondition, no second refund', async () => {
      const orderId = await createPendingOrder();
      const adminCtx = await createAdminContext();

      await processDiamondOrder({ orderId, action: 'reject' }, adminCtx);

      await expect(processDiamondOrder({ orderId, action: 'confirm' }, adminCtx))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'PEDIDO_YA_PROCESADO' } });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('rejected');

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(50000);
      const refundSnap = await db.collection('balanceTransactions')
        .where('diamondOrderId', '==', orderId)
        .where('type', '==', 'diamond_refund')
        .get();
      expect(refundSnap.size).toBe(1);
    });

    test('cross-tenant admin → permission-denied, order unchanged', async () => {
      const orderId = await createPendingOrder();
      const foreignAdminCtx = await createAdminContext(otherTenantId);

      await expect(processDiamondOrder({ orderId, action: 'confirm' }, foreignAdminCtx))
        .rejects.toMatchObject({ code: 'permission-denied', details: { code: 'NO_AUTORIZADO' } });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('pending');
      expect(orderDoc.data().processedAt).toBeUndefined();
    });

    test('superadmin bypasses tenant match', async () => {
      const orderId = await createPendingOrder();
      const superCtx = await createAdminContext(null, 'superadmin');

      const result = await processDiamondOrder({ orderId, action: 'confirm' }, superCtx);
      expect(result).toMatchObject({ success: true, status: 'completed' });
    });

    test('non-admin (client) → permission-denied "No tiene permisos de admin"', async () => {
      const orderId = await createPendingOrder();

      await expect(processDiamondOrder({ orderId, action: 'confirm' }, customerCtx()))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene permisos de admin' });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('pending');
    });

    test('unauthenticated → unauthenticated', async () => {
      await expect(processDiamondOrder({ orderId: 'x', action: 'confirm' }, { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('invalid action → ACCION_INVALIDA; unknown order → not-found', async () => {
      const orderId = await createPendingOrder();
      const adminCtx = await createAdminContext();

      await expect(processDiamondOrder({ orderId, action: 'deleteAll' }, adminCtx))
        .rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'ACCION_INVALIDA' } });

      await expect(processDiamondOrder({ orderId: 'no-such-order', action: 'confirm' }, adminCtx))
        .rejects.toMatchObject({ code: 'not-found', details: { code: 'PEDIDO_NO_ENCONTRADO' } });

      const orderDoc = await db.collection('diamondOrders').doc(orderId).get();
      expect(orderDoc.data().status).toBe('pending');
    });
  });

  describe('D4 — wholesale/regular purchase exclusion (server-side)', () => {
    async function seedReseller() {
      const resellerRef = await db.collection('resellers').add({
        tenantId,
        email: 'reseller@test.com',
        name: 'Reseller Test',
        balance: 100000,
        isActive: true,
        commissionPercent: 10,
        createdAt: admin.firestore.Timestamp.now(),
      });
      return resellerRef.id;
    }

    test('processBulkPurchase of a diamond service → failed-precondition, no deduction, no purchase', async () => {
      const resellerId = await seedReseller();
      const ctx = { auth: { uid: resellerId, token: { role: 'reseller', email: 'reseller@test.com' } } };

      await expect(processBulkPurchaseHandler({ serviceId, tenantId, quantity: 1 }, ctx))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'Este servicio no está disponible para esta compra',
          details: { code: 'DIAMOND_NOT_PURCHASABLE' },
        });

      const resellerDoc = await db.collection('resellers').doc(resellerId).get();
      expect(resellerDoc.data().balance).toBe(100000);

      const purchasesSnap = await db.collection('purchases')
        .where('resellerId', '==', resellerId)
        .get();
      expect(purchasesSnap.size).toBe(0);

      const txSnap = await db.collection('balanceTransactions')
        .where('customerId', '==', resellerId)
        .get();
      expect(txSnap.size).toBe(0);
    });

    test('processPurchase (stale client) with a diamond service → failed-precondition, no side effects', async () => {
      await expect(processPurchaseHandler({ serviceId, tenantId }, customerCtx()))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'Este servicio no está disponible para esta compra',
          details: { code: 'DIAMOND_NOT_PURCHASABLE' },
        });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(customerBalance);

      const purchasesSnap = await db.collection('purchases')
        .where('customerId', '==', customerId)
        .get();
      expect(purchasesSnap.size).toBe(0);
      expect(await ownBalanceTx()).toHaveLength(0);
    });

    test('service layer guards fire directly (serviceType default keeps legacy flow intact)', async () => {
      await expect(processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com' }))
        .rejects.toThrow('DIAMOND_NOT_PURCHASABLE');

      // Legacy sin serviceType ⇒ 'subscription' sigue comprable (guard no lo toca).
      const legacyRef = await db.collection('services').add({
        name: 'Legacy Sub',
        price: 5000,
        durationDays: 30,
        tenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });
      const accountRef = await db.collection('services').doc(legacyRef.id).collection('accounts').add({
        credential: { email: 'legacy@test.com', password: 'x' },
        availableProfiles: 1,
        status: 'available',
        tenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });
      await accountRef.collection('profiles').add({ name: 'P1', pin: '1234', status: 'available' });

      const result = await processPurchase({
        serviceId: legacyRef.id,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      });
      expect(result).toMatchObject({ purchaseId: expect.any(String), price: 5000 });
    });
  });

  describe("B5' — spec gap review (T1): escenarios sin cubrir", () => {
    test('multi-tenant isolation: purchase of t2 notifies t2 only, t1 documents untouched', async () => {
      const service2Ref = await db.collection('services').add({
        name: 'Diamantes 50',
        price: 5000,
        serviceType: 'diamond',
        active: true,
        terms: 'Términos t2',
        description: 'Recarga t2',
        tenantId: otherTenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });
      const customer2Ref = await db.collection('customers').add({
        tenantId: otherTenantId,
        email: 'customer2@test.com',
        balance: 30000,
        createdAt: admin.firestore.Timestamp.now(),
      });
      const ctx2 = {
        auth: {
          uid: customer2Ref.id,
          token: { email: 'customer2@test.com', email_verified: true },
        },
      };
      await db.collection('users').doc(customer2Ref.id).set({ customerTenantId: otherTenantId });

      const result = await createDiamondOrder(
        {
          serviceId: service2Ref.id,
          tenantId: otherTenantId,
          freeFireId: '987654321',
          idempotencyKey: uniqueKey(),
        },
        ctx2
      );

      expect(result).toMatchObject({ success: true, status: 'pending', price: 5000, newBalance: 25000 });

      // Notificaciones exclusivamente al tenant comprador.
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendTelegramAdminNotification.mock.calls[0][0]).toBe(otherTenantId);
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0]).toBe(otherTenantId);
      expect(sendEmail.mock.calls[0][1]).toBe('customer2@test.com');

      // El pedido vive en t2; la colección de t1 queda vacía.
      const orderDoc = await db.collection('diamondOrders').doc(result.orderId).get();
      expect(orderDoc.data()).toMatchObject({ tenantId: otherTenantId, customerId: customer2Ref.id });
      expect(await ownOrderDocs()).toHaveLength(0);

      // Saldos: sólo el cliente de t2 se debita; el de t1 queda intacto.
      const customer2Doc = await db.collection('customers').doc(customer2Ref.id).get();
      expect(customer2Doc.data().balance).toBe(25000);
      const customer1Doc = await db.collection('customers').doc(customerId).get();
      expect(customer1Doc.data().balance).toBe(customerBalance);

      // balanceTransactions del pedido pertenecen al tenant t2.
      const txDoc = await db.collection('balanceTransactions').doc(result.orderId).get();
      expect(txDoc.data()).toMatchObject({ tenantId: otherTenantId, amount: -5000 });
      const t1Tx = await db
        .collection('balanceTransactions')
        .where('customerId', '==', customerId)
        .get();
      expect(t1Tx.size).toBe(0);
    });

    test('service price edited before purchase → in-transaction price is the source of truth', async () => {
      await db.collection('services').doc(serviceId).update({ price: 20000 });

      const payload = basePayload();
      const result = await createDiamondOrder(payload, customerCtx());

      expect(result).toMatchObject({ success: true, price: 20000, newBalance: 30000 });

      const orderDoc = await db.collection('diamondOrders').doc(result.orderId).get();
      expect(orderDoc.data().price).toBe(20000);

      const txDoc = await db.collection('balanceTransactions').doc(result.orderId).get();
      expect(txDoc.data().amount).toBe(-20000);

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(30000);
    });

    test('Telegram failure does not fail the purchase → order stays pending (best-effort)', async () => {
      sendTelegramAdminNotification.mockRejectedValueOnce(new Error('telegram down'));

      const result = await createDiamondOrder(basePayload(), customerCtx());

      expect(result).toMatchObject({ success: true, status: 'pending', newBalance: 35000 });

      const orderDoc = await db.collection('diamondOrders').doc(result.orderId).get();
      expect(orderDoc.exists).toBe(true);
      expect(orderDoc.data().status).toBe('pending');

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(35000);

      // El email igual se intentó (side effects agregados, allSettled).
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    });
  });

  describe('email templates (D2)', () => {
    test('received/completed/rejected templates render Spanish content', () => {
      const received = buildDiamondOrderReceivedEmail({
        serviceName: 'Diamantes 100',
        price: 15000,
        freeFireId: '123456789',
        orderId: 'ord-1',
      });
      expect(received).toContain('Pedido Recibido');
      expect(received).toContain('Diamantes 100');
      expect(received).toContain('123456789');
      expect(received).toContain('ord-1');
      expect(received).toContain('Pendiente');

      const completed = buildDiamondOrderCompletedEmail({
        serviceName: 'Diamantes 100',
        price: 15000,
        freeFireId: '123456789',
        orderId: 'ord-1',
      });
      expect(completed).toContain('Pedido Completado');
      expect(completed).toContain('Completado');
      expect(completed).toContain('123456789');

      const rejected = buildDiamondOrderRejectedEmail({
        serviceName: 'Diamantes 100',
        price: 15000,
        orderId: 'ord-1',
        reason: 'ID inválido',
      });
      expect(rejected).toContain('Pedido Rechazado');
      expect(rejected).toContain('reembolsado');
      expect(rejected).toContain('ID inválido');
      expect(rejected).toContain('Rechazado');
    });
  });
});
