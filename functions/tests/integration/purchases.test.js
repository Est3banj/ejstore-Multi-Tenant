// Purchases Integration Tests - Run with Firebase Emulator
// These tests require the Firebase Emulator to be running

const admin = require('firebase-admin');
const { processPurchase, processBulkPurchase } = require('../../services/purchaseService');
const { processPurchase: processPurchaseHandler, processBulkPurchase: processBulkPurchaseHandler } = require('../../purchases');

describe('Purchases Integration Tests', () => {
  let db;
  let tenantId;
  let serviceId;
  let customerId;
  let accountId;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  beforeEach(async () => {
    // T5.1 (R-B fix): whole-collection wipes removed — every fixture below gets a
    // fresh unique doc id / tenantId per test and every query in this suite is
    // scoped to those ids, so wiping shared collections only raced other suites.

    tenantId = 'tenant-test-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);

    // Create service
    const serviceRef = await db.collection('services').add({
      name: 'Test Service',
      price: 10000,
      promotionalPrice: 8000,
      hasCodeExtraction: true,
      rules: 'Test rules',
      durationDays: 30,
      tenantId,
      createdAt: admin.firestore.Timestamp.now(),
    });
    serviceId = serviceRef.id;

    // Create account with profiles
    const accountRef = await db.collection('services').doc(serviceId).collection('accounts').add({
      credential: { email: 'account@test.com', password: 'password123' },
      availableProfiles: 2,
      status: 'available',
      tenantId,
      createdAt: admin.firestore.Timestamp.now(),
    });
    accountId = accountRef.id;

    await accountRef.collection('profiles').add({
      name: 'Profile 1',
      pin: '1234',
      status: 'available',
    });
    await accountRef.collection('profiles').add({
      name: 'Profile 2',
      pin: '5678',
      status: 'available',
    });

    // Create customer
    const customerRef = await db.collection('customers').add({
      tenantId,
      email: 'customer@test.com',
      balance: 50000,
      createdAt: admin.firestore.Timestamp.now(),
    });
    customerId = customerRef.id;
    await db.collection('users').doc(customerId).set({ customerTenantId: tenantId });
  });

  describe('Full Purchase Flow', () => {
    test('creates purchase, allocates inventory, sends notification', async () => {
      const result = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: true,
      });

      expect(result).toMatchObject({
        serviceName: 'Test Service',
        price: 8000,
        profileName: expect.any(String),
        credential: expect.objectContaining({ email: 'account@test.com' }),
        ticketCode: expect.stringMatching(/^TKT-/),
      });
      expect(result.purchaseId).toBeDefined();
      expect(result.newBalance).toBe(42000);

      // Verify purchase document created
      const purchaseDoc = await db.collection('purchases').doc(result.purchaseId).get();
      expect(purchaseDoc.exists).toBe(true);
      expect(purchaseDoc.data()).toMatchObject({
        customerId,
        serviceId,
        tenantId,
        status: 'active',
        price: 8000,
      });

      // Verify account profile updated
      const profileSnap = await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId)
        .collection('profiles').where('status', '==', 'sold').get();
      expect(profileSnap.size).toBe(1);

      // Verify account availableProfiles decremented
      const accountDoc = await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId).get();
      expect(accountDoc.data().availableProfiles).toBe(1);

      // Verify balance transaction created
      const balanceTxn = await db.collection('balanceTransactions').doc(result.purchaseId).get();
      expect(balanceTxn.exists).toBe(true);
      expect(balanceTxn.data().amount).toBe(-8000);
      expect(balanceTxn.data().type).toBe('purchase');

      // Verify public link created
      const publicLinkSnap = await db.collection('public_links').where('purchaseId', '==', result.purchaseId).get();
      expect(publicLinkSnap.size).toBe(1);
    });

    test('handles purchase without code extraction', async () => {
      await db.collection('services').doc(serviceId).update({ hasCodeExtraction: false });

      const result = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: false,
      });

      expect(result.linkTokens).toBeNull();

      const publicLinkSnap = await db.collection('public_links').where('purchaseId', '==', result.purchaseId).get();
      expect(publicLinkSnap.size).toBe(0);
    });

    test('throws INSUFFICIENT_BALANCE when balance too low', async () => {
      await db.collection('customers').doc(customerId).update({ balance: 1000 });

      await expect(processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      })).rejects.toThrow('INSUFFICIENT_BALANCE');
    });

    test('throws SERVICE_EXHAUSTED when no inventory', async () => {
      const profilesSnap = await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId)
        .collection('profiles').get();
      const batch = db.batch();
      profilesSnap.docs.forEach(doc => batch.update(doc.ref, { status: 'sold' }));
      await batch.commit();

      await expect(processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      })).rejects.toThrow('SERVICE_EXHAUSTED');
    });

    test('throws PERMISSION_DENIED for cross-tenant purchase', async () => {
      const otherTenantId = 'other-tenant';
      const otherCustomerRef = await db.collection('customers').add({
        tenantId: otherTenantId,
        email: 'other@test.com',
        balance: 50000,
      });

      await db.collection('users').doc(otherCustomerRef.id).set({ customerTenantId: otherTenantId });

      await expect(processPurchase({
        serviceId,
        tenantId,
        customerId: otherCustomerRef.id,
        customerEmail: 'other@test.com',
      })).rejects.toThrow('PERMISSION_DENIED');
    });

    test('uses promotional price when available', async () => {
      const result = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      });

      expect(result.price).toBe(8000);
      expect(result.newBalance).toBe(42000);
    });

    test('falls back to regular price when no promotional price', async () => {
      await db.collection('services').doc(serviceId).update({ promotionalPrice: null });

      const result = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      });

      expect(result.price).toBe(10000);
      expect(result.newBalance).toBe(40000);
    });
  });

  describe('Inventory Allocation', () => {
    test('allocates from account with multiple profiles', async () => {
      for (let i = 3; i <= 5; i++) {
        await db.collection('services').doc(serviceId)
          .collection('accounts').doc(accountId)
          .collection('profiles').add({
            name: `Profile ${i}`,
            pin: `${i}${i}${i}${i}`,
            status: 'available',
          });
      }

      const result = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      });

      expect(result.profileName).toMatch(/Profile \d/);
      expect(result.profilePin).toMatch(/\d{4}/);
    });
  });

  describe('Idempotency', () => {
    let idempotencyKey;

    beforeEach(() => {
      idempotencyKey = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    });

    test('returns same result for duplicate idempotency key', async () => {
      const result1 = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: true,
        idempotencyKey,
      });

      const result2 = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: true,
        idempotencyKey,
      });

      expect(result2.purchaseId).toBe(result1.purchaseId);
      expect(result2.idempotent).toBe(true);
    });

    test('allows new purchase with different idempotency key', async () => {
      const result1 = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: true,
        idempotencyKey,
      });

      const newKey = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result2 = await processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: true,
        idempotencyKey: newKey,
      });

      expect(result2.purchaseId).not.toBe(result1.purchaseId);
      expect(result2.idempotent).toBe(false);
    });

    test('handles concurrent requests with same idempotency key', async () => {
      const promises = Array(3).fill(null).map(() => processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        hasCodeExtraction: true,
        idempotencyKey,
      }));

      const results = await Promise.all(promises);
      const purchaseIds = results.map(r => r.purchaseId);
      const uniqueIds = [...new Set(purchaseIds)];
      
      expect(uniqueIds.length).toBe(1);
      expect(results.filter(r => r.idempotent).length).toBe(2);
    });

    test('rejects invalid idempotency key format', async () => {
      await expect(processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
        idempotencyKey: 'short',
      })).rejects.toThrow('IDEMPOTENCY_INVALID');
    });
  });

  describe('Stock Management', () => {
    test('decrements stock correctly on purchase', async () => {
      const initialProfiles = 3;
      await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId)
        .update({ availableProfiles: initialProfiles });

      for (let i = 0; i < initialProfiles; i++) {
        await db.collection('services').doc(serviceId)
          .collection('accounts').doc(accountId)
          .collection('profiles').add({
            name: `Profile ${i + 3}`,
            pin: `${i + 3}${i + 3}${i + 3}${i + 3}`,
            status: 'available',
          });
      }

      for (let i = 0; i < initialProfiles; i++) {
        const result = await processPurchase({
          serviceId,
          tenantId,
          customerId,
          customerEmail: 'customer@test.com',
        });
        expect(result.profileName).toBeDefined();
      }

      const accountDoc = await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId).get();
      expect(accountDoc.data().availableProfiles).toBe(0);
    });

    test('throws SERVICE_EXHAUSTED when stock depleted', async () => {
      await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId)
        .update({ availableProfiles: 0 });

      const profilesSnap = await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId)
        .collection('profiles').get();
      const batch = db.batch();
      profilesSnap.docs.forEach(doc => batch.update(doc.ref, { status: 'sold' }));
      await batch.commit();

      await expect(processPurchase({
        serviceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      })).rejects.toThrow('SERVICE_EXHAUSTED');
    });
  });

  describe('Duplicate Detection', () => {
    test('detects duplicate purchase attempts within transaction', async () => {
      const key = `dupe-test-${Date.now()}`;
      
      const results = await Promise.all([
        processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key }),
        processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key }),
        processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key }),
      ]);

      const purchaseIds = results.map(r => r.purchaseId);
      const uniqueIds = [...new Set(purchaseIds)];
      expect(uniqueIds.length).toBe(1);
    });

    test('idempotent result includes idempotent flag', async () => {
      const key = `flag-test-${Date.now()}`;
      
      const result1 = await processPurchase({
        serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key
      });
      expect(result1.idempotent).toBe(false);

      const result2 = await processPurchase({
        serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key
      });
      expect(result2.idempotent).toBe(true);
      expect(result2.purchaseId).toBe(result1.purchaseId);
    });
  });

  describe('Pure handlers (T4.4)', () => {
    const authedContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    test('rejects unauthenticated with shim HttpsError', async () => {
      await expect(processPurchaseHandler({}, { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
      await expect(processBulkPurchaseHandler({}, { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('rejects missing params with invalid-argument', async () => {
      await expect(processPurchaseHandler({ tenantId }, authedContext()))
        .rejects.toMatchObject({ code: 'invalid-argument' });
    });

    test('processPurchase returns the callable envelope shape and writes balanceTransactions deterministically', async () => {
      const result = await processPurchaseHandler(
        { serviceId, tenantId, hasCodeExtraction: true },
        authedContext()
      );

      expect(result).toMatchObject({
        success: true,
        purchaseId: expect.any(String),
        account: expect.objectContaining({ credential: expect.objectContaining({ email: 'account@test.com' }) }),
        newBalance: 42000,
        hasCodeExtraction: true,
        linkToken: expect.any(String),
        message: expect.stringContaining('Compra exitosa'),
      });

      const balanceTxn = await db.collection('balanceTransactions').doc(result.purchaseId).get();
      expect(balanceTxn.exists).toBe(true);
      expect(balanceTxn.data()).toMatchObject({ amount: -8000, type: 'purchase' });
    });

    test('handler + idempotencyKey: duplicate submit charges once (single purchase, cached result)', async () => {
      const idempotencyKey = `handler-idem-${Date.now()}-abcdef`;
      const ctx = authedContext();

      const first = await processPurchaseHandler({ serviceId, tenantId, idempotencyKey }, ctx);
      const second = await processPurchaseHandler({ serviceId, tenantId, idempotencyKey }, ctx);

      expect(second.purchaseId).toBe(first.purchaseId);
      expect(second.newBalance).toBe(first.newBalance);

      const purchasesSnap = await db.collection('purchases')
        .where('customerId', '==', customerId).get();
      expect(purchasesSnap.size).toBe(1);
    });

    test('bulk purchase handler rejects non-reseller with original message', async () => {
      await expect(processBulkPurchaseHandler({ serviceId, tenantId, quantity: 1 }, authedContext()))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'Solo disponible para subdistribuidores' });
    });
  });

  describe('B2a — server-authoritative balance (T1.2)', () => {
    const authedContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });

    test('forged payload balance ignored → outcome governed by server-read balance', async () => {
      await db.collection('customers').doc(customerId).update({ balance: 500 });

      await expect(processPurchaseHandler(
        { serviceId, tenantId, balance: 999999 },
        authedContext()
      )).rejects.toMatchObject({
        code: 'failed-precondition',
        message: 'Saldo insuficiente',
        details: { code: 'SALDO_INSUFICIENTE' },
      });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(500);
      const purchasesSnap = await db.collection('purchases')
        .where('customerId', '==', customerId).get();
      expect(purchasesSnap.size).toBe(0);
    });

    test('insufficient real balance → Spanish error, balance unchanged, no purchase record', async () => {
      await db.collection('customers').doc(customerId).update({ balance: 100 });

      await expect(processPurchaseHandler({ serviceId, tenantId }, authedContext()))
        .rejects.toMatchObject({ code: 'failed-precondition', details: { code: 'SALDO_INSUFICIENTE' } });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(100);
      const purchasesSnap = await db.collection('purchases')
        .where('customerId', '==', customerId).get();
      expect(purchasesSnap.size).toBe(0);
    });

    test.each([
      ['NaN', NaN],
      ['negative', -100],
      ['non-number string', '1000'],
    ])('poisoned customer balance (%s) → SALDO_INVALIDO', async (_label, poisoned) => {
      await db.collection('customers').doc(customerId).update({ balance: poisoned });

      await expect(processPurchaseHandler({ serviceId, tenantId }, authedContext()))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'El saldo de la cuenta es inválido; contactá al soporte',
          details: { code: 'SALDO_INVALIDO' },
        });

      const purchasesSnap = await db.collection('purchases')
        .where('customerId', '==', customerId).get();
      expect(purchasesSnap.size).toBe(0);
    });

    test.each([
      ['NaN', NaN],
      ['non-number string', '1000'],
    ])('bulk purchase poisoned reseller balance (%s) → SALDO_INVALIDO', async (_label, poisoned) => {
      const resellerRef = await db.collection('resellers').add({
        tenantId,
        email: 'bulk@test.com',
        name: 'Bulk Reseller',
        balance: poisoned,
        isActive: true,
        commissionPercent: 10,
      });
      const ctx = { auth: { uid: resellerRef.id, token: { role: 'reseller', email: 'bulk@test.com' } } };

      await expect(processBulkPurchaseHandler({ serviceId, tenantId, quantity: 1 }, ctx))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'El saldo de la cuenta es inválido; contactá al soporte',
          details: { code: 'SALDO_INVALIDO' },
        });

      const resellerDoc = await resellerRef.get();
      expect(Number.isNaN(resellerDoc.data().balance) || typeof resellerDoc.data().balance === 'string').toBe(true);
    });
  });

  describe("B2' — email verification enforcement (E2)", () => {
    const ctxWith = (token) => ({ auth: { uid: customerId, token: { email: 'customer@test.com', ...token } } });
    const unverifiedCtx = () => ctxWith({ email_verified: false });
    const verifiedCtx = () => ctxWith({ email_verified: true });

    test('unauthenticated → 401 unchanged', async () => {
      await expect(processPurchaseHandler({ serviceId, tenantId }, { auth: null }))
        .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });
    });

    test('unverified client → failed-precondition, no side effects (no balance, no purchase, no txns)', async () => {
      await expect(processPurchaseHandler({ serviceId, tenantId }, unverifiedCtx()))
        .rejects.toMatchObject({ code: 'failed-precondition', message: 'Email no verificado' });

      const customerDoc = await db.collection('customers').doc(customerId).get();
      expect(customerDoc.data().balance).toBe(50000);

      const purchasesSnap = await db.collection('purchases')
        .where('customerId', '==', customerId).get();
      expect(purchasesSnap.size).toBe(0);

      const txnSnap = await db.collection('balanceTransactions')
        .where('customerId', '==', customerId).get();
      expect(txnSnap.size).toBe(0);

      const profileSnap = await db.collection('services').doc(serviceId)
        .collection('accounts').doc(accountId)
        .collection('profiles').where('status', '==', 'sold').get();
      expect(profileSnap.size).toBe(0);
    });

    test('verified client (email_verified claim post-OTP) passes the gate', async () => {
      const result = await processPurchaseHandler({ serviceId, tenantId }, verifiedCtx());

      expect(result).toMatchObject({
        success: true,
        purchaseId: expect.any(String),
        newBalance: 42000,
        message: expect.stringContaining('Compra exitosa'),
      });
    });

    test.each(['admin', 'reseller', 'superadmin'])(
      'exempt role %s unverified → proceeds past the gate',
      async (role) => {
        const result = await processPurchaseHandler(
          { serviceId, tenantId },
          ctxWith({ role, email_verified: false })
        );

        expect(result).toMatchObject({ success: true, newBalance: 42000 });
      }
    );
  });

  describe('P0-3 — tenant del recurso comprado (cross-tenant, auditoría A1)', () => {
    const authedContext = () => ({ auth: { uid: customerId, token: { email: 'customer@test.com', email_verified: true } } });
    let otherTenantId;
    let otherServiceId;
    let otherAccountId;

    beforeEach(async () => {
      otherTenantId = `tenant-foreign-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

      const foreignServiceRef = await db.collection('services').add({
        name: 'Foreign Service',
        price: 10000,
        hasCodeExtraction: false,
        rules: 'Foreign rules',
        durationDays: 30,
        tenantId: otherTenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });
      otherServiceId = foreignServiceRef.id;

      const foreignAccountRef = await db.collection('services').doc(otherServiceId).collection('accounts').add({
        credential: { email: 'foreign@test.com', password: 'foreignpass' },
        availableProfiles: 2,
        status: 'available',
        tenantId: otherTenantId,
        createdAt: admin.firestore.Timestamp.now(),
      });
      otherAccountId = foreignAccountRef.id;
      await foreignAccountRef.collection('profiles').add({ name: 'Foreign 1', pin: '9999', status: 'available' });
    });

    async function seedReseller(overrides = {}) {
      return db.collection('resellers').add({
        tenantId,
        email: `bulk-p03-${Date.now()}@test.com`,
        name: 'Bulk P03',
        balance: 100000,
        isActive: true,
        commissionPercent: 10,
        ...overrides,
      });
    }

    const resellerCtx = (uid, email) => ({ auth: { uid, token: { role: 'reseller', email } } });

    test('cliente tenant A compra servicio tenant B → permission-denied, sin débito ni inventario ajeno tocado', async () => {
      await expect(processPurchase({
        serviceId: otherServiceId,
        tenantId,
        customerId,
        customerEmail: 'customer@test.com',
      })).rejects.toThrow('PERMISSION_DENIED');

      await expect(processPurchaseHandler({ serviceId: otherServiceId, tenantId }, authedContext()))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene acceso a este servicio' });

      expect((await db.collection('customers').doc(customerId).get()).data().balance).toBe(50000);
      expect((await db.collection('purchases').where('customerId', '==', customerId).get()).size).toBe(0);
      const foreignSold = await db.collection('services').doc(otherServiceId)
        .collection('accounts').doc(otherAccountId).collection('profiles').where('status', '==', 'sold').get();
      expect(foreignSold.size).toBe(0);
    });

    test('cliente tenant A compra servicio tenant A → OK (paridad)', async () => {
      const result = await processPurchaseHandler({ serviceId, tenantId }, authedContext());
      expect(result).toMatchObject({ success: true, newBalance: 42000 });
      expect((await db.collection('purchases').doc(result.purchaseId).get()).data().tenantId).toBe(tenantId);
    });

    test('bulk: reseller tenant A + servicio tenant B → permission-denied, saldo intacto', async () => {
      const resellerRef = await seedReseller();
      const email = 'bulk-p03-cross@test.com';
      const ctx = resellerCtx(resellerRef.id, email);

      await expect(processBulkPurchase({
        serviceId: otherServiceId,
        tenantId,
        resellerId: resellerRef.id,
        resellerEmail: email,
        resellerName: 'Bulk P03',
        quantity: 1,
        resellerCommissionPercent: 10,
      })).rejects.toThrow('PERMISSION_DENIED');

      await expect(processBulkPurchaseHandler({ serviceId: otherServiceId, tenantId, quantity: 1 }, ctx))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene acceso a este servicio' });

      expect((await resellerRef.get()).data().balance).toBe(100000);
      expect((await db.collection('purchases').where('resellerId', '==', resellerRef.id).get()).size).toBe(0);
    });

    test('bulk: reseller del tenant B con payload tenant A → permission-denied (doc del reseller)', async () => {
      const foreignResellerRef = await seedReseller({ tenantId: otherTenantId, email: 'foreign-bulk@test.com' });

      await expect(processBulkPurchase({
        serviceId,
        tenantId,
        resellerId: foreignResellerRef.id,
        resellerEmail: 'foreign-bulk@test.com',
        resellerName: 'Foreign Bulk',
        quantity: 1,
        resellerCommissionPercent: 10,
      })).rejects.toThrow('PERMISSION_DENIED');

      expect((await foreignResellerRef.get()).data().balance).toBe(100000);
      expect((await db.collection('purchases').where('resellerId', '==', foreignResellerRef.id).get()).size).toBe(0);
    });

    test('bulk: reseller tenant A compra servicio tenant A → OK (paridad)', async () => {
      const resellerRef = await seedReseller();
      const email = 'bulk-p03-ok@test.com';
      const ctx = resellerCtx(resellerRef.id, email);

      const result = await processBulkPurchaseHandler({ serviceId, tenantId, quantity: 1 }, ctx);

      expect(result).toMatchObject({ success: true, quantity: 1, serviceName: 'Test Service' });
      // 8000 (promotional) − 10% comisión = 7200 unitario
      expect((await resellerRef.get()).data().balance).toBe(92800);
      expect((await db.collection('purchases').where('resellerId', '==', resellerRef.id).get()).size).toBe(1);
      expect((await db.collection('purchases').where('resellerId', '==', resellerRef.id).get()).docs[0].data().tenantId)
        .toBe(tenantId);
    });
  });
});
