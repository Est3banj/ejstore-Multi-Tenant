const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const vm = require('node:vm');

function fixture(records, transport) {
  const messages = [], emails = [], writes = [], reads = [], registrations = [];
  const db = {
    collection: collection => ({ doc: id => ({ path: `${collection}/${id}`, get: async () => snap(`${collection}/${id}`) }) }),
    runTransaction: async callback => callback({
      get: async ref => snap(ref.path),
      update: (ref, patch) => { writes.push({ path: ref.path, patch }); Object.assign(records[ref.path], patch); },
    }),
  };
  const snap = path => {
    reads.push(path);
    return { exists: !!records[path], data: () => records[path] };
  };
  const logger = { child() { return this; }, warn() {}, info() {} };
  const config = { db, admin: { firestore: {
    Timestamp: { fromMillis: milliseconds => ({ toMillis: () => milliseconds }) },
    FieldValue: { serverTimestamp: () => 'synthetic-timestamp' },
  } }, createModuleLogger: () => logger };
  function load(file, replacements) {
    const module = { exports: {} }, localRequire = createRequire(file);
    vm.runInThisContext(`(function(require,module,exports){${readFileSync(file, 'utf8')}\n})`, { filename: file })(
      name => Object.hasOwn(replacements, name) ? replacements[name] : localRequire(name), module, module.exports);
    return module.exports;
  }
  const delivery = load(require.resolve('../../functions/services/notificationDelivery'), { '../config': config });
  const helpers = load(require.resolve('../../functions/services/notificationTriggers'), {
    '../config': config, './notificationDelivery': delivery,
    '../telegram': {
      sendTelegramAdminNotification: async (...args) => { messages.push(args); await transport?.(); return true; },
      sendTelegramResellerNotification: (...args) => { messages.push(args); return true; },
    },
    '../email': { sendEmail: (...args) => { emails.push(args); return { ok: true }; }, buildTicketResponseEmail: () => 'synthetic-email' },
  });
  // External Firebase v1 registration boundary only; callback/helper logic is real.
  const register = (path, event) => callback => {
    registrations.push({ path, event, callback }); return callback;
  };
  const events = load(require.resolve('../../functions/notificationEvents'), {
    'firebase-functions/v1': { firestore: { document: path => ({ onCreate: register(path, 'create'), onUpdate: register(path, 'update') }) } },
    './services/notificationTriggers': helpers,
  });
  return { helpers, events, messages, emails, writes, reads, registrations };
}

test('selective gen1 entry registers only the three intended Firestore events', () => {
  const f = fixture({});
  assert.deepEqual(Object.keys(f.events).sort(), ['onNewRecharge', 'onTicketCreated', 'onTicketUpdated']);
  assert.deepEqual(f.registrations.map(({ path, event }) => ({ path, event })), [
    { path: 'recharges/{rechargeId}', event: 'create' },
    { path: 'tickets/{ticketId}', event: 'create' },
    { path: 'tickets/{ticketId}', event: 'update' },
  ]);
});

test('provider checkout event and HTTP notifier never request QR/manual approval or mutate funds', async () => {
  for (const [id, provider] of [['provider-reference', 'wompi'], ['wompi_fixture', undefined]]) {
    const records = { [`recharges/${id}`]: { provider, userId: 'owner', amount: 1000, status: 'pending' }, 'customers/owner': { tenantId: 'a', balance: 50 } };
    const f = fixture(records);
    await f.events.onNewRecharge({}, { params: { rechargeId: id } });
    await f.helpers.onNuevaRecarga({ rechargeId: id }, { auth: { uid: 'owner', token: {} } });
    assert.equal(f.messages.length, 0); assert.equal(f.emails.length, 0); assert.equal(f.writes.length, 0);
    assert.equal(records['customers/owner'].balance, 50);
    assert.ok(f.reads.every(path => path === `recharges/${id}`));
  }
});

test('QR notification is shared and deduplicated across HTTP and event retries without approval', async () => {
  const records = { 'recharges/qr': { userId: 'owner', amount: 1000, status: 'pending' }, 'customers/owner': { tenantId: 'a', balance: 50 } };
  const f = fixture(records);
  await f.helpers.onNuevaRecarga({ rechargeId: 'qr' }, { auth: { uid: 'owner', token: {} } });
  await f.events.onNewRecharge({}, { params: { rechargeId: 'qr' } });
  assert.equal(f.messages.length, 1); assert.equal(f.emails.length, 0);
  assert.ok(f.writes.every(write => write.path === 'recharges/qr'));
  assert.equal(f.writes.filter(write => 'notifiedAt' in write.patch).length, 1);
  assert.equal(records['recharges/qr'].notifiedAt, 'synthetic-timestamp');
  assert.deepEqual(records['recharges/qr'].notifiedAtDelivery, { status: 'sent', sent: { admin: true } });
  assert.equal(records['recharges/qr'].status, 'pending'); assert.equal(records['customers/owner'].balance, 50);
});

test('gen1 event stays pending until its notification transport completes', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const f = fixture({ 'recharges/qr': { userId: 'owner', status: 'pending' }, 'customers/owner': { tenantId: 'a' } }, () => pending);
  let completed = false;
  const event = f.events.onNewRecharge({}, { params: { rechargeId: 'qr' } }).then(() => { completed = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.messages.length, 1); assert.equal(completed, false);
  assert.equal(f.writes.some(write => 'notifiedAt' in write.patch), false);
  finish(); await event;
  assert.equal(completed, true);
});

test('ticket event/HTTP coexistence emits once per creation and resolved transition', async () => {
  const records = { 'tickets/t': { tenantId: 'a', userId: 'owner', userRole: 'reseller', userEmail: 'fixture@example.invalid', status: 'pending' } };
  const f = fixture(records);
  await f.events.onTicketCreated({}, { params: { ticketId: 't' } });
  await f.helpers.onTicketCreated({ ticketId: 't' }, { auth: { uid: 'owner', token: {} } });
  assert.equal(f.messages.length, 1);
  await f.events.onTicketUpdated({}, { params: { ticketId: 't' } });
  assert.equal(f.emails.length, 0);
  records['tickets/t'].status = 'resolved';
  await f.events.onTicketUpdated({}, { params: { ticketId: 't' } });
  await assert.rejects(f.helpers.onTicketUpdated({ ticketId: 't' }, { auth: { uid: 'owner', token: {} } }), { code: 'permission-denied' });
  await f.helpers.onTicketUpdated({ ticketId: 't' }, { auth: { uid: 'admin', token: { role: 'admin', tenantId: 'a' } } });
  assert.equal(f.messages.length, 3); assert.equal(f.emails.length, 1);
  assert.ok(f.writes.every(write => write.path === 'tickets/t'));
  assert.equal(f.writes.filter(write => 'notifiedAt' in write.patch).length, 1);
  assert.equal(f.writes.filter(write => 'resolvedNotifiedAt' in write.patch).length, 1);
  assert.deepEqual(records['tickets/t'].resolvedNotifiedAtDelivery, { status: 'sent', sent: { reseller: true, admin: true, email: true } });
});
