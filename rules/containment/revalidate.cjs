// Remote GETs only. No document queries, token output, refresh or rules compilation.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const out = process.stdout.write.bind(process.stdout);
process.stdout.write = () => true;
process.stderr.write = () => true;
const hash = x => crypto.createHash('sha256').update(x).digest('hex');
const expected = 'c24b7c5fb757eeba7ec67e22fc0c5e514332624ae608584a6261e99cc62e276c';
async function main() {
  const startedAt = new Date().toISOString();
  const cli = fs.realpathSync(cp.execFileSync('which', ['firebase'], {encoding: 'utf8'}).trim());
  const auth = require(path.resolve(path.dirname(cli), '../auth.js'));
  const token = auth.getProjectDefaultAccount(root)?.tokens?.access_token;
  assert.ok(token, 'NO_CACHED_SESSION');
  async function get(name) {
    const response = await fetch(`https://firebaserules.googleapis.com/v1/${name}`, {
      headers: {Authorization: `Bearer ${token}`}, signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, 200, `GET_FAILED_HTTP_${response.status}`);
    return response.json();
  }
  const releaseName = 'projects/ejstore-web/releases/cloud.firestore';
  const release = await get(releaseName);
  const rulesetName = 'projects/ejstore-web/rulesets/a6c1de22-ebfa-47ca-9e84-4b8f1f2000a4';
  assert.equal(release.name, releaseName);
  assert.equal(release.rulesetName, rulesetName, 'STALE_BASELINE');
  const ruleset = await get(rulesetName);
  assert.equal(ruleset.source.files.length, 1);
  const file = ruleset.source.files[0];
  assert.equal(file.name, 'firestore.rules');
  assert.equal(hash(file.content), expected, 'REMOTE_BYTES_CHANGED');
  // Locally inspected source includes schema literals/comments, no credential material.
  // Persist ONLY metadata; the remote raw source never leaves memory.
  const fixture = fs.readFileSync(path.join(root, 'tests/security-rules/fixtures/audited-original.rules'));
  assert.equal(hash(fixture), expected);
  assert.ok(fixture.equals(Buffer.from(file.content)), 'FIXTURE_NOT_BYTE_IDENTICAL');
  const again = await get(releaseName);
  assert.equal(again.rulesetName, release.rulesetName);
  assert.equal(again.updateTime, release.updateTime, 'RELEASE_CHANGED_DURING_READ');
  const evidence = {startedAt, finishedAt: new Date().toISOString(), project: 'ejstore-web',
    releaseName, rulesetName, releaseUpdateTime: release.updateTime, rulesetCreateTime: ruleset.createTime,
    file: file.name, bytes: fixture.length, sha256: expected, exactFixtureMatch: true,
    releaseStableAcrossRead: true, methods: ['GET release', 'GET ruleset', 'GET release'],
    rawRemoteSourcePersisted: false};
  fs.writeFileSync(path.join(__dirname, 'remote-baseline.json'), JSON.stringify(evidence, null, 2) + '\n');
  out(JSON.stringify(evidence) + '\n');
}
main().catch(() => { out('REVALIDATION_FAILED_NO_RAW_ERROR_OUTPUT\n'); process.exitCode = 1; });
