// Roulette handler tests (T4.4) — pure handlers against the Firestore emulator.

const admin = require('firebase-admin');
const { processSpin, notifyPrizeWon } = require('../../roulette');

describe('Roulette pure handlers', () => {
  let db;
  let tenantId;
  let uid;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  beforeEach(async () => {
    // T5.1 (R-B fix): whole-collection wipes removed — uid/tenantId are fresh
    // unique per test and every query here is scoped to them.
    tenantId = 'tenant-roulette-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
    uid = 'customer-roulette-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
    await db.collection('users').doc(uid).set({ customerTenantId: tenantId });
  });

  const ctx = () => ({ auth: { uid, token: { email: 'roulette@test.com' } } });

  describe('processSpin', () => {
    test('rejects unauthenticated', async () => {
      await expect(processSpin({}, { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('missing tenantId → invalid-argument', async () => {
      await expect(processSpin({}, ctx()))
        .rejects.toMatchObject({ code: 'invalid-argument', message: 'tenantId es requerido' });
    });

    test('unknown customer → membership pending', async () => {
      await expect(processSpin({ tenantId }, ctx()))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' } });
    });

    test('customer without roulette config → failed-precondition', async () => {
      await db.collection('customers').doc(uid).set({ tenantId, email: 'roulette@test.com', balance: 50000 });
      await expect(processSpin({ tenantId }, ctx()))
        .rejects.toMatchObject({ code: 'failed-precondition', message: 'Ruleta no configurada para este tenant' });
    });

    test('happy path: paid spin on single nothing-prize config → success envelope + balance decremented', async () => {
      await db.collection('customers').doc(uid).set({ tenantId, email: 'roulette@test.com', balance: 50000 });
      await db.collection('rouletteConfig').doc(tenantId).set({
        isEnabled: true,
        pricePerSpin: 1000,
        spinsForFreeSpin: 3,
        prizes: [
          { id: 'nothing', name: 'Nada', type: 'nothing', cost: 0, probability: 100, isActive: true },
        ],
      });

      const result = await processSpin({ tenantId }, ctx());

      expect(result).toMatchObject({
        success: true,
        transactionId: expect.any(String),
        prize: { id: 'nothing', name: 'Nada', type: 'nothing' },
        newBalance: 49000,
        spinType: 'paid',
        pityMode: expect.any(String),
      });

      const txnDoc = await db.collection('spinTransactions').doc(result.transactionId).get();
      expect(txnDoc.exists).toBe(true);
      expect(txnDoc.data()).toMatchObject({ customerId: uid, tenantId, prizeId: 'nothing', price: 1000 });

      const customerDoc = await db.collection('customers').doc(uid).get();
      expect(customerDoc.data().balance).toBe(49000);
    });

    test('disabled roulette → failed-precondition', async () => {
      await db.collection('customers').doc(uid).set({ tenantId, email: 'roulette@test.com', balance: 50000 });
      await db.collection('rouletteConfig').doc(tenantId).set({
        isEnabled: false,
        prizes: [{ id: 'nothing', name: 'Nada', type: 'nothing', cost: 0, probability: 100, isActive: true }],
      });
      await expect(processSpin({ tenantId }, ctx()))
        .rejects.toMatchObject({ code: 'failed-precondition', message: 'Ruleta deshabilitada' });
    });

    test('insufficient balance → failed-precondition', async () => {
      await db.collection('customers').doc(uid).set({ tenantId, email: 'roulette@test.com', balance: 500 });
      await db.collection('rouletteConfig').doc(tenantId).set({
        isEnabled: true,
        pricePerSpin: 1000,
        prizes: [{ id: 'nothing', name: 'Nada', type: 'nothing', cost: 0, probability: 100, isActive: true }],
      });
      await expect(processSpin({ tenantId }, ctx()))
        .rejects.toMatchObject({ code: 'failed-precondition', message: 'Saldo insuficiente' });
    });

    test('B7 cross-tenant spin → TENANT_INVALIDO, no balance charged, no spin recorded', async () => {
      await db.collection('customers').doc(uid).set({ tenantId: 'tenant-customer-b7', email: 'roulette@test.com', balance: 50000 });
      await db.collection('users').doc(uid).set({ customerTenantId: 'tenant-customer-b7' });
      await db.collection('rouletteConfig').doc(tenantId).set({
        isEnabled: true,
        pricePerSpin: 1000,
        spinsForFreeSpin: 3,
        prizes: [{ id: 'nothing', name: 'Nada', type: 'nothing', cost: 0, probability: 100, isActive: true }],
      });

      await expect(processSpin({ tenantId }, ctx()))
        .rejects.toMatchObject({
          code: 'permission-denied',
          message: 'Tenant no autorizado',
          details: { code: 'TENANT_INVALIDO' },
        });

      const customerDoc = await db.collection('customers').doc(uid).get();
      expect(customerDoc.data().balance).toBe(50000);
      const spinsSnap = await db.collection('spinTransactions').where('customerId', '==', uid).get();
      expect(spinsSnap.size).toBe(0);
    });

    test('customer doc without balance cannot pass the price check', async () => {
      await db.collection('customers').doc(uid).set({ tenantId, email: 'roulette@test.com' });
      await db.collection('rouletteConfig').doc(tenantId).set({
        isEnabled: true,
        pricePerSpin: 1000,
        spinsForFreeSpin: 3,
        prizes: [{ id: 'nothing', name: 'Nada', type: 'nothing', cost: 0, probability: 100, isActive: true }],
      });

      await expect(processSpin({ tenantId }, ctx()))
        .rejects.toMatchObject({ code: 'failed-precondition', message: 'Saldo insuficiente' });

      const spinsSnap = await db.collection('spinTransactions').where('customerId', '==', uid).get();
      expect(spinsSnap.size).toBe(0);
    });
  });

  describe('notifyPrizeWon', () => {
    test('rejects unauthenticated', async () => {
      await expect(notifyPrizeWon({}, { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('missing transactionId → invalid-argument', async () => {
      await expect(notifyPrizeWon({}, ctx()))
        .rejects.toMatchObject({ code: 'invalid-argument', message: 'transactionId es requerido' });
    });

    test('unknown transaction → not-found', async () => {
      await expect(notifyPrizeWon({ transactionId: 'nope-txn' }, ctx()))
        .rejects.toMatchObject({ code: 'not-found', message: 'Transacción no encontrada' });
    });

    test('foreign transaction → permission-denied', async () => {
      const txnRef = await db.collection('spinTransactions').add({ customerId: 'someone-else', tenantId, prizeId: 'x' });
      await expect(notifyPrizeWon({ transactionId: txnRef.id }, ctx()))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene acceso a esta transacción' });
    });

    test('nothing-prize: marks notified without throwing (idempotent notify)', async () => {
      await db.collection('customers').doc(uid).set({ tenantId });
      const txnRef = await db.collection('spinTransactions').add({
        customerId: uid, tenantId, prizeId: 'nothing', prizeName: 'Nada', notified: false,
      });
      const result = await notifyPrizeWon({ transactionId: txnRef.id }, ctx());
      expect(result).toEqual({ success: true, notified: true });

      const txnDoc = await txnRef.get();
      expect(txnDoc.data().notified).toBe(true);
    });

    test('already notified → short-circuits without re-processing', async () => {
      await db.collection('customers').doc(uid).set({ tenantId });
      const txnRef = await db.collection('spinTransactions').add({
        customerId: uid, tenantId, prizeId: 'nothing', notified: true,
      });
      const result = await notifyPrizeWon({ transactionId: txnRef.id }, ctx());
      expect(result).toEqual({ success: true, notified: true });
    });
  });
});
