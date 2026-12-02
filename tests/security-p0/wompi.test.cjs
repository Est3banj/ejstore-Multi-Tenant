// Synthetic fixtures based on Wompi Colombia docs, retrieved 2026-11-25.
// Real handlers + real Auth/Firestore emulators. Only outbound provider HTTP
// and notifications use the existing infrastructure boundary.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fixture = require('./boundaries.cjs');
const { db, auth, admin } = fixture;
const { hash, verifyEvent } = require('../../functions/services/wompiProtocol');
const { DEFAULT_POLICY, calculateQuote, normalizePolicies } = require('../../functions/services/wompiFees');
const { getWompiConfig, saveWompiConfig, getWompiAvailability, getWompiQuote, createWompiCheckout, reconcileWompiPayment, handleWompiEvent, wompiWebhook } = require('../../functions/wompi');
const { processRecharge, checkRechargePayment, createRechargeRequest, getRechargeHistory, settleRechargeTransaction } = require('../../functions/recharges');
let tenantId, customer, adminCtx, calls;
const credentials = (environment = 'prod') => ({ enabled: true, environment,
  publicKey: `pub_${environment}_SYNTHETIC`, privateKey: `prv_${environment}_SYNTHETIC`,
  eventsSecret: `${environment}_events_SYNTHETIC`, integritySecret: `${environment}_integrity_SYNTHETIC` });
async function user(role, tenant = tenantId) {
  const record = await auth.createUser({ email: `${randomUUID()}@example.invalid`, password: 'synthetic-test-only' });
  await auth.setCustomUserClaims(record.uid, { role, ...(tenant ? { tenantId: tenant } : {}) });
  if (['client', 'customer'].includes(role) && tenant) {
    await db.collection('users').doc(record.uid).set({ customerTenantId: tenant });
  }
  return { auth: { uid: record.uid, token: { role, email_verified: true } } };
}
beforeEach(async () => {
  tenantId = `w-${randomUUID()}`; calls = [];
  await db.collection('tenants').doc(tenantId).set({ name: 'Synthetic' });
  adminCtx = await user('admin'); customer = await user('client');
  await db.collection('customers').doc(customer.auth.uid).set({ tenantId, balance: 10000, name: 'Synthetic Customer', phone: '3001234567' });
  fixture.setEmails([]);
  fixture.setWompiGet(async (url, options) => { calls.push({ url, options }); throw new Error('No response'); });
});
after(fixture.close);
afterEach(() => assert.equal(fixture.transactionStats().activeTransactions, 0, 'Test must await all transaction outcomes'));
const config = (env = 'prod') => saveWompiConfig({ tenantId, ...credentials(env) }, adminCtx);
const acceptedQuotes = new Map();
const create = async (ctx = customer, amount = 50000, key = randomUUID()) => {
  const cacheKey = `${ctx.auth.uid}:${key}`;
  if (!acceptedQuotes.has(cacheKey)) acceptedQuotes.set(cacheKey, await getWompiQuote({ amount }, ctx));
  return createWompiCheckout({ amount, idempotencyKey: key, expectedQuoteHash: acceptedQuotes.get(cacheKey).quoteHash }, ctx);
};
const balance = async (ctx = customer, collection = 'customers') => (await db.collection(collection).doc(ctx.auth.uid).get()).data().balance;
function event(reference, overrides = {}, environment = 'prod') {
  const value = { event: 'transaction.updated', environment, timestamp: 1530291411,
    data: { transaction: { id: `tx-${randomUUID()}`, reference, amount_in_cents: 5000000, currency: 'COP', status: 'APPROVED', ...overrides } },
    signature: { properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'] } };
  value.signature.checksum = hash(value.signature.properties.map(path => value.data.transaction[path.split('.')[1]]).join('') + value.timestamp + credentials(environment).eventsSecret);
  return value;
}
function provider(value, overrides = {}) {
  fixture.setWompiGet(async (url, options) => {
    calls.push({ url, options }); return { data: { data: { ...value.data.transaction, ...overrides } } };
  });
}
async function assertUntouched(reference) {
  assert.equal(await balance(), 10000);
  assert.equal((await db.collection('recharges').doc(reference).get()).data().status, 'pending');
  assert.equal((await db.collection('balanceTransactions').doc(reference).get()).exists, false);
}
async function assertAtomicRaceState(reference, amount, outcomes) {
  const receipt = (await db.collection('recharges').doc(reference).get()).data();
  const intent = (await db.collection('wompi_intents').doc(reference).get()).data();
  const ledger = await db.collection('balanceTransactions').where('rechargeId', '==', reference).get();
  const consumption = await db.collection('wompi_payment_consumptions').where('rechargeId', '==', reference).get();
  const committed = receipt.status === 'approved';
  assert.equal(intent.status, receipt.status);
  assert.equal(await balance(), 10000 + (committed ? amount : 0));
  assert.equal(ledger.size, committed ? 1 : 0); assert.equal(consumption.size, committed ? 1 : 0);
  assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).exists, !committed);
  if (committed) assert.equal(ledger.docs[0].data().amount, amount);
  console.log('Wompi race atomic state:', JSON.stringify({ status: receipt.status, ledger: ledger.size,
    consumption: consumption.size, outcomes: outcomes.map(outcome => outcome.status === 'fulfilled' ? 'fulfilled' : outcome.reason?.code) }));
}

test('lost webhook: owner locator is verified against frozen merchant and total; Sandbox settles once without balance', async () => {
  await saveWompiConfig({ tenantId, ...credentials('test'), feePolicies: { test: { payer: 'customer', rateBps: 265, fixedFee: 700, vatBps: 1900 } } }, adminCtx);
  const created = await create(customer, 10000);
  const value = event(created.reference, { amount_in_cents: 1118600 }, 'test');
  provider(value, { merchant: { public_key: credentials('test').publicKey } });
  const data = { rechargeId: created.reference, transactionId: value.data.transaction.id };
  const outcomes = await Promise.all([reconcileWompiPayment(data, customer), reconcileWompiPayment(data, customer)]);
  assert(outcomes.some(outcome => outcome.status === 'sandbox_approved' && outcome.providerChecked));
  const count = calls.length;
  assert.equal((await reconcileWompiPayment(data, customer)).status, 'sandbox_approved');
  assert.equal(calls.length, count);
  await handleWompiEvent(value, 'test');
  assert.equal(await balance(), 10000);
  assert.equal((await db.collection('balanceTransactions').doc(created.reference).get()).exists, false);
  assert.equal((await db.collection('recharges').doc(created.reference).get()).data().providerStatus, 'APPROVED');
  assert.equal((await db.collection('recharges').doc(created.reference).get()).data().feeQuote.totalAmount, 11186);
  assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).exists, false);
  assert.equal((await db.collection('wompi_payment_consumptions').where('rechargeId', '==', created.reference).get()).size, 1);
});

test('reconciliation rejects foreign actors and tenants before provider requests; missing id stays pending', async () => {
  await config(); const created = await create(); const other = await user('client');
  await db.collection('customers').doc(other.auth.uid).set({ tenantId, balance: 0 });
  const data = { rechargeId: created.reference, transactionId: 'untrusted-locator' };
  await assert.rejects(reconcileWompiPayment(data, { auth: null }), { code: 'unauthenticated' });
  await assert.rejects(reconcileWompiPayment(data, other));
  await assert.rejects(reconcileWompiPayment({ ...data, tenantId: 'other' }, customer));
  assert.equal((await reconcileWompiPayment({ rechargeId: created.reference }, customer)).requiresTransactionId, true);
  assert.equal(calls.length, 0); await assertUntouched(created.reference);
});

test('untrusted callback status cannot settle wrong id, reference, total, currency or merchant; absent merchant fails closed', async () => {
  await config(); const created = await create(), value = event(created.reference);
  for (const override of [{ id: 'other' }, { reference: 'other' }, { amount_in_cents: 1 }, { currency: 'USD' },
    { merchant: { public_key: 'pub_prod_OTHER' } }, { merchant: undefined }, { status: 'UNKNOWN' }]) {
    await db.collection('wompi_intents').doc(created.reference).update({ reconcileAfterMs: 0 });
    provider(value, { merchant: { public_key: credentials().publicKey }, ...override });
    await assert.rejects(reconcileWompiPayment({ rechargeId: created.reference, transactionId: value.data.transaction.id, status: 'APPROVED' }, customer));
    await assertUntouched(created.reference);
    assert.equal((await db.collection('wompi_intents').doc(created.reference).get()).data().verifiedTransactionId, undefined);
  }
});

test('verified pending id survives callback loss; lease bounds checks and frozen version survives rotation', async () => {
  await config(); const created = await create(), value = event(created.reference, { status: 'PENDING' });
  provider(value, { merchant: { public_key: credentials().publicKey } });
  const data = { rechargeId: created.reference, transactionId: value.data.transaction.id };
  assert.equal((await reconcileWompiPayment(data, customer)).status, 'pending');
  await reconcileWompiPayment({ ...data, transactionId: 'other' }, customer); assert.equal(calls.length, 1);
  await config('test');
  await db.collection('wompi_intents').doc(created.reference).update({ reconcileAfterMs: 0 });
  provider(value, { status: 'APPROVED', merchant: { public_key: credentials().publicKey } });
  assert.equal((await reconcileWompiPayment({ rechargeId: created.reference }, customer)).status, 'approved');
  assert.equal(calls[1].options.headers.Authorization, `Bearer ${credentials().privateKey}`);
  assert.equal(await balance(), 60000);
});

test('provider outage stays pending without storing an unverified locator or leaking transport errors', async () => {
  await config(); const created = await create();
  await assert.rejects(reconcileWompiPayment({ rechargeId: created.reference, transactionId: 'not-yet-visible' }, customer), error =>
    error.code === 'unavailable' && !error.message.includes('No response'));
  await assertUntouched(created.reference);
  assert.equal((await db.collection('wompi_intents').doc(created.reference).get()).data().verifiedTransactionId, undefined);
});

test('incident: declined attempt cannot block a verified approval on the same frozen checkout', async () => {
  await saveWompiConfig({ tenantId, ...credentials(), feePolicies: { prod: { payer: 'customer', rateBps: 265, fixedFee: 700, vatBps: 1900 } } }, adminCtx);
  const created = await create(customer, 1000);
  assert.equal(created.feeQuote.totalAmount, 1893);
  const declined = event(created.reference, { id: 'synthetic-first-declined', status: 'DECLINED', amount_in_cents: 189300 });
  provider(declined); await handleWompiEvent(declined, 'prod');
  const approved = event(created.reference, { id: 'synthetic-second-approved', amount_in_cents: 189300 });
  provider(approved); await handleWompiEvent(approved, 'prod'); await handleWompiEvent(approved, 'prod');
  assert.equal(await balance(), 11000);
  const receipt = (await db.collection('recharges').doc(created.reference).get()).data();
  assert.equal(receipt.status, 'approved'); assert.equal(receipt.transactionId, approved.data.transaction.id);
  assert.equal(receipt.previousPaymentAttempts[0].transactionId, declined.data.transaction.id);
  assert.equal(receipt.previousPaymentAttempts[0].providerStatus, 'DECLINED');
  assert.equal((await db.collection('balanceTransactions').where('rechargeId', '==', created.reference).get()).size, 1);
  const attempts = await db.collection('wompi_payment_consumptions').where('rechargeId', '==', created.reference).get();
  assert.equal(attempts.size, 2);
  assert.deepEqual(attempts.docs.map(d => d.data().status).sort(), ['APPROVED', 'DECLINED']);
  provider(declined); await handleWompiEvent(declined, 'prod');
  assert.equal((await db.collection('recharges').doc(created.reference).get()).data().status, 'approved');
});

test('incident: pure administrative settlement preserves legacy decline, records provenance, rolls back and replays without writes', async () => {
  await config(); const created = await create(customer, 1000);
  const declined = event(created.reference, { status: 'DECLINED', amount_in_cents: 100000 });
  provider(declined); await handleWompiEvent(declined, 'prod');
  const oldRef = db.collection('wompi_payment_consumptions').doc(hash(`prod:${declined.data.transaction.id}`));
  await oldRef.update({ status: admin.firestore.FieldValue.delete() });
  const oldEvidence = (await oldRef.get()).data();
  const receiptRef = db.collection('recharges').doc(created.reference);
  const intentRef = db.collection('wompi_intents').doc(created.reference);
  const original = (await intentRef.get()).data();
  const customerRef = db.collection('customers').doc(customer.auth.uid);
  const payment = { transactionId: 'synthetic-admin-approved', reference: created.reference, environment: 'prod',
    userId: customer.auth.uid, amountInCents: 100000, currency: 'COP', status: 'APPROVED',
    verificationSource: 'administrative_provider_verification', verifiedAt: '2026-12-01T20:00:00.000Z' };
  const options = { rechargeRef: receiptRef, action: 'approve', processedBy: 'administrative_provider_verification',
    wompiBeneficiaryRef: customerRef, wompiPayment: payment };
  // Failure after the credit has been queued must roll back ALL monetary writes.
  const runTransaction = db.runTransaction;
  db.runTransaction = callback => runTransaction(async tx => callback(new Proxy(tx, { get(target, key) {
    if (key === 'set') return (ref, ...args) => {
      if (ref.path === `balanceTransactions/${created.reference}`) throw Error('synthetic ledger write failure');
      return target.set(ref, ...args);
    };
    const value = target[key]; return typeof value === 'function' ? value.bind(target) : value;
  } })));
  try { await assert.rejects(settleRechargeTransaction(options), /synthetic ledger write failure/); }
  finally { db.runTransaction = runTransaction; }
  assert.equal(await balance(), 10000);
  assert.deepEqual((await intentRef.get()).data(), original);
  assert.equal((await receiptRef.get()).get('status'), 'rejected');
  assert.equal((await db.collection('balanceTransactions').doc(created.reference).get()).exists, false);
  assert.equal((await db.collection('wompi_payment_consumptions').doc(hash(`prod:${payment.transactionId}`)).get()).exists, false);
  const settled = await settleRechargeTransaction(options); assert.equal(settled.newStatus, 'approved');
  const receipt = (await receiptRef.get()).data(), intent = (await intentRef.get()).data();
  assert.equal(await balance(), 11000); assert.deepEqual((await oldRef.get()).data(), oldEvidence);
  assert.equal(intent.previousPaymentAttempts[0].transactionId, declined.data.transaction.id);
  assert.equal(intent.previousPaymentAttempts[0].status, 'rejected');
  assert.deepEqual(intent.previousPaymentAttempts, receipt.previousPaymentAttempts);
  assert.deepEqual(intent.reconciliation, { source: payment.verificationSource, method: 'provider_get',
    previousTransactionId: declined.data.transaction.id, transactionId: payment.transactionId, verifiedAt: payment.verifiedAt });
  assert.deepEqual(receipt.reconciliation, intent.reconciliation);
  const replay = await settleRechargeTransaction(options); assert.equal(replay.duplicate, true);
  assert.equal(await balance(), 11000); assert.deepEqual((await intentRef.get()).data(), intent);
  assert.deepEqual((await receiptRef.get()).data(), receipt);
  assert.equal((await db.collection('balanceTransactions').where('rechargeId', '==', created.reference).get()).size, 1);
});

test('incident: malformed consumption namespace fails closed even when its recharge id matches', async () => {
  await config(); const created = await create(); const approved = event(created.reference); provider(approved);
  const ref = db.collection('wompi_payment_consumptions').doc(hash(`prod:${approved.data.transaction.id}`));
  for (const override of [{ tenantId: 'foreign' }, { environment: 'test' }, { transactionId: 'foreign' }]) {
    await ref.set({ rechargeId: created.reference, tenantId, environment: 'prod', transactionId: approved.data.transaction.id, ...override });
    await assert.rejects(handleWompiEvent(approved, 'prod'), { code: 'failed-precondition' });
    await assertUntouched(created.reference);
  }
});

for (const mode of ['once', 'unrelated', 'no-emulator', 'exhausted']) {
  test(`incident: settlement emulator invalidation control ${mode}`, async () => {
    await config(); const created = await create(customer, 1000);
    const ref = db.collection('recharges').doc(created.reference);
    const transactionId = `synthetic-invalidation-${mode}-${randomUUID()}`;
    const options = { rechargeRef: ref, action: 'approve', processedBy: 'wompi',
      wompiBeneficiaryRef: db.collection('customers').doc(customer.auth.uid),
      wompiPayment: { transactionId, reference: created.reference, environment: 'prod',
        userId: customer.auth.uid, amountInCents: 100000, currency: 'COP', status: 'APPROVED' } };
    const original = db.runTransaction, host = process.env.FIRESTORE_EMULATOR_HOST;
    const error = Object.assign(new Error('Synthetic transaction invalidation'), {
      code: 3, details: mode === 'unrelated' ? 'Invalid field' : 'Transaction is invalid or closed.',
    });
    let attempts = 0;
    db.runTransaction = callback => original.call(db, async tx => {
      attempts++;
      // Exhaustion checks SDK's five attempts without randomized backoff delays.
      if (mode === 'exhausted') { tx._backoff.initialDelayMs = 0; tx._backoff.currentBaseMs = 0; }
      const get = tx.get;
      tx.get = async function (target, ...args) {
        if (target.path === ref.path && (mode !== 'once' || attempts === 1)) {
          if (mode === 'no-emulator') delete process.env.FIRESTORE_EMULATOR_HOST;
          throw error;
        }
        return get.call(this, target, ...args);
      };
      return callback(tx);
    });
    try {
      if (mode === 'once') assert.equal((await settleRechargeTransaction(options)).newStatus, 'approved');
      else if (mode === 'exhausted') await assert.rejects(settleRechargeTransaction(options), e => e.code === 10 && e.cause === error);
      else await assert.rejects(settleRechargeTransaction(options), e => e === error);
    } finally { db.runTransaction = original; process.env.FIRESTORE_EMULATOR_HOST = host; }
    assert.equal(attempts, mode === 'once' ? 2 : mode === 'exhausted' ? 5 : 1);
    assert.equal(await balance(), mode === 'once' ? 11000 : 10000);
    assert.equal((await ref.get()).get('status'), mode === 'once' ? 'approved' : 'pending');
    assert.equal((await db.collection('balanceTransactions').doc(created.reference).get()).exists, mode === 'once');
    assert.equal((await db.collection('wompi_payment_consumptions').doc(hash(`prod:${transactionId}`)).get()).exists, mode === 'once');
    assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).exists, mode !== 'once');
  });
}

test('incident: rejected return checks the exact new locator instead of pinned declined transaction', async () => {
  await config(); const created = await create();
  const declined = event(created.reference, { status: 'DECLINED' }); provider(declined); await handleWompiEvent(declined, 'prod');
  await db.collection('wompi_intents').doc(created.reference).update({ verifiedTransactionId: declined.data.transaction.id });
  const approved = event(created.reference); provider(approved, { merchant: { public_key: credentials().publicKey } });
  const result = await reconcileWompiPayment({ rechargeId: created.reference, transactionId: approved.data.transaction.id }, customer);
  assert.equal(result.providerChecked, true); assert.equal(result.status, 'approved');
  assert.equal(calls.at(-1).url.endsWith(approved.data.transaction.id), true);
  assert.equal(await balance(), 60000);
});

test('incident: additional approved transaction is recorded for review without a second credit or false delivery', async () => {
  await config(); const created = await create();
  const first = event(created.reference); provider(first); await handleWompiEvent(first, 'prod');
  const second = event(created.reference); provider(second); await handleWompiEvent(second, 'prod'); await handleWompiEvent(second, 'prod');
  assert.equal(await balance(), 60000);
  const receipt = (await db.collection('recharges').doc(created.reference).get()).data();
  assert.equal(receipt.status, 'approved'); assert.equal(receipt.transactionId, first.data.transaction.id);
  assert.equal(receipt.reconciliationRequired, true);
  assert.equal((await db.collection('wompi_payment_consumptions').where('rechargeId', '==', created.reference).get()).size, 2);
  assert.equal((await db.collection('balanceTransactions').where('rechargeId', '==', created.reference).get()).size, 1);
});

test('incident: late approval preserves a newer pending recharge lock and frozen version', async () => {
  await config(); const first = await create();
  const declined = event(first.reference, { status: 'DECLINED' }); provider(declined); await handleWompiEvent(declined, 'prod');
  const second = await create(); assert.notEqual(first.reference, second.reference);
  await saveWompiConfig({ tenantId, ...credentials('test'), enabled: false }, adminCtx);
  const late = event(first.reference); provider(late); await handleWompiEvent(late, 'prod');
  assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).data().rechargeId, second.reference);
  assert.equal(await balance(), 60000);
  await assert.rejects(createWompiCheckout({ rechargeId: first.reference }, customer));
});

test('incident: terminal decline with unknown provider response cannot certify a different returned attempt', async () => {
  await config(); const created = await create();
  const declined = event(created.reference, { status: 'DECLINED' }); provider(declined); await handleWompiEvent(declined, 'prod');
  fixture.setWompiGet(async () => { throw Error('synthetic timeout'); });
  await assert.rejects(reconcileWompiPayment({ rechargeId: created.reference, transactionId: 'second-unknown' }, customer), { code: 'unavailable' });
  assert.equal(await balance(), 10000);
  assert.equal((await db.collection('recharges').doc(created.reference).get()).data().status, 'rejected');
});

test('incident: sandbox late approval and stale decline remain non-monetary', async () => {
  await config('test'); const created = await create();
  const declined = event(created.reference, { status: 'DECLINED' }, 'test'); provider(declined); await handleWompiEvent(declined, 'test');
  const approved = event(created.reference, {}, 'test'); provider(approved); await handleWompiEvent(approved, 'test');
  provider(declined); await handleWompiEvent(declined, 'test');
  assert.equal((await db.collection('recharges').doc(created.reference).get()).data().status, 'sandbox_approved');
  assert.equal(await balance(), 10000);
  assert.equal((await db.collection('balanceTransactions').doc(created.reference).get()).exists, false);
});

test('incident: concurrent distinct approvals after a decline credit once and expose the extra paid attempt', async () => {
  await config(); const created = await create();
  const declined = event(created.reference, { status: 'DECLINED' }); provider(declined); await handleWompiEvent(declined, 'prod');
  const approvals = [event(created.reference), event(created.reference)];
  fixture.setWompiGet(async url => ({ data: { data: approvals.find(e => url.endsWith(e.data.transaction.id)).data.transaction } }));
  const results = await Promise.allSettled(approvals.map(e => handleWompiEvent(e, 'prod')));
  for (const r of results) assert.equal(r.status, 'fulfilled', r.reason?.stack);
  assert.equal(await balance(), 60000);
  assert.equal((await db.collection('balanceTransactions').where('rechargeId', '==', created.reference).get()).size, 1);
  assert.equal((await db.collection('recharges').doc(created.reference).get()).data().reconciliationRequired, true);
  const attempts = (await db.collection('wompi_payment_consumptions').where('rechargeId', '==', created.reference).get()).docs.map(d => d.data());
  assert.equal(attempts.filter(a => a.status === 'APPROVED').length, 2);
  assert.equal(attempts.filter(a => a.credited).length, 1);
  assert.equal((await getRechargeHistory({}, customer)).recharges.find(r => r.id === created.reference).reconciliationRequired, true);
});

test('incident: legacy failed receipt for the same transaction can recover after provider-verified approval', async () => {
  await config(); const created = await create();
  const failed = event(created.reference, { status: 'ERROR' }); provider(failed); await handleWompiEvent(failed, 'prod');
  await db.collection('wompi_payment_consumptions').doc(hash(`prod:${failed.data.transaction.id}`)).update({ status: admin.firestore.FieldValue.delete() });
  const approved = event(created.reference, { id: failed.data.transaction.id }); provider(approved);
  await handleWompiEvent(approved, 'prod'); await handleWompiEvent(approved, 'prod');
  assert.equal(await balance(), 60000);
  assert.equal((await db.collection('wompi_payment_consumptions').where('rechargeId', '==', created.reference).get()).size, 1);
});

test('incident: expired or failed local status does not discard attributable verified funds', async () => {
  await config();
  for (const status of ['expired', 'failed']) {
    const created = await create();
    await db.collection('wompi_intents').doc(created.reference).update({ status });
    await db.collection('recharges').doc(created.reference).update({ status });
    const approved = event(created.reference); provider(approved); await handleWompiEvent(approved, 'prod');
    assert.equal((await db.collection('recharges').doc(created.reference).get()).data().status, 'approved');
  }
  assert.equal(await balance(), 110000);
});

test('incident: rejected recovery still enforces owner, tenant, total, merchant and frozen environment', async () => {
  await config(); const created = await create();
  const declined = event(created.reference, { status: 'DECLINED' }); provider(declined); await handleWompiEvent(declined, 'prod');
  const approved = event(created.reference), other = await user('client');
  await db.collection('customers').doc(other.auth.uid).set({ tenantId, balance: 0 });
  const request = { rechargeId: created.reference, transactionId: approved.data.transaction.id };
  const count = calls.length;
  await assert.rejects(reconcileWompiPayment(request, other));
  await assert.rejects(reconcileWompiPayment({ ...request, tenantId: 'other' }, customer));
  assert.equal(calls.length, count);
  for (const overrides of [{ reference: 'other' }, { amount_in_cents: 1 }, { currency: 'USD' }, { merchant: { public_key: credentials('test').publicKey } }]) {
    await db.collection('wompi_intents').doc(created.reference).update({ reconcileAfterMs: 0 });
    provider(approved, { merchant: { public_key: credentials().publicKey }, ...overrides });
    await assert.rejects(reconcileWompiPayment(request, customer));
    assert.equal((await db.collection('recharges').doc(created.reference).get()).data().status, 'rejected');
  }
  assert.equal(await balance(), 10000);
});

test('absent config defaults to QR and cannot create Wompi; legacy QR still works', async () => {
  assert.deepEqual(await getWompiAvailability({ tenantId }, customer), { enabled: false });
  await assert.rejects(create());
  const qr = await createRechargeRequest({ tenantId, amount: 50000, customerName: 'Synthetic', customerPhone: '3001234567' }, customer);
  const record = (await db.collection('recharges').doc(qr.rechargeId).get()).data();
  assert.equal(record.provider, undefined);
  await processRecharge({ rechargeId: qr.rechargeId, action: 'approve' }, adminCtx);
  assert.equal(await balance(), 60000);
});
test('tenant A config does not enable tenant B and forged payload tenant cannot create', async () => {
  await config(); const other = await user('client', 'other');
  await db.collection('customers').doc(other.auth.uid).set({ tenantId: 'other', balance: 0 });
  assert.deepEqual(await getWompiAvailability({}, other), { enabled: false });
  await assert.rejects(getWompiAvailability({ tenantId: 'other' }, customer), { code: 'permission-denied' });
  await assert.rejects(createWompiCheckout({ tenantId: 'other', amount: 50000, idempotencyKey: randomUUID() }, customer), { code: 'permission-denied' });
});
test('config is admin scoped, never returns private keys, and supports explicit superadmin tenant', async () => {
  await assert.rejects(saveWompiConfig({ tenantId, ...credentials() }, customer), { code: 'permission-denied' });
  await assert.rejects(saveWompiConfig({ tenantId: 'other', ...credentials() }, adminCtx), { code: 'permission-denied' });
  const superadmin = await user('superadmin', null);
  await assert.rejects(getWompiConfig({}, superadmin), { code: 'permission-denied' });
  await saveWompiConfig({ tenantId, ...credentials() }, superadmin);
  const status = await getWompiConfig({ tenantId }, adminCtx);
  assert.deepEqual(Object.keys(status).sort(), ['configured', 'enabled', 'environment', 'feePolicies', 'publicKey']);
  assert.equal(status.enabled, true);
});
test('mixed environment keys and incomplete enable are rejected; disable preserves private credentials', async () => {
  // An unused, disabled configuration is valid in either environment.
  await saveWompiConfig({ tenantId, enabled: false, environment: 'prod' }, adminCtx);
  for (const environment of ['test', 'prod']) {
    const valid = credentials(environment);
    for (const [field, label] of Object.entries({ publicKey: 'Llave pública', privateKey: 'Llave privada',
      integritySecret: 'Secreto de integridad', eventsSecret: 'Secreto de eventos' })) {
      // No previous credentials yet: a blank field must identify what is missing.
      await assert.rejects(saveWompiConfig({ tenantId, ...valid, [field]: '' }, adminCtx), error =>
        error.code === 'invalid-argument' && error.message.includes(`Falta ${label}`));
      for (const invalid of [credentials(environment === 'test' ? 'prod' : 'test')[field],
        `${valid[field]} copied label`, field === 'integritySecret' ? `integrity_${environment}_SYNTHETIC` : 'INVALID', 42, null]) {
        await assert.rejects(saveWompiConfig({ tenantId, ...valid, [field]: invalid }, adminCtx), error =>
          error.code === 'invalid-argument' && error.message.includes(label) && !error.message.includes('SYNTHETIC'));
      }
    }
  }
  assert.equal((await getWompiConfig({ tenantId }, adminCtx)).configured, false);
  const padded = Object.fromEntries(Object.entries(credentials('test')).map(([field, value]) =>
    [field, field === 'environment' || typeof value !== 'string' ? value : ` \n${value}\t `]));
  assert.equal((await saveWompiConfig({ tenantId, ...padded }, adminCtx)).configured, true);
  await saveWompiConfig({ tenantId, enabled: false, publicKey: '', privateKey: '  ', integritySecret: '', eventsSecret: '' }, adminCtx);
  const saved = (await db.collection('tenants').doc(tenantId).collection('secrets').doc('wompi').get()).data();
  for (const field of ['publicKey', 'privateKey', 'integritySecret', 'eventsSecret']) assert.equal(saved[field], credentials('test')[field]);
  await assert.rejects(saveWompiConfig({ tenantId, enabled: false, environment: 'prod' }, adminCtx), { code: 'invalid-argument' });
  assert.equal((await getWompiConfig({ tenantId }, adminCtx)).environment, 'test');
  await assert.rejects(saveWompiConfig({ tenantId, enabled: false, environment: 'unknown' }, adminCtx), { code: 'invalid-argument' });
  assert.equal((await config('prod')).configured, true);
  await saveWompiConfig({ tenantId, enabled: false }, adminCtx);
  assert.deepEqual(await getWompiAvailability({}, customer), { enabled: false }); await assert.rejects(create());
});
test('server membership is required; mutable customer tenant and client-supplied beneficiary cannot reroute payment', async () => {
  await config(); await db.collection('customers').doc(customer.auth.uid).update({ tenantId: 'other' });
  await assert.rejects(create());
  await db.collection('customers').doc(customer.auth.uid).update({ tenantId });
  const missing = await user('client', null);
  const profile = { tenantId, balance: 1200 };
  await db.collection('customers').doc(missing.auth.uid).set(profile);
  const { bootstrapCustomer } = require('../../functions/services/customerMembership');
  const { toErrorBody } = require('../../api/src/errors');
  const pending = { code: 'failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' } };
  // Historical mirror matches the selected store, but is NOT enrollment proof.
  await assert.rejects(bootstrapCustomer({ tenantId }, missing), pending);
  assert.equal((await getRechargeHistory({}, missing)).success, true);
  await assert.rejects(getWompiAvailability({ tenantId }, missing), error => {
    assert.deepEqual(toErrorBody(error), {
      httpStatus: 409,
      body: { error: { ...pending, status: 'FAILED_PRECONDITION', message: 'La membresía de tu cuenta requiere revisión. Contactá con soporte.' } },
    });
    return true;
  });
  assert.equal((await db.collection('users').doc(missing.auth.uid).get()).exists, false);
  assert.deepEqual((await db.collection('customers').doc(missing.auth.uid).get()).data(), profile);
  assert.equal(calls.length, 0);
});

test('server-enrolled customer without role claims can quote, create and resume Wompi checkout', async () => {
  await config();
  await auth.setCustomUserClaims(customer.auth.uid, {});
  const noClaims = { auth: { uid: customer.auth.uid, token: { email_verified: true } } };
  assert.deepEqual(await getWompiAvailability({ tenantId }, noClaims), { enabled: true, environment: 'prod' });
  await assert.rejects(getWompiAvailability({ tenantId: 'other' }, noClaims), { code: 'permission-denied' });
  await assert.rejects(getWompiAvailability({ tenantId }, { auth: null }), { code: 'unauthenticated' });
  // Availability is discovery, not payment authorization: unverified clients
  // can see the option, but cannot proceed to a quote/checkout.
  const unverified = { auth: { uid: customer.auth.uid, token: {} } };
  assert.equal((await getWompiAvailability({ tenantId }, unverified)).enabled, true);
  await assert.rejects(getWompiQuote({ amount: 10000 }, unverified), { code: 'failed-precondition' });
  const result = await create();
  assert.equal((await db.collection('wompi_intents').doc(result.reference).get()).data().tenantId, tenantId);
  assert.equal((await createWompiCheckout({ rechargeId: result.reference }, customer)).checkoutUrl, result.checkoutUrl);
  assert.equal(await balance(), 10000);
});

test('Wompi rejects signed claim conflicting with server assignment before quote or intent', async () => {
  await config();
  await auth.setCustomUserClaims(customer.auth.uid, { role: 'client', tenantId: 'other' });
  await assert.rejects(getWompiQuote({ amount: 50000 }, customer), { code: 'permission-denied' });
  assert.equal((await db.collection('wompi_intents').where('userId', '==', customer.auth.uid).get()).size, 0);
  assert.equal(await balance(), 10000);
});
test('server signs safe integer COP cents and persists private authority; checkout contains no secret', async () => {
  await config(); const result = await create();
  const url = new URL(result.checkoutUrl);
  assert.equal(url.origin, 'https://checkout.wompi.co'); assert.equal(url.pathname, '/p/');
  assert.equal(url.searchParams.get('amount-in-cents'), '5000000');
  assert.equal(url.searchParams.get('signature:integrity'), hash(`${result.reference}5000000COP${credentials().integritySecret}`));
  assert.deepEqual(result.widgetConfig, { publicKey: credentials().publicKey, currency: 'COP', amountInCents: 5000000,
    reference: result.reference, signature: { integrity: url.searchParams.get('signature:integrity') } });
  assert.equal(result.checkoutUrl.includes('SYNTHETIC'), true); // public key only
  for (const secret of ['privateKey', 'integritySecret', 'eventsSecret']) assert.equal(JSON.stringify(result).includes(credentials()[secret]), false);
  const intent = (await db.collection('wompi_intents').doc(result.reference).get()).data();
  assert.equal(intent.userId, customer.auth.uid); assert.equal(intent.tenantId, tenantId);
  assert.equal((await db.collection('tenants').doc(tenantId).get()).data().wompi, undefined);
});
test('negative, fractional, oversized, nonnumeric and unsafe amounts fail before creation', async () => {
  await config(); for (const amount of [-1, 999, 1000.01, 5000001, Number.MAX_SAFE_INTEGER, '1e4', 'NaN']) await assert.rejects(create(customer, amount));
});
const stressIterations = process.env.WOMPI_STRESS_ITERATIONS ? Number(process.env.WOMPI_STRESS_ITERATIONS) : 1;
assert.ok([1, 10, 20].includes(stressIterations));
for (let iteration = 0; iteration < stressIterations; iteration++) {
test('idempotent concurrent checkout creation creates one intent and owner can resume', async () => {
  await config(); const key = randomUUID();
  const outcomes = await Promise.allSettled([create(customer, 50000, key), create(customer, 50000, key)]);
  for (const outcome of outcomes) assert.equal(outcome.status, 'fulfilled', outcome.reason?.stack);
  const results = outcomes.map(outcome => outcome.value);
  assert.equal(results.filter(r => !r.resumeOnly).length, 1, 'Only the first committed request may hand off to the provider');
  assert.equal(results[0].reference, results[1].reference);
  assert.equal((await db.collection('wompi_intents').where('userId', '==', customer.auth.uid).get()).size, 1);
  await assert.rejects(create(customer, 60000, key));
  const resumed = await createWompiCheckout({ rechargeId: results[0].reference }, customer);
  assert.equal(resumed.resumeOnly, true);
  assert.equal(resumed.checkoutUrl, results[0].checkoutUrl);
  assert.deepEqual(resumed.widgetConfig, results[0].widgetConfig);
});
}
test('QR pending blocks Wompi', async () => {
  await config(); await createRechargeRequest({ amount: 50000, customerName: 'Synthetic', customerPhone: '3001234567' }, customer);
  await assert.rejects(create());
});
for (let iteration = 0; iteration < stressIterations; iteration++) {
test('scheduled concurrent checkout returns one atomic intent and keeps the owner lock consistent', async () => {
  await config(); const key = randomUUID();
  const stop = fixture.contendOnTransactionRead('wompi_requests/' + hash(`${customer.auth.uid}:${key}`));
  let outcomes;
  try { outcomes = await Promise.allSettled([create(customer, 50000, key), create(customer, 50000, key)]); }
  finally { stop(); }
  for (const outcome of outcomes) assert.equal(outcome.status, 'fulfilled', outcome.reason?.stack);
  const reference = outcomes[0].value.reference;
  assert.equal(outcomes[1].value.reference, reference);
  assert.equal((await db.collection('wompi_intents').where('userId', '==', customer.auth.uid).get()).size, 1);
  const receipts = await db.collection('recharges').where('userId', '==', customer.auth.uid).get();
  assert.equal(receipts.size, 1); assert.equal(receipts.docs[0].id, reference);
  assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).data().rechargeId, reference);
  assert.equal((await db.collection('wompi_requests').doc(hash(`${customer.auth.uid}:${key}`)).get()).data().reference, reference);
  assert.equal(await balance(), 10000);
  assert.equal((await db.collection('balanceTransactions').doc(reference).get()).exists, false);
  assert.equal((await db.collection('wompi_payment_consumptions').where('rechargeId', '==', reference).get()).size, 0);
});
}
test('approved customer payment credits once, writes ledger, and verifies fixed authenticated provider URL', async () => {
  await config(); const result = await create(), value = event(result.reference); provider(value);
  await handleWompiEvent(value, 'prod'); await handleWompiEvent(value, 'prod');
  assert.equal(await balance(), 60000);
  assert.equal((await db.collection('balanceTransactions').doc(result.reference).get()).data().amount, 50000);
  assert.equal(calls[0].url, `https://production.wompi.co/v1/transactions/${value.data.transaction.id}`);
  assert.equal(calls[0].options.headers.Authorization, `Bearer ${credentials().privateKey}`);
  assert.equal(calls[0].options.maxRedirects, 0);
});
test('approved reseller payment credits reseller only', async () => {
  await config(); const reseller = await user('reseller');
  await db.collection('resellers').doc(reseller.auth.uid).set({ tenantId, balance: 1000 });
  const result = await create(reseller), value = event(result.reference); provider(value);
  await handleWompiEvent(value, 'prod'); assert.equal(await balance(reseller, 'resellers'), 51000);
  assert.equal((await db.collection('customers').doc(reseller.auth.uid).get()).exists, false);
});
test('invalid signature fails before outbound lookup or monetary effects', async () => {
  await config(); const result = await create(), value = event(result.reference); value.signature.checksum = '0'.repeat(64); provider(value);
  await assert.rejects(handleWompiEvent(value, 'prod')); assert.equal(calls.length, 0); await assertUntouched(result.reference);
});
for (const field of ['amount_in_cents', 'status', 'currency', 'reference']) {
  test(`tampered ${field} never credits (unsigned fields verified via private API)`, async () => {
    await config(); const result = await create(), original = event(result.reference), value = structuredClone(original); provider(original);
    value.data.transaction[field] = { amount_in_cents: 100000, status: 'DECLINED', currency: 'USD', reference: `wompi_${'a'.repeat(48)}` }[field];
    await assert.rejects(handleWompiEvent(value, 'prod')); await assertUntouched(result.reference);
  });
}
test('forged reference to another existing intent fails provider comparison', async () => {
  await config(); const first = await create();
  const secondUser = await user('client'); await db.collection('customers').doc(secondUser.auth.uid).set({ tenantId, balance: 0 });
  const second = await create(secondUser), original = event(first.reference), changed = structuredClone(original); provider(original);
  changed.data.transaction.reference = second.reference;
  await assert.rejects(handleWompiEvent(changed, 'prod')); await assertUntouched(first.reference); assert.equal(await balance(secondUser), 0);
});
test('wrong environment or provider merchant, reference, amount, currency, status never credits', async () => {
  await config(); const result = await create(), value = event(result.reference);
  provider(value); await assert.rejects(handleWompiEvent(value, 'test'));
  for (const overrides of [{ merchant: { public_key: 'pub_prod_OTHER' } }, { merchant: { id: 'pub_prod_OTHER' } }, { reference: 'other' }, { amount_in_cents: 10 }, { currency: 'USD' }, { status: 'PENDING' }]) {
    provider(value, overrides); await assert.rejects(handleWompiEvent(value, 'prod')); await assertUntouched(result.reference);
  }
});
test('PENDING does not credit; declined/error/voided finalize without balance or ledger', async () => {
  await config(); const result = await create();
  let value = event(result.reference, { status: 'PENDING' }); provider(value); await handleWompiEvent(value, 'prod'); await assertUntouched(result.reference);
  for (const status of ['DECLINED', 'ERROR', 'VOIDED']) {
    const created = status === 'DECLINED' ? result : await create(); value = event(created.reference, { status }); provider(value);
    await handleWompiEvent(value, 'prod'); assert.equal(await balance(), 10000);
    assert.equal((await db.collection('recharges').doc(created.reference).get()).data().status, 'rejected');
  }
});
for (let iteration = 0; iteration < stressIterations; iteration++) {
test('concurrent webhook retries and manual approval race credit exactly once; IMAP never runs', async () => {
  await config(); const result = await create(), value = event(result.reference); provider(value);
  assert.equal((await checkRechargePayment({ rechargeId: result.reference }, customer)).processed, false); assert.equal(fixture.imapCalls(), 0);
  const results = await Promise.allSettled([handleWompiEvent(value, 'prod'), handleWompiEvent(value, 'prod'),
    processRecharge({ rechargeId: result.reference, action: 'approve' }, adminCtx)]);
  await assertAtomicRaceState(result.reference, 50000, results);
  assert.equal(results[0].status, 'fulfilled', results[0].reason?.stack); assert.equal(results[1].status, 'fulfilled', results[1].reason?.stack); assert.equal(results[2].status, 'rejected');
  assert.equal(results[2].reason.code, 'failed-precondition');
  assert.match(results[2].reason.message, /confirmación verificada de Wompi/);
  assert.equal(await balance(), 60000);
  const receipt = (await db.collection('recharges').doc(result.reference).get()).data();
  const intent = (await db.collection('wompi_intents').doc(result.reference).get()).data();
  assert.equal(receipt.status, 'approved'); assert.equal(intent.status, receipt.status);
  assert.equal(intent.transactionId, value.data.transaction.id); assert.equal(receipt.transactionId, intent.transactionId);
  const ledger = await db.collection('balanceTransactions').where('rechargeId', '==', result.reference).get();
  assert.equal(ledger.size, 1); assert.equal(ledger.docs[0].data().amount, 50000);
  assert.equal((await db.collection('wompi_payment_consumptions').where('rechargeId', '==', result.reference).get()).size, 1);
  assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).exists, false);
});
}
test('public provider removal cannot bypass manual guard; altered authority fails closed', async () => {
  await config(); const result = await create(); const ref = db.collection('recharges').doc(result.reference);
  await ref.update({ provider: admin.firestore.FieldValue.delete() });
  await assert.rejects(processRecharge({ rechargeId: result.reference, action: 'approve' }, adminCtx));
  await ref.update({ amount: 100000 }); const value = event(result.reference); provider(value);
  await assert.rejects(handleWompiEvent(value, 'prod')); assert.equal(await balance(), 10000);
});
test('transaction ID is consumed globally per environment and cannot pay a second recharge', async () => {
  await config(); const first = await create(), value = event(first.reference); provider(value); await handleWompiEvent(value, 'prod');
  const second = await create(), replay = event(second.reference, { id: value.data.transaction.id }); provider(replay);
  await assert.rejects(handleWompiEvent(replay, 'prod')); assert.equal(await balance(), 60000);
  assert.equal((await db.collection('recharges').doc(second.reference).get()).data().status, 'pending');
});
test('sandbox approval finalizes but never credits real balances or monetary ledger', async () => {
  await config('test'); const result = await create(), value = event(result.reference, {}, 'test'); provider(value);
  await handleWompiEvent(value, 'test'); assert.equal(await balance(), 10000);
  assert.equal((await db.collection('recharges').doc(result.reference).get()).data().status, 'sandbox_approved');
  assert.equal((await db.collection('balanceTransactions').doc(result.reference).get()).exists, false);
});
test('rotation/disable preserves verification for existing payments; new checkouts remain disabled', async () => {
  await config(); const result = await create(), value = event(result.reference);
  await saveWompiConfig({ tenantId, ...credentials('test'), enabled: false }, adminCtx);
  assert.deepEqual(await getWompiAvailability({ rechargeId: result.reference }, customer), { enabled: true, environment: 'prod' });
  assert.equal((await createWompiCheckout({ rechargeId: result.reference }, customer)).checkoutUrl, result.checkoutUrl);
  const stranger = await user('client');
  await db.collection('customers').doc(stranger.auth.uid).set({ tenantId, balance: 0 });
  assert.deepEqual(await getWompiAvailability({ rechargeId: result.reference }, stranger), { enabled: false });
  await assert.rejects(createWompiCheckout({ rechargeId: result.reference }, stranger));
  provider(value);
  await handleWompiEvent(value, 'prod'); assert.equal(await balance(), 60000); await assert.rejects(create());
});
test('provider failures are retryable and never leak authorization credentials', async () => {
  await config(); const result = await create(), value = event(result.reference);
  await assert.rejects(handleWompiEvent(value, 'prod'), error => error.code === 'unavailable' && !JSON.stringify(error).includes('prv_'));
  await assertUntouched(result.reference);
  const response = { status(value) { this.code = value; return this; }, json(value) { this.body = value; } };
  await wompiWebhook({ body: value, params: { environment: 'prod' } }, response); assert.equal(response.code, 503);
});
test('signature accepts dynamic property order and uppercase hex, rejects missing coverage and prototype paths', () => {
  // Official published inputs, not a live credential. The docs' printed
  // digest is inconsistent with those inputs. Node crypto AND Python hashlib
  // independently produce 5a18...; do not special-case the provider's example.
  const published = { event: 'transaction.updated', timestamp: 1530291411,
    data: { transaction: { id: '1234-1610641025-49201', status: 'APPROVED', amount_in_cents: 4490000 } },
    signature: { properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      checksum: '3476DDA50F64CD7CBD160689640506FEBEA93239BC524FC0469B2C68A3CC8BD0' } };
  assert.equal(verifyEvent(published, 'prod_events_OcHnIzeBl5socpwByQ4hA52Em3USQ93Z'), false);
  published.signature.checksum = '5a18ec5e8fdb7df463e9f94774cba8f583ba21bd04a09ceff2ea68a4bc0aefbe';
  assert.equal(verifyEvent(published, 'prod_events_OcHnIzeBl5socpwByQ4hA52Em3USQ93Z'), true);
  for (const timestamp of ['1530291411', 1530291411.1, -1, null]) {
    assert.equal(verifyEvent({ ...published, timestamp }, 'prod_events_OcHnIzeBl5socpwByQ4hA52Em3USQ93Z'), false);
  }
  const value = event(`wompi_${'a'.repeat(48)}`);
  value.signature.properties = ['transaction.currency', 'transaction.amount_in_cents', 'transaction.status', 'transaction.id'];
  value.signature.checksum = hash(value.signature.properties.map(path => value.data.transaction[path.split('.')[1]]).join('') + value.timestamp + credentials().eventsSecret).toUpperCase();
  assert.equal(verifyEvent(value, credentials().eventsSecret), true);
  value.signature.properties = ['transaction.__proto__.status']; assert.equal(verifyEvent(value, credentials().eventsSecret), false);
  value.signature.properties = ['transaction.status']; assert.equal(verifyEvent(value, credentials().eventsSecret), false);
});

test('Wompi pending blocks QR through the existing shared lock', async () => {
  await config(); const result = await create();
  const qr = await createRechargeRequest({ amount: 50000, customerName: 'Synthetic', customerPhone: '3001234567' }, customer);
  assert.equal(qr.alreadyPending, true); assert.equal(qr.rechargeId, result.reference);
});

const customerPolicy = { ...DEFAULT_POLICY, payer: 'customer' };
const withFees = async (environment = 'prod') => saveWompiConfig({ tenantId, ...credentials(environment),
  feePolicies: { [environment]: customerPolicy } }, adminCtx);
const paymentSnapshot = async () => Object.fromEntries(await Promise.all([
  'recharges', 'wompi_intents', 'wompi_requests', 'recharge_locks', 'balanceTransactions', 'wompi_payment_consumptions',
].map(async name => [name, (await db.collection(name).get()).docs.map(doc => [doc.id, doc.data()])])));
test('repeated authenticated previews are read-only, public-safe and leave QR submission usable', async () => {
  await withFees(); const before = await paymentSnapshot();
  const first = await getWompiQuote({ tenantId, amount: 20000 }, customer);
  assert.deepEqual(Object.keys(first).sort(), ['environment', 'feeQuote', 'quoteHash']);
  assert.deepEqual(first.feeQuote, calculateQuote(20000, customerPolicy));
  for (let i = 0; i < 3; i++) assert.deepEqual(await getWompiQuote({ amount: 20000 }, customer), first);
  for (const secret of Object.values(credentials()).filter(value => typeof value === 'string' && value.includes('SYNTHETIC'))) {
    assert.equal(JSON.stringify(first).includes(secret), false);
  }
  assert.deepEqual(await paymentSnapshot(), before); assert.equal(calls.length, 0); assert.equal(await balance(), 10000);
  const qr = await createRechargeRequest({ amount: 20000, customerName: 'Synthetic', customerPhone: '3001234567' }, customer);
  assert.equal(qr.alreadyPending, undefined);
  assert.equal((await db.collection('recharges').doc(qr.rechargeId).get()).data().provider, undefined);
});
test('new final confirmation requires the exact accepted quote; amount and digest tampering write nothing', async () => {
  await withFees(); const quote = await getWompiQuote({ amount: 20000 }, customer), before = await paymentSnapshot();
  for (const data of [{}, { expectedQuoteHash: '0'.repeat(64) }, { expectedQuoteHash: quote.quoteHash, amount: 21000 }]) {
    await assert.rejects(createWompiCheckout({ amount: 20000, idempotencyKey: randomUUID(), ...data }, customer), { code: 'failed-precondition' });
  }
  assert.deepEqual(await paymentSnapshot(), before); assert.equal(calls.length, 0);
});
test('tariff or environment rotation between preview and final confirmation rejects without any payment write', async () => {
  await withFees(); const quote = await getWompiQuote({ amount: 20000 }, customer);
  for (const environment of ['prod', 'test']) {
    await saveWompiConfig({ tenantId, ...credentials(environment), feePolicies: { [environment]: { ...customerPolicy, fixedFee: 800 } } }, adminCtx);
    const before = await paymentSnapshot();
    await assert.rejects(createWompiCheckout({ amount: 20000, idempotencyKey: randomUUID(), expectedQuoteHash: quote.quoteHash }, customer), /El total cambió/);
    assert.deepEqual(await paymentSnapshot(), before);
  }
  assert.equal(calls.length, 0);
});
test('quote binds tenant and owner; wrong claims, inactive profiles and bad configuration fail closed', async () => {
  await config(); const quote = await getWompiQuote({ amount: 20000 }, customer);
  await assert.rejects(getWompiQuote({ tenantId: 'other', amount: 20000 }, customer), { code: 'permission-denied' });
  await assert.rejects(getWompiQuote({ amount: 20000 }, {}), { code: 'unauthenticated' });
  const other = await user('client'); await db.collection('customers').doc(other.auth.uid).set({ tenantId, balance: 0 });
  await assert.rejects(createWompiCheckout({ amount: 20000, idempotencyKey: randomUUID(), expectedQuoteHash: quote.quoteHash }, other), /El total cambió/);
  await db.collection('customers').doc(customer.auth.uid).update({ isActive: false });
  await assert.rejects(getWompiQuote({ amount: 20000 }, customer));
  await db.collection('customers').doc(customer.auth.uid).update({ isActive: true });
  await db.collection('tenants').doc(tenantId).collection('secrets').doc('wompi').update({ feePolicies: { prod: { ...customerPolicy, fixedFee: -1 } } });
  await assert.rejects(getWompiQuote({ amount: 20000 }, customer), { code: 'failed-precondition' });
  assert.equal(calls.length, 0);
});
for (let iteration = 0; iteration < stressIterations; iteration++) {
test('different concurrent final keys acquire only one shared lock; committed retry and resume write nothing', async () => {
  await withFees(); const quote = await getWompiQuote({ amount: 20000 }, customer);
  const keys = [randomUUID(), randomUUID()];
  const results = await Promise.allSettled(keys.map(idempotencyKey => createWompiCheckout({ amount: 20000, idempotencyKey, expectedQuoteHash: quote.quoteHash }, customer)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const rejected = results.find(result => result.status === 'rejected');
  assert.equal(rejected.reason.code, 'failed-precondition'); assert.match(rejected.reason.message, /recarga pendiente/);
  const index = results.findIndex(result => result.status === 'fulfilled'), created = results[index].value;
  await saveWompiConfig({ tenantId, enabled: false }, adminCtx);
  const before = await paymentSnapshot();
  const replay = await createWompiCheckout({ amount: 20000, idempotencyKey: keys[index], expectedQuoteHash: quote.quoteHash }, customer);
  const resumed = await createWompiCheckout({ rechargeId: created.rechargeId }, customer);
  assert.equal(replay.checkoutUrl, created.checkoutUrl); assert.equal(resumed.checkoutUrl, created.checkoutUrl);
  assert.deepEqual(await paymentSnapshot(), before); assert.equal(calls.length, 0);
});
}
test('preview may read with an actual pending payment but cannot bypass the existing final guard', async () => {
  await config(); const created = await create();
  const before = await paymentSnapshot(), quote = await getWompiQuote({ amount: 20000 }, customer);
  await assert.rejects(createWompiCheckout({ amount: 20000, expectedQuoteHash: quote.quoteHash, idempotencyKey: randomUUID() }, customer), /recarga pendiente/);
  assert.equal((await createWompiCheckout({ rechargeId: created.rechargeId }, customer)).checkoutUrl, created.checkoutUrl);
  assert.deepEqual(await paymentSnapshot(), before);
});
test('gross-up is the smallest whole COP total covering modeled commission including VAT', () => {
  assert.deepEqual(calculateQuote(20000, customerPolicy), { version: 1, currency: 'COP', baseAmount: 20000, processingFee: 1512, totalAmount: 21512 });
  for (const base of [1000, 10000, 20000, 50000, 5000000]) {
    assert.equal(calculateQuote(base, DEFAULT_POLICY).totalAmount, base);
    for (const policy of [customerPolicy, { payer: 'customer', rateBps: 0, fixedFee: 0, vatBps: 0 },
      { payer: 'customer', rateBps: 125, fixedFee: 250, vatBps: 500 },
      { payer: 'customer', rateBps: 0, fixedFee: 700, vatBps: 1900 }]) {
      const quote = calculateQuote(base, policy), t = BigInt(quote.totalAmount), tax = BigInt(10000 + policy.vatBps);
      const net = total => total * 100000000n - (total * BigInt(policy.rateBps) + BigInt(policy.fixedFee) * 10000n) * tax;
      assert.ok(net(t) >= BigInt(base) * 100000000n);
      assert.ok(net(t - 1n) < BigInt(base) * 100000000n);
      assert.equal(quote.totalAmount - base, quote.processingFee);
      assert.equal((quote.totalAmount * 100) % 100, 0);
    }
  }
});
test('fee math rejects bad units, unsafe amounts, currencies and invalid effective denominators', () => {
  for (const base of [-1, 0, 999, 5000001, 1000.1, '20000', false, null, Infinity, NaN, Number.MAX_SAFE_INTEGER]) assert.throws(() => calculateQuote(base, customerPolicy));
  for (const currency of ['USD', '$', 'cop', null]) assert.throws(() => calculateQuote(20000, customerPolicy, currency));
  for (const policy of [null, [], {}, { ...customerPolicy, fixedFee: -1 }, { ...customerPolicy, rateBps: '265' },
    { ...customerPolicy, fixedFee: 700.5 }, { ...customerPolicy, fixedFee: Number.MAX_SAFE_INTEGER },
    { ...customerPolicy, rateBps: 10000 }, { ...customerPolicy, rateBps: 5000, vatBps: 10000 },
    { ...customerPolicy, vatBps: -1 }, { ...customerPolicy, vatBps: 10001 }, { ...customerPolicy, currency: 'USD' }]) assert.throws(() => calculateQuote(20000, policy));
  assert.throws(() => normalizePolicies({ other: customerPolicy }));
  // Positive denominator but centavos would overflow Number.MAX_SAFE_INTEGER.
  assert.throws(() => calculateQuote(5000000, { ...customerPolicy, rateBps: 9999, vatBps: 1, fixedFee: 5000000 }));
});
test('customer fee is server authoritative: checkout charges total, prod ledger credits only base once', async () => {
  await withFees();
  const result = await createWompiCheckout({ tenantId, amount: 20000, idempotencyKey: randomUUID(),
    expectedQuoteHash: (await getWompiQuote({ amount: 20000 }, customer)).quoteHash,
    totalAmount: 1, feeQuote: { totalAmount: 1 }, feePolicies: { prod: DEFAULT_POLICY } }, customer);
  assert.equal(result.feeQuote.processingFee, 1512);
  assert.equal(new URL(result.checkoutUrl).searchParams.get('amount-in-cents'), '2151200');
  assert.equal(result.widgetConfig.amountInCents, 2151200);
  const value = event(result.reference, { amount_in_cents: 2151200 }); provider(value);
  await handleWompiEvent(value, 'prod'); await handleWompiEvent(value, 'prod');
  assert.equal(await balance(), 30000);
  const ledger = (await db.collection('balanceTransactions').doc(result.reference).get()).data();
  assert.equal(ledger.amount, 20000); assert.deepEqual(ledger.feeQuote, result.feeQuote);
  const history = await getRechargeHistory({}, customer);
  assert.equal(history.recharges[0].amount, 20000); assert.deepEqual(history.recharges[0].feeQuote, result.feeQuote);
});
for (let iteration = 0; iteration < stressIterations; iteration++) {
test('webhook and owner reconciliation race settle frozen fee base with one consumption and complete ledger', async () => {
  await withFees(); const result = await create(customer, 20000);
  const value = event(result.reference, { amount_in_cents: 2151200 });
  provider(value, { merchant: { public_key: credentials().publicKey } });
  const outcomes = await Promise.allSettled([
    handleWompiEvent(value, 'prod'),
    reconcileWompiPayment({ rechargeId: result.reference, transactionId: value.data.transaction.id }, customer),
  ]);
  await assertAtomicRaceState(result.reference, 20000, outcomes);
  for (const outcome of outcomes) assert.equal(outcome.status, 'fulfilled', outcome.reason?.stack);
  assert.equal(await balance(), 30000);
  for (const collection of ['recharges', 'wompi_intents']) {
    const receipt = (await db.collection(collection).doc(result.reference).get()).data();
    assert.equal(receipt.status, 'approved'); assert.equal(receipt.transactionId, value.data.transaction.id);
    assert.deepEqual(receipt.feeQuote, result.feeQuote);
  }
  const ledger = await db.collection('balanceTransactions').where('rechargeId', '==', result.reference).get();
  assert.equal(ledger.size, 1); assert.equal(ledger.docs[0].data().amount, 20000);
  assert.deepEqual(ledger.docs[0].data().feeQuote, result.feeQuote);
  const consumptions = await db.collection('wompi_payment_consumptions').where('rechargeId', '==', result.reference).get();
  assert.equal(consumptions.size, 1); assert.equal(consumptions.docs[0].data().transactionId, value.data.transaction.id);
  assert.equal((await db.collection('recharge_locks').doc(customer.auth.uid).get()).exists, false);
  await handleWompiEvent(value, 'prod');
  assert.equal((await reconcileWompiPayment({ rechargeId: result.reference }, customer)).status, 'approved');
  assert.equal(await balance(), 30000);
});
}
test('beneficiary read-order hint cannot override the private transactional credit authority', async () => {
  await config(); const created = await create();
  const wrong = db.collection('customers').doc('wrong-' + randomUUID());
  await wrong.set({ tenantId, balance: 777 });
  await assert.rejects(require('../../functions/recharges').settleRechargeTransaction({
    rechargeRef: db.collection('recharges').doc(created.reference), action: 'approve', processedBy: 'wompi',
    wompiBeneficiaryRef: wrong,
    wompiPayment: { transactionId: 'synthetic-verified', reference: created.reference, environment: 'prod',
      amountInCents: 5000000, currency: 'COP', status: 'APPROVED' },
  }), error => error.code === 'failed-precondition' && error.message === 'Beneficiario inválido');
  await assertUntouched(created.reference);
  assert.equal((await db.collection('wompi_intents').doc(created.reference).get()).data().status, 'pending');
  assert.equal((await wrong.get()).data().balance, 777);
  assert.equal((await db.collection('wompi_payment_consumptions').where('rechargeId', '==', created.reference).get()).size, 0);
  assert.equal(calls.length, 0);
});
test('sandbox fee records base/cargo/total but neither balance nor monetary ledger', async () => {
  await withFees('test'); const result = await create(customer, 20000);
  const value = event(result.reference, { amount_in_cents: 2151200 }, 'test'); provider(value);
  await handleWompiEvent(value, 'test'); await handleWompiEvent(value, 'test');
  assert.equal(await balance(), 10000);
  const receipt = (await db.collection('recharges').doc(result.reference).get()).data();
  assert.equal(receipt.status, 'sandbox_approved'); assert.deepEqual(receipt.feeQuote, result.feeQuote);
  assert.equal((await db.collection('balanceTransactions').doc(result.reference).get()).exists, false);
});
test('frozen fee survives tariff/environment rotation, disable, resume and idempotent replay', async () => {
  await withFees(); const key = randomUUID(), result = await create(customer, 20000, key);
  const original = (await db.collection('wompi_intents').doc(result.reference).get()).data();
  assert.deepEqual(original.feePolicy, customerPolicy);
  await saveWompiConfig({ tenantId, ...credentials('test'), enabled: false,
    feePolicies: { prod: { ...customerPolicy, fixedFee: 5000 } } }, adminCtx);
  for (const next of [await createWompiCheckout({ rechargeId: result.reference }, customer), await create(customer, 20000, key)]) {
    assert.equal(next.checkoutUrl, result.checkoutUrl); assert.deepEqual(next.feeQuote, result.feeQuote);
    assert.deepEqual(next.widgetConfig, result.widgetConfig);
  }
  assert.deepEqual((await db.collection('wompi_intents').doc(result.reference).get()).data(), original);
  await assert.rejects(create(customer, 21000, key));
  await assert.rejects(create(customer, 21000));
  const value = event(result.reference, { amount_in_cents: 2151200 }); provider(value);
  await handleWompiEvent(value, 'prod'); assert.equal(await balance(), 30000);
});
test('legacy 20000 intent with no quote resumes and settles unchanged after opting in', async () => {
  await config(); const result = await create(customer, 20000);
  for (const collection of ['recharges', 'wompi_intents']) await db.collection(collection).doc(result.reference).update({ feeQuote: admin.firestore.FieldValue.delete() });
  await withFees(); const resumed = await createWompiCheckout({ rechargeId: result.reference }, customer);
  assert.equal(resumed.checkoutUrl, result.checkoutUrl); assert.equal(resumed.feeQuote.totalAmount, 20000); assert.equal(resumed.feeQuote.processingFee, 0);
  assert.deepEqual(resumed.widgetConfig, result.widgetConfig);
  assert.equal((await db.collection('wompi_intents').doc(result.reference).get()).data().feeQuote, undefined);
  const value = event(result.reference, { amount_in_cents: 2000000 }); provider(value);
  await handleWompiEvent(value, 'prod'); assert.equal(await balance(), 30000);
});
test('fee policies are admin-only tenant scoped and environment isolated, invalid saves are atomic', async () => {
  await withFees('test'); const saved = await getWompiConfig({ tenantId }, adminCtx);
  assert.equal(saved.feePolicies.test.payer, 'customer'); assert.equal(saved.feePolicies.prod.payer, 'merchant');
  await assert.rejects(getWompiConfig({ tenantId }, customer), { code: 'permission-denied' });
  await assert.rejects(saveWompiConfig({ tenantId: 'other', enabled: true, feePolicies: { test: customerPolicy } }, adminCtx), { code: 'permission-denied' });
  for (const feePolicies of [null, { test: { ...customerPolicy, vatBps: -1 } }, { test: { ...customerPolicy, rateBps: 9999 } }, { USD: customerPolicy }]) {
    await assert.rejects(saveWompiConfig({ tenantId, enabled: true, feePolicies }, adminCtx), { code: 'invalid-argument' });
    assert.deepEqual(await getWompiConfig({ tenantId }, adminCtx), saved);
  }
  await saveWompiConfig({ tenantId, enabled: true, publicKey: '', privateKey: '', integritySecret: '', eventsSecret: '' }, adminCtx);
  assert.deepEqual((await getWompiConfig({ tenantId }, adminCtx)).feePolicies, saved.feePolicies);
  for (const amount of ['20000', false, null]) await assert.rejects(create(customer, amount), { code: 'invalid-argument' });
});
test('fee payment underpaid at base fails; mutable public fee cannot change private credit authority', async () => {
  await withFees(); const result = await create(customer, 20000);
  const underpaid = event(result.reference, { amount_in_cents: 2000000 }); provider(underpaid);
  await assert.rejects(handleWompiEvent(underpaid, 'prod')); await assertUntouched(result.reference);
  await db.collection('recharges').doc(result.reference).update({ feeQuote: { totalAmount: 1, processingFee: 0 } });
  await assert.rejects(processRecharge({ rechargeId: result.reference, action: 'approve' }, adminCtx));
  assert.equal((await checkRechargePayment({ rechargeId: result.reference }, customer)).processed, false);
  assert.equal(fixture.imapCalls(), 0);
  const paid = event(result.reference, { amount_in_cents: 2151200 }); provider(paid);
  await handleWompiEvent(paid, 'prod'); assert.equal(await balance(), 30000);
  assert.deepEqual((await db.collection('recharges').doc(result.reference).get()).data().feeQuote, result.feeQuote);
});
test('tenant fee opt-in cannot affect another enabled tenant or its QR recargas', async () => {
  await withFees();
  const otherTenant = `no-fees-${randomUUID()}`, otherUser = await user('client', otherTenant);
  await db.collection('tenants').doc(otherTenant).set({ name: 'Merchant assumes cost' });
  await db.collection('customers').doc(otherUser.auth.uid).set({ tenantId: otherTenant, balance: 0 });
  const superadmin = await user('superadmin', null);
  await saveWompiConfig({ ...credentials(), tenantId: otherTenant }, superadmin);
  const other = await createWompiCheckout({ amount: 20000, idempotencyKey: randomUUID(), feePolicy: customerPolicy,
    expectedQuoteHash: (await getWompiQuote({ amount: 20000 }, otherUser)).quoteHash }, otherUser);
  assert.equal(other.feeQuote.totalAmount, 20000); assert.equal(other.feeQuote.processingFee, 0);
  assert.equal((await create(customer, 20000)).feeQuote.totalAmount, 21512);
  const qrUser = await user('client');
  await db.collection('customers').doc(qrUser.auth.uid).set({ tenantId, balance: 0 });
  const qr = await createRechargeRequest({ amount: 20000, customerName: 'Synthetic QR', customerPhone: '3001234567' }, qrUser);
  const receipt = (await db.collection('recharges').doc(qr.rechargeId).get()).data();
  assert.equal(receipt.amount, 20000); assert.equal(receipt.feeQuote, undefined);
  await processRecharge({ rechargeId: qr.rechargeId, action: 'approve' }, adminCtx);
  assert.equal(await balance(qrUser), 20000);
});
test('tenant B event secret cannot authenticate tenant A payment', async () => {
  await config(); const first = await create();
  const otherTenant = `other-${randomUUID()}`, otherUser = await user('client', otherTenant);
  await db.collection('tenants').doc(otherTenant).set({ name: 'B' });
  await db.collection('customers').doc(otherUser.auth.uid).set({ tenantId: otherTenant, balance: 0 });
  const superadmin = await user('superadmin', null);
  await saveWompiConfig({ ...credentials(), tenantId: otherTenant, eventsSecret: 'prod_events_OTHER' }, superadmin);
  const second = await create(otherUser);
  const value = event(first.reference); value.data.transaction.reference = second.reference; provider(value);
  await assert.rejects(handleWompiEvent(value, 'prod')); assert.equal(calls.length, 0);
  assert.equal(await balance(otherUser), 0); await assertUntouched(first.reference);
});
test('missing beneficiary rolls back payment consumption, private state and monetary ledger', async () => {
  await config(); const result = await create(), value = event(result.reference); provider(value);
  await db.collection('customers').doc(customer.auth.uid).delete();
  await assert.rejects(handleWompiEvent(value, 'prod'));
  assert.equal((await db.collection('wompi_intents').doc(result.reference).get()).data().status, 'pending');
  assert.equal((await db.collection('wompi_payment_consumptions').doc(hash(`prod:${value.data.transaction.id}`)).get()).exists, false);
  assert.equal((await db.collection('balanceTransactions').doc(result.reference).get()).exists, false);
});
test('real Express HTTP webhook is public but verified; callable config/checkout remain Bearer-only and no-store', async () => {
  await config(); const result = await create(), value = event(result.reference); provider(value);
  // Isolate unrelated registry handlers, retaining the real app, middleware,
  // provider route, Wompi handlers and emulator SDKs.
  const registryFile = require.resolve('../../api/src/registry');
  const saved = require.cache[registryFile];
  const handlers = require('../../functions/wompi');
  require.cache[registryFile] = { id: registryFile, filename: registryFile, loaded: true, exports: {
    EXCLUDED_ROUTES: {}, FN_REGISTRY: Object.fromEntries(['getWompiConfig', 'saveWompiConfig', 'createWompiCheckout', 'getWompiAvailability', 'getWompiQuote']
      .map(name => [name, { auth: 'bearer', handler: handlers[name] }])) } };
  let verifies = 0, authorized = false;
  const { HttpsError } = require('../../functions/services/httpsError');
  const app = require('../../api/src/app').createApp(undefined, { verifyBearer: async () => {
    verifies++;
    if (authorized) return adminCtx.auth;
    throw new HttpsError('unauthenticated', 'Debe iniciar sesión');
  } });
  if (saved) require.cache[registryFile] = saved; else delete require.cache[registryFile];
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const request = (path, body) => new Promise((resolve, reject) => {
    const req = require('node:http').request({ hostname: '127.0.0.1', port: server.address().port,
      path, method: 'POST', headers: { 'Content-Type': 'application/json' } }, res => {
      let text = ''; res.on('data', data => { text += data; }); res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, body: JSON.parse(text) }));
    }); req.on('error', reject); req.end(JSON.stringify(body));
  });
  try {
    for (const name of ['getWompiConfig', 'saveWompiConfig', 'createWompiCheckout', 'getWompiAvailability', 'getWompiQuote']) {
      const response = await request(`/api/${name}`, { data: {} });
      assert.equal(response.code, 401); assert.equal(response.headers['cache-control'], 'private, no-store');
    }
    assert.equal(verifies, 5);
    assert.equal((await request('/api/wompi/events/prod', value)).code, 200);
    assert.equal(verifies, 5); assert.equal(await balance(), 60000);
    assert.equal((await request('/api/wompi/events/prod', value)).code, 200);
    value.signature.checksum = '0'.repeat(64);
    assert.equal((await request('/api/wompi/events/prod', value)).code, 400);
    assert.equal((await request('/api/wompi/events/test', value)).code, 400);
    assert.equal((await request('/api/wompi/events/unknown', value)).code, 400);
    assert.equal(await balance(), 60000);
    authorized = true;
    const invalid = await request('/api/saveWompiConfig', { data: { tenantId, enabled: false, environment: 'test' } });
    assert.equal(invalid.code, 400);
    assert.equal(invalid.body.error.code, 'invalid-argument');
    assert.match(invalid.body.error.message, /Llave pública.*Sandbox/);
    assert.equal(JSON.stringify(invalid.body).includes('SYNTHETIC'), false);
    const valid = await request('/api/saveWompiConfig', { data: { tenantId, ...credentials('test'), enabled: false } });
    assert.equal(valid.code, 200);
    assert.deepEqual(valid.body.result, { enabled: false, configured: true, environment: 'test', publicKey: credentials('test').publicKey, feePolicies: normalizePolicies() });
  } finally { await new Promise(resolve => server.close(resolve)); }
});
