const { setUserClaims, getUserClaims, revokeRefreshTokens, addUserToTenant, removeUserFromTenant } = require('../../../services/customClaims');
const admin = require('firebase-admin');

describe('customClaims service', () => {
  let mockAuth;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth = admin.auth();
  });

  describe('setUserClaims', () => {
    test('sets custom claims with tenantId and role', async () => {
      mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
      const claims = { tenantId: 'tenant-123', role: 'admin', permissions: ['read', 'write'] };
      const result = await setUserClaims('user-123', claims);
      expect(mockAuth.setCustomUserClaims).toHaveBeenCalledWith('user-123', {
        tenantId: 'tenant-123',
        role: 'admin',
        permissions: ['read', 'write'],
      });
      expect(result).toEqual({
        tenantId: 'tenant-123',
        role: 'admin',
        permissions: ['read', 'write'],
      });
    });

    test('sets default empty permissions when not provided', async () => {
      mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
      const claims = { tenantId: 'tenant-123', role: 'client' };
      const result = await setUserClaims('user-123', claims);
      expect(result.permissions).toEqual([]);
    });

    test('throws error when tenantId is missing', async () => {
      const claims = { role: 'admin' };
      await expect(setUserClaims('user-123', claims)).rejects.toThrow('tenantId and role are required');
    });

    test('throws error when role is missing', async () => {
      const claims = { tenantId: 'tenant-123' };
      await expect(setUserClaims('user-123', claims)).rejects.toThrow('tenantId and role are required');
    });

    test('throws error for invalid role', async () => {
      const claims = { tenantId: 'tenant-123', role: 'invalid-role' };
      await expect(setUserClaims('user-123', claims)).rejects.toThrow('Invalid role: invalid-role');
    });

    test('accepts all valid roles', async () => {
      mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
      const validRoles = ['superadmin', 'admin', 'reseller', 'client'];
      for (const role of validRoles) {
        const claims = { tenantId: 'tenant-123', role };
        const result = await setUserClaims('user-123', claims);
        expect(result.role).toBe(role);
      }
    });

    test('propagates auth errors', async () => {
      mockAuth.setCustomUserClaims.mockRejectedValue(new Error('Auth error'));
      await expect(setUserClaims('user-123', { tenantId: 't1', role: 'admin' })).rejects.toThrow('Auth error');
    });
  });

  describe('getUserClaims', () => {
    test('returns custom claims for user', async () => {
      mockAuth.getUser.mockResolvedValue({ customClaims: { tenantId: 'tenant-123', role: 'admin' } });
      const result = await getUserClaims('user-123');
      expect(mockAuth.getUser).toHaveBeenCalledWith('user-123');
      expect(result).toEqual({ tenantId: 'tenant-123', role: 'admin' });
    });

    test('returns empty object when no custom claims', async () => {
      mockAuth.getUser.mockResolvedValue({ customClaims: null });
      const result = await getUserClaims('user-123');
      expect(result).toEqual({});
    });

    test('returns empty object when customClaims is undefined', async () => {
      mockAuth.getUser.mockResolvedValue({});
      const result = await getUserClaims('user-123');
      expect(result).toEqual({});
    });

    test('propagates auth errors', async () => {
      mockAuth.getUser.mockRejectedValue(new Error('User not found'));
      await expect(getUserClaims('user-123')).rejects.toThrow('User not found');
    });
  });

  describe('revokeRefreshTokens', () => {
    test('revokes refresh tokens for user', async () => {
      mockAuth.revokeRefreshTokens.mockResolvedValue(undefined);
      const result = await revokeRefreshTokens('user-123');
      expect(mockAuth.revokeRefreshTokens).toHaveBeenCalledWith('user-123');
      expect(result).toBe(true);
    });

    test('propagates auth errors', async () => {
      mockAuth.revokeRefreshTokens.mockRejectedValue(new Error('Auth error'));
      await expect(revokeRefreshTokens('user-123')).rejects.toThrow('Auth error');
    });
  });

  describe('addUserToTenant', () => {
    test('adds user to tenant with role and permissions', async () => {
      mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
      const result = await addUserToTenant('user-123', 'tenant-123', 'admin', ['read', 'write']);
      expect(mockAuth.setCustomUserClaims).toHaveBeenCalledWith('user-123', {
        tenantId: 'tenant-123',
        role: 'admin',
        permissions: ['read', 'write'],
      });
      expect(result).toEqual({
        tenantId: 'tenant-123',
        role: 'admin',
        permissions: ['read', 'write'],
      });
    });

    test('uses empty permissions array by default', async () => {
      mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
      await addUserToTenant('user-123', 'tenant-123', 'client');
      expect(mockAuth.setCustomUserClaims).toHaveBeenCalledWith('user-123', {
        tenantId: 'tenant-123',
        role: 'client',
        permissions: [],
      });
    });
  });

  describe('removeUserFromTenant', () => {
    test('removes all custom claims for user', async () => {
      mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
      const result = await removeUserFromTenant('user-123');
      expect(mockAuth.setCustomUserClaims).toHaveBeenCalledWith('user-123', {});
      expect(result).toBe(true);
    });

    test('propagates auth errors', async () => {
      mockAuth.setCustomUserClaims.mockRejectedValue(new Error('Auth error'));
      await expect(removeUserFromTenant('user-123')).rejects.toThrow('Auth error');
    });
  });
});