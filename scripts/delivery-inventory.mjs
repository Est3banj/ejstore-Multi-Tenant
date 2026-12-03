// A conservative whole-source review unit, never a staging instruction.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const manifest = new URL('../docs/delivery-selection.json', import.meta.url);
const saved = JSON.parse(readFileSync(manifest, 'utf8'));
// Trust the previously committed review, not two mutually editable JSON files.
// Advancing this anchor is a separate, explicit review of this source file.
const reviewedSource = '966d00dbd15bb9694e6f17401d3a360c30636598';
const reviewed = JSON.parse(git(['show', `${reviewedSource}:docs/delivery-selection.json`]));
const base = reviewed.base;
assert.equal(saved.base, base, 'Inventory base differs from committed review anchor');
for (const entry of reviewed.entries.filter(entry => entry.action === 'delete')) {
  assert.ok(!existsSync(root + entry.path), `Deleted reviewed source reintroduced: ${entry.path}`);
}
assert.match(base, /^[a-f0-9]{40}$/, 'Inventory requires an immutable selected base');
assert.equal(git(['rev-parse', `${base}^{commit}`]).trim(), base);
assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--check'));
const excluded = path => path === 'docs/delivery-selection.json'
  || /(^|\/)(node_modules|dist|dist-ssr|\.git|\.firebase|\.vercel|playwright-report|test-results|coverage|__pycache__)(\/|$)/.test(path)
  || /(^|\/)\.env(?!\.example$)/.test(path)
  || /(?:serviceAccount|credentials|users\.json|\.pyc$|\.log$|\.cache$)/i.test(path)
  || /^tests\/security-rules\/SELECTION(?:[_.]|$)/.test(path);
// Classification is relative to the reviewed base, never the moving HEAD/index.
const tracked = new Set(git(['ls-tree', '-r', '--name-only', '-z', base]).split('\0').filter(Boolean));
const currentTracked = git(['ls-files', '-z']).split('\0').filter(Boolean);
const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
const deleted = new Set([...tracked].filter(path => !existsSync(root + path)));
const changed = new Set(git(['diff', '--no-ext-diff', '--name-only', base, '-z']).split('\0').filter(Boolean));
const review = JSON.parse(readFileSync(new URL('../docs/delivery-selection-review.json', import.meta.url), 'utf8'));
assert.equal(base, review.base, 'Selected base differs from review authority');
const paths = [...new Set([...tracked, ...currentTracked, ...untracked,
  ...saved.entries.filter(entry => entry.disposition === 'exclude').map(entry => entry.path)])].filter(path => !excluded(path)).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
for (const path of paths) {
  assert.ok(reviewed.entries.some(entry => entry.path === path) || review.additionalReviewedPaths?.includes(path), `Unreviewed source path: ${path}`);
}
const entries = paths.map(path => {
  const rule = review.dispositions.find(rule => new RegExp(rule.pattern).test(path));
  const unchanged = tracked.has(path) && !changed.has(path) && !deleted.has(path);
  const previous = reviewed.entries.find(entry => entry.path === path);
  assert.ok(unchanged || previous?.disposition !== 'already_in_base_no_commit_entry' || review.additionalReviewedPaths?.includes(path), `New change outside reviewed scope: ${path}`);
  return { path, origin: tracked.has(path) ? 'tracked' : 'untracked', action: deleted.has(path) ? 'delete' : 'include',
    disposition: unchanged ? 'already_in_base_no_commit_entry' : rule?.action || 'candidate_core',
    reason: unchanged ? 'Already in HEAD; no new commit entry.' : rule?.reason || review.selectionSemantics.candidate_core };
});
const report = {
  policy: 'Path inventory, NOT staging approval. action describes filesystem presence only; disposition/reason govern selection. Excluded operational paths are retained as inventory evidence, never read or approved. Events are independent. No release artifacts certified.',
  base,
  packages: ['.', 'api', 'functions', 'tests/security-tools', 'tests/security-rules', 'tests/security-frontend', 'tests/security-p0', 'events'],
  entries,
  proposedCommit: {
    role: 'Exact changed-path proposal only; no staging or commit authorization. Content hashes identify local bytes, never a Git source SHA or release provenance. The manifest itself is included without a self-referential hash.',
    paths: [
      ...entries.filter(entry => entry.disposition === 'candidate_core').map(entry => ({
        path: entry.path,
        action: entry.action === 'delete' ? 'delete' : entry.origin === 'tracked' ? 'modify' : 'add',
        ...(entry.action === 'delete' ? {} : { sha256: createHash('sha256').update(readFileSync(root + entry.path)).digest('hex') }),
        ...(tracked.has(entry.path) ? { patchSha256: createHash('sha256').update(git(['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--binary', '--unified=3', '--diff-algorithm=myers', '--src-prefix=a/', '--dst-prefix=b/', base, '--', entry.path])).digest('hex') } : {}),
      })),
      { path: 'docs/delivery-selection.json', action: tracked.has('docs/delivery-selection.json') ? 'modify' : 'add' },
    ].sort((a, b) => a.path.localeCompare(b.path, 'en')),
  },
};
for (const dir of report.packages) {
  for (const name of ['package.json', 'package-lock.json']) assert.ok(paths.includes(dir === '.' ? name : `${dir}/${name}`), `Missing descriptor/lock ${dir}/${name}`);
}
if (process.argv[2] === '--check') {
  // Deleted tracked paths disappear from ls-files after an authorized commit.
  // Keep their tombstones as review history, while still rejecting reintroduction.
  for (const entry of saved.entries.filter(entry => entry.action === 'delete')) {
    assert.ok(!existsSync(root + entry.path), `Deleted source reintroduced: ${entry.path}`);
  }
  assert.deepEqual(saved.entries, entries, 'Source inventory/disposition changed: review and regenerate');
  for (const entry of entries) {
    const previous = saved.entries.find(item => item.path === entry.path);
    assert.equal(previous?.disposition, entry.disposition, `Selection disposition drift: ${entry.path}`);
    assert.equal(previous?.reason, entry.reason, `Selection reason drift: ${entry.path}`);
  }
  assert.deepEqual(saved.proposedCommit, report.proposedCommit, 'Changed-path/content proposal drift: review and regenerate');
  assert.deepEqual(saved, report, 'Inventory metadata/integrity drift: review and regenerate');
  console.log(`PASS delivery inventory: ${entries.length} source paths, ${deleted.size} tracked deletions; descriptor/lock pairs present`);
} else {
  writeFileSync(manifest, JSON.stringify(report, null, 2) + '\n');
  console.log(`Inventory written: ${entries.length} source paths (${entries.filter(x => x.origin === 'untracked').length} untracked); no staging`);
}
