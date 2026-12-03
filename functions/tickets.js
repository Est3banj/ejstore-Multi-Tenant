const { admin, db } = require('./config');
const { HttpsError } = require('./services/httpsError');
const { getUserRole } = require('./auth');
const { notifyTicketCreatedOnce, validDocumentId } = require('./services/notificationTriggers');
const { attemptNotification } = require('./services/notificationDelivery');
const { requireCustomerTenant } = require('./services/customerMembership');

function requireAuth(context) {
  if (!context.auth) throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
}

function denied() {
  throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
}

async function createTicket(data, context) {
  requireAuth(context);
  const payload = data || {};
  const { uid, token } = context.auth;
  const { role, tenantId: claimsTenant } = await getUserRole(uid);
  const tenantId = role === 'reseller' ? claimsTenant : await requireCustomerTenant(uid);
  if (!tenantId || tenantId !== payload.tenantId || (payload.userId && payload.userId !== uid)) denied();
  for (const field of ['subject', 'description', 'customerEmail']) {
    if (typeof payload[field] !== 'string' || !payload[field].trim() || payload[field].length > 10000) {
      throw new HttpsError('invalid-argument', 'Completá los campos obligatorios del reporte');
    }
  }
  // Client-allocated document id is the retry key. Never overwrite a ticket on replay.
  if (!validDocumentId(payload.ticketId)) throw new HttpsError('invalid-argument', 'ticketId es requerido');
  if (payload.accountIndex !== undefined && (!Number.isInteger(payload.accountIndex) || payload.accountIndex < 0)) {
    throw new HttpsError('invalid-argument', 'Índice de cuenta inválido');
  }
  if (payload.purchaseDocId !== undefined) {
    if (!validDocumentId(payload.purchaseDocId)) throw new HttpsError('invalid-argument', 'Compra inválida');
    const purchase = (await db.collection('purchases').doc(payload.purchaseDocId).get()).data();
    if (!purchase || purchase.tenantId !== tenantId || (purchase.customerId !== uid && purchase.resellerId !== uid)) denied();
  }
  const fields = {};
  for (const key of ['serviceId', 'serviceName', 'subject', 'description', 'customerEmail', 'purchaseId', 'purchaseDocId', 'imageUrl']) {
    if (payload[key] === undefined) continue;
    if (typeof payload[key] !== 'string' || payload[key].length > 10000) {
      throw new HttpsError('invalid-argument', 'Datos de reporte inválidos');
    }
    fields[key] = payload[key];
  }
  const ref = db.collection('tickets').doc(payload.ticketId);
  await db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) {
      const ticket = existing.data();
      if (ticket.userId !== uid || ticket.tenantId !== tenantId) denied();
      return;
    }
    tx.create(ref, {
      ...fields,
      ...(payload.accountIndex !== undefined ? { accountIndex: payload.accountIndex } : {}),
      tenantId, userId: uid, userEmail: token.email || '',
      userType: role === 'reseller' ? 'reseller' : 'customer',
      userRole: role === 'reseller' ? 'reseller' : 'customer',
      status: 'open',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  const notification = await attemptNotification(() => notifyTicketCreatedOnce(ref.id));
  return { success: true, ticketId: ref.id, ...(notification.status ? { notification } : {}) };
}

// Existing customer/reseller UI only confirms resolution. Notes come from the
// persisted answer, never a client-controlled replacement of the admin response.
async function closeTicket(data, context) {
  requireAuth(context);
  if (!validDocumentId(data?.ticketId)) throw new HttpsError('invalid-argument', 'ticketId es requerido');
  const ref = db.collection('tickets').doc(data.ticketId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Ticket no encontrado');
    const ticket = snap.data();
    if (ticket.userId !== context.auth.uid) denied();
    if (ticket.status === 'closed') return;
    if (ticket.status !== 'resolved') throw new HttpsError('failed-precondition', 'El ticket todavía no está resuelto');
    tx.update(ref, {
      status: 'closed',
      adminNotes: `${ticket.adminNotes ? ticket.adminNotes + '\n\n' : ''}[Cliente confirmó resolución]`,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { success: true };
}

module.exports = { createTicket, closeTicket };
