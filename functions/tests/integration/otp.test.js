// OTP handler integration tests — pure handlers (data, context), no wrapper.
// Requires Firebase Emulator: firebase emulators:exec --only firestore,auth "cd functions && npx jest --selectProjects integration --testPathPattern otp.test.js"

const admin = require('firebase-admin');
const crypto = require('crypto');

jest.mock('../../email', () => ({
  sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  buildOtpEmail: jest.fn().mockReturnValue('<html>otp</html>'),
}));

const { sendOtpVerification, verifyOtpCode } = require('../../otp');
const { sendEmail } = require('../../email');
const { resetRateLimit } = require('../../services/rateLimiter');

const OTP_COLLECTION = 'otpVerifications';

// T5.1 (R-B/R-A fix): suite-owned doc ids only — never wipe the whole collection
// (raced otpSlice.test.js in parallel). Emails are RUN-UNIQUE so createUser does
// not collide with a previous run against a persistent emulator, and the hash list
// below is the exact footprint of this suite.
const RUN_ID = Date.now();
const EMAIL_NAMES = [
  'no-tenant-otp',
  'happy-otp',
  'cooldown-handlers-otp',
  'sendfail-otp',
  'resetrl-otp',
  'verify-ok-otp',
  'verify-wrong-otp',
  'verify-lockout-otp',
  'verify-exhausted-otp',
  'verify-expired-otp',
  'verify-mismatch-otp',
  'missing-otp',
];
const suiteEmail = (name) => `${name}-${RUN_ID}@test.com`;
const SUITE_EMAILS = EMAIL_NAMES.map(suiteEmail);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

async function cleanSuiteOtpDocs() {
  const db = admin.firestore();
  const batch = db.batch();
  for (const email of SUITE_EMAILS) {
    batch.delete(db.collection(OTP_COLLECTION).doc(sha256(email)));
  }
  await batch.commit();
  // Cooldown lives in rate_limits (`otp:<email>`) — clearing it too makes
  // re-runs against a persistent emulator safe (R-A class hazard).
  for (const email of SUITE_EMAILS) {
    await resetRateLimit('otp', email).catch(() => {});
  }
}

function ctx(uid, token = {}) {
  return { auth: { uid, token } };
}

describe('OTP handlers (pure handler(data, context))', () => {
  let db;
  let auth;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    sendEmail.mockResolvedValue({ ok: true });
    await cleanSuiteOtpDocs();
  });

  afterAll(async () => {
    await cleanSuiteOtpDocs();
  });

  async function createClient(email, uid) {
    const user = await auth.createUser({ email, password: 'testpassword123' });
    await db.collection('customers').doc(user.uid || uid).set({ tenantId: 'tenant-otp' });
    await db.collection('users').doc(user.uid || uid).set({ customerTenantId: 'tenant-otp' });
    return user;
  }

  describe('sendOtpVerification', () => {
    test('unauthenticated → unauthenticated con mensaje original', async () => {
      await expect(sendOtpVerification({}, {})).rejects.toMatchObject({
        code: 'unauthenticated',
        message: 'Debe iniciar sesión',
      });
    });

    test('token sin email → invalid-argument', async () => {
      await expect(
        sendOtpVerification({}, ctx('u-noemail', {}))
      ).rejects.toMatchObject({ code: 'invalid-argument', message: 'Correo no disponible en la sesión' });
    });

    test('sin tenant resoluble → failed-precondition', async () => {
      const user = await auth.createUser({ email: suiteEmail('no-tenant-otp'), password: 'testpassword123' });
      await expect(
        sendOtpVerification({}, ctx(user.uid, { email: user.email }))
      ).rejects.toMatchObject({ code: 'failed-precondition' });
    });

    test('happy path: escribe otpHash (no plaintext) y devuelve cooldownSeconds 60', async () => {
      const user = await createClient(suiteEmail('happy-otp'));
      const result = await sendOtpVerification({}, ctx(user.uid, { email: user.email }));

      expect(result).toEqual({ success: true, cooldownSeconds: 60 });
      expect(sendEmail).toHaveBeenCalledTimes(1);

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.exists).toBe(true);
      const data = snap.data();
      expect(data.otpHash).toMatch(/^[0-9a-f]{64}$/);
      expect(data.attempts).toBe(0);
      expect(data.maxAttempts).toBe(5);
      expect(data.uid).toBe(user.uid);
      expect(data.tenantId).toBe('tenant-otp');
      expect(data.expiresAt.toMillis()).toBeGreaterThan(Date.now());
      expect(JSON.stringify(data)).not.toMatch(/"code"/);

      const html = sendEmail.mock.calls[0][3];
      expect(html).toContain('otp');
    });

    test('segundo send en la ventana 1/60s → resource-exhausted con mensaje Esperá Ns', async () => {
      const user = await createClient(suiteEmail('cooldown-handlers-otp'));
      await sendOtpVerification({}, ctx(user.uid, { email: user.email }));

      const error = await sendOtpVerification({}, ctx(user.uid, { email: user.email })).catch((e) => e);
      expect(error.code).toBe('resource-exhausted');
      expect(error.message).toMatch(/^Esperá \d+s antes de reenviar$/);
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    test('fallo de envío → internal, borrate el doc y resetea el rate limit', async () => {
      const user = await createClient(suiteEmail('sendfail-otp'));
      sendEmail.mockResolvedValue({ ok: false, error: 'SMTP_NOT_CONFIGURED' });

      await expect(
        sendOtpVerification({}, ctx(user.uid, { email: user.email }))
      ).rejects.toMatchObject({ code: 'internal', message: 'No se pudo enviar el código. Intentá de nuevo.' });

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.exists).toBe(false);

      sendEmail.mockResolvedValue({ ok: true });
      const retry = await sendOtpVerification({}, ctx(user.uid, { email: user.email }));
      expect(retry.success).toBe(true);
      expect(sendEmail).toHaveBeenCalledTimes(2);
    });

    test('resetRateLimit manual permite reenviar (semántica del servicio)', async () => {
      const user = await createClient(suiteEmail('resetrl-otp'));
      await sendOtpVerification({}, ctx(user.uid, { email: user.email }));
      await expect(
        sendOtpVerification({}, ctx(user.uid, { email: user.email }))
      ).rejects.toMatchObject({ code: 'resource-exhausted' });

      await resetRateLimit('otp', user.email);
      const result = await sendOtpVerification({}, ctx(user.uid, { email: user.email }));
      expect(result.success).toBe(true);
    });
  });

  describe('verifyOtpCode', () => {
    async function seedOtp(email, uid, overrides = {}) {
      const code = overrides.code || '123456';
      await db.collection(OTP_COLLECTION).doc(sha256(email)).set({
        email,
        uid,
        tenantId: 'tenant-otp',
        otpHash: sha256(code),
        expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        maxAttempts: 5,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        ...overrides,
      });
      return code;
    }

    test('unauthenticated → unauthenticated', async () => {
      await expect(verifyOtpCode({ code: '123456' }, {})).rejects.toMatchObject({
        code: 'unauthenticated',
        message: 'Debe iniciar sesión',
      });
    });

    test('formato inválido → invalid-argument', async () => {
      await expect(
        verifyOtpCode({ code: '12ab' }, ctx('u1', { email: 'x@test.com' }))
      ).rejects.toMatchObject({ code: 'invalid-argument', message: 'Código de 6 dígitos requerido' });
    });

    test('sin doc → not-found con mensaje original', async () => {
      await expect(
        verifyOtpCode({ code: '123456' }, ctx('u1', { email: suiteEmail('missing-otp') }))
      ).rejects.toMatchObject({ code: 'not-found', message: 'No hay código activo para este correo o ya expiró' });
    });

    test('happy path: marca emailVerified en Auth + mirror customers y borra el doc', async () => {
      const user = await createClient(suiteEmail('verify-ok-otp'));
      const code = await seedOtp(user.email, user.uid);

      const result = await verifyOtpCode({ code }, ctx(user.uid, { email: user.email }));
      expect(result).toEqual({ success: true });

      const userRecord = await auth.getUser(user.uid);
      expect(userRecord.emailVerified).toBe(true);

      const customerSnap = await db.collection('customers').doc(user.uid).get();
      expect(customerSnap.data().emailVerified).toBe(true);
      expect(customerSnap.data().emailVerifiedAt).toBeDefined();

      const otpSnap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(otpSnap.exists).toBe(false);
    });

    test('código incorrecto: incrementa intentos y anuncia los restantes', async () => {
      const user = await createClient(suiteEmail('verify-wrong-otp'));
      await seedOtp(user.email, user.uid);

      const error = await verifyOtpCode({ code: '654321' }, ctx(user.uid, { email: user.email })).catch((e) => e);
      expect(error.code).toBe('invalid-argument');
      expect(error.message).toBe('Código incorrecto. Te quedan 4 intentos.');

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.data().attempts).toBe(1);

      const singular = await verifyOtpCode({ code: '654321' }, ctx(user.uid, { email: user.email })).catch((e) => e);
      expect(singular.message).toBe('Código incorrecto. Te quedan 3 intentos.');
    });

    test('quinto código incorrecto: lockout resource-exhausted y doc borrado', async () => {
      const user = await createClient(suiteEmail('verify-lockout-otp'));
      await seedOtp(user.email, user.uid, { attempts: 4 });

      const error = await verifyOtpCode({ code: '654321' }, ctx(user.uid, { email: user.email })).catch((e) => e);
      expect(error.code).toBe('resource-exhausted');
      expect(error.message).toBe('Código incorrecto. Superaste el límite de intentos.');

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.exists).toBe(false);
    });

    test('attempts agotados en el doc → resource-exhausted y doc borrado', async () => {
      const user = await createClient(suiteEmail('verify-exhausted-otp'));
      await seedOtp(user.email, user.uid, { attempts: 5 });

      await expect(
        verifyOtpCode({ code: '123456' }, ctx(user.uid, { email: user.email }))
      ).rejects.toMatchObject({ code: 'resource-exhausted' });

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.exists).toBe(false);
    });

    test('expirado → deadline-exceeded y doc borrado', async () => {
      const user = await createClient(suiteEmail('verify-expired-otp'));
      await seedOtp(user.email, user.uid, {
        expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() - 1000),
      });

      await expect(
        verifyOtpCode({ code: '123456' }, ctx(user.uid, { email: user.email }))
      ).rejects.toMatchObject({ code: 'deadline-exceeded', message: 'Código expirado. Solicitá uno nuevo.' });

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.exists).toBe(false);
    });

    test('uid mismatch → failed-precondition sin consumir intento', async () => {
      const user = await createClient(suiteEmail('verify-mismatch-otp'));
      const code = await seedOtp(user.email, user.uid);

      await expect(
        verifyOtpCode({ code }, ctx('otro-uid', { email: user.email }))
      ).rejects.toMatchObject({ code: 'failed-precondition', message: 'El código no corresponde a esta sesión' });

      const snap = await db.collection(OTP_COLLECTION).doc(sha256(user.email)).get();
      expect(snap.data().attempts).toBe(0);
    });
  });
});
