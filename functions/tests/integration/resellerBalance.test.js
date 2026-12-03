jest.mock('../../telegram', () => ({ sendTelegramAdminNotification: jest.fn().mockResolvedValue(true) }));
const http = require('http');
const admin = require('firebase-admin');
const { createApp } = require('../../../api/src/app');
const { loadResellerBalance, loadCustomerBalance, createReseller } = require('../../admin');
const { sendTelegramAdminNotification: notify } = require('../../telegram');
jest.setTimeout(30000);

describe('manual reseller loads: current authority, credit-only accounting and permanent shared receipt', () => {
  let db, auth, server, base, operator, target, serial = 0;
  const tenantId = 'reseller-balance-a';
  const users = [];
  async function actor(claims = {}) {
    const user = await auth.createUser({ email: `reseller-balance-${Date.now()}-${serial++}@example.test`, password: 'password123' });
    users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, claims);
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'password123', returnSecureToken: true }),
    });
    const { idToken } = await response.json(); expect(idToken).toBeTruthy();
    return { uid: user.uid, idToken, context: { auth: { uid: user.uid, token: { ...claims, email: user.email } } } };
  }
  async function reseller() {
    const who = await actor({ role: 'reseller', tenantId, parentTenantId: tenantId });
    await db.collection('users').doc(who.uid).set({ role: 'reseller', tenantId });
    await db.collection('resellers').doc(who.uid).set({ uid: who.uid, tenantId, balance: 1234, isActive: true });
    return who;
  }
  const payload = (patch = {}) => ({ resellerId: target.uid, amount: 1000, requestId: 'stable-reseller-request', ...patch });
  const call = (patch = {}, who = operator) => loadResellerBalance(payload(patch), who.context);
  const balance = async () => (await db.collection('resellers').doc(target.uid).get()).data().balance;
  const ledger = () => db.collection('balanceTransactions').where('customerId', '==', target.uid).get();
  const unchanged = async () => { expect(await balance()).toBe(1234); expect((await ledger()).size).toBe(0); expect(notify).not.toHaveBeenCalled(); };
  async function httpCall(patch = {}, who = operator) {
    const response = await fetch(`${base}/api/loadResellerBalance`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${who.idToken}` }, body: JSON.stringify({ data: payload(patch) }) });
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
    operator = await actor({ role: 'admin', tenantId }); target = await reseller();
  });
  afterAll(async () => { if (server) await new Promise(resolve => server.close(resolve)); for (const uid of users) await auth.deleteUser(uid).catch(() => {}); });

  test('HTTP current admin, payload tampering ignored; receipt contains tenant, semantics and exact replay result', async () => {
    const first = await httpCall({ role: 'superadmin', processedBy: 'forged', balance: 999999, reseller: { tenantId: 'b' } });
    expect(first.status).toBe(200); expect((await httpCall()).body).toEqual(first.body);
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
    expect((await ledger()).docs[0].data()).toMatchObject({ tenantId, resellerId: target.uid, customerId: target.uid, processedBy: operator.uid, operation: 'reseller_credit', type: 'admin_load', currency: 'COP', amount: 1000, balanceBefore: 1234, balanceAfter: 2234, result: first.body.result });
    expect(notify).not.toHaveBeenCalled();
  });
  test('actual createReseller registry/claims is accepted without modifying its CRUD', async () => {
    const created = await createReseller({ email: `created-balance-${Date.now()}@example.test`, password: 'password123', name: 'Created' }, operator.context);
    users.push(created.uid);
    expect((await call({ resellerId: created.uid })).newBalance).toBe(1000);
  });
  test('isActive purchase restriction does not invent a new manual-load policy', async () => {
    await db.collection('resellers').doc(target.uid).update({ isActive: false });
    expect((await call()).newBalance).toBe(2234);
  });
  test('unauthenticated request cannot credit', async () => {
    await expect(loadResellerBalance(payload(), {})).rejects.toMatchObject({ code: 'unauthenticated' }); await unchanged();
  });
  test.each(['reseller', 'client', null])('current %s actor denied despite stale admin token and forged users mirror', async role => {
    await auth.setCustomUserClaims(operator.uid, role ? { role, tenantId } : {});
    await db.collection('users').doc(operator.uid).set({ role: 'superadmin', tenantId });
    expect((await httpCall({ role: 'superadmin' })).status).toBe(403); await unchanged();
  });
  test('disabled actor denied; tenantless and foreign admin denied; global superadmin allowed', async () => {
    await auth.updateUser(operator.uid, { disabled: true });
    await expect(call()).rejects.toMatchObject({ code: 'permission-denied' }); await unchanged();
    await auth.updateUser(operator.uid, { disabled: false });
    for (const claims of [{ role: 'admin' }, { role: 'admin', tenantId: 'foreign' }]) {
      await auth.setCustomUserClaims(operator.uid, claims);
      expect((await httpCall()).status).toBe(403); await unchanged();
    }
    await auth.setCustomUserClaims(operator.uid, { role: 'superadmin' });
    expect((await call()).newBalance).toBe(2234);
  });
  test.each(['no-auth', 'disabled', 'wrong-role', 'no-tenant', 'parent', 'no-registry', 'registry-role', 'registry-tenant', 'mirror-tenant', 'mirror-uid', 'no-profile'])('%s target cannot derive authority from a reseller profile alone', async scenario => {
    if (scenario === 'no-auth') await auth.deleteUser(target.uid);
    if (scenario === 'disabled') await auth.updateUser(target.uid, { disabled: true });
    if (scenario === 'wrong-role') await auth.setCustomUserClaims(target.uid, { role: 'admin', tenantId });
    if (scenario === 'no-tenant') await auth.setCustomUserClaims(target.uid, { role: 'reseller' });
    if (scenario === 'parent') await auth.setCustomUserClaims(target.uid, { role: 'reseller', tenantId, parentTenantId: 'foreign' });
    if (scenario === 'no-registry') await db.collection('users').doc(target.uid).delete();
    if (scenario === 'registry-role') await db.collection('users').doc(target.uid).update({ role: 'admin' });
    if (scenario === 'registry-tenant') await db.collection('users').doc(target.uid).update({ tenantId: 'foreign' });
    if (scenario === 'mirror-tenant') await db.collection('resellers').doc(target.uid).update({ tenantId: 'foreign' });
    if (scenario === 'mirror-uid') await db.collection('resellers').doc(target.uid).update({ uid: 'someone-else' });
    if (scenario === 'no-profile') await db.collection('resellers').doc(target.uid).delete();
    await expect(call()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    expect((await ledger()).size).toBe(0); expect(notify).not.toHaveBeenCalled();
    if (scenario !== 'no-profile') expect(await balance()).toBe(1234);
  });
  test('cross tenant target stays denied even when mirror is forged into actor tenant', async () => {
    await auth.setCustomUserClaims(target.uid, { role: 'reseller', tenantId: 'foreign' });
    await db.collection('users').doc(target.uid).update({ tenantId: 'foreign' });
    await expect(call()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    await db.collection('resellers').doc(target.uid).update({ tenantId: 'foreign' });
    await expect(call()).rejects.toMatchObject({ code: 'permission-denied' }); await unchanged();
  });
  test('contradictory payload tenant denied', async () => {
    await expect(call({ tenantId: 'foreign' })).rejects.toMatchObject({ details: { code: 'TENANT_INVALIDO' } }); await unchanged();
  });
  test.each([0, -1000, 999, 1500.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1000abc', '1e4', '', null, true, [1000], {}])('invalid amount %p rejected without writes', async amount => {
    await expect(call({ amount })).rejects.toMatchObject({ code: 'invalid-argument' }); await unchanged();
  });
  test.each([undefined, 'short', 'invalid/path-123456789'])('requestId %p rejected', async requestId => {
    await expect(call({ requestId })).rejects.toMatchObject({ code: 'invalid-argument' }); await unchanged();
  });
  test.each(['a/b', ' '.repeat(2), 12, 'x'.repeat(129)])('invalid target id %p rejected', async resellerId => {
    await expect(call({ resellerId })).rejects.toMatchObject({ code: 'invalid-argument' }); await unchanged();
  });
  test.each(['amount', 'target', 'tenant'])('same key changing %s returns HTTP409, never another credit', async field => {
    await call(); let patch = { amount: 2000 };
    if (field === 'target') patch = { resellerId: (await reseller()).uid };
    if (field === 'tenant') {
      await auth.setCustomUserClaims(operator.uid, { role: 'superadmin' });
      await auth.setCustomUserClaims(target.uid, { role: 'reseller', tenantId: 'other' });
      await db.collection('users').doc(target.uid).update({ tenantId: 'other' });
      await db.collection('resellers').doc(target.uid).update({ tenantId: 'other' }); patch = {};
    }
    const response = await httpCall(patch);
    expect(response.status).toBe(409); expect(response.body.error.details.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
  });
  test.each(['customer-first', 'reseller-first'])('shared namespace rejects endpoint switch with same actor/key: %s', async order => {
    await db.collection('users').doc(target.uid).update({ customerTenantId: tenantId });
    await db.collection('customers').doc(target.uid).set({ tenantId, balance: 100 });
    const customerCall = () => loadCustomerBalance({ customerId: target.uid, amount: 1000, requestId: payload().requestId }, operator.context);
    const first = order === 'customer-first' ? customerCall : call;
    const second = order === 'customer-first' ? call : customerCall;
    await first(); await expect(second()).rejects.toMatchObject({ details: { code: 'IDEMPOTENCY_CONFLICT' } });
    expect((await ledger()).size).toBe(1);
    expect(await balance()).toBe(order === 'customer-first' ? 1234 : 2234);
    expect((await db.collection('customers').doc(target.uid).get()).data().balance).toBe(order === 'customer-first' ? 1100 : 100);
  });
  test('prior customer receipt without operation tag remains replayable only as customer credit', async () => {
    await db.collection('users').doc(target.uid).update({ customerTenantId: tenantId });
    await db.collection('customers').doc(target.uid).set({ tenantId, balance: 100 });
    const data = { customerId: target.uid, amount: 1000, requestId: payload().requestId };
    const first = await loadCustomerBalance(data, operator.context);
    await db.collection('balanceTransactions').doc(first.transactionId).update({ operation: admin.firestore.FieldValue.delete() });
    expect(await loadCustomerBalance(data, operator.context)).toEqual(first);
    await expect(call()).rejects.toMatchObject({ details: { code: 'IDEMPOTENCY_CONFLICT' } });
    expect(await balance()).toBe(1234); expect((await ledger()).size).toBe(1);
  });
  test.each([0, 1, 2])('simultaneous customer/reseller namespace has one exact credit (sample %i)', async () => {
    await db.collection('users').doc(target.uid).update({ customerTenantId: tenantId });
    await db.collection('customers').doc(target.uid).set({ tenantId, balance: 100 });
    const results = await Promise.allSettled([
      call(),
      loadCustomerBalance({ customerId: target.uid, amount: 1000, requestId: payload().requestId }, operator.context),
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find(result => result.status === 'rejected').reason).toMatchObject({ code: 'already-exists', details: { code: 'IDEMPOTENCY_CONFLICT' } });
    const entries = await ledger(); expect(entries.size).toBe(1);
    const resellerWon = entries.docs[0].data().operation === 'reseller_credit';
    expect(await balance()).toBe(resellerWon ? 2234 : 1234);
    expect((await db.collection('customers').doc(target.uid).get()).data().balance).toBe(resellerWon ? 100 : 1100);
  });
  test.each(['reseller', 'customer'])('exact emulator invalidation retries the %s callback, preserving atomic credit', async kind => {
    await db.collection('users').doc(target.uid).update({ customerTenantId: tenantId });
    await db.collection('customers').doc(target.uid).set({ tenantId, balance: 100 });
    const run = db.runTransaction.bind(db); let attempts = 0;
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      attempts++;
      if (attempts === 1) {
        const get = tx.get;
        tx.get = async () => { tx.get = get; throw Object.assign(new Error('3 INVALID_ARGUMENT: Transaction is invalid or closed.'), { code: 3, details: 'Transaction is invalid or closed.' }); };
      }
      return callback(tx);
    }));
    try {
      const result = kind === 'reseller' ? await call() : await loadCustomerBalance({ customerId: target.uid, amount: 1000, requestId: payload().requestId }, operator.context);
      expect(result.newBalance).toBe(kind === 'reseller' ? 2234 : 1100);
    } finally { spy.mockRestore(); }
    expect(attempts).toBe(2); expect((await ledger()).size).toBe(1);
    expect(await balance()).toBe(kind === 'reseller' ? 2234 : 1234);
    expect((await db.collection('customers').doc(target.uid).get()).data().balance).toBe(kind === 'reseller' ? 100 : 1100);
  });
  test('unrelated INVALID_ARGUMENT is not retried or relabeled as a business conflict', async () => {
    const run = db.runTransaction.bind(db); let attempts = 0;
    const error = Object.assign(new Error('Invalid field'), { code: 3, details: 'Invalid field' });
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      attempts++; tx.get = async () => { throw error; }; return callback(tx);
    }));
    try { await expect(call()).rejects.toBe(error); } finally { spy.mockRestore(); }
    expect(attempts).toBe(1); await unchanged();
  });
  test('the emulator-specific normalization is inactive without an emulator host', async () => {
    const run = db.runTransaction.bind(db); let attempts = 0;
    const host = process.env.FIRESTORE_EMULATOR_HOST;
    const error = Object.assign(new Error('Transaction is invalid or closed.'), { code: 3, details: 'Transaction is invalid or closed.' });
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      attempts++;
      const get = tx.get;
      tx.get = async () => { tx.get = get; delete process.env.FIRESTORE_EMULATOR_HOST; throw error; };
      return callback(tx);
    }));
    try { await expect(call()).rejects.toBe(error); } finally { process.env.FIRESTORE_EMULATOR_HOST = host; spy.mockRestore(); }
    expect(attempts).toBe(1); await unchanged();
  });
  test('persistent emulator invalidation exhausts SDK retries with no credit or receipt', async () => {
    const run = db.runTransaction.bind(db); let attempts = 0;
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      attempts++; tx.get = async () => { throw Object.assign(new Error('Transaction is invalid or closed.'), { code: 3, details: 'Transaction is invalid or closed.' }); };
      return callback(tx);
    }));
    try { await expect(call()).rejects.toMatchObject({ code: 10, cause: { code: 3 } }); } finally { spy.mockRestore(); }
    expect(attempts).toBe(5); await unchanged();
  });
  test('replay validates revoked actor, disabled target and registry again', async () => {
    const result = await call();
    await auth.setCustomUserClaims(operator.uid, {}); expect((await httpCall()).status).toBe(403);
    await auth.setCustomUserClaims(operator.uid, { role: 'admin', tenantId });
    await auth.updateUser(target.uid, { disabled: true });
    await expect(call()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    await auth.updateUser(target.uid, { disabled: false });
    await db.collection('users').doc(target.uid).delete();
    await expect(call()).rejects.toMatchObject({ details: { code: 'MEMBRESIA_PENDIENTE' } });
    expect(result.newBalance).toBe(2234); expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1);
  });
  test('concurrent identical and distinct keys preserve exactly the intended credits', async () => {
    const results = await Promise.all([call(), call()]); expect(results[0]).toEqual(results[1]);
    await Promise.all([call({ requestId: 'distinct-reseller-key1' }), call({ requestId: 'distinct-reseller-key2' })]);
    expect(await balance()).toBe(4234); expect((await ledger()).size).toBe(3);
    expect(await call()).toEqual(results[0]); // historical snapshot, not a fresh balance
  });
  test.each(Array.from({ length: 12 }, (_, index) => index))('concurrent conflicting amounts commit only one (sample %i)', async () => {
    const results = await Promise.allSettled([1000, 2000, 3000, 4000].map(amount => call({ amount })));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.filter(r => r.status === 'rejected'); expect(failed).toHaveLength(3);
    for (const failure of failed) expect(failure.reason).toMatchObject({ code: 'already-exists', details: { code: 'IDEMPOTENCY_CONFLICT' } });
    const entries = await ledger(); expect(entries.size).toBe(1); expect(await balance()).toBe(1234 + entries.docs[0].data().amount);
  });
  test('different actors with same key are distinct; no debit to any actor/tenant/customer wallet', async () => {
    const other = await actor({ role: 'superadmin' });
    for (const collection of ['customers', 'resellers', 'tenants']) await db.collection(collection).doc(operator.uid).set({ balance: 9000, tenantId });
    await db.collection('tenants').doc(tenantId).set({ balance: 7000 });
    const first = await call(); const second = await call({}, other); expect(first.transactionId).not.toBe(second.transactionId);
    expect(await balance()).toBe(3234); expect((await ledger()).size).toBe(2);
    for (const collection of ['customers', 'resellers', 'tenants']) expect((await db.collection(collection).doc(operator.uid).get()).data().balance).toBe(9000);
    expect((await db.collection('tenants').doc(tenantId).get()).data().balance).toBe(7000);
    expect((await db.collection('customers').doc(target.uid).get()).exists).toBe(false);
  });
  test.each(['actor-role', 'actor-disabled', 'target-role', 'target-disabled', 'registry'])('%s changed before transaction fails closed', async kind => {
    const run = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      if (kind === 'actor-role') await auth.setCustomUserClaims(operator.uid, {});
      if (kind === 'actor-disabled') await auth.updateUser(operator.uid, { disabled: true });
      if (kind === 'target-role') await auth.setCustomUserClaims(target.uid, { role: 'client', tenantId });
      if (kind === 'target-disabled') await auth.updateUser(target.uid, { disabled: true });
      if (kind === 'registry') await db.collection('users').doc(target.uid).update({ tenantId: 'other' });
      return run(...args);
    });
    try { await expect(call()).rejects.toBeDefined(); } finally { spy.mockRestore(); } await unchanged();
  });
  test.each(['actor', 'target', 'registry'])('real transaction retry rechecks %s revocation; staged first-attempt credit never commits', async kind => {
    const run = db.runTransaction.bind(db); let attempts = 0;
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      attempts++;
      if (attempts === 2) {
        if (kind === 'actor') await auth.setCustomUserClaims(operator.uid, {});
        if (kind === 'target') await auth.updateUser(target.uid, { disabled: true });
        if (kind === 'registry') await db.collection('users').doc(target.uid).update({ tenantId: 'foreign' });
      }
      const result = await callback(tx);
      if (attempts === 1) {
        // Firestore's real transaction runner retries gRPC ABORTED (10).
        throw Object.assign(new Error('injected transaction contention'), { code: 10 });
      }
      return result;
    }));
    try { await expect(call()).rejects.toMatchObject({ code: kind === 'actor' ? 'permission-denied' : 'failed-precondition' }); } finally { spy.mockRestore(); }
    expect(attempts).toBe(2); await unchanged();
  });
  test('ledger failure rolls back balance; unavailable store leaves both untouched', async () => {
    const run = db.runTransaction.bind(db);
    const spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => run(async tx => {
      const create = tx.create.bind(tx);
      tx.create = (ref, data) => { create(ref, data); return create(db.collection('resellers').doc(target.uid), { collision: true }); };
      return callback(tx);
    }));
    try { await expect(call()).rejects.toBeDefined(); } finally { spy.mockRestore(); } await unchanged();
    const down = jest.spyOn(db, 'runTransaction').mockRejectedValueOnce(new Error('store down'));
    try { await expect(call()).rejects.toThrow('store down'); } finally { down.mockRestore(); } await unchanged();
  });
  test.each(['bad', -1, Infinity, Number.MAX_SAFE_INTEGER])('invalid/overflow balance %p rejected', async balance => {
    await db.collection('resellers').doc(target.uid).update({ balance });
    await expect(call()).rejects.toMatchObject({ details: { code: 'SALDO_INVALIDO' } }); expect((await ledger()).size).toBe(0);
  });
  test.each([1234.5, 24.07, 24.1])('strict whole-peso string preserves fractional balance %p', async balance => {
    await db.collection('resellers').doc(target.uid).update({ balance }); expect((await call({ amount: ' 1000 ' })).newBalance).toBe(balance + 1000);
  });
  test('material fractional precision loss rejected', async () => {
    await db.collection('resellers').doc(target.uid).update({ balance: 24.07 });
    await expect(call({ amount: 9000000000000000 })).rejects.toMatchObject({ details: { code: 'SALDO_INVALIDO' } }); expect((await ledger()).size).toBe(0);
  });
  test('reseller has no notification side effect, even when provider is unavailable; replay never credits twice', async () => {
    notify.mockRejectedValue(new Error('provider down'));
    const first = await call(); expect(first.success).toBe(true); expect(await call()).toEqual(first);
    expect(await balance()).toBe(2234); expect((await ledger()).size).toBe(1); expect(notify).not.toHaveBeenCalled();
  });
});
