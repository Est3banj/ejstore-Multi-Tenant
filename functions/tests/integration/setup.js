// Integration test setup for Firebase Emulator
// This file configures the test environment for integration tests

// Vercel runtime parity: monitoring is a no-op (D10). Must be set at load time,
// before any test module requires functions/services/monitoring.js (NO_OP is
// evaluated at module load).
process.env.SKIP_GCP_MONITORING = process.env.SKIP_GCP_MONITORING || '1';

const admin = require('firebase-admin');

beforeAll(() => {
  // Set emulator environment variables
  process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || 'localhost:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || 'localhost:9099';
  process.env.FUNCTIONS_EMULATOR_HOST = 'localhost:5001';
  process.env.PUBSUB_EMULATOR_HOST = 'localhost:8085';
});

afterAll(() => {
  // No testEnv.cleanup() — the firebase functions test SDK was removed in T4.5
  // (no wrapped callables remain).
});

// Global test utilities
global.testUtils = {
  createTestUser: async (claims = {}) => {
    const auth = admin.auth();
    const user = await auth.createUser({
      email: `test-${Date.now()}@example.com`,
      password: 'testpassword',
    });
    if (Object.keys(claims).length > 0) {
      await auth.setCustomUserClaims(user.uid, claims);
    }
    return user;
  },

  createTestService: async (overrides = {}) => {
    const db = admin.firestore();
    const serviceRef = await db.collection('services').add({
      name: 'Test Service',
      price: 10000,
      promotionalPrice: 8000,
      hasCodeExtraction: true,
      rules: 'Test rules',
      durationDays: 30,
      tenantId: 'tenant-test',
      createdAt: admin.firestore.Timestamp.now(),
      ...overrides,
    });
    return { id: serviceRef.id, ...overrides };
  },

  createTestAccount: async (serviceId, overrides = {}) => {
    const db = admin.firestore();
    const accountRef = await db.collection('services').doc(serviceId).collection('accounts').add({
      credential: { email: 'account@test.com', password: 'password123' },
      availableProfiles: 2,
      status: 'available',
      tenantId: 'tenant-test',
      createdAt: admin.firestore.Timestamp.now(),
      ...overrides,
    });
    return { id: accountRef.id, ...overrides };
  },

  createTestProfile: async (serviceId, accountId, overrides = {}) => {
    const db = admin.firestore();
    const profileRef = await db.collection('services').doc(serviceId)
      .collection('accounts').doc(accountId)
      .collection('profiles').add({
        name: 'Profile 1',
        pin: '1234',
        status: 'available',
        ...overrides,
      });
    return { id: profileRef.id, ...overrides };
  },

  createTestCustomer: async (overrides = {}) => {
    const db = admin.firestore();
    const customerRef = await db.collection('customers').add({
      tenantId: 'tenant-test',
      email: 'customer@test.com',
      balance: 50000,
      createdAt: admin.firestore.Timestamp.now(),
      ...overrides,
    });
    return { id: customerRef.id, ...overrides };
  },

  clearCollection: async (collectionName) => {
    const db = admin.firestore();
    const snap = await db.collection(collectionName).get();
    const batch = db.batch();
    snap.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  },

  clearAllCollections: async () => {
    const collections = [
      'services', 'customers', 'resellers', 'accounts', 
      'purchases', 'balanceTransactions', 'rechargeRequests', 
      'public_links', 'telegram_messages', 'telegram_notifications', 
      'tickets'
    ];
    for (const col of collections) {
      await global.testUtils.clearCollection(col);
    }
  },
};

module.exports = {};
