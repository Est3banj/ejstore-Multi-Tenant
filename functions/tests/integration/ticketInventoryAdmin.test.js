const admin = require('firebase-admin');
const { updateTicketCredentials } = require('../../accounts');

describe('ticket credential inventory authority and atomicity', () => {
  let db, auth, local, root, service, account, purchase, ticket;
  const tenantId = 'ticket-inventory-a';
  const owner = 'synthetic-ticket-owner';
  const context = uid => ({ auth: { uid } });
  const payload = () => ({ ticketId: ticket.id, purchaseDocId: purchase.id, accountIndex: 0, newEmail: 'new@example.test' });
  const call = (uid = local, data = payload()) => updateTicketCredentials(data, context(uid));
  async function unchanged() {
    expect((await account.get()).data().credential).toEqual({ email: 'old@example.test', password: 'synthetic-secret' });
    expect((await purchase.get()).data().credential).toBeUndefined();
    expect((await ticket.get()).data().newCredentials).toBeUndefined();
  }
  beforeAll(async () => {
    if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-ejstore' });
    db = admin.firestore(); auth = admin.auth();
    local = (await auth.createUser({})).uid; root = (await auth.createUser({})).uid;
    await auth.setCustomUserClaims(local, { role: 'admin', tenantId });
    await auth.setCustomUserClaims(root, { role: 'superadmin' });
  });
  beforeEach(async () => {
    service = db.collection('services').doc();
    account = service.collection('accounts').doc();
    purchase = db.collection('purchases').doc(); ticket = db.collection('tickets').doc();
    await service.set({ tenantId });
    await account.set({ status: 'sold', soldTo: owner, purchaseId: purchase.id,
      credential: { email: 'old@example.test', password: 'synthetic-secret' } });
    await purchase.set({ tenantId, customerId: owner, serviceId: service.id, accountId: account.id });
    await ticket.set({ tenantId, userId: owner, purchaseDocId: purchase.id, accountIndex: 0 });
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => { await auth.deleteUser(local); await auth.deleteUser(root); });

  test.each(['admin', 'superadmin', 'resale'])('%s preserves legitimate credential correction', async kind => {
    if (kind === 'resale') await purchase.update({ resellerId: owner });
    expect(await call(kind === 'superadmin' ? root : local)).toEqual({ success: true });
    expect((await account.get()).data().credential).toEqual({ email: 'new@example.test', password: 'synthetic-secret' });
    expect((await purchase.get()).data().credential.email).toBe('new@example.test');
    expect((await ticket.get()).data().newCredentials).toEqual({ email: 'new@example.test' });
  });
  test.each(['foreign', 'missing', 'invalid'])('parent %s denies writes despite authorized ticket and purchase', async kind => {
    if (kind === 'missing') await service.delete();
    else await service.set({ tenantId: kind === 'foreign' ? 'ticket-inventory-b' : null });
    await expect(call()).rejects.toMatchObject({ code: 'permission-denied' }); await unchanged();
  });
  test.each(['ticket-link', 'owner', 'assignment', 'receipt', 'child-tenant', 'index'])('rejects contradictory %s', async kind => {
    if (kind === 'ticket-link') await ticket.update({ purchaseDocId: 'another' });
    if (kind === 'owner') await ticket.update({ userId: 'another' });
    if (kind === 'assignment') await account.update({ soldTo: 'another' });
    if (kind === 'receipt') await account.update({ purchaseId: 'another' });
    if (kind === 'child-tenant') await account.update({ tenantId: 'another' });
    await expect(call(local, { ...payload(), ...(kind === 'index' ? { accountIndex: 1 } : {}) })).rejects.toMatchObject({ code: 'permission-denied' });
    await unchanged();
  });
  test('single profile assignment authorizes shared parent without assigning the parent to buyer', async () => {
    await account.update({ status: 'available', soldTo: admin.firestore.FieldValue.delete(), purchaseId: admin.firestore.FieldValue.delete() });
    const profile = account.collection('profiles').doc();
    await profile.set({ status: 'sold', soldTo: owner, purchaseId: purchase.id });
    await purchase.update({ profileId: profile.id });
    expect(await call()).toEqual({ success: true });
    expect((await profile.get()).data().soldTo).toBe(owner);
  });
  test('bulk resale updates inline credentials only and keeps inventory intact', async () => {
    await purchase.update({ customerId: admin.firestore.FieldValue.delete(), resellerId: owner,
      profiles: [{ credential: { email: 'bulk@example.test', password: 'synthetic-bulk' } }],
      credentials: [{ email: 'bulk@example.test', password: 'synthetic-bulk' }] });
    expect(await call()).toEqual({ success: true });
    expect((await purchase.get()).data().profiles[0].credential).toEqual({ email: 'new@example.test', password: 'synthetic-bulk' });
    expect((await account.get()).data().credential.email).toBe('old@example.test');
  });
  test('failure after staging every write rolls back account, purchase and ticket', async () => {
    const transaction = db.runTransaction.bind(db);
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => transaction(async tx => {
      await callback(tx); throw new Error('synthetic rollback');
    }));
    await expect(call()).rejects.toThrow('synthetic rollback'); await unchanged();
  });
  test('SDK retry rechecks parent and discards all prior staged writes', async () => {
    const transaction = db.runTransaction.bind(db); let attempts = 0;
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(callback => transaction(async tx => {
      if (attempts++) await service.update({ tenantId: 'foreign' });
      await callback(tx);
      if (attempts === 1) throw Object.assign(new Error('synthetic abort'), { code: 10 });
    }));
    await expect(call()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(attempts).toBe(2); await unchanged();
  });
  test.each(['role', 'disabled'])('current Auth %s is rechecked inside transaction', async kind => {
    const transaction = db.runTransaction.bind(db);
    jest.spyOn(db, 'runTransaction').mockImplementationOnce(async (...args) => {
      if (kind === 'disabled') await auth.updateUser(local, { disabled: true });
      else await auth.setCustomUserClaims(local, { role: 'client', tenantId });
      return transaction(...args);
    });
    try { await expect(call()).rejects.toMatchObject({ code: 'permission-denied' }); await unchanged(); }
    finally { await auth.updateUser(local, { disabled: false }); await auth.setCustomUserClaims(local, { role: 'admin', tenantId }); }
  });
});
