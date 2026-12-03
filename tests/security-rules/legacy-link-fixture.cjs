// All IDs/data in this file are synthetic. No local demo/config/env is loaded.
function syntheticFixture() {
  const now = Date.parse('2026-11-28T16:00:00Z');
  const safe = { tenantId: 'tenant-a', serviceId: 'service-a', purchaseId: 'purchase-a', accountId: 'account-a', profileId: 'profile-a', assignmentId: 'receipt-7', accountIndex: 0, resellerId: 'owner-a', status: 'active', createdAt: new Date(now - 86400000).toISOString(), expiresAt: new Date(now + 86400000).toISOString() };
  const documents = [
    { path: 'tenants/tenant-a', data: { isActive: true } },
    { path: 'services/service-a', data: { tenantId: 'tenant-a', active: false } },
    { path: 'purchases/purchase-a', data: { tenantId: 'tenant-a', serviceId: 'service-a', customerId: 'owner-a', resellerId: 'owner-a', status: 'active', type: 'bulk', profiles: [{ accountId: 'account-a', profileId: 'profile-a', assignmentId: 'receipt-7' }, { accountId: 'account-a', profileId: 'profile-b', assignmentId: 'receipt-19' }] } },
    { path: 'services/service-a/accounts/account-a', data: { tenantId: 'tenant-a', status: 'available' } },
    { path: 'services/service-a/accounts/account-a/profiles/profile-a', data: { status: 'sold', soldTo: 'owner-a', purchaseId: 'receipt-7' } },
    { path: 'services/service-a/accounts/account-a/profiles/profile-b', data: { status: 'sold', soldTo: 'owner-a', purchaseId: 'receipt-19' } },
  ];
  return { project: 'demo-ejstore-links-review', now, documents, links: [
    { id: 'SyntheticSafeCapability01', data: { ...safe } },
    { id: 'SyntheticRepairCapability', data: { ...safe, tenantId: undefined, assignmentId: undefined } },
    { id: 'SyntheticExpiredCapability', data: { ...safe, expiresAt: new Date(now).toISOString() } },
    { id: 'SyntheticRevokedCapability', data: { ...safe, status: 'revoked' } },
    { id: 'SyntheticReviewCapability', data: { ...safe, purchaseId: undefined } },
    { id: 'SyntheticOrphanCapability', data: { ...safe, purchaseId: 'missing' } },
  ] };
}
module.exports = { syntheticFixture };
