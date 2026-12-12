'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {IDBFactory}=require('fake-indexeddb');
const source=readFileSync(require('node:path').join(__dirname,'../internal_offline.js'),'utf8').replace("import {normalize} from '/internal_management.mjs?v=90006';","const normalize=x=>x;");
const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
const originalIDB=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
after(()=>{for(const [key,value]of [['navigator',originalNavigator],['localStorage',originalStorage],['indexedDB',originalIDB]]){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}});
let sequence=0;
function fakeStorage(){
 const values=new Map();let unavailable=false;
 return {values,setUnavailable:v=>unavailable=v,get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem(k,v){if(unavailable)throw new DOMException('quota','QuotaExceededError');values.set(k,String(v));},removeItem:k=>values.delete(k)};
}
function fakeLocks(){
 const held=new Set(),names=[];
 return {held,names,async request(name,options,fn){names.push(name);if(held.has(name))return fn(null);held.add(name);try{return await fn({name});}finally{held.delete(name);}}};
}
function monitoredIDB(){
 const factory=new IDBFactory(),connections=[];let writesFail=false,onPut=null,opens=0;
 return {factory,connections,get opens(){return opens;},setFailure:v=>writesFail=v,setOnPut:v=>onPut=v,open(...args){
  opens++;const req=factory.open(...args);
  req.addEventListener('success',()=>{
   const db=req.result,transaction=db.transaction.bind(db);connections.push(db);
   db.transaction=(...txArgs)=>{const tx=transaction(...txArgs),objectStore=tx.objectStore.bind(tx);tx.objectStore=name=>{const store=objectStore(name),put=store.put.bind(store);store.put=(...putArgs)=>{if(writesFail)throw new DOMException('IDB quota','QuotaExceededError');onPut?.();return put(...putArgs);};return store;};return tx;};
  });return req;
 }};
}
async function fixture({locks=true}={}){
 const storage=fakeStorage(),idb=monitoredIDB(),lockApi=fakeLocks();
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:locks?{locks:lockApi}:{}});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:idb});
 const load=()=>import('data:text/javascript;base64,'+Buffer.from(source+'\n// instance '+(++sequence)).toString('base64'));
 const offline=await load();
 return {storage,idb,lockApi,offline,load,close(){for(const db of idb.connections)db.close();}};
}
const item=(id,overrides={})=>({projectId:'p',drawingId:'d',pinId:id,operationId:'op_'+id,page:1,x:.2,y:.3,description:'Photo '+id,version:0,state:'open',before:'',after:'',queuedAt:'2026-12-12T00:00:00Z',...overrides});
const fastKey=(owner,id)=>'sitecam_v9_fast_outbox:'+encodeURIComponent(owner)+':'+encodeURIComponent(id);
const journalValues=storage=>[...storage.values].filter(([k])=>k.startsWith('sitecam_v9_fast_outbox:'));

test('normal addDurable keeps the immediate fast journal path without opening IndexedDB',async()=>{
 const f=await fixture();try{const rows=await f.offline.lock('u',()=>f.offline.addDurable('u',item('a')));assert.equal(rows.length,1);assert.equal(f.idb.opens,0);assert(f.storage.getItem(fastKey('u','op_a')));assert.deepEqual(f.lockApi.names,['sitecam-v8-outbox:u']);}finally{f.close();}
});
test('local compaction moves a batch durably and recovers after reopening the module',async()=>{
 const f=await fixture();try{
  for(let i=0;i<12;i++)f.offline.add('u',item('p'+i));f.storage.setItem('unrelated','keep');
  assert.equal(f.offline.shouldCompact('u'),true);let sawJournalBeforeCommit=false;
  f.idb.setOnPut(()=>{sawJournalBeforeCommit=f.storage.getItem(fastKey('u','op_p0'))!==null;});
  const r=await f.offline.compact('u');assert.equal(r.acquired,true);assert.equal(r.compacted,12);assert(r.bytes>0);assert.equal(sawJournalBeforeCommit,true);assert.equal(f.storage.getItem('unrelated'),'keep');
  assert.equal(f.offline.list('u').length,12);assert.equal(f.offline.shouldCompact('u'),false);assert.equal(f.storage.getItem(fastKey('u','op_p0')),null);
  const reloaded=await f.load();assert.equal(reloaded.list('u').length,0);assert.equal(await reloaded.recoverLegacy('u','old-key'),true);assert.equal(reloaded.list('u').length,12);
 }finally{f.close();}
});
test('large photo journals trigger compaction below the operation-count threshold',async()=>{
 const f=await fixture();try{for(let i=0;i<5;i++)f.offline.add('u',item('p'+i,{before:'x'.repeat(60000)}));assert.equal(f.offline.list('u').length,5);assert.equal(f.offline.shouldCompact('u'),true);assert.equal((await f.offline.compact('u')).compacted,5);}finally{f.close();}
});
test('small batches remain in the journal until forced',async()=>{
 const f=await fixture();try{f.offline.add('u',item('a'));const r=await f.offline.compact('u');assert.equal(r.reason,'below_threshold');assert.equal(f.idb.opens,0);assert.equal((await f.offline.compact('u',{force:true})).compacted,1);}finally{f.close();}
});
test('a failed IndexedDB commit never prunes the fast journal or loses existing data',async()=>{
 const f=await fixture();try{for(let i=0;i<12;i++)f.offline.add('u',item('p'+i));const before=journalValues(f.storage);f.idb.setFailure(true);await assert.rejects(f.offline.compact('u'),/IDB quota/);assert.deepEqual(journalValues(f.storage),before);assert.equal(f.offline.list('u').length,12);}finally{f.close();}
});
test('quota fallback merges current database records and commits the new item before success',async()=>{
 const f=await fixture();try{
  f.offline.add('u',item('prior'));await f.offline.compact('u',{force:true});
  f.offline.add('u',item('journal'));f.storage.setUnavailable(true);
  const rows=await f.offline.lock('u',()=>f.offline.addDurable('u',item('fallback')));assert.deepEqual(rows.map(x=>x.pinId).sort(),['fallback','journal','prior']);
  const reloaded=await f.load();assert.equal(await reloaded.recoverLegacy('u','old-key'),true);assert.equal(reloaded.list('u').length,3);assert.equal(f.storage.getItem(fastKey('u','op_journal')),null);
 }finally{f.close();}
});
test('quota fallback with an IndexedDB failure leaves existing journal and unsaved item unchanged',async()=>{
 const f=await fixture();try{
  f.offline.add('u',item('prior'));const next=item('new'),before=structuredClone(next),stored=journalValues(f.storage);f.storage.setUnavailable(true);f.idb.setFailure(true);
  await assert.rejects(f.offline.lock('u',()=>f.offline.addDurable('u',next)),/IDB quota/);
  assert.deepEqual(next,before);assert.deepEqual(journalValues(f.storage),stored);assert.equal(f.offline.list('u').length,1);
 }finally{f.close();}
});
test('compaction uses fresh IDB rows rather than an older tab cache',async()=>{
 const f=await fixture();try{
  const other=await f.load();await other.recoverLegacy('u','old-key');
  f.offline.add('u',item('first'));await f.offline.compact('u',{force:true});
  assert.equal(other.list('u').length,0);other.add('u',item('second'));await other.compact('u',{force:true});
  const reloaded=await f.load();await reloaded.recoverLegacy('u','old-key');assert.deepEqual(reloaded.list('u').map(x=>x.pinId).sort(),['first','second']);
 }finally{f.close();}
});
test('a newer exact journal value is retained if it changed during the transaction',async()=>{
 const f=await fixture();try{
  f.offline.add('u',item('a'));const key=fastKey('u','op_a');let updated=false;
  f.idb.setOnPut(()=>{if(updated)return;updated=true;const row=JSON.parse(f.storage.getItem(key));f.storage.setItem(key,JSON.stringify({...row,blocked:'stale_version',conflict:true}));});
  const r=await f.offline.compact('u',{force:true});assert.equal(r.compacted,0);assert(f.storage.getItem(key));assert.equal(f.offline.list('u')[0].blocked,'stale_version');
 }finally{f.close();}
});
test('the common Web Lock prevents mark/remove racing with compaction',async()=>{
 const f=await fixture();try{
  f.offline.add('u',item('a'));f.offline.add('u',item('b'));const attempts=[];let started=false;
  f.idb.setOnPut(()=>{if(started)return;started=true;attempts.push(f.offline.lock('u',()=>f.offline.mark('u','op_a','stale_version')).then(()=>false,()=>true),f.offline.lock('u',()=>f.offline.remove('u','op_b',true)).then(()=>false,()=>true));});
  await f.offline.compact('u',{force:true});assert.deepEqual(await Promise.all(attempts),[true,true]);f.idb.setOnPut(null);
  await f.offline.lock('u',()=>f.offline.mark('u','op_a','stale_version'));await f.offline.lock('u',()=>f.offline.remove('u','op_b',true));
  const reloaded=await f.load();await reloaded.recoverLegacy('u','old-key');const rows=reloaded.list('u');assert.equal(rows.length,1);assert.equal(rows[0].operationId,'op_a');assert.equal(rows[0].conflict,true);
 }finally{f.close();}
});
test('duplicate IDs and photo-note chains retain order across compaction and fallback',async()=>{
 const f=await fixture();try{
  const first=item('a',{photoOnly:true,before:'photo'});f.offline.add('u',first);
  const second=item('a',{operationId:'op_a2',version:1,afterOperationId:'op_a',description:'Note'});f.offline.add('u',second);await f.offline.compact('u',{force:true});
  f.storage.setUnavailable(true);const third=item('a',{operationId:'op_a3',version:2,afterOperationId:'op_a2',description:'Later note'});
  const rows=await f.offline.lock('u',()=>f.offline.addDurable('u',third));assert.deepEqual(rows.map(x=>x.operationId),['op_a','op_a2','op_a3']);
  assert.equal((await f.offline.lock('u',()=>f.offline.addDurable('u',third))).length,3);
  assert.throws(()=>f.offline.add('u',item('a',{operationId:'bad',version:3,afterOperationId:'op_a'})),/Ghim đã có/);
 }finally{f.close();}
});
test('the 100-operation bound still applies to durable fallback and includes archived items',async()=>{
 const f=await fixture();try{
  for(let i=0;i<100;i++)f.offline.add('u',item('p'+i));await f.offline.compact('u',{force:true});f.storage.setUnavailable(true);
  await assert.rejects(f.offline.lock('u',()=>f.offline.addDurable('u',item('over'))),/Hàng chờ đầy/);assert.equal(f.offline.list('u').length,100);
 }finally{f.close();}
});
test('archival does not touch another UID; without a Web Lock quota keeps the editor unsaved',async()=>{
 const f=await fixture();try{
  f.offline.add('u',item('a'));f.offline.add('other',item('b'));await f.offline.compact('u',{force:true});assert(f.storage.getItem(fastKey('other','op_b')));assert.equal(f.offline.list('other').length,1);
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});
  assert.equal((await f.offline.compact('other',{force:true})).reason,'lock_unavailable');assert(f.storage.getItem(fastKey('other','op_b')));
  f.storage.setUnavailable(true);await assert.rejects(f.offline.addDurable('other',item('c')),e=>e.code==='local_fast_unavailable');assert(f.storage.getItem(fastKey('other','op_b')));assert.equal(f.offline.list('other').length,1);
 }finally{f.close();}
});

test('a stale tab removes or marks the first archived batch before receiving any broadcast',async()=>{
 const f=await fixture();try{
  const other=await f.load();await other.recoverLegacy('u','old-key');
  for(const id of ['remove','conflict','retry'])f.offline.add('u',item(id,{blocked:id==='retry'?'temporary':''}));
  await f.offline.compact('u',{force:true});assert.equal(other.list('u').length,0);
  await other.lock('u',()=>other.remove('u','op_remove',true));
  const third=await f.load();assert.equal(third.list('u').length,0);
  await third.lock('u',()=>third.mark('u','op_conflict','stale_version'));
  const fourth=await f.load();await fourth.lock('u',()=>fourth.retryBlocked('u'));
  const reloaded=await f.load();await reloaded.recoverLegacy('u','old-key');const rows=reloaded.list('u');
  assert.equal(rows.length,2);assert.equal(rows.find(x=>x.pinId==='conflict').conflict,true);assert.equal(rows.find(x=>x.pinId==='retry').blocked,'');
 }finally{f.close();}
});
test('a restarted or stale tab checks the archived 100-operation bound before saving',async()=>{
 const f=await fixture();try{
  const other=await f.load();await other.recoverLegacy('u','old-key');
  for(let i=0;i<100;i++)f.offline.add('u',item('p'+i));await f.offline.compact('u',{force:true});
  assert.equal(other.list('u').length,0);
  await assert.rejects(other.lock('u',()=>other.addDurable('u',item('overflow'))),/Hàng chờ đầy/);
  assert.equal(other.list('u').length,100);assert.equal(f.storage.getItem(fastKey('u','op_overflow')),null);
  const reloaded=await f.load();await assert.rejects(reloaded.lock('u',()=>reloaded.addDurable('u',item('overflow2'))),/Hàng chờ đầy/);
 }finally{f.close();}
});
test('first quota fallback activates the reserved marker even when all new localStorage writes fail',async()=>{
 const f=await fixture();try{
  const other=await f.load();await other.recoverLegacy('u','old-key');f.offline.add('u',item('a'));f.storage.setUnavailable(true);
  await f.offline.lock('u',()=>f.offline.addDurable('u',item('b')));
  assert.equal(other.list('u').length,0);
  await other.lock('u',()=>other.remove('u','op_a',true));
  const reloaded=await f.load();await reloaded.recoverLegacy('u','old-key');assert.deepEqual(reloaded.list('u').map(x=>x.pinId),['b']);
 }finally{f.close();}
});
test('an unknown archive cannot be created if even its small marker cannot be reserved',async()=>{
 const f=await fixture();try{
  f.storage.setItem(fastKey('u','op_old'),JSON.stringify(item('old')));f.storage.setUnavailable(true);
  const next=item('new');await assert.rejects(f.offline.lock('u',()=>f.offline.addDurable('u',next)),e=>e.code==='local_archive_marker_unavailable');
  assert.equal(f.idb.opens,0);assert.equal(f.offline.list('u').length,1);assert.equal(next.description,'Photo new');
 }finally{f.close();}
});
test('an archived dependent note prevents a stale tab from discarding its parent',async()=>{
 const f=await fixture();try{
  const other=await f.load();await other.recoverLegacy('u','old-key');
  f.offline.add('u',item('a',{photoOnly:true,before:'photo'}));f.offline.add('u',item('a',{operationId:'op_note',version:1,afterOperationId:'op_a'}));
  await f.offline.compact('u',{force:true});
  await assert.rejects(other.lock('u',()=>other.remove('u','op_a',true)),/ghi chú chờ gửi/);
  await other.lock('u',()=>other.remove('u','op_note',true));await other.lock('u',()=>other.remove('u','op_a',true));
  const reloaded=await f.load();await reloaded.recoverLegacy('u','old-key');assert.equal(reloaded.list('u').length,0);
 }finally{f.close();}
});
