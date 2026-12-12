import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {createPinCache,pinCacheRecord,PIN_CACHE_TTL,PIN_CACHE_BYTES} from '../internal_offline_pin_cache.mjs';
import {createPhotoCache,photoRecord} from '../internal_offline_photo_cache.mjs';

const now=1_760_000_000_000;
const pageScope={uid:'one',projectId:'project-a',drawingId:'drawing-a',page:1};
const photoScope={uid:'one',projectId:'project-a',drawingId:'drawing-a',pinId:'pin-one',version:1};
const jpeg='data:image/jpeg;base64,/9j/2Q==';
const pin=(page=1,id='pin-'+page,version=1)=>({id,page,x:.2,y:.3,version,state:'open',description:'Confirmed note',hasBefore:true});
const record=(extra={})=>({...pageScope,rows:[pin()],at:now,...extra});
const keys=scope=>Object.values(scope);
function setup(){let time=now;const indexedDB=new IDBFactory();return {indexedDB,pins:createPinCache({indexedDB,clock:()=>time}),photos:createPhotoCache({indexedDB,clock:()=>time}),setTime:v=>time=v};}
async function rawDb(indexedDB,name,version){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,version);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function writeRaw(indexedDB,name,store,fn){const db=await rawDb(indexedDB,name);try{return await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');fn(tx.objectStore(store));tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function seedVersionOne(indexedDB,name,store,records){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore(store,{keyPath:'key'});r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,t=db.transaction(store,'readwrite');for(const record of records)t.objectStore(store).put(record);t.oncomplete=()=>{db.close();resolve();};t.onerror=t.onabort=()=>{db.close();reject(t.error);};};});}

// This wrapper observes read APIs rather than matching the implementation text.
function instrumentedFactory(){
 const factory=new IDBFactory(),calls=[],fail={store:null};
 const indexedDB={open(...args){const r=factory.open(...args);r.addEventListener('success',()=>{
  const db=r.result,transaction=db.transaction.bind(db);
  db.transaction=(...args)=>{
   calls.push({kind:'transaction',stores:args[0],mode:args[1]||'readonly'});
   const tx=transaction(...args),objectStore=tx.objectStore.bind(tx);
   tx.objectStore=(name)=>{
    const s=objectStore(name);
    for(const method of ['get','getAll','getAllKeys','getKey','openCursor','openKeyCursor']){const original=s[method].bind(s);s[method]=(...a)=>{calls.push({kind:'read',store:name,method,args:a});return original(...a);};}
    const put=s.put.bind(s);s.put=(...a)=>{if(fail.store===name)throw new DOMException('Simulated full device','QuotaExceededError');return put(...a);};
    const index=s.index.bind(s);s.index=(n)=>{const i=index(n),getAll=i.getAll.bind(i);i.getAll=(...a)=>{calls.push({kind:'index',store:name,index:n,method:'getAll',args:a});return getAll(...a);};return i;};
    return s;
   };
   return tx;
  };
 });return r;}};
 return {indexedDB,calls,fail};
}

test('prepared project keeps all sixty-four pages across drawings beyond the transient thirty-page cap',async()=>{
 const {pins}=setup();
 for(let n=1;n<=64;n++)assert.equal(await pins.savePrepared(record({drawingId:n<=32?'drawing-a':'drawing-b',page:n,rows:[pin(n)]})),true);
 assert.equal((await pins.loadDrawing(pageScope)).length,32);
 assert.equal((await pins.loadDrawing({...pageScope,drawingId:'drawing-b'})).length,32);
 assert.equal((await pins.inventory(pageScope)).length,32);
 assert.equal((await pins.inventory({uid:'one',projectId:'project-a'})).length,64);
 assert.deepEqual(await pins.load({...pageScope,page:1}),[pin(1)]);
 assert.deepEqual(await pins.load({...pageScope,drawingId:'drawing-b',page:64}),[pin(64)]);
});

test('prepared photos exceed twenty-four pins and ordinary cache churn cannot evict any prepared record',async()=>{
 const {pins,photos}=setup();
 for(let n=1;n<=48;n++){
  await pins.savePrepared(record({page:n,rows:[pin(n)]}));
  await photos.savePrepared({...photoScope,pinId:'prepared-'+n},{before:jpeg,after:jpeg});
 }
 for(let n=1;n<=70;n++){
  await pins.save(record({drawingId:'incidental',page:n,rows:[pin(n)],at:now+0}));
  await photos.save({...photoScope,drawingId:'incidental',pinId:'transient-'+n},{before:jpeg});
 }
 assert.equal((await pins.loadDrawing(pageScope)).length,48);
 assert.equal((await pins.loadDrawing({...pageScope,drawingId:'incidental'})).length,30);
 assert.equal((await photos.inventory(photoScope)).length,48);
 assert.equal((await photos.inventory({...photoScope,drawingId:'incidental'})).length,24);
 for(const n of [1,24,48])assert.deepEqual(await photos.load({...photoScope,pinId:'prepared-'+n}),{before:jpeg,after:jpeg});
 assert.equal(await photos.load({...photoScope,drawingId:'incidental',pinId:'transient-1'}),null);
});

test('prepared pin pages support more than two hundred pins while retaining the per-page byte bound',async()=>{
 const {pins}=setup(),rows=Array.from({length:450},(_,i)=>pin(1,'p-'+i));
 await assert.rejects(pins.save(record({rows})),/invalid_pin_cache_rows/);
 assert.equal(await pins.savePrepared(record({rows})),true);
 assert.equal((await pins.load(pageScope)).length,450);
 const metadata=await pins.inspectMetadata(pageScope);
 assert.equal(metadata.count,450);assert.equal(metadata.targets.length,450);assert.equal(metadata.prepared,true);
 await assert.rejects(pins.savePrepared(record({rows:[{...pin(),description:'x'.repeat(PIN_CACHE_BYTES)}]})),/pin_cache_limit/);
 assert.equal((await pins.load(pageScope)).length,450,'oversized replacement must not erase the already saved page');
});

test('ordinary updates preserve prepared protection and older timestamps cannot overwrite canonical records',async()=>{
 const {pins,photos,setTime}=setup();
 await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});setTime(now+100);
 await pins.save(record({rows:[{...pin(),description:'Newer note'}],at:now+100}));
 await photos.save(photoScope,{after:jpeg},now+100);
 assert.equal((await pins.inspectMetadata(pageScope)).prepared,true);
 assert.equal((await photos.inspectMetadata(photoScope)).prepared,true);
 assert.equal(await pins.savePrepared(record()),false);
 assert.equal(await photos.savePrepared(photoScope,{before:jpeg},now),false);
 assert.equal((await pins.load(pageScope))[0].description,'Newer note');
 assert.deepEqual(await photos.inspect(photoScope),{media:{after:jpeg},expiresAt:now+100+PIN_CACHE_TTL});
});

test('prepared data and inventory remain exact to account, project, drawing and photo version',async()=>{
 const {pins,photos}=setup();
 await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});
 for(const change of [{uid:'two'},{projectId:'project-b'},{drawingId:'drawing-b'}]){
  assert.equal(await pins.load({...pageScope,...change}),null);
  assert.deepEqual(await pins.inventory({...pageScope,...change}),[]);
  assert.equal(await photos.inspect({...photoScope,...change}),null);
  assert.deepEqual(await photos.inventory({...photoScope,...change}),[]);
 }
 assert.equal(await photos.inspect({...photoScope,version:2}),null);
 assert.equal(await photos.inspectMetadata({...photoScope,version:2}),null);
});

test('metadata inventory returns exact matching targets and legacy flags without image data',async()=>{
 const {pins,photos}=setup(),rows=[pin(1,'before'),{...pin(1,'after'),hasBefore:false,hasAfter:true},{...pin(1,'legacy'),hasBefore:false,legacyImported:true},{...pin(1,'deleted'),deleted:true},{...pin(1,'note'),hasBefore:false}];
 await pins.savePrepared(record({rows}));
 await photos.savePrepared({...photoScope,pinId:'legacy'},{legacy:{contractor:'Nhà thầu A'}});
 await photos.savePrepared({...photoScope,pinId:'before'},{before:jpeg});
 const pages=await pins.inventory(pageScope),media=await photos.inventory(photoScope);
 assert.deepEqual(pages[0].targets.map(x=>x.id),['before','after','legacy']);
 assert.equal(pages[0].signature,JSON.stringify(rows.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>a[0].localeCompare(b[0]))));
 assert.equal(media.find(x=>x.pinId==='legacy').hasLegacy,true);
 assert.equal(media.find(x=>x.pinId==='legacy').hasBefore,false);
 assert.equal(media.find(x=>x.pinId==='before').hasBefore,true);
 assert.equal(media[0].expiresAt,now+PIN_CACHE_TTL);
 assert.equal(JSON.stringify(media).includes('data:image'),false);
 assert.equal(JSON.stringify(media).includes('Nhà thầu A'),false);
});

test('inventory and transient eviction read bounded metadata rather than project photo bodies',async()=>{
 const {indexedDB,calls}=instrumentedFactory(),photos=createPhotoCache({indexedDB,clock:()=>now});
 for(let n=1;n<=60;n++)await photos.savePrepared({...photoScope,pinId:'p'+n},{before:jpeg});
 calls.length=0;
 assert.equal((await photos.inventory({uid:'one',projectId:'project-a'})).length,60);
 assert.equal(calls.filter(x=>x.kind==='transaction').length,1);
 assert(calls.filter(x=>x.store==='photos').every(x=>x.method==='getKey'));
 assert.deepEqual(calls.filter(x=>x.kind==='index').map(x=>[x.index,x.args[0]]),[['project',['one','project-a']]]);
 calls.length=0;await photos.save({...photoScope,pinId:'new-transient'},{before:jpeg});
 assert(calls.filter(x=>x.store==='photos'&&x.kind==='read').every(x=>x.method==='get'));
 assert.deepEqual(calls.filter(x=>x.kind==='index').map(x=>[x.index,x.args[0]]),[['bucket','transient']]);
});

test('orphaned metadata cannot make project inventory or an exact metadata check report a missing body as ready',async()=>{
 const {indexedDB,pins,photos}=setup();await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});
 await writeRaw(indexedDB,'sitecam_internal_confirmed_pins_v102','pages',s=>s.delete(keys(pageScope)));
 await writeRaw(indexedDB,'sitecam_confirmed_photos_v102','photos',s=>s.delete(keys(photoScope)));
 assert.equal(await pins.inspectMetadata(pageScope),null);assert.deepEqual(await pins.inventory(pageScope),[]);
 assert.equal(await photos.inspectMetadata(photoScope),null);assert.deepEqual(await photos.inventory(photoScope),[]);
});

test('eight-hour expiry is exact and checking it never removes or renews protected data',async()=>{
 const {pins,photos,setTime}=setup();await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});
 setTime(now+PIN_CACHE_TTL-1);assert.equal((await pins.inventory(pageScope)).length,1);assert.equal((await photos.inventory(photoScope)).length,1);
 setTime(now+PIN_CACHE_TTL);assert.equal(await pins.load(pageScope),null);assert.equal(await photos.inspect(photoScope),null);assert.deepEqual(await pins.inventory(pageScope),[]);assert.deepEqual(await photos.inventory(photoScope),[]);
 setTime(now-1);assert.equal(await pins.inspectMetadata(pageScope),null);assert.equal(await photos.inspectMetadata(photoScope),null);
 setTime(now);assert.deepEqual(await pins.load(pageScope),[pin()]);assert.deepEqual(await photos.load(photoScope),{before:jpeg});
});

test('version-one caches upgrade without losing valid pages, photos or existing timestamps',async()=>{
 const indexedDB=new IDBFactory();
 await seedVersionOne(indexedDB,'sitecam_internal_confirmed_pins_v102','pages',[pinCacheRecord(record())]);
 await seedVersionOne(indexedDB,'sitecam_confirmed_photos_v102','photos',[photoRecord(photoScope,{before:jpeg},now)]);
 const pins=createPinCache({indexedDB,clock:()=>now}),photos=createPhotoCache({indexedDB,clock:()=>now});
 assert.deepEqual(await pins.load(pageScope),[pin()]);assert.deepEqual(await photos.load(photoScope),{before:jpeg});
 assert.equal((await pins.inventory(pageScope))[0].at,now);assert.equal((await photos.inventory(photoScope))[0].at,now);
 assert.equal((await pins.inventory(pageScope))[0].prepared,false);
 await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});
 assert.equal((await pins.inventory(pageScope))[0].prepared,true);assert.equal((await photos.inventory(photoScope))[0].prepared,true);
});

test('quota failure rolls back data and metadata together and preserves existing prepared records',async()=>{
 for(const kind of ['pins','photos']){
  const {indexedDB,fail}=instrumentedFactory(),pins=createPinCache({indexedDB,clock:()=>now}),photos=createPhotoCache({indexedDB,clock:()=>now});
  await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});
  fail.store='meta';
  if(kind==='pins')await assert.rejects(pins.savePrepared(record({rows:[{...pin(),description:'Attempted replacement'}]})),e=>e.name==='QuotaExceededError');
  else await assert.rejects(photos.savePrepared(photoScope,{after:jpeg}),e=>e.name==='QuotaExceededError');
  fail.store=null;
  assert.deepEqual(await pins.load(pageScope),[pin()]);assert.deepEqual(await photos.load(photoScope),{before:jpeg});
  assert.equal((await pins.inventory(pageScope))[0].count,1);assert.equal((await photos.inventory(photoScope))[0].hasBefore,true);assert.equal((await photos.inventory(photoScope))[0].hasAfter,false);
 }
});

test('removing one project purges both caches and metadata while retaining other projects and accounts',async()=>{
 const {pins,photos}=setup();
 for(const extra of [{},{projectId:'project-b'},{uid:'two'}]){await pins.savePrepared(record(extra));await photos.savePrepared({...photoScope,...extra},{before:jpeg});}
 await pins.removeUser('one','project-a');await photos.removeUser('one','project-a');
 assert.equal(await pins.load(pageScope),null);assert.equal(await photos.load(photoScope),null);
 assert.deepEqual(await pins.inventory(pageScope),[]);assert.deepEqual(await photos.inventory(photoScope),[]);
 for(const extra of [{projectId:'project-b'},{uid:'two'}]){assert.equal((await pins.inventory({...pageScope,...extra})).length,1);assert.equal((await photos.inventory({...photoScope,...extra})).length,1);}
 await pins.removeUser('one');await photos.removeUser('one');
 assert.deepEqual(await pins.inventory({...pageScope,projectId:'project-b'}),[]);assert.deepEqual(await photos.inventory({...photoScope,projectId:'project-b'}),[]);
 assert.equal((await pins.inventory({...pageScope,uid:'two'})).length,1);
 assert.equal((await photos.inventory({...photoScope,uid:'two'})).length,1);
});


test('prepared project byte totals exceed both incidental budgets without evicting an earlier drawing',async()=>{
 const {pins,photos}=setup();
 const note='N'.repeat(600000),largeJpeg='data:image/jpeg;base64,'+'A'.repeat(2*1024*1024);
 for(let n=1;n<=5;n++)await pins.savePrepared(record({page:n,rows:[{...pin(n),description:note}]}));
 for(let n=1;n<=7;n++)await photos.savePrepared({...photoScope,pinId:'large-'+n},{before:largeJpeg});
 const pages=await pins.inventory(pageScope),media=await photos.inventory(photoScope);
 assert(pages.reduce((n,x)=>n+x.bytes,0)>PIN_CACHE_BYTES);
 assert(media.reduce((n,x)=>n+x.bytes,0)>24*1024*1024);
 assert.equal((await pins.load({...pageScope,page:1}))[0].description.length,note.length);
 assert.equal((await photos.load({...photoScope,pinId:'large-1'})).before.length,largeJpeg.length);
});

test('invalid metadata-inventory scopes fail before opening any database',async()=>{
 let opens=0;const indexedDB={open(){opens++;throw Error('unexpected open');}},pins=createPinCache({indexedDB}),photos=createPhotoCache({indexedDB});
 for(const change of [{uid:''},{projectId:null},{drawingId:null},{drawingId:''}]){
  await assert.rejects(pins.inventory({...pageScope,...change}),/invalid_pin_cache_scope/);
  await assert.rejects(photos.inventory({...photoScope,...change}),/invalid_photo_scope/);
 }
 assert.equal(opens,0);
});

test('explicit expiration pruning removes only expired/future records in one exact project',async()=>{
 const {pins,photos,setTime}=setup();
 const entries=[{page:1,pinId:'expired',at:now},{page:2,pinId:'valid',at:now+1000},{page:3,pinId:'future',at:now+PIN_CACHE_TTL+1000},{page:4,pinId:'other-project',at:now,projectId:'project-b'},{page:5,pinId:'other-user',at:now,uid:'two'}];
 for(const e of entries){setTime(e.at);const {page,pinId,at,...other}=e;await pins.savePrepared(record({...other,page,rows:[pin(page)],at}));await photos.savePrepared({...photoScope,...other,pinId},{before:jpeg},at);}
 setTime(now+PIN_CACHE_TTL);
 const p=await pins.pruneExpired(pageScope),m=await photos.pruneExpired(photoScope);
 assert.equal(p.removed,2);assert.equal(m.removed,2);assert(p.bytes>0);assert(m.bytes>0);
 assert.equal((await pins.inventory(pageScope)).length,1);assert.equal((await photos.inventory(photoScope)).length,1);
 assert.equal((await pins.inspectMetadata({...pageScope,page:2})).prepared,true);
 setTime(now);
 assert.equal(await pins.load(pageScope),null);assert.equal(await photos.load({...photoScope,pinId:'expired'}),null);
 assert.deepEqual(await pins.load({...pageScope,page:4,projectId:'project-b'}),[pin(4)]);
 assert.deepEqual(await photos.load({...photoScope,pinId:'other-project',projectId:'project-b'}),{before:jpeg});
 assert.deepEqual(await pins.load({...pageScope,page:5,uid:'two'}),[pin(5)]);
 assert.deepEqual(await photos.load({...photoScope,pinId:'other-user',uid:'two'}),{before:jpeg});
});

test('pruning uses only metadata and skips unknown corrupt timestamps without touching drafts',async()=>{
 const {indexedDB,calls}=instrumentedFactory(),pins=createPinCache({indexedDB,clock:()=>now}),photos=createPhotoCache({indexedDB,clock:()=>now});
 await pins.savePrepared(record());await photos.savePrepared(photoScope,{before:jpeg});
 await writeRaw(indexedDB,'sitecam_internal_confirmed_pins_v102','meta',s=>{const r=s.get(keys(pageScope));r.onsuccess=()=>s.put({...r.result,at:'unknown'});});
 await writeRaw(indexedDB,'sitecam_confirmed_photos_v102','meta',s=>{const r=s.get(keys(photoScope));r.onsuccess=()=>s.put({...r.result,at:'unknown'});});
 const draft={key:['one','local-draft'],before:jpeg,description:'Unsent note'};await seedVersionOne(indexedDB,'local-unsent-fixture','drafts',[draft]);
 calls.length=0;
 assert.deepEqual(await pins.pruneExpired(pageScope),{removed:0,bytes:0});assert.deepEqual(await photos.pruneExpired(photoScope),{removed:0,bytes:0});
 assert(calls.filter(x=>x.kind==='read').every(x=>x.store==='meta'));
 assert.equal(calls.filter(x=>x.kind==='transaction').length,2);
 assert.deepEqual(await pins.load(pageScope),[pin()]);assert.deepEqual(await photos.load(photoScope),{before:jpeg});
 const db=await rawDb(indexedDB,'local-unsent-fixture');
 const saved=await new Promise((resolve,reject)=>{const r=db.transaction('drafts').objectStore('drafts').get(draft.key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});db.close();assert.deepEqual(saved,draft);
});
