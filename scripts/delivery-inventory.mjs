// A conservative whole-source review unit, never a staging instruction.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const manifest = new URL('../docs/delivery-selection.json', import.meta.url);
assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--check'));
const excluded = path => path === 'docs/delivery-selection.json'
  || /(^|\/)(node_modules|dist|dist-ssr|\.git|\.firebase|\.vercel|playwright-report|test-results|coverage|__pycache__)(\/|$)/.test(path)
  || /(^|\/)\.env(?!\.example$)/.test(path)
  || /(?:serviceAccount|credentials|users\.json|\.pyc$|\.log$|\.cache$)/i.test(path)
  || /^tests\/security-rules\/SELECTION(?:[_.]|$)/.test(path);
const tracked = new Set(git(['ls-files', '-z']).split('\0').filter(Boolean));
const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
const deleted = new Set(git(['ls-files', '--deleted', '-z']).split('\0').filter(Boolean));
const changed = new Set(git(['diff', '--name-only', 'HEAD', '-z']).split('\0').filter(Boolean));
const review = JSON.parse(readFileSync(new URL('../docs/delivery-selection-review.json', import.meta.url), 'utf8'));
const paths = [...new Set([...tracked, ...untracked])].filter(path => !excluded(path)).sort();
const entries = paths.map(path => {
  const rule = review.dispositions.find(rule => new RegExp(rule.pattern).test(path));
  const unchanged = tracked.has(path) && !changed.has(path);
  return { path, origin: tracked.has(path) ? 'tracked' : 'untracked', action: deleted.has(path) ? 'delete' : 'include',
    disposition: unchanged ? 'already_in_base_no_commit_entry' : rule?.action || 'candidate_core',
    reason: unchanged ? 'Already in HEAD; no new commit entry.' : rule?.reason || review.selectionSemantics.candidate_core };
});
const report = {
  policy: 'Path inventory, NOT staging approval. action describes filesystem presence only; disposition/reason govern selection. Excluded operational paths are retained as inventory evidence, never read or approved. Events are independent. No release artifacts certified.',
  base: git(['rev-parse', 'HEAD']).trim(),
  packages: ['.', 'api', 'functions', 'tests/security-tools', 'tests/security-rules', 'tests/security-frontend', 'tests/security-p0', 'events'],
  entries,
  proposedCommit: {
    role: 'Exact changed-path proposal only; no staging or commit authorization. Content hashes identify local bytes, never a Git source SHA or release provenance. The manifest itself is included without a self-referential hash.',
    paths: [
      ...entries.filter(entry => entry.disposition === 'candidate_core').map(entry => ({
        path: entry.path,
        action: entry.action === 'delete' ? 'delete' : entry.origin === 'tracked' ? 'modify' : 'add',
        ...(entry.action === 'delete' ? {} : { sha256: createHash('sha256').update(readFileSync(root + entry.path)).digest('hex') }),
      })),
      { path: 'docs/delivery-selection.json', action: tracked.has('docs/delivery-selection.json') ? 'modify' : 'add' },
    ].sort((a, b) => a.path.localeCompare(b.path, 'en')),
  },
};
for (const dir of report.packages) {
  for (const name of ['package.json', 'package-lock.json']) assert.ok(paths.includes(dir === '.' ? name : `${dir}/${name}`), `Missing descriptor/lock ${dir}/${name}`);
}
if (process.argv[2] === '--check') {
  const saved = JSON.parse(readFileSync(manifest, 'utf8'));
  // Deleted tracked paths disappear from ls-files after an authorized commit.
  // Keep their tombstones as review history, while still rejecting reintroduction.
  for (const entry of saved.entries.filter(entry => entry.action === 'delete')) {
    assert.ok(!existsSync(root + entry.path), `Deleted source reintroduced: ${entry.path}`);
  }
  assert.deepEqual(saved.entries.filter(entry => entry.action === 'include').map(entry => entry.path), entries.filter(entry => entry.action === 'include').map(entry => entry.path), 'Source inventory changed: review and regenerate');
  for (const entry of entries) {
    const previous = saved.entries.find(item => item.path === entry.path);
    assert.equal(previous?.disposition, entry.disposition, `Selection disposition drift: ${entry.path}`);
    assert.equal(previous?.reason, entry.reason, `Selection reason drift: ${entry.path}`);
  }
  assert.deepEqual(saved.proposedCommit, report.proposedCommit, 'Changed-path/content proposal drift: review and regenerate');
  console.log(`PASS delivery inventory: ${entries.length} source paths, ${deleted.size} tracked deletions; descriptor/lock pairs present`);
} else {
  writeFileSync(manifest, JSON.stringify(report, null, 2) + '\n');
  console.log(`Inventory written: ${entries.length} source paths (${entries.filter(x => x.origin === 'untracked').length} untracked); no staging`);
}
