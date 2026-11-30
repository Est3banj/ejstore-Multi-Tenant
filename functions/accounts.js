const { admin, db } = require('./config');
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

  const claims = context.auth.token;
  if (claims.role !== 'superadmin' && claims.role !== 'admin') {
    throw new HttpsError('permission-denied', 'No tiene permisos de admin');
  }

  const { serviceId, tenantId, accounts } = data;

  if (!serviceId || !tenantId || !accounts || !Array.isArray(accounts) || accounts.length === 0) {
    throw new HttpsError('invalid-argument',
      'serviceId, tenantId y accounts (array no vacío) son requeridos'
    );
  }

  if (claims.role !== 'superadmin' && claims.tenantId !== tenantId) {
    throw new HttpsError('permission-denied', 'No tiene acceso a este tenant');
  }

  let accountsCreated = 0;
  let profilesCreated = 0;
  const failed = [];

  for (let lineIdx = 0; lineIdx < accounts.length; lineIdx++) {
    const accountInput = accounts[lineIdx];

    if (!accountInput.email || !accountInput.password) {
      failed.push({ line: lineIdx + 1, error: 'email y password requeridos' });
      continue;
    }

    if (!accountInput.profiles || !Array.isArray(accountInput.profiles) || accountInput.profiles.length === 0) {
      failed.push({ line: lineIdx + 1, error: 'Debe tener al menos 1 perfil' });
      continue;
    }

    const hasInvalidProfile = accountInput.profiles.some(p => !p.name || p.name.trim() === '');
    if (hasInvalidProfile) {
      failed.push({ line: lineIdx + 1, error: 'Todos los perfiles deben tener nombre' });
      continue;
    }

    try {
      const batch = db.batch();
      const accountRef = db.collection('services').doc(serviceId).collection('accounts').doc();
      const profileCount = accountInput.profiles.length;

      batch.set(accountRef, {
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
        batch.set(profileRef, {
          name: profile.name.trim(),
          pin: profile.pin || null,
          status: 'available',
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        profilesCreated++;
      }

      await batch.commit();
      accountsCreated++;
    } catch (error) {
      console.error(`Error creating account at line ${lineIdx + 1}:`, error.message);
      failed.push({ line: lineIdx + 1, error: error.message });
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

  const { ticketId, purchaseDocId, accountIndex, newEmail, newPassword, newProfileName, newProfilePin } = data;
  if (!ticketId) {
    throw new HttpsError('invalid-argument', 'ticketId es requerido');
  }

  const { role, tenantId: callerTenantId } = await getUserRole(context.auth.uid);
  if (role !== 'admin' && role !== 'superadmin') {
    throw new HttpsError('permission-denied', 'Solo administradores pueden actualizar credenciales');
  }

  const ticketRef = db.collection('tickets').doc(ticketId);
  const ticketDoc = await ticketRef.get();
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
    const purchaseDoc = await purchaseRef.get();

    if (!purchaseDoc.exists) {
      throw new HttpsError('not-found', 'Venta no encontrada');
    }

    const purchaseData = purchaseDoc.data();
    if (role !== 'superadmin' && purchaseData.tenantId !== callerTenantId) {
      throw new HttpsError('permission-denied', 'No autorizado para esta operación', { code: 'NO_AUTORIZADO' });
    }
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

      await purchaseRef.update({
        profiles: updatedProfiles,
        credentials: updatedCredentials,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (purchaseData.accountId && purchaseData.serviceId) {
      // Single: actualizar cuenta y guardar credenciales inline en el purchaseDoc
      const accountRef = db.collection('services').doc(purchaseData.serviceId).collection('accounts').doc(purchaseData.accountId);
      const accountUpdate = {};
      if (newEmail !== undefined || newPassword !== undefined) {
        accountUpdate.credential = {};
        if (newEmail !== undefined) accountUpdate.credential.email = newEmail;
        if (newPassword !== undefined) accountUpdate.credential.password = newPassword;
      }
      if (Object.keys(accountUpdate).length > 0) {
        await accountRef.update(accountUpdate);
      }

      // Guardar también inline en el purchaseDoc para que el cliente lo vea en MisServicios
      const purchaseUpdate = {};
      if (newEmail !== undefined || newPassword !== undefined) {
        purchaseUpdate.credential = {};
        if (newEmail !== undefined) purchaseUpdate.credential.email = newEmail;
        if (newPassword !== undefined) purchaseUpdate.credential.password = newPassword;
      }
      if (newProfileName !== undefined) purchaseUpdate.profileName = newProfileName;
      if (newProfilePin !== undefined) purchaseUpdate.profilePin = newProfilePin;
      if (Object.keys(purchaseUpdate).length > 0) {
        purchaseUpdate.updatedAt = admin.firestore.FieldValue.serverTimestamp();
        await purchaseRef.update(purchaseUpdate);
      }
    }
  }

  // Actualizar ticket siempre
  const newCreds = {};
  if (newEmail !== undefined) newCreds.email = newEmail;
  if (newPassword !== undefined) newCreds.password = newPassword;
  if (newProfileName !== undefined) newCreds.profileName = newProfileName;
  if (newProfilePin !== undefined) newCreds.profilePin = newProfilePin;

  await db.collection('tickets').doc(ticketId).update({
    newCredentials: newCreds,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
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
