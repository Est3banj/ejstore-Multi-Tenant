import { nodeFileTrace } from '@vercel/nft';
import { constants, readFileSync, writeFileSync, statSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const source = realpathSync(process.argv[2]);
const evidence = realpathSync(process.argv[3]);
const require = createRequire(import.meta.url);
const { inspectSource } = require(path.join(source, 'tests/security-rules/api-source-preflight.cjs'));
const boundary = inspectSource(name => {
  try { return readFileSync(path.join(source, name), 'utf8'); } catch { return null; }
}, '.');
if (boundary.errors.length) throw new Error(JSON.stringify(boundary));
const result = await nodeFileTrace([path.join(source, 'api.cjs')], {
  base: source, processCwd: source, mixedModules: true,
});
// Preserve the recipe's byte-order serialization; locale sorting changes hashes.
const files = [...result.fileList].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
for (const name of files) {
  const resolved = realpathSync(path.join(source, name));
  if (path.isAbsolute(name) || name.split('/').includes('..') || !resolved.startsWith(source + path.sep)) {
    throw new Error(`Trace escapes source: ${name}`);
  }
  if (!statSync(resolved).isFile()) throw new Error(`Not a regular file: ${name}`);
}
if (!boundary.sources.every(name => files.includes(name))) throw new Error('Incomplete source boundary');
const warnings = [...result.warnings].map(warning => warning.message);
for (const warning of warnings) {
  if (!['"@google-cloud/monitoring"', '"encoding"', '/LICENSE as script', '/LICENSE as module']
    .some(known => warning.includes(known))) throw new Error(warning);
}
writeFileSync(path.join(evidence, 'trace.json'), JSON.stringify({
  files, warnings, boundary, host: { node: process.version, platform: process.platform, arch: process.arch },
  targetRuntimeExecuted: false,
  reasons: Object.fromEntries([...result.reasons].map(([name, reason]) => [name, { ...reason, parents: [...reason.parents] }])),
}, null, 2) + '\n', { flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW });
