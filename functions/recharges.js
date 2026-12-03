const { admin, db, createModuleLogger, setTenantContext, setUserContext } = require('./config');
const { HttpsError } = require('./services/httpsError');
const { attemptNotification, deliverNotification } = require('./services/notificationDelivery');
const { sendTelegramAdminNotification } = require('./telegram');
const { sendEmail, buildRechargeApprovedEmail, buildRechargeRejectedEmail } = require('./email');
const { getUserRole } = require('./auth');
const { imapPool } = require('./services/connectionPool');
const { notifyNewRechargeOnce } = require('./services/notificationTriggers');
const { validateIdempotencyKey } = require('./services/idempotencyService');
const { requireVerifiedClient } = require('./services/authVerification');
const { requireCustomerTenant, assertTenantScope } = require('./services/customerMembership');

const log = createModuleLogger('recharges');

function runRechargeTransaction(callback) {
  return db.runTransaction(async tx => {
    try {
      return await callback(tx);
    } catch (error) {
      // Same narrow emulator 1.20.4 read invalidation as admin balance writers.
      // Let the SDK roll back/back off within its five attempts; never repeat
      // the handler or its postcommit notifications. Production is unchanged.
      if (process.env.FIRESTORE_EMULATOR_HOST && error.code === 3 &&
          error.details === 'Transaction is invalid or closed.') {
        throw Object.assign(new Error('Emulator aborted transaction', { cause: error }), { code: 10 });
      }
      throw error;
    }
  });
}

const RECHARGE_MIN = 1000;
const RECHARGE_MAX = (() => {
  const fromEnv = parseInt(process.env.RECHARGE_MAX_AMOUNT, 10);
  return Number.isSafeInteger(fromEnv) && fromEnv > RECHARGE_MIN ? fromEnv : 5_000_000;
})();

function parseRechargeAmount(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    value = Number(trimmed);
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
  return value;
}

function isValidRechargeAmount(value) {
  const amount = parseRechargeAmount(value);
  return amount !== null && amount >= RECHARGE_MIN && amount <= RECHARGE_MAX;
}

function invalidAmountError() {
  return new HttpsError(
    'invalid-argument',
    `Monto inválido (mín $${RECHARGE_MIN.toLocaleString('es-CO')} / máximo $${RECHARGE_MAX.toLocaleString('es-CO')} COP)`,
    { code: 'MONTO_INVALIDO' }
  );
}

function toIsoTimestamp(val) {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function pendingRechargeResponse(rechargeId, data) {
  return {
    success: true,
    alreadyPending: true,
    rechargeId,
    status: data.status || 'pending',
    amount: data.amount || 0,
    createdAt: toIsoTimestamp(data.createdAt),
  };
}

function decodeContent(part, body) {
  if (part.includes('base64')) { try { return Buffer.from(body, 'base64').toString('utf-8'); } catch { return body; } }
  if (part.includes('quoted-printable')) { try { return body.replace(/=\r\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); } catch { return body; } }
  return body;
}

function decodeHtmlEntities(text) {
  const entities = {
    '&aacute;': 'á', '&eacute;': 'é', '&iacute;': 'í', '&oacute;': 'ó', '&uacute;': 'ú',
    '&Aacute;': 'Á', '&Eacute;': 'É', '&Iacute;': 'Í', '&Oacute;': 'Ó', '&Uacute;': 'Ú',
    '&ntilde;': 'ñ', '&Ntilde;': 'Ñ', '&iquest;': '¿', '&iexcl;': '¡',
    '&': '&', '<': '<', '>': '>', '"': '"', '&apos;': "'",
    '&nbsp;': ' ', '&#160;': ' ', '&lsquo;': "'", '&rsquo;': "'",
    '&dollar;': '$', '&excl;': '!', '&quest;': '?',
  };
  return text.replace(/&[a-zA-Z]+;|&#\d+;|&#x[0-9a-fA-F]+;/g, (match) => entities[match] || match);
}

function extractAllBodies(source) {
  const boundaryMatch = source.match(/boundary="([^"]+)"/);
  if (!boundaryMatch) return { text: extractPlainFromSource(source), html: source };
  const boundary = boundaryMatch[1];
  const parts = source.split(new RegExp(`--${boundary}`));
  let text = '', html = '';
  for (const part of parts) {
    const ct = part.match(/Content-Type:\s*([^;\n]+)/i);
    if (!ct) continue;
    const encoding = part.match(/Content-Transfer-Encoding:\s*(\S+)/i);
    const bodyStart = part.search(/\r?\n\r?\n/);
    if (bodyStart === -1) continue;
    const body = part.slice(bodyStart).trim();
    const decoded = encoding ? decodeContent(encoding[1], body) : body;
    if (ct[1].includes('text/plain')) text += decoded;
    else if (ct[1].includes('text/html')) html += decoded;
  }
  return { text, html };
}

function extractPlainFromSource(source) {
  const start = source.search(/\r?\n\r?\n/);
  return start === -1 ? source : source.slice(start).trim();
}

function extractEmailBody(source) {
  const { text, html } = extractAllBodies(source);
  const body = text || html || source;
  const cleaned = decodeHtmlEntities(body)
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

function matchPayment(body, customerName, amount) {
  const lowerBody = body.toLowerCase();
  const patterns = [
    { name: /recibiste un pago de\s+([^.]+?)\s+por\s+\$/i, amount: /por\s+\$?([0-9,]+\.?[0-9]*)/i },
    { name: /recibiste un pago de\s+([^.]+?)(?:\.|,|$)/i, amount: /\$?([0-9,]+\.?[0-9]*)/i },
    { name: /pago de\s+([^.]+?)\s+por\s+\$/i, amount: /por\s+\$?([0-9,]+\.?[0-9]*)/i },
  ];
  let matchResult = null;
  for (const p of patterns) {
    const nameMatch = lowerBody.match(p.name);
    if (!nameMatch) continue;
    const amountMatch = lowerBody.match(p.amount);
    if (!amountMatch) continue;
    matchResult = { name: nameMatch[1].trim(), amount: amountMatch[1] };
    break;
  }
  if (!matchResult) {
    const backupName = lowerBody.match(/recibiste un pago de\s+(.+?)(?:por\s+\$|\.)/i);
    const backupAmount = lowerBody.match(/\$?\s*([0-9,]+\.?[0-9]*)\s*/);
    if (backupName && backupAmount) matchResult = { name: backupName[1].trim(), amount: backupAmount[1] };
  }
  if (!matchResult) return null;

  const emailName = matchResult.name.toLowerCase();
  const rawAmount = matchResult.amount.replace(/,/g, '');
  const emailAmount = parseFloat(rawAmount);
  const nameParts = customerName.toLowerCase().split(/\s+/).filter(Boolean);
  const emailNameParts = emailName.split(/\s+/).filter(Boolean);
  const nameOk = nameParts.some(p => emailNameParts.some(ep => ep.includes(p) || p.includes(ep)));
  // P0-2: monto EXACTO. La tolerancia ±200 permitía auto-aprobar pagando de
  // menos. Nota: el parser sólo normaliza coma como separador de miles; un
  // email con punto ("$50.000") no matchea → queda pending (fail-closed).
  const amountOk = !isNaN(emailAmount) && emailAmount === amount;
  return { nameOk, amountOk, emailName, emailAmount, matchedName: matchResult.name };
}

// ── P0-2: remitente autorizado + consumo de UID ──────────────────────────────
const PAYMENT_EMAIL_CONSUMPTIONS = 'recharge_payment_consumptions';

function parseFromAddress(source) {
  const match = source.match(/^From:\s*(.+)$/im);
  if (!match) return '';
  const addr = match[1].match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return addr ? addr[0].toLowerCase() : '';
}

// allowedSenders admite email exacto ('pagos@banco.com') o dominio '@banco.com'.
function isSenderAllowed(fromAddress, allowedSenders) {
  if (!fromAddress || !Array.isArray(allowedSenders)) return false;
  return allowedSenders.some((raw) => {
    const entry = String(raw ?? '').trim().toLowerCase();
    if (!entry) return false;
    if (entry.startsWith('@')) {
      const at = fromAddress.indexOf('@');
      return at !== -1 && fromAddress.slice(at) === entry;
    }
    return fromAddress === entry;
  });
}

// ── P0-1: liquidación transaccional única de una recarga ─────────────────────
// guard status=='pending' + transición de estado + acreditación + ledger +
// (opcional) consumo del UID del email de pago + limpieza del lock de dedupe,
// TODO en UNA runTransaction. Lecturas antes de escrituras (regla Firestore).
// Idempotente: reintentos/aprobaciones concurrentes = exactamente 1 crédito.
async function settleRechargeTransaction({ rechargeRef, action, processedBy, processedByEmail, reason, paymentEmail, wompiPayment, wompiBeneficiaryRef, authorize }) {
  return runRechargeTransaction(async (transaction) => {
    // The verified intent supplies a read-order hint, NOT credit authority.
    // Read this shared write target before the receipt: otherwise one commit
    // can hold the beneficiary while waiting for another reader's receipt.
    // Validate the hint against the intent read inside this transaction below.
    const earlyBeneficiary = wompiBeneficiaryRef ? await transaction.get(wompiBeneficiaryRef) : null;
    const earlyLock = wompiPayment?.userId ? await transaction.get(db.collection('recharge_locks').doc(wompiPayment.userId)) : null;
    const snap = await transaction.get(rechargeRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Recarga no encontrada');
    }
    const data = snap.data();
    if (authorize) await authorize(data, transaction);

    const intentRef = db.collection('wompi_intents').doc(rechargeRef.id);
    const intentSnap = await transaction.get(intentRef);
    const intent = intentSnap.exists ? intentSnap.data() : null;
    const wompiLock = intent ? earlyLock || await transaction.get(db.collection('recharge_locks').doc(intent.userId)) : null;
    const feeQuote = intent ? require('./services/wompiFees').intentQuote(intent) : null;
    let wompiConsumptionRef = null;
    if (intent || data.provider === 'wompi' || rechargeRef.id.startsWith('wompi_')) {
      if (!intent || !wompiPayment || paymentEmail ||
          wompiPayment.reference !== intent.reference || wompiPayment.environment !== intent.environment ||
          wompiPayment.amountInCents !== intent.amountInCents || wompiPayment.currency !== 'COP' ||
          (action === 'approve') !== (wompiPayment.status === 'APPROVED') ||
          !['APPROVED', 'DECLINED', 'VOIDED', 'ERROR'].includes(wompiPayment.status) ||
          (wompiPayment.userId && wompiPayment.userId !== intent.userId) ||
          data.userId !== intent.userId || data.tenantId !== intent.tenantId || data.amount !== intent.amount) {
        throw new HttpsError('failed-precondition', 'Esta recarga requiere confirmación verificada de Wompi');
      }
      const { hash } = require('./services/wompiProtocol');
      wompiConsumptionRef = db.collection('wompi_payment_consumptions')
        .doc(hash(`${intent.environment}:${wompiPayment.transactionId}`));
      const consumption = await transaction.get(wompiConsumptionRef);
      if (consumption.exists && (consumption.data().rechargeId !== rechargeRef.id ||
          consumption.data().tenantId !== intent.tenantId || consumption.data().environment !== intent.environment ||
          consumption.data().transactionId !== wompiPayment.transactionId)) {
        throw new HttpsError('failed-precondition', 'La transacción ya fue utilizada');
      }
      if (!['pending', 'rejected', 'failed', 'expired', 'approved', 'sandbox_approved'].includes(intent.status) || data.status !== intent.status) {
        throw new HttpsError('failed-precondition', 'Estado de recarga inconsistente');
      }
      const delivered = ['approved', 'sandbox_approved'].includes(intent.status);
      const alreadyApproved = consumption.data()?.status === 'APPROVED' ||
        (delivered && intent.transactionId === wompiPayment.transactionId);
      if (alreadyApproved) return { data, newStatus: intent.status, duplicate: true };
      // A provider transaction is an attempt, not the checkout itself. Keep
      // every verified outcome; a failed attempt cannot veto later real funds.
      const attempt = { rechargeId: rechargeRef.id, tenantId: intent.tenantId,
        transactionId: wompiPayment.transactionId, environment: intent.environment,
        status: wompiPayment.status, consumedAt: admin.firestore.FieldValue.serverTimestamp() };
      if (delivered || (intent.status !== 'pending' && action !== 'approve')) {
        const extraApproval = delivered && action === 'approve';
        transaction.set(wompiConsumptionRef, { ...attempt, credited: false }, { merge: true });
        if (extraApproval) {
          // Never silently claim two paid transactions were delivered by one
          // base credit. Persist an actionable exception without auto-refund.
          transaction.update(intentRef, { reconciliationRequired: true });
          transaction.update(rechargeRef, { reconciliationRequired: true });
        }
        return { data, newStatus: intent.status, duplicate: true, reconciliationRequired: extraApproval || data.reconciliationRequired === true };
      }
      if ((await transaction.get(db.collection('balanceTransactions').doc(rechargeRef.id))).exists) {
        throw new HttpsError('failed-precondition', 'Recarga con asiento previo: requiere revisión');
      }
    }

    if (data.status !== 'pending' && !(intent && action === 'approve' && ['rejected', 'failed', 'expired'].includes(intent.status))) {
      throw new HttpsError('failed-precondition', 'La recarga ya fue procesada', { code: 'RECARGA_YA_PROCESADA' });
    }

    if (action === 'approve' && !isValidRechargeAmount(data.amount)) {
      throw invalidAmountError();
    }

    const now = admin.firestore.FieldValue.serverTimestamp();

    // Consumo del email de pago en la MISMA transacción: dos recargas nunca
    // pueden acreditarse con el mismo UID/UIDVALIDITY.
    let consumptionRef = null;
    if (paymentEmail && paymentEmail.uid != null) {
      consumptionRef = db.collection(PAYMENT_EMAIL_CONSUMPTIONS)
        .doc(`${data.tenantId || 'sin-tenant'}__${paymentEmail.uidValidity ?? 0}__${paymentEmail.uid}`);
      const consumptionSnap = await transaction.get(consumptionRef);
      if (consumptionSnap.exists) {
        throw new HttpsError('failed-precondition', 'El email de pago ya fue utilizado', { code: 'EMAIL_YA_CONSUMIDO' });
      }
    }

    // Beneficiario: auto-recarga de un reseller (resellers/{uid} existe) acredita
    // su saldo de compra; si no, el customer dueño de la recarga.
    const creditBalance = action === 'approve' && (!intent || intent.environment === 'prod');
    const resellerRef = db.collection('resellers').doc(data.userId);
    const resellerSnap = creditBalance && !intent ? await transaction.get(resellerRef) : null;
    const beneficiaryRef = creditBalance
      ? (intent ? db.collection(intent.beneficiaryCollection).doc(intent.userId)
        : (resellerSnap.exists ? resellerRef : db.collection('customers').doc(data.userId)))
      : null;
    if (intent && creditBalance) {
      if (wompiBeneficiaryRef && wompiBeneficiaryRef.path !== beneficiaryRef.path) {
        throw new HttpsError('failed-precondition', 'Beneficiario inválido');
      }
      const beneficiary = earlyBeneficiary || await transaction.get(beneficiaryRef);
      if (!beneficiary.exists || beneficiary.data().tenantId !== intent.tenantId) {
        throw new HttpsError('failed-precondition', 'Beneficiario inválido');
      }
    }

    // ── Escrituras (todas las lecturas ya se hicieron) ──
    if (consumptionRef) {
      transaction.set(consumptionRef, {
        tenantId: data.tenantId || null,
        emailUid: String(paymentEmail.uid),
        uidValidity: paymentEmail.uidValidity ?? 0,
        rechargeId: rechargeRef.id,
        userId: data.userId,
        consumedAt: now,
      });
    }

    const updateData = {
      status: action === 'approve' ? (intent?.environment === 'test' ? 'sandbox_approved' : 'approved') : 'rejected',
      processedAt: now,
      ...(!intent ? { statusNotifiedAtDelivery: { sent: {}, status: 'pending' } } : {}),
    };
    if (processedBy) updateData.processedBy = processedBy;
    if (processedByEmail) updateData.processedByEmail = processedByEmail;
    if (paymentEmail && paymentEmail.uid != null) updateData.emailUid = String(paymentEmail.uid);
    if (paymentEmail?.matchedName) updateData.paymentMatchedName = paymentEmail.matchedName;
    if (action === 'reject' && reason) updateData.rejectedReason = reason;
    if (intent) {
      updateData.provider = 'wompi';
      updateData.providerStatus = wompiPayment.status;
      updateData.transactionId = wompiPayment.transactionId;
      // Private frozen authority wins over any mutable receipt metadata.
      updateData.feeQuote = feeQuote;
      const attemptHistory = intent.transactionId && intent.transactionId !== wompiPayment.transactionId
        ? { previousPaymentAttempts: admin.firestore.FieldValue.arrayUnion({ transactionId: intent.transactionId,
          status: intent.status, providerStatus: data.providerStatus || null, processedAt: intent.processedAt || null }) } : {};
      const reconciliation = wompiPayment.verificationSource === 'administrative_provider_verification'
        ? { reconciliation: { source: 'administrative_provider_verification', method: 'provider_get',
          previousTransactionId: intent.transactionId || null, transactionId: wompiPayment.transactionId,
          verifiedAt: wompiPayment.verifiedAt } } : {};
      Object.assign(updateData, attemptHistory, reconciliation);
      transaction.update(intentRef, { status: updateData.status, transactionId: wompiPayment.transactionId, processedAt: now,
        ...attemptHistory, ...reconciliation });
      transaction.set(wompiConsumptionRef, { rechargeId: rechargeRef.id, tenantId: intent.tenantId,
        transactionId: wompiPayment.transactionId, environment: intent.environment,
        status: wompiPayment.status, credited: creditBalance, consumedAt: now }, { merge: true });
    }
    transaction.update(rechargeRef, updateData);

    if (creditBalance) {
      transaction.update(beneficiaryRef, {
        balance: admin.firestore.FieldValue.increment(data.amount),
      });
      // Ledger contable atómico (doc-id determinista por recarga → 1 máximo).
      transaction.set(db.collection('balanceTransactions').doc(rechargeRef.id), {
        customerId: data.userId,
        amount: data.amount,
        ...(intent ? { provider: 'wompi', feeQuote } : {}),
        type: 'recharge',
        description: 'Recarga aprobada',
        rechargeId: rechargeRef.id,
        tenantId: data.tenantId || null,
        processedBy: processedBy || null,
        createdAt: new Date().toISOString(),
      });
    }

    if (!intent || wompiLock?.data()?.rechargeId === rechargeRef.id) transaction.delete(db.collection('recharge_locks').doc(data.userId));

    return { data, newStatus: updateData.status, beneficiaryPath: beneficiaryRef ? beneficiaryRef.path : null };
  });
}

async function createRechargeRequest(data, context) {
  if (!context.auth) {
    log.warn('Unauthenticated recharge request attempt');
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const { amount, customerName, customerPhone, transferProof, tenantId: payloadTenantId, idempotencyKey } = data || {};
  const userId = context.auth.uid;

  const childLog = log.child({ userId, amount, customerName, operation: 'createRechargeRequest' });
  setUserContext(userId);

  const parsedAmount = parseRechargeAmount(amount);
  if (parsedAmount === null || parsedAmount < RECHARGE_MIN || parsedAmount > RECHARGE_MAX) {
    childLog.warn({ amount }, 'Invalid recharge amount');
    throw invalidAmountError();
  }

  let rechargeTenantId = null;
  let resellerId = null;
  let docPhone = '';

  try {
    const customerDoc = await db.collection('customers').doc(userId).get();
    if (customerDoc.exists) {
      const data = customerDoc.data();
      rechargeTenantId = data.tenantId || null;
      if (data.createdBy) resellerId = data.createdBy;
      if (typeof data.phone === 'string') docPhone = data.phone.trim();
    }
  } catch { /* Optional contact lookup; authority is checked separately below. */ }

  const phone = (typeof customerPhone === 'string' ? customerPhone : '').trim() || docPhone;

  if (typeof customerName !== 'string' || !customerName.trim() || customerName.length > 200) {
    childLog.warn('Missing customer name');
    throw new HttpsError('invalid-argument', 'Monto, nombre y teléfono son requeridos');
  }

  if (!phone) {
    childLog.warn('Missing phone in payload and customer doc');
    throw new HttpsError('invalid-argument', 'El teléfono es requerido', { code: 'TELEFONO_REQUERIDO' });
  }

  // Membership is assigned by bootstrap, never by a payment request. Privileged
  // accounts use current server claims; ordinary customers use server-only users.
  const identity = await getUserRole(userId);
  // Exemptions use current Admin Auth, never caller-supplied/stale role fields.
  requireVerifiedClient({ auth: { ...context.auth, token: { ...context.auth.token, role: identity.role } } });
  rechargeTenantId = ['reseller', 'admin', 'superadmin'].includes(identity.role)
    ? identity.tenantId : await requireCustomerTenant(userId);
  const payloadTenant = typeof payloadTenantId === 'string' ? payloadTenantId.trim() : '';
  assertTenantScope(context, rechargeTenantId, payloadTenant || undefined);

  if (!rechargeTenantId) {
    childLog.warn('Tenant could not be resolved from customer doc nor payload');
    throw new HttpsError(
      'failed-precondition',
      'No se pudo determinar la tienda de tu cuenta. Contactá con soporte.',
      { code: 'TENANT_NO_RESUELTO' }
    );
  }

  const tenantSnap = await db.collection('tenants').doc(rechargeTenantId).get().catch(() => null);
  if (!tenantSnap || !tenantSnap.exists) {
    childLog.warn({ tenantId: rechargeTenantId }, 'Resolved tenant does not exist');
    throw new HttpsError('invalid-argument', 'La tienda indicada no existe.', { code: 'TENANT_INVALIDO' });
  }

  if (!resellerId) {
    if (['reseller', 'admin', 'superadmin'].includes(identity.role)) resellerId = userId;
  }

  setTenantContext(rechargeTenantId);
  childLog.info({ tenantId: rechargeTenantId }, 'Tenant ID resolved for recharge');

  // ── Dedupe (L1): prevención de recargas duplicadas — doble submit, retorno
  // al sitio y replay de API. Dos mecanismos complementarios:
  //   1. CUALQUIER pending del uid bloquea (sin ventana de edad — un pending
  //      viejo debe seguir VISIBLE para el usuario, no silenciosamente salteado).
  //   2. idempotencyKey opcional → doc-id determinístico `${uid}__${key}` con
  //      get-before-write en la misma transacción (replay devuelve el doc
  //      existente). Un lock doc por uid (`recharge_locks/{uid}`) serializa
  //      creates paralelos SIN key: el conflicto de transacción sobre un doc
  //      determinístico garantiza ≤1 doc nuevo por corrida.
  // No se reutiliza withIdempotency (colección aparte, TTL 24h, espera de
  // 30s y errores crudos en inglés): su forma pelea con el pending-lookup y
  // con el contrato de errores en español; el key vivo en el propio doc es
  // la fuente de verdad única.
  const rawIdempotencyKey = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
  if (rawIdempotencyKey) {
    const keyValidation = validateIdempotencyKey(rawIdempotencyKey);
    if (!keyValidation.valid) {
      childLog.warn('Invalid idempotency key');
      throw new HttpsError('invalid-argument', 'La clave de idempotencia es inválida', { code: 'IDEMPOTENCIA_INVALIDA' });
    }
  }

  const pendingSnap = await db.collection('recharges')
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();
  const pendingDoc = pendingSnap.docs.find((doc) => doc.data().status === 'pending');
  if (pendingDoc) {
    childLog.info({ rechargeId: pendingDoc.id }, 'Blocked: user already has a pending recharge');
    const notification = await attemptNotification(() => notifyNewRechargeOnce(pendingDoc.id));
    return { ...pendingRechargeResponse(pendingDoc.id, pendingDoc.data()),
      ...(notification.status ? { notification } : {}) };
  }

  const lockRef = db.collection('recharge_locks').doc(userId);
  const keyedRef = rawIdempotencyKey ? db.collection('recharges').doc(`${userId}__${rawIdempotencyKey}`) : null;

  const created = await runRechargeTransaction(async (transaction) => {
    const currentTenant = ['reseller', 'admin', 'superadmin'].includes(identity.role)
      ? identity.tenantId : await requireCustomerTenant(userId, transaction);
    if (currentTenant !== rechargeTenantId) {
      throw new HttpsError('permission-denied', 'La tienda no corresponde a tu cuenta');
    }
    if (keyedRef) {
      const existing = await transaction.get(keyedRef);
      if (existing.exists) {
        childLog.info({ rechargeId: existing.id }, 'Idempotency key replay: returning existing recharge');
        return pendingRechargeResponse(existing.id, existing.data());
      }
    }

    const lockSnap = await transaction.get(lockRef);
    if (lockSnap.exists) {
      const lockRechargeId = lockSnap.data().rechargeId;
      if (lockRechargeId) {
        const lockedDoc = await transaction.get(db.collection('recharges').doc(lockRechargeId));
        if (lockedDoc.exists && lockedDoc.data().status === 'pending') {
          childLog.info({ rechargeId: lockedDoc.id }, 'Lock points to a pending recharge: blocking create');
          return pendingRechargeResponse(lockedDoc.id, lockedDoc.data());
        }
      }
    }

    const newRef = keyedRef || db.collection('recharges').doc();
    transaction.set(newRef, {
      userId,
      resellerId,
      customerName,
      customerPhone: phone,
      amount: parsedAmount,
      tenantId: rechargeTenantId,
      transferProof: transferProof || null,
      status: 'pending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(rawIdempotencyKey ? { idempotencyKey: rawIdempotencyKey } : {}),
    });
    transaction.set(lockRef, {
      rechargeId: newRef.id,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { alreadyPending: false, success: true, rechargeId: newRef.id };
  });

  childLog.info({ rechargeId: created.rechargeId }, 'Recharge request created');
  const notification = await attemptNotification(() => notifyNewRechargeOnce(created.rechargeId));
  const response = created.alreadyPending ? created : { success: true, rechargeId: created.rechargeId };
  return { ...response, ...(notification.status ? { notification } : {}) };
}

// Request-driven delivery recovery. Financial writes never depend on providers.
async function notifyRechargeStatus(rechargeRef) {
  return deliverNotification(rechargeRef, 'statusNotifiedAt',
    d => ['approved', 'rejected'].includes(d.status) && d.provider !== 'wompi' && !rechargeRef.id.startsWith('wompi_'),
    async d => {
      const customer = await db.collection('customers').doc(d.userId).get();
      const tenantId = d.tenantId || customer.data()?.tenantId;
      if (!tenantId) throw new Error('Notification tenant unavailable');
      const approved = d.status === 'approved';
      const title = approved ? '✅ Aprobada' : '❌ Rechazada';
      const channels = {
        ...(d.processedBy ? { inapp: async () => {
          await db.collection('notifications').doc(`recharge_${rechargeRef.id}`).set({
            userId: d.userId, type: 'recharge_status', title,
            message: `Tu recarga de $${d.amount.toLocaleString()} COP ha sido ${title.toLowerCase()}.`,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          return true;
        } } : {}),
        telegram: () => sendTelegramAdminNotification(tenantId,
          d.emailUid && !d.processedBy
            ? `✅ <b>Recarga Aprobada Automáticamente</b>\n\n👤 <b>Cliente:</b> ${d.customerName || 'N/A'}\n💵 <b>Monto:</b> $${d.amount.toLocaleString('es-CO')} COP\n📧 <b>Email detectado:</b> ${d.paymentMatchedName || ''}`
            : `${approved ? '✅' : '❌'} <b>Recarga ${approved ? 'Aprobada' : 'Rechazada'}</b>\n\n👤 <b>Cliente:</b> ${d.customerName || 'N/A'}\n📞 <b>Teléfono:</b> ${d.customerPhone || '—'}\n💵 <b>Monto:</b> $${d.amount.toLocaleString('es-CO')} COP\n🆔 <b>ID:</b> ${rechargeRef.id}\n👤 <b>Procesado por:</b> ${d.processedByEmail || 'Admin'}${!approved && d.rejectedReason ? `\n📝 <b>Motivo:</b> ${d.rejectedReason}` : ''}`),
      };
      if (customer.data()?.email) channels.email = () => sendEmail(tenantId, customer.data().email,
        approved ? 'Recarga Aprobada' : 'Recarga Rechazada',
        approved ? buildRechargeApprovedEmail({ amount: d.amount, newBalance: customer.data().balance || 0 })
          : buildRechargeRejectedEmail({ amount: d.amount, reason: d.rejectedReason || '' }));
      return channels;
    });
}

async function processRecharge(data, context) {
  if (!context.auth) {
    log.warn('Unauthenticated process recharge attempt');
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const { role, tenantId: userTenantId } = await getUserRole(context.auth.uid);
  const uid = context.auth.uid;

  const childLog = log.child({ uid, role, tenantId: userTenantId, operation: 'processRecharge' });
  setTenantContext(userTenantId);
  setUserContext(uid);

  if (role !== 'superadmin' && role !== 'admin') {
    childLog.warn('Non-admin attempted to process recharge');
    throw new HttpsError('permission-denied', 'No tiene permisos de admin');
  }

  const { rechargeId, action, reason } = data;

  if (!rechargeId || !action) {
    childLog.warn('Missing required parameters');
    throw new HttpsError('invalid-argument', 'rechargeId y action son requeridos');
  }

  if (action !== 'approve' && action !== 'reject') {
    childLog.warn({ action }, 'Invalid recharge action');
    throw new HttpsError('invalid-argument', 'Acción no válida', { code: 'ACCION_INVALIDA' });
  }

  const rechargeRef = db.collection('recharges').doc(rechargeId);
  const rechargeDoc = await rechargeRef.get();

  if (!rechargeDoc.exists) {
    childLog.warn('Recharge not found');
    throw new HttpsError('not-found', 'Recarga no encontrada');
  }

  const rechargeData = rechargeDoc.data();

  // Tenant gate: manda el tenant de la recarga (lo fijó createRechargeRequest
  // con el doc del customer como verdad de servidor); fallback al doc del
  // customer sólo para docs legacy sin tenantId.
  if (role !== 'superadmin') {
    let rechargeTenant = rechargeData.tenantId || null;
    if (!rechargeTenant) {
      const customerSnap = await db.collection('customers').doc(rechargeData.userId).get();
      rechargeTenant = customerSnap.exists ? customerSnap.data().tenantId || null : null;
    }
    if (!rechargeTenant || userTenantId !== rechargeTenant) {
      childLog.warn({ rechargeTenantId: rechargeData.tenantId, userTenantId }, 'Tenant mismatch for recharge');
      throw new HttpsError('permission-denied', 'No tiene acceso a esta recarga');
    }
  }

  if (action === 'approve' && !isValidRechargeAmount(rechargeData.amount)) {
    childLog.warn({ rechargeId, amount: rechargeData.amount }, 'Recharge amount out of bounds, approval blocked');
    throw invalidAmountError();
  }

  const newStatus = action === 'approve' ? 'approved' : 'rejected';
  childLog.info({ rechargeId, action, newStatus }, 'Processing recharge');

  // P0-1: guard 'pending' + transición + acreditación + ledger en UNA
  // transacción. Segunda aprobación (replay, doble click, concurrente) →
  // RECARGA_YA_PROCESADA sin tocar saldo.
  let settled;
  try {
    settled = await settleRechargeTransaction({
      rechargeRef,
      action,
      processedBy: uid,
      processedByEmail: context.auth.token?.email || null,
      reason: action === 'reject' ? reason : null,
      authorize: async (current, tx) => {
        if (role === 'superadmin') return;
        const tenant = current.tenantId || (await tx.get(db.collection('customers').doc(current.userId))).data()?.tenantId;
        if (!tenant || tenant !== userTenantId) throw new HttpsError('permission-denied', 'No tiene acceso a esta recarga');
      },
    });
  } catch (error) {
    if (error.details?.code === 'RECARGA_YA_PROCESADA') {
      const current = (await rechargeRef.get()).data();
      if (current?.status === newStatus && current.statusNotifiedAtDelivery) {
        await attemptNotification(() => notifyRechargeStatus(rechargeRef));
      }
    }
    throw error;
  }
  childLog.info(
    { rechargeId, newStatus: settled.newStatus, beneficiary: settled.beneficiaryPath },
    'Recharge settled transactionally'
  );

  if (action === 'approve') {
    childLog.info({ userId: rechargeData.userId, amount: rechargeData.amount }, 'Balance updated for approved recharge');
  }

  await attemptNotification(() => notifyRechargeStatus(rechargeRef));

  childLog.info({ rechargeId, newStatus }, 'Recharge processed successfully');
  return { success: true, status: newStatus };
}

async function checkRechargePayment(data, context) {
  if (!context.auth) {
    log.warn('Unauthenticated check recharge payment attempt');
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const { rechargeId } = data;
  const uid = context.auth.uid;

  const childLog = log.child({ uid, rechargeId, operation: 'checkRechargePayment' });
  setUserContext(uid);

  if (!rechargeId) {
    childLog.warn('Missing rechargeId parameter');
    throw new HttpsError('invalid-argument', 'rechargeId es requerido');
  }

  const rechargeRef = db.collection('recharges').doc(rechargeId);
  const rechargeDoc = await rechargeRef.get();

  if (!rechargeDoc.exists) {
    childLog.warn('Recharge not found');
    return { found: false, processed: false, status: null, message: 'Recarga no encontrada' };
  }

  const rechargeData = rechargeDoc.data();

  const isOwner = rechargeData.userId === uid || rechargeData.resellerId === uid;
  if (!isOwner) {
    const { role, tenantId: callerTenantId } = await getUserRole(uid);
    const isAdminOfTenant = role === 'admin' && !!callerTenantId && callerTenantId === rechargeData.tenantId;
    if (role !== 'superadmin' && !isAdminOfTenant) {
      childLog.warn({ rechargeId, uid }, 'Unauthorized recharge poll');
      throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
    }
  }

  childLog.info({ status: rechargeData.status }, 'Checking recharge payment');

  if (rechargeData.status !== 'pending') {
    if (rechargeData.statusNotifiedAtDelivery) await attemptNotification(() => notifyRechargeStatus(rechargeRef));
    return {
      found: true,
      processed: true,
      status: rechargeData.status,
      message: rechargeData.status === 'approved'
        ? 'Pago confirmado. Saldo actualizado.'
        : 'La recarga fue rechazada.'
    };
  }

  // Never send Wompi payments through the email/QR verifier, including when a
  // client altered the public recharge's provider field under legacy rules.
  if (rechargeData.provider === 'wompi' || rechargeId.startsWith('wompi_') ||
      (await db.collection('wompi_intents').doc(rechargeId).get()).exists) {
    return { found: true, processed: false, status: 'pending', message: 'Esperando confirmación de Wompi.' };
  }

  const tenantId = rechargeData.tenantId;
  if (tenantId) {
    childLog.info({ tenantId }, 'Checking IMAP for payment confirmation');
    setTenantContext(tenantId);
    try {
      const configDoc = await db.collection('tenants').doc(tenantId)
        .collection('secrets').doc('emailConfigPayments').get();
      
      if (configDoc.exists) {
        // P0-2 fail-closed: sin lista de remitentes configurada NO se
        // auto-aprueba NADA (un email forjado al buzón no puede aprobar saldo).
        // Requisito de configuración nuevo: allowedSenders en
        // tenants/{tenantId}/secrets/emailConfigPayments.
        const allowedSenders = configDoc.data().allowedSenders;
        if (!Array.isArray(allowedSenders) || allowedSenders.length === 0) {
          childLog.warn(
            { tenantId, doc: 'tenants/' + tenantId + '/secrets/emailConfigPayments' },
            'allowedSenders missing — IMAP auto-approve disabled (fail-closed)'
          );
          return {
            found: true,
            processed: false,
            status: 'pending',
            message: 'Recarga pendiente de aprobación.',
          };
        }

        let client = null;
        try {
          childLog.info('Getting IMAP connection from pool');
          client = await imapPool.getConnection(tenantId, 'emailConfigPayments');
          const lock = await client.getMailboxLock('INBOX');
          try {
            const since = new Date(Date.now() - 30 * 60 * 1000);
            const messages = await client.search({ since });
            const uidValidity = client.mailbox?.uidValidity ?? 0;
            
            childLog.info({ messageCount: messages.length }, 'Emails found in IMAP search');

            for (const emailUid of messages.slice(-10)) {
              const msg = await client.fetchOne(emailUid, { source: true });
              if (!msg?.source?.toString()) continue;
              
              const source = msg.source.toString();

              // P0-2: el remitente debe estar en la allowlist del tenant.
              // El cuerpo del email es controlable por el atacante; el From no.
              const fromAddress = parseFromAddress(source);
              if (!isSenderAllowed(fromAddress, allowedSenders)) {
                childLog.info({ emailUid, fromAddress }, 'Payment email from unlisted sender ignored');
                continue;
              }

              const body = extractEmailBody(source);
              const result = matchPayment(body, rechargeData.customerName || '', rechargeData.amount || 0);
              
              if (result && result.nameOk && result.amountOk) {
                if (!isValidRechargeAmount(rechargeData.amount)) {
                  childLog.warn({ rechargeId, amount: rechargeData.amount }, 'Recharge amount out of bounds, skipping IMAP auto-approve');
                  continue;
                }

                childLog.info({ emailUid: emailUid, matchedName: result.matchedName, emailAmount: result.emailAmount }, 'Payment matched in email');

                // P0-1+P0-2: guard 'pending' + consumo del UID + acreditación +
                // ledger en UNA transacción (misma máquina que processRecharge).
                let settled;
                try {
                  settled = await settleRechargeTransaction({
                    rechargeRef,
                    action: 'approve',
                    processedBy: null,
                    paymentEmail: { uid: emailUid, uidValidity, matchedName: result.matchedName },
                  });
                } catch (settleErr) {
                  const settleCode = settleErr instanceof HttpsError ? settleErr.details?.code : null;
                  if (settleCode === 'EMAIL_YA_CONSUMIDO') {
                    childLog.info({ emailUid }, 'Payment email UID already consumed by another recharge — skipping');
                    continue;
                  }
                  if (settleCode === 'RECARGA_YA_PROCESADA') {
                    const freshSnap = await rechargeRef.get();
                    const freshStatus = freshSnap.exists ? freshSnap.data().status : 'pending';
                    childLog.info({ status: freshStatus }, 'Recharge processed concurrently during IMAP scan');
                    return {
                      found: true,
                      processed: true,
                      status: freshStatus,
                      message: freshStatus === 'approved'
                        ? 'Pago confirmado. Saldo actualizado.'
                        : 'La recarga fue rechazada.',
                    };
                  }
                  throw settleErr;
                }

                await attemptNotification(() => notifyRechargeStatus(rechargeRef));

                childLog.info({ rechargeId, newStatus: settled.newStatus, beneficiary: settled.beneficiaryPath }, 'Recharge auto-approved via IMAP');

                return {
                  found: true,
                  processed: true,
                  status: 'approved',
                  message: 'Pago confirmado. Saldo actualizado.',
                };
              }
            }
          } finally {
            lock.release();
          }
        } finally {
          if (client) {
            imapPool.releaseConnection(tenantId, client);
            childLog.debug('IMAP connection released');
          }
        }
      } else {
        // Tenant sin buzón de pagos configurado. No es error del poll: la
        // recarga queda pending y el front reintenta.
        childLog.info(
          { tenantId, doc: `tenants/${tenantId}/secrets/emailConfigPayments` },
          'Configuración de correo no encontrada para esta tienda'
        );
      }
    } catch (err) {
      childLog.error({ err: err }, 'Error verifying payment via IMAP');
    }
  }

  childLog.info('No payment found, recharge remains pending');
  return {
    found: true,
    processed: false,
    status: 'pending',
    message: 'Recarga pendiente de aprobación.'
  };
}

async function getRechargeHistory(data, context) {
  if (!context.auth) {
    log.warn('Unauthenticated get recharge history attempt');
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const { role } = await getUserRole(context.auth.uid);
  const uid = context.auth.uid;

  const childLog = log.child({ uid, role, operation: 'getRechargeHistory' });
  setUserContext(uid);

  const mapDoc = (doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      userId: d.userId || '',
      customerName: d.customerName || '',
      customerPhone: d.customerPhone || '',
      amount: d.amount || 0,
      status: d.status || 'pending',
      tenantId: d.tenantId || '',
      transferProof: d.transferProof || null,
      processedAt: toIsoTimestamp(d.processedAt),
      createdAt: toIsoTimestamp(d.createdAt),
      rejectedReason: d.rejectedReason || null,
      emailUid: d.emailUid || null,
      resellerId: d.resellerId || null,
      provider: d.provider || 'qr',
      environment: d.environment || null,
      ...(d.provider === 'wompi' && d.reconciliationRequired === true ? { reconciliationRequired: true } : {}),
      ...(d.provider === 'wompi' && d.feeQuote ? { feeQuote: d.feeQuote } : {}),
    };
  };

  let recharges = [];

  if (role === 'customer') {
    const snap = await db.collection('recharges')
      .where('userId', '==', uid)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    recharges = snap.docs.map(mapDoc);
  } else {
    const [snapReseller, snapOwn] = await Promise.all([
      db.collection('recharges')
        .where('resellerId', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get(),
      db.collection('recharges')
        .where('userId', '==', uid)
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get(),
    ]);

    const seen = new Set();
    recharges = [...snapReseller.docs.map(mapDoc), ...snapOwn.docs.map(mapDoc)]
      .filter(r => {
        if (seen.has(r.id)) return false;
        seen.add(r.id);
        return true;
      })
      .sort((a, b) => {
        if (!a.createdAt) return 1;
        if (!b.createdAt) return -1;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .slice(0, 50);
  }

  childLog.info({ count: recharges.length }, 'Recharge history retrieved');
  return { success: true, recharges };
}

module.exports = { createRechargeRequest, processRecharge, checkRechargePayment, getRechargeHistory,
  settleRechargeTransaction, isValidRechargeAmount, parseRechargeAmount };
