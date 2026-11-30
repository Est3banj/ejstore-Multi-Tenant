const assert = require('node:assert/strict');
const { test } = require('node:test');
const { inspectEvents, local, committed, sourceSha } = require('./events-source.cjs');

test('frozen source maps only its literal event closure and isolated descriptor', () => {
  const report = inspectEvents('--ref');
  assert.equal(report.source, sourceSha);
  assert.equal(report.allMatchFrozenSource, true);
  assert.equal(report.inputs.length, 15);
  assert.ok(!report.inputs.some(x => /index\.js|api\//.test(x.path)));
  assert.equal(report.recipe, 'working-tree-uncommitted');
  assert.equal(report.releaseReady, false);
  assert.equal(report.artifact, 'NOT_GENERATED');
});

test('working tree drift is identified without claiming frozen provenance', () => {
  const report = inspectEvents('--working-tree', local, name => committed(name) + '\n// local drift\n');
  assert.equal(report.source, 'working-tree');
  assert.equal(report.allMatchFrozenSource, false);
  assert.ok(report.inputs.every(x => !x.matchesFrozenSource));
});

test('rejects missing SDK, mutable versions, lock mismatch and lifecycle hooks', () => {
  for (const mutate of [
    pkg => { delete pkg.dependencies['firebase-functions']; },
    pkg => { pkg.dependencies['firebase-functions'] = '^4.9.0'; },
    pkg => { pkg.dependencies['firebase-functions'] = '4.8.0'; },
    pkg => { pkg.scripts = { preinstall: 'unreviewed' }; },
    pkg => { pkg.main = 'functions/index.js'; },
  ]) {
    assert.throws(() => inspectEvents('--ref', name => {
      if (name !== 'events/package.json') return local(name);
      const pkg = JSON.parse(local(name)); mutate(pkg); return JSON.stringify(pkg);
    }));
  }
});

test('rejects missing, escaping and dynamic source dependencies', () => {
  for (const change of ["require(variable);", "require('../../outside');", "require('./missing');"]) {
    assert.throws(() => inspectEvents('--ref', local, name => {
      const text = committed(name);
      return name === 'functions/notificationEvents.js' ? text + '\n' + change : text;
    }));
  }
});

test('rejects dependency without registry integrity and Firebase hooks', () => {
  assert.throws(() => inspectEvents('--ref', name => {
    if (name !== 'events/package-lock.json') return local(name);
    const lock = JSON.parse(local(name));
    delete lock.packages['node_modules/firebase-functions'].integrity;
    return JSON.stringify(lock);
  }));
  assert.throws(() => inspectEvents('--ref', name => name === 'events/firebase.template.json'
    ? '{"functions":{"source":"../functions","predeploy":["npm run build"]}}' : local(name)));
});
