// Static Git-object inspection only. Never imports application code or builds it.
const { execFileSync } = require('node:child_process');
const { builtinModules } = require('node:module');
const { posix: path } = require('node:path');
const { Script } = require('node:vm');

function inspectSource(read, rootDirectory) {
  if (typeof rootDirectory !== 'string' || rootDirectory.startsWith('/')
      || rootDirectory.includes('\\') || rootDirectory.split('/').includes('..')) {
    throw new Error('Explicit repository-relative rootDirectory required');
  }
  const root = path.normalize(rootDirectory || '.');
  const errors = [], sources = new Set(), external = new Set();
  const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
  const inside = name => !name.startsWith('../') && name !== '..'
    && (root === '.' || name.startsWith(`${root}/`));
  const at = name => path.join(root, name);
  const json = name => {
    const text = read(at(name));
    if (text == null) { errors.push(`MISSING:${name}`); return null; }
    try {
      const value = JSON.parse(text);
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        errors.push(`INVALID_DESCRIPTOR:${name}`); return null;
      }
      return value;
    } catch { errors.push(`INVALID_JSON:${name}`); return null; }
  };
  const config = json('vercel.json');
  if (config && (!config.builds?.some(x => x.src === 'api.cjs' && x.use === '@vercel/node')
      || !config.routes?.some(x => x.src === '/api/(.*)' && x.dest === '/api.cjs'))) {
    errors.push('API_ENTRY_ROUTING_MISMATCH');
  }
  const visit = name => {
    if (!inside(name)) { errors.push('DEPENDENCY_ESCAPES_ROOT'); return; }
    if (sources.has(name)) return;
    const text = read(name);
    if (text == null) { errors.push(`MISSING:${path.relative(root, name)}`); return; }
    sources.add(name);
    try { new Script(`(function(require,module,exports,__filename,__dirname){\n${text}\n})`, { filename: name }); }
    catch { errors.push(`INVALID_CJS:${name}`); }
    // This deliberately supports the literal CommonJS graph used by this API.
    // Unknown/dynamic loaders fail closed instead of claiming a complete graph.
    const requires = [...text.matchAll(/\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g)];
    if ((text.match(/\brequire\s*\(/g) || []).length !== requires.length || /\bimport\s*\(/.test(text)) {
      errors.push(`UNREVIEWED_LOADER:${name}`);
    }
    for (const [, , specifier] of requires) {
      if (!specifier.startsWith('.')) {
        if (!builtins.has(specifier)) external.add(specifier.startsWith('@')
          ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]);
        continue;
      }
      const base = path.normalize(path.join(path.dirname(name), specifier));
      if (!inside(base)) { errors.push('DEPENDENCY_ESCAPES_ROOT'); continue; }
      const dependency = [base, `${base}.js`, `${base}.cjs`, `${base}/index.js`]
        .filter(candidate => /\.(?:js|cjs)$/.test(candidate)).find(candidate => read(candidate) != null);
      if (!dependency) errors.push(`MISSING_DEPENDENCY:${name}:${specifier}`);
      else visit(dependency);
    }
  };
  visit(at('api.cjs'));
  // api.cjs is at the repository root: @vercel/node installs THAT descriptor.
  // The nested API descriptor cannot supply dependencies to the root entry.
  const pkg = json('package.json'), lock = json('package-lock.json');
  const api = json('api/package.json');
  const functions = json('functions/package.json');
  if (api?.type === 'module' || functions?.type === 'module') errors.push('CJS_PACKAGE_BOUNDARY_MISMATCH');
  if (api && api.engines?.node !== '22') errors.push('API_NODE22_DESCRIPTOR_REQUIRED');
  const sorted = value => JSON.stringify(Object.entries(value || {}).sort(([a], [b]) => a.localeCompare(b)));
  if (pkg && lock && (sorted(pkg.dependencies) !== sorted(lock.packages?.['']?.dependencies)
       || sorted(pkg.devDependencies) !== sorted(lock.packages?.['']?.devDependencies))) errors.push('ROOT_LOCK_MISMATCH');
  const missing = [...external].filter(name => !pkg?.dependencies?.[name]).sort();
  const optionalMonitoring = missing.includes('@google-cloud/monitoring')
    && /const NO_OP = .*process\.env\.VERCEL/.test(read(at('functions/services/monitoring.js')) || '');
  for (const name of missing) if (name !== '@google-cloud/monitoring' || !optionalMonitoring) errors.push(`UNDECLARED_ROOT_DEPENDENCY:${name}`);
  return { sourceGate: errors.length ? 'FAIL' : 'PASS', rootDirectory: root, errors,
    sourceCount: sources.size, sources: [...sources].sort(), externalDependencies: [...external].sort(),
    optionalMonitoringRequiresVercel: optionalMonitoring,
    installDescriptor: at('package.json'),
    releaseGate: 'NO-GO: static committed sources only; no artifact, runtime, environment or rollout certification' };
}

function main(args) {
  if (args.length !== 4 || args[0] !== '--ref' || args[2] !== '--root-directory') {
    throw new Error('Usage: node tests/security-rules/api-source-preflight.cjs --ref <commit-or-ref> --root-directory <repo-relative-path-or-dot>');
  }
  const git = argv => execFileSync('git', argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const sha = git(['rev-parse', '--verify', '--end-of-options', `${args[1]}^{commit}`]).trim();
  const cache = new Map();
  const read = name => {
    // Only reviewed source/descriptor paths, never .env, artifacts or runtime data.
    if (!/\.(?:js|cjs|json)$/.test(name) || name.split('/').some(part => part.startsWith('.'))) return null;
    if (!cache.has(name)) {
      try { cache.set(name, git(['show', `${sha}:${name}`])); } catch { cache.set(name, null); }
    }
    return cache.get(name);
  };
  const report = { commit: sha, ...inspectSource(read, args[3]) };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.errors.length ? 1 : 0;
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message.startsWith('Usage:') ? error.message : 'Preflight failed: invalid arguments or Git reference'); process.exitCode = 1; }
}
module.exports = { inspectSource };
