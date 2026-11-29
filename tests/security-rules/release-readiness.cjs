// Read-only Git-object validator. No application imports, SDK, dotenv or builds.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { resolve } = require('node:path');
const { inspectSource } = require('./api-source-preflight.cjs');

const root = resolve(__dirname, '../..');
const digest = value => createHash('sha256').update(value).digest('hex');
const git = args => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
function reader(commit) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('INVALID_COMMIT');
  const cache = new Map();
  return name => {
    if (!/^(?:[\w.-]+\/)*[\w.-]+$/.test(name) || name.split('/').some(x => x === '..' || x.startsWith('.env'))) throw new Error('UNSAFE_SOURCE_PATH');
    if (!cache.has(name)) {
      try { cache.set(name, git(['show', `${commit}:${name}`])); }
      catch { cache.set(name, null); }
    }
    return cache.get(name);
  };
}
function overlayReader(read, overlays) {
  const selected = new Map();
  const approved = new Set([
    'functions/accounts.js', 'functions/services/notificationTriggers.js', 'functions/services/publicLinks.js',
    'src/App.tsx', 'src/components/admin/BatchImportModal.tsx', 'src/hooks/useRoulette.ts',
    'src/pages/admin/AdminResellers.tsx', 'src/pages/admin/AdminTickets.tsx', 'src/pages/admin/Clientes.tsx',
    'src/pages/admin/EmailConfig.tsx', 'src/pages/admin/Recharges.tsx', 'src/pages/public/VerCuenta.tsx',
    'src/services/analyticsPrivacy.ts', 'src/test/PublicLinkPrivacy.test.ts', 'src/types/marketplace.ts',
    'tests/security-frontend/check-contracts.mjs', 'tests/security-frontend/vitest.config.mjs',
    'tests/security-rules/public-links.test.cjs', 'tests/security-rules/runtime.test.cjs',
    'src/components/PublicAccountEntry.tsx', 'functions/notificationEvents.js',
    'src/test/PublicAccountEntry.test.tsx', 'src/test/LegacyAdapters.test.tsx',
    'tests/security-rules/notification-events.test.cjs', 'vercel.json',
  ]);
  const additions = new Set(['src/components/PublicAccountEntry.tsx', 'functions/notificationEvents.js',
    'src/test/PublicAccountEntry.test.tsx', 'src/test/LegacyAdapters.test.tsx', 'tests/security-rules/notification-events.test.cjs']);
  for (const item of overlays) {
    if (!approved.has(item.path)) throw new Error('UNREVIEWED_OVERLAY');
    if (item.before === null) {
      if (!additions.has(item.path) || selected.has(item.path) || read(item.path) !== null || typeof item.after !== 'string') throw new Error('OVERLAY_CONTEXT_MISMATCH');
      selected.set(item.path, Buffer.from(item.after));
      continue;
    }
    const text = (selected.get(item.path) || read(item.path))?.toString();
    if (!item.before || typeof item.after !== 'string' || text == null || text.split(item.before).length !== 2) throw new Error('OVERLAY_CONTEXT_MISMATCH');
    // Source snippets contain literal $$ and template strings; never interpret
    // replacement-string metacharacters while reconstructing reviewed bytes.
    selected.set(item.path, Buffer.from(text.replace(item.before, () => item.after)));
  }
  return name => selected.has(name) ? selected.get(name) : read(name);
}
function inspectCandidate(manifest, readBase = reader(manifest.baseCommit)) {
  const read = overlayReader(readBase, manifest.overlays);
  const text = name => read(name)?.toString() ?? null;
  const graph = inspectSource(text, manifest.rootDirectory);
  const errors = [...graph.errors];
  const config = JSON.parse(text('vercel.json'));
  if (config.git?.deploymentEnabled?.['feature/landing-page'] !== false) errors.push('NATIVE_BRANCH_GUARD_MISSING');
  if (JSON.parse(text('api/package.json')).engines?.node !== manifest.nodeMajor) errors.push('NODE_VERSION_MISMATCH');
  const entryRoute = config.routes?.findIndex(x => x.src === '/api/(.*)' && x.dest === '/api.cjs');
  if (entryRoute !== 0) errors.push('API_ROUTE_ORDER_UNREVIEWED');
  // No ignore file in this frozen commit. Refuse new patterns until reviewed;
  // a dirty .vercelignore is deliberately never substituted into this delivery.
  if (readBase('.vercelignore') !== null) errors.push('VERCELIGNORE_REQUIRES_REVIEW');
  const registry = text('api/src/registry.js');
  const routes = [...registry.matchAll(/^  (\w+): \{ auth: '(bearer|none)'/gm)].map(x => ({ name: x[1], auth: x[2] }));
  if (!routes.length || new Set(routes.map(x => x.name)).size !== routes.length) errors.push('INVALID_REGISTRY');
  const sourceNames = [...new Set([...graph.sources, 'package.json', 'package-lock.json', 'api/package.json', 'functions/package.json', 'vercel.json', 'src/dataconnect-generated/package.json'])].sort();
  const files = Object.fromEntries(sourceNames.map(name => {
    const bytes = read(name); if (!bytes) errors.push(`MISSING:${name}`);
    return [name, bytes ? digest(bytes) : null];
  }));
  const pkg = JSON.parse(text('package.json'));
  const dependencies = Object.fromEntries(graph.externalDependencies.filter(x => pkg.dependencies[x]).map(x => [x, pkg.dependencies[x]]));
  if (Object.values(dependencies).some(x => !/^\d+\.\d+\.\d+$/.test(x))) errors.push('UNPINNED_API_DEPENDENCY');
  const origins = [...text('api/src/config.js').matchAll(/'(https:\/\/[^']+)'/g)].map(x => x[1]);
  for (const origin of ['https://ejstreaming.shop', 'https://admin.ejstreaming.shop']) if (!origins.includes(origin)) errors.push('REQUIRED_ORIGIN_MISSING');
  if (!/account: link,/.test(text('functions/accounts.js')) || !/credential: scope\.credential,/.test(text('functions/services/publicLinks.js'))
      || !/lastEmail: null,/.test(text('functions/accounts.js'))) errors.push('LEGACY_RESPONSE_INCOMPATIBLE');
  const releaseTests = Object.fromEntries(['tests/security-rules/runtime.test.cjs', 'tests/security-rules/public-links.test.cjs',
    'tests/security-rules/notification-events.test.cjs', 'functions/notificationEvents.js'].map(name => [name, digest(read(name))]));
  return { errors, graph, files, releaseTestsSha256: digest(JSON.stringify(releaseTests)), rootLockSha256: files['package-lock.json'], apiSourcesSha256: digest(JSON.stringify(files)),
    runtimeDependencies: dependencies, registry: routes, origins };
}
function environmentGate(entries, required, target = 'production') {
  if (!Array.isArray(entries)) throw new Error('INVALID_ENV_METADATA');
  // Reject value-bearing inputs instead of sanitizing a secret dump after reading.
  for (const e of entries) if (!e || Object.keys(e).some(x => !['key', 'type', 'target', 'gitBranch'].includes(x)) || !/^[A-Z][A-Z0-9_]*$/.test(e.key) || !Array.isArray(e.target)) throw new Error('NAMES_ONLY_METADATA_REQUIRED');
  const present = new Set(entries.filter(x => x.target.includes(target) && !x.gitBranch).map(x => x.key));
  return { target, required: required.map(key => ({ key, status: present.has(key) ? 'PRESENT_NOT_VALIDATED' : 'MISSING' })),
    forbidden: ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'].filter(x => present.has(x)) };
}
function sourceInputs(commit, read, overlays = []) {
  const frontend = git(['ls-tree', '-r', '--name-only', commit, '--', 'src', 'public', 'index.html', 'vite.config.js', 'tailwind.config.js', 'postcss.config.js', 'tsconfig.json', 'tsconfig.node.json', 'package.json', 'package-lock.json', 'firebase.json', '.firebaserc']).toString().trim().split('\n');
  const files = {};
  for (const name of [...new Set([...frontend, ...overlays.filter(x => x.path.startsWith('src/')).map(x => x.path)])].sort()) {
    if (name.split('/').some(x => x.startsWith('.env'))) throw new Error('ENV_INPUT_FORBIDDEN');
    const content = read(name); if (content === null) throw new Error('FRONTEND_INPUT_MISSING');
    files[name] = digest(content);
  }
  return { files, sha256: digest(JSON.stringify(files)) };
}
function reviewPatch(manifest, readBase) {
  const readSelected = overlayReader(readBase, manifest.overlays);
  let patch = '';
  for (const name of [...new Set(manifest.overlays.map(x => x.path))].sort()) {
    const original = readBase(name);
    const before = original ? original.toString().split('\n').slice(0, -1) : [];
    const after = readSelected(name).toString().split('\n').slice(0, -1);
    let prefix = 0, suffix = 0;
    while (before[prefix] === after[prefix] && prefix < Math.min(before.length, after.length)) prefix++;
    while (suffix < Math.min(before.length, after.length) - prefix && before.at(-suffix - 1) === after.at(-suffix - 1)) suffix++;
    const start = Math.max(0, prefix - 3), endBefore = Math.min(before.length, before.length - suffix + 3), endAfter = Math.min(after.length, after.length - suffix + 3);
    const lines = [...before.slice(start, prefix).map(x => ` ${x}`), ...before.slice(prefix, before.length - suffix).map(x => `-${x}`),
      ...after.slice(prefix, after.length - suffix).map(x => `+${x}`), ...before.slice(before.length - suffix, endBefore).map(x => ` ${x}`)];
    patch += `diff --git a/${name} b/${name}\n--- ${original ? `a/${name}` : '/dev/null'}\n+++ b/${name}\n@@ -${original ? start + 1 : 0},${endBefore - start} +${start + 1},${endAfter - start} @@\n${lines.join('\n')}\n`;
  }
  return patch;
}
function evaluate(manifest, candidate, frontend, metadata) {
  const errors = [...candidate.errors];
  const actual = { rootLockSha256: candidate.rootLockSha256, apiSourcesSha256: candidate.apiSourcesSha256, frontendInputsSha256: frontend.sha256, releaseTestsSha256: candidate.releaseTestsSha256 };
  for (const [key, value] of Object.entries(actual)) if (manifest.expected[key] !== value) errors.push(`FROZEN_HASH_MISMATCH:${key}`);
  const env = environmentGate(metadata?.envs || [], manifest.environment.apiRequired);
  if (!metadata) env.required.forEach(x => { x.status = 'NOT_CHECKED'; });
  const blockers = ['API_ARTIFACT_PROVENANCE_MISSING', 'FRONTEND_ARTIFACT_PROVENANCE_MISSING',
    'CREDENTIAL_RUNTIME_PROJECT_PERMISSIONS_UNVERIFIED', 'FRONTEND_BUILD_ENV_UNVERIFIED', 'LEGACY_WRITERS_UNRESOLVED', 'REMOTE_COMPATIBILITY_UNVERIFIED'];
  if (!metadata) blockers.push('LIVE_ENV_METADATA_NOT_CHECKED');
  if (metadata && env.required.some(x => x.status === 'MISSING')) blockers.push('PRODUCTION_ENV_NAME_MISSING');
  if (env.forbidden.length) blockers.push('PRODUCTION_EMULATOR_ENV_FORBIDDEN');
  if (metadata?.project && (metadata.project.rootDirectory !== null || metadata.project.nodeVersion !== '22.x' || metadata.project.autoExposeSystemEnvs !== true)) blockers.push('REMOTE_RUNTIME_CONFIG_MISMATCH');
  if (metadata?.project && (metadata.project.gitProviderOptions?.createDeployments !== 'disabled'
      || metadata.project.ignoredBuildStep !== 'if [ "$VERCEL_ENV" = preview ] && [ "$VERCEL_GIT_COMMIT_REF" = feature/landing-page ]; then exit 0; else exit 1; fi')) blockers.push('REMOTE_GIT_GUARD_DRIFT');
  if (errors.length) blockers.push('SOURCE_VALIDATION_FAILED');
  return { sourceGate: errors.length ? 'FAIL' : 'PASS', sourceErrors: errors, actual,
    environment: env, releaseReady: false, contractReady: false, blockers,
    coverage: 'Literal source graph / input hashes only; not Vercel bundler or deployed runtime certification' };
}
function remoteMetadata() {
  const command = args => JSON.parse(execFileSync('vercel', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }));
  const env = command(['env', 'ls', 'production', '--format', 'json']);
  // Project responses contain unrelated sensitive fields. Never print/persist them.
  const project = command(['api', '/v9/projects/ejstore-api', '--method', 'GET']);
  if (project.name !== 'ejstore-api') throw new Error('WRONG_REMOTE_PROJECT');
  return { observedAt: new Date().toISOString(), envs: env.envs.map(({ key, type, target, gitBranch }) => ({ key, type, target, ...(gitBranch ? { gitBranch } : {}) })),
    project: { name: project.name, rootDirectory: project.rootDirectory, nodeVersion: project.nodeVersion,
      autoExposeSystemEnvs: project.autoExposeSystemEnvs, productionDeployment: project.targets?.production?.id,
      ignoredBuildStep: project.commandForIgnoringBuildStep, gitProviderOptions: project.gitProviderOptions } };
}
function main(args) {
  const allowed = new Set(['--source-only', '--require-release-ready', '--remote-metadata', '--emit-manifest', '--emit-review-patch']);
  if (args.some(x => !allowed.has(x)) || new Set(args).size !== args.length || (args.includes('--source-only') && args.includes('--require-release-ready'))) throw new Error('INVALID_ARGUMENTS');
  if (process.versions.node.split('.')[0] !== '22') throw new Error('NODE22_REQUIRED');
  const manifest = JSON.parse(readFileSync(resolve(__dirname, 'release-candidate.json'), 'utf8'));
  // The immutable base + overlays are review/reconstruction evidence only.
  // Validate the actual checked-out commit, never silently validate the old draft.
  const sourceHead = git(['rev-parse', 'HEAD']).toString().trim();
  if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== sourceHead) throw new Error('CI_HEAD_MISMATCH');
  const readBase = reader(manifest.baseCommit);
  const patch = reviewPatch(manifest, readBase);
  if (digest(patch) !== manifest.selectedPatchSha256) throw new Error('REVIEW_PATCH_HASH_MISMATCH');
  const read = reader(sourceHead), candidate = inspectCandidate({ ...manifest, overlays: [] }, read);
  if (args.includes('--emit-review-patch')) {
    if (args.length !== 1) throw new Error('INVALID_ARGUMENTS');
    process.stdout.write(patch);
    return;
  }
  const frontend = sourceInputs(sourceHead, read);
  const remote = args.includes('--remote-metadata') ? remoteMetadata() : null;
  const report = evaluate(manifest, candidate, frontend, remote);
  console.log(JSON.stringify(args.includes('--emit-manifest') ? { ...manifest, sourceHead, verification: report,
    localTooling: { status: 'VALIDATOR_NOT_RELEASE_INPUT', sha256: Object.fromEntries(['release-readiness.cjs', 'release-readiness.test.cjs', 'release-candidate.json', 'release-source-ci.cjs'].map(name => [name, digest(readFileSync(resolve(__dirname, name)))])) },
    api: { entry: 'api.cjs', requiredRuntime: 'nodejs22.x', moduleCount: candidate.graph.sourceCount, files: candidate.files, runtimeDependencies: candidate.runtimeDependencies,
      registryCount: candidate.registry.length, registry: candidate.registry, origins: candidate.origins, vercelignore: 'ABSENT_IN_FROZEN_COMMIT' },
    frontend: { commit: sourceHead, inputCount: Object.keys(frontend.files).length, files: frontend.files, hostingProject: 'ejstore-web', publishComponent: 'hosting only; no functions/rules/storage' }, remoteMetadata: remote }
    : { baseCommit: manifest.baseCommit, sourceHead, ...report, moduleCount: candidate.graph.sourceCount, registryCount: candidate.registry.length, frontendInputCount: Object.keys(frontend.files).length, remoteMetadata: remote }, null, 2));
  process.exitCode = report.sourceGate === 'FAIL' || (args.includes('--require-release-ready') && !report.releaseReady) ? 1 : 0;
}
if (require.main === module) {
  try { main(process.argv.slice(2)); } catch { console.error('Read-only release validation failed (arguments, source, metadata or access). No raw provider response logged.'); process.exitCode = 1; }
}
module.exports = { reader, overlayReader, inspectCandidate, sourceInputs, environmentGate, evaluate, reviewPatch };
