const { admin, db } = require('../config');
const { 
  findAvailableAccounts, 
  findAvailableProfiles, 
  selectProfileInTransaction,
  createPublicLinks,
  buildTicketCode 
} = require('./inventoryService');
const { sendPurchaseNotifications } = require('./notificationService');
const { 
  recordPurchaseLatency, 
  recordPurchaseSuccess
} = require('./monitoring');
const { financialRequest } = require('./idempotencyService');
const { requireCustomerTenant, requireCustomerActorTenant } = require('./customerMembership');

function receiptResult(result) {
  // Credentials/PINs stay in inventory, not in permanent request receipts.
  return JSON.parse(JSON.stringify(result, (key, value) =>
    ['credential', 'credentials', 'profilePin'].includes(key) ? undefined : value));
}

async function replayPurchase(result, actorId, tenantId, membership) {
  return db.runTransaction(async tx => {
    const authority = await membership(tx);
    if ((typeof authority === 'string' ? authority : authority.tenantId) !== tenantId) throw new Error('PERMISSION_DENIED');
    const purchase = (await tx.get(db.collection('purchases').doc(result.purchaseId))).data();
    if (!purchase || purchase.customerId !== actorId || purchase.tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
    const serviceRef = db.collection('services').doc(purchase.serviceId);
    if ((await tx.get(serviceRef)).data()?.tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
    const rows = result.profiles || [result];
    const profiles = [];
    for (const row of rows) {
      const accountRef = serviceRef.collection('accounts').doc(row.accountId);
      const account = (await tx.get(accountRef)).data();
      const assignment = row.profileId ? (await tx.get(accountRef.collection('profiles').doc(row.profileId))).data() : account;
      if (!account || (account.tenantId && account.tenantId !== tenantId) || !assignment || assignment.status !== 'sold'
          || (assignment.tenantId && assignment.tenantId !== tenantId)
          || assignment.soldTo !== actorId || assignment.purchaseId !== (row.assignmentId || result.purchaseId)) throw new Error('PERMISSION_DENIED');
      profiles.push({ ...row, credential: account.credential, profilePin: row.profileId ? assignment.pin || null : null });
    }
    return result.profiles
      ? { ...result, profiles, credentials: [...new Map(profiles.map(p => [JSON.stringify(p.credential), p.credential])).values()], linkTokens: purchase.linkTokens || null }
      : { ...result, credential: profiles[0].credential, profilePin: profiles[0].profilePin, linkTokens: purchase.linkTokens || null };
  });
}

function checkService(service, tenantId) {
  if (!service) throw new Error('SERVICE_NOT_FOUND');
  if (service.tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
  if (service.active === false) throw new Error('SERVICE_INACTIVE');
  if ((service.serviceType || 'subscription') === 'diamond') throw new Error('DIAMOND_NOT_PURCHASABLE');
}

function checkedPrice(price) {
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) throw new Error('PRICE_INVALID');
  return price;
}

async function processPurchase({ serviceId, tenantId, customerId, customerEmail, idempotencyKey, context }) {
  const startTime = Date.now();
  if (context && context.auth?.uid !== customerId) throw new Error('PERMISSION_DENIED');
  const membership = transaction => context?.auth?.uid === customerId
    ? requireCustomerActorTenant(context, transaction) : requireCustomerTenant(customerId, transaction);
  if (await membership() !== tenantId) throw new Error('PERMISSION_DENIED');

  const receipt = financialRequest(idempotencyKey, tenantId, customerId, 'purchase', [serviceId, customerId, 1]);
  const replay = await receipt.read();
  if (replay) return replayPurchase(replay, customerId, tenantId, membership);

  const operation = async () => {
    // Guard diamond (spec:diamond-services#distributor-exclusion, design:DD8):
    // los diamantes sólo se compran vía createDiamondOrder — ANTES de tocar
    // stock/balance. Legacy sin serviceType ⇒ 'subscription' (default).
    const serviceRef = db.collection('services').doc(serviceId);
    const serviceDocPre = await serviceRef.get();
    let serviceData = serviceDocPre.data();
    if (!serviceData) {
      throw new Error('SERVICE_NOT_FOUND');
    }
    // P0-3: el recurso comprado debe pertenecer al tenant declarado (paridad
    // con createDiamondOrder DD8 y con getStockAvailability).
    if (serviceData.tenantId !== tenantId) {
      throw new Error('PERMISSION_DENIED');
    }
    if ((serviceData.serviceType || 'subscription') === 'diamond') {
      throw new Error('DIAMOND_NOT_PURCHASABLE');
    }
    checkService(serviceData, tenantId);

    const candidateAccounts = await findAvailableAccounts(serviceId);

    const profileCandidates = await findAvailableProfiles(candidateAccounts);

    const result = await db.runTransaction(async (transaction) => {
      if (await membership(transaction) !== tenantId) throw new Error('PERMISSION_DENIED');
      const existing = await receipt.read(transaction);
      if (existing) return existing;
      const customerRef = db.collection('customers').doc(customerId);
      const customerDoc = await transaction.get(customerRef);

      if (!customerDoc.exists) {
        throw new Error('CUSTOMER_NOT_FOUND');
      }

      const customerData = customerDoc.data();
      if (customerData.tenantId && customerData.tenantId !== tenantId) {
        throw new Error('PERMISSION_DENIED');
      }

      const serviceDoc = await transaction.get(serviceRef);
      if (!serviceDoc.exists) {
        throw new Error('SERVICE_NOT_FOUND');
      }
      // P0-3: check autoritativo DENTRO de la transacción que debita (lectura
      // fresca; el pre-check de arriba es sólo early-exit).
      if (serviceDoc.data().tenantId !== tenantId) {
        throw new Error('PERMISSION_DENIED');
      }
      serviceData = serviceDoc.data();
      checkService(serviceData, tenantId);
      const price = checkedPrice(serviceData.promotionalPrice || serviceData.price);
      const serviceHasCodeExtraction = serviceData.hasCodeExtraction === true;

      const rawBalance = customerData.balance ?? 0;
      if (typeof rawBalance !== 'number' || !Number.isFinite(rawBalance) || rawBalance < 0) {
        throw new Error('BALANCE_INVALID');
      }
      const currentBalance = rawBalance;
      if (currentBalance < price) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const selected = await selectProfileInTransaction(transaction, profileCandidates, tenantId);
      if (!selected) {
        throw new Error('SERVICE_EXHAUSTED');
      }

      const now = new Date().toISOString();
      const purchaseRef = db.collection('purchases').doc();

      if (selected.profileRef) {
        transaction.update(selected.profileRef, {
          status: 'sold',
          soldTo: customerId,
          purchaseId: purchaseRef.id,
          assignedAt: now,
        });
        transaction.update(selected.accountRef, {
          availableProfiles: admin.firestore.FieldValue.increment(-1),
        });
      } else {
        transaction.update(selected.accountRef, {
          status: 'sold',
          soldTo: customerId,
          updatedAt: now,
          purchaseId: purchaseRef.id,
        });
      }

      transaction.update(customerRef, {
        balance: currentBalance - price,
      });

      transaction.set(purchaseRef, {
        customerId,
        customerEmail: customerEmail || '',
        serviceId,
        serviceName: serviceData.name,
        accountId: selected.accountRef.id,
        profileId: selected.profileRef ? selected.profileRef.id : null,
        profileName: selected.profileName,
        profilePin: selected.profilePin,
        price,
        status: 'active',
        tenantId,
        createdAt: now,
      });
      // The debit, allocation and ledger must commit together, even if later
      // link/notification delivery fails. The purchase id is the ledger identity.
      transaction.set(db.collection('balanceTransactions').doc(purchaseRef.id), {
        customerId,
        amount: -price,
        type: 'purchase',
        serviceId,
        serviceName: serviceData.name,
        purchaseId: purchaseRef.id,
        createdAt: now,
      });

      const committed = {
        purchaseId: purchaseRef.id,
        accountId: selected.accountRef.id,
        profileId: selected.profileRef ? selected.profileRef.id : null,
        credential: selected.credential,
        serviceName: serviceData.name,
        profileName: selected.profileName,
        profilePin: selected.profilePin,
        price,
        newBalance: currentBalance - price,
        hasCodeExtraction: serviceHasCodeExtraction,
        ticketCode: buildTicketCode(purchaseRef.id, 0),
      };
      receipt.write(transaction, receiptResult(committed));
      return committed;
    });

    if (result.idempotent) return replayPurchase(result, customerId, tenantId, membership);

    const linkTokens = await createPublicLinks(
      serviceId,
      result.purchaseId,
      [{
        credential: result.credential,
        profileId: result.profileId,
        profileName: result.profileName,
        profilePin: result.profilePin,
      }],
      result.serviceName,
      null,
      result.hasCodeExtraction,
      { tenantId, customerId, accountId: result.accountId, profileId: result.profileId }
    );

    if (linkTokens.length > 0) {
      await db.collection('purchases').doc(result.purchaseId).update({ linkTokens });
    }

    const ticketCode = buildTicketCode(result.purchaseId, 0);
    await sendPurchaseNotifications({
      tenantId,
      customerEmail: result.customerEmail,
      customerName: result.customerEmail || 'Cliente',
      serviceName: result.serviceName,
      credential: result.credential,
      profileName: result.profileName,
      profilePin: result.profilePin,
      price: result.price,
      newBalance: result.newBalance,
      ticketCode,
      rules: serviceData.rules || '',
      hasCodeExtraction: result.hasCodeExtraction,
      purchaseId: result.purchaseId,
    });

    await recordPurchaseLatency(tenantId, 'purchase', 'success', Date.now() - startTime);
    await recordPurchaseSuccess(tenantId, 'purchase');

    return {
      ...result,
      ticketCode,
      linkTokens: linkTokens.length > 0 ? linkTokens : null,
    };
  };

  return receipt.execute(async () => ({ idempotent: false, ...await operation() }),
    result => replayPurchase(result, customerId, tenantId, membership));
}

async function processBulkPurchase({ serviceId, tenantId, resellerId, resellerEmail, resellerName, quantity, customerName, idempotencyKey, context }) {
  const startTime = Date.now();

  const qty = ['number', 'string'].includes(typeof quantity) ? Number(quantity) : NaN;
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) throw new Error('INVALID_QUANTITY');
  const resellerRef = db.collection('resellers').doc(resellerId);
  const membership = async transaction => {
    if (context && (context.auth?.uid !== resellerId || context.auth.token?.role !== 'reseller'
        || (context.auth.token.tenantId && context.auth.token.tenantId !== tenantId))) throw new Error('PERMISSION_DENIED');
    const snap = transaction ? await transaction.get(resellerRef) : await resellerRef.get();
    if (!snap.exists) throw new Error('RESELLER_NOT_FOUND');
    if (snap.data().tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
    if (!snap.data().isActive) throw new Error('RESELLER_INACTIVE');
    // The reseller wallet remains the existing tenant authority. If the server
    // registry carries an assignment, contradictions revoke it in the same tx.
    const userRef = db.collection('users').doc(resellerId);
    const user = transaction ? await transaction.get(userRef) : await userRef.get();
    if (user.exists && ((user.data().role && user.data().role !== 'reseller')
        || (user.data().tenantId && user.data().tenantId !== tenantId))) throw new Error('PERMISSION_DENIED');
    return snap.data();
  };
  await membership();
  const receipt = financialRequest(idempotencyKey, tenantId, resellerId, 'bulk_purchase', [serviceId, resellerId, qty, customerName || null]);
  const replay = await receipt.read();
  if (replay) return replayPurchase(replay, resellerId, tenantId, membership);

  const operation = async () => {

    const serviceDoc = await db.collection('services').doc(serviceId).get();
    if (!serviceDoc.exists) {
      throw new Error('SERVICE_NOT_FOUND');
    }

    let serviceData = serviceDoc.data();
    // P0-3: servicio comprado debe ser del tenant declarado (paridad con
    // processPurchase y con createDiamondOrder DD8).
    if (serviceData.tenantId !== tenantId) {
      throw new Error('PERMISSION_DENIED');
    }
    // Guard diamond (spec:diamond-services#distributor-exclusion, design:DD1/DD8):
    // el canal mayorista NUNCA vende diamantes — antes de tocar stock/balance.
    if ((serviceData.serviceType || 'subscription') === 'diamond') {
      throw new Error('DIAMOND_NOT_PURCHASABLE');
    }
    checkService(serviceData, tenantId);
    let hasCodeExtraction;

    const resellerRef = db.collection('resellers').doc(resellerId);
    const resellerDoc = await resellerRef.get();
    if (!resellerDoc.exists) {
      throw new Error('RESELLER_NOT_FOUND');
    }
    const resellerData = resellerDoc.data();
    // P0-3: en bulk el único ancla de tenant del actor es el doc del reseller
    // (no hay customer en el flujo) — sin este gate, un reseller del tenant A
    // compraría stock del tenant B debitando su propio saldo.
    if (resellerData.tenantId !== tenantId) {
      throw new Error('PERMISSION_DENIED');
    }
    if (!resellerData.isActive) {
      throw new Error('RESELLER_INACTIVE');
    }
    const rawResellerBalance = resellerData.balance ?? 0;
    if (typeof rawResellerBalance !== 'number' || !Number.isFinite(rawResellerBalance) || rawResellerBalance < 0) {
      throw new Error('BALANCE_INVALID');
    }

    const limitMultiplier = Math.min(qty * 2, 50);
    const bulkAccounts = await findAvailableAccounts(serviceId, limitMultiplier);
    const bulkCandidates = (await findAvailableProfiles(bulkAccounts)).slice(0, 200);


    const result = await db.runTransaction(async (transaction) => {
      const freshReseller = await membership(transaction);
      const existing = await receipt.read(transaction);
      if (existing) return existing;
      serviceData = (await transaction.get(db.collection('services').doc(serviceId))).data();
      checkService(serviceData, tenantId);
      hasCodeExtraction = serviceData.hasCodeExtraction === true;
      const basePrice = checkedPrice(serviceData.promotionalPrice || serviceData.price);
      const wholesalePrice = checkedPrice(serviceData.wholesalePrice
        || Math.round(basePrice * (1 - (freshReseller.commissionPercent || 0) / 100)));
      const totalPrice = checkedPrice(wholesalePrice * qty);
      const rawBalance = freshReseller.balance ?? 0;
      if (typeof rawBalance !== 'number' || !Number.isFinite(rawBalance) || rawBalance < 0) {
        throw new Error('BALANCE_INVALID');
      }
      const freshBalance = rawBalance;
      if (freshBalance < totalPrice) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const now = admin.firestore.Timestamp.now();
      const purchaseRef = db.collection('purchases').doc();
      const soldProfiles = [];
      const soldAccountRefs = new Map();
      const writeOps = [];

      for (let i = 0; i < bulkCandidates.length && soldProfiles.length < qty; i++) {
        const candidate = bulkCandidates[i];

        if (candidate.profileRef) {
          const [acctDoc, profDoc] = await Promise.all([
            transaction.get(candidate.accountRef),
            transaction.get(candidate.profileRef),
          ]);
          if (!acctDoc.exists || !profDoc.exists) continue;
          const acctData = acctDoc.data();
          const profData = profDoc.data();
          if (acctData.tenantId && acctData.tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
          if (profData.tenantId && profData.tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
          if (acctData.active === false || (acctData.status && acctData.status !== 'available')) continue;
          if ((acctData.availableProfiles || 0) <= (soldAccountRefs.get(candidate.accountRef.path)?.count || 0) || profData.status !== 'available') continue;

          writeOps.push({
            ref: candidate.profileRef,
            type: 'profile',
            data: {
              status: 'sold',
              soldTo: resellerId,
              purchaseId: `${purchaseRef.id}_${i}`,
              assignedAt: now,
            },
          });

          const key = candidate.accountRef.path;
          if (soldAccountRefs.has(key)) {
            soldAccountRefs.get(key).count++;
          } else {
            soldAccountRefs.set(key, { ref: candidate.accountRef, count: 1 });
          }

          soldProfiles.push({
            profileRef: candidate.profileRef,
            assignmentId: `${purchaseRef.id}_${i}`,
            profileName: profData.name,
            profilePin: profData.pin || null,
            credential: acctData.credential,
            accountRef: candidate.accountRef,
          });
        } else {
          const acctDoc = await transaction.get(candidate.accountRef);
          if (!acctDoc.exists) continue;
          const acctData = acctDoc.data();
          if (acctData.tenantId && acctData.tenantId !== tenantId) throw new Error('PERMISSION_DENIED');
          if (acctData.active === false || acctData.status !== 'available') continue;

          writeOps.push({
            ref: candidate.accountRef,
            type: 'legacy_account',
            data: {
              status: 'sold',
              soldTo: resellerId,
              purchaseId: `${purchaseRef.id}_${i}`,
              updatedAt: now,
            },
          });

          const key = candidate.accountRef.path;
          if (soldAccountRefs.has(key)) {
            soldAccountRefs.get(key).count++;
          } else {
            soldAccountRefs.set(key, { ref: candidate.accountRef, count: 1 });
          }

          soldProfiles.push({
            profileRef: null,
            assignmentId: `${purchaseRef.id}_${i}`,
            profileName: 'Perfil 1',
            profilePin: null,
            credential: acctData.credential,
            accountRef: candidate.accountRef,
          });
        }
      }

      if (soldProfiles.length < qty) {
        throw new Error(`STOCK_INSUFFICIENT: ${soldProfiles.length}/${qty}`);
      }

      transaction.update(resellerRef, {
        balance: freshBalance - totalPrice,
        updatedAt: now,
      });

      for (const op of writeOps) {
        transaction.update(op.ref, op.data);
      }

      for (const [, { ref, count }] of soldAccountRefs) {
        transaction.update(ref, {
          availableProfiles: admin.firestore.FieldValue.increment(-count),
        });
      }

      const profilesData = soldProfiles.map(p => ({
        accountId: p.accountRef.id,
        assignmentId: p.assignmentId,
        profileId: p.profileRef ? p.profileRef.id : null,
        profileName: p.profileName,
        profilePin: p.profilePin,
        credential: p.credential,
      }));

      const uniqueCredentials = [...new Map(
        soldProfiles.map(p => [p.credential.email || JSON.stringify(p.credential), p.credential])
      ).values()];

      const accountIds = [...soldAccountRefs.keys()].map(path => {
        const parts = path.split('/');
        return parts[parts.length - 1];
      });

      transaction.set(purchaseRef, {
        resellerId,
        customerId: resellerId,
        customerEmail: resellerEmail || '',
        serviceId,
        serviceName: serviceData.name,
        accountIds,
        credentials: uniqueCredentials,
        profiles: profilesData,
        price: totalPrice,
        quantity: qty,
        unitPrice: wholesalePrice,
        status: 'active',
        type: 'bulk',
        tenantId,
        durationDays: serviceData.durationDays || 30,
        customerName: customerName || null,
        createdAt: now,
      });
      transaction.set(db.collection('balanceTransactions').doc(purchaseRef.id), {
        customerId: resellerId,
        amount: -totalPrice,
        type: 'bulk_purchase',
        description: 'Compra al por mayor',
        serviceId,
        serviceName: serviceData.name,
        purchaseId: purchaseRef.id,
        createdAt: new Date().toISOString(),
      });

      const committed = {
        purchaseId: purchaseRef.id,
        credentials: uniqueCredentials,
        profiles: profilesData,
        serviceName: serviceData.name,
        quantity: qty,
        newBalance: freshBalance - totalPrice,
        wholesalePrice,
        totalPrice,
        hasCodeExtraction,
        ticketCode: buildTicketCode(purchaseRef.id, 0),
      };
      receipt.write(transaction, receiptResult(committed));
      return committed;
    });

    if (result.idempotent) return replayPurchase(result, resellerId, tenantId, membership);

    const linkTokens = await createPublicLinks(
      serviceId,
      result.purchaseId,
      result.profiles,
      result.serviceName,
      resellerId,
      hasCodeExtraction,
      { tenantId, customerId: resellerId, resellerId, profiles: result.profiles }
    );

    if (linkTokens.length > 0) {
      await db.collection('purchases').doc(result.purchaseId).update({ linkTokens });
    }

    const ticketCode = buildTicketCode(result.purchaseId, 0);
    await sendPurchaseNotifications({
      tenantId,
      customerEmail: resellerEmail,
      customerName: resellerName,
      resellerId,
      resellerName,
      serviceName: result.serviceName,
      credential: result.credentials[0],
      profileName: result.profiles[0]?.profileName,
      profilePin: result.profiles[0]?.profilePin,
      price: result.totalPrice,
      newBalance: result.newBalance,
      ticketCode,
      rules: serviceData.rules || '',
      hasCodeExtraction,
      purchaseId: result.purchaseId,
      quantity: result.quantity,
      unitPrice: result.wholesalePrice,
    });

    await recordPurchaseLatency(tenantId, 'bulk_purchase', 'success', Date.now() - startTime);
    await recordPurchaseSuccess(tenantId, 'bulk_purchase');

    return {
      ...result,
      ticketCode,
      linkTokens: linkTokens.length > 0 ? linkTokens : undefined,
    };
  };

  return receipt.execute(async () => ({ idempotent: false, ...await operation() }),
    result => replayPurchase(result, resellerId, tenantId, membership));
}

module.exports = {
  processPurchase,
  processBulkPurchase,
};
