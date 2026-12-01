import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { access, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

assert.equal(process.argv.length, 2);
const packageDir = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const cache = join(homedir(), '.cache/firebase/emulators');
await access(join(cache, 'cloud-firestore-emulator-v1.20.4.jar'));
for (const port of [8089, 4409, 4509, 9159]) {
  await new Promise((resolve, reject) => {
    const server = createServer(); server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}
const scratch = await mkdtemp(join(tmpdir(), 'ejstore-containment-'));
const projectId = 'demo-ejstore-containment';
const env = {PATH:process.env.PATH, ...(process.env.JAVA_HOME ? {JAVA_HOME:process.env.JAVA_HOME}:{}),
  HOME:scratch, XDG_CONFIG_HOME:scratch, TMPDIR:scratch, CI:'true', NO_UPDATE_NOTIFIER:'1',
  FIREBASE_CLI_DISABLE_TELEMETRY:'1', FIREBASE_EMULATORS_PATH:cache,
  GCE_METADATA_HOST:'127.0.0.1:9', GCLOUD_PROJECT:projectId, GOOGLE_CLOUD_PROJECT:projectId,
  FIRESTORE_EMULATOR_HOST:'127.0.0.1:8089',
  NODE_OPTIONS:`--require=${JSON.stringify(join(packageDir, 'loopback-only.cjs'))}`};
let child;
let timer;
const stop = () => { if (child?.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if(e.code !== 'ESRCH') throw e; } } };
const interrupt = () => { stop(); process.exitCode = 130; };
process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
const startedAt = new Date().toISOString();
let output = '';
try {
  const version = spawnSync('firebase', ['--version'], {cwd:scratch, env, encoding:'utf8', timeout:15000});
  assert.equal(version.status, 0); assert.equal(version.stdout.trim(), '15.15.0');
  const quote = arg => `'${arg.replaceAll("'", "'\\''")}'`;
  const command = [process.execPath, '--test', '--test-concurrency=1', '--test-timeout=60000',
    '--test-reporter=tap', join(packageDir,'containment.test.mjs')].map(quote).join(' ');
  child = spawn('firebase', ['emulators:exec', '--only','firestore','--project', projectId,
    '--config', join(root,'rules/containment/firebase.containment.json'), '--non-interactive',command],
  {cwd:scratch, env, stdio:['ignore','pipe','pipe'], detached:true});
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk.toString(); });
  timer = setTimeout(stop, 180000);
  const code = await new Promise((resolve,reject) => { child.once('error',reject); child.once('exit',c => resolve(c ?? 1)); });
  if (code !== 0) process.stderr.write(output);
  await writeFile(join(root,'rules/containment/emulator.tap'),output);
  const count = label => Number(output.match(new RegExp(`^# ${label} (\\d+)$`,'m'))?.[1] ?? -1);
  assert.ok(count('tests') > 0, 'No test evidence');
  assert.equal(count('fail'),0); assert.equal(count('skipped'),0); assert.equal(count('cancelled'),0);
  const manifest = JSON.parse(await readFile(join(root,'rules/containment/manifest.json')));
  await writeFile(join(root,'rules/containment/test-results.json'),JSON.stringify({startedAt,finishedAt:new Date().toISOString(),
    command:'node tests/security-rules/run-containment.mjs', exitCode:code, node:process.version,
    firebaseCLI:version.stdout.trim(), emulator:'cloud-firestore-emulator-v1.20.4.jar', projectId,
    loopbackOnly:true, baselineSHA256:manifest.remote.sha256,
    containmentSHA256:manifest.files['rules/containment/firestore.containment.rules'].sha256,
    tests:count('tests'),pass:count('pass'),fail:count('fail'),skipped:count('skipped'),cancelled:count('cancelled'),
    manifestPreparedAt:manifest.preparedAt, log:'rules/containment/emulator.tap'},null,2)+'\n');
  process.exitCode = code;
  console.log(JSON.stringify({exitCode:code,tests:count('tests'),pass:count('pass'),fail:count('fail'),skipped:count('skipped'),log:'rules/containment/emulator.tap'}));
} finally {
  clearTimeout(timer); stop(); process.removeListener('SIGINT',interrupt); process.removeListener('SIGTERM',interrupt);
  await rm(scratch,{recursive:true,force:true});
}
