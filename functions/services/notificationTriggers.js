const { admin, db, createModuleLogger } = require('../config');
const { HttpsError } = require('./httpsError');
const { sendTelegramAdminNotification, sendTelegramResellerNotification } = require('../telegram');
const { sendEmail, buildTicketResponseEmail } = require('../email');
const { deliverNotification } = require('./notificationDelivery');

const log = createModuleLogger('notificationTriggers');

async function notifyNewRechargeOnce(rechargeId, authorize) {
  if (!rechargeId) return { notified: false };

  const ref = db.collection('recharges').doc(rechargeId);
  return deliverNotification(ref, 'notifiedAt', (data) => {
    // Wompi settlement owns its lifecycle. A Firestore create event must not
    // turn a provider checkout into a QR/manual approval request.
    return data.provider !== 'wompi' && !rechargeId.startsWith('wompi_');
  }, async (claimed) => {

    const childLog = log.child({ rechargeId, operation: 'onNewRecharge' });

    let tenantId = claimed.tenantId || null;
    if (!tenantId) {
      const customerSnap = await db.collection('customers').doc(claimed.userId).get();
      if (customerSnap.exists) tenantId = customerSnap.data().tenantId;
    }

    if (!tenantId) {
      childLog.warn({ userId: claimed.userId }, 'No tenantId found for customer, cannot send Telegram notification');
      throw new Error('Notification tenant unavailable');
    }

    childLog.info({ tenantId }, 'Sending new recharge notification');

    const customerName = claimed.customerName || 'Desconocido';
    const amount = claimed.amount || 0;
    const msg = `💰 <b>Nueva Recarga Solicitada</b>\n\n👤 <b>Cliente:</b> ${customerName}\n📞 <b>Teléfono:</b> ${claimed.customerPhone || '—'}\n💵 <b>Monto:</b> $${amount.toLocaleString('es-CO')} COP\n🆔 <b>ID Recarga:</b> ${rechargeId}\n📌 <b>Estado:</b> ${claimed.status || 'pending'}\n🕐 <b>Fecha:</b> ${new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`;
    return { admin: () => sendTelegramAdminNotification(tenantId, msg) };
  }, authorize);
}

async function notifyTicketCreatedOnce(ticketId, authorize) {
  if (!ticketId) return { notified: false };

  const ref = db.collection('tickets').doc(ticketId);
  return deliverNotification(ref, 'notifiedAt', (data) => !!data.tenantId, async (claimed) => {

    const userName = claimed.userName || claimed.userEmail || 'Desconocido';
    const ticketCode = claimed.purchaseId?.startsWith?.('TKT-')
      ? claimed.purchaseId
      : `TKT-${(ticketId || '').slice(0, 6).toUpperCase()}-?`;
    const userLabel = claimed.userType === 'reseller' ? 'Subdistribuidor' : 'Cliente';
    const msg = `🎫 <b>Nuevo Reporte</b>\n\n👤 <b>${userLabel}:</b> ${userName}\n📧 <b>Email:</b> ${claimed.userEmail || '—'}\n🆔 <b>Ticket:</b> ${ticketCode}\n📋 <b>Asunto:</b> ${claimed.subject || 'Sin asunto'}\n📝 <b>Descripción:</b> ${(claimed.description || '').substring(0, 300)}\n📦 <b>Servicio:</b> ${claimed.serviceName || '—'}\n📧 <b>Email servicio:</b> ${claimed.customerEmail || '—'}`;
    return { admin: () => sendTelegramAdminNotification(claimed.tenantId, msg) };
  }, authorize);
}

async function notifyTicketResolvedOnce(ticketId, authorize) {
  if (!ticketId) return { notified: false };

  const ref = db.collection('tickets').doc(ticketId);
  return deliverNotification(ref, 'resolvedNotifiedAt',
    (data) => (data.status === 'resolved' || (data.status === 'closed' && !!data.resolvedNotifiedAtDelivery)) &&
      !!data.userId && !!data.tenantId, async (claimed) => {
    const channels = {};

    const ticketCode = claimed.purchaseId?.startsWith?.('TKT-')
      ? claimed.purchaseId
      : `TKT-${(ticketId || '').slice(0, 6).toUpperCase()}-?`;
    const msg = `✅ <b>Tu reporte fue respondido</b>\n\n🆔 <b>Ticket:</b> ${ticketCode}\n📋 <b>Asunto:</b> ${claimed.subject || 'Sin asunto'}\n📝 <b>Respuesta:</b> ${(claimed.adminNotes || '').substring(0, 300)}`;

    const isReseller = (claimed.userRole || claimed.userType) === 'reseller';
    if (isReseller) {
      channels.reseller = () => sendTelegramResellerNotification(claimed.userId, msg);
    }

    if (claimed.tenantId) {
      const userLabel = isReseller ? 'Subdistribuidor' : 'Cliente';
      const adminMsg = `✅ <b>Reporte Resuelto</b>\n\n👤 <b>${userLabel}:</b> ${claimed.userName || claimed.userEmail || 'Desconocido'}\n🆔 <b>Ticket:</b> ${ticketCode}\n📋 <b>Asunto:</b> ${claimed.subject || 'Sin asunto'}\n📝 <b>Respuesta:</b> ${(claimed.adminNotes || '').substring(0, 200)}`;
      channels.admin = () => sendTelegramAdminNotification(claimed.tenantId, adminMsg);
    }

    const displayId = claimed.purchaseId || ticketId;
    const recipientEmail = claimed.userEmail || claimed.customerEmail;
    if (recipientEmail) {
      const emailHtml = buildTicketResponseEmail({
        ticketId: displayId,
        response: claimed.adminNotes || '',
      });
      channels.email = () => sendEmail(claimed.tenantId, recipientEmail, 'Ticket Respondido - ' + displayId, emailHtml);
    }

    return channels;
  }, authorize);
}

async function onUsuarioCreado(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const uid = context.auth.uid;
  const email = context.auth.token.email || null;

  const userRef = db.collection('users').doc(uid);
  try {
    // Atomic create cannot overwrite a concurrent admin assignment. Avoid a
    // read-then-merge that could reset role/tenant after another writer wins.
    await userRef.create({
      email, tenantId: null, role: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (error) {
    if (error.code !== 6 && error.code !== 'already-exists') throw error;
    if (email) await userRef.update({ email });
  }

  if (data?.customer === true) await require('./customerMembership').bootstrapCustomer(data, context);

  return { success: true };
}

async function onNuevaRecarga(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }
  const { rechargeId } = data || {};
  if (!validDocumentId(rechargeId)) {
    throw new HttpsError('invalid-argument', 'rechargeId es requerido');
  }
  const result = await notifyNewRechargeOnce(rechargeId, notificationAccess(context));
  return { success: true, ...result };
}

async function onTicketCreated(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }
  const { ticketId } = data || {};
  if (!validDocumentId(ticketId)) {
    throw new HttpsError('invalid-argument', 'ticketId es requerido');
  }
  const result = await notifyTicketCreatedOnce(ticketId, notificationAccess(context));
  return { success: true, ...result };
}

async function onTicketUpdated(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }
  const { ticketId } = data || {};
  if (!validDocumentId(ticketId)) {
    throw new HttpsError('invalid-argument', 'ticketId es requerido');
  }
  const result = await notifyTicketResolvedOnce(ticketId, notificationAccess(context, true));
  return { success: true, ...result };
}

function validDocumentId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 1500 && !value.includes('/') && value !== '.' && value !== '..';
}

function notificationAccess(context, adminOnly = false) {
  return (data) => {
    const { uid, token } = context.auth;
    if (token.role === 'superadmin' ||
        (token.role === 'admin' && token.tenantId && token.tenantId === data.tenantId) ||
        (!adminOnly && data.userId === uid)) return;
    throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
  };
}

module.exports = {
  validDocumentId,
  notifyNewRechargeOnce,
  notifyTicketCreatedOnce,
  notifyTicketResolvedOnce,
  onUsuarioCreado,
  onNuevaRecarga,
  onTicketCreated,
  onTicketUpdated,
};
