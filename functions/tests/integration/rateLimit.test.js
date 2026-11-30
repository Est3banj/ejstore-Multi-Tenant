// Rate Limiter Integration Tests - Firestore backend (sliding window, fail-closed)
// Requires Firebase Emulator: firebase emulators:exec --only firestore,auth "npm run test:integration"

const admin = require('firebase-admin');
const crypto = require('crypto');
const {
  checkRateLimit,
  getRateLimitConfig,
  slidingWindowRateLimit,
  resetRateLimit,
  RATE_LIMIT_CONFIGS,
  RATE_LIMITS_COLLECTION,
} = require('../../services/rateLimiter');
const { HttpsError } = require('../../services/httpsError');

jest.mock('../../email', () => ({
  sendEmail: jest.fn().mockResolvedValue({ ok: true }),
  buildOtpEmail: jest.fn().mockReturnValue('<html>otp</html>'),
}));

const { sendOtpVerification } = require('../../otp');
const { sendEmail } = require('../../email');

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// T5.1 (R-B fix): whole-collection wipe raced otp.test.js/otpSlice.test.js in
// parallel (all three write rate_limits). Delete only the doc ids this suite owns.
const SUITE_RATE_LIMIT_KEYS = [
  'tenant-test-1:purchase',
  'tenant-test-2:purchase',
  'tenant-test-3:purchase',
  'tenant-test-4:purchase',
  'tenant-test-4:recharge',
  'tenant-test-5:purchase',
  'tenant-hits:otp',
  'tenant-oldest:purchase',
  'tenant-a:purchase',
  'tenant-b:purchase',
  'tenant-reset:otp',
  'tenant-check:otp',
  'otp:user@x.com',
  'otp:fail-closed-otp@test.com',
  'otp:cooldown-otp@test.com',
];

describe('Rate Limiter Integration Tests', () => {
  let db;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const batch = db.batch();
    for (const key of SUITE_RATE_LIMIT_KEYS) {
      batch.delete(db.collection(RATE_LIMITS_COLLECTION).doc(key));
    }
    await batch.commit();
  });

  describe('Sliding Window Algorithm', () => {
    test('allows requests within limit', async () => {
      const tenantId = 'tenant-test-1';
      const identifier = 'purchase';
      const limit = 10;
      const windowMs = 60000;

      for (let i = 0; i < limit; i++) {
        const result = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
        expect(result.allowed).toBe(true);
        expect(result.remaining).toBe(limit - i - 1);
      }
    });

    test('blocks requests exceeding limit', async () => {
      const tenantId = 'tenant-test-2';
      const identifier = 'purchase';
      const limit = 5;
      const windowMs = 60000;

      for (let i = 0; i < limit; i++) {
        await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      }

      const result = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.retryAfter).toBeGreaterThan(0);
    });

    test('resets after window expires', async () => {
      const tenantId = 'tenant-test-3';
      const identifier = 'purchase';
      const limit = 2;
      const windowMs = 100; // 100ms window

      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);

      const blocked = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      expect(blocked.allowed).toBe(false);

      // Wait for window to expire
      await new Promise(resolve => setTimeout(resolve, 150));

      const allowed = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      expect(allowed.allowed).toBe(true);
      expect(allowed.remaining).toBe(1);
    });

    test('stores hits[] as timestamps and rejected requests do not append', async () => {
      const tenantId = 'tenant-hits';
      const identifier = 'otp';
      const limit = 1;
      const windowMs = 60000;
      const t0 = Date.now();

      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      const blocked = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);

      expect(blocked.allowed).toBe(false);
      const snap = await db.collection(RATE_LIMITS_COLLECTION).doc(`${tenantId}:${identifier}`).get();
      expect(snap.exists).toBe(true);
      expect(snap.data().hits).toHaveLength(1);
      expect(snap.data().hits[0]).toBeGreaterThanOrEqual(t0);
      expect(snap.data().expiresAt.toMillis()).toBeGreaterThan(t0 + windowMs);
    });

    test('retryAfter and resetTime derive from the oldest hit in the window', async () => {
      const tenantId = 'tenant-oldest';
      const identifier = 'purchase';
      const limit = 2;
      const windowMs = 400;

      const t0 = Date.now();
      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      await new Promise(resolve => setTimeout(resolve, 50));
      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);

      const blocked = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      expect(blocked.allowed).toBe(false);
      // resetTime = oldest hit (≈t0) + windowMs — sliding semantics, not fixed bucket
      expect(blocked.resetTime).toBeGreaterThanOrEqual(t0 + windowMs - 5);
      expect(blocked.resetTime).toBeLessThanOrEqual(t0 + windowMs + 100);
      expect(blocked.retryAfter).toBeGreaterThanOrEqual(1);
      expect(blocked.retryAfter).toBeLessThanOrEqual(Math.ceil(windowMs / 1000));
    });
  });

  describe('Per-Tenant Isolation', () => {
    test('limits are isolated per tenant', async () => {
      const identifier = 'purchase';
      const limit = 3;
      const windowMs = 60000;

      await slidingWindowRateLimit('tenant-a', identifier, limit, windowMs);
      await slidingWindowRateLimit('tenant-a', identifier, limit, windowMs);
      await slidingWindowRateLimit('tenant-a', identifier, limit, windowMs);
      const tenantABlocked = await slidingWindowRateLimit('tenant-a', identifier, limit, windowMs);
      expect(tenantABlocked.allowed).toBe(false);

      const tenantBAllowed = await slidingWindowRateLimit('tenant-b', identifier, limit, windowMs);
      expect(tenantBAllowed.allowed).toBe(true);
      expect(tenantBAllowed.remaining).toBe(2);
    });

    test('different identifiers have separate limits', async () => {
      const tenantId = 'tenant-test-4';
      const limit = 2;
      const windowMs = 60000;

      await slidingWindowRateLimit(tenantId, 'purchase', limit, windowMs);
      await slidingWindowRateLimit(tenantId, 'purchase', limit, windowMs);
      const purchaseBlocked = await slidingWindowRateLimit(tenantId, 'purchase', limit, windowMs);
      expect(purchaseBlocked.allowed).toBe(false);

      const rechargeAllowed = await slidingWindowRateLimit(tenantId, 'recharge', limit, windowMs);
      expect(rechargeAllowed.allowed).toBe(true);
      expect(rechargeAllowed.remaining).toBe(1);
    });
  });

  describe('Rate Limit Configuration', () => {
    test('returns correct config for purchase operations', () => {
      const config = getRateLimitConfig('purchase');
      expect(config.limit).toBeGreaterThan(0);
      expect(config.windowMs).toBeGreaterThan(0);
    });

    test('returns correct config for recharge operations', () => {
      const config = getRateLimitConfig('recharge');
      expect(config.limit).toBeGreaterThan(0);
      expect(config.windowMs).toBeGreaterThan(0);
    });

    test('returns default config for unknown operations', () => {
      const config = getRateLimitConfig('unknown');
      expect(config.limit).toBeGreaterThan(0);
      expect(config.windowMs).toBeGreaterThan(0);
    });

    test('config parity guard: all 8 configs deep-equal the originals', () => {
      expect(RATE_LIMIT_CONFIGS).toEqual({
        purchase: {
          limit: 100,
          windowMs: 60000,
          description: 'Purchase operations (create, bulk, webhook)',
        },
        recharge: {
          limit: 30,
          windowMs: 60000,
          description: 'Recharge operations (create, approve, check)',
        },
        webhook: {
          limit: 200,
          windowMs: 60000,
          description: 'Telegram/email webhooks',
        },
        auth: {
          limit: 20,
          windowMs: 300000,
          description: 'Auth operations (login, register, token)',
        },
        otp: {
          limit: 1,
          windowMs: 60000,
          description: 'OTP verification code sends',
        },
        reseller: {
          limit: 50,
          windowMs: 60000,
          description: 'Reseller operations (public links, catalog)',
        },
        ffverify: {
          limit: 15,
          windowMs: 60000,
          description: 'Free Fire ID verification lookups (upstream quota 500 total)',
        },
        default: {
          limit: 60,
          windowMs: 60000,
          description: 'Default rate limit',
        },
      });
      expect(getRateLimitConfig('otp').limit).toBe(1);
      expect(getRateLimitConfig('otp').windowMs).toBe(60000);
    });
  });

  describe('Response Headers', () => {
    test('includes Retry-After header when blocked', async () => {
      const tenantId = 'tenant-test-5';
      const identifier = 'purchase';
      const limit = 1;
      const windowMs = 60000;

      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      const result = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);

      expect(result.allowed).toBe(false);
      expect(result.retryAfter).toBeGreaterThan(0);
      expect(result.resetTime).toBeGreaterThan(Date.now());
    });
  });

  describe('resetRateLimit', () => {
    test('deleting the doc clears the window', async () => {
      const tenantId = 'tenant-reset';
      const identifier = 'otp';
      const limit = 1;
      const windowMs = 60000;

      await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      const blocked = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      expect(blocked.allowed).toBe(false);

      await resetRateLimit(tenantId, identifier);
      const allowed = await slidingWindowRateLimit(tenantId, identifier, limit, windowMs);
      expect(allowed.allowed).toBe(true);
    });
  });

  describe('checkRateLimit (read-only)', () => {
    test('reports used/remaining without incrementing', async () => {
      const tenantId = 'tenant-check';
      const identifier = 'otp';

      const before = await checkRateLimit(tenantId, identifier);
      expect(before.used).toBe(0);
      expect(before.remaining).toBe(1);

      await slidingWindowRateLimit(tenantId, identifier, 1, 60000);
      const after = await checkRateLimit(tenantId, identifier);
      expect(after.used).toBe(1);
      expect(after.remaining).toBe(0);
      expect(after.limit).toBe(1);
    });
  });

  describe('Fail-closed (store errors reject, never allow)', () => {
    test('slidingWindowRateLimit throws unavailable on store error — fail-open path is gone', async () => {
      const spy = jest.spyOn(db, 'runTransaction').mockRejectedValue(new Error('firestore down'));

      const outcome = await slidingWindowRateLimit('otp', 'user@x.com', 1, 60000)
        .then((result) => ({ result }))
        .catch((error) => ({ error }));

      expect(outcome.result).toBeUndefined();
      expect(outcome.error).toBeInstanceOf(HttpsError);
      expect(outcome.error.code).toBe('unavailable');
      expect(outcome.error.httpErrorCode.status).toBe(503);

      spy.mockRestore();
    });
  });

  describe('OTP send fail-closed (sendOtpVerification handler)', () => {
    test('store down → handler rejects, no email sent, no otpVerifications doc', async () => {
      const email = 'fail-closed-otp@test.com';
      await db.collection('users').doc('user-fail-closed').set({ customerTenantId: 'tenant-fc' });
      await db.collection('customers').doc('user-fail-closed').set({ tenantId: 'tenant-fc' });
      const spy = jest.spyOn(db, 'runTransaction').mockRejectedValue(new Error('firestore down'));

      await expect(
        sendOtpVerification({}, {
          auth: {
            uid: 'user-fail-closed',
            token: { email, tenantId: 'tenant-fc' },
          },
        })
      ).rejects.toMatchObject({ code: 'unavailable' });

      expect(spy).toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();

      const otpDoc = await db.collection('otpVerifications').doc(sha256(email)).get();
      expect(otpDoc.exists).toBe(false);

      spy.mockRestore();
    });

    test('second send inside the 1/60s window is rejected resource-exhausted', async () => {
      const email = 'cooldown-otp@test.com';
      await db.collection('users').doc('user-cooldown').set({ customerTenantId: 'tenant-fc' });
      await db.collection('customers').doc('user-cooldown').set({ tenantId: 'tenant-fc' });
      sendEmail.mockResolvedValue({ ok: true });

      await sendOtpVerification({}, {
        auth: {
          uid: 'user-cooldown',
          token: { email, tenantId: 'tenant-fc' },
        },
      });
      expect(sendEmail).toHaveBeenCalledTimes(1);

      await expect(
        sendOtpVerification({}, {
          auth: {
            uid: 'user-cooldown',
            token: { email, tenantId: 'tenant-fc' },
          },
        })
      ).rejects.toMatchObject({ code: 'resource-exhausted' });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });
  });
});
