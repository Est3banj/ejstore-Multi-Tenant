const { admin, db } = require('./config');
const { HttpsError } = require('./services/httpsError');
const { sendTelegramAdminNotification } = require('./telegram');
const { getUserRole } = require('./auth');
const { createHash } = require('crypto');
const { requireCustomerTenant } = require('./services/customerMembership');
const { deliverNotification, attemptNotification } = require('./services/notificationDelivery');

function parseStrictInteger(value) {
  const asString = typeof value === 'string' ? value.trim() : String(value);
  if (!/^-?\d+$/.test(asString)) return null;
  const parsed = Number(asString);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function runBalanceTransaction(callback) {
  return db.runTransaction(async tx => {
    try {
      return await callback(tx);
    } catch (error) {
      // Emulator 1.20.4 can invalidate a contending transaction during a read
      // with INVALID_ARGUMENT rather than ABORTED. The SDK only retries code 3
      // for "transaction has expired". Normalize this exact emulator response
      // inside the callback so the SDK rolls back and uses its bounded retries.
      // Never retry a whole handler (which could have committed/notified).
      if (process.env.FIRESTORE_EMULATOR_HOST && error.code === 3 &&
          error.details === 'Transaction is invalid or closed.') {
        throw Object.assign(new Error('Emulator aborted transaction', { cause: error }), { code: 10 });
      }
      throw error;
    }
  });
}

async function loadCustomerBalance(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const authorize = async tenantId => {
    // Re-read Admin Auth, including on every Firestore transaction attempt.
    const actor = await admin.auth().getUser(context.auth.uid);
    const claims = actor.customClaims || {};
    if (actor.disabled || !['admin', 'superadmin'].includes(claims.role) ||
        (claims.role === 'admin' && (!claims.tenantId || (tenantId && claims.tenantId !== tenantId)))) {
      throw new HttpsError('permission-denied', 'No tiene acceso a este cliente');
    }
    return actor;
  };
  await authorize();
  const { customerId, amount, requestId, tenantId: requestedTenant } = data || {};

  if (!customerId || !amount) {
    throw new HttpsError('invalid-argument', 'customerId y amount son requeridos');
  }

  const parsedAmount = ['string', 'number'].includes(typeof amount) ? parseStrictInteger(amount) : null;
  if (parsedAmount === null) {
    throw new HttpsError('invalid-argument', 'Monto inválido; debe ser un número entero', { code: 'MONTO_INVALIDO' });
  }
  if (parsedAmount < 1000) {
    throw new HttpsError('invalid-argument', 'El monto mínimo es $1,000 COP', { code: 'MONTO_INVALIDO' });
  }
  if (typeof customerId !== 'string' || customerId.length > 128 || customerId.includes('/')) {
    throw new HttpsError('invalid-argument', 'Cliente inválido');
  }
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestId)) {
    throw new HttpsError('invalid-argument', 'requestId estable es requerido');
  }
  const customerRef = db.collection('customers').doc(customerId);
  const tenantId = await requireCustomerTenant(customerId);
  await authorize(tenantId);
  if (requestedTenant !== undefined && requestedTenant !== tenantId) {
    throw new HttpsError('permission-denied', 'Tenant no autorizado', { code: 'TENANT_INVALIDO' });
  }
  // Actor + key defines one operation forever (no TTL release after a credit).
  // Target/tenant/amount are compared, not hashed into separate credit identities.
  const id = 'admin_load_' + createHash('sha256').update(JSON.stringify([context.auth.uid, requestId])).digest('hex');
  const ledgerRef = db.collection('balanceTransactions').doc(id);
  const result = await runBalanceTransaction(async tx => {
    const currentTenant = await requireCustomerTenant(customerId, tx);
    const customer = (await tx.get(customerRef)).data();
    const previous = await tx.get(ledgerRef);
    const actor = await authorize(currentTenant);
    if (currentTenant !== tenantId) throw new HttpsError('permission-denied', 'La membresía cambió');
    if (previous.exists) {
      const saved = previous.data();
      if (saved.resellerId !== undefined || (saved.operation !== undefined && saved.operation !== 'customer_credit') ||
          saved.type !== 'admin_load' || saved.customerId !== customerId || saved.tenantId !== currentTenant || saved.amount !== parsedAmount || saved.processedBy !== context.auth.uid) {
        throw new HttpsError('already-exists', 'requestId ya utilizado con otros datos', { code: 'IDEMPOTENCY_CONFLICT' });
      }
      return saved.result;
    }
    const balance = customer.balance ?? 0;
    const newBalance = balance + parsedAmount;
    // Whole-peso inputs, no silent truncation or new business cap. Preserve an
    // existing fractional balance, rejecting overflow/precision loss or corruption.
    if (typeof balance !== 'number' || !Number.isFinite(balance) || balance < 0 ||
        !Number.isFinite(newBalance) || newBalance > Number.MAX_SAFE_INTEGER) {
      throw new HttpsError('failed-precondition', 'Saldo inválido o fuera de rango', { code: 'SALDO_INVALIDO' });
    }
    // Preserve the existing numeric balance without inventing a fractional-money
    // rounding policy. Reverse addition tolerates only binary noise (< 1e-9 COP),
    // rejecting a large load that would erase an existing fractional balance.
    if (Math.abs((newBalance - parsedAmount) - balance) > 1e-9) {
      throw new HttpsError('failed-precondition', 'Saldo inválido o fuera de rango', { code: 'SALDO_INVALIDO' });
    }
    const now = new Date().toISOString();
    const response = { success: true, newAmount: parsedAmount, newBalance, transactionId: id };
    tx.update(customerRef, { balance: newBalance, updatedAt: now });
    tx.create(ledgerRef, {
      customerId, tenantId: currentTenant, amount: parsedAmount, currency: 'COP', type: 'admin_load', operation: 'customer_credit',
      processedBy: context.auth.uid, adminEmail: actor.email || null, requestId,
      customerName: `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || customer.email || 'Desconocido',
      customerPhone: customer.phone || '—',
      balanceBefore: balance, balanceAfter: newBalance, createdAt: now, result: response,
      notifiedAtDelivery: { status: 'pending', sent: {} },
    });
    return response;
  });
  const html = value => String(value).replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
  await attemptNotification(() => deliverNotification(ledgerRef, 'notifiedAt', () => true, saved => ({
    telegram: () => sendTelegramAdminNotification(saved.tenantId,
      `💵 <b>Carga de Saldo</b>\n\n👤 <b>Cliente:</b> ${html(saved.customerName)}\n📞 <b>Teléfono:</b> ${html(saved.customerPhone)}\n🆔 <b>ID:</b> ${html(saved.customerId)}\n💰 <b>Monto:</b> $${saved.amount.toLocaleString('es-CO')} COP\n💳 <b>Nuevo saldo:</b> $${saved.balanceAfter.toLocaleString('es-CO')} COP\n👤 <b>Cargado por:</b> ${html(saved.adminEmail || 'Admin')}\n🕐 <b>Fecha:</b> ${new Date(saved.createdAt).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`),
  })));
  return result;
}

async function createReseller(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const { role, tenantId: adminTenantId } = await getUserRole(context.auth.uid);
  if (role !== 'superadmin' && role !== 'admin') {
    throw new HttpsError('permission-denied', 'No tiene permisos de admin');
  }

  const { email, password, name, phone, commissionPercent } = data;

  if (!email || !password || !name) {
    throw new HttpsError('invalid-argument', 'email, password y name son requeridos');
  }

  if (typeof password !== 'string' || password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    throw new HttpsError('invalid-argument', 'La contraseña debe tener mínimo 8 caracteres con letras y números', { code: 'PASSWORD_DEBIL' });
  }

  if (commissionPercent !== undefined && commissionPercent !== null && commissionPercent !== '') {
    const commission = typeof commissionPercent === 'number' ? commissionPercent : Number(commissionPercent);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
      throw new HttpsError('invalid-argument', 'La comisión debe estar entre 0 y 100', { code: 'COMISION_INVALIDA' });
    }
  }

  try {
    const userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: name,
    });

    await admin.auth().setCustomUserClaims(userRecord.uid, {
      tenantId: adminTenantId,
      role: 'reseller',
      parentTenantId: adminTenantId,
    });

    const now = new Date().toISOString();
    await db.collection('resellers').doc(userRecord.uid).set({
      uid: userRecord.uid,
      tenantId: adminTenantId,
      email,
      name,
      phone: phone || '',
      balance: 0,
      commissionPercent: commissionPercent || 0,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    await db.collection('users').doc(userRecord.uid).set({
      email,
      tenantId: adminTenantId,
      role: 'reseller',
      createdAt: now,
    });

    return {
      success: true,
      uid: userRecord.uid,
      email,
      message: `Subdistribuidor ${name} creado exitosamente`,
    };
  } catch (error) {
    console.error('Error creating reseller:', error);
    if (error.code === 'auth/email-already-exists') {
      throw new HttpsError('already-exists', 'El email ya está registrado');
    }
    throw new HttpsError('internal', 'Error al crear subdistribuidor');
  }
}

// TEMPORAL: eliminar distribuidor por email para recrearlo.
// P0-4: retiro del registry (EXCLUDED_ROUTES → 404) por no tener consumidores;
// además el handler queda acotado como defensa en profundidad por si se remonta:
//   - destino debe ser rol 'reseller' (ni admin/superadmin/customer)
//   - tenant del destino debe coincidir con el del caller (salvo superadmin)
//   - borrado en secuencia docs → Auth: un fallo parcial deja Auth intacto
//     (reintentable e idempotente) o al reseller sin docs (fail-closed).
async function adminDeleteResellerByEmail(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }
  const { role, tenantId: callerTenantId } = await getUserRole(context.auth.uid);
  if (role !== 'superadmin' && role !== 'admin') {
    throw new HttpsError('permission-denied', 'No tiene permisos de admin');
  }
  const { email } = data;
  if (!email) {
    throw new HttpsError('invalid-argument', 'Email requerido');
  }

  let user;
  try {
    user = await admin.auth().getUserByEmail(email);
  } catch {
    throw new HttpsError('not-found', 'Usuario no encontrado');
  }
  const uid = user.uid;
  const claims = user.customClaims || {};

  const usersDoc = await db.collection('users').doc(uid).get();
  const usersData = usersDoc.exists ? usersDoc.data() : {};
  const resellersDoc = await db.collection('resellers').doc(uid).get();
  const resellersData = resellersDoc.exists ? resellersDoc.data() : {};

  const targetRole = claims.role || usersData.role || null;
  if (targetRole !== 'reseller') {
    throw new HttpsError('permission-denied', 'El destino no es un subdistribuidor', { code: 'DESTINO_NO_RESELLER' });
  }

  if (role !== 'superadmin') {
    const targetTenant = claims.tenantId || resellersData.tenantId || usersData.tenantId || null;
    if (!targetTenant || targetTenant !== callerTenantId) {
      throw new HttpsError('permission-denied', 'No tiene acceso a este subdistribuidor', { code: 'TENANT_DESTINO_NO_COINCIDE' });
    }
  }

  try {
    await db.collection('resellers').doc(uid).delete();
    await db.collection('users').doc(uid).delete();
    await admin.auth().deleteUser(uid);
  } catch (e) {
    console.error('Error deleting reseller:', e);
    throw new HttpsError('internal', 'No se pudo completar la eliminación; revisá el estado antes de reintentar', { code: 'ELIMINACION_INCOMPLETA' });
  }

  return { success: true, message: `Distribuidor ${email} eliminado` };
}

async function loadResellerBalance(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const authorize = async tenantId => {
    const actor = await admin.auth().getUser(context.auth.uid);
    const claims = actor.customClaims || {};
    if (actor.disabled || !['admin', 'superadmin'].includes(claims.role) ||
        (claims.role === 'admin' && (!claims.tenantId || (tenantId && claims.tenantId !== tenantId)))) {
      throw new HttpsError('permission-denied', 'No tiene acceso a este subdistribuidor');
    }
    return actor;
  };
  await authorize();
  const { resellerId, amount, requestId, tenantId: requestedTenant } = data || {};

  if (!resellerId || !amount) {
    throw new HttpsError('invalid-argument', 'resellerId y amount son requeridos');
  }

  const parsedAmount = ['string', 'number'].includes(typeof amount) ? parseStrictInteger(amount) : null;
  if (parsedAmount === null) {
    throw new HttpsError('invalid-argument', 'Monto inválido; debe ser un número entero', { code: 'MONTO_INVALIDO' });
  }
  if (parsedAmount < 1000) {
    throw new HttpsError('invalid-argument', 'El monto mínimo es $1,000 COP', { code: 'MONTO_INVALIDO' });
  }

  if (typeof resellerId !== 'string' || !resellerId.trim() || resellerId.length > 128 || resellerId.includes('/')) {
    throw new HttpsError('invalid-argument', 'Subdistribuidor inválido');
  }
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestId)) {
    throw new HttpsError('invalid-argument', 'requestId estable es requerido');
  }
  const resellerRef = db.collection('resellers').doc(resellerId);
  const userRef = db.collection('users').doc(resellerId);
  const requireTarget = async tx => {
    const identity = await admin.auth().getUser(resellerId).catch(error => {
      if (error.code === 'auth/user-not-found') throw new HttpsError('failed-precondition', 'Membresía pendiente', { code: 'MEMBRESIA_PENDIENTE' });
      throw error;
    });
    const claims = identity.customClaims || {};
    const record = tx ? await tx.get(userRef) : await userRef.get();
    const profile = tx ? await tx.get(resellerRef) : await resellerRef.get();
    const user = record.data() || {};
    const reseller = profile.data() || {};
    // createReseller owns Auth claims + users registry. A reseller profile alone
    // (including a historical/self-written one) never establishes membership.
    if (identity.disabled || claims.role !== 'reseller' || typeof claims.tenantId !== 'string' ||
        !claims.tenantId.trim() || (claims.parentTenantId !== undefined && claims.parentTenantId !== claims.tenantId) ||
        user.role !== 'reseller' || user.tenantId !== claims.tenantId || !profile.exists ||
        reseller.tenantId !== claims.tenantId || (reseller.uid !== undefined && reseller.uid !== resellerId)) {
      throw new HttpsError('failed-precondition', 'Membresía pendiente', { code: 'MEMBRESIA_PENDIENTE' });
    }
    return { tenantId: claims.tenantId, reseller };
  };
  const { tenantId } = await requireTarget();
  await authorize(tenantId);
  if (requestedTenant !== undefined && requestedTenant !== tenantId) {
    throw new HttpsError('permission-denied', 'Tenant no autorizado', { code: 'TENANT_INVALIDO' });
  }
  // Shared permanent namespace with customer loads: changing endpoint is a
  // semantic conflict, not a way to spend the same actor/request identity twice.
  const id = 'admin_load_' + createHash('sha256').update(JSON.stringify([context.auth.uid, requestId])).digest('hex');
  const ledgerRef = db.collection('balanceTransactions').doc(id);
  return runBalanceTransaction(async tx => {
    const { tenantId: currentTenant, reseller } = await requireTarget(tx);
    const previous = await tx.get(ledgerRef);
    const actor = await authorize(currentTenant);
    if (currentTenant !== tenantId) throw new HttpsError('permission-denied', 'La membresía cambió');
    if (previous.exists) {
      const saved = previous.data();
      if (saved.operation !== 'reseller_credit' || saved.type !== 'admin_load' || saved.resellerId !== resellerId ||
          saved.customerId !== resellerId || saved.tenantId !== currentTenant || saved.amount !== parsedAmount || saved.processedBy !== context.auth.uid) {
        throw new HttpsError('already-exists', 'requestId ya utilizado con otros datos', { code: 'IDEMPOTENCY_CONFLICT' });
      }
      return saved.result;
    }
    const balance = reseller.balance ?? 0;
    const newBalance = balance + parsedAmount;
    if (typeof balance !== 'number' || !Number.isFinite(balance) || balance < 0 ||
        !Number.isFinite(newBalance) || newBalance > Number.MAX_SAFE_INTEGER ||
        Math.abs((newBalance - parsedAmount) - balance) > 1e-9) {
      throw new HttpsError('failed-precondition', 'Saldo inválido o fuera de rango', { code: 'SALDO_INVALIDO' });
    }
    const now = new Date().toISOString();
    const result = { success: true, newBalance, transactionId: id };
    tx.update(resellerRef, { balance: newBalance, updatedAt: now });
    tx.create(ledgerRef, {
      customerId: resellerId, resellerId, tenantId: currentTenant,
      amount: parsedAmount, currency: 'COP', type: 'admin_load', operation: 'reseller_credit',
      processedBy: context.auth.uid, adminEmail: actor.email || null, requestId,
      description: 'Carga de saldo a subdistribuidor',
      balanceBefore: balance, balanceAfter: newBalance, createdAt: now, result,
    });
    return result;
  });
}

module.exports = { loadCustomerBalance, createReseller, loadResellerBalance, adminDeleteResellerByEmail };
