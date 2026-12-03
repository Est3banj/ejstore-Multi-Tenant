import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readBaseline } from './baseline.mjs';
import { applyCustomerPolicy, applyInventoryReadPolicy } from './customer-policy.mjs';
import { applyRechargePolicy } from './recharge-policy.mjs';

// Reviewed scope guard: tickets + customer bootstrap/profile + recharge writes.
// Inventory credential reads additionally carry the explicitly reviewed closure.
export async function readTicketRules() {
  const baseline = await readBaseline();
  const from = `      allow create: if request.auth != null;
      allow update: if request.auth != null && (
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(resource.data.tenantId)) ||
        request.auth.uid == resource.data.userId
      );
      allow delete: if isSuperadmin();`;
  const to = `      // API server (Admin SDK) owns identity, transitions and delivery receipts.
      // Applies to every client role, including admins and superadmins.
      allow create, update, delete: if false;`;
  assert.equal(baseline.split(from).length, 2, 'Ticket policy anchor must be unique');
  const active = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
  // Only these two reviewed update anchors lose trailing whitespace. Keep the
  // pinned fixture intact and the complete active-policy comparison byte-exact.
  const updateWhitespace = '      allow update: if request.auth != null && (\n        isSuperadmin() || \n        (isAdmin() && isTenantAdminFor(resource.data.tenantId))';
  assert.equal(baseline.split(updateWhitespace).length, 3);
  const expected = applyInventoryReadPolicy(applyRechargePolicy(applyCustomerPolicy(baseline.replace(from, to))))
    .replaceAll(updateWhitespace, updateWhitespace.replace('|| \n', '||\n'));
  assert.equal(active, expected, 'Review active rules scope before accepting other changes');
  return active;
}
