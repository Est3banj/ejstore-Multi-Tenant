// Static public assets and git source only; never query business documents.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../',import.meta.url));
const source = 'ca87f97ed8b3047374f929b103c565f4d24803e2';
const sha = x => createHash('sha256').update(x).digest('hex');
if(process.argv[2] === '--local-inventory') {
  assert.equal(process.argv.length,3);
  const path = new URL('./compatibility.json',import.meta.url);
  const evidence = JSON.parse(readFileSync(path));
  const inventoryPaths = ['src/services/marketplace.ts','src/services/firestore.ts',
    'src/pages/admin/Services.jsx','src/components/admin/BatchImportModal.tsx','functions/accounts.js'];
  const revisions = {};
  for(const revision of ['working-tree',source]) {
    const code = Object.fromEntries(inventoryPaths.map(p=>[p,revision === 'working-tree' ?
      readFileSync(root+p,'utf8') : execFileSync('git',['show',`${revision}:${p}`],{cwd:root,encoding:'utf8'})]));
    const marketplace = code[inventoryPaths[0]], serviceCRUD = code[inventoryPaths[1]];
    assert.match(marketplace,/batch\.set\(accountDocRef/);
    assert.match(marketplace,/batch\.set\(profileRef/);
    assert.match(serviceCRUD,/export const updateService[\s\S]*?\.\.\.serviceData,[\s\S]*?updatedAt: serverTimestamp\(\)/);
    assert.match(code[inventoryPaths[3]],/customAdminCallable<ImportResult>\('createAccountWithProfiles'/);
    const serverImport = code[inventoryPaths[4]].split('async function createAccountWithProfiles')[1].split('async function updateTicketCredentials')[0];
    const current = revision === 'working-tree';
    if(current) {
      assert.match(serverImport,/await auth\.getUser\(context\.auth\.uid\)/);
      assert.match(serverImport,/actor\.disabled/);
      assert.match(serverImport,/tenantId !== parentTenant/);
      assert.match(serverImport,/currentClaims\.tenantId !== parentTenant/);
      assert.match(serverImport,/db\.runTransaction/);
      assert.match(serverImport,/authorizeService\(await tx\.get\(serviceRef\), currentClaims\)/);
    } else {
      assert.match(serverImport,/claims\.tenantId !== tenantId/);
      assert.match(serverImport,/const batch = db\.batch\(\)/);
      assert.equal(/await .*\.get\(/.test(serverImport),false);
    }
    revisions[revision] = {sourceState:current ? 'UPDATED_UNCOMMITTED' : 'historical-committed-source',sourceFiles:Object.fromEntries(inventoryPaths.map(p=>[p,{sha256:sha(code[p])}])),
      directAccountAndProfileBatchSupported:true, childTenantIdOmittedByDirectCreator:true,
      serviceUpdateDoesNotTransferTenant:true, apiImportUsesAdminSDK:true,
      apiImportValidatesClaimAgainstInputTenant:!current, apiImportChecksServiceParentTenant:current,
      apiImportCurrentAuthAndTransactionalParent:current};
  }
  evidence.localInventory = {checkedAt:new Date().toISOString(),networkRequests:0,revisions,
    renewalCallerReview:{searched:['src','functions','api'],
      finding:'No dedicated renewal caller found. renewedAt is only a purchase type/read mapping in src. Emulator tests cover expiresAt/updatedAt maintenance writes; they do not certify a live renewal flow.'},
    ownerProfileWrites:'Denied: no legitimate direct inventory profile update caller identified in reviewed client source; sold owner reads retained.',
    legacyImpact:['Direct cross-tenant admin profile writes denied','Direct owner profile writes denied',
      'Admin service tenant transfer denied','Child tenantId optional, but if supplied must match parent',
      'Malformed/missing service tenant denies child writes even for root; root can repair service separately',
      'Admin SDK bypasses rules; local UPDATED_UNCOMMITTED importer now checks current Auth and transactional parent; deployed API not attested'],
    authenticatedLiveExecution:false,globalTenantIsolationCertified:false};
  writeFileSync(path,JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence.localInventory,null,2));
  process.exit(0);
}
assert.equal(process.argv.length,2);
const paths = ['src/services/marketplace.ts','src/services/apiClient.ts','src/pages/Home.jsx','src/pages/Product.jsx',
  'src/pages/reseller/CatalogoMayorista.tsx','src/pages/admin/Services.jsx',
  'functions/services/stockAvailability.js','functions/services/purchaseCredentials.js',
  'api/src/registry.js'];
const sources = Object.fromEntries(paths.map(path => [path,execFileSync('git',['show',`${source}:${path}`],{cwd:root,encoding:'utf8'})]));
const marketplace = sources[paths[0]];
const stock = marketplace.slice(marketplace.indexOf('export const getAvailableServiceStock'),marketplace.indexOf('export const getPurchaseCredentials'));
assert.ok(stock.includes("'getStockAvailability'"));
assert.equal(/getDoc|collection\(/.test(stock),false);
for(const path of paths.slice(2,5)) assert.ok(sources[path].includes('getAvailableServiceStock('));
assert.ok(sources['src/pages/admin/Services.jsx'].includes('getAccounts(serviceId, adminDb)'));
assert.ok(sources['api/src/registry.js'].includes('getStockAvailability'));
const stockEquivalent = sources['functions/services/stockAvailability.js'] === readFileSync(root+'functions/services/stockAvailability.js','utf8');
assert.equal(stockEquivalent,true,'Existing stock tests no longer represent ca87 source');
const startedAt = new Date().toISOString();
const origin = 'https://ejstore-web.web.app';
const response = await fetch(origin+'/',{signal:AbortSignal.timeout(30000)});
assert.equal(response.status,200);
const html = await response.text();
const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+\.js)"/g)].map(m => m[1]))];
assert.ok(assets.length > 0 && assets.length < 15);
const result = [];
for(const asset of assets) {
  assert.match(asset,/^\/assets\/[\w.-]+\.js$/);
  const r = await fetch(origin+asset,{signal:AbortSignal.timeout(30000)});
  assert.equal(r.status,200);
  const bytes = Buffer.from(await r.arrayBuffer());
  const text = bytes.toString('utf8');
  result.push({path:asset,bytes:bytes.length,sha256:sha(bytes),
    stockAPIMarker:text.includes('getStockAvailability'), privateCredentialAPIMarker:text.includes('getPurchaseCredentials'),
    // Markers prove presence, not that every authenticated branch uses the API.
    directAccountsLiteralPresent:/["']accounts["']/.test(text)});
}
const evidence = {startedAt,finishedAt:new Date().toISOString(), source, sourceBasis:'prior deployment metadata, not cryptographic hosting-source attribution',
  sourceFiles:Object.fromEntries(paths.map(p=>[p,{sha256:sha(sources[p])}])),stockHandlerExactCurrentMatch:stockEquivalent,
  catalogStockUsesAggregateInSource:true, adminUnfilteredAccountsQueryInSource:true,
  profileParentRecoveryAPIInSource:marketplace.includes('base.credential = await getPurchaseCredentials(snapDoc.id)'),
  callableTransportInSource:'POST; no production business endpoint invoked',
  hosting:{origin,htmlSHA256:sha(html),matchesPriorHTML:sha(html)==='3893d261a100bee28922008a014ab16d55f16492a1e728619c5eaf62347acb68',assets:result},
  authenticatedLiveQueriesObserved:false, liveUXCertified:false};
writeFileSync(new URL('./compatibility.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
console.log(JSON.stringify(evidence,null,2));
