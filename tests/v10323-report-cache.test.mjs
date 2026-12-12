import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {createPinCache,pinCacheRecord,PIN_CACHE_TTL} from '../internal_offline_pin_cache.mjs';

const now=1_760_000_000_000;
const selected={uid:'one',projectId:'project-a',drawingId:'drawing-a'};
const pin=(page=1,id='pin-'+page)=>({id,page,x:.2,y:.3,version:1,state:'open',description:'Confirmed note',hasBefore:true});
const record=(page=1,rows=[pin(page)],extra={})=>pinCacheRecord({...selected,page,rows,at:now,...extra});
const setup=()=>{const indexedDB=new IDBFactory();return {indexedDB,cache:createPinCache({indexedDB,clock:()=>now})};};
async function open(indexedDB,name='sitecam_internal_confirmed_pins_v102',store='pages',keyPath='key'){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore(store,{keyPath});
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function mutate(indexedDB,records,name,store='pages',keyPath='key'){
 const db=await open(indexedDB,name,store,keyPath);
 try{await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');for(const record of records)tx.objectStore(store).put(record);tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});}
 finally{db.close();}
}
async function raw(indexedDB,name,store='pages',keyPath='key'){
 const db=await open(indexedDB,name,store,keyPath);
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly'),req=tx.objectStore(store).getAll();let values;req.onsuccess=()=>{values=req.result;};tx.oncomplete=()=>resolve(values);tx.onabort=tx.onerror=()=>reject(tx.error);});}
 finally{db.close();}
}

test('loadDrawing returns only the requested account, project and drawing',async()=>{
 const {cache}=setup();
 for(const input of [
  {...selected,page:1,rows:[pin(1,'selected-1')]},
  {...selected,page:2,rows:[pin(2,'selected-2')]},
  {...selected,uid:'two',page:1,rows:[pin(1,'other-user')]},
  {...selected,projectId:'project-b',page:1,rows:[pin(1,'other-project')]},
  {...selected,drawingId:'drawing-b',page:1,rows:[pin(1,'other-drawing')]}
 ])assert.equal(await cache.save({...input,at:now}),true);
 const rows=await cache.loadDrawing(selected);
 assert.deepEqual(rows.map(r=>[r.page,r.rows[0].id]),[[1,'selected-1'],[2,'selected-2']]);
 assert.deepEqual((await cache.loadDrawing({...selected,uid:'two'})).map(r=>r.rows[0].id),['other-user']);
 assert.deepEqual(await cache.loadDrawing({...selected,uid:'unknown'}),[]);
});

test('cached pages beyond page 30 are included in numeric page order',async()=>{
 const {cache}=setup();
 for(const page of [100,2,31,30,1])await cache.save({...selected,page,rows:[pin(page)],at:now});
 const result=await cache.loadDrawing(selected);
 assert.deepEqual(result.map(r=>r.page),[1,2,30,31,100]);
 assert(result.every(r=>r.at===now));
});

test('an empty confirmed page is retained so report completeness can distinguish it from missing data',async()=>{
 const {cache}=setup();await cache.save({...selected,page:17,rows:[],at:now});
 assert.deepEqual(await cache.loadDrawing(selected),[{page:17,rows:[],at:now}]);
});

test('expired and future records are omitted without changing the stored cache',async()=>{
 const {indexedDB,cache}=setup();
 const records=[record(1,undefined,{at:now-1}),record(2,undefined,{at:now-PIN_CACHE_TTL}),record(3,undefined,{at:now+1})];
 await mutate(indexedDB,records);const before=await raw(indexedDB);
 assert.deepEqual((await cache.loadDrawing(selected)).map(r=>r.page),[1]);
 assert.deepEqual(await raw(indexedDB),before);
});

test('corrupt JSON, byte counts, geometry and duplicate pins cannot appear in a report source',async()=>{
 const {indexedDB,cache}=setup();
 const corruptJson={...record(2),json:'not-json'};
 const badBytes={...record(3),bytes:0};
 const invalidRows=(page,rows)=>{const value=record(page),json=JSON.stringify(rows);return {...value,json,bytes:json.length*2};};
 const badCoordinates=invalidRows(4,[{...pin(4),x:-.1}]);
 const wrongPage=invalidRows(5,[pin(6)]);
 const duplicate=invalidRows(6,[pin(6),pin(6)]);
 const wrongTimestamp={...record(7),at:'invalid'};
 await mutate(indexedDB,[record(1),corruptJson,badBytes,badCoordinates,wrongPage,duplicate,wrongTimestamp]);
 assert.deepEqual((await cache.loadDrawing(selected)).map(r=>r.page),[1]);
});

test('mutating returned pins, arrays or metadata never changes confirmed storage',async()=>{
 const {indexedDB,cache}=setup();await cache.save({...selected,page:1,rows:[pin(1)],at:now});
 const before=await raw(indexedDB),first=await cache.loadDrawing(selected);
 first[0].at=0;first[0].page=99;first[0].rows[0].description='Edited report copy';first[0].rows[0].x=.9;first[0].rows.push(pin(1,'injected'));first.push({page:2,rows:[],at:now});
 assert.deepEqual(await cache.loadDrawing(selected),[{page:1,rows:[pin(1)],at:now}]);
 assert.deepEqual(await raw(indexedDB),before);
});

test('loadDrawing never merges outbox records or changes local unsynced operations',async()=>{
 const {indexedDB,cache}=setup();
 const pending={operationId:'queued-one',owner:selected.uid,projectId:selected.projectId,drawingId:selected.drawingId,pinId:'pending-pin',page:1,version:0,before:'data:image/jpeg;base64,/9j/2Q==',description:'Local unsynced note'};
 await mutate(indexedDB,[pending],'sitecam_v8_outbox','outbox','operationId');
 const queueBefore=await raw(indexedDB,'sitecam_v8_outbox','outbox','operationId');
 await cache.save({...selected,page:1,rows:[pin(1)],at:now});
 const invalidPending=record(2),json=JSON.stringify([{...pin(2,'forged-pending'),pending:true}]);
 await mutate(indexedDB,[{...invalidPending,json,bytes:json.length*2}]);
 assert.deepEqual(await cache.loadDrawing(selected),[{page:1,rows:[pin(1)],at:now}]);
 assert.deepEqual(await raw(indexedDB,'sitecam_v8_outbox','outbox','operationId'),queueBefore);
});

test('invalid drawing scope is rejected before accessing the cache',async()=>{
 let opened=0;const cache=createPinCache({indexedDB:{open(){opened++;throw Error('unexpected');}}});
 for(const change of [{uid:''},{uid:null},{projectId:''},{drawingId:''},{drawingId:'x'.repeat(257)}])await assert.rejects(cache.loadDrawing({...selected,...change}),/invalid_pin_cache_scope/);
 assert.equal(opened,0);
});
