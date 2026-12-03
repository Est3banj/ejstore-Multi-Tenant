// Explicit reviewed source selection. Never generate/repair expected hashes at runtime.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_REF = 'e5afe3c7e47dfb1c031739e6785fb701b246bf04';
export const HISTORICAL_SHA256 = '2d6fed0263945305105bf1ebb308bb83703984b52a0f8e096e2360db8627007e';
export const HISTORICAL_PATH = 'rules/containment/manifest.json';
export const CURRENT_PATH = 'rules/containment/manifest.current.json';
export const CHANGED_PATHS = [
  'rules/containment/revalidate.cjs', 'rules/containment/verify.mjs',
  'tests/security-rules/containment.test.mjs', 'tests/security-rules/run-containment.mjs',
];
export const NEW_PATHS = [
  'rules/containment/CURRENT.md', 'rules/containment/source-manifest.mjs',
  'scripts/containment-source.test.mjs',
];
export const sha = data => createHash('sha256').update(data).digest('hex');
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));
// This POSIX-only tooling uses the OS Git, never a PATH-selected program.
const git = (root, args) => execFileSync('/usr/bin/git', ['--no-optional-locks', ...args], { cwd: root, maxBuffer: 16 * 1024 * 1024 });

export function sourcePatch(root, name) {
  return git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames',
    '--binary', '--unified=3', '--diff-algorithm=myers', '--src-prefix=a/', '--dst-prefix=b/', SOURCE_REF, '--', name]);
}

export function loadSourceManifest({ mode, manifestSHA256, root = defaultRoot }) {
  assert.ok(['current', 'historical'].includes(mode), 'Explicit source mode required');
  assert.match(manifestSHA256 ?? '', /^[a-f0-9]{64}$/, 'Explicit reviewed manifest digest required');
  root = realpathSync(root);
  const read = name => {
    const target = realpathSync(join(root, name));
    assert.ok(target.startsWith(root + sep) && statSync(target).isFile(), `Source escapes root: ${name}`);
    return readFileSync(target);
  };
  const historicalBytes = read(HISTORICAL_PATH);
  assert.equal(sha(historicalBytes), HISTORICAL_SHA256, 'Historical manifest drift');
  assert.ok(historicalBytes.equals(git(root, ['show', `${SOURCE_REF}:${HISTORICAL_PATH}`])), 'Historical committed provenance mismatch');
  const historical = JSON.parse(historicalBytes);
  assert.equal(historical.head, '20da1f05c899daae8f1af2eb389a763e3c313ce7');
  const selectedPath = mode === 'current' ? CURRENT_PATH : HISTORICAL_PATH;
  const selectedBytes = read(selectedPath);
  assert.equal(sha(selectedBytes), manifestSHA256, 'Reviewed selected-manifest digest mismatch');
  const files = { ...historical.files };
  let derivation = null;
  if (mode === 'current') {
    const current = JSON.parse(selectedBytes);
    assert.deepEqual(Object.keys(current).sort(order), ['changes', 'derivation', 'newSources', 'schemaVersion', 'sourceMode']);
    assert.equal(current.schemaVersion, 1);
    assert.equal(current.sourceMode, 'current');
    derivation = current.derivation;
    assert.deepEqual(derivation, {
      sourceRef: SOURCE_REF, historicalManifestPath: HISTORICAL_PATH,
      historicalManifestSHA256: HISTORICAL_SHA256, historicalSnapshotHead: historical.head,
      patchFormat: 'git diff --no-ext-diff --no-textconv --no-color --no-renames --binary --unified=3 --diff-algorithm=myers --src-prefix=a/ --dst-prefix=b/ SOURCE_REF -- path',
      patchesSHA256: derivation.patchesSHA256,
      remoteFreshnessRevalidated: false, publicationAuthorized: false,
    }, 'Unexpected candidate provenance');
    assert.deepEqual(Object.keys(current.changes).sort(order), CHANGED_PATHS);
    assert.deepEqual(Object.keys(current.newSources).sort(order), NEW_PATHS);
    const patches = [];
    for (const name of CHANGED_PATHS) {
      const change = current.changes[name];
      assert.deepEqual(Object.keys(change).sort(order), ['baseSHA256', 'bytes', 'patchSHA256', 'sha256']);
      assert.equal(change.baseSHA256, historical.files[name].sha256, `Wrong base: ${name}`);
      assert.equal(sha(git(root, ['show', `${SOURCE_REF}:${name}`])), change.baseSHA256, `Wrong committed source: ${name}`);
      const patchSHA256 = sha(sourcePatch(root, name));
      assert.equal(patchSHA256, change.patchSHA256, `Unreviewed source patch: ${name}`);
      patches.push([name, patchSHA256]);
      files[name] = { bytes: change.bytes, sha256: change.sha256 };
    }
    assert.equal(sha(JSON.stringify(patches)), derivation.patchesSHA256, 'Reviewed patch-set digest mismatch');
    for (const name of NEW_PATHS) {
      assert.deepEqual(Object.keys(current.newSources[name]).sort(order), ['bytes', 'sha256']);
      files[name] = current.newSources[name];
    }
  }
  for (const [name, expected] of Object.entries(files)) {
    const bytes = read(name);
    assert.equal(bytes.length, expected.bytes, `Source size drift: ${name}`);
    assert.equal(sha(bytes), expected.sha256, `Source hash drift: ${name}`);
  }
  const paths = [...new Set([...Object.keys(files), HISTORICAL_PATH, selectedPath])].sort(order);
  const packageFilesSHA256 = Object.fromEntries(paths.map(name => [name, sha(read(name))]));
  return {
    manifest: { ...historical, files }, sourceMode: mode, selectedPath, manifestSHA256,
    derivation, packageFilesSHA256, sourcePackageSHA256: sha(JSON.stringify(packageFilesSHA256)),
  };
}

export function parseSourceArgs(args, root = defaultRoot) {
  assert.equal(args.length, 6, 'Use --source-mode current|historical --manifest-sha256 REVIEWED_SHA256 --evidence-dir EXISTING_EXTERNAL_DIR');
  const values = {};
  for (let i = 0; i < args.length; i += 2) {
    assert.ok(['--source-mode', '--manifest-sha256', '--evidence-dir'].includes(args[i]) && !(args[i] in values), 'Unknown/duplicate selector');
    values[args[i]] = args[i + 1];
  }
  assert.ok(isAbsolute(values['--evidence-dir']), 'Evidence directory must be absolute');
  const evidenceDir = realpathSync(values['--evidence-dir']);
  const inside = relative(realpathSync(root), evidenceDir);
  assert.ok(statSync(evidenceDir).isDirectory() && (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)), 'Evidence must stay outside the source tree');
  return { mode: values['--source-mode'], manifestSHA256: values['--manifest-sha256'], evidenceDir };
}
