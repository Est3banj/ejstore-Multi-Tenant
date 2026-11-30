// Real isolated emulators; only delivery providers are replaced.
jest.mock('../../email', () => ({
  sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  buildOtpEmail: jest.fn().mockReturnValue('synthetic'),
  buildDiamondOrderReceivedEmail: jest.fn().mockReturnValue('synthetic'),
}));
jest.mock('../../telegram', () => ({ sendTelegramAdminNotification: jest.fn().mockResolvedValue(true) }));
jest.mock('../../services/notificationService', () => ({ sendPurchaseNotifications: jest.fn().mockResolvedValue() }));

const { randomUUID, createHash } = require('node:crypto');
const { db, auth, admin } = require('../../config');
const { processPurchase, processBulkPurchase } = require('../../purchases');
const { processPurchase: purchaseService } = require('../../services/purchaseService');
const { createDiamondOrder } = require('../../diamondOrders');
const { processSpin, notifyPrizeWon } = require('../../roulette');
const { sendOtpVerification, verifyOtpCode } = require('../../otp');
const { bootstrapCustomer } = require('../../services/customerMembership');
const { sendEmail } = require('../../email');
const { sendTelegramAdminNotification } = require('../../telegram');

describe('Authoritative membership consumers', () => {
  let uid, tenantId, other, serviceId, diamondId, context, email;
  const payload = () => ({ tenantId, serviceId, freeFireId: '123456789', idempotencyKey: `fin2_${randomUUID()}` });
  const operations = {
    purchase: () => processPurchase(payload(), context),
    diamond: () => createDiamondOrder({ ...payload(), serviceId: diamondId }, context),
    spin: () => processSpin({ tenantId }, context),
    otp: () => sendOtpVerification({ tenantId }, context),
  };
  beforeEach(async () => {
    jest.clearAllMocks();
    tenantId = `mc-${randomUUID()}`; other = `mc-${randomUUID()}`;
    const user = await auth.createUser({ email: `${randomUUID()}@example.invalid`, emailVerified: true });
    uid = user.uid; email = user.email;
    context = { auth: { uid, token: { email, email_verified: true } } };
    await db.collection('tenants').doc(tenantId).set({ isActive: true });
    await db.collection('users').doc(uid).set({ customerTenantId: tenantId });
    await db.collection('customers').doc(uid).set({ tenantId, balance: 50000, email });
    const service = await db.collection('services').add({ tenantId, name: 'Subscription', price: 1000 });
    serviceId = service.id;
    await service.collection('accounts').add({ credential: { email: 'synthetic', password: 'synthetic' }, status: 'available' });
    diamondId = (await db.collection('services').add({ tenantId, name: 'Diamond', serviceType: 'diamond', price: 2000 })).id;
    await db.collection('rouletteConfig').doc(tenantId).set({ isEnabled: true, pricePerSpin: 1000,
      prizes: [{ id: 'nothing', name: 'Nada', type: 'nothing', probability: 100, cost: 0 }] });
  });
  afterEach(() => jest.restoreAllMocks());

  async function untouched() {
    expect((await db.collection('customers').doc(uid).get()).data().balance).toBe(50000);
    for (const collection of ['purchases', 'diamondOrders', 'spinTransactions', 'balanceTransactions']) {
      expect((await db.collection(collection).where('customerId', '==', uid).get()).empty).toBe(true);
    }
    expect((await db.collection('services').doc(serviceId).collection('accounts').get()).docs[0].data().status).toBe('available');
    expect((await db.collection('otpVerifications').doc(createHash('sha256').update(email).digest('hex')).get()).exists).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
  }

  test.each(Object.keys(operations))('%s: historical customer field is never proof', async name => {
    await db.collection('users').doc(uid).delete();
    await expect(operations[name]()).rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' } });
    await untouched();
  });
  test.each(Object.keys(operations))('%s: adulterated customer mirror fails closed', async name => {
    await db.collection('customers').doc(uid).update({ tenantId: other });
    await expect(operations[name]()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    await untouched();
  });
  test.each(Object.keys(operations))('%s: claim conflicts with authority', async name => {
    context.auth.token.tenantId = other;
    await expect(operations[name]()).rejects.toMatchObject({ code: 'permission-denied', details: { code: 'TENANT_INVALIDO' } });
    await untouched();
  });
  test.each(Object.keys(operations))('%s: request conflicts with authority', async name => {
    const original = tenantId; tenantId = other;
    await expect(operations[name]()).rejects.toMatchObject({ code: 'permission-denied', details: { code: 'TENANT_INVALIDO' } });
    tenantId = original;
    await untouched();
  });
  test.each(['purchase', 'diamond', 'spin'])('%s: authority checked again in debit transaction', async name => {
    const firestore = admin.firestore();
    const run = firestore.runTransaction.bind(firestore);
    let changed = false;
    // Target the authority read itself, independent of how the idempotency lock
    // is acquired. The mutation is after prechecks and before the debit's read.
    jest.spyOn(firestore, 'runTransaction').mockImplementation(callback => run(async transaction => {
      const get = transaction.get.bind(transaction);
      transaction.get = async (ref, ...args) => {
        if (!changed && ref.path === `users/${uid}`) {
          changed = true;
          await db.collection('users').doc(uid).update({ customerTenantId: other });
        }
        return get(ref, ...args);
      };
      return callback(transaction);
    }));
    await expect(operations[name]()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    expect(changed).toBe(true);
    await untouched();
  });
  test('internal purchase service cannot bypass authority', async () => {
    await db.collection('users').doc(uid).delete();
    await expect(purchaseService({ serviceId, tenantId, customerId: uid })).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    await untouched();
  });
  test.each(['purchase', 'diamond', 'spin'])('%s: signed historical recovery preserves balance and permits operation', async name => {
    await db.collection('users').doc(uid).delete();
    await auth.setCustomUserClaims(uid, { role: 'client', tenantId });
    await bootstrapCustomer({ tenantId: other }, context);
    expect((await db.collection('customers').doc(uid).get()).data().balance).toBe(50000);
    expect(await operations[name]()).toMatchObject({ success: true });
  });
  test.each(['admin', 'reseller', 'superadmin'].flatMap(role =>
    ['purchase', 'diamond', 'spin'].map(name => [role, name])))('%s: own privileged customer balance retains %s flow with signed tenant', async (role, name) => {
    await db.collection('users').doc(uid).delete();
    context.auth.token = { ...context.auth.token, role, tenantId };
    expect(await operations[name]()).toMatchObject({ success: true });
    expect((await db.collection('users').doc(uid).get()).exists).toBe(false);
  });
  test.each(['admin', 'reseller', 'superadmin'])('OTP %s routes by current Admin Auth claims, ignoring customer field', async role => {
    await auth.setCustomUserClaims(uid, { role, tenantId });
    await db.collection('customers').doc(uid).update({ tenantId: other });
    await sendOtpVerification({}, context);
    expect(sendEmail).toHaveBeenCalledWith(tenantId, email, expect.any(String), expect.any(String));
  });
  test('OTP verification rejects foreign saved tenant without marking Auth or consuming attempt', async () => {
    await auth.updateUser(uid, { emailVerified: false });
    await sendOtpVerification({}, context);
    const ref = db.collection('otpVerifications').doc(createHash('sha256').update(email).digest('hex'));
    await ref.update({ tenantId: other });
    await expect(verifyOtpCode({ code: '123456' }, context)).rejects.toMatchObject({ details: { code: 'TENANT_INVALIDO' } });
    expect((await auth.getUser(uid)).emailVerified).toBe(false);
    expect((await ref.get()).data().attempts).toBe(0);
  });
  test('prize notification rejects foreign persisted tenant before delivery or marking', async () => {
    const ref = await db.collection('spinTransactions').add({ customerId: uid, tenantId: other, prizeId: 'gift' });
    await expect(notifyPrizeWon({ transactionId: ref.id }, context)).rejects.toMatchObject({ details: { code: 'TENANT_INVALIDO' } });
    expect((await ref.get()).data().notified).toBeUndefined();
    await ref.delete();
    await untouched();
  });
  test('bulk purchase rejects contradictory reseller claim before debit', async () => {
    context.auth.token = { role: 'reseller', tenantId: other };
    await db.collection('resellers').doc(uid).set({ tenantId, balance: 50000, isActive: true });
    await expect(processBulkPurchase({ tenantId, serviceId, quantity: 1 }, context)).rejects.toMatchObject({ details: { code: 'TENANT_INVALIDO' } });
    expect((await db.collection('resellers').doc(uid).get()).data().balance).toBe(50000);
    await untouched();
  });
});
