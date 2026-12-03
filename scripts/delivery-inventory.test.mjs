import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('reviewed base survives fixture commit and rejects real source/scope/manifest drift', () => {
  const root = mkdtempSync(join(tmpdir(), 'delivery-inventory-fixture-'));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const put = (path, text) => writeFileSync(join(root, path), text);
  const run = (...args) => spawnSync(process.execPath, ['scripts/delivery-inventory.mjs', ...args], { cwd: root, encoding: 'utf8' });
  const pass = result => assert.equal(result.status, 0, result.stderr);
  const fail = result => assert.notEqual(result.status, 0, result.stdout);
  try {
    for (const dir of ['scripts', 'docs', 'api', 'functions', 'events', 'tests/security-tools', 'tests/security-rules', 'tests/security-frontend', 'tests/security-p0']) mkdirSync(join(root, dir), { recursive: true });
    copyFileSync(new URL('./delivery-inventory.mjs', import.meta.url), join(root, 'scripts/delivery-inventory.mjs'));
    for (const dir of ['.', 'api', 'functions', 'events', 'tests/security-tools', 'tests/security-rules', 'tests/security-frontend', 'tests/security-p0']) {
      for (const file of ['package.json', 'package-lock.json']) put(`${dir}/${file}`, '{}\n');
    }
    put('source.js', 'original\n'); put('deleted.js', 'tombstone\n');
    put('docs/delivery-selection-review.json', JSON.stringify({ dispositions: [], selectionSemantics: { candidate_core: 'reviewed' } }));
    git('init', '--quiet'); git('add', '.');
    const commit = () => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'test: fixture');
    commit();
    const base = git('rev-parse', 'HEAD');
    put('docs/delivery-selection-review.json', JSON.stringify({ base, dispositions: [], selectionSemantics: { candidate_core: 'reviewed' } }));
    const paths = git('ls-files').split('\n').filter(path => path !== 'docs/delivery-selection.json');
    const candidates = ['source.js', 'deleted.js', 'scripts/delivery-inventory.mjs', 'docs/delivery-selection-review.json'];
    put('docs/delivery-selection.json', JSON.stringify({ base, entries: paths.map(path => ({ path, action: path === 'deleted.js' ? 'delete' : 'include', disposition: candidates.includes(path) ? 'candidate_core' : 'already_in_base_no_commit_entry' })) }));
    rmSync(join(root, 'deleted.js'));
    git('add', '.'); commit();
    const anchor = git('rev-parse', 'HEAD');
    const checkerPath = join(root, 'scripts/delivery-inventory.mjs');
    writeFileSync(checkerPath, readFileSync(checkerPath, 'utf8').replace('966d00dbd15bb9694e6f17401d3a360c30636598', anchor));
    put('source.js', 'reviewed hunk\n');
    pass(run()); pass(run('--check'));
    const manifest = readFileSync(join(root, 'docs/delivery-selection.json'), 'utf8');
    git('add', '.'); commit(); pass(run('--check'));
    put('source.js', 'unreviewed hunk\n'); fail(run('--check')); put('source.js', 'reviewed hunk\n');
    put('outside.js', 'outside\n'); fail(run('--check')); fail(run()); rmSync(join(root, 'outside.js'));
    put('deleted.js', 'reintroduced\n'); fail(run('--check')); fail(run()); rmSync(join(root, 'deleted.js'));
    const tampered = JSON.parse(manifest); tampered.proposedCommit.paths.find(entry => entry.path === 'source.js').patchSha256 = '0'.repeat(64);
    put('docs/delivery-selection.json', JSON.stringify(tampered)); fail(run('--check'));
    put('docs/delivery-selection.json', manifest); pass(run('--check'));
    const metadata = JSON.parse(manifest); metadata.packages = [];
    put('docs/delivery-selection.json', JSON.stringify(metadata)); fail(run('--check'));
    put('docs/delivery-selection.json', manifest);
    // Coordinated edits must not turn a moving HEAD into a new review base.
    const reviewText = readFileSync(join(root, 'docs/delivery-selection-review.json'), 'utf8');
    const rebased = JSON.parse(manifest);
    rebased.base = git('rev-parse', 'HEAD');
    put('docs/delivery-selection.json', JSON.stringify(rebased));
    put('docs/delivery-selection-review.json', JSON.stringify({ ...JSON.parse(reviewText), base: rebased.base }));
    fail(run());
    put('docs/delivery-selection.json', manifest);
    put('docs/delivery-selection-review.json', reviewText);
    // A forged manifest entry is not an explicit reviewed scope extension.
    put('outside.js', 'outside\n');
    const expanded = JSON.parse(manifest);
    expanded.entries.push({ path: 'outside.js', disposition: 'candidate_core' });
    put('docs/delivery-selection.json', JSON.stringify(expanded));
    fail(run());
    rmSync(join(root, 'outside.js'));
    put('docs/delivery-selection.json', manifest);
    put('package.json', '{"unreviewed":true}\n'); fail(run('--check')); fail(run());
    const promoted = JSON.parse(manifest);
    promoted.entries.find(entry => entry.path === 'package.json').disposition = 'candidate_core';
    put('docs/delivery-selection.json', JSON.stringify(promoted)); fail(run());
    put('docs/delivery-selection.json', manifest); put('package.json', '{}\n');
    put('outside.js', 'outside\n'); git('add', 'outside.js'); commit(); fail(run('--check')); fail(run());
  } finally { rmSync(root, { recursive: true, force: true }); }
});
