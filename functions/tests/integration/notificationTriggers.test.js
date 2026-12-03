// B5 — trigger replacement endpoints (T1–T4) + folded callable path (T5.4):
// transactional leases + post-success channel receipts, golden-content parity
// with the original Auth/Firestore triggers, server re-read (client payload untrusted),
// and concurrent-invoke safety. Requires the Firestore/Auth emulators.

jest.mock('../../telegram', () => {
  const actual = jest.requireActual('../../telegram');
  return {
    ...actual,
    sendTelegramAdminNotification: jest.fn().mockResolvedValue(true),
    sendTelegramResellerNotification: jest.fn().mockResolvedValue(true),
  };
});

jest.mock('../../email', () => {
  const actual = jest.requireActual('../../email');
  return {
    ...actual,
    sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  };
});

const admin = require('firebase-admin');
const {
  notifyNewRechargeOnce,
  notifyTicketCreatedOnce,
  notifyTicketResolvedOnce,
  onUsuarioCreado,
  onNuevaRecarga,
  onTicketCreated,
  onTicketUpdated,
} = require('../../services/notificationTriggers');
const { sendTelegramAdminNotification, sendTelegramResellerNotification } = require('../../telegram');
const { sendEmail, buildTicketResponseEmail } = require('../../email');
const { createRechargeRequest } = require('../../recharges');

const AUTH = { auth: { uid: 'nt-test-caller', token: { email: 'nt-test-caller@test.com', role: 'superadmin' } } };

async function waitFor(fn, timeoutMs = 5000) {
  const start = Date.now();
  for (;;) {
    if (await fn()) return;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 50));
  }
}

function normalizeDates(text) {
  return text
    .replace(/🕐 <b>Fecha:<\/b> [^\n]*/g, '🕐 <b>Fecha:</b> <TS>')
    .replace(/(Respondido<\/b><br\/>\s*<td[^>]*>)[^<]*/g, '$1<TS>');
}

describe('B5 — notification triggers (emulator)', () => {
  let db;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  beforeEach(() => {
    sendTelegramAdminNotification.mockClear();
    sendTelegramResellerNotification.mockClear();
    sendEmail.mockClear();
    sendTelegramAdminNotification.mockResolvedValue(true);
    sendTelegramResellerNotification.mockResolvedValue(true);
    sendEmail.mockResolvedValue({ ok: true });
  });

  describe('T1 — onUsuarioCreado (Auth trigger replacement)', () => {
    test('unauthenticated → throws unauthenticated', async () => {
      await expect(onUsuarioCreado({}, { auth: null })).rejects.toMatchObject({
        code: 'unauthenticated',
      });
    });

    test('creates users/{uid} with the original trigger doc shape, using verified token data', async () => {
      const uid = `nt-t1-${Date.now()}`;
      const result = await onUsuarioCreado({}, {
        auth: { uid, token: { email: `${uid}@test.com` } },
      });
      expect(result).toEqual({ success: true });

      const snap = await db.collection('users').doc(uid).get();
      expect(snap.exists).toBe(true);
      expect(snap.data().email).toBe(`${uid}@test.com`);
      expect(snap.data().tenantId).toBe(null);
      expect(snap.data().role).toBe(null);
      expect(snap.data().createdAt).toBeInstanceOf(admin.firestore.Timestamp);
    });

    test('double call → same single doc, no error, no duplicate', async () => {
      const uid = `nt-t1-double-${Date.now()}`;
      const ctx = { auth: { uid, token: { email: `${uid}@test.com` } } };
      await onUsuarioCreado({}, ctx);
      await expect(onUsuarioCreado({}, ctx)).resolves.toEqual({ success: true });

      const snap = await db.collection('users').doc(uid).get();
      expect(snap.exists).toBe(true);
      expect(snap.data().email).toBe(`${uid}@test.com`);
      expect(snap.data().tenantId).toBe(null);
      expect(snap.data().role).toBe(null);
    });

    test('B9: existing users/{uid} role/tenantId are never clobbered to null', async () => {
      const uid = `nt-t1-b9-${Date.now()}`;
      const ref = db.collection('users').doc(uid);
      await ref.set({
        email: `${uid}@test.com`,
        role: 'admin',
        tenantId: 'tenant-b9',
        createdAt: admin.firestore.Timestamp.now(),
      });

      await onUsuarioCreado({}, { auth: { uid, token: { email: `${uid}@test.com` } } });

      const snap = await ref.get();
      expect(snap.data().role).toBe('admin');
      expect(snap.data().tenantId).toBe('tenant-b9');
      expect(snap.data().createdAt).toBeInstanceOf(admin.firestore.Timestamp);

      await ref.delete().catch(() => {});
    });
  });

  describe('T2 — notifyNewRechargeOnce + onNuevaRecarga', () => {
    test('golden-content: telegram matches the original onNewRecharge template byte-a-byte (modulo timestamp)', async () => {
      const customerUid = `nt-t2-cust-${Date.now()}`;
      await db.collection('customers').doc(customerUid).set({ tenantId: 'tenant-nt-t2' });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerUid,
        customerName: 'Maria Garcia',
        customerPhone: '3001234567',
        amount: 25000,
        tenantId: 'tenant-nt-t2',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const result = await notifyNewRechargeOnce(rechargeRef.id);
      expect(result).toEqual({ notified: true });

      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      const [tenantId, msg] = sendTelegramAdminNotification.mock.calls[0];
      expect(tenantId).toBe('tenant-nt-t2');

      const expectedMsg = `💰 <b>Nueva Recarga Solicitada</b>\n\n👤 <b>Cliente:</b> Maria Garcia\n📞 <b>Teléfono:</b> 3001234567\n💵 <b>Monto:</b> $25.000 COP\n🆔 <b>ID Recarga:</b> ${rechargeRef.id}\n📌 <b>Estado:</b> pending\n🕐 <b>Fecha:</b> ${new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`;
      expect(normalizeDates(msg)).toBe(normalizeDates(expectedMsg));

      const doc = await rechargeRef.get();
      expect(doc.data().notifiedAt).toBeInstanceOf(admin.firestore.Timestamp);
    });

    test('server re-read: nonexistent rechargeId → no-op, no send', async () => {
      const result = await notifyNewRechargeOnce('nt-recharge-does-not-exist');
      expect(result).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
    });

    test('no tenant for customer → pending without poisoning the completion marker', async () => {
      const customerUid = `nt-t2-notenant-${Date.now()}`;
      await db.collection('customers').doc(customerUid).set({ tenantId: null });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerUid,
        customerName: 'Sin Tenant',
        amount: 1000,
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const result = await notifyNewRechargeOnce(rechargeRef.id);
      expect(result).toEqual({ notified: false, status: 'pending' });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
      const doc = await rechargeRef.get();
      expect(doc.data().notifiedAt).toBeUndefined();
    });

    test('double sequential call → successful no-op, exactly one telegram', async () => {
      const customerUid = `nt-t2-double-${Date.now()}`;
      await db.collection('customers').doc(customerUid).set({ tenantId: 'tenant-nt-t2d' });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerUid,
        customerName: 'Doble',
        amount: 5000,
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      expect(await notifyNewRechargeOnce(rechargeRef.id)).toEqual({ notified: true });
      expect(await notifyNewRechargeOnce(rechargeRef.id)).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    });

    // T5.1: 5 concurrent txns on one doc in the emulator can retry past the
    // default timeout under load — explicit timeout, semantics unchanged.
    test('concurrent invokes → transactional check-and-set sends exactly one telegram', async () => {
      const customerUid = `nt-t2-conc-${Date.now()}`;
      await db.collection('customers').doc(customerUid).set({ tenantId: 'tenant-nt-t2c' });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerUid,
        customerName: 'Concurrente',
        amount: 7000,
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const results = await Promise.all(
        Array.from({ length: 5 }, () => notifyNewRechargeOnce(rechargeRef.id))
      );
      expect(results.filter((r) => r.notified)).toHaveLength(1);
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    }, 15000);

    test('endpoint onNuevaRecarga: guards + double invoke no-op', async () => {
      await expect(onNuevaRecarga(null, AUTH)).rejects.toMatchObject({ code: 'invalid-argument' });
      await expect(onNuevaRecarga({ rechargeId: 'x' }, { auth: null })).rejects.toMatchObject({
        code: 'unauthenticated',
      });

      const customerUid = `nt-t2-ep-${Date.now()}`;
      await db.collection('customers').doc(customerUid).set({ tenantId: 'tenant-nt-t2e' });
      const rechargeRef = await db.collection('recharges').add({
        userId: customerUid,
        customerName: 'Endpoint',
        amount: 9000,
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      expect(await onNuevaRecarga({ rechargeId: rechargeRef.id }, AUTH)).toEqual({
        success: true,
        notified: true,
      });
      expect(await onNuevaRecarga({ rechargeId: rechargeRef.id }, AUTH)).toEqual({
        success: true,
        notified: false,
      });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    });

    test('T5.4 callable path: createRechargeRequest notifies exactly once, response shape unchanged', async () => {
      const uid = `nt-t2-callable-${Date.now()}`;
      // createRechargeRequest valida que el tenant resuelto exista (fix post-cutover tenantId null).
      await db.collection('tenants').doc('tenant-nt-callable').set({ name: 'NT Callable', isActive: true });
      await db.collection('customers').doc(uid).set({ tenantId: 'tenant-nt-callable' });
      await db.collection('users').doc(uid).set({ customerTenantId: 'tenant-nt-callable' });

      const result = await createRechargeRequest(
        { amount: 12000, customerName: 'Callable Path', customerPhone: '3119998887' },
        { auth: { uid, token: { email: `${uid}@test.com`, email_verified: true } } }
      );
      expect(Object.keys(result).sort()).toEqual(['rechargeId', 'success']);
      expect(result.success).toBe(true);

      // The callable has awaited the attempt AND persisted its success receipt.
      expect((await db.collection('recharges').doc(result.rechargeId).get()).data().notifiedAt).toBeDefined();
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendTelegramAdminNotification.mock.calls[0][0]).toBe('tenant-nt-callable');
    });
  });

  describe('T3 — notifyTicketCreatedOnce + onTicketCreated', () => {
    async function createTicket(overrides = {}) {
      return db.collection('tickets').add({
        tenantId: 'tenant-nt-t3',
        userName: 'Cliente Ticket',
        userEmail: 'cliente@test.com',
        userType: 'customer',
        subject: 'No funciona el servicio',
        description: 'El servicio dejó de funcionar ayer',
        serviceName: 'Netflix Premium',
        customerEmail: 'cuenta@test.com',
        status: 'open',
        createdAt: admin.firestore.Timestamp.now(),
        ...overrides,
      });
    }

    test('golden-content: telegram matches the original onTicketCreated template byte-a-byte', async () => {
      const ticketRef = await createTicket({ purchaseId: 'TKT-FIXED1-2' });

      expect(await notifyTicketCreatedOnce(ticketRef.id)).toEqual({ notified: true });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      const [tenantId, msg] = sendTelegramAdminNotification.mock.calls[0];
      expect(tenantId).toBe('tenant-nt-t3');

      const expectedMsg = `🎫 <b>Nuevo Reporte</b>\n\n👤 <b>Cliente:</b> Cliente Ticket\n📧 <b>Email:</b> cliente@test.com\n🆔 <b>Ticket:</b> TKT-FIXED1-2\n📋 <b>Asunto:</b> No funciona el servicio\n📝 <b>Descripción:</b> El servicio dejó de funcionar ayer\n📦 <b>Servicio:</b> Netflix Premium\n📧 <b>Email servicio:</b> cuenta@test.com`;
      expect(msg).toBe(expectedMsg);
    });

    test('ticket code fallback derives from doc id when purchaseId is not a TKT code', async () => {
      const ticketRef = await createTicket({ purchaseId: 'ORDER-99' });
      await notifyTicketCreatedOnce(ticketRef.id);
      const [, msg] = sendTelegramAdminNotification.mock.calls[0];
      const expectedCode = `TKT-${ticketRef.id.slice(0, 6).toUpperCase()}-?`;
      expect(msg).toContain(`🆔 <b>Ticket:</b> ${expectedCode}`);
    });

    test('ticket without tenantId → no-op, no send', async () => {
      const ticketRef = await createTicket({ tenantId: null });
      expect(await notifyTicketCreatedOnce(ticketRef.id)).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
    });

    test('server re-read: nonexistent ticket → no-op; client payload text never echoed', async () => {
      expect(await notifyTicketCreatedOnce('nt-ticket-missing')).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();

      const ticketRef = await createTicket({});
      await onTicketCreated(
        { ticketId: ticketRef.id, subject: 'INJECTED-CLIENT-SUBJECT' },
        AUTH
      );
      const [, msg] = sendTelegramAdminNotification.mock.calls[0];
      expect(msg).not.toContain('INJECTED-CLIENT-SUBJECT');
      expect(msg).toContain('No funciona el servicio');
    });

    test('double + concurrent invokes → exactly one telegram', async () => {
      const ticketRef = await createTicket({});
      expect(await notifyTicketCreatedOnce(ticketRef.id)).toEqual({ notified: true });
      expect(await notifyTicketCreatedOnce(ticketRef.id)).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);

      sendTelegramAdminNotification.mockClear();
      const ticketRef2 = await createTicket({});
      const results = await Promise.all(
        Array.from({ length: 5 }, () => notifyTicketCreatedOnce(ticketRef2.id))
      );
      expect(results.filter((r) => r.notified)).toHaveLength(1);
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    }, 15000);

    test('endpoint guards: invalid-argument + unauthenticated', async () => {
      await expect(onTicketCreated(null, AUTH)).rejects.toMatchObject({ code: 'invalid-argument' });
      await expect(onTicketCreated({ ticketId: 'x' }, { auth: null })).rejects.toMatchObject({
        code: 'unauthenticated',
      });
    });
  });

  describe('T4 — notifyTicketResolvedOnce + onTicketUpdated (resolvedNotifiedAt)', () => {
    async function createResolvedTicket(overrides = {}) {
      const ref = await db.collection('tickets').add({
        tenantId: 'tenant-nt-t4',
        userId: 'reseller-uid-t4',
        userRole: 'reseller',
        userName: 'Reseller Ticket',
        userEmail: 'reseller@test.com',
        customerEmail: 'cuenta-t4@test.com',
        subject: 'Problema compra',
        adminNotes: 'Reponemos el servicio, disculpá las molestias',
        purchaseId: 'TKT-T4FIX-1',
        status: 'resolved',
        createdAt: admin.firestore.Timestamp.now(),
        ...overrides,
      });
      return ref;
    }

    test('golden-content: reseller telegram + admin telegram + email match the originals', async () => {
      const ticketRef = await createResolvedTicket();

      expect(await notifyTicketResolvedOnce(ticketRef.id)).toEqual({ notified: true });

      expect(sendTelegramResellerNotification).toHaveBeenCalledTimes(1);
      const [resellerUid, userMsg] = sendTelegramResellerNotification.mock.calls[0];
      expect(resellerUid).toBe('reseller-uid-t4');
      const expectedUserMsg = `✅ <b>Tu reporte fue respondido</b>\n\n🆔 <b>Ticket:</b> TKT-T4FIX-1\n📋 <b>Asunto:</b> Problema compra\n📝 <b>Respuesta:</b> Reponemos el servicio, disculpá las molestias`;
      expect(userMsg).toBe(expectedUserMsg);

      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      const [tenantId, adminMsg] = sendTelegramAdminNotification.mock.calls[0];
      expect(tenantId).toBe('tenant-nt-t4');
      const expectedAdminMsg = `✅ <b>Reporte Resuelto</b>\n\n👤 <b>Subdistribuidor:</b> Reseller Ticket\n🆔 <b>Ticket:</b> TKT-T4FIX-1\n📋 <b>Asunto:</b> Problema compra\n📝 <b>Respuesta:</b> Reponemos el servicio, disculpá las molestias`;
      expect(adminMsg).toBe(expectedAdminMsg);

      expect(sendEmail).toHaveBeenCalledTimes(1);
      const [emailTenant, recipient, subject, html] = sendEmail.mock.calls[0];
      expect(emailTenant).toBe('tenant-nt-t4');
      expect(recipient).toBe('reseller@test.com');
      expect(subject).toBe('Ticket Respondido - TKT-T4FIX-1');
      const expectedHtml = buildTicketResponseEmail({
        ticketId: 'TKT-T4FIX-1',
        response: 'Reponemos el servicio, disculpá las molestias',
      });
      expect(normalizeDates(html)).toBe(normalizeDates(expectedHtml));
    });

    test('customer-role ticket: no reseller telegram, user label Cliente', async () => {
      const ticketRef = await createResolvedTicket({
        userId: 'customer-uid-t4',
        userRole: 'customer',
        userEmail: 'cli@test.com',
        userName: 'Clienta Final',
      });
      expect(await notifyTicketResolvedOnce(ticketRef.id)).toEqual({ notified: true });
      expect(sendTelegramResellerNotification).not.toHaveBeenCalled();
      const [, adminMsg] = sendTelegramAdminNotification.mock.calls[0];
      expect(adminMsg).toContain('👤 <b>Cliente:</b> Clienta Final');
    });

    test('resolvedNotifiedAt is independent from T3 notifiedAt', async () => {
      const ticketRef = await db.collection('tickets').add({
        tenantId: 'tenant-nt-t4i',
        userId: 'customer-uid-t4i',
        userRole: 'customer',
        userName: 'Ciclo Vida',
        userEmail: 'ciclo@test.com',
        subject: 'Ticket ciclo',
        status: 'open',
        createdAt: admin.firestore.Timestamp.now(),
      });

      expect(await notifyTicketCreatedOnce(ticketRef.id)).toEqual({ notified: true });
      let doc = await ticketRef.get();
      const notifiedAtAfterCreate = doc.data().notifiedAt;
      expect(notifiedAtAfterCreate).toBeInstanceOf(admin.firestore.Timestamp);
      expect(doc.data().resolvedNotifiedAt).toBeUndefined();

      await ticketRef.update({
        status: 'resolved',
        adminNotes: 'Resuelto por admin',
      });

      expect(await notifyTicketResolvedOnce(ticketRef.id)).toEqual({ notified: true });
      doc = await ticketRef.get();
      expect(doc.data().resolvedNotifiedAt).toBeInstanceOf(admin.firestore.Timestamp);
      expect(doc.data().notifiedAt.toMillis()).toBe(notifiedAtAfterCreate.toMillis());

      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(2);
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    test('status guard: open ticket → no notification, no resolvedNotifiedAt', async () => {
      const ticketRef = await db.collection('tickets').add({
        tenantId: 'tenant-nt-t4g',
        userId: 'customer-uid-t4g',
        userRole: 'customer',
        subject: 'Sigue abierto',
        status: 'open',
        createdAt: admin.firestore.Timestamp.now(),
      });

      expect(await notifyTicketResolvedOnce(ticketRef.id)).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
      expect(sendTelegramResellerNotification).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
      const doc = await ticketRef.get();
      expect(doc.data().resolvedNotifiedAt).toBeUndefined();
    });

    test('double-click / retry → successful no-op, zero extra side effects', async () => {
      const ticketRef = await createResolvedTicket();
      expect(await notifyTicketResolvedOnce(ticketRef.id)).toEqual({ notified: true });
      expect(await notifyTicketResolvedOnce(ticketRef.id)).toEqual({ notified: false });
      expect(sendTelegramResellerNotification).toHaveBeenCalledTimes(1);
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    test('concurrent invokes → exactly one telegram+email set', async () => {
      const ticketRef = await createResolvedTicket();
      const results = await Promise.all(
        Array.from({ length: 5 }, () => notifyTicketResolvedOnce(ticketRef.id))
      );
      expect(results.filter((r) => r.notified)).toHaveLength(1);
      expect(sendTelegramResellerNotification).toHaveBeenCalledTimes(1);
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendEmail).toHaveBeenCalledTimes(1);
    }, 15000);

    test('server re-read: nonexistent ticket → no-op', async () => {
      expect(await notifyTicketResolvedOnce('nt-ticket-missing-t4')).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test('endpoint guards + double invoke via onTicketUpdated', async () => {
      await expect(onTicketUpdated(null, AUTH)).rejects.toMatchObject({ code: 'invalid-argument' });
      await expect(onTicketUpdated({ ticketId: 'x' }, { auth: null })).rejects.toMatchObject({
        code: 'unauthenticated',
      });

      const ticketRef = await createResolvedTicket();
      expect(await onTicketUpdated({ ticketId: ticketRef.id }, AUTH)).toEqual({
        success: true,
        notified: true,
      });
      expect(await onTicketUpdated({ ticketId: ticketRef.id }, AUTH)).toEqual({
        success: true,
        notified: false,
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });
  });

  describe('delivery failures, recovery and access boundaries', () => {
    async function seed(overrides = {}) {
      return db.collection('tickets').add({
        userId: 'nt-owner', tenantId: 'nt-tenant', userType: 'reseller',
        userEmail: 'nt-owner@example.test', status: 'resolved', adminNotes: 'Listo',
        ...overrides,
      });
    }

    test('Telegram false is pending; retry recovers and subsequent invoke is a no-op', async () => {
      const ref = await seed({ status: 'open' });
      sendTelegramAdminNotification.mockResolvedValueOnce(false);
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: false, status: 'pending' });
      expect((await ref.get()).data().notifiedAt).toBeUndefined();
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: true });
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: false });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(2);
    });

    test('email ok:false + thrown Telegram preserve successful channels on retry (userType reseller)', async () => {
      const ref = await seed();
      sendEmail.mockResolvedValueOnce({ ok: false, error: 'SMTP_DOWN' });
      sendTelegramResellerNotification.mockRejectedValueOnce(new Error('Telegram down'));
      expect(await notifyTicketResolvedOnce(ref.id)).toEqual({ notified: false, status: 'pending' });
      let ticket = (await ref.get()).data();
      expect(ticket.resolvedNotifiedAt).toBeUndefined();
      expect(ticket.resolvedNotifiedAtDelivery.sent).toEqual({ admin: true });
      expect(await notifyTicketResolvedOnce(ref.id)).toEqual({ notified: true });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendTelegramResellerNotification).toHaveBeenCalledTimes(2);
      expect(sendEmail).toHaveBeenCalledTimes(2);
    });

    test('active lease blocks another request; expired lease permits recovery after a crash', async () => {
      const ref = await seed({
        notifiedAtDelivery: { token: 'dead-worker', leaseUntil: admin.firestore.Timestamp.fromMillis(Date.now() + 60000) },
      });
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: false, status: 'processing' });
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
      await ref.update({ notifiedAtDelivery: {
        token: 'dead-worker', leaseUntil: admin.firestore.Timestamp.fromMillis(Date.now() - 1),
      } });
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: true });
    });

    test('concurrent requests while provider is blocked do not send in parallel or mark completion early', async () => {
      const ref = await seed();
      let release;
      // Set release only when delivery is actually invoked, after lease commit.
      // Constructing the promise eagerly made waitFor succeed before the claim.
      sendTelegramAdminNotification.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
      const first = notifyTicketCreatedOnce(ref.id);
      await waitFor(() => !!release);
      expect((await ref.get()).data().notifiedAt).toBeUndefined();
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: false, status: 'processing' });
      release(true);
      expect(await first).toEqual({ notified: true });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    });

    test.each([
      ['onTicketCreated', onTicketCreated, 'tickets', 'ticketId'],
      ['onTicketUpdated', onTicketUpdated, 'tickets', 'ticketId'],
      ['onNuevaRecarga', onNuevaRecarga, 'recharges', 'rechargeId'],
    ])('%s rejects unrelated users and cross-tenant admins before claiming/sending', async (_name, endpoint, collection, key) => {
      const ref = await db.collection(collection).add({ userId: 'nt-owner', tenantId: 'nt-tenant', status: 'resolved' });
      for (const token of [{}, { role: 'admin', tenantId: 'other' }]) {
        await expect(endpoint({ [key]: ref.id }, { auth: { uid: 'other', token } }))
          .rejects.toMatchObject({ code: 'permission-denied' });
      }
      expect((await ref.get()).data().notifiedAtDelivery).toBeUndefined();
      expect(sendTelegramAdminNotification).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    test('owner can retry creation notification but only same-tenant admin can retry resolution', async () => {
      const ref = await seed();
      const owner = { auth: { uid: 'nt-owner', token: {} } };
      expect(await onTicketCreated({ ticketId: ref.id }, owner)).toEqual({ success: true, notified: true });
      await expect(onTicketUpdated({ ticketId: ref.id }, owner)).rejects.toMatchObject({ code: 'permission-denied' });
      const tenantAdmin = { auth: { uid: 'nt-admin', token: { role: 'admin', tenantId: 'nt-tenant' } } };
      expect(await onTicketUpdated({ ticketId: ref.id }, tenantAdmin)).toEqual({ success: true, notified: true });
    });

    test('receipt-store failure is ambiguous: pending retry may duplicate accepted provider send', async () => {
      const ref = await seed({ status: 'open' });
      const original = db.runTransaction.bind(db);
      const spy = jest.spyOn(db, 'runTransaction')
        .mockImplementationOnce(original)
        .mockRejectedValueOnce(new Error('receipt commit unavailable'));
      try {
        expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: false, status: 'pending' });
      } finally {
        spy.mockRestore();
      }
      expect((await ref.get()).data().notifiedAt).toBeUndefined();
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: true });
      // Explicitly documents the limit: provider acceptance != durable receipt.
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(2);
    });

    test('expired worker cannot overwrite newer worker receipts (ambiguous send can duplicate)', async () => {
      const ref = await seed({ status: 'open' });
      let release;
      sendTelegramAdminNotification.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
      const stale = notifyTicketCreatedOnce(ref.id);
      await waitFor(() => !!release);
      const state = (await ref.get()).data().notifiedAtDelivery;
      await ref.update({ notifiedAtDelivery: { ...state, leaseUntil: admin.firestore.Timestamp.fromMillis(Date.now() - 1) } });
      expect(await notifyTicketCreatedOnce(ref.id)).toEqual({ notified: true });
      const completed = (await ref.get()).data();
      release(true);
      expect(await stale).toEqual({ notified: false, status: 'processing' });
      expect((await ref.get()).data()).toEqual(completed);
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(2);
    });

    test('closing after a partial resolution attempt still permits admin recovery', async () => {
      const ref = await seed();
      sendEmail.mockResolvedValueOnce({ ok: false });
      expect(await notifyTicketResolvedOnce(ref.id)).toMatchObject({ status: 'pending' });
      await ref.update({ status: 'closed' });
      expect(await notifyTicketResolvedOnce(ref.id)).toEqual({ notified: true });
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
      expect(sendEmail).toHaveBeenCalledTimes(2);
    });

    test('Wompi is excluded even on replay; tenant stored on recharge takes precedence over mutable customer', async () => {
      const uid = `nt-routing-${Date.now()}`;
      await db.collection('customers').doc(uid).set({ tenantId: 'customer-moved' });
      const ref = await db.collection('recharges').add({ userId: uid, tenantId: 'original-tenant', amount: 1000, status: 'pending' });
      expect(await notifyNewRechargeOnce(ref.id)).toEqual({ notified: true });
      expect(sendTelegramAdminNotification.mock.calls[0][0]).toBe('original-tenant');
      const wompi = await db.collection('recharges').add({ userId: uid, tenantId: 'original-tenant', provider: 'wompi' });
      expect(await notifyNewRechargeOnce(wompi.id)).toEqual({ notified: false });
      expect((await wompi.get()).data().notifiedAtDelivery).toBeUndefined();
      expect(sendTelegramAdminNotification).toHaveBeenCalledTimes(1);
    });

    test('bootstrap retries concurrently without resetting existing role, tenant or creation time', async () => {
      const uid = `nt-race-${Date.now()}`;
      const ref = db.collection('users').doc(uid);
      const ctx = { auth: { uid, token: { email: 'verified@example.test' } } };
      await Promise.all([onUsuarioCreado({ uid: 'injected' }, ctx), onUsuarioCreado({}, ctx)]);
      const createdAt = (await ref.get()).data().createdAt;
      await ref.update({ role: 'admin', tenantId: 'assigned' });
      await Promise.all([onUsuarioCreado({}, ctx), onUsuarioCreado({}, ctx)]);
      expect((await ref.get()).data()).toMatchObject({ role: 'admin', tenantId: 'assigned', createdAt, email: 'verified@example.test' });
    });
  });
});
