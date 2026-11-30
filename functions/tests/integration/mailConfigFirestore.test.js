// Mail config via Firestore (post Secret-Manager dead-end) — Integration.
// Fuente de verdad: tenants/{tenantId}/secrets/{emailConfig|emailConfigPayments|smtp}.
// Secret Manager NO debe ser requerido para ningún path de lectura/guardado.

// NOTA: sin hoisting de jest.mock (transform: {}) — los mocks van ANTES de los requires.
jest.mock('../../services/secretManager', () => ({
  getSecret: jest.fn().mockResolvedValue(null),
  setSecret: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../services/connectionPool', () => ({
  imapPool: {
    getConnection: jest.fn(),
    releaseConnection: jest.fn(),
    getPoolKey: jest.fn((tenantId, docId = 'emailConfig') => `imap-${tenantId}:${docId}`),
  },
  smtpPool: {
    getTransporter: jest.fn(),
    releaseTransporter: jest.fn(),
  },
  shutdownAll: jest.fn(),
}));

const admin = require('firebase-admin');
const { saveEmailConfig, getEmailConfig, checkEmailStatus, extraerCodigo } = require('../../email-imap');
const { getSmtpConfig } = require('../../email');
const {
  getMailConfig,
  invalidateMailConfigCache,
  MAIL_SECRET_DOCS,
} = require('../../services/mailConfig');
const { setSecret } = require('../../services/secretManager');
const { imapPool } = require('../../services/connectionPool');

describe('Mail config Firestore — post Secret-Manager dead-end', () => {
  let db;
  let auth;
  const createdUids = [];

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  afterAll(async () => {
    for (const uid of createdUids) {
      await auth.deleteUser(uid).catch(() => {});
    }
  });

  beforeEach(() => {
    setSecret.mockReset();
    setSecret.mockResolvedValue(undefined);
    imapPool.getConnection.mockReset();
    imapPool.releaseConnection.mockReset();
  });

  function uniqueTenant(prefix = 'tenant-mail') {
    return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }

  async function makeAdmin(tenantId, role = 'admin') {
    const u = await auth.createUser({
      email: `mail-admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`,
      password: 'testpassword',
    });
    createdUids.push(u.uid);
    await auth.setCustomUserClaims(u.uid, { role, tenantId });
    await db.collection('users').doc(u.uid).set({ role, tenantId, email: u.email });
    return { auth: { uid: u.uid, token: { email: u.email } } };
  }

  async function seedMailDoc(tenantId, docId, overrides = {}) {
    const config = {
      email: `${docId}@mailbox.test.com`,
      password: 'app-password-not-logged',
      host: 'imap.test.com',
      port: 993,
      ...overrides,
    };
    await db.collection('tenants').doc(tenantId).collection('secrets').doc(docId).set(config);
    invalidateMailConfigCache(tenantId, docId);
    return config;
  }

  describe('saveEmailConfig → Firestore roundtrip (no Secret Manager)', () => {
    test('writes exact shape {email,password,host,port} and returns success', async () => {
      const tenantId = uniqueTenant();
      const ctx = await makeAdmin(tenantId);

      const result = await saveEmailConfig(
        { tenantId, email: 'codigos@test.com', password: 'secret-pass', host: 'imap.test.com', port: 993 },
        ctx
      );

      expect(result).toEqual({ success: true });

      const doc = await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfig').get();
      expect(doc.exists).toBe(true);
      const data = doc.data();
      expect(data).toMatchObject({
        email: 'codigos@test.com',
        password: 'secret-pass',
        host: 'imap.test.com',
        port: 993,
        updatedBy: ctx.auth.uid,
      });
      expect(typeof data.port).toBe('number');
    });

    test('saveEmailConfig writes to emailConfigPayments when docId provided', async () => {
      const tenantId = uniqueTenant('tenant-pay');
      const ctx = await makeAdmin(tenantId);

      await saveEmailConfig(
        { tenantId, email: 'pagos@test.com', password: 'p', host: 'imap.test.com', port: 993, docId: 'emailConfigPayments' },
        ctx
      );

      const doc = await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfigPayments').get();
      expect(doc.exists).toBe(true);
      expect(doc.data().email).toBe('pagos@test.com');

      // Task C: los docs son SEPARADOS — emailConfig (códigos) no fue pisado.
      const codesDoc = await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfig').get();
      expect(codesDoc.exists).toBe(false);
    });

    test('legacy setSecret failure is NON-FATAL — save never 500s again', async () => {
      const tenantId = uniqueTenant('tenant-nofatal');
      const ctx = await makeAdmin(tenantId);
      setSecret.mockRejectedValue(new Error('Could not load the default credentials'));

      const result = await saveEmailConfig(
        { tenantId, email: 'nofatal@test.com', password: 'x', host: 'imap.test.com', port: 993 },
        ctx
      );

      expect(result).toEqual({ success: true });
      expect(setSecret).toHaveBeenCalledTimes(1);
      const doc = await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfig').get();
      expect(doc.exists).toBe(true);
    });

    test('invalid docId (not whitelisted) → invalid-argument, nothing written', async () => {
      const tenantId = uniqueTenant('tenant-baddoc');
      const ctx = await makeAdmin(tenantId);

      await expect(saveEmailConfig(
        { tenantId, email: 'x@test.com', password: 'x', host: 'imap.test.com', port: 993, docId: '../../evil' },
        ctx
      )).rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'DOC_ID_INVALIDO' } });

      const snap = await db.collection('tenants').doc(tenantId).collection('secrets').get();
      expect(snap.empty).toBe(true);
    });

    test('getEmailConfig roundtrip: saved config is readable with hasPassword flag', async () => {
      const tenantId = uniqueTenant('tenant-roundtrip');
      const ctx = await makeAdmin(tenantId);

      await saveEmailConfig(
        { tenantId, email: 'round@test.com', password: 'hidden-pass', host: 'imap.test.com', port: 993 },
        ctx
      );

      const result = await getEmailConfig({ tenantId }, ctx);
      expect(result.config).toEqual({
        email: 'round@test.com',
        host: 'imap.test.com',
        port: 993,
        hasPassword: true,
      });
      // Password NUNCA viaja al cliente.
      expect(JSON.stringify(result)).not.toContain('hidden-pass');
    });

    test('getEmailConfig missing doc → {config:null} (no 500)', async () => {
      const tenantId = uniqueTenant('tenant-missing');
      const ctx = await makeAdmin(tenantId);

      const result = await getEmailConfig({ tenantId }, ctx);
      expect(result).toEqual({ config: null });
    });
  });

  describe('checkEmailStatus — reads the requested docId', () => {
    test('payments doc seeded + docId payments → pool opened with emailConfigPayments', async () => {
      const tenantId = uniqueTenant('tenant-status-pay');
      const ctx = await makeAdmin(tenantId);
      await seedMailDoc(tenantId, 'emailConfigPayments');
      imapPool.getConnection.mockResolvedValue({
        mailboxOpen: jest.fn().mockResolvedValue(undefined),
      });

      const result = await checkEmailStatus({ tenantId, docId: 'emailConfigPayments' }, ctx);

      expect(result).toEqual({ connected: true, message: 'Conectado IMAP exitosamente' });
      expect(imapPool.getConnection).toHaveBeenCalledWith(tenantId, 'emailConfigPayments');
      expect(imapPool.releaseConnection).toHaveBeenCalledTimes(1);
    });

    test('missing config for requested doc → clear message, no IMAP, no 500', async () => {
      const tenantId = uniqueTenant('tenant-status-none');
      const ctx = await makeAdmin(tenantId);

      const result = await checkEmailStatus({ tenantId, docId: 'emailConfigPayments' }, ctx);

      expect(result).toEqual({ connected: false, message: 'No hay configuración de correo' });
      expect(imapPool.getConnection).not.toHaveBeenCalled();
    });

    test('invalid docId → invalid-argument DOC_ID_INVALIDO', async () => {
      const tenantId = uniqueTenant('tenant-status-bad');
      const ctx = await makeAdmin(tenantId);

      await expect(checkEmailStatus({ tenantId, docId: 'not-a-doc' }, ctx))
        .rejects.toMatchObject({ code: 'invalid-argument', details: { code: 'DOC_ID_INVALIDO' } });
    });
  });

  describe('extraerCodigo — codes mailbox is emailConfig (separate from payments)', () => {
    async function seedPurchase(tenantId) {
      const ref = await db.collection('purchases').add({
        customerId: 'owner-extraer',
        tenantId,
        serviceName: 'Netflix',
        status: 'active',
      });
      return ref.id;
    }

    test('only payments doc configured → failed-precondition (codes mailbox missing)', async () => {
      const tenantId = uniqueTenant('tenant-extraer-pay');
      await seedMailDoc(tenantId, 'emailConfigPayments');
      const purchaseId = await seedPurchase(tenantId);

      await expect(extraerCodigo({ purchaseId }, { auth: { uid: 'owner-extraer', token: {} } }))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'El administrador aún no configuró el Correo Madre para esta tienda',
        });
      expect(imapPool.getConnection).not.toHaveBeenCalled();
    });

    test('codes doc configured → reaches IMAP pool with emailConfig docId', async () => {
      const tenantId = uniqueTenant('tenant-extraer-codes');
      await seedMailDoc(tenantId, 'emailConfig');
      const purchaseId = await seedPurchase(tenantId);
      imapPool.getConnection.mockResolvedValue({
        mailboxOpen: jest.fn().mockResolvedValue(undefined),
        getMailboxLock: jest.fn().mockResolvedValue({ release: jest.fn() }),
        search: jest.fn().mockResolvedValue([]),
      });

      const result = await extraerCodigo({ purchaseId }, { auth: { uid: 'owner-extraer', token: {} } });

      expect(imapPool.getConnection).toHaveBeenCalledWith(tenantId, 'emailConfig');
      expect(result.success).toBe(false);
    });
  });

  describe('SMTP mapping (email.js) — doc smtp nativo + fallback desde emailConfig', () => {
    test('native smtp doc wins when complete', async () => {
      const tenantId = uniqueTenant('tenant-smtp-native');
      const ctx = await makeAdmin(tenantId);
      await db.collection('tenants').doc(tenantId).collection('secrets').doc('smtp').set({
        host: 'smtp.custom.com', port: 587, user: 'smtp-user', pass: 'smtp-pass', from: 'noreply@test.com',
      });
      invalidateMailConfigCache(tenantId, 'smtp');

      const config = await getSmtpConfig({ tenantId }, ctx);
      expect(config).toMatchObject({ host: 'smtp.custom.com', port: 587, user: 'smtp-user', pass: 'smtp-pass' });
    });

    test('missing smtp doc → derived from emailConfig (imap.X → smtp.X, port 465)', async () => {
      const tenantId = uniqueTenant('tenant-smtp-derived');
      const ctx = await makeAdmin(tenantId);
      await seedMailDoc(tenantId, 'emailConfig', { email: 'codigos@test.com', password: 'app-pass', host: 'imap.gmail.com' });

      const config = await getSmtpConfig({ tenantId }, ctx);
      expect(config).toMatchObject({
        host: 'smtp.gmail.com',
        port: 465,
        user: 'codigos@test.com',
        pass: 'app-pass',
        from: '',
      });
    });

    test('no smtp and no emailConfig → null (sendEmail logs SMTP_NOT_CONFIGURED, no throw)', async () => {
      const tenantId = uniqueTenant('tenant-smtp-none');
      const ctx = await makeAdmin(tenantId);

      const config = await getSmtpConfig({ tenantId }, ctx);
      expect(config).toBeNull();
    });
  });

  describe('getMailConfig cache + whitelist', () => {
    test('caches reads, invalidate refreshes, whitelist enforced', async () => {
      const tenantId = uniqueTenant('tenant-cache');
      await seedMailDoc(tenantId, 'emailConfig', { email: 'first@test.com' });

      const first = await getMailConfig(tenantId, 'emailConfig');
      expect(first.email).toBe('first@test.com');

      // Overwrite directo (sin invalidate) → cache TTL devuelve el valor viejo.
      await db.collection('tenants').doc(tenantId).collection('secrets').doc('emailConfig').update({ email: 'second@test.com' });
      const cached = await getMailConfig(tenantId, 'emailConfig');
      expect(cached.email).toBe('first@test.com');

      invalidateMailConfigCache(tenantId, 'emailConfig');
      const fresh = await getMailConfig(tenantId, 'emailConfig');
      expect(fresh.email).toBe('second@test.com');

      await expect(getMailConfig(tenantId, 'evil-doc')).rejects.toMatchObject({ code: 'invalid-argument' });
      expect(MAIL_SECRET_DOCS).toEqual(['emailConfig', 'emailConfigPayments', 'smtp']);
    });
  });
});
