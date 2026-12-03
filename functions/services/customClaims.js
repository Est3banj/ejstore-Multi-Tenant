const { auth } = require('../config');

async function setUserClaims(uid, claims) {
  const { tenantId, role, permissions } = claims;
  
  if (!tenantId || !role) {
    throw new Error('tenantId and role are required');
  }

  const validRoles = ['superadmin', 'admin', 'reseller', 'client'];
  if (!validRoles.includes(role)) {
    throw new Error(`Invalid role: ${role}. Must be one of: ${validRoles.join(', ')}`);
  }

  const customClaims = {
    tenantId,
    role,
    permissions: Array.isArray(permissions) ? permissions : [],
  };

  await auth.setCustomUserClaims(uid, customClaims);
  return customClaims;
}

async function getUserClaims(uid) {
  try {
    const user = await auth.getUser(uid);
    return user.customClaims || {};
  } catch (error) {
    console.error(`[customClaims] Failed to get claims for ${uid}:`, error.message);
    throw error;
  }
}

async function revokeRefreshTokens(uid) {
  try {
    await auth.revokeRefreshTokens(uid);
    return true;
  } catch (error) {
    console.error(`[customClaims] Failed to revoke tokens for ${uid}:`, error.message);
    throw error;
  }
}

async function addUserToTenant(uid, tenantId, role, permissions = []) {
  return await setUserClaims(uid, { tenantId, role, permissions });
}

async function removeUserFromTenant(uid) {
  await auth.setCustomUserClaims(uid, {});
  return true;
}

module.exports = {
  setUserClaims,
  getUserClaims,
  revokeRefreshTokens,
  addUserToTenant,
  removeUserFromTenant,
};
