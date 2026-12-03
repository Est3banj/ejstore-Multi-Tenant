const { admin, db } = require('../config');
const { createModuleLogger } = require('../utils/logger');
const { createHash, randomUUID } = require('node:crypto');
const { HttpsError } = require('./httpsError');

const log = createModuleLogger('idempotency');

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const IDEMPOTENCY_COLLECTION = 'idempotency';

// Separate, backend-only collection: NEVER configure a TTL on these receipts.
// Namespace stays shared across actors/operations so key reuse is a conflict.
function financialRequest(key, tenantId, actorId, operation, payload) {
  key ||= `fin2_${randomUUID()}`; // trusted internal callers without transport retry
  const validation = validateIdempotencyKey(key);
  if (!validation.valid) throw new Error(`IDEMPOTENCY_INVALID: ${validation.error}`);
  if (!key.startsWith('fin2_')) throw new HttpsError('failed-precondition', 'Solicitud histórica requiere revisión', { code: 'IDEMPOTENCY_LEGACY_UNVERIFIABLE' });
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const binding = digest([2, actorId, tenantId, operation, payload]);
  const ref = db.collection('financialReceipts').doc(digest([tenantId, key]));
  const claimRef = idempotencyDoc(key, tenantId);
  const request = {
    async read(transaction) {
      const read = ref => transaction ? transaction.get(ref) : ref.get();
      const snap = await read(ref);
      if (snap.exists) {
        const receipt = snap.data();
        if (receipt.version !== 2 || receipt.binding !== binding || receipt.actorId !== actorId
            || receipt.tenantId !== tenantId || receipt.operation !== operation || !receipt.result) {
          throw new HttpsError('already-exists', 'Clave utilizada para otra solicitud', { code: 'IDEMPOTENCY_CONFLICT' });
        }
        return { ...receipt.result, idempotent: true };
      }
      // Even a reserved new key may have been used by an older backend. Never
      // promote its unbound cache/history into financial authority.
      const cache = await read(claimRef);
      if (cache.exists && cache.data().transportVersion === 2) {
        if (cache.data().binding !== binding) throw new HttpsError('already-exists', 'Clave utilizada para otra solicitud', { code: 'IDEMPOTENCY_CONFLICT' });
      } else if (cache.exists) {
        throw new HttpsError('failed-precondition', 'Solicitud histórica requiere revisión', { code: 'IDEMPOTENCY_LEGACY_UNVERIFIABLE' });
      }
      return null;
    },
    write(transaction, result) {
      transaction.create(ref, { version: 2, binding, actorId, tenantId, operation,
        result, createdAt: admin.firestore.Timestamp.now() });
    },
    async execute(operation, replay) {
      // Optional transport lease reduces Firestore read-lock upgrade contention.
      // Expiry/recovery never authorizes finance: the transaction still reads and
      // creates the permanent receipt. A paused owner may resume safely after TTL.
      const owner = randomUUID();
      const lease = () => ({ transportVersion: 2, binding, owner, status: 'processing',
        expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 30000) });
      let acquired;
      try { await claimRef.create(lease()); acquired = true; }
      catch (error) { if (error.code !== 6) throw error; acquired = false; }
      if (!acquired) {
        for (let i = 0; i <= 30; i++) {
          const result = await request.read();
          if (result) return replay(result);
          const snap = await claimRef.get();
          if (!snap.exists || snap.data().expiresAt?.toMillis() <= Date.now()) {
            acquired = await db.runTransaction(async tx => {
              if (await request.read(tx)) return false;
              const current = await tx.get(claimRef);
              if (current.exists && current.data().expiresAt?.toMillis() > Date.now()) return false;
              tx.set(claimRef, lease());
              return true;
            });
            if (acquired) break;
          }
          if (i < 30) await new Promise(resolve => setTimeout(resolve, 1000));
        }
        if (!acquired) throw new Error('IDEMPOTENCY_TIMEOUT: Concurrent request timed out');
      }
      try { return await operation(); }
      finally {
        try {
          await db.runTransaction(async tx => {
            const snap = await tx.get(claimRef);
            if (snap.data()?.owner === owner) tx.delete(claimRef);
          });
        } catch {
          // Financial receipt survives failed cleanup. Retry can replay or recover
          // this finite lease; never report a confirmed debit as failed cleanup.
          log.warn({ tenantId }, 'Financial transport lease cleanup pending');
        }
      }
    },
  };
  return request;
}

function buildIdempotencyKey(idempotencyKey, tenantId) {
  return `${tenantId}:${idempotencyKey}`;
}

function idempotencyDoc(idempotencyKey, tenantId) {
  return db.collection(IDEMPOTENCY_COLLECTION).doc(buildIdempotencyKey(idempotencyKey, tenantId));
}

async function checkAndSetIdempotencyKey(idempotencyKey, tenantId) {
  const docRef = idempotencyDoc(idempotencyKey, tenantId);
  // SETNX needs only an exists:false precondition, not a read lock followed by
  // a write-lock upgrade. Concurrent emulator transactions stalled ~2s and then
  // backed off before discovering a winner. create is atomic across processes.
  const now = admin.firestore.Timestamp.now();
  try {
    await docRef.create({
      status: 'processing',
      result: null,
      createdAt: now,
      expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + IDEMPOTENCY_TTL_MS),
    });
    return true;
  } catch (error) {
    // Only the documented gRPC ALREADY_EXISTS outcome means another owner won.
    // Network/ambiguous failures must stay fail-closed; never run the operation.
    if (error.code === 6) return false;
    throw error;
  }
}

async function getIdempotencyResult(idempotencyKey, tenantId) {
  const snap = await idempotencyDoc(idempotencyKey, tenantId).get();
  if (!snap.exists) {
    return null;
  }
  const data = snap.data();
  if (!data || data.status !== 'done') {
    return null;
  }
  if (data.expiresAt && typeof data.expiresAt.toMillis === 'function' && data.expiresAt.toMillis() < Date.now()) {
    return null;
  }
  return data.result ?? null;
}

async function storeIdempotencyResult(idempotencyKey, tenantId, result) {
  await idempotencyDoc(idempotencyKey, tenantId).set({
    status: 'done',
    result,
    createdAt: admin.firestore.Timestamp.now(),
    expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + IDEMPOTENCY_TTL_MS),
  }, { merge: true });
}

async function releaseIdempotencyKey(idempotencyKey, tenantId) {
  await idempotencyDoc(idempotencyKey, tenantId).delete();
}

function validateIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey || typeof idempotencyKey !== 'string') {
    return { valid: false, error: 'idempotencyKey is required and must be a string' };
  }

  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return { valid: false, error: 'idempotencyKey must be between 16 and 128 characters' };
  }

  // Allow alphanumeric, hyphens, underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(idempotencyKey)) {
    return { valid: false, error: 'idempotencyKey must contain only alphanumeric characters, hyphens, and underscores' };
  }

  return { valid: true };
}

async function withIdempotency(idempotencyKey, tenantId, operation) {
  // Reserved for durable financial callers; generic cache must never replay one.
  if (typeof idempotencyKey === 'string' && idempotencyKey.startsWith('fin2_')) throw new HttpsError('already-exists', 'Clave reservada', { code: 'IDEMPOTENCY_CONFLICT' });
  const validation = validateIdempotencyKey(idempotencyKey);
  if (!validation.valid) {
    throw new Error(`IDEMPOTENCY_INVALID: ${validation.error}`);
  }

  // Check if we already have a completed result
  const existingResult = await getIdempotencyResult(idempotencyKey, tenantId);
  if (existingResult) {
    log.info({ idempotencyKey, tenantId }, 'Returning cached idempotent result');
    return { ...existingResult, idempotent: true };
  }

  // Try to acquire the lock (SETNX: atomic create precondition)
  const acquired = await checkAndSetIdempotencyKey(idempotencyKey, tenantId);
  if (!acquired) {
    // Another request is processing - wait and check for result
    log.warn({ idempotencyKey, tenantId }, 'Idempotency key already being processed, waiting...');

    // A losing claim may complete after the winner stored its result. Read before
    // sleeping to avoid an unconditional extra second on an already-done request.
    for (let i = 0; i <= 30; i++) {
      const result = await getIdempotencyResult(idempotencyKey, tenantId);
      if (result) {
        return { ...result, idempotent: true };
      }
      if (i < 30) await new Promise(resolve => setTimeout(resolve, 1000));
    }

    throw new Error('IDEMPOTENCY_TIMEOUT: Concurrent request timed out');
  }

  try {
    const result = await operation();
    await storeIdempotencyResult(idempotencyKey, tenantId, result);
    return { ...result, idempotent: false };
  } catch (error) {
    // Release the key so it can be retried
    await releaseIdempotencyKey(idempotencyKey, tenantId);
    throw error;
  }
}

async function shutdown() {}

module.exports = {
  financialRequest,
  validateIdempotencyKey,
  checkAndSetIdempotencyKey,
  getIdempotencyResult,
  storeIdempotencyResult,
  releaseIdempotencyKey,
  withIdempotency,
  shutdown,
  IDEMPOTENCY_COLLECTION,
};
