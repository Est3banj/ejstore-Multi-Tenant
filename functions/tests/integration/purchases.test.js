// Purchases Integration Tests - Run with Firebase Emulator
// These tests require the Firebase Emulator to be running

const admin = require('firebase-admin');
jest.mock('../../services/notificationService', () => ({ sendPurchaseNotifications: jest.fn(async () => {}) }));
const { processPurchase, processBulkPurchase } = require('../../services/purchaseService');
const handlers = require('../../purchases');
const processPurchaseHandler = (data, context) => handlers.processPurchase({ idempotencyKey: `fin2_${require('node:crypto').randomUUID()}`, ...data }, context);
const processBulkPurchaseHandler = (data, context) => handlers.processBulkPurchase({ idempotencyKey: `fin2_${require('node:crypto').randomUUID()}`, ...data }, context);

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
      idempotencyKey = `fin2_idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

      const newKey = `fin2_idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

  describe('Durable financial identity', () => {
    const key = () => `fin2_${require('node:crypto').randomUUID()}`;
    const receipts = actor => db.collection('financialReceipts').where('actorId', '==', actor).get();
    const buy = overrides => processPurchase({ serviceId, tenantId, customerId, ...overrides });
    test('real HTTP/Bearer requires stable key and maps payload conflict to exact 409', async () => {
      const user = await admin.auth().createUser({ uid: customerId, email: `${customerId}@example.test`, password: 'synthetic-password123', emailVerified: true });
      const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: 'synthetic-password123', returnSecureToken: true }),
      });
      const { idToken } = await login.json();
      expect(idToken).toBeTruthy();
      const server = require('node:http').createServer(require('../../../api/src/app').createApp());
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      const call = async data => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/processPurchase`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify({ data }),
        });
        return { status: response.status, body: await response.json() };
      };
      try {
        expect((await call({ serviceId, tenantId })).status).toBe(400);
        const payload = { serviceId, tenantId, idempotencyKey: key() };
        const first = await call(payload);
        expect(first.status).toBe(200);
        expect((await call(payload)).body.result.purchaseId).toBe(first.body.result.purchaseId);
        const conflict = await call({ ...payload, serviceId: 'other-service' });
        expect(conflict).toMatchObject({ status: 409, body: { error: { code: 'already-exists', details: { code: 'IDEMPOTENCY_CONFLICT' } } } });
        expect(JSON.stringify(conflict)).not.toContain('password123');
        await state();
      } finally { await new Promise(resolve => server.close(resolve)); await admin.auth().deleteUser(user.uid); }
    });
    async function state(actor = customerId, count = 1, balance = 42000, stock = 1) {
      const wallet = await db.collection(actor === customerId ? 'customers' : 'resellers').doc(actor).get();
      expect(wallet.data().balance).toBe(balance);
      const purchases = await db.collection('purchases').where('customerId', '==', actor).get();
      const ledger = await db.collection('balanceTransactions').where('customerId', '==', actor).get();
      expect(purchases.size).toBe(count);
      expect(ledger.docs.map(d => d.id).sort()).toEqual(purchases.docs.map(d => d.id).sort());
      expect((await receipts(actor)).size).toBe(count);
      const account = db.collection('services').doc(serviceId).collection('accounts').doc(accountId);
      expect((await account.get()).data().availableProfiles).toBe(stock);
      expect((await account.collection('profiles').where('status', '==', 'sold').get()).size).toBe(2 - stock);
    }
    test('cache expiry/deletion and catalog price changes cannot change committed result or debit', async () => {
      const idempotencyKey = key();
      const first = await buy({ idempotencyKey });
      const cache = db.collection('idempotency').doc(`${tenantId}:${idempotencyKey}`);
      await cache.set({ status: 'done', result: { credential: 'NEVER_REPLAY' }, expiresAt: admin.firestore.Timestamp.fromMillis(1) });
      await db.collection('services').doc(serviceId).update({ price: 999999, promotionalPrice: 999999 });
      for (const remove of [false, true]) {
        if (remove) await cache.delete();
        const replay = await buy({ idempotencyKey });
        expect(replay).toMatchObject({ purchaseId: first.purchaseId, price: 8000, newBalance: 42000, credential: first.credential, idempotent: true });
      }
      const receipt = (await receipts(customerId)).docs[0].data();
      expect(receipt.expiresAt).toBeUndefined();
      expect(JSON.stringify(receipt)).not.toMatch(/password123|1234|5678|account@test/);
      await state();
    });
    test.each(['service', 'actor', 'operation'])('same key different %s rejects exact conflict without disclosure/debit', async kind => {
      const idempotencyKey = key();
      await buy({ idempotencyKey });
      let retry;
      if (kind === 'service') retry = buy({ idempotencyKey, serviceId: 'different-service' });
      if (kind === 'actor') {
        const other = db.collection('customers').doc();
        await other.set({ tenantId, balance: 50000 });
        await db.collection('users').doc(other.id).set({ customerTenantId: tenantId });
        retry = buy({ idempotencyKey, customerId: other.id });
      }
      if (kind === 'operation') {
        await db.collection('resellers').doc(customerId).set({ tenantId, balance: 100000, isActive: true });
        retry = processBulkPurchase({ serviceId, tenantId, resellerId: customerId, quantity: 1, idempotencyKey });
      }
      await expect(retry).rejects.toMatchObject({ code: 'already-exists', details: { code: 'IDEMPOTENCY_CONFLICT' } });
      await state();
    });
    test.each(['cache-present', 'cache-expired', 'cache-absent'])('old unbound key %s fails closed without adopting history', async mode => {
      const idempotencyKey = 'old-request-key-123456';
      if (mode !== 'cache-absent') await db.collection('idempotency').doc(`${tenantId}:${idempotencyKey}`).set({
        status: 'done', result: { purchaseId: 'unproven', credential: 'PRIVATE' }, expiresAt: admin.firestore.Timestamp.fromMillis(mode === 'cache-expired' ? 1 : Date.now() + 100000),
      });
      await expect(buy({ idempotencyKey })).rejects.toMatchObject({ details: { code: 'IDEMPOTENCY_LEGACY_UNVERIFIABLE' } });
      await state(customerId, 0, 50000, 2);
    });
    test('reserved key with legacy cache is also unverifiable', async () => {
      const idempotencyKey = key();
      await db.collection('idempotency').doc(`${tenantId}:${idempotencyKey}`).set({ status: 'processing' });
      await expect(buy({ idempotencyKey })).rejects.toMatchObject({ details: { code: 'IDEMPOTENCY_LEGACY_UNVERIFIABLE' } });
      await state(customerId, 0, 50000, 2);
    });
    test('expired orphan transport lease recovers; later retries replay only', async () => {
      const idempotencyKey = key();
      const binding = require('node:crypto').createHash('sha256').update(JSON.stringify([2, customerId, tenantId, 'purchase', [serviceId, customerId, 1]])).digest('hex');
      await db.collection('idempotency').doc(`${tenantId}:${idempotencyKey}`).create({
        transportVersion: 2, binding, owner: 'crashed-owner', status: 'processing', expiresAt: admin.firestore.Timestamp.fromMillis(1),
      });
      const first = await buy({ idempotencyKey });
      expect((await buy({ idempotencyKey })).purchaseId).toBe(first.purchaseId);
      await state();
    });
    test('transport cleanup failure after commit cannot fail success or release financial identity', async () => {
      const idempotencyKey = key();
      const original = db.runTransaction.bind(db);
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(callback => original(async tx => {
        tx.delete = () => { throw new Error('cleanup fault'); };
        return callback(tx);
      }));
      let first;
      try { first = await buy({ idempotencyKey }); } finally { spy.mockRestore(); }
      expect(first.newBalance).toBe(42000);
      expect((await db.collection('idempotency').doc(`${tenantId}:${idempotencyKey}`).get()).exists).toBe(true);
      expect((await buy({ idempotencyKey })).purchaseId).toBe(first.purchaseId);
      await state();
    });
    test('paused owner after lease takeover cannot delete newer claim or debit twice', async () => {
      const idempotencyKey = key();
      const claim = db.collection('idempotency').doc(`${tenantId}:${idempotencyKey}`);
      const run = db.runTransaction.bind(db);
      const barrier = () => {
        let enter, release;
        return { entered: new Promise(resolve => { enter = resolve; }),
          wait: new Promise(resolve => { release = resolve; }),
          enter: () => enter(), release: () => release() };
      };
      const old = barrier(), fresh = barrier();
      let transactions = 0;
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(async callback => {
        transactions++;
        // First business transaction pauses before acquiring Firestore locks.
        // Second call takes over the expired claim, then pauses its business tx.
        const pause = transactions === 1 ? old : transactions === 3 ? fresh : null;
        if (pause) { pause.enter(); await pause.wait; }
        return run(callback);
      });
      let first, second;
      try {
        first = buy({ idempotencyKey });
        await old.entered;
        const originalOwner = (await claim.get()).data().owner;
        await claim.update({ expiresAt: admin.firestore.Timestamp.fromMillis(1) });
        second = buy({ idempotencyKey });
        await fresh.entered;
        const newOwner = (await claim.get()).data().owner;
        expect(newOwner).not.toBe(originalOwner);
        old.release();
        const committed = await first;
        expect((await claim.get()).data().owner).toBe(newOwner);
        fresh.release();
        expect(await second).toMatchObject({ purchaseId: committed.purchaseId, idempotent: true, newBalance: 42000 });
        expect((await claim.get()).exists).toBe(false);
        await state();
      } finally {
        old.release(); fresh.release();
        await Promise.allSettled([first, second].filter(Boolean));
        spy.mockRestore();
      }
    });
    test.each(['links', 'notification', 'commit-response'])('postcommit %s failure replays committed finances without repeating delivery', async fault => {
      const idempotencyKey = key();
      let spy;
      if (fault === 'links') {
        const proto = Object.getPrototypeOf(db.collection('public_links').doc('test'));
        const original = proto.create;
        spy = jest.spyOn(proto, 'create').mockImplementation(function (...args) {
          if (this.path.startsWith('public_links/')) throw new Error('postcommit fault');
          return original.apply(this, args);
        });
      } else if (fault === 'notification') {
        require('../../services/notificationService').sendPurchaseNotifications.mockRejectedValueOnce(new Error('postcommit fault'));
      } else {
        const original = db.runTransaction.bind(db);
        spy = jest.spyOn(db, 'runTransaction').mockImplementationOnce(async callback => { await original(callback); throw new Error('postcommit fault'); });
      }
      try { await expect(buy({ idempotencyKey })).rejects.toThrow('postcommit fault'); }
      finally { spy?.mockRestore(); }
      await state();
      const replay = await buy({ idempotencyKey });
      expect(replay).toMatchObject({ newBalance: 42000, idempotent: true });
      await state();
    });
    test('receipt write fault rolls back everything; retry same key safely succeeds', async () => {
      const idempotencyKey = key();
      const original = db.runTransaction.bind(db);
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(callback => original(async tx => {
        const create = tx.create.bind(tx);
        tx.create = (ref, data) => { if (ref.path.startsWith('financialReceipts/')) throw new Error('receipt fault'); return create(ref, data); };
        return callback(tx);
      }));
      try { await expect(buy({ idempotencyKey })).rejects.toThrow('receipt fault'); }
      finally { spy.mockRestore(); }
      await state(customerId, 0, 50000, 2);
      await buy({ idempotencyKey });
      await state();
    });
    test.each(['owner', 'tenant'])('reassigned profile %s refuses replay credentials, no second debit', async field => {
      const idempotencyKey = key();
      const first = await buy({ idempotencyKey });
      await db.collection('services').doc(serviceId).collection('accounts').doc(accountId).collection('profiles').doc(first.profileId).update(field === 'owner' ? { soldTo: 'other-owner' } : { tenantId: 'foreign' });
      await expect(buy({ idempotencyKey })).rejects.toThrow('PERMISSION_DENIED');
      await state();
    });
    test('membership changing to another valid tenant during replay refuses credentials without new finances', async () => {
      const idempotencyKey = key();
      await buy({ idempotencyKey });
      const original = db.runTransaction.bind(db);
      let injected = false;
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(async callback => {
        injected = true;
        const batch = db.batch();
        batch.update(db.collection('users').doc(customerId), { customerTenantId: 'new-tenant' });
        batch.update(db.collection('customers').doc(customerId), { tenantId: 'new-tenant' });
        await batch.commit();
        return original(callback);
      });
      try { await expect(buy({ idempotencyKey })).rejects.toThrow('PERMISSION_DENIED'); }
      finally { spy.mockRestore(); }
      expect(injected).toBe(true);
      await state();
    });
    test.each(['tenant', 'active', 'service-tenant', 'service-active', 'registry'])('bulk %s revocation after precheck is rejected atomically', async field => {
      const reseller = db.collection('resellers').doc();
      await reseller.set({ tenantId, balance: 100000, isActive: true, commissionPercent: 10 });
      await db.collection('users').doc(reseller.id).set({ role: 'reseller', tenantId });
      const original = db.runTransaction.bind(db);
      let injected = false;
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(async callback => {
        injected = true;
        if (field === 'tenant') await reseller.update({ tenantId: 'foreign' });
        if (field === 'active') await reseller.update({ isActive: false });
        if (field === 'service-tenant') await db.collection('services').doc(serviceId).update({ tenantId: 'foreign' });
        if (field === 'service-active') await db.collection('services').doc(serviceId).update({ active: false });
        if (field === 'registry') await db.collection('users').doc(reseller.id).update({ role: 'client' });
        return original(callback);
      });
      try { await expect(processBulkPurchase({ serviceId, tenantId, resellerId: reseller.id, quantity: 2, idempotencyKey: key() })).rejects.toThrow(
        field === 'active' ? 'RESELLER_INACTIVE' : field === 'service-active' ? 'SERVICE_INACTIVE' : 'PERMISSION_DENIED'); }
      finally { spy.mockRestore(); }
      expect(injected).toBe(true);
      await state(reseller.id, 0, 100000, 2);
    });
    test('bulk exact replay after postcommit failure, quantity/beneficiary changes conflict', async () => {
      const reseller = db.collection('resellers').doc();
      await reseller.set({ tenantId, balance: 100000, isActive: true, commissionPercent: 10 });
      const payload = { serviceId, tenantId, resellerId: reseller.id, quantity: 2, customerName: 'Beneficiary', idempotencyKey: key() };
      require('../../services/notificationService').sendPurchaseNotifications.mockRejectedValueOnce(new Error('bulk notification fault'));
      await expect(processBulkPurchase(payload)).rejects.toThrow('bulk notification fault');
      const replay = await processBulkPurchase(payload);
      expect(replay).toMatchObject({ newBalance: 85600, totalPrice: 14400, quantity: 2, idempotent: true });
      expect(replay.profiles).toHaveLength(2);
      for (const overrides of [{ quantity: 1 }, { customerName: 'Other' }]) {
        await expect(processBulkPurchase({ ...payload, ...overrides })).rejects.toMatchObject({ details: { code: 'IDEMPOTENCY_CONFLICT' } });
      }
      await state(reseller.id, 1, 85600, 0);
    });
    test('existing 100 percent reseller commission preserves zero wholesale debit and durable replay', async () => {
      const reseller = db.collection('resellers').doc();
      await reseller.set({ tenantId, balance: 100000, isActive: true, commissionPercent: 100 });
      const payload = { serviceId, tenantId, resellerId: reseller.id, quantity: 2, idempotencyKey: key() };
      const first = await processBulkPurchase(payload);
      expect(first).toMatchObject({ wholesalePrice: 0, totalPrice: 0, newBalance: 100000 });
      expect((await processBulkPurchase(payload)).purchaseId).toBe(first.purchaseId);
      expect((await db.collection('balanceTransactions').doc(first.purchaseId).get()).data().amount === 0).toBe(true);
      await state(reseller.id, 1, 100000, 0);
    });
    test.each(['balance', 'stock', 'receipt', 'account-tenant', 'profile-tenant', 'parent-active', 'parent-status'])('bulk %s fault leaves no partial purchase or durable receipt', async fault => {
      const reseller = db.collection('resellers').doc();
      await reseller.set({ tenantId, balance: fault === 'balance' ? NaN : 100000, isActive: true, commissionPercent: 10 });
      const account = db.collection('services').doc(serviceId).collection('accounts').doc(accountId);
      if (fault === 'stock') await account.update({ availableProfiles: 1 });
      if (fault === 'account-tenant') await account.update({ tenantId: 'foreign' });
      if (fault === 'parent-active') await account.update({ active: false });
      if (fault === 'parent-status') await account.update({ status: 'suspended' });
      if (fault === 'profile-tenant') for (const profile of (await account.collection('profiles').get()).docs) await profile.ref.update({ tenantId: 'foreign' });
      let spy;
      if (fault === 'receipt') {
        const original = db.runTransaction.bind(db);
        spy = jest.spyOn(db, 'runTransaction').mockImplementation(callback => original(async tx => {
          tx.create = () => { throw new Error('receipt fault'); };
          return callback(tx);
        }));
      }
      try { await expect(processBulkPurchase({ serviceId, tenantId, resellerId: reseller.id, quantity: 2, idempotencyKey: key() })).rejects.toThrow(
        fault === 'balance' ? 'BALANCE_INVALID' : ['stock', 'parent-active', 'parent-status'].includes(fault) ? 'STOCK_INSUFFICIENT' : fault === 'receipt' ? 'receipt fault' : 'PERMISSION_DENIED'); }
      finally { spy?.mockRestore(); }
      expect((await receipts(reseller.id)).size).toBe(0);
      expect((await db.collection('purchases').where('customerId', '==', reseller.id).get()).size).toBe(0);
      expect((await db.collection('balanceTransactions').where('customerId', '==', reseller.id).get()).size).toBe(0);
      expect((await account.collection('profiles').where('status', '==', 'sold').get()).size).toBe(0);
      expect((await reseller.get()).data().balance).toBe(fault === 'balance' ? NaN : 100000);
      expect((await account.get()).data().availableProfiles).toBe(fault === 'stock' ? 1 : 2);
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
    async function assertFinancialState(count, initialStock = 2) {
      const purchases = await db.collection('purchases').where('customerId', '==', customerId).get();
      const ledger = await db.collection('balanceTransactions').where('customerId', '==', customerId).get();
      const account = db.collection('services').doc(serviceId).collection('accounts').doc(accountId);
      const sold = await account.collection('profiles').where('status', '==', 'sold').get();
      expect(purchases.size).toBe(count);
      expect(ledger.size).toBe(count);
      expect(sold.size).toBe(count);
      expect((await db.collection('customers').doc(customerId).get()).data().balance).toBe(50000 - 8000 * count);
      expect((await account.get()).data().availableProfiles).toBe(initialStock - count);
      expect(ledger.docs.map(doc => doc.id).sort()).toEqual(purchases.docs.map(doc => doc.id).sort());
      for (const entry of ledger.docs) expect(entry.data()).toMatchObject({ amount: -8000, type: 'purchase', purchaseId: entry.id });
      expect(new Set(sold.docs.map(doc => doc.data().purchaseId)).size).toBe(count);
    }

    test('detects duplicate purchase attempts within transaction', async () => {
      const key = `fin2_dupe-test-${Date.now()}`;
      
      const results = await Promise.all([
        processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key }),
        processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key }),
        processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key }),
      ]);

      const purchaseIds = results.map(r => r.purchaseId);
      const uniqueIds = [...new Set(purchaseIds)];
      expect(uniqueIds.length).toBe(1);
      expect(results.filter(result => result.idempotent)).toHaveLength(2);
      await assertFinancialState(1);
    });

    test.each(Array.from({ length: 6 }, (_, sample) => sample))('same-key contention preserves one debit/ledger/allocation sample %i', async () => {
      const key = `fin2_same-key-${Date.now()}`;
      const results = await Promise.all(Array.from({ length: 3 }, () => processPurchase({
        serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: key,
      })));
      expect(new Set(results.map(result => result.purchaseId)).size).toBe(1);
      expect(results.filter(result => result.idempotent)).toHaveLength(2);
      expect((await db.collection('financialReceipts').where('actorId', '==', customerId).get()).size).toBe(1);
      await assertFinancialState(1);
    });

    test.each([1, 2])('different keys with %i available profiles preserve balance and scarce stock', async stock => {
      const account = db.collection('services').doc(serviceId).collection('accounts').doc(accountId);
      if (stock === 1) {
        const profiles = await account.collection('profiles').get();
        await profiles.docs[0].ref.update({ status: 'unavailable' });
        await account.update({ availableProfiles: 1 });
      }
      const results = await Promise.allSettled([0, 1].map(index => processPurchase({
        serviceId, tenantId, customerId, customerEmail: 'customer@test.com', idempotencyKey: `fin2_different-${Date.now()}-${index}`,
      })));
      const success = results.filter(result => result.status === 'fulfilled');
      expect(success).toHaveLength(stock);
      expect(new Set(success.map(result => result.value.purchaseId)).size).toBe(stock);
      for (const failure of results.filter(result => result.status === 'rejected')) expect(failure.reason.message).toBe('SERVICE_EXHAUSTED');
      await assertFinancialState(stock, stock);
    });

    test('ledger failure rolls back balance, purchase and allocation', async () => {
      const original = db.runTransaction.bind(db);
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(callback => original(async transaction => {
        const set = transaction.set.bind(transaction);
        transaction.set = (ref, ...args) => {
          if (ref.path.startsWith('balanceTransactions/')) throw new Error('injected ledger failure');
          return set(ref, ...args);
        };
        return callback(transaction);
      }));
      try {
        await expect(processPurchase({ serviceId, tenantId, customerId, customerEmail: 'customer@test.com' })).rejects.toThrow('injected ledger failure');
      } finally { spy.mockRestore(); }
      await assertFinancialState(0);
    });

    test('idempotent result includes idempotent flag', async () => {
      const key = `fin2_flag-test-${Date.now()}`;
      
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
      const idempotencyKey = `fin2_handler-idem-${Date.now()}-abcdef`;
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
      expect((await db.collection('balanceTransactions').doc(result.purchaseId).get()).data())
        .toMatchObject({ customerId: resellerRef.id, purchaseId: result.purchaseId, amount: -7200, type: 'bulk_purchase' });
    });

    test('bulk: same-key contention commits one debit, allocation and ledger', async () => {
      const resellerRef = await seedReseller();
      const idempotencyKey = `fin2_bulk-contention-${Date.now()}`;
      const results = await Promise.all([0, 1, 2].map(() => processBulkPurchase({
        serviceId, tenantId, resellerId: resellerRef.id, quantity: 1,
        resellerCommissionPercent: 10, idempotencyKey,
      })));
      expect(new Set(results.map(result => result.purchaseId)).size).toBe(1);
      expect(results.filter(result => result.idempotent)).toHaveLength(2);
      expect((await resellerRef.get()).data().balance).toBe(92800);
      const purchases = await db.collection('purchases').where('resellerId', '==', resellerRef.id).get();
      const ledger = await db.collection('balanceTransactions').where('customerId', '==', resellerRef.id).get();
      expect(purchases.size).toBe(1);
      expect(ledger.size).toBe(1);
      expect(ledger.docs[0].id).toBe(results[0].purchaseId);
      expect(ledger.docs[0].data()).toMatchObject({ amount: -7200, type: 'bulk_purchase', purchaseId: results[0].purchaseId });
      const account = db.collection('services').doc(serviceId).collection('accounts').doc(accountId);
      const sold = await account.collection('profiles').where('status', '==', 'sold').get();
      expect(sold.size).toBe(1);
      expect(sold.docs[0].data().purchaseId).toBe(purchases.docs[0].data().profiles[0].assignmentId);
      expect((await account.get()).data().availableProfiles).toBe(1);
    });

    test('bulk: ledger failure rolls back the entire two-profile purchase', async () => {
      const resellerRef = await seedReseller();
      const original = db.runTransaction.bind(db);
      const spy = jest.spyOn(db, 'runTransaction').mockImplementation(callback => original(async transaction => {
        const set = transaction.set.bind(transaction);
        transaction.set = (ref, ...args) => {
          if (ref.path.startsWith('balanceTransactions/')) throw new Error('injected bulk ledger failure');
          return set(ref, ...args);
        };
        return callback(transaction);
      }));
      try {
        await expect(processBulkPurchase({ serviceId, tenantId, resellerId: resellerRef.id, quantity: 2,
          resellerCommissionPercent: 10 })).rejects.toThrow('injected bulk ledger failure');
      } finally { spy.mockRestore(); }
      expect((await resellerRef.get()).data().balance).toBe(100000);
      expect((await db.collection('purchases').where('resellerId', '==', resellerRef.id).get()).size).toBe(0);
      expect((await db.collection('balanceTransactions').where('customerId', '==', resellerRef.id).get()).size).toBe(0);
      const account = db.collection('services').doc(serviceId).collection('accounts').doc(accountId);
      expect((await account.get()).data().availableProfiles).toBe(2);
      expect((await account.collection('profiles').where('status', '==', 'sold').get()).size).toBe(0);
    });
  });
});
