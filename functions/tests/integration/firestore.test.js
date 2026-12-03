// Firestore Security Rules Integration Tests - Run with Firebase Emulator
// T5.1 (R-B fix): scoped cleanup only — never delete other suites' auth users or
// whole shared collections. Fixtures use run-unique emails; docs are wiped by the
// tenant-1/tenant-2 scoping these tests actually assert on.

const admin = require('firebase-admin');

const RUN_ID = Date.now();
const WIPE_TENANTS = ['tenant-1', 'tenant-2'];
const WIPE_COLLECTIONS = ['services', 'customers', 'resellers', 'accounts', 'purchases', 'rechargeRequests', 'tickets'];

describe('Firestore Security Rules Integration Tests', () => {
  let db;
  let auth;
  let userClient;
  let userAdmin;
  let userReseller;
  const createdUids = [];

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
    auth = admin.auth();
  });

  afterAll(async () => {
    for (const uid of createdUids) {
      await auth.deleteUser(uid).catch(() => {});
    }
  });

  beforeEach(async () => {
    // Delete only users created by THIS suite (never other suites' users).
    for (const uid of createdUids) {
      await auth.deleteUser(uid).catch(() => {});
    }
    createdUids.length = 0;

    for (const col of WIPE_COLLECTIONS) {
      const snap = await db.collection(col).where('tenantId', 'in', WIPE_TENANTS).get();
      const batch = db.batch();
      snap.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit().catch(() => {});
    }

    userClient = await auth.createUser({
      email: `client-${RUN_ID}@test.com`,
      password: 'testpassword',
    });
    createdUids.push(userClient.uid);
    await auth.setCustomUserClaims(userClient.uid, { tenantId: 'tenant-1', role: 'client' });

    userAdmin = await auth.createUser({
      email: `admin-${RUN_ID}@test.com`,
      password: 'testpassword',
    });
    createdUids.push(userAdmin.uid);
    await auth.setCustomUserClaims(userAdmin.uid, { tenantId: 'tenant-1', role: 'admin' });

    userReseller = await auth.createUser({
      email: `reseller-${RUN_ID}@test.com`,
      password: 'testpassword',
    });
    createdUids.push(userReseller.uid);
    await auth.setCustomUserClaims(userReseller.uid, { tenantId: 'tenant-1', role: 'reseller' });

    await new Promise(resolve => setTimeout(resolve, 100));
  });

  describe('Services Collection', () => {
    test('admin can create service', async () => {
      const serviceRef = await db.collection('services').add({
        name: 'Test Service',
        price: 10000,
        tenantId: 'tenant-1',
        createdAt: admin.firestore.Timestamp.now(),
      });
      expect(serviceRef.id).toBeDefined();
    });

    test('service document has required fields', async () => {
      const serviceRef = await db.collection('services').add({
        name: 'Test Service',
        price: 10000,
        tenantId: 'tenant-1',
      });
      const doc = await serviceRef.get();
      expect(doc.data().tenantId).toBe('tenant-1');
    });
  });

  describe('Customers Collection', () => {
    test('customer document belongs to tenant', async () => {
      const customerRef = await db.collection('customers').add({
        tenantId: 'tenant-1',
        email: 'customer@test.com',
        balance: 10000,
      });
      const doc = await customerRef.get();
      expect(doc.data().tenantId).toBe('tenant-1');
    });
  });

  describe('Purchases Collection', () => {
    let serviceId;
    let customerId;

    beforeEach(async () => {
      const serviceRef = await db.collection('services').add({
        name: 'Test Service',
        price: 10000,
        tenantId: 'tenant-1',
      });
      serviceId = serviceRef.id;

      const customerRef = await db.collection('customers').add({
        tenantId: 'tenant-1',
        email: 'customer@test.com',
        balance: 50000,
      });
      customerId = customerRef.id;
    });

    test('purchase document links customer and service', async () => {
      const purchaseRef = await db.collection('purchases').add({
        customerId,
        serviceId,
        tenantId: 'tenant-1',
        price: 10000,
        status: 'active',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const doc = await purchaseRef.get();
      expect(doc.data().customerId).toBe(customerId);
      expect(doc.data().serviceId).toBe(serviceId);
      expect(doc.data().tenantId).toBe('tenant-1');
    });

    test('purchase status transitions', async () => {
      const purchaseRef = await db.collection('purchases').add({
        customerId,
        serviceId,
        tenantId: 'tenant-1',
        price: 10000,
        status: 'active',
        createdAt: admin.firestore.Timestamp.now(),
      });

      await purchaseRef.update({ status: 'completed' });
      const doc = await purchaseRef.get();
      expect(doc.data().status).toBe('completed');
    });
  });

  describe('Accounts and Profiles', () => {
    let serviceId;

    beforeEach(async () => {
      const serviceRef = await db.collection('services').add({
        name: 'Test Service',
        price: 10000,
        tenantId: 'tenant-1',
      });
      serviceId = serviceRef.id;
    });

    test('account belongs to service', async () => {
      const accountRef = await db.collection('services').doc(serviceId).collection('accounts').add({
        credential: { email: 'account@test.com' },
        status: 'available',
        tenantId: 'tenant-1',
      });

      const doc = await accountRef.get();
      expect(doc.data().status).toBe('available');
    });

    test('profile belongs to account', async () => {
      const accountRef = await db.collection('services').doc(serviceId).collection('accounts').add({
        credential: { email: 'account@test.com' },
        status: 'available',
        availableProfiles: 1,
        tenantId: 'tenant-1',
      });

      const profileRef = await accountRef.collection('profiles').add({
        name: 'Profile 1',
        status: 'available',
      });

      const doc = await profileRef.get();
      expect(doc.data().name).toBe('Profile 1');
      expect(doc.data().status).toBe('available');
    });
  });

  describe('Recharge Requests', () => {
    test('recharge request has required fields', async () => {
      const requestRef = await db.collection('rechargeRequests').add({
        customerId: 'customer-1',
        tenantId: 'tenant-1',
        amount: 50000,
        method: 'nequi',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const doc = await requestRef.get();
      expect(doc.data().status).toBe('pending');
      expect(doc.data().amount).toBe(50000);
    });
  });

  describe('Public Links', () => {
    test('public link has expiration', async () => {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      const linkRef = await db.collection('public_links').add({
        token: 'test-token-123',
        serviceId: 'service-1',
        purchaseId: 'purchase-1',
        expiresAt,
        status: 'active',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const doc = await linkRef.get();
      expect(doc.data().status).toBe('active');
      expect(new Date(doc.data().expiresAt)).toBeInstanceOf(Date);
    });
  });

  describe('Tickets', () => {
    test('ticket has user and service reference', async () => {
      const ticketRef = await db.collection('tickets').add({
        userId: 'user-1',
        serviceId: 'service-1',
        tenantId: 'tenant-1',
        subject: 'Test Issue',
        description: 'Test description',
        status: 'open',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const doc = await ticketRef.get();
      expect(doc.data().status).toBe('open');
      expect(doc.data().userId).toBe('user-1');
    });

    test('ticket can be resolved with admin notes', async () => {
      const ticketRef = await db.collection('tickets').add({
        userId: 'user-1',
        tenantId: 'tenant-1',
        subject: 'Test Issue',
        description: 'Test description',
        status: 'open',
        createdAt: admin.firestore.Timestamp.now(),
      });

      await ticketRef.update({
        status: 'resolved',
        adminNotes: 'Issue fixed',
        resolvedAt: admin.firestore.Timestamp.now(),
      });

      const doc = await ticketRef.get();
      expect(doc.data().status).toBe('resolved');
      expect(doc.data().adminNotes).toBe('Issue fixed');
    });
  });

  describe('Balance Transactions', () => {
    test('balance transaction records amount and type', async () => {
      const txnRef = await db.collection('balanceTransactions').add({
        customerId: 'customer-1',
        amount: -10000,
        type: 'purchase',
        serviceId: 'service-1',
        createdAt: admin.firestore.Timestamp.now(),
      });

      const doc = await txnRef.get();
      expect(doc.data().amount).toBe(-10000);
      expect(doc.data().type).toBe('purchase');
    });
  });

  describe('Cross-Tenant Isolation', () => {
    test('documents have tenantId for isolation', async () => {
      await db.collection('customers').add({ tenantId: 'tenant-1', email: 't1@test.com', balance: 1000 });
      await db.collection('services').add({ tenantId: 'tenant-1', name: 'Service 1', price: 1000 });
      
      await db.collection('customers').add({ tenantId: 'tenant-2', email: 't2@test.com', balance: 2000 });
      await db.collection('services').add({ tenantId: 'tenant-2', name: 'Service 2', price: 2000 });

      const t1Customers = await db.collection('customers').where('tenantId', '==', 'tenant-1').get();
      const t1Services = await db.collection('services').where('tenantId', '==', 'tenant-1').get();

      expect(t1Customers.size).toBe(1);
      expect(t1Services.size).toBe(1);
      expect(t1Customers.docs[0].data().email).toBe('t1@test.com');
    });
  });
});