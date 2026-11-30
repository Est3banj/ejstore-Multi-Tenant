import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, query, where, getDocs, doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, writeBatch, runTransaction } from 'firebase/firestore';
import { assertLocalTarget, projectId, host, port, readBaseline } from './baseline.mjs';
import { readTicketRules } from './ticket-policy.mjs';
import { readCandidate } from './candidate.mjs';

assertLocalTarget();
let env;
const actors = {};
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const uid of ['owner', 'other']) {
      await setDoc(doc(db, 'customers', uid), { tenantId: 'a', balance: 1000, emailVerified: false, firstName: 'Test', createdBy: 'reseller-a' });
      await setDoc(doc(db, 'users', uid), { role: null, tenantId: null, customerTenantId: 'a' });
    }
    await setDoc(doc(db, 'resellers/reseller-a'), { uid: 'reseller-a', tenantId: 'a', balance: 1234, name: 'Server reseller', isActive: true });
    await setDoc(doc(db, 'balanceTransactions/reseller-receipt'), { customerId: 'reseller-a', resellerId: 'reseller-a', tenantId: 'a', amount: 1000 });
    for (const [uid, role, tenantId] of [['admin-a', 'admin', 'a'], ['admin-b', 'admin', 'b'], ['root', 'superadmin', null]]) {
      await setDoc(doc(db, 'users', uid), { role, tenantId });
    }
  });
  for (const uid of ['owner', 'other', 'new-password', 'new-google', 'admin-a', 'admin-b', 'root']) actors[uid] = env.authenticatedContext(uid).firestore();
  actors.anon = env.unauthenticatedContext().firestore();
});
after(async () => { if (env) try { await env.clearFirestore(); } finally { await env.cleanup(); } });

test('durable financial receipts are backend-only even for owner and superadmin', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'financialReceipts/permanent'), {
    version: 2, actorId: 'owner', tenantId: 'a', result: { purchaseId: 'purchase', newBalance: 900 },
  }));
  for (const name of ['anon', 'owner', 'other', 'admin-a', 'admin-b', 'root']) {
    const ref = doc(actors[name], 'financialReceipts/permanent');
    await assertFails(getDoc(ref));
    await assertFails(getDocs(collection(actors[name], 'financialReceipts')));
    await assertFails(setDoc(doc(actors[name], 'financialReceipts/forged'), { actorId: name }));
    await assertFails(updateDoc(ref, { actorId: name }));
    await assertFails(deleteDoc(ref));
  }
});

test('historical exploit really allowed initial forged membership and later reassignment', async () => {
  const historical = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readBaseline() } });
  try {
    const ref = doc(actors['new-password'], 'customers/new-password');
    await assertSucceeds(setDoc(ref, { balance: 1000, tenantId: 'invented', role: 'admin', createdBy: 'victim' }));
    await assertSucceeds(updateDoc(ref, { tenantId: 'b', role: 'superadmin' }));
  } finally {
    await historical.cleanup();
    const restored = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readTicketRules() } });
    await restored.cleanup();
  }
});

for (const name of ['anon', 'new-password', 'new-google', 'admin-a', 'admin-b', 'root']) {
  test(`${name}: cannot create customer, fabricate bonus, membership or privilege`, async () => {
    const db = actors[name];
    for (const data of [{ balance: 1000 }, { balance: 1000, tenantId: 'a' }, { balance: 1000, tenantId: 'b', role: 'admin', createdBy: 'root', emailVerified: true }]) {
      await assertFails(setDoc(doc(db, 'customers', name), data));
    }
  });
}

for (const name of ['owner', 'other', 'admin-a', 'admin-b', 'root']) {
  test(`${name}: no customer membership/ownership/privilege changes via update, merge, replace, batch or transaction`, async () => {
    const db = actors[name];
    const ref = doc(db, 'customers/owner');
    for (const patch of [{ tenantId: 'b' }, { tenantId: deleteField() }, { role: 'superadmin' }, { createdBy: 'victim' }, { uid: 'victim' }, { customerTenantId: 'b' }, { permissions: ['admin'] }, { isActive: false }]) {
      await assertFails(updateDoc(ref, patch));
      await assertFails(setDoc(ref, patch, { merge: true }));
    }
    await assertFails(setDoc(ref, { firstName: 'Replaced', balance: 1000 }));
    await assertFails(updateDoc(doc(db, 'users/owner'), { customerTenantId: 'b', role: 'admin', tenantId: 'b' }));
    const batch = writeBatch(db);
    batch.update(ref, { phone: '3001234567', tenantId: 'b' });
    await assertFails(batch.commit());
    if (['owner', 'admin-a', 'root'].includes(name)) await assertFails(runTransaction(db, async tx => {
      await tx.get(ref);
      tx.update(ref, { tenantId: 'b' });
    }));
  });
}

test('legitimate profile completion/email recovery works; balance and email verification remain protected for owner', async () => {
  const ref = doc(actors.owner, 'customers/owner');
  await assertSucceeds(updateDoc(ref, { firstName: 'Ana', lastName: 'Pérez', phone: '3001234567', email: 'ana@example.test' }));
  await assertSucceeds(setDoc(ref, { phone: '3007654321' }, { merge: true }));
  for (const patch of [{ balance: 1001 }, { emailVerified: true }, { balance: deleteField() }]) await assertFails(updateDoc(ref, patch));
  await assertFails(updateDoc(doc(actors.other, 'customers/owner'), { phone: '123' }));
  await assertFails(updateDoc(doc(actors['admin-b'], 'customers/owner'), { phone: '123' }));
  await assertSucceeds(updateDoc(doc(actors['admin-a'], 'customers/owner'), { firstName: 'Admin edit' }));
  const saved = (await getDoc(ref)).data();
  assert.equal(saved.tenantId, 'a');
  assert.equal(saved.balance, 1000);
  await assertFails(deleteDoc(ref));
});

test('unassigned legacy customer cannot backfill membership from browser', async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'customers/legacy'), { balance: 2300 }));
  const db = env.authenticatedContext('legacy').firestore();
  await assertSucceeds(updateDoc(doc(db, 'customers/legacy'), { phone: '3001234567' }));
  await assertFails(updateDoc(doc(db, 'customers/legacy'), { tenantId: 'a' }));
});

test('owner boolean preference is bounded; nonbool, deletion, other owners and authority/finance tampering fail', async () => {
  const ref = doc(actors.owner, 'customers/owner');
  await assertSucceeds(updateDoc(ref, { emailNotifications: true }));
  await assertSucceeds(updateDoc(ref, { emailNotifications: false }));
  for (const value of ['true', 1, null, {}, deleteField()]) {
    await assertFails(updateDoc(ref, { emailNotifications: value }));
  }
  for (const patch of [{ tenantId: 'b' }, { balance: 9999 }, { role: 'admin' }, { arbitrary: true }, { emailVerified: true }]) {
    await assertFails(updateDoc(ref, { emailNotifications: true, ...patch }));
  }
  for (const name of ['anon', 'other', 'admin-a', 'admin-b']) {
    await assertFails(updateDoc(doc(actors[name], 'customers/owner'), { emailNotifications: true }));
  }
  await assertSucceeds(updateDoc(doc(actors['admin-a'], 'customers/owner'), { phone: '3001234567' }));
  const saved = (await getDoc(ref)).data();
  assert.equal(saved.balance, 1000);
  assert.equal(saved.tenantId, 'a');
});

test('active credential reads deny public inventory and cross-tenant; assigned owners and tenant admins retain reads', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'services/private-inventory'), { tenantId: 'a' });
    for (const [id, status, soldTo] of [['available', 'available', 'owner'], ['sold', 'sold', 'owner'], ['other', 'sold', 'other']]) {
      await setDoc(doc(db, `services/private-inventory/accounts/${id}`), { status, soldTo, credential: { password: 'FICTIONAL_PRIVATE' } });
      await setDoc(doc(db, `services/private-inventory/accounts/${id}/profiles/p`), { status, soldTo, pin: 'FICTIONAL_PRIVATE' });
    }
  });
  const path = 'services/private-inventory/accounts';
  for (const name of ['anon', 'other', 'admin-b']) {
    await assertFails(getDoc(doc(actors[name], `${path}/available`)));
    await assertFails(getDoc(doc(actors[name], `${path}/sold`)));
    await assertFails(getDoc(doc(actors[name], `${path}/sold/profiles/p`)));
    await assertFails(getDocs(collection(actors[name], path)));
  }
  await assertFails(getDoc(doc(actors.owner, `${path}/available`)));
  await assertSucceeds(getDoc(doc(actors.owner, `${path}/sold`)));
  await assertSucceeds(getDoc(doc(actors.owner, `${path}/sold/profiles/p`)));
  await assertSucceeds(getDocs(query(collection(actors.owner, path), where('status', '==', 'sold'), where('soldTo', '==', 'owner'))));
  for (const name of ['admin-a', 'root']) {
    await assertSucceeds(getDocs(collection(actors[name], path)));
    await assertSucceeds(getDoc(doc(actors[name], `${path}/available/profiles/p`)));
  }
});

test('all actors including tenant admin cannot bypass manual load with SDK balance or ledger writes', async () => {
  for (const name of ['anon', 'owner', 'other', 'admin-a', 'admin-b', 'root']) {
    const db = actors[name];
    const ref = doc(db, 'customers/owner');
    for (const patch of [{ balance: 9000 }, { balance: deleteField() }]) {
      await assertFails(updateDoc(ref, patch));
      await assertFails(setDoc(ref, patch, { merge: true }));
    }
    const batch = writeBatch(db);
    batch.update(ref, { balance: 9000 });
    batch.set(doc(db, 'balanceTransactions', `forged-${name}`), { customerId: 'owner', tenantId: 'a', amount: 8000 });
    await assertFails(batch.commit());
    if (['owner', 'admin-a', 'root'].includes(name)) await assertFails(runTransaction(db, async tx => {
      await tx.get(ref); tx.update(ref, { balance: 9000 });
    }));
  }
  assert.equal((await getDoc(doc(actors.owner, 'customers/owner'))).data().balance, 1000);
});

test('existing reseller rules already deny financial and CRUD SDK bypasses for all roles; legitimate reads survive', assertResellerWritesDenied);

test('inventory CONTRACT carries forward membership hardening', async () => {
  const candidate = await initializeTestEnvironment({ projectId, firestore: { host, port, rules: await readCandidate() } });
  try {
    await assertFails(updateDoc(doc(actors.owner, 'customers/owner'), { tenantId: 'b' }));
    await assertFails(updateDoc(doc(actors['admin-a'], 'customers/owner'), { balance: 9000 }));
    await assertFails(setDoc(doc(actors['new-google'], 'customers/new-google'), { balance: 1000, tenantId: 'a' }));
    await assertResellerWritesDenied();
  } finally { await candidate.cleanup(); }
});

async function assertResellerWritesDenied() {
  const owner = env.authenticatedContext('reseller-a', { role: 'reseller', tenantId: 'a' }).firestore();
  for (const db of [actors.anon, actors.owner, owner, actors['admin-a'], actors['admin-b'], actors.root]) {
    const ref = doc(db, 'resellers/reseller-a');
    for (const patch of [{ balance: 9000 }, { balance: deleteField() }, { tenantId: 'b' }, { uid: 'victim' }, { name: 'SDK edit' }]) {
      await assertFails(updateDoc(ref, patch)); await assertFails(setDoc(ref, patch, { merge: true }));
    }
    await assertFails(setDoc(doc(db, 'resellers/forged-new'), { tenantId: 'a', balance: 9000 }));
    await assertFails(setDoc(ref, { uid: 'reseller-a', tenantId: 'a', balance: 9000 }));
    await assertFails(deleteDoc(ref));
    const receipt = doc(db, 'balanceTransactions/reseller-receipt');
    await assertFails(updateDoc(receipt, { amount: 9000 })); await assertFails(deleteDoc(receipt));
    const batch = writeBatch(db); batch.update(ref, { balance: 9000 });
    batch.set(doc(db, 'balanceTransactions/forged-reseller'), { customerId: 'reseller-a', tenantId: 'a', amount: 9000 });
    await assertFails(batch.commit());
    if ([owner, actors['admin-a'], actors.root].includes(db)) await assertFails(runTransaction(db, async tx => {
      await tx.get(ref); tx.update(ref, { balance: 9000 });
    }));
  }
  assert.equal((await getDoc(doc(owner, 'resellers/reseller-a'))).data().balance, 1234);
  await assertSucceeds(getDoc(doc(actors['admin-a'], 'resellers/reseller-a')));
  await assertSucceeds(getDoc(doc(actors.root, 'balanceTransactions/reseller-receipt')));
  await assertFails(getDoc(doc(actors['admin-b'], 'resellers/reseller-a')));
}
