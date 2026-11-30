// T4-gap regression (B7): adminUpdateTicket (the callable the admin UI actually
// uses to resolve tickets) must fold notifyTicketResolvedOnce — T5.4 pattern.
// Proves: notify IS invoked when status becomes resolved; NOT invoked for other
// updates or on an already-resolved ticket; and the check-and-set inside
// notifyTicketResolvedOnce keeps an already-notified resolve at zero sends.
// Requires: firebase emulators:exec --only firestore,auth "cd functions && npx jest --selectProjects integration --testPathPattern adminUpdateTicket"

const mockAccessLog = { notify: [], telegram: [], email: [] };

jest.mock('../../services/notificationTriggers', () => {
  const actual = jest.requireActual('../../services/notificationTriggers');
  return {
    ...actual,
    notifyTicketResolvedOnce: jest.fn((...args) => {
      mockAccessLog.notify.push(args);
      return actual.notifyTicketResolvedOnce(...args);
    }),
  };
});

jest.mock('../../telegram', () => {
  const actual = jest.requireActual('../../telegram');
  return {
    ...actual,
    sendTelegramAdminNotification: jest.fn((...args) => {
      mockAccessLog.telegram.push(['admin', ...args]);
      return Promise.resolve(true);
    }),
    sendTelegramResellerNotification: jest.fn((...args) => {
      mockAccessLog.telegram.push(['reseller', ...args]);
      return Promise.resolve(true);
    }),
  };
});

jest.mock('../../email', () => {
  const actual = jest.requireActual('../../email');
  return {
    ...actual,
    sendEmail: jest.fn((...args) => {
      mockAccessLog.email.push(args);
      return Promise.resolve({ ok: true });
    }),
  };
});

const admin = require('firebase-admin');
const { adminUpdateTicket, updateTicketCredentials } = require('../../accounts');
const { notifyTicketResolvedOnce } = require('../../services/notificationTriggers');
const telegram = require('../../telegram');
const email = require('../../email');

const runId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

function resetLogs() {
  mockAccessLog.notify.length = 0;
  mockAccessLog.telegram.length = 0;
  mockAccessLog.email.length = 0;
}

async function awaitNotify() {
  const results = notifyTicketResolvedOnce.mock.results;
  if (results.length > 0) {
    await Promise.all(results.map((r) => r.value).filter((v) => v && typeof v.then === 'function'));
  }
}

describe('adminUpdateTicket → notifyTicketResolvedOnce fold (T4-gap)', () => {
  let db;
  let auth;
  let adminUid;
  let plainUid;
  const created = [];

  beforeAll(async () => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
    adminUid = `admin-${runId}`;

    const adminUser = await auth.createUser({ email: `${adminUid}@test.com`, password: 'testpassword' });
    await auth.setCustomUserClaims(adminUser.uid, { role: 'admin', tenantId: 'tenant-fold' });
    adminUid = adminUser.uid;

    const plainUser = await auth.createUser({ email: `plain-${runId}@test.com`, password: 'testpassword' });
    await auth.setCustomUserClaims(plainUser.uid, { role: 'reseller', tenantId: 'tenant-fold' });
    plainUid = plainUser.uid;
  });

  beforeEach(async () => {
    notifyTicketResolvedOnce.mockClear();
    telegram.sendTelegramAdminNotification.mockClear();
    telegram.sendTelegramResellerNotification.mockClear();
    email.sendEmail.mockClear();
    resetLogs();
  });

  afterAll(async () => {
    for (const ref of created) {
      await ref.delete().catch(() => {});
    }
    await auth.deleteUser(adminUid).catch(() => {});
    await auth.deleteUser(plainUid).catch(() => {});
  });

  async function seedTicket(overrides = {}) {
    const ref = await db.collection('tickets').add({
      status: 'pending',
      userId: `customer-${runId}`,
      tenantId: 'tenant-fold',
      userEmail: `customer-${runId}@test.com`,
      userName: 'Cliente Test',
      userRole: 'cliente',
      subject: 'Sin acceso',
      description: 'No puedo acceder desde ayer',
      purchaseId: 'TKT-FOLD01',
      adminNotes: '',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      ...overrides,
    });
    created.push(ref);
    return ref;
  }

  const ctx = () => ({ auth: { uid: adminUid, token: {} } });

  test('status becomes resolved → notify invoked once + notifications sent + flag set', async () => {
    const ref = await seedTicket();

    const res = await adminUpdateTicket(
      { ticketId: ref.id, status: 'resolved', adminNotes: 'Listo, probá de nuevo' },
      ctx()
    );
    await awaitNotify();

    expect(res).toEqual({ success: true });
    expect(notifyTicketResolvedOnce).toHaveBeenCalledTimes(1);
    expect(notifyTicketResolvedOnce).toHaveBeenCalledWith(ref.id);
    expect(mockAccessLog.notify).toEqual([[ref.id]]);

    expect(mockAccessLog.telegram.length).toBeGreaterThan(0);
    expect(mockAccessLog.email.length).toBe(1);
    expect(email.sendEmail).toHaveBeenCalledWith(
      'tenant-fold',
      `customer-${runId}@test.com`,
      expect.stringContaining('Ticket Respondido'),
      expect.any(String)
    );

    const snap = await ref.get();
    expect(snap.data().status).toBe('resolved');
    expect(snap.data().resolvedNotifiedAt).toBeDefined();
  });

  test('other update (no status change) on an open ticket → notify NOT invoked', async () => {
    const ref = await seedTicket();

    const res = await adminUpdateTicket({ ticketId: ref.id, adminNotes: 'nota extra' }, ctx());
    await awaitNotify();

    expect(res).toEqual({ success: true });
    expect(notifyTicketResolvedOnce).not.toHaveBeenCalled();
    expect(mockAccessLog.telegram.length).toBe(0);
    expect(mockAccessLog.email.length).toBe(0);

    const snap = await ref.get();
    expect(snap.data().status).toBe('pending');
    expect(snap.data().resolvedNotifiedAt).toBeUndefined();
  });

  test('notification store failure after write returns committed success + pending; retry recovers', async () => {
    const ref = await seedTicket();
    notifyTicketResolvedOnce.mockRejectedValueOnce(new Error('store unavailable'));
    const result = await adminUpdateTicket({ ticketId: ref.id, status: 'resolved' }, ctx());
    expect(result).toEqual({ success: true, notification: { notified: false, status: 'pending' } });
    expect((await ref.get()).data().status).toBe('resolved');
    expect(await adminUpdateTicket({ ticketId: ref.id, status: 'resolved' }, ctx())).toEqual({ success: true });
    expect((await ref.get()).data().resolvedNotifiedAt).toBeDefined();
  });

  test('status → closed (not resolved) → notify NOT invoked', async () => {
    const ref = await seedTicket();

    await adminUpdateTicket({ ticketId: ref.id, status: 'closed' }, ctx());
    await awaitNotify();

    expect(notifyTicketResolvedOnce).not.toHaveBeenCalled();
    expect(mockAccessLog.telegram.length).toBe(0);
    expect(mockAccessLog.email.length).toBe(0);
    expect((await ref.get()).data().status).toBe('closed');
  });

  test('already-resolved ticket, update without status → notify NOT invoked', async () => {
    const ref = await seedTicket({
      status: 'resolved',
      resolvedNotifiedAt: admin.firestore.Timestamp.now(),
      adminNotes: 'respondido antes',
    });

    await adminUpdateTicket({ ticketId: ref.id, adminNotes: 'agrego detalle' }, ctx());
    await awaitNotify();

    expect(notifyTicketResolvedOnce).not.toHaveBeenCalled();
    expect(mockAccessLog.telegram.length).toBe(0);
    expect(mockAccessLog.email.length).toBe(0);
  });

  test('already-resolved + re-asserted status resolved → check-and-set blocks duplicate send', async () => {
    const firstNotifiedAt = admin.firestore.Timestamp.now();
    const ref = await seedTicket({
      status: 'resolved',
      resolvedNotifiedAt: firstNotifiedAt,
      adminNotes: 'primera respuesta',
    });

    await adminUpdateTicket(
      { ticketId: ref.id, status: 'resolved', adminNotes: 'segunda respuesta' },
      ctx()
    );
    await awaitNotify();

    expect(mockAccessLog.telegram.length).toBe(0);
    expect(mockAccessLog.email.length).toBe(0);

    const snap = await ref.get();
    expect(snap.data().resolvedNotifiedAt.toMillis()).toBe(firstNotifiedAt.toMillis());
  });

  test('non-admin cannot fold (permission-denied, notify untouched)', async () => {
    const ref = await seedTicket();

    await expect(
      adminUpdateTicket({ ticketId: ref.id, status: 'resolved' }, { auth: { uid: plainUid, token: {} } })
    ).rejects.toMatchObject({ code: 'permission-denied' });
    await awaitNotify();

    expect(notifyTicketResolvedOnce).not.toHaveBeenCalled();
    expect((await ref.get()).data().status).toBe('pending');
  });

  describe('B8 guards (T1.7)', () => {
    test('cross-tenant admin → NO_AUTORIZADO, ticket unchanged, notify untouched', async () => {
      const ref = await seedTicket({ tenantId: 'tenant-other' });

      await expect(adminUpdateTicket({ ticketId: ref.id, status: 'resolved' }, ctx()))
        .rejects.toMatchObject({
          code: 'permission-denied',
          message: 'No autorizado para esta operación',
          details: { code: 'NO_AUTORIZADO' },
        });
      await awaitNotify();

      expect((await ref.get()).data().status).toBe('pending');
      expect(notifyTicketResolvedOnce).not.toHaveBeenCalled();
    });

    test('mass-assignment: extra payload keys (customerId, tenantId) are NOT written', async () => {
      const ref = await seedTicket();

      await adminUpdateTicket({
        ticketId: ref.id,
        status: 'closed',
        adminNotes: 'ok',
        customerId: 'evil-customer',
        tenantId: 'evil-tenant',
        resolvedNotifiedAt: 'evil-flag',
      }, ctx());

      const snap = await ref.get();
      expect(snap.data().customerId).toBeUndefined();
      expect(snap.data().tenantId).toBe('tenant-fold');
      expect(snap.data().resolvedNotifiedAt).toBeUndefined();
      expect(snap.data()).toMatchObject({ status: 'closed', adminNotes: 'ok' });
    });

    test('nonexistent ticketId → not-found TICKET_NO_ENCONTRADO (404 semantics, not 500)', async () => {
      await expect(adminUpdateTicket({ ticketId: `missing-${runId}`, status: 'resolved' }, ctx()))
        .rejects.toMatchObject({
          code: 'not-found',
          message: 'Ticket no encontrado',
          details: { code: 'TICKET_NO_ENCONTRADO' },
        });
      await awaitNotify();
      expect(notifyTicketResolvedOnce).not.toHaveBeenCalled();
    });

    test('updateTicketCredentials: same-tenant admin updates newCredentials (parity)', async () => {
      const ref = await seedTicket();

      const res = await updateTicketCredentials(
        { ticketId: ref.id, newEmail: 'nuevo@test.com', newPassword: 'secret123' },
        ctx()
      );

      expect(res).toEqual({ success: true });
      expect((await ref.get()).data().newCredentials).toMatchObject({
        email: 'nuevo@test.com',
        password: 'secret123',
      });
    });

    test('updateTicketCredentials: nonexistent ticket → TICKET_NO_ENCONTRADO', async () => {
      await expect(updateTicketCredentials({ ticketId: `missing-${runId}` }, ctx()))
        .rejects.toMatchObject({ code: 'not-found', details: { code: 'TICKET_NO_ENCONTRADO' } });
    });

    test('updateTicketCredentials: cross-tenant admin → NO_AUTORIZADO, ticket untouched', async () => {
      const ref = await seedTicket({ tenantId: 'tenant-other' });

      await expect(updateTicketCredentials({ ticketId: ref.id, newEmail: 'x@test.com' }, ctx()))
        .rejects.toMatchObject({ code: 'permission-denied', details: { code: 'NO_AUTORIZADO' } });

      expect((await ref.get()).data().newCredentials).toBeUndefined();
    });

    test('updateTicketCredentials: purchaseDocId of ANOTHER tenant → NO_AUTORIZADO', async () => {
      const ref = await seedTicket();
      const purchaseRef = await db.collection('purchases').add({
        tenantId: 'tenant-other',
        serviceId: 'svc-x',
        accountId: 'acc-x',
        profiles: [],
      });
      created.push(purchaseRef);

      await expect(updateTicketCredentials(
        { ticketId: ref.id, purchaseDocId: purchaseRef.id, accountIndex: 0, newEmail: 'x@test.com' },
        ctx()
      )).rejects.toMatchObject({ code: 'permission-denied', details: { code: 'NO_AUTORIZADO' } });

      expect((await ref.get()).data().newCredentials).toBeUndefined();
      expect((await purchaseRef.get()).data().credential).toBeUndefined();
    });
  });
});
