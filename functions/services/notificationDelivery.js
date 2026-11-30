const { randomUUID } = require('crypto');
const { admin, db, createModuleLogger } = require('../config');

const log = createModuleLogger('notificationDelivery');
const LEASE_MS = 5 * 60 * 1000;

// A lease prevents concurrent sends; receipts are persisted AFTER provider success.
// A crash/ambiguous provider response may still duplicate a send after lease expiry.
// This is request-driven recovery, not an outbox or an automatic retry worker.
async function deliverNotification(ref, marker, eligible, channels, authorize = () => {}) {
  const stateField = `${marker}Delivery`;
  const token = randomUUID();
  const claim = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { skipped: true };
    const data = snap.data();
    authorize(data);
    if (data[marker] || !eligible(data)) return { skipped: true };
    const state = data[stateField] || {};
    if (state.leaseUntil?.toMillis() > Date.now()) return { busy: true };
    const next = {
      ...state,
      token,
      leaseUntil: admin.firestore.Timestamp.fromMillis(Date.now() + LEASE_MS),
    };
    tx.update(ref, { [stateField]: next });
    return { data, state: next };
  });
  if (claim.skipped) return { notified: false };
  if (claim.busy) return { notified: false, status: 'processing' };

  let failed = false;
  try {
    const deliveries = await channels(claim.data);
    for (const [name, send] of Object.entries(deliveries)) {
      if (claim.state.sent?.[name]) continue;
      try {
        const result = await send();
        if (result !== true && result?.ok !== true) throw new Error('Provider did not confirm delivery');
      } catch {
        failed = true;
        log.warn({ documentId: ref.id, marker, channel: name }, 'Notification channel pending');
        continue;
      }
      // If this write fails, stop: receipt is ambiguous, do not send more channels.
      const recorded = await db.runTransaction(async (tx) => {
        const data = (await tx.get(ref)).data();
        const state = data?.[stateField];
        if (state?.token !== token) return false;
        const sent = { ...state.sent, [name]: true };
        tx.update(ref, { [stateField]: { ...state, sent } });
        return true;
      });
      if (!recorded) return { notified: false, status: 'processing' };
    }
  } catch {
    failed = true;
    log.warn({ documentId: ref.id, marker }, 'Notification attempt pending');
  }

  const completed = await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    const state = data?.[stateField];
    if (state?.token !== token) return false;
    tx.update(ref, {
      [stateField]: { sent: state.sent || {}, status: failed ? 'pending' : 'sent' },
      ...(!failed ? { [marker]: admin.firestore.FieldValue.serverTimestamp() } : {}),
    });
    return !failed;
  });
  return completed ? { notified: true } : { notified: false, status: 'pending' };
}

// Business writes already committed MUST remain successful if delivery/store fails.
async function attemptNotification(operation) {
  try {
    return await operation();
  } catch {
    log.warn('Post-write notification pending; business operation committed');
    return { notified: false, status: 'pending' };
  }
}

module.exports = { deliverNotification, attemptNotification };
