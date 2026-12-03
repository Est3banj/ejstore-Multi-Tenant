// Idempotency Service Integration Tests - Firestore SETNX-doc backend (fail-closed)
// Requires Firebase Emulator: firebase emulators:exec --only firestore,auth "npm run test:integration"

const admin = require('firebase-admin');
const {
  withIdempotency,
  checkAndSetIdempotencyKey,
  getIdempotencyResult,
  storeIdempotencyResult,
  releaseIdempotencyKey,
  validateIdempotencyKey,
  IDEMPOTENCY_COLLECTION,
} = require('../../services/idempotencyService');

function docId(tenantId, key) {
  return `${tenantId}:${key}`;
}

describe('Idempotency Service Integration Tests', () => {
  let db;
  let tenantId;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  beforeEach(async () => {
    // T5.1 (R-B fix): whole-collection wipe removed — tenantId is unique per test
    // and every doc id is `${tenantId}:${key}`, so docs never collide with other
    // tests or with purchases.test.js (which uses its own tenant prefix).
    tenantId = 'tenant-idem-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
  });

  describe('Duplicate submission charges once', () => {
    test('repeat call returns cached result without executing the operation again', async () => {
      const key = 'idem-key-duplicate-01';
      const operation = jest.fn(async () => ({ purchaseId: 'p-1', amount: 8000 }));

      const first = await withIdempotency(key, tenantId, operation);
      const second = await withIdempotency(key, tenantId, operation);

      expect(operation).toHaveBeenCalledTimes(1);
      expect(first.idempotent).toBe(false);
      expect(second.idempotent).toBe(true);
      expect({ ...second, idempotent: false }).toEqual(first);
    });

    test('done doc persists the cached result', async () => {
      const key = 'idem-key-persist-01';
      const result = { purchaseId: 'p-2', newBalance: 42000 };

      await withIdempotency(key, tenantId, async () => result);

      const snap = await db.collection(IDEMPOTENCY_COLLECTION).doc(docId(tenantId, key)).get();
      expect(snap.exists).toBe(true);
      expect(snap.data().status).toBe('done');
      expect(snap.data().result).toEqual(result);
      expect(snap.data().expiresAt.toMillis()).toBeGreaterThan(Date.now());
    });
  });

  describe('Idempotency store down → operation rejected', () => {
    test.each([14, 3, 'already-exists'])('store error %s propagates, operation never runs, zero docs created', async code => {
      const key = 'idem-key-storedown-01';
      const operation = jest.fn(async () => ({ purchaseId: 'p-3' }));
      const ref = db.collection(IDEMPOTENCY_COLLECTION).doc(docId(tenantId, key));
      const spy = jest.spyOn(Object.getPrototypeOf(ref), 'create').mockRejectedValue(Object.assign(new Error('firestore down'), { code }));

      await expect(withIdempotency(key, tenantId, operation)).rejects.toThrow('firestore down');

      expect(operation).not.toHaveBeenCalled();
      const snap = await db.collection(IDEMPOTENCY_COLLECTION).doc(docId(tenantId, key)).get();
      expect(snap.exists).toBe(false);

      spy.mockRestore();
    });
  });

  describe('Release on operation error', () => {
    test('failed operation releases the key so a retry can execute', async () => {
      const key = 'idem-key-release-01';
      const failing = jest.fn(async () => { throw new Error('purchase exploded'); });

      await expect(withIdempotency(key, tenantId, failing)).rejects.toThrow('purchase exploded');

      const snap = await db.collection(IDEMPOTENCY_COLLECTION).doc(docId(tenantId, key)).get();
      expect(snap.exists).toBe(false);

      const retry = jest.fn(async () => ({ purchaseId: 'p-4' }));
      const result = await withIdempotency(key, tenantId, retry);
      expect(retry).toHaveBeenCalledTimes(1);
      expect(result.purchaseId).toBe('p-4');
      expect(result.idempotent).toBe(false);
    });
  });

  describe('TTL treated as absent read-side', () => {
    test('done doc with expired expiresAt is invisible to getIdempotencyResult', async () => {
      const key = 'idem-key-ttl-01';
      await db.collection(IDEMPOTENCY_COLLECTION).doc(docId(tenantId, key)).set({
        status: 'done',
        result: { purchaseId: 'expired' },
        createdAt: admin.firestore.Timestamp.now(),
        expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() - 1000),
      });

      expect(await getIdempotencyResult(key, tenantId)).toBeNull();
    });

    test('processing doc returns no result', async () => {
      const key = 'idem-key-processing-01';
      const acquired = await checkAndSetIdempotencyKey(key, tenantId);
      expect(acquired).toBe(true);

      expect(await getIdempotencyResult(key, tenantId)).toBeNull();
    });
  });

  describe('SETNX claim semantics', () => {
    test('second claim on the same key fails while the first holds it', async () => {
      const key = 'idem-key-setnx-01';

      expect(await checkAndSetIdempotencyKey(key, tenantId)).toBe(true);
      expect(await checkAndSetIdempotencyKey(key, tenantId)).toBe(false);

      await releaseIdempotencyKey(key, tenantId);
      expect(await checkAndSetIdempotencyKey(key, tenantId)).toBe(true);
    });

    test('storeIdempotencyResult marks the doc done and result is readable', async () => {
      const key = 'idem-key-store-01';
      await checkAndSetIdempotencyKey(key, tenantId);
      await storeIdempotencyResult(key, tenantId, { ok: true, purchaseId: 'p-5' });

      expect(await getIdempotencyResult(key, tenantId)).toEqual({ ok: true, purchaseId: 'p-5' });
    });

    test('keys are isolated per tenant', async () => {
      const key = 'idem-key-tenant-iso1';
      const otherTenant = tenantId + '-b';

      await withIdempotency(key, tenantId, async () => ({ n: 1 }));
      const other = await withIdempotency(key, otherTenant, async () => ({ n: 2 }));

      expect(other.n).toBe(2);
      expect(other.idempotent).toBe(false);
    });
  });

  describe('Key validation', () => {
    test('validates length and charset as before', () => {
      expect(validateIdempotencyKey('short').valid).toBe(false);
      expect(validateIdempotencyKey('x'.repeat(129)).valid).toBe(false);
      expect(validateIdempotencyKey('has spaces in it!!').valid).toBe(false);
      expect(validateIdempotencyKey('invalid/chars/here').valid).toBe(false);
      expect(validateIdempotencyKey(null).valid).toBe(false);
      expect(validateIdempotencyKey('valid-key_12345678').valid).toBe(true);
      expect(validateIdempotencyKey('a'.repeat(128)).valid).toBe(true);
    });

    test('withIdempotency rejects invalid keys with IDEMPOTENCY_INVALID', async () => {
      await expect(withIdempotency('tooshort', tenantId, async () => ({})))
        .rejects.toThrow(/IDEMPOTENCY_INVALID/);
    });
  });
});
