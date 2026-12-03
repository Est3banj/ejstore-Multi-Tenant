import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CHANGED_PATHS, CURRENT_PATH, HISTORICAL_PATH, HISTORICAL_SHA256, NEW_PATHS,
  SOURCE_REF, loadSourceManifest, parseSourceArgs, sha,
} from '../rules/containment/source-manifest.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const historical = JSON.parse(readFileSync(join(root, HISTORICAL_PATH)));
const reviewedBytes = readFileSync(join(root, CURRENT_PATH));
const reviewedDigest = sha(reviewedBytes);
const names = [...new Set([...Object.keys(historical.files), ...NEW_PATHS, HISTORICAL_PATH, CURRENT_PATH])];

function fixture(run) {
  const copy = mkdtempSync(join(tmpdir(), 'containment-selection-'));
  try {
    // Independent Git/index copy; no stage, commit, configuration edits or shared writes.
    cpSync(join(root, '.git'), join(copy, '.git'), { recursive: true });
    for (const name of names) {
      mkdirSync(dirname(join(copy, name)), { recursive: true });
      cpSync(join(root, name), join(copy, name));
    }
    run(copy);
  } finally { rmSync(copy, { recursive: true, force: true }); }
}
const current = copy => loadSourceManifest({ root: copy, mode: 'current', manifestSHA256: reviewedDigest });
function modifiedCandidate(copy, update) {
  const candidate = JSON.parse(reviewedBytes);
  update(candidate);
  const bytes = JSON.stringify(candidate);
  writeFileSync(join(copy, CURRENT_PATH), bytes);
  return () => loadSourceManifest({ root: copy, mode: 'current', manifestSHA256: sha(bytes) });
}

test('current manifest proves committed historical origin, exact patches and complete reviewed source hashes', () => {
  const selection = current(root);
  assert.equal(selection.selectedPath, CURRENT_PATH);
  assert.equal(selection.derivation.historicalManifestSHA256, HISTORICAL_SHA256);
  assert.equal(selection.derivation.sourceRef, SOURCE_REF);
  assert.equal(selection.derivation.remoteFreshnessRevalidated, false);
  assert.equal(selection.derivation.publicationAuthorized, false);
  assert.equal(Object.keys(selection.manifest.files).length, Object.keys(historical.files).length + NEW_PATHS.length);
  assert.equal(selection.sourcePackageSHA256, sha(JSON.stringify(selection.packageFilesSHA256)));
});

test('selectors require explicit mode, digest and external directory, with no unknown or duplicate flags', () => {
  assert.throws(() => parseSourceArgs([]));
  const args = ['--source-mode', 'current', '--manifest-sha256', reviewedDigest, '--evidence-dir', tmpdir()];
  assert.equal(parseSourceArgs(args).mode, 'current');
  assert.throws(() => parseSourceArgs([...args.slice(0, 4), '--evidence-dir', root]));
  assert.throws(() => parseSourceArgs([...args.slice(0, 4), '--source-mode', 'historical']));
  assert.throws(() => parseSourceArgs(['--unknown', 'current', ...args.slice(2)]));
  assert.throws(() => loadSourceManifest({ mode: 'automatic', manifestSHA256: reviewedDigest }));
  assert.throws(() => loadSourceManifest({ mode: 'current', manifestSHA256: '0'.repeat(64) }));
  assert.throws(() => loadSourceManifest({ mode: 'current' }));
});

test('candidate cannot approve unknown paths or forged historical provenance even with a newly supplied digest', () => fixture(copy => {
  assert.throws(modifiedCandidate(copy, candidate => { candidate.changes['unknown.js'] = candidate.changes[CHANGED_PATHS[0]]; }));
  assert.throws(modifiedCandidate(copy, candidate => { candidate.newSources['unknown.js'] = { bytes: 0, sha256: sha('') }; }));
  assert.throws(modifiedCandidate(copy, candidate => { candidate.derivation.sourceRef = '0'.repeat(40); }));
  assert.throws(modifiedCandidate(copy, candidate => { candidate.derivation.publicationAuthorized = true; }));
  assert.throws(modifiedCandidate(copy, candidate => { candidate.derivation.historicalManifestSHA256 = '0'.repeat(64); }));
  assert.throws(modifiedCandidate(copy, candidate => { candidate.changes[CHANGED_PATHS[0]].patchSHA256 = '0'.repeat(64); }));
  assert.throws(modifiedCandidate(copy, candidate => { candidate.derivation.patchesSHA256 = '0'.repeat(64); }));
}));

test('reviewed tooling patch drift, new bootstrap drift and every byte outside inventory stay rejected', () => fixture(copy => {
  for (const name of [CHANGED_PATHS[0], NEW_PATHS[1], 'firebase.json', 'firestore.rules', 'rules/containment/firestore.containment.rules']) {
    const path = join(copy, name), original = readFileSync(path);
    writeFileSync(path, Buffer.concat([original, Buffer.from('\nUNREVIEWED\n')]));
    assert.throws(() => current(copy), name);
    writeFileSync(path, original);
    current(copy);
  }
}));

test('historical mode verifies only original source and never falls back from current drift', () => fixture(copy => {
  const selectHistorical = () => loadSourceManifest({ root: copy, mode: 'historical', manifestSHA256: HISTORICAL_SHA256 });
  assert.throws(selectHistorical, 'Current source is not historical');
  for (const name of CHANGED_PATHS) writeFileSync(join(copy, name), execFileSync('/usr/bin/git', ['--no-optional-locks', 'show', `${SOURCE_REF}:${name}`], { cwd: root }));
  assert.equal(selectHistorical().sourceMode, 'historical');
  assert.throws(() => current(copy), 'Historical files cannot be silently accepted in current mode');
  writeFileSync(join(copy, HISTORICAL_PATH), JSON.stringify({ ...historical, head: SOURCE_REF }));
  assert.throws(selectHistorical, 'Historical manifest itself is immutable');
}));

test('missing current manifest fails without reusing the valid historical manifest', () => fixture(copy => {
  rmSync(join(copy, CURRENT_PATH));
  assert.throws(() => current(copy));
}));

test('direct verifier rejects evidence from another mode, manifest, package or transcript before availability execution', () => {
  const evidence = mkdtempSync(join(tmpdir(), 'containment-wrong-evidence-'));
  try {
    const selection = current(root);
    const transcript = '# synthetic negative fixture, not emulator evidence\n';
    writeFileSync(join(evidence, 'emulator.tap'), transcript);
    const matchingIdentity = {
      sourceMode: 'current', selectedManifestPath: CURRENT_PATH,
      selectedManifestSHA256: reviewedDigest, sourcePackageSHA256: selection.sourcePackageSHA256,
      transcriptSHA256: sha(transcript),
    };
    for (const field of Object.keys(matchingIdentity)) {
      const sentinel = `wrong-${field}`;
      writeFileSync(join(evidence, 'test-results.json'), JSON.stringify({ ...matchingIdentity, [field]: sentinel }));
      const result = spawnSync(process.execPath, ['rules/containment/verify.mjs', '--source-mode', 'current',
        '--manifest-sha256', reviewedDigest, '--evidence-dir', evidence], { cwd: root, encoding: 'utf8', timeout: 10000 });
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes(sentinel), `Expected evidence identity rejection for ${field}: ${result.stderr}`);
      assert.equal(result.stdout, '');
    }
  } finally { rmSync(evidence, { recursive: true, force: true }); }
});
