// Standalone official emulator lifecycle. Never attaches to the user's demo/8080.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url));
const jar = join(homedir(), '.cache/firebase/emulators/cloud-firestore-emulator-v1.20.4.jar');
assert.equal(process.argv.length, 2, 'No target/config arguments accepted');
await access(jar);
await new Promise((resolve, reject) => {
  const server = createServer(); server.once('error', reject);
  server.listen(8091, '127.0.0.1', () => server.close(resolve));
});
const scratch = await mkdtemp(join(tmpdir(), 'ejstore-legacy-cleanup-'));
let child;
const stop = () => { if (child?.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } } };
process.once('SIGINT', stop); process.once('SIGTERM', stop);
const timer = setTimeout(stop, 90000);
try {
  const rules = join(scratch, 'deny.rules');
  await writeFile(rules, 'rules_version = "2"; service cloud.firestore { match /databases/{db}/documents { match /{doc=**} { allow read, write: if false; } } }');
  const env = { PATH: process.env.PATH, HOME: scratch, TMPDIR: scratch,
    ...(process.env.JAVA_HOME ? { JAVA_HOME: process.env.JAVA_HOME } : {}), GCE_METADATA_HOST: '127.0.0.1:9' };
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java') : 'java';
  child = spawn(java, ['-jar', jar, '--host=127.0.0.1', '--port=8091', '--project_id=demo-ejstore-legacy-cleanup', `--rules=${rules}`], {
    cwd: scratch, env, stdio: ['ignore', 'ignore', 'pipe'], detached: true,
  });
  child.stderr.on('data', () => {}); // Discard emulator request paths; only synthetic data exists here.
  let exited = false; child.once('exit', () => { exited = true; });
  child.once('error', () => { exited = true; });
  let ready = false;
  for (let n = 0; n < 150 && !exited; n++) {
    try { const r = await fetch('http://127.0.0.1:8091/'); await r.body?.cancel(); ready = true; break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  assert.ok(ready, 'Isolated emulator failed to start');
  const test = spawn(process.execPath, ['--require', join(dir, 'loopback-only.cjs'), '--test', '--test-concurrency=1', join(dir, 'legacy-link-cleanup-emulator.test.cjs')], {
    cwd: scratch, env, stdio: 'inherit',
  });
  process.exitCode = await new Promise((resolve, reject) => { test.once('error', reject); test.once('exit', code => resolve(code ?? 1)); });
} finally {
  clearTimeout(timer); stop();
  if (child?.exitCode === null && child?.signalCode === null) await new Promise(r => child.once('exit', r));
  process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
  await rm(scratch, { recursive: true, force: true });
}
