jest.mock('../../telegram', () => ({ sendTelegramAdminNotification: jest.fn().mockResolvedValue(true) }));
const http = require('http');
const admin = require('firebase-admin');
const { createApp } = require('../../../api/src/app');
const { loadCustomerBalance } = require('../../admin');
const { sendTelegramAdminNotification: notify } = require('../../telegram');
jest.setTimeout(30000);

describe('manual customer load: authority, atomic ledger and permanent request identity', () => {
  let db, auth, server, base, operator, customer, serial = 0;
  const tenantId = 'balance-a';
  const users = [];
  async function actor(claims = {}) {
    const user = await auth.createUser({ email: `balance-${Date.now()}-${serial++}@example.test`, password: 'password123' });
    users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, claims);
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'password123', returnSecureToken: true }),
    });
    const { idToken } = await response.json(); expect(idToken).toBeTruthy();
    return { uid: user.uid, idToken, context: { auth: { uid: user.uid, token: { ...claims, email: user.email } } } };
  }
  const payload = (patch = {}) => ({ customerId: customer.uid, amount: 1000, requestId: 'stable-balance-request', ...patch });
  const call = (patch = {}, who = operator) => loadCustomerBalance(payload(patch), who.context);
  const balance = async () => (await db.collection('customers').doc(customer.uid).get()).data().balance;
  const ledger = () => db.collection('balanceTransactions').where('customerId', '==', customer.uid).get();
  const unchanged = async () => { expect(await balance()).toBe(1234); expect((await ledger()).size).toBe(0); expect(notify).not.toHaveBeenCalled(); };
  async function httpCall(patch = {}, who = operator) {
    const response = await fetch(`${base}/api/loadCustomerBalance`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${who.idToken}` }, body: JSON.stringify({ data: payload(patch) }) });
    return { status: response.status, body: await response.json() };
  }
  beforeAll(async () => {
    if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-ejstore' });
    db = admin.firestore(); auth = admin.auth();
    server = http.createServer(createApp()); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    notify.mockReset().mockResolvedValue(true);
    operator = await actor({ role: 'admin', tenantId }); customer = await actor();
    await db.collection('users').doc(customer.uid).set({ customerTenantId: tenantId });
    await db.collection('customers').doc(customer.uid).set({ tenantId, balance: 1234 });
  });
  afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); for (const uid of users) await auth.deleteUser(uid); });

  test('HTTP/Bearer whitelists authority; replay returns exact result with one credit and one tenant ledger', async () => {
    const first = await httpCall({ adminId: 'forged', processedBy: 'forged', role: 'superadmin', balance: 999999, customer: { tenantId: 'other' } });
    expect(first.status).toBe(200);
    expect((await httpCall()).body).toEqual(first.body);
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
    expect((await ledger()).docs[0].data()).toMatchObject({ tenantId, customerId: customer.uid, processedBy: operator.uid, amount: 1000, currency: 'COP', balanceBefore: 1234, balanceAfter: 2234, type: 'admin_load' });
    expect(notify).toHaveBeenCalledTimes(1);
    expect((await db.collection('customers').doc(operator.uid).get()).exists).toBe(false);
    expect((await db.collection('resellers').doc(operator.uid).get()).exists).toBe(false);
  });
  test.each(['reseller', 'client', null])('%s cannot load using forged payload or users mirror', async role => {
    await auth.setCustomUserClaims(operator.uid, role ? { role, tenantId } : {});
    await db.collection('users').doc(operator.uid).set({ role: 'superadmin', tenantId });
    expect((await httpCall({ role: 'superadmin', adminId: operator.uid })).status).toBe(403); await unchanged();
  });
  test('disabled actor is denied with still-valid token', async () => {
    await auth.updateUser(operator.uid, { disabled: true });
    await expect(call()).rejects.toMatchObject({ code: 'permission-denied' }); await unchanged();
  });
  test('foreign admin and tenantless admin denied; global superadmin allowed against authoritative target', async () => {
    for (const claims of [{ role: 'admin', tenantId: 'other' }, { role: 'admin' }]) {
      await auth.setCustomUserClaims(operator.uid, claims);
      await expect(call()).rejects.toMatchObject({ code: 'permission-denied' }); await unchanged();
    }
    await auth.setCustomUserClaims(operator.uid, { role: 'superadmin' });
    expect((await call()).newBalance).toBe(2234); expect(notify.mock.calls[0][0]).toBe(tenantId);
  });
  test.each(['missing', 'adulterated', 'historical', 'privileged-historical'])('%s beneficiary cannot derive authority from customer or claims', async scenario => {
    if (scenario === 'missing') await db.collection('users').doc(customer.uid).delete();
    if (scenario === 'adulterated') await db.collection('customers').doc(customer.uid).update({ tenantId: 'other' });
    if (scenario.includes('historical')) {
      await db.collection('users').doc(customer.uid).set({ tenantId, role: 'admin' });
      await auth.setCustomUserClaims(customer.uid, { role: scenario === 'historical' ? 'client' : 'admin', tenantId });
    }
    await expect(call()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } }); await unchanged();
  });
  test('contradictory requested tenant denied', async () => {
    await expect(call({ tenantId: 'other' })).rejects.toMatchObject({ details: { code: 'TENANT_INVALIDO' } }); await unchanged();
  });
  test.each([0, -1000, 999, 1500.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1000abc', '1e4', '', null, true, [1000], {}])('rejects invalid amount %p without writes', async amount => {
    await expect(call({ amount })).rejects.toMatchObject({ code: 'invalid-argument' }); await unchanged();
  });
  test.each([undefined, 'short', 'invalid/path-123456789'])('requires stable valid requestId %p', async requestId => {
    await expect(call({ requestId })).rejects.toMatchObject({ code: 'invalid-argument' }); await unchanged();
  });
  test.each(['amount', 'customerId', 'tenantId'])('same actor/key with changed %s conflicts, never credits a second time', async field => {
    await call();
    let patch = { amount: 2000 };
    if (field === 'customerId') {
      const other = await actor();
      await db.collection('users').doc(other.uid).set({ customerTenantId: tenantId });
      await db.collection('customers').doc(other.uid).set({ tenantId, balance: 0 });
      patch = { customerId: other.uid };
    }
    if (field === 'tenantId') {
      await auth.setCustomUserClaims(operator.uid, { role: 'superadmin' });
      await db.collection('users').doc(customer.uid).update({ customerTenantId: 'other' });
      await db.collection('customers').doc(customer.uid).update({ tenantId: 'other' });
      patch = {};
    }
    await expect(call(patch)).rejects.toMatchObject({ details: { code: 'IDEMPOTENCY_CONFLICT' } });
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
  });
  test('replay still checks revoked actor and missing beneficiary membership', async () => {
    await call(); await auth.setCustomUserClaims(operator.uid, {});
    expect((await httpCall()).status).toBe(403);
    await auth.setCustomUserClaims(operator.uid, { role: 'admin', tenantId });
    await db.collection('users').doc(customer.uid).delete();
    await expect(call()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
  });
  test('simultaneous identical requests credit once; distinct requests preserve both loads', async () => {
    const results = await Promise.all([call(), call()]); expect(results[0]).toEqual(results[1]);
    await Promise.all([call({ requestId: 'another-balance-key1' }), call({ requestId: 'another-balance-key2' })]);
    expect(await balance()).toBe(4234); expect((await ledger()).size).toBe(3);
  });
  test('two actors may deliberately load with the same requestId without sharing authority or debiting the actor', async () => {
    const other = await actor({ role: 'admin', tenantId });
    await db.collection('customers').doc(operator.uid).set({ balance: 8000, tenantId });
    await db.collection('resellers').doc(operator.uid).set({ balance: 9000, tenantId });
    const first = await call(); const second = await call({}, other);
    expect(first.transactionId).not.toBe(second.transactionId);
    expect(await balance()).toBe(3234); expect((await ledger()).size).toBe(2);
    expect((await db.collection('customers').doc(operator.uid).get()).data().balance).toBe(8000);
    expect((await db.collection('resellers').doc(operator.uid).get()).data().balance).toBe(9000);
  });
  test('concurrent conflicting amounts on one key commit exactly one load and reject the other', async () => {
    const results = await Promise.allSettled([call(), call({ amount: 2000 })]);
    const successes = results.filter(item => item.status === 'fulfilled');
    const failures = results.filter(item => item.status === 'rejected');
    expect(successes).toHaveLength(1); expect(failures).toHaveLength(1);
    expect(failures[0].reason).toMatchObject({ details: { code: 'IDEMPOTENCY_CONFLICT' } });
    const entries = await ledger(); expect(entries.size).toBe(1);
    expect(await balance()).toBe(1234 + entries.docs[0].data().amount);
  });
  test.each(['membership', 'role', 'tenant'])('%s changed just before transaction is rechecked without writes', async kind => {
    const run = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      if (kind === 'membership') await db.collection('users').doc(customer.uid).update({ customerTenantId: 'other' });
      else await auth.setCustomUserClaims(operator.uid, kind === 'role' ? {} : { role: 'admin', tenantId: 'other' });
      return run(...args);
    });
    try { await expect(call()).rejects.toBeDefined(); } finally { spy.mockRestore(); }
    await unchanged();
  });
  test('ledger create conflict rolls back staged balance; store failure also leaves both untouched', async () => {
    const run = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      const create = tx.create.bind(tx);
      tx.create = (ref, data) => { create(ref, data); return create(db.collection('customers').doc(customer.uid), { collision: true }); };
      return callback(tx);
    }));
    try { await expect(call()).rejects.toBeDefined(); } finally { spy.mockRestore(); }
    await unchanged();
    const down = jest.spyOn(db, 'runTransaction').mockRejectedValueOnce(new Error('store down'));
    try { await expect(call()).rejects.toThrow('store down'); } finally { down.mockRestore(); }
    await unchanged();
  });
  test.each(['bad', -1, Infinity, Number.MAX_SAFE_INTEGER])('invalid or overflowing stored balance %p fails closed', async value => {
    await db.collection('customers').doc(customer.uid).update({ balance: value });
    await expect(call()).rejects.toMatchObject({ details: { code: 'SALDO_INVALIDO' } });
    expect((await ledger()).size).toBe(0); expect(notify).not.toHaveBeenCalled();
  });
  test.each([1234.5, 24.07, 24.1, 1234.56, 24.071])('whole-peso string preserves fractional COP balance %p, with no truncation', async value => {
    await db.collection('customers').doc(customer.uid).update({ balance: value });
    expect((await call({ amount: ' 1000 ' })).newBalance).toBe(value + 1000);
  });
  test('a large load cannot erase a fractional balance through floating point precision loss', async () => {
    await db.collection('customers').doc(customer.uid).update({ balance: 24.07 });
    await expect(call({ amount: 9000000000000000 })).rejects.toMatchObject({ details: { code: 'SALDO_INVALIDO' } });
    expect((await ledger()).size).toBe(0);
    expect(await balance()).toBe(24.07);
  });
  test('failed awaited notification is recovered by replay without another credit', async () => {
    notify.mockRejectedValueOnce(new Error('provider unavailable'));
    const first = await call(); expect(first.success).toBe(true);
    expect((await ledger()).docs[0].data().notifiedAtDelivery.status).toBe('pending');
    expect(await call()).toEqual(first); expect(notify).toHaveBeenCalledTimes(2);
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
  });
  test('notification store failure after commit returns success and replay recovers the pending delivery', async () => {
    const run = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce((...args) => run(...args)).mockRejectedValueOnce(new Error('delivery store down'));
    let first;
    try { first = await call(); } finally { spy.mockRestore(); }
    expect(first.success).toBe(true); expect(notify).not.toHaveBeenCalled();
    expect(await balance()).toBe(2234);
    expect(await call()).toEqual(first); expect(notify).toHaveBeenCalledTimes(1);
    expect((await ledger()).size).toBe(1);
  });
});
