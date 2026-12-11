import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,webcrypto} from 'node:crypto';
import signer from '../internal_offline_grant.cjs';
import {createOfflineGrantStore} from '../internal_offline_grant_store.mjs';
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const pem=privateKey.export({type:'pkcs8',format:'pem'}),jwk=publicKey.export({format:'jwk'});
const issued=1700000000000;
const grant=(uid='u',projectId='p')=>signer.issueOfflineGrant({uid,projectId,role:'engineer',generation:1,now:issued,privateKey:pem});
function fixture(){
 const m=new Map();let now=issued;
 const storage={get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
 const store=createOfflineGrantStore({storage,publicKey:jwk,clock:()=>now,cryptoProvider:webcrypto});
 return {m,storage,store,setTime:t=>now=t};
}
test('persist and restore verified grant',async()=>{const {store}=fixture();await store.save(grant(),'u','p');assert.equal((await store.load('u','p')).role,'engineer');});
test('expired stored grant is rejected',async()=>{const {store,setTime}=fixture();await store.save(grant(),'u','p');setTime(issued+8*3600000);assert.equal(await store.load('u','p'),null);});
test('wrong project cannot save',async()=>{const {store,m}=fixture();await assert.rejects(store.save(grant(),'u','other'));assert.equal(m.size,0);});
test('corrupted stored grant rejected and removed',async()=>{const {store,m}=fixture();await store.save(grant(),'u','p');m.set([...m.keys()][0],'{}');assert.equal(await store.load('u','p'),null);assert.equal(m.size,0);});
test('logout cleanup isolates users and unrelated drafts',async()=>{const {store,m}=fixture();await store.save(grant(),'u','p');await store.save(grant('v'),'v','p');m.set('draft','keep');store.clearUser('u');assert.equal(await store.load('u','p'),null);assert.ok(await store.load('v','p'));assert.equal(m.get('draft'),'keep');});
test('logout cancels pending save',async()=>{const {store,m}=fixture();const job=store.save(grant(),'u','p');store.clearUser('u');await assert.rejects(job);assert.equal(m.size,0);});
test('remove cancels pending save',async()=>{const {store,m}=fixture();const job=store.save(grant(),'u','p');store.remove('u','p');await assert.rejects(job);assert.equal(m.size,0);});
