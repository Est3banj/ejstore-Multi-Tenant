import assert from 'node:assert/strict';

export function applyRechargePolicy(rules) {
  const from = `      allow create: if request.auth != null;
      allow update: if request.auth != null && (
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(resource.data.tenantId))
      );
      allow delete: if isSuperadmin();`;
  assert.equal(rules.split(from).length, 2, 'Recharge write anchor must be unique');
  return rules.replace(from, `      // API owns requests, financial transitions, leases and channel receipts.
      allow create, update, delete: if false;`);
}
