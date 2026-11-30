const { admin, db, auth } = require('../config');
const { HttpsError } = require('./httpsError');

const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('/');
const pending = () => new HttpsError('failed-precondition', 'La membresía de tu cuenta requiere revisión. Contactá con soporte.', { code: 'MEMBRESIA_PENDIENTE' });

// users is server-only. Never infer provenance from a historical customer field.
async function requireCustomerTenant(uid, transaction) {
  const read = ref => transaction ? transaction.get(ref) : ref.get();
  // Keep a single lock order across enrollment and transactional consumers.
  const user = await read(db.collection('users').doc(uid));
  const customer = await read(db.collection('customers').doc(uid));
  const tenantId = user.data()?.customerTenantId;
  if (!validId(tenantId) || customer.data()?.tenantId !== tenantId) throw pending();
  return tenantId;
}

function assertTenantScope(context, tenantId, requestedTenant) {
  if ((requestedTenant !== undefined && requestedTenant !== tenantId) ||
      (context.auth.token?.tenantId && context.auth.token.tenantId !== tenantId)) {
    throw new HttpsError('permission-denied', 'Tenant no autorizado', { code: 'TENANT_INVALIDO' });
  }
}

// Privileged actors may have an existing customer balance without ordinary
// enrollment. Their signed tenant assignment remains valid for that own profile.
// Never use this exception for ordinary clients or infer it from the payload.
async function requireCustomerActorTenant(context, transaction) {
  const uid = context.auth.uid;
  const token = context.auth.token || {};
  if (!['admin', 'reseller', 'superadmin'].includes(token.role)) return requireCustomerTenant(uid, transaction);
  const read = ref => transaction ? transaction.get(ref) : ref.get();
  const user = await read(db.collection('users').doc(uid));
  const customer = await read(db.collection('customers').doc(uid));
  if (user.data()?.customerTenantId) return requireCustomerTenant(uid, transaction);
  if (!validId(token.tenantId) || customer.data()?.tenantId !== token.tenantId) throw pending();
  return token.tenantId;
}

async function bootstrapCustomer(data, context) {
  const uid = context.auth.uid;
  const payload = data || {};
  // Current signed assignments can recover old records; browser role fields cannot.
  const record = await auth.getUser(uid);
  const claims = record.customClaims || {};
  const signedTenant = claims.role === 'client' && validId(claims.tenantId) ? claims.tenantId : null;
  if (claims.role && claims.role !== 'client') return; // privileged users retain their existing flow
  const profile = {};
  for (const key of ['firstName', 'lastName', 'phone']) {
    if (payload.profile?.[key] === undefined) continue;
    if (typeof payload.profile[key] !== 'string' || payload.profile[key].length > 200) {
      throw new HttpsError('invalid-argument', 'Perfil inválido');
    }
    profile[key] = payload.profile[key].trim();
  }
  const userRef = db.collection('users').doc(uid);
  const customerRef = db.collection('customers').doc(uid);
  await db.runTransaction(async tx => {
    const userSnap = await tx.get(userRef);
    const customerSnap = await tx.get(customerRef);
    const user = userSnap.data() || {};
    const customer = customerSnap.data() || {};
    const assigned = user.customerTenantId || signedTenant;
    // Do not adopt legacy, potentially self-written membership, even if it matches
    // today's requested storefront. Reconciliation needs independent evidence.
    // Absence is not proof either: legacy clients could delete tenantId. An
    // existing customer without a server assignment needs independent evidence.
    if (!assigned && customerSnap.exists) throw pending();
    const tenantId = assigned || payload.tenantId;
    if (!tenantId) return; // public landing login: no implicit/default store
    if (!validId(tenantId)) throw new HttpsError('invalid-argument', 'Tienda inválida');
    const tenant = await tx.get(db.collection('tenants').doc(tenantId));
    if (!tenant.exists || tenant.data().isActive !== true) {
      throw new HttpsError('failed-precondition', 'La tienda no está disponible');
    }
    let createdBy;
    if (!customerSnap.exists && payload.resellerId) {
      if (!validId(payload.resellerId)) throw new HttpsError('invalid-argument', 'Referente inválido');
      const reseller = await tx.get(db.collection('resellers').doc(payload.resellerId));
      if (!reseller.exists || reseller.data().tenantId !== tenantId || reseller.data().isActive === false) {
        throw new HttpsError('permission-denied', 'Referente inválido');
      }
      createdBy = payload.resellerId;
    }
    // Never copy role/tenantId into the privileged users assignment.
    tx.set(userRef, { customerTenantId: tenantId }, { merge: true });
    if (!customerSnap.exists) {
      tx.create(customerRef, {
        firstName: 'Usuario', lastName: '', phone: '', ...profile,
        email: record.email || '', emailVerified: record.emailVerified,
        balance: 1000, tenantId,
        ...(createdBy ? { createdBy } : {}),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      if (customer.tenantId && customer.tenantId !== tenantId && !signedTenant) throw pending();
      // onAuthStateChanged can race the explicit register/Google call. Fill only
      // missing/default profile fields so a first generic bootstrap cannot lose
      // the signup form, and a later Google login cannot overwrite saved data.
      const missingProfile = {};
      for (const [key, value] of Object.entries(profile)) {
        if (!customer[key] || (key === 'firstName' && customer[key] === 'Usuario')) missingProfile[key] = value;
      }
      tx.update(customerRef, { tenantId, ...missingProfile });
    }
  });
}

module.exports = { bootstrapCustomer, requireCustomerTenant, requireCustomerActorTenant, assertTenantScope };
