import assert from 'node:assert/strict';

// Explicitly reviewed replacement; all other collections still use the pinned
// historical fixture plus the separate ticket write closure.
export function applyCustomerPolicy(rules) {
  const from = `      allow create: if request.auth != null && request.auth.uid == customerId
        && request.resource.data.balance == 1000;`;
  const to = `      // Bootstrap (including initial balance and membership) belongs to the API.
      allow create: if false;`;
  assert.equal(rules.split(from).length, 2);
  rules = rules.replace(from, to);
  const update = `      ) && !(request.auth.uid == customerId &&`;
  assert.equal(rules.split(update).length, 2);
  return rules.replace(update, `      ) && request.resource.data.diff(resource.data).affectedKeys()
        .hasOnly(['firstName', 'lastName', 'phone', 'email', 'emailVerified', 'emailNotifications'])
      && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['emailNotifications']) ||
        (request.auth.uid == customerId && request.resource.data.emailNotifications is bool))
      && !(request.auth.uid == customerId &&`);
}

// Only the explicitly authorized credential-read closure, not full CONTRACT.
export function applyInventoryReadPolicy(rules) {
  const from = `      allow read: if (
        (request.auth == null && resource.data.status == 'available') ||
        (request.auth != null && (
          resource.data.status == 'available' ||
          resource.data.soldTo == request.auth.uid ||
          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
        ))
      );`;
  assert.equal(rules.split(from).length, 2);
  rules = rules.replace(from, `      // Inventory contains credentials. Public stock uses the allowlisted API.
      allow read: if request.auth != null && (
        (resource.data.status == 'sold' && resource.data.get('soldTo', null) == request.auth.uid) ||
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
      );`);
  const profiles = `          isAdmin() ||
          resource.data.soldTo == request.auth.uid`;
  assert.equal(rules.split(profiles).length, 2);
  return rules.replace(profiles, `          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId)) ||
          (resource.data.status == 'sold' && resource.data.get('soldTo', null) == request.auth.uid)`);
}
