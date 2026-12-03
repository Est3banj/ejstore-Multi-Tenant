const { admin, db, auth } = require('./config');
const { HttpsError } = require('./services/httpsError');
const { notifyTicketResolvedOnce, validDocumentId } = require('./services/notificationTriggers');
const { attemptNotification } = require('./services/notificationDelivery');
const { getUserRole } = require('./auth');
const { createPublicLinkHandlers } = require('./services/publicLinks');
const { resolvePublicLink, createPublicLink } = createPublicLinkHandlers(db);

async function getPublicAccount(data) {
  try {
    const link = await resolvePublicLink(data);

    return {
      success: true,
      account: link,
      // IMAP extraction is a separate feature. Never present generated data as
      // a provider email or a working verification code.
      lastEmail: null,
      codeAvailability: 'unavailable',
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Error al obtener la cuenta');
  }
}

async function createAccountWithProfiles(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  // Resolve current Auth assignments, not stale token claims or customer fields.
  const requireActor = async () => {
    const actor = await auth.getUser(context.auth.uid);
    const claims = actor.customClaims || {};
    if (actor.disabled || (claims.role !== 'superadmin' && claims.role !== 'admin')) {
      throw new HttpsError('permission-denied', 'No tiene permisos de admin');
    }
    return claims;
  };
  const claims = await requireActor();

  const { serviceId, tenantId, accounts } = data || {};

  if (!validDocumentId(serviceId) || typeof tenantId !== 'string' || !tenantId || !Array.isArray(accounts) || accounts.length === 0) {
    throw new HttpsError('invalid-argument',
      'serviceId, tenantId y accounts (array no vacío) son requeridos'
    );
  }

  const serviceRef = db.collection('services').doc(serviceId);
  const authorizeService = (service, currentClaims) => {
    const parentTenant = service.data()?.tenantId;
    if (!service.exists || typeof parentTenant !== 'string' || !parentTenant) {
      throw new HttpsError('failed-precondition', 'Servicio no disponible');
    }
    if (tenantId !== parentTenant || (currentClaims.role !== 'superadmin' && currentClaims.tenantId !== parentTenant)) {
      throw new HttpsError('permission-denied', 'No tiene acceso a este servicio');
    }
  };
  // Reject an unauthorized request even when all its account lines are invalid.
  authorizeService(await serviceRef.get(), claims);

  let accountsCreated = 0;
  let profilesCreated = 0;
  const failed = [];

  for (let lineIdx = 0; lineIdx < accounts.length; lineIdx++) {
    const accountInput = accounts[lineIdx];

    if (!accountInput?.email || !accountInput.password) {
      failed.push({ line: lineIdx + 1, error: 'email y password requeridos' });
      continue;
    }

    if (!accountInput.profiles || !Array.isArray(accountInput.profiles) || accountInput.profiles.length === 0) {
      failed.push({ line: lineIdx + 1, error: 'Debe tener al menos 1 perfil' });
      continue;
    }

    const hasInvalidProfile = accountInput.profiles.some(p => typeof p?.name !== 'string' || p.name.trim() === '');
    if (hasInvalidProfile) {
      failed.push({ line: lineIdx + 1, error: 'Todos los perfiles deben tener nombre' });
      continue;
    }

    // One account plus at most 499 profiles per atomic Firestore write.
    if (accountInput.profiles.length > 499) {
      failed.push({ line: lineIdx + 1, error: 'Máximo 499 perfiles por cuenta' });
      continue;
    }

    try {
      const accountRef = serviceRef.collection('accounts').doc();
      const profileCount = accountInput.profiles.length;

      await db.runTransaction(async tx => {
        // Read before any write, on every retry: parent changes conflict with commit.
        const currentClaims = await requireActor();
        authorizeService(await tx.get(serviceRef), currentClaims);
        tx.set(accountRef, {
          serviceId,
          tenantId,
          email: accountInput.email,
          credential: {
            email: accountInput.email,
            password: accountInput.password,
          },
          label: accountInput.label || '',
          status: 'available',
          totalProfiles: profileCount,
          availableProfiles: profileCount,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        for (const profile of accountInput.profiles) {
          const profileRef = accountRef.collection('profiles').doc();
          tx.set(profileRef, {
            name: profile.name.trim(),
            pin: profile.pin || null,
            status: 'available',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      });

      accountsCreated++;
      profilesCreated += profileCount;
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      // SDK error text can contain document data; never expose credentials.
      failed.push({ line: lineIdx + 1, error: 'No se pudo crear la cuenta' });
    }
  }

  return {
    accountsCreated,
    profilesCreated,
    failed,
  };
}

async function updateTicketCredentials(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }

  const { ticketId, purchaseDocId, accountIndex, newEmail, newPassword, newProfileName, newProfilePin } = data || {};
  if (!validDocumentId(ticketId)) {
    throw new HttpsError('invalid-argument', 'ticketId es requerido');
  }

  const ticketRef = db.collection('tickets').doc(ticketId);
  const denied = () => { throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' }); };
  if (purchaseDocId !== undefined && (!validDocumentId(purchaseDocId) || !Number.isInteger(accountIndex) || accountIndex < 0)) {
    throw new HttpsError('invalid-argument', 'Compra o índice inválido');
  }
  // Ticket, purchase and current inventory proof must authorize the SAME commit.
  await db.runTransaction(async tx => {
  const actor = await auth.getUser(context.auth.uid);
  const { role, tenantId: callerTenantId } = actor.customClaims || {};
  if (actor.disabled || (role !== 'admin' && role !== 'superadmin')) denied();
  const ticketDoc = await tx.get(ticketRef);
  if (!ticketDoc.exists) {
    throw new HttpsError('not-found', 'Ticket no encontrado', { code: 'TICKET_NO_ENCONTRADO' });
  }
  const ticketData = ticketDoc.data();
  if (role !== 'superadmin' && ticketData.tenantId !== callerTenantId) {
    throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
  }

  // Si tiene purchaseDocId y accountIndex, actualizar la compra real
  if (purchaseDocId && accountIndex !== undefined && accountIndex !== null) {
    const purchaseRef = db.collection('purchases').doc(purchaseDocId);
    const purchaseDoc = await tx.get(purchaseRef);

    if (!purchaseDoc.exists) {
      throw new HttpsError('not-found', 'Venta no encontrada');
    }

    const purchaseData = purchaseDoc.data();
    if (role !== 'superadmin' && purchaseData.tenantId !== callerTenantId) {
      throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
    }
    if (ticketData.purchaseDocId !== purchaseDocId ||
        (ticketData.accountIndex !== undefined && ticketData.accountIndex !== accountIndex) ||
        !ticketData.userId || (purchaseData.customerId !== ticketData.userId && purchaseData.resellerId !== ticketData.userId) ||
        !purchaseData.tenantId || purchaseData.tenantId !== ticketData.tenantId) denied();
    const profiles = purchaseData.profiles || [];

    if (profiles.length > 0) {
      // Bulk: actualizar profiles[accountIndex]
      if (accountIndex >= profiles.length) {
        throw new HttpsError('invalid-argument', `Índice ${accountIndex} fuera de rango. Solo hay ${profiles.length} perfiles`);
      }

      const credentials = purchaseData.credentials || [];
      const profileUpdate = { ...profiles[accountIndex] };
      if (newEmail !== undefined) profileUpdate.credential = { ...profileUpdate.credential, email: newEmail };
      if (newPassword !== undefined) profileUpdate.credential = { ...profileUpdate.credential, password: newPassword };
      if (newProfileName !== undefined) profileUpdate.profileName = newProfileName;
      if (newProfilePin !== undefined) profileUpdate.profilePin = newProfilePin;

      const updatedProfiles = [...profiles];
      updatedProfiles[accountIndex] = profileUpdate;

      const updatedCredentials = [...credentials];
      if (updatedCredentials[accountIndex]) {
        updatedCredentials[accountIndex] = { ...profileUpdate.credential };
      }

      tx.update(purchaseRef, {
        profiles: updatedProfiles,
        credentials: updatedCredentials,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (purchaseData.accountId && purchaseData.serviceId) {
      // Single: actualizar cuenta y guardar credenciales inline en el purchaseDoc
      if (accountIndex !== 0 || !validDocumentId(purchaseData.serviceId) || !validDocumentId(purchaseData.accountId)) denied();
      const serviceRef = db.collection('services').doc(purchaseData.serviceId);
      const accountRef = serviceRef.collection('accounts').doc(purchaseData.accountId);
      const service = await tx.get(serviceRef);
      const account = await tx.get(accountRef);
      const parentTenant = service.data()?.tenantId;
      if (!service.exists || typeof parentTenant !== 'string' || !parentTenant || parentTenant !== purchaseData.tenantId ||
          (role !== 'superadmin' && parentTenant !== callerTenantId) || !account.exists) denied();
      const accountData = account.data();
      if (accountData.tenantId !== undefined && accountData.tenantId !== parentTenant) denied();
      let assignment = accountData;
      if (purchaseData.profileId) {
        if (!validDocumentId(purchaseData.profileId)) denied();
        const profile = await tx.get(accountRef.collection('profiles').doc(purchaseData.profileId));
        if (!profile.exists) denied();
        assignment = profile.data();
      }
      const owner = purchaseData.customerId || purchaseData.resellerId;
      if (!owner || assignment.status !== 'sold' || assignment.soldTo !== owner ||
          (assignment.tenantId !== undefined && assignment.tenantId !== parentTenant) ||
          (purchaseData.profileId && assignment.purchaseId !== purchaseDocId) ||
          (assignment.purchaseId && assignment.purchaseId !== purchaseDocId)) denied();
      const accountUpdate = {};
      if (newEmail !== undefined || newPassword !== undefined) {
        accountUpdate.credential = { ...accountData.credential };
        if (newEmail !== undefined) accountUpdate.credential.email = newEmail;
        if (newPassword !== undefined) accountUpdate.credential.password = newPassword;
      }
      if (Object.keys(accountUpdate).length > 0) {
        tx.update(accountRef, accountUpdate);
      }

      // Guardar también inline en el purchaseDoc para que el cliente lo vea en MisServicios
      const purchaseUpdate = {};
      if (newEmail !== undefined || newPassword !== undefined) {
        purchaseUpdate.credential = { ...purchaseData.credential };
        if (newEmail !== undefined) purchaseUpdate.credential.email = newEmail;
        if (newPassword !== undefined) purchaseUpdate.credential.password = newPassword;
      }
      if (newProfileName !== undefined) purchaseUpdate.profileName = newProfileName;
      if (newProfilePin !== undefined) purchaseUpdate.profilePin = newProfilePin;
      if (Object.keys(purchaseUpdate).length > 0) {
        purchaseUpdate.updatedAt = admin.firestore.FieldValue.serverTimestamp();
        tx.update(purchaseRef, purchaseUpdate);
      }
    }
  }

  // Actualizar ticket siempre
  const newCreds = {};
  if (newEmail !== undefined) newCreds.email = newEmail;
  if (newPassword !== undefined) newCreds.password = newPassword;
  if (newProfileName !== undefined) newCreds.profileName = newProfileName;
  if (newProfilePin !== undefined) newCreds.profilePin = newProfilePin;

  tx.update(ticketRef, {
    newCredentials: newCreds,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  });

  return { success: true };
}

async function adminUpdateTicket(data, context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  }
  const { role, tenantId: callerTenantId } = await getUserRole(context.auth.uid);
  if (role !== 'admin' && role !== 'superadmin') {
    throw new HttpsError('permission-denied', 'Solo administradores');
  }
  const { ticketId, status, adminNotes } = data || {};
  if (!validDocumentId(ticketId)) {
    throw new HttpsError('invalid-argument', 'ticketId es requerido');
  }
  if ((status !== undefined && !['open', 'resolved', 'closed'].includes(status)) ||
      (adminNotes !== undefined && (typeof adminNotes !== 'string' || adminNotes.length > 10000))) {
    throw new HttpsError('invalid-argument', 'Estado o respuesta de ticket inválidos');
  }

  const ticketRef = db.collection('tickets').doc(ticketId);
  await db.runTransaction(async (tx) => {
    const ticketDoc = await tx.get(ticketRef);
    if (!ticketDoc.exists) {
      throw new HttpsError('not-found', 'Ticket no encontrado', { code: 'TICKET_NO_ENCONTRADO' });
    }
    const ticketData = ticketDoc.data();
    if (role !== 'superadmin' && ticketData.tenantId !== callerTenantId) {
      throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
    }

    const updateData = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (status !== undefined) updateData.status = status;
    if (adminNotes !== undefined) updateData.adminNotes = adminNotes;
    tx.update(ticketRef, updateData);
  });

  // T4-gap fold (T5.4 pattern): the admin UI resolves tickets through this
  // callable, not updateTicket — without this call the T4 notification
  // (telegram reseller+admin + email) would never fire on the real flow.
  if (status === 'resolved') {
    const notification = await attemptNotification(() => notifyTicketResolvedOnce(ticketId));
    return { success: true, ...(notification.status ? { notification } : {}) };
  }

  return { success: true };
}

module.exports = { getPublicAccount, createPublicLink, createAccountWithProfiles, updateTicketCredentials, adminUpdateTicket };
