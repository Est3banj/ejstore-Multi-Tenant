// Runs in an isolated fixture. SDKs and application modules are never mocked.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
let networkAttempts = 0;
const deny = () => { networkAttempts++; throw new Error('Events cold start: network forbidden'); };
require('node:net').Socket.prototype.connect = deny;
require('node:tls').connect = deny;
for (const name of ['node:http', 'node:https']) {
  require(name).request = deny;
  require(name).get = deny;
}
require('node:dns').lookup = deny;
require('node:dns').resolve = deny;
globalThis.fetch = deny;

const pkg = require('./package.json');
const lock = require('./package-lock.json');
const events = require('.');
assert.deepEqual(Object.keys(events).sort((a, b) => a < b ? -1 : a > b ? 1 : 0), ['onNewRecharge', 'onTicketCreated', 'onTicketUpdated']);
const expected = [
  ['onNewRecharge', 'create', 'recharges/{rechargeId}'],
  ['onTicketCreated', 'create', 'tickets/{ticketId}'],
  ['onTicketUpdated', 'update', 'tickets/{ticketId}'],
];
const registrations = expected.map(([name, type, path]) => {
  const event = events[name];
  assert.equal(typeof event, 'function');
  assert.equal(typeof event.run, 'function');
  const trigger = event.__trigger;
  assert.equal(trigger.httpsTrigger, undefined);
  assert.equal(trigger.eventTrigger.eventType, `providers/cloud.firestore/eventTypes/document.${type}`);
  assert.equal(trigger.eventTrigger.resource, `projects/demo-ejstore-events/databases/(default)/documents/${path}`);
  assert.equal(event.__endpoint.platform, 'gcfv1');
  return { name, ...trigger.eventTrigger };
});
const versions = {};
for (const name of Object.keys(pkg.dependencies)) {
  versions[name] = JSON.parse(readFileSync(resolve('node_modules', name, 'package.json'), 'utf8')).version;
  assert.equal(versions[name], lock.packages[`node_modules/${name}`].version);
  assert.ok(require.resolve(name).startsWith(resolve('node_modules') + '/'));
}
assert.ok(require.cache[require.resolve('firebase-functions/v1')]);
const loadedSources = Object.keys(require.cache).filter(path => path.startsWith(resolve('functions') + '/'));
assert.ok(!loadedSources.some(path => path.endsWith('/index.js')));
const admin = require('firebase-admin');
// Test the existing lazy Admin initializer with synthetic emulator config only.
assert.equal(admin.apps.length, 0);
require('./functions/config').ensureAdmin();
assert.equal(admin.apps.length, 1);
assert.equal(admin.app().options.projectId, 'demo-ejstore-events');
setImmediate(async () => {
  assert.equal(networkAttempts, 0);
  await admin.app().delete();
  console.log(JSON.stringify({ coldStart: 'PASS', node: process.version, registrations, versions,
    loadedSourceCount: loadedSources.length, adminAppsInitialized: 1, networkAttempts,
    callbacksInvoked: false, productionRuntime: 'NOT_VERIFIED' }));
});
