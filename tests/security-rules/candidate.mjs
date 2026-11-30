import assert from 'node:assert/strict';
import { readTicketRules } from './ticket-policy.mjs';

// CONTRACT candidate only, constructed in memory from the hash-pinned audit
// baseline plus reviewed ticket hardening. NOT referenced by firebase.json.
// Promote only after the compatibility gates in STAGE2.md have been met.
export async function readCandidate() {
  let rules = await readTicketRules();
  const replaceOnce = (from, to) => {
    assert.equal(rules.split(from).length, 2, 'Candidate baseline anchor must occur exactly once');
    rules = rules.replace(from, to);
  };
  // Credential reads are already closed in active rules; remaining CONTRACT
  // changes below are still in-memory only (profile writes and bearer links).
  replaceOnce(`        allow create: if request.auth != null && isAdmin();`, `        allow create: if request.auth != null && (
          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
        );`);
  replaceOnce(`          resource.data.status == 'sold' ? resource.data.soldTo == request.auth.uid : isAdmin()`, `          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId)) ||
          (resource.data.status == 'sold' && resource.data.get('soldTo', null) == request.auth.uid &&
            request.resource.data.diff(resource.data).affectedKeys().hasOnly(['name', 'pin']))`);
  replaceOnce(`        allow delete: if request.auth != null && isAdmin();`, `        allow delete: if request.auth != null && (
          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
        );`);
  replaceOnce(`      allow get: if true;
      allow list: if request.auth != null && (
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(resource.data.tenantId)) ||
        request.auth.uid == resource.data.resellerId
      );
      allow create: if request.auth != null && (
        isSuperadmin() ||
        request.auth.uid == request.resource.data.resellerId
      );
      allow update: if false;
      allow delete: if isSuperadmin();`, `      // Bearer links are resolved/created exclusively through the server API.
      allow read, write: if false;`);
  return rules;
}
