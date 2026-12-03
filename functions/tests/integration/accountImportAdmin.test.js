const http = require('http');
const admin = require('firebase-admin');
const { createApp } = require('../../../api/src/app');
const { createAccountWithProfiles } = require('../../accounts');

describe('account import authorization over real HTTP/Auth/Firestore', () => {
  let db, auth, server, base, local, foreign, root, service, serial = 0;
  const users = [];
  const tenantId = 'import-a';
  const account = () => ({ email: 'synthetic@example.test', password: 'synthetic-secret', label: 'Legacy',
    profiles: [{ name: ' Uno ', pin: '0123' }, { name: 'Dos' }] });
  const payload = () => ({ serviceId: service.id, tenantId, accounts: [account()] });
  async function actor(claims) {
    const user = await auth.createUser({ email: `import-${++serial}@example.test`, password: 'testpassword123' });
    users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, claims);
    const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, password: 'testpassword123', returnSecureToken: true }),
    });
    const { idToken } = await login.json(); expect(idToken).toBeTruthy();
    return { uid: user.uid, idToken };
  }
  async function call(data = payload(), who = local) {
    const response = await fetch(`${base}/api/createAccountWithProfiles`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${who.idToken}` } : {}) },
      body: JSON.stringify({ data }),
    });
    return { status: response.status, body: await response.json() };
  }
  async function noWrites() {
    expect((await service.collection('accounts').get()).empty).toBe(true);
    const profiles = await db.collectionGroup('profiles').get();
    expect(profiles.docs.filter(doc => doc.ref.path.startsWith(`${service.path}/`))).toHaveLength(0);
  }
  beforeAll(async () => {
    if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-ejstore' });
    db = admin.firestore(); auth = admin.auth();
    local = await actor({ role: 'admin', tenantId });
    foreign = await actor({ role: 'admin', tenantId: 'import-b' });
    root = await actor({ role: 'superadmin' });
    server = http.createServer(createApp());
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    service = db.collection('services').doc();
    await service.set({ tenantId, name: 'Synthetic service' });
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    for (const uid of users) await auth.deleteUser(uid);
  });

  test('other tenant admin with matching payload is denied against authoritative parent', async () => {
    await db.collection('customers').doc(foreign.uid).set({ tenantId });
    const result = await call({ ...payload(), tenantId: 'import-b' }, foreign);
    expect(result.status).toBe(403); expect(result.body.error.code).toBe('permission-denied');
    await noWrites();
  });
  test.each(['admin', 'superadmin'])('%s retains valid legacy account/profile import and exact counts without response secrets', async role => {
    const result = await call({ ...payload(), accounts: [account(), { email: 'missing-password' }, account()] }, role === 'admin' ? local : root);
    expect(result).toEqual({ status: 200, body: { result: { accountsCreated: 2, profilesCreated: 4,
      failed: [{ line: 2, error: 'email y password requeridos' }] } } });
    expect(JSON.stringify(result)).not.toContain('synthetic-secret');
    const accounts = await service.collection('accounts').get(); expect(accounts.size).toBe(2);
    for (const doc of accounts.docs) {
      expect(doc.data()).toMatchObject({ serviceId: service.id, tenantId, email: 'synthetic@example.test',
        credential: { email: 'synthetic@example.test', password: 'synthetic-secret' }, label: 'Legacy',
        status: 'available', totalProfiles: 2, availableProfiles: 2 });
      const profiles = await doc.ref.collection('profiles').get(); expect(profiles.size).toBe(2);
      expect(profiles.docs.map(p => p.data()).sort((a, b) => a.name.localeCompare(b.name))).toEqual([
        { name: 'Dos', pin: null, status: 'available', createdAt: expect.anything() },
        { name: 'Uno', pin: '0123', status: 'available', createdAt: expect.anything() },
      ]);
    }
  });
  test.each([undefined, null, '', 42])('invalid parent tenant %p fails closed even for global superadmin', async value => {
    await service.set(value === undefined ? {} : { tenantId: value });
    const result = await call(payload(), root);
    expect(result.status).toBe(409); expect(result.body.error.code).toBe('failed-precondition');
    await noWrites();
  });
  test('missing parent cannot create orphan accounts/profiles', async () => {
    await service.delete();
    expect((await call(payload(), root)).body.error.code).toBe('failed-precondition'); await noWrites();
  });
  test.each(['admin', 'superadmin'])('%s cannot supply a contradictory tenant', async role => {
    expect((await call({ ...payload(), tenantId: 'contradiction' }, role === 'admin' ? local : root)).status).toBe(403);
    await noWrites();
  });
  test.each(['client', 'reseller', null])('current role %p cannot import despite stale privileged token', async role => {
    const who = await actor({ role: 'admin', tenantId });
    await auth.setCustomUserClaims(who.uid, role ? { role, tenantId } : {});
    expect((await call(payload(), who)).status).toBe(403); await noWrites();
  });
  test('disabled actor with previously valid token is rejected', async () => {
    const who = await actor({ role: 'admin', tenantId });
    await auth.updateUser(who.uid, { disabled: true });
    expect((await call(payload(), who)).status).toBe(401);
    await expect(createAccountWithProfiles(payload(), { auth: { uid: who.uid, token: { role: 'admin', tenantId } } }))
      .rejects.toMatchObject({ code: 'permission-denied' });
    await noWrites();
  });
  test('unauthenticated caller is rejected', async () => {
    expect((await call(payload(), null)).status).toBe(401); await noWrites();
  });
  test('parent transfer after precheck is rejected by transactional read without partial children', async () => {
    const transaction = db.runTransaction.bind(db);
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      await service.update({ tenantId: 'import-b' });
      return transaction(...args);
    });
    expect((await call()).status).toBe(403); await noWrites();
  });
  test('SDK retries reauthorize parent; staged writes in aborted attempt never commit', async () => {
    const transaction = db.runTransaction.bind(db);
    let attempts = 0;
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => transaction(async tx => {
      if (attempts++) await service.update({ tenantId: 'import-b' });
      const result = await callback(tx);
      if (attempts === 1) throw Object.assign(new Error('synthetic retry'), { code: 10 });
      return result;
    }));
    expect((await call()).status).toBe(403); expect(attempts).toBe(2); await noWrites();
  });
  test('transaction failure after staging account and profiles rolls back and reports zero committed counts', async () => {
    const transaction = db.runTransaction.bind(db);
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => transaction(async tx => {
      await callback(tx);
      throw new Error('synthetic-secret must never appear in response');
    }));
    expect(await call()).toEqual({ status: 200, body: { result: { accountsCreated: 0, profilesCreated: 0,
      failed: [{ line: 1, error: 'No se pudo crear la cuenta' }] } } });
    await noWrites();
  });
  test.each(['role', 'disabled', 'tenant'])('current actor %s changed after precheck fails closed', async kind => {
    const who = await actor({ role: 'admin', tenantId });
    const transaction = db.runTransaction.bind(db);
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      if (kind === 'disabled') await auth.updateUser(who.uid, { disabled: true });
      else await auth.setCustomUserClaims(who.uid, kind === 'role' ? { role: 'client', tenantId } : { role: 'admin', tenantId: 'import-b' });
      return transaction(...args);
    });
    expect((await call(payload(), who)).status).toBe(403); await noWrites();
  });
  test('tenantless admin is denied even with matching users/customer mirrors', async () => {
    const who = await actor({ role: 'admin' });
    await db.collection('users').doc(who.uid).set({ role: 'superadmin', tenantId });
    await db.collection('customers').doc(who.uid).set({ tenantId });
    expect((await call(payload(), who)).status).toBe(403); await noWrites();
  });
  test('499 profiles and their account commit together at the supported write boundary', async () => {
    const large = { ...account(), profiles: Array.from({ length: 499 }, (_, i) => ({ name: `Synthetic ${i}` })) };
    expect((await call({ ...payload(), accounts: [large] })).body.result).toEqual({ accountsCreated: 1, profilesCreated: 499, failed: [] });
    const accounts = await service.collection('accounts').get(); expect(accounts.size).toBe(1);
    expect((await accounts.docs[0].ref.collection('profiles').get()).size).toBe(499);
  });
  test('over-limit line is rejected without chunking away atomicity; valid next line still imports', async () => {
    const huge = { ...account(), profiles: Array.from({ length: 500 }, () => ({ name: 'Synthetic' })) };
    expect((await call({ ...payload(), accounts: [huge, account()] })).body.result).toEqual({ accountsCreated: 1, profilesCreated: 2,
      failed: [{ line: 1, error: 'Máximo 499 perfiles por cuenta' }] });
    expect((await service.collection('accounts').get()).size).toBe(1);
  });
});
