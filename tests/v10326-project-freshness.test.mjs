import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectFreshness,PROJECT_FRESHNESS_PREFIX} from '../internal_offline_freshness.mjs';
import {projectDrawingSignature,summarizeProjectInventory} from '../internal_offline_project.mjs';

const NOW=Date.parse('2026-12-12T13:00:00Z'),TTL=8*3600000;
const scope={uid:'user-1',projectId:'project-1'};
const key=({uid,projectId})=>PROJECT_FRESHNESS_PREFIX+JSON.stringify([uid,projectId]);
const empty={known:true,token:'',at:null,reason:null};
const unknown={known:false,token:null,at:null,reason:null};
function memoryStorage(){
 const values=new Map();
 return {get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),entries:()=>[...values]};
}
function helper(storage=memoryStorage(),prefix='token'){
 let sequence=0;
 return {storage,api:createProjectFreshness({storage,clock:()=>NOW,token:()=>prefix+'-'+(++sequence)})};
}
const marker=(change={})=>({v:1,...scope,token:'saved-token',at:NOW,reason:'write',...change});

// Complete cached data is held constant: freshness can withhold the green
// state without pretending that any PDF/page/photo was removed from the device.
function inventoryFixture(){
 const catalog=[{id:'drawing-1',name:'Bản vẽ A',size:100},{id:'drawing-2',name:'Bản vẽ B',size:200}];
 const pinInventory=[],photoInventory=[];
 for(const d of catalog)for(let page=1;page<=2;page++){
  const id='pin-'+page,target={id,version:1,page,hasBefore:true,hasAfter:false,legacyImported:false};
  pinInventory.push({...scope,drawingId:d.id,page,at:NOW,expiresAt:NOW+TTL,prepared:true,count:1,bytes:100,signature:JSON.stringify([[id,1,false]]),targets:[target]});
  photoInventory.push({...scope,drawingId:d.id,pinId:id,version:1,at:NOW,expiresAt:NOW+TTL,prepared:true,bytes:100,hasBefore:true,hasAfter:false,hasLegacy:false});
 }
 const snapshot={v:1,...scope,catalogSignature:projectDrawingSignature(catalog),startedAt:NOW,checkedAt:NOW,sharedReady:true,expiresAt:NOW+TTL,cancelled:false,failed:0,errors:[],complete:true,percent:100,stage:'complete',drawingId:null,page:null,pinId:null,counts:{drawings:2,drawingsReady:2,pages:4,pagesReady:4,media:4,mediaReady:4},drawings:catalog.map(d=>({id:d.id,size:d.size,pages:2,pagesReady:2,mediaTotal:2,mediaReady:2,pdfReady:true,grantReady:true,expiresAt:NOW+TTL,failed:0,complete:true}))};
 return {scope,catalog,manifest:{v:1,...scope,name:'Công trình',directory:{version:1,contractors:['A'],engineers:['B']},directoryAt:NOW,updatedAt:NOW,catalog,snapshot,verified:true},pinInventory,photoInventory,pdfDrawingIds:catalog.map(d=>d.id),grants:catalog.map(d=>({drawingId:d.id,size:d.size,state:'valid',expiresAt:NOW+TTL})),shellReady:true,resumeDrawingId:catalog[0].id,currentPageStale:false,directoryReady:true,storageError:false,now:NOW};
}

test('a missing marker is a known empty token and reads never write storage',()=>{
 const {api,storage}=helper();storage.setItem('unrelated','keep');const before=storage.entries();
 assert.deepEqual(api.read(scope),empty);assert.deepEqual(storage.entries(),before);assert(Object.isFrozen(api.read(scope)));assert(Object.isFrozen(api));
});

test('every allowed change gets a new persisted token even at the same time',()=>{
 const {api,storage}=helper(),tokens=new Set();
 for(const reason of ['write','pins','catalog','directory']){
  const saved=api.invalidate(scope,reason);tokens.add(saved.token);
  assert.deepEqual(saved,{known:true,token:'token-'+tokens.size,at:NOW,reason});
  assert.deepEqual(api.read(scope),saved);assert.equal(JSON.parse(storage.getItem(key(scope))).reason,reason);
 }
 assert.equal(tokens.size,4);assert.equal(storage.length,1);
});

test('the durable marker stores only its exact scope, token, timestamp and reason',()=>{
 const {api,storage}=helper();
 api.invalidate({...scope,pin:{description:'private note'},before:'data:image/jpeg;base64,YQ==',queue:['operation']},'write');
 const raw=storage.getItem(key(scope)),saved=JSON.parse(raw);
 assert.deepEqual(Object.keys(saved).sort(),['at','projectId','reason','token','uid','v']);
 assert(!raw.includes('private note'));assert(!raw.includes('data:image'));assert(!raw.includes('operation'));
});

test('markers isolate account/project pairs including ambiguous textual prefixes',()=>{
 const {api,storage}=helper(),scopes=[scope,{uid:'user-1',projectId:'project-2'},{uid:'user-2',projectId:'project-1'},{uid:'user-1:project',projectId:'1'},{uid:'user-1',projectId:'project:1'}];
 const saved=scopes.map((s,i)=>api.invalidate(s,['write','pins','catalog','directory'][i%4]));
 scopes.forEach((s,i)=>assert.deepEqual(api.read(s),saved[i]));assert.equal(storage.length,scopes.length);
 assert.deepEqual(api.read({uid:'user-3',projectId:'project-1'}),empty);
});

test('malformed, future and foreign-scope markers fail closed without changing storage',()=>{
 const cases=['not-json','null','[]',JSON.stringify(marker({v:2})),JSON.stringify(marker({uid:'other'})),JSON.stringify(marker({projectId:'other'})),JSON.stringify(marker({token:''})),JSON.stringify(marker({token:'bad token'})),JSON.stringify(marker({token:'a'.repeat(181)})),JSON.stringify(marker({at:-1})),JSON.stringify(marker({at:NOW+1})),JSON.stringify(marker({at:null})),JSON.stringify(marker({reason:'arbitrary text'})),JSON.stringify(marker({pins:[]})),' '.repeat(4097)];
 for(const raw of cases){const {api,storage}=helper();storage.setItem(key(scope),raw);assert.deepEqual(api.read(scope),unknown,raw.slice(0,100));assert.equal(storage.getItem(key(scope)),raw);assert.deepEqual(api.read({uid:scope.uid,projectId:'other'}),empty);}
});

test('markers do not expire just because an old prepared package has expired',()=>{
 const {storage}=helper();storage.setItem(key(scope),JSON.stringify(marker({at:NOW-TTL*3})));
 const api=createProjectFreshness({storage,clock:()=>NOW});
 assert.deepEqual(api.read(scope),{known:true,token:'saved-token',at:NOW-TTL*3,reason:'write'});
});

test('missing or unreadable storage returns unknown rather than legacy readiness',()=>{
 assert.deepEqual(createProjectFreshness({storage:null}).read(scope),unknown);
 const {api,storage}=helper();storage.getItem=()=>{throw new DOMException('Denied','SecurityError');};
 assert.deepEqual(api.read(scope),unknown);
});

test('a failed write poisons only that scope until a confirmed retry succeeds',()=>{
 const {api,storage}=helper(),original=storage.setItem;
 storage.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};
 assert.throws(()=>api.invalidate(scope,'write'),{name:'QuotaExceededError'});
 storage.setItem=original;assert.deepEqual(api.read(scope),unknown);
 assert.deepEqual(api.read({...scope,projectId:'other'}),empty);
 const recovered=api.invalidate(scope,'write');assert.equal(recovered.known,true);assert.deepEqual(api.read(scope),recovered);
});

test('failed invalidation cannot fall back to an old valid token in the same session',()=>{
 const {api,storage}=helper(),old=api.invalidate(scope,'pins');
 storage.setItem=()=>{throw Error('blocked');};
 assert.throws(()=>api.invalidate(scope,'write'),/blocked/);
 assert.equal(JSON.parse(storage.getItem(key(scope))).token,old.token);assert.deepEqual(api.read(scope),unknown);
});

test('silent writes and competing readback tokens are never confirmed',()=>{
 for(const competing of [false,true]){
  const {api,storage}=helper(),write=storage.setItem;
  storage.setItem=(k)=>{if(competing)write(k,JSON.stringify(marker({token:'another-tab'})));};
  assert.throws(()=>api.invalidate(scope,'write'),{code:'project_freshness_write_unconfirmed'});assert.deepEqual(api.read(scope),unknown);
 }
});

test('a failed readback remains unknown even when the marker was actually written',()=>{
 const {api,storage}=helper(),write=storage.setItem,read=storage.getItem;
 storage.setItem=(k,v)=>{write(k,v);storage.getItem=()=>{throw Error('read denied');};};
 assert.throws(()=>api.invalidate(scope,'catalog'),/read denied/);storage.getItem=read;
 assert.deepEqual(api.read(scope),unknown);
 const other=helper(storage,'other').api;assert.equal(other.read(scope).known,true);assert.notEqual(other.read(scope).token,'');
});

test('invalid reasons, clock values and token sources fail closed before a write',()=>{
 const cases=[{reason:'photo'},{clock:()=>-1},{clock:()=>NaN},{token:()=>''},{token:()=>null},{token:()=>{throw Error('entropy unavailable');}}];
 for(const options of cases){const storage=memoryStorage(),api=createProjectFreshness({storage,clock:()=>NOW,token:()=> 'valid-token',...options});assert.throws(()=>api.invalidate(scope,options.reason||'write'));assert.equal(storage.length,0);assert.deepEqual(api.read(scope),unknown);}
});

test('a reused token is rejected instead of allowing an old package to pass',()=>{
 const storage=memoryStorage(),api=createProjectFreshness({storage,clock:()=>NOW,token:()=> 'same-token'});
 api.invalidate(scope,'pins');assert.throws(()=>api.invalidate(scope,'write'),{code:'project_freshness_token_reused'});assert.deepEqual(api.read(scope),unknown);
});

test('a clock moving backwards during commit cannot confirm the marker',()=>{
 let calls=0;const storage=memoryStorage(),api=createProjectFreshness({storage,clock:()=>++calls===1?NOW:NOW-1,token:()=> 'time-token'});
 assert.throws(()=>api.invalidate(scope,'write'),{code:'invalid_project_freshness_clock'});assert.deepEqual(api.read(scope),unknown);
});

test('invalid scope inputs never touch storage or another account',()=>{
 const {api,storage}=helper();
 for(const invalid of [null,{}, {...scope,uid:''},{...scope,projectId:''},{...scope,uid:'bad\nuser'},{...scope,projectId:'p'.repeat(257)}]){
  assert.throws(()=>api.read(invalid),{code:'invalid_project_freshness_scope'});assert.throws(()=>api.invalidate(invalid,'write'),{code:'invalid_project_freshness_scope'});
 }
 assert.equal(storage.length,0);
});

test('project/account teardown clears only matching freshness markers',()=>{
 const {api,storage}=helper(),otherProject={...scope,projectId:'project-2'},otherUser={...scope,uid:'user-2'};
 api.invalidate(scope,'write');api.invalidate(otherProject,'pins');const keep=api.invalidate(otherUser,'catalog');
 storage.setItem('sitecam:offline-grant:v1:keep','grant');storage.setItem('sitecam_v9_fast_outbox:keep','queue');
 assert.equal(api.clear(scope.uid,scope.projectId),true);assert.deepEqual(api.read(scope),empty);assert.equal(api.read(otherProject).reason,'pins');
 assert.equal(api.clear(scope.uid),true);assert.deepEqual(api.read(otherProject),empty);assert.deepEqual(api.read(otherUser),keep);
 assert.equal(storage.getItem('sitecam:offline-grant:v1:keep'),'grant');assert.equal(storage.getItem('sitecam_v9_fast_outbox:keep'),'queue');
});

test('an unconfirmed teardown clear is unknown and a confirmed retry recovers it',()=>{
 const {api,storage}=helper();api.invalidate(scope,'write');const remove=storage.removeItem;storage.removeItem=()=>{};
 assert.throws(()=>api.clear(scope.uid,scope.projectId),{code:'project_freshness_clear_unconfirmed'});assert.deepEqual(api.read(scope),unknown);
 storage.removeItem=remove;api.clear(scope.uid);assert.deepEqual(api.read(scope),empty);
});

test('legacy packages pass only with a known empty marker',()=>{
 const input=inventoryFixture(),{api}=helper();
 assert.equal(summarizeProjectInventory(input).ready,true);
 assert.equal(summarizeProjectInventory({...input,freshness:api.read(scope)}).ready,true);
 api.invalidate(scope,'write');const stale=summarizeProjectInventory({...input,freshness:api.read(scope)});
 assert.equal(stale.ready,false);assert.equal(stale.state,'partial');assert.equal(stale.percent,null);assert(stale.missing.includes('updates'));
 assert.deepEqual(stale.counts,summarizeProjectInventory(input).counts);
});

test('another tab invalidating during preparation defeats a stale final manifest token',()=>{
 const storage=memoryStorage(),a=helper(storage,'tab-a').api,b=helper(storage,'tab-b').api,input=inventoryFixture();
 a.invalidate(scope,'pins');const captured=a.read(scope);input.manifest.freshnessToken=captured.token;
 assert.equal(summarizeProjectInventory({...input,freshness:a.read(scope)}).ready,true);
 const changed=b.invalidate(scope,'write');assert.notEqual(changed.token,captured.token);
 // A writes its old capture after B has invalidated; the marker is not cleared.
 const staleFinal=structuredClone(input);const summary=summarizeProjectInventory({...staleFinal,freshness:a.read(scope)});
 assert.equal(summary.ready,false);assert(summary.missing.includes('updates'));assert.equal(a.read(scope).token,changed.token);
 const freshRun=structuredClone(input);freshRun.manifest.freshnessToken=changed.token;
 assert.equal(summarizeProjectInventory({...freshRun,freshness:a.read(scope)}).ready,true);
 assert.equal(storage.length,1);assert.deepEqual(summary.counts,summarizeProjectInventory({...freshRun,freshness:a.read(scope)}).counts);
});

test('unknown freshness or malformed captured tokens never show green or drop cache counts',()=>{
 const input=inventoryFixture(),baseline=summarizeProjectInventory(input);
 for(const freshness of [unknown,null,{}, {known:true,token:null},{known:true,token:'bad token'},{known:true,token:'a'.repeat(181)}]){
  const r=summarizeProjectInventory({...input,freshness});assert.equal(r.ready,false);assert.equal(r.state,'unknown');assert.equal(r.percent,null);assert(r.missing.includes('updates'));assert.deepEqual(r.counts,baseline.counts);
 }
 for(const freshnessToken of [42,{},'bad token']){
  const r=summarizeProjectInventory({...input,manifest:{...input.manifest,freshnessToken},freshness:empty});assert.equal(r.state,'unknown');assert.equal(r.ready,false);assert(r.missing.includes('updates'));
 }
});

test('a failed invalidation keeps a matching old manifest unknown until confirmed retry',()=>{
 const {api,storage}=helper(),input=inventoryFixture(),first=api.invalidate(scope,'write');input.manifest.freshnessToken=first.token;
 const write=storage.setItem;storage.setItem=()=>{throw Error('full');};assert.throws(()=>api.invalidate(scope,'pins'));
 const failed=summarizeProjectInventory({...input,freshness:api.read(scope)});assert.equal(failed.state,'unknown');assert.equal(failed.ready,false);
 storage.setItem=write;const retry=api.invalidate(scope,'pins');
 assert.equal(summarizeProjectInventory({...input,freshness:api.read(scope)}).ready,false);
 input.manifest.freshnessToken=retry.token;assert.equal(summarizeProjectInventory({...input,freshness:api.read(scope)}).ready,true);
});

test('unknown freshness remains unknown even if another cached requirement has expired',()=>{
 const input=inventoryFixture();input.manifest.directoryAt=NOW-TTL;
 const r=summarizeProjectInventory({...input,freshness:unknown});
 assert.equal(r.ready,false);assert.equal(r.state,'unknown');assert(r.missing.includes('updates'));assert(r.missing.includes('directory'));
});
