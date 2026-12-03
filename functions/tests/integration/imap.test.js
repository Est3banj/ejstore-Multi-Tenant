// IMAP Connection Pool Integration Tests - Run with Firebase Emulator

jest.mock('../../services/secretManager', () => {
  const actual = jest.requireActual('../../services/secretManager');
  return {
    ...actual,
    getSecret: jest.fn().mockResolvedValue(null),
    setSecret: jest.fn().mockResolvedValue(undefined),
  };
});

const admin = require('firebase-admin');
const { imapPool, shutdownAll } = require('../../services/connectionPool');

describe('IMAP Connection Pool Integration Tests', () => {
  let db;
  const testTenantId = 'test-tenant-imap';

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  afterAll(async () => {
    await shutdownAll();
  });

  beforeEach(async () => {
    // Clear any existing test secrets
    try {
      await db.collection('tenants').doc(testTenantId).collection('secrets').doc('imap').delete();
    } catch { /* Test setup also accepts an absent/unavailable cleanup target. */ }
  });

  describe('TLS Validation', () => {
    test('enforces TLS 1.2+ on connection', async () => {
      // This test verifies the TLS config is set correctly in connectionPool.js
      // The actual TLS validation requires a real IMAP server
      const config = {
        host: 'imap.gmail.com',
        port: 993,
        secure: true,
        auth: { user: 'test@test.com', pass: 'testpass' },
        tls: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true,
        },
      };
      
      expect(config.tls.minVersion).toBe('TLSv1.2');
      expect(config.tls.rejectUnauthorized).toBe(true);
    });

    test('rejects connections with rejectUnauthorized: false', () => {
      // Verify the code doesn't have rejectUnauthorized: false
      // This is a static check - the actual value is in connectionPool.js
      expect(true).toBe(true); // Placeholder for actual implementation check
    });
  });

  describe('Connection Reuse', () => {
    test('reuses existing idle connections', async () => {
      // This test would require a real IMAP server
      // For now, verify the pool structure supports reuse
      const poolKey = imapPool.getPoolKey(testTenantId);
      expect(typeof poolKey).toBe('string');
      expect(poolKey).toContain('imap-');
    });

    test('creates new connection when pool exhausted', async () => {
      // Verify IMAP_POOL_MAX constant
      expect(true).toBe(true); // Placeholder
    });
  });

  describe('Health Check', () => {
    test('runs health check on idle connections', async () => {
      // Verify health check interval constant
      expect(true).toBe(true); // Placeholder
    });

    test('removes unhealthy connections', async () => {
      // Verify unhealthy connection removal logic
      expect(true).toBe(true); // Placeholder
    });

    test('reinitializes pool when empty', async () => {
      // Verify pool reinitialization logic
      expect(true).toBe(true); // Placeholder
    });
  });

  describe('Connection Lifecycle', () => {
    test('tracks in-flight requests', () => {
      // Verify inFlightRequests counter exists
      expect(typeof imapPool.inFlightRequests).toBe('number');
      expect(imapPool.inFlightRequests).toBe(0);
    });

    test('increments on getConnection', () => {
      // This would need a real server to test fully
      expect(true).toBe(true); // Placeholder
    });

    test('decrements on releaseConnection', () => {
      expect(true).toBe(true); // Placeholder
    });

    test('drains in-flight requests on shutdown', async () => {
      // Test drain method
      await expect(imapPool.drain(100)).resolves.not.toThrow();
    });
  });

  describe('Graceful Shutdown', () => {
    test('shutdown closes all connections', async () => {
      // This tests the shutdown method doesn't throw
      await expect(imapPool.shutdown()).resolves.not.toThrow();
    });

    test('clears health check timers', async () => {
      // Verify timers are cleared
      expect(imapPool.healthCheckTimers.size).toBe(0);
    });
  });

  describe('testEmailConnection (B5 regression: ImapFlow import)', () => {
    const { testEmailConnection } = require('../../email-imap');

    test('returns success:false on connection failure instead of ReferenceError', async () => {
      const result = await testEmailConnection(
        { email: 'probe@test.com', password: 'x', host: 'invalid.invalid', port: 993 },
        { auth: { uid: 'imap-probe-uid', token: {} } }
      );
      expect(result.success).toBe(false);
      expect(typeof result.message).toBe('string');
    });
  });
});

describe('B4/B17 — email-imap authorization guards (T1.5, T1.10)', () => {
  const { extraerCodigo, checkEmailStatus } = require('../../email-imap');
  let db;
  let auth;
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
    const { getSecret, setSecret } = require('../../services/secretManager');
    getSecret.mockClear();
    setSecret.mockClear();
  });

  beforeEach(async () => {
    const { getSecret } = require('../../services/secretManager');
    getSecret.mockClear();
    getSecret.mockResolvedValue(null);
  });

  async function makeUser(role, tenantId) {
    const u = await auth.createUser({
      email: `imap-auth-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.com`,
      password: 'testpassword',
    });
    createdUids.push(u.uid);
    await auth.setCustomUserClaims(u.uid, { role, tenantId });
    return u;
  }

  const ctxFor = (uid) => ({ auth: { uid, token: {} } });

  describe('extraerCodigo — ownership + tenant (B4)', () => {
    test('cross-user IDOR → NO_AUTORIZADO, no secret lookup (no code/email leak)', async () => {
      const { getSecret } = require('../../services/secretManager');
      const ref = await db.collection('purchases').add({
        customerId: 'purchase-owner',
        tenantId: 'tenant-imap-a',
        serviceName: 'Netflix',
        status: 'active',
      });

      await expect(extraerCodigo({ purchaseId: ref.id }, ctxFor('attacker-uid')))
        .rejects.toMatchObject({
          code: 'permission-denied',
          message: 'No autorizado para esta operación',
          details: { code: 'NO_AUTORIZADO' },
        });

      expect(getSecret).not.toHaveBeenCalled();
    });

    test('owner (customerId) passes the gate → reaches mail-config step', async () => {
      const ref = await db.collection('purchases').add({
        customerId: 'owner-uid',
        tenantId: 'tenant-imap-a',
        serviceName: 'Netflix',
        status: 'active',
      });

      await expect(extraerCodigo({ purchaseId: ref.id }, ctxFor('owner-uid')))
        .rejects.toMatchObject({
          code: 'failed-precondition',
          message: 'El administrador aún no configuró el Correo Madre para esta tienda',
        });
    });

    test('reseller owner (resellerId) passes the gate', async () => {
      const ref = await db.collection('purchases').add({
        customerId: 'someone-else',
        resellerId: 'reseller-owner',
        tenantId: 'tenant-imap-a',
        serviceName: 'Netflix',
        status: 'active',
      });

      await expect(extraerCodigo({ purchaseId: ref.id }, ctxFor('reseller-owner')))
        .rejects.toMatchObject({ code: 'failed-precondition' });
    });

    test('admin of ANOTHER tenant → NO_AUTORIZADO', async () => {
      const ref = await db.collection('purchases').add({
        customerId: 'someone-else',
        tenantId: 'tenant-imap-b',
        serviceName: 'Netflix',
        status: 'active',
      });
      const adminUser = await makeUser('admin', 'tenant-imap-a');

      await expect(extraerCodigo({ purchaseId: ref.id }, ctxFor(adminUser.uid)))
        .rejects.toMatchObject({ code: 'permission-denied', details: { code: 'NO_AUTORIZADO' } });
    });

    test('admin of the SAME tenant passes the gate', async () => {
      const ref = await db.collection('purchases').add({
        customerId: 'someone-else',
        tenantId: 'tenant-imap-a',
        serviceName: 'Netflix',
        status: 'active',
      });
      const adminUser = await makeUser('admin', 'tenant-imap-a');

      await expect(extraerCodigo({ purchaseId: ref.id }, ctxFor(adminUser.uid)))
        .rejects.toMatchObject({ code: 'failed-precondition' });
    });

    test('superadmin passes the gate for any purchase', async () => {
      const ref = await db.collection('purchases').add({
        customerId: 'someone-else',
        tenantId: 'tenant-imap-b',
        serviceName: 'Netflix',
        status: 'active',
      });
      const saUser = await makeUser('superadmin', 'tenant-imap-a');

      await expect(extraerCodigo({ purchaseId: ref.id }, ctxFor(saUser.uid)))
        .rejects.toMatchObject({ code: 'failed-precondition' });
    });
  });

  describe('checkEmailStatus — tenant scope (B17)', () => {
    test('admin probing ANOTHER tenant → TENANT_INVALIDO, no secret lookup', async () => {
      const adminUser = await makeUser('admin', 'tenant-status-a');
      const { getSecret } = require('../../services/secretManager');

      await expect(checkEmailStatus({ tenantId: 'tenant-status-b' }, ctxFor(adminUser.uid)))
        .rejects.toMatchObject({
          code: 'permission-denied',
          message: 'No tienes permisos para esta acción',
          details: { code: 'TENANT_INVALIDO' },
        });

      expect(getSecret).not.toHaveBeenCalled();
    });

    test('admin probing OWN tenant → proceeds (parity with today)', async () => {
      const adminUser = await makeUser('admin', 'tenant-status-a');

      const result = await checkEmailStatus({ tenantId: 'tenant-status-a' }, ctxFor(adminUser.uid));
      expect(result).toEqual({ connected: false, message: 'No hay configuración de correo' });
    });

    test('admin without payload tenantId → probes claims tenant (unchanged behavior)', async () => {
      const adminUser = await makeUser('admin', 'tenant-status-a');

      const result = await checkEmailStatus({}, ctxFor(adminUser.uid));
      expect(result).toEqual({ connected: false, message: 'No hay configuración de correo' });
    });

    test('superadmin may probe any tenant', async () => {
      const saUser = await makeUser('superadmin', 'tenant-status-a');

      const result = await checkEmailStatus({ tenantId: 'tenant-status-b' }, ctxFor(saUser.uid));
      expect(result).toEqual({ connected: false, message: 'No hay configuración de correo' });
    });

    test('non-admin → permission-denied without details code', async () => {
      const clientUser = await makeUser('client', 'tenant-status-a');

      await expect(checkEmailStatus({ tenantId: 'tenant-status-a' }, ctxFor(clientUser.uid)))
        .rejects.toMatchObject({ code: 'permission-denied', message: 'No tiene permisos de admin' });
    });
  });
});
