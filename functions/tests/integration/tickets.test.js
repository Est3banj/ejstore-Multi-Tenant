jest.mock('../../telegram', () => ({
  sendTelegramAdminNotification: jest.fn().mockResolvedValue(true),
  sendTelegramResellerNotification: jest.fn().mockResolvedValue(true),
}));
jest.mock('../../email', () => ({
  sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  buildTicketResponseEmail: jest.fn(() => '<p>answer</p>'),
}));

const admin = require('firebase-admin');
const { createTicket, closeTicket } = require('../../tickets');
const { sendTelegramAdminNotification } = require('../../telegram');

describe('server-owned ticket writes (isolated emulator)', () => {
  let db, auth, uid, otherUid, context, payload;
  const created = [];
  beforeAll(async () => {
    if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-ejstore' });
    db = admin.firestore();
    auth = admin.auth();
    for (const name of ['owner', 'other']) {
      const user = await auth.createUser({ email: `${name}-${Date.now()}@example.test` });
      created.push(user.uid);
    }
    [uid, otherUid] = created;
    await db.collection('customers').doc(uid).set({ tenantId: 'ticket-tenant' });
    await db.collection('users').doc(uid).set({ customerTenantId: 'ticket-tenant' });
    context = { auth: { uid, token: { email: 'verified@example.test' } } };
  });
  beforeEach(() => {
    sendTelegramAdminNotification.mockReset().mockResolvedValue(true);
    payload = {
      ticketId: db.collection('tickets').doc().id,
      tenantId: 'ticket-tenant', userId: uid, userEmail: 'spoofed@example.test', userType: 'reseller',
      subject: 'Sin acceso', description: 'No funciona', customerEmail: 'service@example.test',
      status: 'resolved', notifiedAt: 'injected', adminNotes: 'injected',
    };
  });
  afterAll(async () => {
    for (const id of created) await auth.deleteUser(id);
  });

  test('server controls identity/status/markers; transport replay and concurrent requests create one ticket', async () => {
    const settled = await Promise.allSettled([createTicket(payload, context), createTicket(payload, context)]);
    expect(settled.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(settled.map((r) => r.value.ticketId)).toEqual([payload.ticketId, payload.ticketId]);
    const ref = db.collection('tickets').doc(payload.ticketId);
    const ticket = (await ref.get()).data();
    expect(ticket).toMatchObject({ userId: uid, userEmail: 'verified@example.test', userType: 'customer', userRole: 'customer', status: 'open' });
    expect(ticket.notifiedAt).toBeInstanceOf(admin.firestore.Timestamp);
    expect(ticket.adminNotes).toBeUndefined();
    expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    await createTicket({ ...payload, subject: 'changed on replay' }, context);
    expect((await ref.get()).data().subject).toBe('Sin acceso');
  }, 15000);

  test('notice failure is pending, ticket is committed, retry only sends missing notice', async () => {
    sendTelegramAdminNotification.mockResolvedValueOnce(false);
    expect(await createTicket(payload, context)).toMatchObject({ success: true, notification: { status: 'pending' } });
    expect((await db.collection('tickets').doc(payload.ticketId).get()).data().status).toBe('open');
    expect(await createTicket(payload, context)).toEqual({ success: true, ticketId: payload.ticketId });
    expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(2);
  });

  test.each([
    { userId: 'someone-else' }, { tenantId: 'other-tenant' }, { ticketId: 'nested/id' },
    { subject: '' }, { accountIndex: -1 },
  ])('invalid/spoofed payload %j causes no write or notification', async (override) => {
    await expect(createTicket({ ...payload, ...override }, context)).rejects.toBeDefined();
    expect((await db.collection('tickets').doc(payload.ticketId).get()).exists).toBe(false);
    expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
  });

  test('purchase link must belong to caller and same tenant', async () => {
    const purchase = await db.collection('purchases').add({ tenantId: 'ticket-tenant', customerId: otherUid });
    await expect(createTicket({ ...payload, purchaseDocId: purchase.id }, context)).rejects.toMatchObject({ code: 'permission-denied' });
    await purchase.update({ customerId: uid, tenantId: 'other-tenant' });
    await expect(createTicket({ ...payload, purchaseDocId: purchase.id }, context)).rejects.toMatchObject({ code: 'permission-denied' });
    await purchase.update({ tenantId: 'ticket-tenant' });
    expect(await createTicket({ ...payload, purchaseDocId: purchase.id }, context)).toMatchObject({ success: true });
  });

  test('reseller membership comes from claims, not requested userType/tenant', async () => {
    await auth.setCustomUserClaims(otherUid, { role: 'reseller', tenantId: 'reseller-tenant' });
    const reseller = { auth: { uid: otherUid, token: { email: 'reseller@example.test' } } };
    await expect(createTicket({ ...payload, userId: otherUid }, reseller)).rejects.toMatchObject({ code: 'permission-denied' });
    await createTicket({ ...payload, tenantId: 'reseller-tenant', userId: otherUid }, reseller);
    expect((await db.collection('tickets').doc(payload.ticketId).get()).data().userRole).toBe('reseller');
  });

  test('close requires owner + resolved; concurrent replay appends confirmation only once, ignoring injected notes', async () => {
    await createTicket(payload, context);
    const ref = db.collection('tickets').doc(payload.ticketId);
    await expect(closeTicket({ ticketId: ref.id }, context)).rejects.toMatchObject({ code: 'failed-precondition' });
    await ref.update({ status: 'resolved', adminNotes: 'Respuesta real' });
    await expect(closeTicket({ ticketId: ref.id }, { auth: { uid: otherUid, token: {} } })).rejects.toMatchObject({ code: 'permission-denied' });
    const settled = await Promise.allSettled([
      closeTicket({ ticketId: ref.id, adminNotes: 'injected' }, context),
      closeTicket({ ticketId: ref.id }, context),
    ]);
    expect(settled.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    expect((await ref.get()).data()).toMatchObject({ status: 'closed', adminNotes: 'Respuesta real\n\n[Cliente confirmó resolución]' });
  }, 15000);

  test('both writes require authentication', async () => {
    await expect(createTicket(payload, { auth: null })).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(closeTicket({ ticketId: payload.ticketId }, { auth: null })).rejects.toMatchObject({ code: 'unauthenticated' });
  });
});
