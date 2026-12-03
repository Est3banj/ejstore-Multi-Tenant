// Auth Integration Tests - Run with Firebase Emulator
// These tests require the Firebase Emulator to be running:
// npm run emulator:data (in functions directory)

const admin = require('firebase-admin');
const { setUserClaims, getUserClaims, revokeRefreshTokens } = require('../../services/customClaims');
const { requireVerifiedClient } = require('../../services/authVerification');
const { HttpsError } = require('../../services/httpsError');

describe('Auth Integration Tests', () => {
  let auth;

  beforeAll(() => {
    // Initialize admin SDK for emulator
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    auth = admin.auth();
  });

  afterAll(async () => {
    // Clean up test users
    const users = await auth.listUsers(100);
    for (const user of users.users) {
      if (user.email?.startsWith('test-') || user.uid.startsWith('test-')) {
        await auth.deleteUser(user.uid).catch(() => {});
      }
    }
  });

  beforeEach(async () => {
    // Clear auth emulator
    const users = await auth.listUsers(100);
    for (const user of users.users) {
      if (user.email?.startsWith('test-') || user.uid.startsWith('test-')) {
        await auth.deleteUser(user.uid).catch(() => {});
      }
    }
  });

  describe('Custom Claims Flow', () => {
    test('sets and retrieves custom claims for user', async () => {
      // Create test user
      const user = await auth.createUser({
        email: 'test-claims@example.com',
        password: 'testpassword',
        displayName: 'Test User',
      });

      // Set custom claims
      const claims = {
        tenantId: 'tenant-123',
        role: 'admin',
        permissions: ['read', 'write', 'delete'],
      };
      await setUserClaims(user.uid, claims);

      // Retrieve and verify claims
      const retrievedClaims = await getUserClaims(user.uid);
      expect(retrievedClaims).toEqual(expect.objectContaining({
        tenantId: 'tenant-123',
        role: 'admin',
        permissions: ['read', 'write', 'delete'],
      }));

      // Verify token contains claims
      const token = await auth.createCustomToken(user.uid);
      expect(token).toBeDefined();
    });

    test('revokes refresh tokens', async () => {
      const user = await auth.createUser({
        email: 'test-revoke@example.com',
        password: 'testpassword',
      });

      await setUserClaims(user.uid, { tenantId: 'tenant-123', role: 'client' });
      await revokeRefreshTokens(user.uid);

      // Token revocation is async, verify no error thrown
      const retrievedClaims = await getUserClaims(user.uid);
      expect(retrievedClaims.tenantId).toBe('tenant-123');
    });

    test('adds user to tenant with role', async () => {
      const user = await auth.createUser({
        email: 'test-add-tenant@example.com',
        password: 'testpassword',
      });

      await setUserClaims(user.uid, {
        tenantId: 'tenant-456',
        role: 'reseller',
        permissions: ['purchase', 'manage_accounts'],
      });

      const claims = await getUserClaims(user.uid);
      expect(claims.tenantId).toBe('tenant-456');
      expect(claims.role).toBe('reseller');
    });

    test('removes user from tenant', async () => {
      const user = await auth.createUser({
        email: 'test-remove-tenant@example.com',
        password: 'testpassword',
      });

      await setUserClaims(user.uid, { tenantId: 'tenant-123', role: 'admin' });
      await auth.setCustomUserClaims(user.uid, {});

      const claims = await getUserClaims(user.uid);
      expect(claims).toEqual({});
    });

    test('handles multiple users with different tenants', async () => {
      const user1 = await auth.createUser({ email: 'test-user1@example.com', password: 'testpassword' });
      const user2 = await auth.createUser({ email: 'test-user2@example.com', password: 'testpassword' });

      await setUserClaims(user1.uid, { tenantId: 'tenant-1', role: 'admin' });
      await setUserClaims(user2.uid, { tenantId: 'tenant-2', role: 'client' });

      const claims1 = await getUserClaims(user1.uid);
      const claims2 = await getUserClaims(user2.uid);

      expect(claims1.tenantId).toBe('tenant-1');
      expect(claims2.tenantId).toBe('tenant-2');
    });
  });

  describe('Token Verification', () => {
    test('verifies ID token with custom claims', async () => {
      const user = await auth.createUser({
        email: 'test-verify@example.com',
        password: 'testpassword',
      });

      await setUserClaims(user.uid, { tenantId: 'tenant-123', role: 'admin' });

      // Create custom token
      const customToken = await auth.createCustomToken(user.uid);
      expect(customToken).toBeDefined();
    });

    test('verifies custom claims are included in token', async () => {
      const user = await auth.createUser({
        email: 'test-token-claims@example.com',
        password: 'testpassword',
      });

      await setUserClaims(user.uid, { tenantId: 'tenant-999', role: 'superadmin' });
      const customToken = await auth.createCustomToken(user.uid, { tenantId: 'tenant-999', role: 'superadmin' });

      expect(customToken).toBeDefined();
    });
  });

  describe('Role Validation', () => {
    test('accepts valid roles', async () => {
      const validRoles = ['superadmin', 'admin', 'reseller', 'client'];
      
      for (const role of validRoles) {
        const user = await auth.createUser({
          email: `test-${role}@example.com`,
          password: 'testpassword',
        });
        await setUserClaims(user.uid, { tenantId: 'tenant-123', role });
        const claims = await getUserClaims(user.uid);
        expect(claims.role).toBe(role);
      }
    });

    test('rejects invalid role in setUserClaims', async () => {
      const user = await auth.createUser({
        email: 'test-invalid-role@example.com',
        password: 'testpassword',
      });

      await expect(setUserClaims(user.uid, { tenantId: 'tenant-123', role: 'invalid' }))
        .rejects.toThrow('Invalid role');
    });
  });

  describe('requireVerifiedClient (authVerification)', () => {
    test('sin contexto/auth → unauthenticated', () => {
      expect(() => requireVerifiedClient(null)).toThrow(HttpsError);
      expect(() => requireVerifiedClient({})).toThrow(HttpsError);
      try {
        requireVerifiedClient({});
      } catch (error) {
        expect(error.code).toBe('unauthenticated');
        expect(error.message).toBe('Debe iniciar sesión');
      }
    });

    test('cliente sin verificar → failed-precondition', () => {
      try {
        requireVerifiedClient({ auth: { uid: 'u1', token: { email_verified: false } } });
        throw new Error('should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(HttpsError);
        expect(error.code).toBe('failed-precondition');
        expect(error.message).toBe('Email no verificado');
      }
    });

    test('cliente verificado → pasa sin lanzar', () => {
      expect(() =>
        requireVerifiedClient({ auth: { uid: 'u1', token: { email_verified: true } } })
      ).not.toThrow();
    });

    test('roles exentos (admin/reseller/superadmin) → pasan sin email_verified', () => {
      for (const role of ['admin', 'reseller', 'superadmin']) {
        expect(() =>
          requireVerifiedClient({ auth: { uid: 'u1', token: { role, email_verified: false } } })
        ).not.toThrow();
      }
    });
  });

  describe('B12 — getUserRoleHandler self-or-superadmin (T1.9)', () => {
    const { getUserRoleHandler } = require('../../auth');

    async function makeUser(prefix, claims) {
      const user = await auth.createUser({
        email: `test-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`,
        password: 'testpassword',
      });
      if (claims) await auth.setCustomUserClaims(user.uid, claims);
      return user;
    }

    test('arbitrary uid → NO_AUTORIZADO, no role/tenant returned', async () => {
      const caller = await makeUser('gr-caller', { role: 'client', tenantId: 'tenant-1' });
      const target = await makeUser('gr-target', { role: 'admin', tenantId: 'tenant-2' });

      await expect(getUserRoleHandler({ uid: target.uid }, { auth: { uid: caller.uid, token: {} } }))
        .rejects.toMatchObject({
          code: 'permission-denied',
          message: 'No autorizado para esta operación',
          details: { code: 'NO_AUTORIZADO' },
        });
    });

    test('caller without claims querying another uid → NO_AUTORIZADO (fail-closed)', async () => {
      const caller = await makeUser('gr-noclaims', null);
      const target = await makeUser('gr-t2', { role: 'admin', tenantId: 'tenant-2' });

      await expect(getUserRoleHandler({ uid: target.uid }, { auth: { uid: caller.uid, token: {} } }))
        .rejects.toMatchObject({ code: 'permission-denied', details: { code: 'NO_AUTORIZADO' } });
    });

    test('self query returns own role data as today', async () => {
      const caller = await makeUser('gr-self', { role: 'admin', tenantId: 'tenant-1', permissions: ['read'] });

      const result = await getUserRoleHandler({ uid: caller.uid }, { auth: { uid: caller.uid, token: {} } });

      expect(result).toEqual({ role: 'admin', tenantId: 'tenant-1', permissions: ['read'] });
    });

    test('superadmin may query any uid', async () => {
      const superadmin = await makeUser('gr-sa', { role: 'superadmin', tenantId: 'tenant-1' });
      const target = await makeUser('gr-any', { role: 'reseller', tenantId: 'tenant-2' });

      const result = await getUserRoleHandler({ uid: target.uid }, { auth: { uid: superadmin.uid, token: {} } });

      expect(result).toEqual({ role: 'reseller', tenantId: 'tenant-2', permissions: [] });
    });
  });
});
