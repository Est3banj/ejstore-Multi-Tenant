jest.mock('../../telegram', () => ({
  sendTelegramAdminNotification: jest.fn().mockResolvedValue(true),
  sendTelegramResellerNotification: jest.fn().mockResolvedValue(true),
}));
jest.mock('../../email', () => ({
  ...jest.requireActual('../../email'), sendEmail: jest.fn().mockResolvedValue({ ok: true }),
}));
const http = require('http');
const admin = require('firebase-admin');
const { createApp } = require('../../../api/src/app');
const { sendEmail } = require('../../email');
const { sendTelegramAdminNotification } = require('../../telegram');
const { createRechargeRequest, processRecharge } = require('../../recharges');

describe('recharge server writer, real HTTP/Bearer and financial recovery', () => {
  let db, auth, server, base, customer, operator, foreign, reseller;
  const users = [];
  const tenantId = 'recharge-api-a';
  const payload = () => ({ tenantId, amount: 10000, customerName: 'Synthetic', customerPhone: '3001234567', idempotencyKey: 'stable-recharge-key' });
  async function actor(claims = {}, verified = true) {
    const user = await auth.createUser({ email: `recharge-${Date.now()}-${users.length}@example.test`, password: 'testpassword123', emailVerified: verified });
    users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, claims);
    const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'testpassword123', returnSecureToken: true }),
    });
    const { idToken } = await login.json(); expect(idToken).toBeTruthy();
    return { uid: user.uid, idToken, context: { auth: { uid: user.uid, token: { ...claims, email_verified: verified } } } };
  }
  async function call(name, data, who = customer) {
    const response = await fetch(`${base}/api/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${who.idToken}` }, body: JSON.stringify({ data }) });
    return { status: response.status, body: await response.json() };
  }
  const balance = async () => (await db.collection('customers').doc(customer.uid).get()).data().balance;
  beforeAll(async () => {
    if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-ejstore' });
    db = admin.firestore(); auth = admin.auth();
    await db.collection('tenants').doc(tenantId).set({ isActive: true });
    server = http.createServer(createApp()); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    sendEmail.mockReset().mockResolvedValue({ ok: true }); sendTelegramAdminNotification.mockReset().mockResolvedValue(true);
    customer = await actor(); operator = await actor({ role: 'admin', tenantId });
    foreign = await actor({ role: 'admin', tenantId: 'recharge-api-b' }); reseller = await actor({ role: 'reseller', tenantId });
    await db.collection('users').doc(customer.uid).set({ customerTenantId: tenantId });
    await db.collection('customers').doc(customer.uid).set({ tenantId, balance: 1234, email: 'synthetic@example.test', phone: '3001234567' });
  });
  afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); for (const uid of users) await auth.deleteUser(uid); });

  test('HTTP request/replay ignores forged financial identity/status, enforces cross tenant and privileged roles', async () => {
    const first = await call('createRechargeRequest', { ...payload(), userId: 'victim', customerId: 'victim', status: 'approved', amountInCents: 1, processedBy: 'fake', notifiedAt: 'fake' });
    expect(first.status).toBe(200); const { rechargeId } = first.body.result;
    const saved = (await db.collection('recharges').doc(rechargeId).get()).data();
    expect(saved).toMatchObject({ userId: customer.uid, tenantId, status: 'pending', amount: 10000 });
    expect(saved.processedBy).toBeUndefined(); expect(saved.amountInCents).toBeUndefined();
    expect((await call('createRechargeRequest', payload())).body.result.rechargeId).toBe(rechargeId);
    expect((await db.collection('recharges').where('userId', '==', customer.uid).get()).size).toBe(1);
    expect((await call('createRechargeRequest', { ...payload(), tenantId: 'recharge-api-b' })).status).toBe(403);
    for (const who of [customer, foreign, reseller]) expect((await call('processRecharge', { rechargeId, action: 'approve', role: 'superadmin', tenantId }, who)).status).toBe(403);
    expect(await balance()).toBe(1234);
    expect((await call('processRecharge', { rechargeId, action: 'approve' }, operator)).body.result).toEqual({ success: true, status: 'approved' });
    expect(await balance()).toBe(11234);
    expect((await call('processRecharge', { rechargeId, action: 'approve' }, operator)).status).toBe(409);
    expect((await call('getRechargeHistory', {})).body.result.recharges[0]).toMatchObject({ id: rechargeId, amount: 10000, status: 'approved' });
    expect((await call('checkRechargePayment', { rechargeId }, foreign)).status).toBe(403);
    expect(await balance()).toBe(11234);
    expect((await db.collection('balanceTransactions').doc(rechargeId).get()).data()).toMatchObject({ amount: 10000, customerId: customer.uid });
  });

  test.each(['approve', 'reject'])('%s SMTP failure returns committed success; replay/poll retries only failed channel without credit/refund duplication', async action => {
    const { body } = await call('createRechargeRequest', payload()); const { rechargeId } = body.result;
    sendTelegramAdminNotification.mockClear(); sendEmail.mockRejectedValueOnce(new Error('SMTP down'));
    const first = await call('processRecharge', { rechargeId, action, reason: 'sin pago' }, operator);
    expect(first.status).toBe(200);
    const expected = action === 'approve' ? 11234 : 1234;
    expect(await balance()).toBe(expected);
    const ref = db.collection('recharges').doc(rechargeId);
    expect((await ref.get()).data().statusNotifiedAtDelivery).toMatchObject({ status: 'pending', sent: { inapp: true, telegram: true } });
    expect((await call('processRecharge', { rechargeId, action }, operator)).status).toBe(409);
    expect(sendEmail).toHaveBeenCalledTimes(2); expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    expect((await ref.get()).data().statusNotifiedAt).toBeDefined();
    expect((await call('checkRechargePayment', { rechargeId })).status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(await balance()).toBe(expected);
    expect((await db.collection('balanceTransactions').doc(rechargeId).get()).exists).toBe(action === 'approve');
    expect((await db.collection('notifications').where('userId', '==', customer.uid).get()).size).toBe(1);
  });

  test('settlement awaits provider completion; concurrent retry cannot duplicate business or delivery', async () => {
    const { rechargeId } = await createRechargeRequest(payload(), customer.context);
    let release; sendEmail.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    let finished = false;
    const operation = processRecharge({ rechargeId, action: 'approve' }, operator.context).then(value => { finished = true; return value; });
    while (!release) await new Promise(resolve => setTimeout(resolve, 10));
    expect(finished).toBe(false);
    await expect(processRecharge({ rechargeId, action: 'approve' }, operator.context)).rejects.toMatchObject({ details: { code: 'RECARGA_YA_PROCESADA' } });
    expect(sendEmail).toHaveBeenCalledTimes(1); expect(await balance()).toBe(11234);
    release({ ok: true }); await operation;
  });

  test('fake token role cannot bypass verification; current Admin Auth beats stale admin token', async () => {
    const unverified = await actor({}, false);
    await expect(createRechargeRequest(payload(), { auth: { uid: unverified.uid, token: { role: 'admin', email_verified: false } } })).rejects.toMatchObject({ code: 'failed-precondition', message: 'Email no verificado' });
    const { rechargeId } = await createRechargeRequest(payload(), customer.context);
    await auth.setCustomUserClaims(operator.uid, {});
    expect((await call('processRecharge', { rechargeId, action: 'approve' }, operator)).status).toBe(403);
    expect(await balance()).toBe(1234);
  });

  test('membership changes between precheck and transaction cannot create a recharge', async () => {
    const transaction = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      await db.collection('users').doc(customer.uid).update({ customerTenantId: 'other' });
      return transaction(...args);
    });
    try { await expect(createRechargeRequest(payload(), customer.context)).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } }); } finally { spy.mockRestore(); }
    expect((await db.collection('recharges').where('userId', '==', customer.uid).get()).empty).toBe(true);
    expect(await balance()).toBe(1234);
  });

  test('tenant changed before settlement transaction is denied without status/balance/ledger effects', async () => {
    const { rechargeId } = await createRechargeRequest(payload(), customer.context);
    const ref = db.collection('recharges').doc(rechargeId);
    const transaction = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      await ref.update({ tenantId: 'recharge-api-b' });
      return transaction(...args);
    });
    try { await expect(processRecharge({ rechargeId, action: 'approve' }, operator.context)).rejects.toMatchObject({ code: 'permission-denied' }); } finally { spy.mockRestore(); }
    expect((await ref.get()).data().status).toBe('pending'); expect(await balance()).toBe(1234);
    expect((await db.collection('balanceTransactions').doc(rechargeId).get()).exists).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test('delivery store failure after commit leaves recoverable pending state; owner poll recovers without another credit', async () => {
    const { rechargeId } = await createRechargeRequest(payload(), customer.context);
    const transaction = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction')
      .mockImplementationOnce((...args) => transaction(...args))
      .mockRejectedValueOnce(new Error('delivery store down'));
    try { expect(await processRecharge({ rechargeId, action: 'approve' }, operator.context)).toEqual({ success: true, status: 'approved' }); } finally { spy.mockRestore(); }
    expect(await balance()).toBe(11234); expect(sendEmail).not.toHaveBeenCalled();
    const ref = db.collection('recharges').doc(rechargeId);
    expect((await ref.get()).data().statusNotifiedAtDelivery.status).toBe('pending');
    expect((await call('checkRechargePayment', { rechargeId })).status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1); expect((await ref.get()).data().statusNotifiedAt).toBeDefined();
    expect(await balance()).toBe(11234);
  });

  test('real reseller self-request uses signed tenant, credits reseller only and preserves unrelated customer balance', async () => {
    await db.collection('resellers').doc(reseller.uid).set({ tenantId, balance: 500 });
    const result = await call('createRechargeRequest', { ...payload(), userId: customer.uid }, reseller);
    expect(result.status).toBe(200); const { rechargeId } = result.body.result;
    expect((await db.collection('recharges').doc(rechargeId).get()).data()).toMatchObject({ userId: reseller.uid, tenantId, resellerId: reseller.uid });
    expect((await call('processRecharge', { rechargeId, action: 'approve' }, operator)).status).toBe(200);
    expect((await db.collection('resellers').doc(reseller.uid).get()).data().balance).toBe(10500);
    expect((await db.collection('customers').doc(reseller.uid).get()).exists).toBe(false);
    expect(await balance()).toBe(1234);
  });
});
