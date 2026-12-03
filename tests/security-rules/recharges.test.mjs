import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, where, writeBatch, updateDoc, setDoc, deleteDoc, runTransaction } from 'firebase/firestore';
import { assertLocalTarget, projectId, host, port, readBaseline } from './baseline.mjs';
import { readTicketRules } from './ticket-policy.mjs';
import { readCandidate } from './candidate.mjs';

assertLocalTarget();
let env;
const actors = {};
const recharge = (tenantId = 'a') => ({ tenantId, userId: 'customer', resellerId: 'reseller', amount: 10000, status: 'pending', createdAt: new Date(0) });
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore(); const batch = writeBatch(db);
    for (const [uid, data] of Object.entries({ root: { role: 'superadmin' }, admin: { role: 'admin', tenantId: 'a' }, foreign: { role: 'admin', tenantId: 'b' }, reseller: { role: 'reseller', tenantId: 'a' }, customer: { customerTenantId: 'a' } })) batch.set(doc(db, 'users', uid), data);
    batch.set(doc(db, 'recharges/a'), recharge());
    batch.set(doc(db, 'recharges/b'), recharge('b'));
    batch.set(doc(db, 'recharges/wompi_fixture'), { ...recharge(), provider: 'wompi', feeQuote: { amount: 10000 } });
    await batch.commit();
  });
  actors.anon = env.unauthenticatedContext().firestore();
  for (const uid of ['customer', 'reseller', 'admin', 'foreign', 'root', 'unknown']) actors[uid] = env.authenticatedContext(uid).firestore();
  actors.forged = env.authenticatedContext('attacker', { role: 'superadmin', tenantId: 'a', admin: true }).firestore();
});
after(async () => { if (env) try { await env.clearFirestore(); } finally { await env.cleanup(); } });

test('historical create/admin tampering/delete bypass is reproduced separately', async () => {
  const historical = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readBaseline() } });
  try {
    await assertSucceeds(setDoc(doc(actors.customer, 'recharges/legacy'), { ...recharge('b'), userId: 'victim', status: 'approved' }));
    await assertSucceeds(updateDoc(doc(actors.foreign, 'recharges/legacy'), { amount: 999999, notifiedAt: new Date() }));
    await assertSucceeds(deleteDoc(doc(actors.root, 'recharges/legacy')));
  } finally {
    await historical.cleanup();
    const restored = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } }); await restored.cleanup();
  }
});

for (const name of ['anon', 'customer', 'reseller', 'admin', 'foreign', 'root', 'unknown', 'forged']) {
  test(`${name}: all direct recharge writes denied, including Wompi receipts`, async () => {
    const db = actors[name];
    await assertFails(setDoc(doc(db, `recharges/new-${name}`), recharge()));
    await assertFails(setDoc(doc(db, `recharges/forged-${name}`), { ...recharge('b'), userId: name, status: 'approved', processedBy: name, amount: -1000 }));
    for (const id of ['a', 'wompi_fixture']) {
      const ref = doc(db, 'recharges', id);
      for (const patch of [{ status: 'approved' }, { status: 'rejected' }, { amount: 5000000 }, { tenantId: 'b' }, { userId: name }, { resellerId: name }, { processedBy: name }, { provider: 'qr' }, { feeQuote: { total: 0 } }, { notifiedAt: new Date() }, { statusNotifiedAt: new Date() }, { statusNotifiedAtDelivery: { sent: { email: true }, leaseUntil: new Date('2099-01-01') } }]) await assertFails(updateDoc(ref, patch));
      await assertFails(setDoc(ref, recharge('b')));
      await assertFails(setDoc(ref, { amount: 1000 }, { merge: true }));
      await assertFails(deleteDoc(ref));
    }
    for (const collectionName of ['recharge_locks', 'recharge_payment_consumptions', 'wompi_intents', 'wompi_payment_consumptions']) await assertFails(setDoc(doc(db, collectionName, `forged-${name}`), recharge()));
  });
}
for (const uid of ['admin', 'root']) test(`${uid}: readable records still cannot be written via batch/transaction`, async () => {
  const db = actors[uid]; const ref = doc(db, 'recharges/a');
  await assertSucceeds(getDoc(ref));
  const batch = writeBatch(db); batch.update(ref, { status: 'approved' }); batch.set(doc(db, `recharges/batch-${uid}`), recharge());
  await assertFails(batch.commit());
  await assertFails(runTransaction(db, async tx => { await tx.get(ref); tx.delete(ref); }));
});
test('admin tenant list/dashboard queries preserved, cross tenant and unscoped denied', async () => {
  await assertSucceeds(getDoc(doc(actors.admin, 'recharges/a')));
  await assertSucceeds(getDocs(query(collection(actors.admin, 'recharges'), where('tenantId', '==', 'a'))));
  await assertSucceeds(getDocs(query(collection(actors.admin, 'recharges'), where('tenantId', '==', 'a'), where('status', '==', 'pending'))));
  await assertFails(getDoc(doc(actors.admin, 'recharges/b')));
  await assertFails(getDocs(collection(actors.admin, 'recharges')));
  await assertFails(getDocs(query(collection(actors.admin, 'recharges'), where('tenantId', '==', 'b'))));
  await assertSucceeds(getDocs(collection(actors.root, 'recharges')));
  assert.equal((await getDocs(collection(actors.root, 'recharges'))).size, 3);
});
test('customer/reseller SDK reads remain denied (their legitimate history is API); forged roles do not grant reads', async () => {
  for (const uid of ['anon', 'customer', 'reseller', 'unknown', 'forged']) {
    await assertFails(getDoc(doc(actors[uid], 'recharges/a')));
    await assertFails(getDocs(query(collection(actors[uid], 'recharges'), where('userId', '==', 'customer'))));
  }
});
test('in-memory CONTRACT candidate preserves recharge closure and admin reads', async () => {
  const candidate = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readCandidate() } });
  try {
    for (const db of [actors.customer, actors.admin, actors.root]) {
      await assertFails(setDoc(doc(db, 'recharges/candidate'), recharge()));
      await assertFails(updateDoc(doc(db, 'recharges/a'), { status: 'approved' }));
      await assertFails(deleteDoc(doc(db, 'recharges/a')));
    }
    await assertSucceeds(getDoc(doc(actors.admin, 'recharges/a')));
  } finally { await candidate.cleanup(); }
});
