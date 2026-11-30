import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, where, orderBy, writeBatch, updateDoc, setDoc, deleteDoc, runTransaction } from 'firebase/firestore';
import { assertLocalTarget, projectId, host, port, readBaseline } from './baseline.mjs';
import { readTicketRules } from './ticket-policy.mjs';
import { readCandidate } from './candidate.mjs';

assertLocalTarget();
let env;
const actors = {};
const ticket = (tenantId, userId) => ({ tenantId, userId, status: 'resolved', adminNotes: 'Real answer', createdAt: new Date(0) });

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, 'users/root'), { role: 'superadmin' });
    batch.set(doc(db, 'customers/customer-a'), { tenantId: 'tenant-a', balance: 1000 });
    for (const t of ['a', 'b']) {
      for (const role of ['customer', 'reseller', 'admin']) {
        batch.set(doc(db, `users/${role}-${t}`), { role, tenantId: `tenant-${t}` });
        batch.set(doc(db, `tickets/${role}-${t}`), ticket(`tenant-${t}`, `${role}-${t}`));
      }
    }
    // Own history remains readable even after membership changes, as before.
    batch.set(doc(db, 'tickets/own-history'), ticket('old-tenant', 'customer-a'));
    batch.set(doc(db, 'tickets/legacy-owner'), { userId: 'customer-a', status: 'open', createdAt: new Date(0) });
    batch.set(doc(db, 'tickets/no-owner'), { tenantId: 'tenant-a', status: 'open' });
    batch.set(doc(db, 'tenants/tenant-a/secrets/smtp'), { password: 'FICTIONAL-ONLY' });
    await batch.commit();
  });
  actors.anon = env.unauthenticatedContext().firestore();
  for (const uid of ['customer-a', 'customer-b', 'reseller-a', 'reseller-b', 'admin-a', 'admin-b', 'root', 'unknown']) {
    actors[uid] = env.authenticatedContext(uid).firestore();
  }
  // Arbitrary token claims do not grant the users-doc roles used by read rules.
  actors['forged-claims'] = env.authenticatedContext('attacker', { role: 'superadmin', tenantId: 'tenant-a', admin: true }).firestore();
});

after(async () => {
  if (env) try { await env.clearFirestore(); } finally { await env.cleanup(); }
});

test('active rules only close ticket writes; frozen historical baseline is distinct', async () => {
  assert.notEqual(await readTicketRules(), await readBaseline());
});

test('historical rules reproduce the bypass; active-policy tests are not vacuous denials', async () => {
  const historical = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readBaseline() } });
  try {
    const ref = doc(actors['forged-claims'], 'tickets/historical-bypass');
    await assertSucceeds(setDoc(ref, ticket('tenant-b', 'attacker')));
    await assertSucceeds(updateDoc(ref, { status: 'closed', resolvedNotifiedAt: new Date(), userRole: 'superadmin' }));
    await assertSucceeds(deleteDoc(doc(actors.root, 'tickets/historical-bypass')));
  } finally {
    await historical.cleanup();
    const restored = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } });
    await restored.cleanup();
  }
});

for (const name of ['anon', 'customer-a', 'customer-b', 'reseller-a', 'reseller-b', 'admin-a', 'admin-b', 'root', 'unknown', 'forged-claims']) {
  test(`${name}: direct create/update/delete, forged ownership/tenant/roles and receipts are denied`, async () => {
    const db = actors[name];
    const ref = doc(db, 'tickets/customer-a');
    await assertFails(setDoc(doc(db, `tickets/new-${name}`), ticket('tenant-a', 'customer-a')));
    await assertFails(setDoc(doc(db, `tickets/forged-${name}`), {
      ...ticket('tenant-b', name), userRole: 'superadmin', userType: 'reseller',
      status: 'closed', notifiedAt: new Date(), resolvedNotifiedAt: new Date(),
      resolvedNotifiedAtDelivery: { channels: { email: { sent: true } } },
    }));
    for (const patch of [
      { status: 'closed' }, { adminNotes: 'forged answer' }, { newCredentials: { password: 'forged' } },
      { userId: name }, { tenantId: 'tenant-b' }, { userRole: 'superadmin' },
      { notifiedAt: new Date() }, { resolvedNotifiedAt: new Date() },
      { notifiedAtDelivery: { leaseToken: 'forged', leaseUntil: new Date('2099-01-01') } },
      { resolvedNotifiedAtDelivery: { channels: { email: { sent: true } } } },
    ]) await assertFails(updateDoc(ref, patch));
    await assertFails(setDoc(ref, ticket('tenant-b', name)));
    await assertFails(setDoc(ref, { status: 'closed' }, { merge: true }));
    await assertFails(deleteDoc(ref));
    await assertFails(updateDoc(doc(db, 'tickets/customer-b'), { tenantId: 'tenant-a', userId: name }));
  });
}

for (const uid of ['customer-a', 'reseller-a', 'admin-a', 'root']) {
  test(`${uid}: permitted reads cannot be used to commit a batch or transaction`, async () => {
    const db = actors[uid];
    const ref = doc(db, `tickets/${uid === 'root' ? 'customer-a' : uid}`);
    await assertSucceeds(getDoc(ref));
    const batch = writeBatch(db);
    batch.update(ref, { status: 'closed' });
    batch.set(doc(db, `tickets/batch-${uid}`), ticket('tenant-a', uid));
    await assertFails(batch.commit());
    await assertFails(runTransaction(db, async tx => {
      await tx.get(ref);
      tx.update(ref, { status: 'closed' });
    }));
  });
}

test('customer/reseller own get + actual history query succeed; other owners and unscoped queries fail', async () => {
  for (const uid of ['customer-a', 'reseller-a']) {
    const db = actors[uid];
    await assertSucceeds(getDoc(doc(db, `tickets/${uid}`)));
    const result = await assertSucceeds(getDocs(query(collection(db, 'tickets'), where('userId', '==', uid), orderBy('createdAt', 'desc'))));
    assert.ok(result.size > 0);
    assert.ok(result.docs.every(d => d.data().userId === uid));
    for (const id of ['customer-b', 'reseller-b', 'admin-a', 'no-owner']) await assertFails(getDoc(doc(db, `tickets/${id}`)));
    await assertFails(getDocs(collection(db, 'tickets')));
    await assertFails(getDocs(query(collection(db, 'tickets'), where('tenantId', '==', 'tenant-a'))));
    await assertFails(getDocs(query(collection(db, 'tickets'), where('userId', '==', 'customer-b'))));
  }
  await assertSucceeds(getDoc(doc(actors['customer-a'], 'tickets/own-history')));
  await assertSucceeds(getDoc(doc(actors['customer-a'], 'tickets/legacy-owner')));
});

test('tenant admins keep get/list/dashboard queries within tenant; superadmin retains global reads', async () => {
  for (const t of ['a', 'b']) {
    const db = actors[`admin-${t}`];
    const other = t === 'a' ? 'b' : 'a';
    await assertSucceeds(getDoc(doc(db, `tickets/customer-${t}`)));
    await assertSucceeds(getDocs(query(collection(db, 'tickets'), where('tenantId', '==', `tenant-${t}`))));
    await assertSucceeds(getDocs(query(collection(db, 'tickets'), where('tenantId', '==', `tenant-${t}`), where('status', '==', 'open'))));
    await assertFails(getDoc(doc(db, `tickets/customer-${other}`)));
    await assertFails(getDoc(doc(db, 'tickets/legacy-owner')));
    await assertFails(getDocs(query(collection(db, 'tickets'), where('tenantId', '==', `tenant-${other}`))));
    await assertFails(getDocs(collection(db, 'tickets')));
  }
  await assertSucceeds(getDocs(collection(actors.root, 'tickets')));
  await assertSucceeds(getDoc(doc(actors.root, 'tickets/legacy-owner')));
});

test('anonymous, unknown and forged token roles cannot read tickets; secrets remain denied to all', async () => {
  for (const name of ['anon', 'unknown', 'forged-claims']) {
    await assertFails(getDoc(doc(actors[name], 'tickets/customer-a')));
    await assertFails(getDocs(collection(actors[name], 'tickets')));
  }
  for (const db of Object.values(actors)) await assertFails(getDoc(doc(db, 'tenants/tenant-a/secrets/smtp')));
});

test('customer membership and tickets cannot be retargeted or grant foreign-admin reads', async () => {
  const customer = doc(actors['customer-a'], 'customers/customer-a');
  await assertFails(updateDoc(customer, { tenantId: 'tenant-b' }));
  await assertFails(updateDoc(doc(actors['customer-a'], 'tickets/customer-a'), { tenantId: 'tenant-b' }));
  await assertFails(updateDoc(doc(actors['customer-a'], 'users/customer-a'), { role: 'admin', tenantId: 'tenant-b' }));
  await assertSucceeds(getDoc(doc(actors['admin-a'], 'tickets/customer-a')));
  await assertFails(getDoc(doc(actors['admin-b'], 'tickets/customer-a')));
});

test('CONTRACT candidate also denies ticket writes instead of reintroducing the historical bypass', async () => {
  const candidate = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readCandidate() } });
  try {
    for (const db of [actors['customer-a'], actors['admin-a'], actors.root]) {
      await assertFails(setDoc(doc(db, 'tickets/candidate-forged'), ticket('tenant-a', 'customer-a')));
      await assertFails(updateDoc(doc(db, 'tickets/customer-a'), { status: 'closed' }));
      await assertFails(deleteDoc(doc(db, 'tickets/customer-a')));
      await assertSucceeds(getDoc(doc(db, 'tickets/customer-a')));
    }
  } finally {
    await candidate.cleanup();
    const restored = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } });
    await restored.cleanup();
  }
});
