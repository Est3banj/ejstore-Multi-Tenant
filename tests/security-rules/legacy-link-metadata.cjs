// Offline projection only. This is NOT a Firestore/export reader. Never enumerate
// document values: even a credential getter must not be evaluated by this adapter.
const fields = {
  public_links: ['tenantId', 'serviceId', 'purchaseId', 'accountId', 'profileId', 'assignmentId', 'accountIndex', 'resellerId', 'status', 'revoked', 'revokedAt', 'createdAt', 'expiresAt'],
  purchases: ['tenantId', 'serviceId', 'customerId', 'resellerId', 'status', 'accountId', 'profileId', 'createdAt', 'expiresAt', 'type'],
  tenants: ['isActive'],
  services: ['tenantId'],
  accounts: ['tenantId', 'status', 'soldTo', 'purchaseId', 'assignedAt', 'expiresAt'],
  profiles: ['tenantId', 'status', 'soldTo', 'purchaseId', 'assignedAt', 'expiresAt'],
};
function project(data, keys) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  return Object.fromEntries(keys.filter(key => Object.hasOwn(data, key)).map(key => [key, data[key]]));
}
function projectMetadata(path, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
  const parts = path.split('/');
  const kind = parts.length === 2 && ['public_links', 'purchases', 'tenants', 'services'].includes(parts[0]) ? parts[0]
    : parts.length === 4 && parts[0] === 'services' && parts[2] === 'accounts' ? 'accounts'
      : parts.length === 6 && parts[0] === 'services' && parts[2] === 'accounts' && parts[4] === 'profiles' ? 'profiles' : null;
  if (!kind) throw new Error('UNSUPPORTED_METADATA_PATH');
  const result = project(data, fields[kind]);
  if (kind === 'purchases' && Array.isArray(data.profiles)) {
    result.profiles = data.profiles.map(row => project(row, ['accountId', 'profileId', 'assignmentId']));
  }
  return result;
}
module.exports = { projectMetadata };
