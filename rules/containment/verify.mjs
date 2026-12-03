import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { loadSourceManifest, parseSourceArgs } from './source-manifest.mjs';
const root = fileURLToPath(new URL('../../',import.meta.url));
const dir = fileURLToPath(new URL('.',import.meta.url));
const sha = x => createHash('sha256').update(x).digest('hex');
const options = parseSourceArgs(process.argv.slice(2));
const selection = loadSourceManifest(options);
const { manifest } = selection;
const baseline = readFileSync(root+manifest.baselinePath,'utf8');
assert.equal(sha(baseline),'c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c');
const candidate = readFileSync(root+manifest.candidatePath,'utf8');
const clause = /allow [^:]+:[\s\S]*?;/g;
const before = [...baseline.matchAll(clause)].map(m=>m[0]);
const after = [...candidate.matchAll(clause)].map(m=>m[0]);
assert.equal(before.length,after.length);
const matches = [...baseline.matchAll(clause)];
const targets = [
  ['    match /services/{serviceId} {','    // ========== BANNERS', ['create','update','delete']],
  ['    match /services/{serviceId}/accounts/{accountId} {','      // Secrets subcollection', ['read','create','update','delete']],
  ['      match /profiles/{profileId} {','    // ========== PURCHASES', ['read','create','update','delete']],
];
const expected = matches.flatMap((m,i) => targets.some(([start,end,verbs]) =>
  m.index > baseline.indexOf(start) && m.index < baseline.indexOf(end) &&
  verbs.some(verb => m[0].startsWith(`allow ${verb}:`))) ? [i] : []);
const changed = before.flatMap((c,i)=>c !== after[i] ? [i] : []);
assert.equal(expected.length,11);
assert.deepEqual(changed,expected,'Only reviewed service/account/profile clauses may change');
const helperStart = candidate.indexOf('    // Inventory authority is the service, before AND after an atomic write.');
const helperEnd = candidate.indexOf('    // ========== SERVICES');
const helpers = candidate.slice(helperStart,helperEnd);
assert.equal(sha(helpers),'ed8514d62fdf0bb7938b86756c30a62fdd4088baff86b2afed0c491c0efe64d4','Reviewed inventory helpers drifted');
assert.equal(sha(helpers),manifest.inventoryHelpersSHA256);
const withoutHelpers = candidate.slice(0,helperStart)+candidate.slice(helperEnd);
assert.equal(baseline.replace(clause,'ALLOW_PLACEHOLDER;'),withoutHelpers.replace(clause,'ALLOW_PLACEHOLDER;'),
  'Any byte outside reviewed allow clauses and inventory helpers changed');
assert.equal(execFileSync('git',['diff','--cached','--name-only'],{cwd:root}).length,0);
const config = JSON.parse(readFileSync(dir+'firebase.containment.json'));
assert.deepEqual(Object.keys(config).sort((a,b)=>a < b ? -1 : a > b ? 1 : 0),['emulators','firestore']);
assert.deepEqual(config.firestore,{rules:'firestore.containment.rules'});
const emulator = JSON.parse(readFileSync(join(options.evidenceDir,'test-results.json')));
assert.equal(emulator.sourceMode,selection.sourceMode);
assert.equal(emulator.selectedManifestPath,selection.selectedPath);
assert.equal(emulator.selectedManifestSHA256,selection.manifestSHA256);
assert.equal(emulator.sourcePackageSHA256,selection.sourcePackageSHA256);
assert.equal(emulator.transcriptSHA256,sha(readFileSync(join(options.evidenceDir,'emulator.tap'))));
assert.equal(emulator.tests,512); assert.equal(emulator.pass,512); assert.equal(emulator.cancelled,0);
assert.equal(emulator.exitCode,0); assert.equal(emulator.fail,0); assert.equal(emulator.skipped,0);
assert.equal(emulator.containmentSHA256,sha(candidate));
const startedAt = new Date().toISOString();
const suite = spawnSync(process.execPath,['--test','tests/security-rules/availability.test.cjs'],{cwd:root,encoding:'utf8',timeout:60000});
assert.equal(suite.status,0); assert.match(suite.stdout,/# pass 14\b/); assert.match(suite.stdout,/# skipped 0\b/);
writeFileSync(join(options.evidenceDir,'api-availability.tap'),suite.stdout,{flag:'wx'});
// Source package is explicit: local logs/reports are evidence, never source inputs.
// Include external tests/runner so this digest closes the executable dependency graph.
// UTF-16 order is part of the historical digest format, independent of locale.
const files = Object.keys(selection.packageFilesSHA256).sort((a,b)=>a < b ? -1 : a > b ? 1 : 0);
const hashes = Object.fromEntries(files.map(path=>[path,sha(readFileSync(root+path))]));
const evidence = {startedAt,finishedAt:new Date().toISOString(),
  sourceMode:selection.sourceMode,selectedManifestPath:selection.selectedPath,
  selectedManifestSHA256:selection.manifestSHA256,derivation:selection.derivation,
  sourcePackageSHA256:selection.sourcePackageSHA256,remoteFreshnessRevalidated:false,
  staticGuard:{readClausesChanged:2,writeClausesChanged:9,inventoryHelpersAdded:4,
    exactChangedAllowIndexes:changed,allBytesOutsideReviewedScopeIdentical:true,activeRulesAndConfigMatchManifest:true,indexEmpty:true},
  emulator:{tests:emulator.tests,pass:emulator.pass,fail:emulator.fail,skipped:emulator.skipped},
  apiAvailability:{command:'node --test tests/security-rules/availability.test.cjs',tests:14,pass:14,fail:0,skipped:0,
    scope:'Current handler synthetic tests; stockAvailability.js byte-identical to ca87f97 per compatibility.json. Not live API execution.'},
  packageFilesSHA256:hashes,
  packageSHA256:sha(JSON.stringify(hashes)),
  evidenceFilesSHA256:Object.fromEntries(['test-results.json','emulator.tap','api-availability.tap'].map(name=>[name,sha(readFileSync(join(options.evidenceDir,name)))])),
  packageDigestFormat:'SHA256 of JSON.stringify(packageFilesSHA256), repository paths sorted; explicit manifest source closure plus manifest itself. Generated reports/logs are separate evidence, not source or selfhash.'};
assert.equal(loadSourceManifest(options).sourcePackageSHA256,selection.sourcePackageSHA256);
writeFileSync(join(options.evidenceDir,'verification.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(evidence,null,2));
