// Hash-only preservation check, including previously recorded excluded/cache/events.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
assert.ok([3,4].includes(process.argv.length),'Pass prior recipe-commit-baseline.json and optional inventory-session-baseline.json');
const baseline = JSON.parse(readFileSync(process.argv[2]));
const root = fileURLToPath(new URL('../../',import.meta.url));
const git = (...args) => execFileSync('git',args,{cwd:root});
const head = git('rev-parse','HEAD').toString().trim();
assert.equal(head,'20da1f05c899daae8f1af2eb389a763e3c313ce7');
assert.equal(git('diff','--cached','--name-only').length,0);
const failures = Object.entries(baseline.files).filter(([p,h]) => createHash('sha256').update(readFileSync(root+p)).digest('hex') !== h).map(([p])=>p);
assert.deepEqual(failures,[],'Previous files drifted');
const split = x => x.toString().split('\0').filter(Boolean);
const previous = split(Buffer.from(baseline.status,'hex')).filter(s => !s.slice(3).startsWith('scripts/artifact-recipe/'));
const current = split(git('status','--porcelain=v1','--untracked-files=all','-z'));
const added = current.filter(s => !previous.includes(s));
assert.deepEqual(current.filter(s=>previous.includes(s)),previous,'Previous status changed');
assert.ok(added.every(s=> s.startsWith('?? rules/containment/') || ['?? tests/security-rules/containment.test.mjs','?? tests/security-rules/run-containment.mjs'].includes(s)),'Unexpected new status');
const evidence = {checkedAt:new Date().toISOString(),head,indexEmpty:true,
  priorFilesHashIdentical:Object.keys(baseline.files).length,priorStatusIdentical:previous.length,
  includedCacheAndEvents:true,addedStatus:added,trackedDiffOnlyPriorCache:git('diff','--name-only').toString().trim()==='.firebase/hosting.ZGlzdA.cache'};
assert.equal(evidence.trackedDiffOnlyPriorCache,true);
if(process.argv[3]) {
  const session = JSON.parse(readFileSync(process.argv[3]));
  assert.equal(head,session.head);
  assert.equal(git('status','--porcelain=v1','--untracked-files=all','-z').toString('hex'),session.status,'Session status changed');
  const approved = new Set([
    'rules/containment/README.md','rules/containment/prepare.mjs','rules/containment/verify.mjs',
    'rules/containment/preservation.mjs','rules/containment/preservation.json',
    'rules/containment/compatibility.mjs','rules/containment/compatibility.json',
    'rules/containment/firestore.containment.rules','rules/containment/baseline-to-containment.patch',
    'rules/containment/manifest.json','rules/containment/test-results.json','rules/containment/emulator.tap',
    'rules/containment/api-availability.tap','rules/containment/verification.json',
    'tests/security-rules/containment.test.mjs',
  ]);
  const changed = Object.entries(session.files).filter(([p,h]) =>
    createHash('sha256').update(readFileSync(root+p)).digest('hex') !== h).map(([p])=>p);
  assert.deepEqual(changed.filter(p=>!approved.has(p)),[],'Unapproved session file changed');
  evidence.session = {files:Object.keys(session.files).length,
    unchangedFiles:Object.keys(session.files).length-changed.length,
    changedFilesWithinExactAuthorization:changed,priorStatusByteIdentical:true};
}
writeFileSync(new URL('./preservation.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
console.log(JSON.stringify(evidence,null,2));
