import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadSourceManifest } from '../../rules/containment/source-manifest.mjs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, doc, getDoc, getDocs, query, where, writeBatch, setDoc, updateDoc, deleteDoc, deleteField, runTransaction } from 'firebase/firestore';

const projectId = 'demo-ejstore-containment';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.GOOGLE_CLOUD_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8089');
for (const key of ['GOOGLE_APPLICATION_CREDENTIALS','FIREBASE_TOKEN','FIREBASE_AUTH_EMULATOR_HOST']) assert.equal(process.env[key],undefined);
const root = new URL('../../',import.meta.url);
const { manifest } = loadSourceManifest({mode:process.env.CONTAINMENT_SOURCE_MODE,manifestSHA256:process.env.CONTAINMENT_MANIFEST_SHA256});
const sha = x => createHash('sha256').update(x).digest('hex');
for (const [path, expected] of Object.entries(manifest.files)) assert.equal(sha(readFileSync(new URL(path,root))),expected.sha256,path);
const synthetic = {email:'FICTIONAL@example.invalid',password:'FICTIONAL-NOT-REAL'};
const a = id => `services/a/accounts/${id}`;
const p = id => `${a('shared')}/profiles/${id}`;

for (const mode of ['baseline','containment']) {
  test(`${mode}: real emulator inventory authority and out-of-scope characterization`, async t => {
    const rules = readFileSync(new URL(mode === 'baseline' ? manifest.baselinePath : manifest.candidatePath,root),'utf8');
    const env = await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8089,rules}});
    try {
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async context => {
        const db = context.firestore(), batch = writeBatch(db);
        const records = {
          'services/a':{tenantId:'a'}, 'services/b':{tenantId:'b'},
          'services/missing':{}, 'services/null':{tenantId:null}, 'services/empty':{tenantId:''},
          'users/admin-a':{role:'admin',tenantId:'a'}, 'users/admin-b':{role:'admin',tenantId:'b'},
          'users/admin-null':{role:'admin',tenantId:null}, 'users/admin-empty':{role:'admin',tenantId:''},
          'users/root':{role:'superadmin'}, 'users/reseller':{role:'reseller',tenantId:'a'},
          'users/buyer':{role:'customer',tenantId:'a'},
          [a('available')]:{status:'available',credential:synthetic},
          [a('sold')]:{status:'sold',soldTo:'buyer',credential:synthetic},
          [a('reseller')]:{status:'sold',soldTo:'reseller',credential:synthetic},
          [a('stale')]:{status:'available',soldTo:'buyer',credential:synthetic},
          [a('revoked')]:{status:'revoked',soldTo:'buyer',credential:synthetic},
          [a('unassigned')]:{status:'sold',credential:synthetic},
          [a('shared')]:{status:'available',credential:synthetic,availableProfiles:1},
          [p('sold')]:{status:'sold',soldTo:'buyer',pin:'FICTIONAL'},
          [p('reseller')]:{status:'sold',soldTo:'reseller',pin:'FICTIONAL'},
          [p('available')]:{status:'available',pin:'FICTIONAL'},
          [p('stale')]:{status:'available',soldTo:'buyer',pin:'FICTIONAL'},
          [p('revoked')]:{status:'revoked',soldTo:'buyer',pin:'FICTIONAL'},
          [p('unassigned')]:{status:'sold',pin:'FICTIONAL'},
          [`${a('shared')}/secrets/x`]:{secret:'FICTIONAL'},
          'customers/buyer':{tenantId:'a',balance:1000,emailVerified:false},
          'recharges/r':{tenantId:'a',status:'pending'},
          'tickets/t':{tenantId:'a',userId:'buyer',status:'open'},
          'public_links/synthetic':{status:'revoked'},
        };
        for (const tenant of ['missing','null','empty']) {
          records[`services/${tenant}/accounts/x`] = {status:'sold',soldTo:'buyer',credential:synthetic};
          records[`services/${tenant}/accounts/x/profiles/x`] = {status:'sold',soldTo:'buyer',pin:'FICTIONAL'};
        }
        for (const [path,data] of Object.entries(records)) batch.set(doc(db,path),data);
        await batch.commit();
      });
      const dbs = Object.fromEntries(['buyer','stranger','reseller','admin-a','admin-b','admin-null','admin-empty','root'].map(uid => [uid,env.authenticatedContext(uid).firestore()]));
      dbs.anon = env.unauthenticatedContext().firestore();
      dbs.forged = env.authenticatedContext('forged',{role:'superadmin',tenantId:'a'}).firestore();
      const check = async (name, allowed, operation) => t.test(name,async () => {
        if (allowed) await assertSucceeds(operation()); else await assertFails(operation());
      });
      const get = (who,path) => () => getDoc(doc(dbs[who],path));
      const list = (who,path,...filters) => () => getDocs(query(collection(dbs[who],path),...filters));
      const hardened = mode === 'containment';
      for (const who of ['anon','stranger','forged','admin-b']) {
        await check(`${who} available account GET`,!hardened,get(who,a('available')));
        await check(`${who} available account LIST`,!hardened,list(who,'services/a/accounts',where('status','==','available')));
        await check(`${who} profile GET`,who === 'admin-b' && !hardened,get(who,p('available')));
        await check(`${who} profile LIST`,who === 'admin-b' && !hardened,list(who,`${a('shared')}/profiles`));
      }
      await t.test('baseline public query actually returns synthetic credentials / containment denies',async () => {
        const op = list('anon','services/a/accounts',where('status','==','available'));
        if(hardened) await assertFails(op());
        else { const snap = await assertSucceeds(op()); assert.ok(snap.size > 0); assert.deepEqual(snap.docs[0].data().credential,synthetic); }
      });
      for (const who of ['admin-a','root']) {
        for (const path of [a('available'),a('sold'),p('available'),p('sold')]) await check(`${who} GET ${path}`,true,get(who,path));
        for (const path of ['services/a/accounts',`${a('shared')}/profiles`]) await check(`${who} unfiltered LIST ${path}`,true,list(who,path));
      }
      for (const who of ['buyer','reseller']) {
        const id = who === 'buyer' ? 'sold' : 'reseller';
        for(const path of [a(id),p(id)]) await check(`${who} assigned sold GET ${path}`,true,get(who,path));
        for(const path of ['services/a/accounts',`${a('shared')}/profiles`]) {
          await check(`${who} sold+soldTo query ${path}`,true,list(who,path,where('status','==','sold'),where('soldTo','==',who)));
          await check(`${who} unfiltered list denied ${path}`,false,list(who,path));
        }
      }
      await check('buyer soldTo-only query is insufficient after containment',!hardened,list('buyer',`${a('shared')}/profiles`,where('soldTo','==','buyer')));
      for(const path of [a('stale'),a('revoked'),p('stale'),p('revoked')]) await check(`buyer stale ownership ${path}`,!hardened,get('buyer',path));
      for(const path of [a('unassigned'),p('unassigned'),a('reseller'),p('reseller')]) await check(`buyer unrelated/unassigned ${path}`,false,get('buyer',path));
      await check('profile purchaser cannot read shared available parent',!hardened,get('buyer',a('shared')));
      await check('cross-tenant admin sold account already denied',false,get('admin-b',a('sold')));
      for(const tenant of ['missing','null','empty']) {
        const who = tenant === 'empty' ? 'admin-empty' : 'admin-null';
        await check(`malformed tenant admin account ${tenant}`,!hardened && tenant !== 'missing',get(who,`services/${tenant}/accounts/x`));
        await check(`malformed tenant admin profile ${tenant}`,!hardened,get(who,`services/${tenant}/accounts/x/profiles/x`));
        for(const reader of ['buyer','root']) {
          for(const path of [`services/${tenant}/accounts/x`,`services/${tenant}/accounts/x/profiles/x`]) await check(`malformed tenant ${reader} ${path}`,!hardened,get(reader,path));
        }
      }
      for(const who of ['anon','buyer','stranger','admin-b']) await check(`${who} secrets denied`,false,get(who,`${a('shared')}/secrets/x`));
      await check('same-tenant admin secrets unchanged',true,get('admin-a',`${a('shared')}/secrets/x`));
      for(const name of ['accounts','profiles']) await check(`anonymous collectionGroup ${name} denied`,false,() => getDocs(collectionGroup(dbs.anon,name)));
      await check('public services read preserved',true,get('anon','services/a'));
      await check('public_links get unchanged (outside scope)',true,get('anon','public_links/synthetic'));
      // Characterize legacy writes in BOTH real rulesets, including known unsafe permissions.
      await check('customer bootstrap balance1000 retained',true,() => setDoc(doc(dbs.stranger,'customers/stranger'),{balance:1000,tenantId:'a'}));
      await check('customer bootstrap other balance denied',false,() => setDoc(doc(dbs.buyer,'customers/buyer-new'),{balance:1}));
      await check('customer own bootstrap wrong balance denied',false,() => setDoc(doc(env.authenticatedContext('bootstrap').firestore(),'customers/bootstrap'),{balance:1}));
      await check('customer mutable tenant legacy retained',true,() => updateDoc(doc(dbs.buyer,'customers/buyer'),{tenantId:'b'}));
      await check('customer own balance update denied',false,() => updateDoc(doc(dbs.buyer,'customers/buyer'),{balance:2000}));
      await check('customer own emailVerified update denied',false,() => updateDoc(doc(dbs.buyer,'customers/buyer'),{emailVerified:true}));
      await check('recharge authenticated create retained',true,() => setDoc(doc(dbs.stranger,'recharges/new'),{tenantId:'a'}));
      await check('recharge tenant admin update retained',true,() => updateDoc(doc(dbs['admin-a'],'recharges/r'),{status:'approved'}));
      await check('recharge other admin update denied',false,() => updateDoc(doc(dbs['admin-b'],'recharges/r'),{status:'x'}));
      await check('ticket authenticated create retained',true,() => setDoc(doc(dbs.stranger,'tickets/new'),{userId:'stranger'}));
      await check('ticket owner arbitrary update retained',true,() => updateDoc(doc(dbs.buyer,'tickets/t'),{userId:'stranger'}));
      await check('ticket superadmin delete retained',true,() => deleteDoc(doc(dbs.root,'tickets/t')));
      await check('account admin create retained',true,() => setDoc(doc(dbs['admin-a'],a('new')),{status:'available'}));
      await check('account stranger create denied',false,() => setDoc(doc(dbs.stranger,a('bad')),{status:'available'}));
      await check('account tenant admin update retained',true,() => updateDoc(doc(dbs['admin-a'],a('available')),{label:'synthetic'}));
      await check('account sold admin delete still denied',false,() => deleteDoc(doc(dbs['admin-a'],a('sold'))));
      await check('profile owner direct update closed',!hardened,() => updateDoc(doc(dbs.buyer,p('sold')),{name:'synthetic'}));
      await check('cross-tenant profile admin create closed',!hardened,() => setDoc(doc(dbs['admin-b'],p('new')),{status:'available'}));
      await check('cross-tenant profile admin update closed',!hardened,() => updateDoc(doc(dbs['admin-b'],p('available')),{name:'synthetic'}));
      await check('profile cross-tenant admin delete closed',!hardened,() => deleteDoc(doc(dbs['admin-b'],p('new'))));
      await t.test('cross-tenant write then owner-read attack',async () => {
        const write = () => updateDoc(doc(dbs['admin-b'],p('available')),{status:'sold',soldTo:'admin-b'});
        if(hardened) {
          await assertFails(write());
          await assertFails(getDoc(doc(dbs['admin-b'],p('available'))));
        } else {
          await assertSucceeds(write());
          const snapshot = await assertSucceeds(getDoc(doc(dbs['admin-b'],p('available'))));
          assert.equal(snapshot.data().pin,'FICTIONAL');
        }
      });
      if (hardened) {
        let serial = 0;
        const seed = async records => env.withSecurityRulesDisabled(async context => {
          const batch = writeBatch(context.firestore());
          for(const [path,data] of Object.entries(records)) batch.set(doc(context.firestore(),path),data);
          await batch.commit();
        });
        const service = tenantId => ({tenantId,name:'Synthetic',price:10});
        // Unique fixtures keep every authorization assertion independent of earlier writes.
        for(const who of ['anon','buyer','reseller','stranger','forged','admin-b','admin-a','root']) {
          for(const kind of ['account','profile']) {
            for(const verb of ['create','assign','renew','delete']) {
              const id = `matrix-${serial++}`;
              const path = kind === 'account' ? a(id) : p(id);
              if(verb !== 'create') await seed({[path]:{status:'available',pin:'FICTIONAL'}});
              const ref = doc(dbs[who],path);
              const op = verb === 'create' ? () => setDoc(ref,{status:'available'}) :
                verb === 'delete' ? () => deleteDoc(ref) :
                () => updateDoc(ref,verb === 'assign' ? {status:'sold',soldTo:'buyer'} : {expiresAt:123456,updatedAt:123});
              await check(`${who} ${kind} ${verb} parent tenant authority`,['admin-a','root'].includes(who),op);
            }
          }
        }
        for(const who of ['admin-a','root']) {
          for(const kind of ['account','profile']) {
            const path = kind === 'account' ? a(`sold-${serial++}`) : p(`sold-${serial++}`);
            await seed({[path]:{status:'sold',soldTo:'buyer'}});
            await check(`${who} ${kind} sold assignment/renewal`,true,() => updateDoc(doc(dbs[who],path),{soldTo:'reseller',expiresAt:456}));
            await check(`${who} ${kind} sold delete policy`,kind === 'profile' || who === 'root',() => deleteDoc(doc(dbs[who],path)));
          }
        }
        for(const path of [a('sold'),p('sold')]) {
          for(const data of [{soldTo:'stranger'},{tenantId:'b'},{status:'available'},{tenantId:deleteField()}]) {
            await check(`buyer cannot mutate sold assignment/tenant ${path} ${Object.keys(data)[0]}`,false,() => updateDoc(doc(dbs.buyer,path),data));
          }
        }
        for(const kind of ['account','profile']) {
          for(const who of ['admin-a','root']) {
            for(const tenantId of ['a','b',null,'',42]) {
              const path = kind === 'account' ? a(`tenant-${serial++}`) : p(`tenant-${serial++}`);
              await check(`${who} ${kind} create redundant tenant ${tenantId}`,tenantId === 'a',() => setDoc(doc(dbs[who],path),{status:'available',tenantId}));
              await seed({[path]:{status:'available',tenantId:'a'}});
              await check(`${who} ${kind} update redundant tenant ${tenantId}`,tenantId === 'a',() => updateDoc(doc(dbs[who],path),{tenantId}));
            }
            const path = kind === 'account' ? a(`optional-${serial++}`) : p(`optional-${serial++}`);
            await seed({[path]:{status:'available',tenantId:'a'}});
            await check(`${who} ${kind} redundant tenant optional legacy`,true,() => updateDoc(doc(dbs[who],path),{tenantId:deleteField()}));
          }
        }
        for(const tenant of ['missing','null','empty','absent']) {
          for(const who of ['admin-null','admin-empty','admin-a','root']) {
            for(const kind of ['account','profile']) {
              const path = `services/${tenant}/accounts/x${kind === 'profile' ? '/profiles/x' : ''}`;
              for(const verb of ['create','update','delete']) {
                const target = verb === 'create' ? `${path}-new` : path;
                const ref = doc(dbs[who],target);
                await check(`${who} ${kind} ${verb} invalid/missing service ${tenant}`,false,
                  verb === 'create' ? () => setDoc(ref,{status:'available'}) : verb === 'update' ? () => updateDoc(ref,{soldTo:who}) : () => deleteDoc(ref));
              }
            }
          }
        }
        for(const who of ['admin-a','admin-b','root']) {
          for(const tenantId of ['a','b',null,'',42,'REMOVE']) {
            const path = `services/move-${serial++}`;
            await seed({[path]:service('a')});
            await check(`${who} service tenant mutation ${tenantId}`,tenantId === 'a' && who !== 'admin-b' || tenantId === 'b' && who === 'root',
              () => updateDoc(doc(dbs[who],path),{tenantId:tenantId === 'REMOVE' ? deleteField() : tenantId}));
          }
          for(const tenantId of ['a','b',null,'',42]) {
            await check(`${who} service create ${tenantId}`,typeof tenantId === 'string' && tenantId.length > 0 && (who === 'root' || tenantId === (who === 'admin-a' ? 'a' : 'b')),
              () => setDoc(doc(dbs[who],`services/create-${serial++}`),service(tenantId)));
          }
          const path = `services/crud-${serial++}`;
          await seed({[path]:service('a')});
          await check(`${who} service normal update`,who !== 'admin-b',() => updateDoc(doc(dbs[who],path),{price:20}));
          await check(`${who} service delete`,who !== 'admin-b',() => deleteDoc(doc(dbs[who],path)));
        }
        for(const tenantId of [null,'',42,undefined]) {
          const path = `services/repair-${serial++}`;
          await seed({[path]:tenantId === undefined ? {name:'Synthetic',price:10} : service(tenantId)});
          await check(`admin cannot claim malformed service ${tenantId}`,false,() => updateDoc(doc(dbs['admin-a'],path),{tenantId:'a'}));
          await check(`root can repair malformed service ${tenantId}`,true,() => updateDoc(doc(dbs.root,path),{tenantId:'a'}));
          await check(`root can delete repaired service ${tenantId}`,true,() => deleteDoc(doc(dbs.root,path)));
        }
        for(const who of ['admin-a','admin-b','root']) {
          for(const atomic of ['batch','transaction']) {
            const id = `atomic-${serial++}`, parent = `services/${id}`, account = `${parent}/accounts/x`, profile = `${account}/profiles/x`;
            await seed({[parent]:service('a'),[account]:{status:'available'},[profile]:{status:'available',pin:'FICTIONAL'}});
            const db = dbs[who];
            const commit = async (writes, read) => {
              if(atomic === 'batch') { const batch = writeBatch(db); writes(batch); return batch.commit(); }
              return runTransaction(db,async tx => { await tx.get(doc(db,read)); writes(tx); });
            };
            await check(`${who} ${atomic} account/profile assignment and renewal`,who !== 'admin-b',() => commit(tx => {
              tx.update(doc(db,account),{availableProfiles:0,updatedAt:123});
              tx.update(doc(db,profile),{status:'sold',soldTo:'buyer',expiresAt:456});
            },parent)); // public read ensures cross-tenant transaction tests WRITE authorization
            await check(`${who} ${atomic} parent transfer plus child assignment`,who === 'root',() => commit(tx => {
              tx.update(doc(db,parent),{tenantId:'b'});
              tx.update(doc(db,profile),{soldTo:'reseller'});
            },parent));
            if(who === 'admin-b') {
              await env.withSecurityRulesDisabled(async context => {
                assert.equal((await getDoc(doc(context.firestore(),profile))).data().status,'available');
                assert.equal((await getDoc(doc(context.firestore(),parent))).data().tenantId,'a');
              });
            }
            const newParent = `services/new-${serial++}`;
            await check(`${who} ${atomic} new service/account/profile import shape`,who !== 'admin-b',() => commit(tx => {
              tx.set(doc(db,newParent),service('a'));
              tx.set(doc(db,`${newParent}/accounts/x`),{status:'available',serviceId:newParent.split('/')[1],totalProfiles:1});
              tx.set(doc(db,`${newParent}/accounts/x/profiles/x`),{status:'available',name:'Synthetic',pin:'FICTIONAL'});
            },'services/a'));
            const stable = `services/stable-${serial++}`;
            await seed({[stable]:service('a'),[`${stable}/accounts/x`]:{status:'available'},[`${stable}/accounts/x/profiles/x`]:{status:'available'}});
            await check(`${who} ${atomic} parent deleted with child write fails closed`,false,() => commit(tx => {
              tx.delete(doc(db,stable));
              tx.update(doc(db,`${stable}/accounts/x/profiles/x`),{soldTo:who});
            },stable));
            await check(`${who} ${atomic} child tenant spoof denied`,false,() => commit(tx => {
              tx.update(doc(db,`${stable}/accounts/x`),{tenantId:'b'});
              tx.update(doc(db,`${stable}/accounts/x/profiles/x`),{tenantId:'b'});
            },stable));
            await check(`${who} ${atomic} existing service import shape`,who !== 'admin-b',() => commit(tx => {
              tx.set(doc(db,`${stable}/accounts/new`),{status:'available',credential:synthetic,totalProfiles:1,availableProfiles:1});
              tx.set(doc(db,`${stable}/accounts/new/profiles/new`),{status:'available',name:'Synthetic',pin:'FICTIONAL'});
            },stable));
          }
        }
        await t.test('mixed-tenant batch fails atomically',async () => {
          const own = a('mixed'), foreign = 'services/b/accounts/mixed';
          await seed({[own]:{status:'available'},[foreign]:{status:'available'}});
          const batch = writeBatch(dbs['admin-a']);
          batch.update(doc(dbs['admin-a'],own),{soldTo:'buyer'});
          batch.update(doc(dbs['admin-a'],foreign),{soldTo:'buyer'});
          await assertFails(batch.commit());
          await env.withSecurityRulesDisabled(async context => {
            for(const path of [own,foreign]) assert.equal((await getDoc(doc(context.firestore(),path))).data().soldTo,undefined);
          });
        });
      }
      await check('users privilege write denied',false,() => setDoc(doc(dbs.stranger,'users/stranger'),{role:'superadmin'}));
    } finally { await env.clearFirestore(); await env.cleanup(); }
  });
}
