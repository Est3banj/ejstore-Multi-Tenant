// B3 GATE — vertical OTP slice through the REAL Express app:
// HTTP + Bearer token (Auth emulator) → verifyBearer → registry → handler →
// Firestore rate-limit (fail-closed) → email boundary → envelope {result}/{error}.
// Requires: firebase emulators:exec --only firestore,auth "cd functions && npx jest --selectProjects integration --testPathPattern otpSlice.test.js"
//
// The email module is mocked at the boundary: SMTP/IMAP secrets live in GCP Secret
// Manager and are documented (design D16) as unavailable in local dev. The
// send-failure → reset-rate-limit path is covered unmocked in otp.test.js.

const http = require('http');
const admin = require('firebase-admin');

jest.mock('../../email', () => ({
  sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  buildOtpEmail: jest.fn((data) => `<html>code:${data.code}</html>`),
}));

const { createApp } = require('../../../api/src/app');
const { sendEmail, buildOtpEmail } = require('../../email');

const OTP_COLLECTION = 'otpVerifications';
const AUTH_EMULATOR = process.env.FIREBASE_AUTH_EMULATOR_HOST || 'localhost:9099';

describe('B3 GATE — OTP vertical slice (Express app + emulators)', () => {
  let db;
  let auth;
  let server;
  let baseUrl;
  let user;
  let idToken;
  let otpCode;

  beforeAll(async () => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();

    const email = `slice-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.com`;
    user = await auth.createUser({ email, password: 'testpassword123' });
    await db.collection('customers').doc(user.uid).set({ tenantId: 'tenant-slice' });
    await db.collection('users').doc(user.uid).set({ customerTenantId: 'tenant-slice' });

    const signInRes = await fetch(
      `http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'testpassword123', returnSecureToken: true }),
      }
    );
    const signInBody = await signInRes.json();
    if (!signInRes.ok || !signInBody.idToken) {
      throw new Error(`Auth emulator sign-in failed: ${JSON.stringify(signInBody)}`);
    }
    idToken = signInBody.idToken;

    server = http.createServer(createApp());
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // T5.1 (R-B fix): scoped to this suite's own doc (email is run-unique) —
    // whole-collection wipe raced otp.test.js in parallel.
    await db.collection(OTP_COLLECTION)
      .doc(require('crypto').createHash('sha256').update(user.email).digest('hex'))
      .delete()
      .catch(() => {});
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (db && user) {
      await db.collection(OTP_COLLECTION)
        .doc(require('crypto').createHash('sha256').update(user.email).digest('hex'))
        .delete()
        .catch(() => {});
    }
  });

  function call(fn, { data, token } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${baseUrl}/api/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(data !== undefined ? { data } : {}),
    });
  }

  test('1. GET /api/health → 200 {status:ok} sin auth', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  test('2. sendOtpVerification con Bearer del Auth emulator → 200 + envelope {result}', async () => {
    const res = await call('sendOtpVerification', { data: {}, token: idToken });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ result: { success: true, cooldownSeconds: 60 } });

    expect(sendEmail).toHaveBeenCalledTimes(1);

    const snap = await db.collection(OTP_COLLECTION).doc(
      require('crypto').createHash('sha256').update(user.email).digest('hex')
    ).get();
    expect(snap.exists).toBe(true);
    expect(snap.data().otpHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(snap.data())).not.toContain('code');

    otpCode = buildOtpEmail.mock.calls[buildOtpEmail.mock.calls.length - 1][0].code;
    expect(otpCode).toMatch(/^\d{6}$/);
  });

  test('3. verifyOtpCode con el código del email simulado → 200 y emailVerified en Auth', async () => {
    const res = await call('verifyOtpCode', { data: { code: otpCode }, token: idToken });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ result: { success: true } });

    const userRecord = await auth.getUser(user.uid);
    expect(userRecord.emailVerified).toBe(true);
  });

  test('4. segundo send dentro de la ventana 1/60s → 429 resource-exhausted', async () => {
    const res = await call('sendOtpVerification', { data: {}, token: idToken });
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error.code).toBe('resource-exhausted');
    expect(body.error.status).toBe('RESOURCE_EXHAUSTED');
    expect(body.error.message).toMatch(/^Esperá \d+s antes de reenviar$/);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  test('5. getUserRole con el mismo Bearer → 200 (auth middleware comparte contexto)', async () => {
    const res = await call('getUserRole', { data: {}, token: idToken });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      result: { role: null, tenantId: null, permissions: [] },
    });
  });

  test('sin token → 401 envelope unauthenticated (nunca 404/500)', async () => {
    for (const fn of ['getUserRole', 'sendOtpVerification', 'verifyOtpCode']) {
      const res = await call(fn, { data: {} });
      expect(`${fn}:${res.status}`).toBe(`${fn}:401`);
      const body = await res.json();
      expect(body.error.code).toBe('unauthenticated');
      expect(body.error.status).toBe('UNAUTHENTICATED');
    }
  });

  test('token inválido → 401 sin ejecutar el handler', async () => {
    const before = sendEmail.mock.calls.length;
    const res = await call('sendOtpVerification', { data: {}, token: 'token-basado' });
    expect(res.status).toBe(401);
    expect(sendEmail.mock.calls.length).toBe(before);
  });
});
