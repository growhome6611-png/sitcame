import test from 'node:test';
import assert from 'node:assert/strict';
import {IDBFactory} from 'fake-indexeddb';
import {photoRecord,readPhoto,createPhotoCache,normalizeReportLegacy,REPORT_LEGACY_BYTES} from '../internal_offline_photo_cache.mjs';

const now=1_760_000_000_000,ttl=8*3600000;
const scope={uid:'one',projectId:'project-a',drawingId:'drawing-a',pinId:'legacy-pin',version:2};
const picture='data:image/jpeg;base64,/9j/2Q==';
const legacy={projectName:'Dong Hui',planName:'Nhà xưởng A',code:'19A',location:'Trục 1–2',contractor:'Nhà thầu A',engineer:'Kỹ sư B',foundAt:'2026-12-10',deadline:'2026-12-14',resolvedAt:'',severity:'high',issueType:'quality',status:'open',repeats:2,repairDays:4};

test('old photo-only records retain exactly their old shape and byte accounting',()=>{
 const old={key:Object.values(scope),photos:{before:picture,after:picture},bytes:picture.length*4,at:now};
 assert.deepEqual(photoRecord(scope,old.photos,now),old);
 assert.deepEqual(readPhoto(old,scope,now),old.photos);
});

test('exact-version metadata-only records and metadata with photographs both round trip',()=>{
 for(const media of [{legacy},{before:picture,legacy},{before:picture,after:picture,legacy}]){
  const record=photoRecord(scope,media,now),expected=normalizeReportLegacy(legacy);
  assert.deepEqual(readPhoto(record,scope,now),{...media,legacy:expected});
  assert.equal(record.bytes,(media.before?.length||0)*2+(media.after?.length||0)*2+JSON.stringify(expected).length*2);
 }
});

test('normalization retains report fields and excludes the long original note, hashes and nested transport fields',()=>{
 const source={...legacy,note:'Original long note '.repeat(2000),beforeSha:'a'.repeat(64),afterSha:'b'.repeat(64),pdfMd5:'c'.repeat(32),pdfSha:'d'.repeat(64),planOrigin:'old-plan',pinOrigin:'old-pin',page:4,x:.2,y:.3,unknown:{large:['x'.repeat(100_000)]}};
 const result=normalizeReportLegacy(source);
 assert.deepEqual(result,legacy);
 assert.equal(JSON.stringify(result).length*2<REPORT_LEGACY_BYTES,true);
 assert.equal('note' in result,false);assert.equal('unknown' in result,false);
 assert.deepEqual(readPhoto(photoRecord(scope,{legacy:source},now),scope,now),{legacy});
});

test('nonplain, empty, malformed and wrongly typed legacy metadata never counts as a complete record',()=>{
 const invalid=[null,[],new Date(),{}, {note:'Only the excluded source note'}, {contractor:{name:'Nested'}}, {engineer:['Array']}, {repeats:'2'}, {repairDays:1.5}, {repeats:Infinity}, {repairDays:NaN}, {status:'unexpected'}, {contractor:'a\u0000b'}, {contractor:'x'.repeat(1001)}, {projectName:'x'.repeat(181)}, {severity:'x'.repeat(21)}];
 for(const value of invalid){
  assert.equal(normalizeReportLegacy(value),null);
  assert.throws(()=>photoRecord(scope,{before:picture,legacy:value},now),/invalid_report_legacy/);
 }
});

test('legacy byte limit applies to the combined metadata even when every field is individually valid',()=>{
 const maximum={projectName:'a'.repeat(180),planName:'a'.repeat(180),code:'a'.repeat(1000),location:'a'.repeat(1000),contractor:'a'.repeat(1000),engineer:'a'.repeat(1000),foundAt:'a'.repeat(1000),deadline:'a'.repeat(1000),resolvedAt:'a'.repeat(1000),severity:'a'.repeat(20),issueType:'a'.repeat(20),status:'progress',repeats:Number.MAX_SAFE_INTEGER,repairDays:Number.MAX_SAFE_INTEGER};
 assert(JSON.stringify(maximum).length*2<=REPORT_LEGACY_BYTES);
 assert.deepEqual(normalizeReportLegacy(maximum),maximum);
 // Escaped control characters consume more bytes than their source JS strings.
 const escaped={...maximum,contractor:'\n'.repeat(1000),engineer:'\t'.repeat(1000)};
 assert(JSON.stringify(escaped).length*2>REPORT_LEGACY_BYTES);
 assert.equal(normalizeReportLegacy(escaped),null);
 assert.throws(()=>photoRecord(scope,{legacy:escaped},now),/invalid_report_legacy/);
 const chinese={...maximum};for(const key of ['code','location','contractor','engineer','foundAt','deadline','resolvedAt'])chinese[key]='工'.repeat(1000);
 assert(JSON.stringify(chinese).length*2<=REPORT_LEGACY_BYTES);
 assert(new TextEncoder().encode(JSON.stringify(chinese)).byteLength>REPORT_LEGACY_BYTES);
 assert.equal(normalizeReportLegacy(chinese),null);
});

test('legacy records remain isolated by UID, project, drawing, pin and exact version',()=>{
 const record=photoRecord(scope,{legacy},now);
 for(const [key,value] of Object.entries({uid:'two',projectId:'project-b',drawingId:'drawing-b',pinId:'another-pin',version:3}))assert.equal(readPhoto(record,{...scope,[key]:value},now),null);
 assert.equal(readPhoto(record,scope,now-1),null);assert.equal(readPhoto(record,scope,now+ttl),null);
});

test('malformed stored metadata and incorrect byte counts are rejected on read',()=>{
 const record=photoRecord(scope,{before:picture,legacy},now);
 assert.equal(readPhoto({...record,bytes:record.bytes-2},scope,now),null);
 for(const value of [[],null,{contractor:{}},{contractor:'x'.repeat(1001)},{repairDays:'4'},{}])assert.equal(readPhoto({...record,photos:{...record.photos,legacy:value}},scope,now),null);
 assert.equal(readPhoto({...record,photos:{before:picture}},scope,now),null);
});

test('normalizing and reading metadata never shares mutable objects with input or storage',()=>{
 const input={...legacy},record=photoRecord(scope,{legacy:input},now);
 input.contractor='Changed input';assert.equal(record.photos.legacy.contractor,legacy.contractor);
 const first=readPhoto(record,scope,now);first.legacy.contractor='Changed output';
 assert.equal(readPhoto(record,scope,now).legacy.contractor,legacy.contractor);
 const protoFree=Object.assign(Object.create(null),legacy);assert.deepEqual(normalizeReportLegacy(protoFree),legacy);
});

test('IndexedDB stores metadata-only entries within the same existing cache and keeps exact scope',async()=>{
 const indexedDB=new IDBFactory(),cache=createPhotoCache({indexedDB,clock:()=>now});
 assert.equal(await cache.save(scope,{legacy},now),true);
 assert.deepEqual(await cache.load(scope),{legacy});
 assert.equal(await cache.load({...scope,uid:'two'}),null);
 assert.equal(await cache.load({...scope,version:3}),null);
 const loaded=await cache.load(scope);loaded.legacy.engineer='Changed';assert.deepEqual(await cache.load(scope),{legacy});
 assert.deepEqual((await indexedDB.databases()).map(r=>r.name),['sitecam_confirmed_photos_v102']);
});

test('metadata-only entries retain the 24-entry cap and older-version timestamps never overwrite newer records',async()=>{
 const indexedDB=new IDBFactory(),cache=createPhotoCache({indexedDB,clock:()=>now});
 for(let i=0;i<25;i++)assert.equal(await cache.save({...scope,pinId:'pin-'+i},{legacy},now-100+i),true);
 assert.equal(await cache.load({...scope,pinId:'pin-0'}),null);
 assert.deepEqual(await cache.load({...scope,pinId:'pin-24'}),{legacy});
 assert.equal(await cache.save({...scope,pinId:'pin-24'},{legacy:{...legacy,contractor:'Stale'}},now-200),false);
 assert.deepEqual(await cache.load({...scope,pinId:'pin-24'}),{legacy});
 await cache.removeUser(scope.uid,scope.projectId);assert.equal(await cache.load({...scope,pinId:'pin-24'}),null);
});

test('readiness inspection returns exact expiry with validated media while load retains its original shape',async()=>{
 let time=now;
 const indexedDB=new IDBFactory(),cache=createPhotoCache({indexedDB,clock:()=>time}),at=now-ttl+60000;
 const media={before:picture,after:picture,legacy};
 await cache.save(scope,media,at);
 const inspected=await cache.inspect(scope);
 assert.deepEqual(inspected,{media,expiresAt:at+ttl});
 assert.deepEqual(await cache.load(scope),media);
 assert.equal('expiresAt' in await cache.load(scope),false);
 inspected.media.legacy.engineer='Mutated consumer';
 time++;
 assert.deepEqual(await cache.inspect(scope),{media,expiresAt:at+ttl});
});

test('readiness expiry is exclusive at exactly eight hours and never renews or removes a record',async()=>{
 let time=now;
 const indexedDB=new IDBFactory(),cache=createPhotoCache({indexedDB,clock:()=>time}),media={legacy};
 await cache.save(scope,media,now);
 time=now+ttl-1;assert.deepEqual(await cache.inspect(scope),{media,expiresAt:now+ttl});
 for(const checkAt of [now+ttl,now+ttl+1,now-1]){
  time=checkAt;assert.equal(await cache.inspect(scope),null);assert.equal(await cache.load(scope),null);
 }
 // Going back to the record's valid interval proves inspection did not delete
 // expired entries or replace their original creation time.
 time=now;assert.deepEqual(await cache.inspect(scope),{media,expiresAt:now+ttl});
});

test('readiness inspection cannot reveal an expiry for another identity, drawing or version',async()=>{
 const indexedDB=new IDBFactory(),cache=createPhotoCache({indexedDB,clock:()=>now});
 await cache.save(scope,{legacy},now);
 for(const [key,value] of Object.entries({uid:'two',projectId:'project-b',drawingId:'drawing-b',pinId:'other',version:3}))assert.equal(await cache.inspect({...scope,[key]:value}),null);
 assert.deepEqual(await cache.inspect(scope),{media:{legacy},expiresAt:now+ttl});
});

test('readiness inspection performs one read-only record read without a second load or write',async()=>{
 const factory=new IDBFactory(),transactions=[],reads=[];
 const indexedDB={open(...args){
  const request=factory.open(...args);
  request.addEventListener('success',()=>{
   const db=request.result,transaction=db.transaction.bind(db);
   db.transaction=(...args)=>{
    transactions.push(args[1]||'readonly');
    const tx=transaction(...args),objectStore=tx.objectStore.bind(tx);
    tx.objectStore=(...names)=>{const store=objectStore(...names),get=store.get.bind(store);store.get=key=>{reads.push(key);return get(key);};return store;};
    return tx;
   };
  });
  return request;
 }};
 const cache=createPhotoCache({indexedDB,clock:()=>now});
 await cache.save(scope,{before:picture},now);
 transactions.length=0;reads.length=0;
 assert.deepEqual(await cache.inspect(scope),{media:{before:picture},expiresAt:now+ttl});
 assert.deepEqual(transactions,['readonly']);assert.deepEqual(reads,[Object.values(scope)]);
});
