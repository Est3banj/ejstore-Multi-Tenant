// Inspect source text only: no application import, credentials or network.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const { inspectSource } = require('../tests/security-rules/api-source-preflight.cjs');
const firebase = JSON.parse(readFileSync(root + 'firebase.json', 'utf8'));
assert.ok(!firebase.functions && !firebase.emulators?.functions && !firebase.emulators?.pubsub, 'Root Firebase config must not advertise a compute deployment/emulator');
assert.ok(readFileSync(root + '.vercelignore', 'utf8').split(/\r?\n/).includes('/events/'), 'Independent events recipe must not be uploaded with Vercel sources');
const report = inspectSource(name => existsSync(root + name) ? readFileSync(root + name, 'utf8') : null, '.');
assert.deepEqual(report.errors, [], 'Vercel source/dependency closure must be self-contained');
assert.ok(report.sources.every(name => !name.startsWith('events/')), 'Events recipe must remain independent');
for (const dependency of ['firebase-functions', 'firebase-functions-test', 'ioredis']) {
  assert.ok(!report.externalDependencies.includes(dependency), `Forbidden Vercel runtime dependency: ${dependency}`);
  for (const path of ['package.json', 'api/package.json', 'functions/package.json']) {
    const pkg = JSON.parse(readFileSync(root + path, 'utf8'));
    assert.ok(!pkg.dependencies?.[dependency] && !pkg.devDependencies?.[dependency], `${path}: ${dependency}`);
  }
}
console.log(`PASS Vercel boundary: ${report.sourceCount} local sources; events independent; no Cloud Functions/Redis dependency. Source only.`);
