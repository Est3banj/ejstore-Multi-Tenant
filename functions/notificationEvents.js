// Selective gen1 deployment entry. Do not substitute the Express handler index
// or redeploy unrelated legacy HTTPS/Auth functions with this entry.
const functions = require('firebase-functions/v1');
const {
  notifyNewRechargeOnce,
  notifyTicketCreatedOnce,
  notifyTicketResolvedOnce,
} = require('./services/notificationTriggers');

exports.onNewRecharge = functions.firestore.document('recharges/{rechargeId}')
  .onCreate((_snapshot, context) => notifyNewRechargeOnce(context.params.rechargeId));

exports.onTicketCreated = functions.firestore.document('tickets/{ticketId}')
  .onCreate((_snapshot, context) => notifyTicketCreatedOnce(context.params.ticketId));

exports.onTicketUpdated = functions.firestore.document('tickets/{ticketId}')
  .onUpdate((_change, context) => notifyTicketResolvedOnce(context.params.ticketId));
