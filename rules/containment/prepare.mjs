import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = fileURLToPath(new URL('.', import.meta.url));
const sha = x => createHash('sha256').update(x).digest('hex');
const baselinePath = 'tests/security-rules/fixtures/audited-original.rules';
const baseline = readFileSync(root + baselinePath, 'utf8');
const remote = JSON.parse(readFileSync(dir + 'remote-baseline.json'));
assert.equal(sha(baseline), remote.sha256);
assert.equal(sha(baseline), 'c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c');
assert.equal(remote.exactFixtureMatch, true);
assert.equal(remote.releaseStableAcrossRead, true);
// Local preparation is pinned to the documented baseline; freshness is a publication gate.
assert.equal(remote.rulesetName, 'projects/ejstore-web/rulesets/a6c1de22-ebfa-47ca-9e84-4b8f1f2000a4');

// Exact reviewed substitutions; reverse reconstruction preserves every out-of-scope byte.
export const replacements = [
  [`      allow read: if (
        (request.auth == null && resource.data.status == 'available') ||
        (request.auth != null && (
          resource.data.status == 'available' ||
          resource.data.soldTo == request.auth.uid ||
          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
        ))
      );`, `      allow read: if request.auth != null &&
        get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId is string &&
        get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId.size() > 0 && (
        (resource.data.status == 'sold' && resource.data.get('soldTo', null) == request.auth.uid) ||
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
      );`],
  [`        allow read: if request.auth != null && (
          isAdmin() ||
          resource.data.soldTo == request.auth.uid
        );`, `        allow read: if request.auth != null &&
          get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId is string &&
          get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId.size() > 0 && (
          isSuperadmin() ||
          (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId)) ||
          (resource.data.status == 'sold' && resource.data.get('soldTo', null) == request.auth.uid)
        );`],
];
const helpers = `    // Inventory authority is the service, before AND after an atomic write.
    function validInventoryTenant(d) {
      return d.get('tenantId', null) is string && d.tenantId.size() > 0;
    }

    function managesInventoryTenant(d) {
      return request.auth != null && validInventoryTenant(d) &&
        (isSuperadmin() || (isAdmin() && isTenantAdminFor(d.tenantId)));
    }

    function managesInventory(serviceId) {
      let parent = /databases/$(database)/documents/services/$(serviceId);
      return managesInventoryTenant(getAfter(parent).data) &&
        (!exists(parent) || managesInventoryTenant(get(parent).data));
    }

    function validInventoryChild(serviceId) {
      return !('tenantId' in request.resource.data) ||
        request.resource.data.tenantId ==
          getAfter(/databases/$(database)/documents/services/$(serviceId)).data.tenantId;
    }

`;
replacements.push(['    // ========== SERVICES ==========', helpers + '    // ========== SERVICES ==========']);
const serviceStart = baseline.indexOf('    match /services/{serviceId} {');
const serviceEnd = baseline.indexOf('    // ========== BANNERS');
const serviceBefore = baseline.slice(serviceStart, serviceEnd);
let serviceAfter = serviceBefore.replace(`request.auth != null && (
        isSuperadmin() || 
        (isAdmin() && isTenantAdminFor(request.resource.data.tenantId))
      )`, 'managesInventoryTenant(request.resource.data)');
serviceAfter = serviceAfter.replace(`request.auth != null && (
        isSuperadmin() || 
        (isAdmin() && isTenantAdminFor(resource.data.tenantId))
      )`, `(request.auth != null && (isSuperadmin() || managesInventoryTenant(resource.data))) &&
        validInventoryTenant(request.resource.data) &&
        (isSuperadmin() || request.resource.data.tenantId == resource.data.tenantId)`);
serviceAfter = serviceAfter.replace(`request.auth != null && (
        isSuperadmin() || 
        (isAdmin() && isTenantAdminFor(resource.data.tenantId))
      )`, '(request.auth != null && (isSuperadmin() || managesInventoryTenant(resource.data)))');
replacements.push([serviceBefore, serviceAfter]);
for (const verb of ['create', 'update']) replacements.push([
  `      allow ${verb}: if request.auth != null && (
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId))
      );`,
  `      allow ${verb}: if managesInventory(serviceId) && validInventoryChild(serviceId);`,
]);
replacements.push([
  `      allow delete: if request.auth != null && (
        isSuperadmin() ||
        (isAdmin() && isTenantAdminFor(get(/databases/$(database)/documents/services/$(serviceId)).data.tenantId) && resource.data.status != 'sold')
      );`,
  `      allow delete: if managesInventory(serviceId) &&
        (isSuperadmin() || resource.data.status != 'sold');`,
]);
replacements.push([
  `        allow create: if request.auth != null && isAdmin();
        allow update: if request.auth != null && (
          resource.data.status == 'sold' ? resource.data.soldTo == request.auth.uid : isAdmin()
        );
        allow delete: if request.auth != null && isAdmin();`,
  `        allow create: if managesInventory(serviceId) && validInventoryChild(serviceId);
        allow update: if managesInventory(serviceId) && validInventoryChild(serviceId);
        allow delete: if managesInventory(serviceId);`,
]);
let candidate = baseline;
for (const [before, after] of replacements) {
  assert.equal(candidate.split(before).length, 2, 'Expected unique reviewed scope');
  candidate = candidate.replace(before, after);
}
let restored = candidate;
for (const [before, after] of [...replacements].reverse()) restored = restored.replace(after, before);
assert.equal(restored, baseline, 'Out-of-scope bytes changed');
assert.equal(candidate.includes('{document=**}'), false, 'Unexpected overlapping wildcard');
writeFileSync(dir + 'firestore.containment.rules', candidate);
let diff;
try { diff = execFileSync('git', ['diff', '--no-index', '--no-ext-diff', '--', root + baselinePath, dir + 'firestore.containment.rules'], {encoding:'utf8'}); }
catch (error) { assert.equal(error.status, 1); diff = error.stdout; }
diff = diff.replaceAll(root, '/');
writeFileSync(dir + 'baseline-to-containment.patch', diff);
const files = [baselinePath, 'firestore.rules', 'firebase.json',
  'rules/containment/firestore.containment.rules', 'rules/containment/baseline-to-containment.patch',
  'rules/containment/firebase.containment.json', 'rules/containment/remote-baseline.json',
  'rules/containment/prepare.mjs', 'rules/containment/revalidate.cjs',
  'rules/containment/compatibility.mjs', 'rules/containment/preservation.mjs',
  'rules/containment/verify.mjs', 'rules/containment/README.md', 'rules/containment/compatibility.json',
  'tests/security-rules/containment.test.mjs', 'tests/security-rules/run-containment.mjs'];
const manifest = {preparedAt: new Date().toISOString(), head: execFileSync('git', ['rev-parse','HEAD'], {cwd:root, encoding:'utf8'}).trim(),
  remote, remoteFreshnessRequiredBeforePublication: true, inventoryHelpersSHA256: sha(helpers),
  scope: {readClausesChanged: 2, writeClausesChanged: 9, inventoryHelpersAdded: 4,
    paths: ['services/{serviceId}', 'services/{serviceId}/accounts/{accountId}', 'services/{serviceId}/accounts/{accountId}/profiles/{profileId}'],
    allBytesOutsideReviewedClausesAndHelpersPreserved: true},
  baselinePath, candidatePath: 'rules/containment/firestore.containment.rules',
  files: Object.fromEntries(files.map(p => [p, {bytes:readFileSync(root+p).length, sha256:sha(readFileSync(root+p))}]))};
writeFileSync(dir + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify(manifest, null, 2));
