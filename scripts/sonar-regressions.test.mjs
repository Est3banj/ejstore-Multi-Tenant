// Offline recipe boundary fixtures only: no build, network or application execution.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createHash } from 'node:crypto';

test('trace confines traced files and refuses output symlinks while allowing operator-selected external directories', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'sonar-trace-'));
  const put = (path, data) => writeFileSync(join(fixture, path), data);
  try {
    for (const dir of ['node_modules/@vercel/nft', 'source/tests/security-rules', 'evidence', 'outside']) mkdirSync(join(fixture, dir), { recursive: true });
    copyFileSync(new URL('./artifact-recipe/trace.mjs', import.meta.url), join(fixture, 'trace.mjs'));
    put('node_modules/@vercel/nft/package.json', JSON.stringify({ type: 'module', exports: './index.js' }));
    put('node_modules/@vercel/nft/index.js', `import { readFileSync } from 'node:fs';
      export async function nodeFileTrace() { return { fileList: new Set(JSON.parse(readFileSync(new URL('../../../files.json', import.meta.url)))), warnings: new Set(), reasons: new Map() }; }`);
    put('source/tests/security-rules/api-source-preflight.cjs', 'exports.inspectSource = () => ({ errors: [], sources: ["api.cjs"] });');
    const names = ['api.cjs', 'a space.js', 'é.js', 'Z.js', '10.js', '2.js', 'a[1].js'];
    for (const name of names) put(`source/${name}`, '// synthetic fixture, never executed\n');
    put('files.json', JSON.stringify(names));
    const run = () => spawnSync(process.execPath, [join(fixture, 'trace.mjs'), join(fixture, 'source'), join(fixture, 'evidence')], { encoding: 'utf8' });
    assert.equal(run().status, 0);
    const output = join(fixture, 'evidence/trace.json');
    const report = JSON.parse(readFileSync(output));
    assert.deepEqual(report.files, [...names].sort());
    const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
    assert.equal(sha(report.files), sha([...names].sort()), 'Historical UTF-16 file-list digest unchanged');
    for (const name of ['../outside/private.js', join(fixture, 'outside/private.js')]) {
      put('outside/private.js', 'sentinel');
      put('files.json', JSON.stringify(['api.cjs', name]));
      assert.notEqual(run().status, 0, 'Traversal/absolute trace must fail');
    }
    symlinkSync(join(fixture, 'outside/private.js'), join(fixture, 'source/escape.js'));
    put('files.json', JSON.stringify(['api.cjs', 'escape.js']));
    assert.notEqual(run().status, 0, 'Traced symlink escape must fail');
    put('files.json', JSON.stringify(names));
    rmSync(output);
    symlinkSync(join(fixture, 'outside/private.js'), output);
    assert.notEqual(run().status, 0, 'Output symlink must fail');
    assert.equal(readFileSync(join(fixture, 'outside/private.js'), 'utf8'), 'sentinel');
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
