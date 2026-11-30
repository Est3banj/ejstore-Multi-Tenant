jest.mock('../../telegram', () => ({
  sendTelegramAdminNotification: jest.fn().mockResolvedValue(true),
  sendTelegramResellerNotification: jest.fn().mockResolvedValue(true),
}));
jest.mock('../../email', () => ({
  sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  buildTicketResponseEmail: jest.fn(() => '<p>answer</p>'),
}));
const http = require('http');
const admin = require('firebase-admin');
const { onUsuarioCreado } = require('../../services/notificationTriggers');
const { requireCustomerTenant } = require('../../services/customerMembership');
const { createTicket } = require('../../tickets');
const { createApp } = require('../../../api/src/app');

describe('authoritative customer membership (Auth + Firestore emulators)', () => {
  let db, auth, server, base, uid, context;
  const users = [];
  const a = 'membership-store-a', b = 'membership-store-b';
  beforeAll(async () => {
    if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-ejstore' });
    db = admin.firestore(); auth = admin.auth();
    for (const id of [a, b]) await db.collection('tenants').doc(id).set({ isActive: true });
    await db.collection('tenants').doc('membership-inactive').set({ isActive: false });
    server = http.createServer(createApp());
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    const user = await auth.createUser({ email: `membership-${Date.now()}-${users.length}@example.test`, password: 'testpassword123' });
    uid = user.uid; users.push(uid);
    context = { auth: { uid, token: { email: user.email } } };
  });
  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    for (const id of users) await auth.deleteUser(id);
  });
  const bootstrap = (extra = {}) => onUsuarioCreado({ customer: true, tenantId: a, ...extra }, context);
  const ticket = (tenantId = a) => ({ ticketId: db.collection('tickets').doc().id, tenantId, subject: 'Support', description: 'Help', customerEmail: 'service@example.test' });

  test('real Bearer HTTP signup ignores forged identity/privileges/bonus, persists profile and can create ticket', async () => {
    const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: context.auth.token.email, password: 'testpassword123', returnSecureToken: true }),
    });
    const { idToken } = await login.json();
    expect(idToken).toBeTruthy();
    const call = (fn, data, token = idToken) => fetch(`${base}/api/${fn}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data }),
    });
    expect((await call('onUsuarioCreado', { customer: true, tenantId: a }, 'invalid')).status).toBe(401);
    const result = await call('onUsuarioCreado', {
      customer: true, tenantId: a, uid: 'victim', role: 'superadmin', balance: 999999, emailVerified: true,
      profile: { firstName: 'Ana', lastName: 'Pérez', phone: '3001234567', role: 'admin' },
    });
    expect(result.status).toBe(200);
    const saved = (await db.collection('customers').doc(uid).get()).data();
    expect(saved).toMatchObject({ tenantId: a, balance: 1000, emailVerified: false, firstName: 'Ana', phone: '3001234567', email: context.auth.token.email });
    expect(saved.role).toBeUndefined();
    expect((await db.collection('users').doc(uid).get()).data()).toMatchObject({ customerTenantId: a, role: null, tenantId: null });
    expect((await auth.getUser(uid)).customClaims || {}).toEqual({});
    expect((await call('createTicket', ticket())).status).toBe(200);
    expect((await call('createTicket', ticket(b))).status).toBe(403);
  });

  test('concurrent first enrollment to different stores has one winner and one bonus, replay cannot reassign/reset', async () => {
    await Promise.all([bootstrap(), bootstrap({ tenantId: b })]);
    const customerRef = db.collection('customers').doc(uid);
    const assigned = await requireCustomerTenant(uid);
    expect([a, b]).toContain(assigned);
    expect((await customerRef.get()).data().balance).toBe(1000);
    await customerRef.update({ balance: 750, phone: 'saved phone' });
    await bootstrap({ tenantId: assigned === a ? b : a, profile: { phone: 'overwrite' } });
    expect((await customerRef.get()).data()).toMatchObject({ tenantId: assigned, balance: 750, phone: 'saved phone' });
  }, 15000);

  test.each(['missing', 'membership-inactive', 'nested/id'])('new enrollment rejects invalid/non-active registry tenant %s without customer/bonus', async tenantId => {
    await expect(bootstrap({ tenantId })).rejects.toBeDefined();
    expect((await db.collection('customers').doc(uid).get()).exists).toBe(false);
    expect((await db.collection('users').doc(uid).get()).data().customerTenantId).toBeUndefined();
  });

  test('landing stays unassigned; legacy missing tenant needs independent claims for backfill and retains balance', async () => {
    await bootstrap({ tenantId: undefined });
    expect((await db.collection('customers').doc(uid).get()).exists).toBe(false);
    await db.collection('customers').doc(uid).set({ balance: 4321, phone: 'saved', firstName: 'Legacy' });
    await expect(bootstrap()).rejects.toMatchObject({ code: 'failed-precondition' });
    await auth.setCustomUserClaims(uid, { role: 'client', tenantId: a });
    await bootstrap();
    expect(await requireCustomerTenant(uid)).toBe(a);
    expect((await db.collection('customers').doc(uid).get()).data()).toMatchObject({ balance: 4321, phone: 'saved', firstName: 'Legacy' });
  });

  test('guest landing to authenticated storefront creates customer once when no legacy customer exists', async () => {
    await bootstrap({ tenantId: undefined });
    await bootstrap();
    expect(await requireCustomerTenant(uid)).toBe(a);
    expect((await db.collection('customers').doc(uid).get()).data().balance).toBe(1000);
  });

  test('Google-like verified Auth user receives server verification, repeat logins retain membership/profile/balance', async () => {
    await auth.updateUser(uid, { emailVerified: true, displayName: 'Google User' });
    await bootstrap({ profile: { firstName: 'Google', lastName: 'User', phone: '' } });
    const ref = db.collection('customers').doc(uid);
    expect((await ref.get()).data().emailVerified).toBe(true);
    await ref.update({ balance: 123, phone: 'custom' });
    await bootstrap({ tenantId: b, profile: { firstName: 'Changed' } });
    expect((await ref.get()).data()).toMatchObject({ tenantId: a, balance: 123, phone: 'custom', firstName: 'Google' });
  });

  test('auth listener bootstrap racing signup does not discard submitted profile or grant a second bonus', async () => {
    await bootstrap(); // generic auth listener wins first
    await bootstrap({ profile: { firstName: 'Ana', lastName: 'Pérez', phone: '3001234567' } });
    expect((await db.collection('customers').doc(uid).get()).data()).toMatchObject({
      firstName: 'Ana', lastName: 'Pérez', phone: '3001234567', balance: 1000, tenantId: a,
    });
  });

  test('legacy tenant (including matching requested store) is not evidence; tickets fail closed, independent signed client assignment can reconcile', async () => {
    const ref = db.collection('customers').doc(uid);
    await ref.set({ tenantId: a, balance: 6789, phone: 'legacy' });
    await expect(bootstrap()).rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' } });
    await expect(createTicket(ticket(), context)).rejects.toMatchObject({ code: 'failed-precondition' });
    await auth.setCustomUserClaims(uid, { role: 'client', tenantId: b });
    await bootstrap();
    expect(await requireCustomerTenant(uid)).toBe(b);
    expect((await ref.get()).data()).toMatchObject({ balance: 6789, phone: 'legacy', tenantId: b });
  });

  test('tampered legacy customer disagrees with server membership: no ticket or silent promotion by bootstrap', async () => {
    await bootstrap();
    await db.collection('customers').doc(uid).update({ tenantId: b });
    const payload = ticket(b);
    await expect(createTicket(payload, context)).rejects.toMatchObject({ code: 'failed-precondition' });
    await expect(bootstrap({ tenantId: b })).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await db.collection('tickets').doc(payload.ticketId).get()).exists).toBe(false);
    expect((await db.collection('users').doc(uid).get()).data().customerTenantId).toBe(a);
  });

  test('referral must be real, same-tenant and active; only server writes attribution', async () => {
    const id = `membership-ref-${uid}`;
    const ref = db.collection('resellers').doc(id);
    await expect(bootstrap({ resellerId: id })).rejects.toMatchObject({ code: 'permission-denied' });
    await ref.set({ tenantId: b, isActive: true });
    await expect(bootstrap({ resellerId: id })).rejects.toMatchObject({ code: 'permission-denied' });
    await ref.update({ tenantId: a, isActive: false });
    await expect(bootstrap({ resellerId: id })).rejects.toMatchObject({ code: 'permission-denied' });
    await ref.update({ isActive: true });
    await bootstrap({ resellerId: id });
    expect((await db.collection('customers').doc(uid).get()).data().createdBy).toBe(id);
  });

  test('existing privileged claims/users assignment is preserved; customer payload never promotes or reassigns admin', async () => {
    await auth.setCustomUserClaims(uid, { role: 'admin', tenantId: b });
    await db.collection('users').doc(uid).set({ role: 'admin', tenantId: b });
    await bootstrap({ role: 'superadmin', tenantId: a });
    expect((await db.collection('users').doc(uid).get()).data()).toMatchObject({ role: 'admin', tenantId: b });
    expect((await db.collection('customers').doc(uid).get()).exists).toBe(false);
    expect((await auth.getUser(uid)).customClaims).toEqual({ role: 'admin', tenantId: b });
  });
});
