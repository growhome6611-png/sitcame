import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createReportSnapshot,resolveReportDetail} from '../internal_report_snapshot.mjs';

// Use the production map's numbering and overlay functions, not test replicas.
const offlineSource=await readFile(new URL('../internal_offline.js',import.meta.url),'utf8');
const start=offlineSource.indexOf('export function allPins('),end=offlineSource.indexOf('export function newPinCode(',start);
assert(start>=0&&end>start);
const offline=new Function(offlineSource.slice(start,end).replace(/export /g,'')+';return {allPins,visiblePins,pinLabels,compactPinCode};')();
const A='data:image/jpeg;base64,'+Buffer.from([255,216,255,217]).toString('base64');
const B='data:image/jpeg;base64,'+Buffer.from([255,216,255,224,255,217]).toString('base64');
const C='data:image/jpeg;base64,'+Buffer.from([255,216,255,225,255,217]).toString('base64');
const scope={uid:'user_A',queueOwner:'user_A',projectId:'project_A',drawingId:'drawing_A',offline};
const mg={issueType:'safety',contractor:'Nhà thầu A',severity:'A',engineer:'Kỹ sư A'};
function base(patch={}){return {id:'pin_A',page:1,x:.2,y:.6,version:3,state:'open',description:'Nội dung gốc',createdAt:'2026-12-11T02:00:00.000Z',hasBefore:true,hasAfter:false,management:{...mg},...patch};}
function op(patch={}){return {projectId:'project_A',drawingId:'drawing_A',pinId:'pin_A',operationId:'operation_A',page:1,x:.2,y:.6,version:0,state:'open',description:'Ghi chú mới',before:A,after:'',queuedAt:'2026-12-12T02:00:00.000Z',...patch};}
function snapshot(patch={}){return createReportSnapshot({...scope,...patch});}
const errorCode=code=>error=>error.code===code;

test('photo plus dependent note and correction produce one immutable latest local report entry',async()=>{
 const queue=[op({description:'',photoOnly:true}),op({operationId:'note',version:1,afterOperationId:'operation_A',description:'Cần che chắn',before:'',management:{...mg}}),op({operationId:'after',version:2,afterOperationId:'note',description:'Đã khắc phục',state:'progress',before:'',after:B})];
 const before=structuredClone(queue),s=snapshot({queue:[queue[2],queue[0],queue[1]]}),entry=s.entries[0];
 assert.equal(s.entries.length,1);assert.equal(s.pendingCount,1);assert.equal(entry.basePin,null);assert.equal(entry.error,'');
 assert.deepEqual(entry.operationIds,['operation_A','note','after']);assert.equal(entry.pin.description,'Đã khắc phục');assert.equal(entry.pin.state,'progress');assert.deepEqual(entry.pin.management,mg);assert.equal(entry.pin.version,2);
 assert.deepEqual(entry.media,{before:A,after:B});assert.equal(entry.pin.hasBefore,true);assert.equal(entry.pin.hasAfter,true);
 const result=await resolveReportDetail(entry,{loadMedia:()=>assert.fail('new local photo must not read a cache'),loadDetail:()=>assert.fail('new local photo must not call a server')});
 assert.deepEqual(result.media,{before:A,after:B});assert.equal(result.pin.description,'Đã khắc phục');assert.deepEqual(queue,before);
 assert(Object.isFrozen(s));assert(Object.isFrozen(entry.pin.management));assert(Object.isFrozen(result.media));
 queue[1].management.contractor='Changed after snapshot';queue[2].description='Changed later';
 assert.equal(entry.pin.management.contractor,'Nhà thầu A');assert.equal(entry.pin.description,'Đã khắc phục');
 assert.throws(()=>{entry.pin.description='mutate';},TypeError);
});

test('coherent output matches visible map numbering and final pending fields',()=>{
 const confirmed=[base({id:'old',hasBefore:false}),base({pinCode:'19-K12345678',createdAt:'2026-12-11T03:00:00.000Z'})];
 const queue=[op({version:3,before:'',description:'Đã chỉnh ghi chú',management:{...mg,contractor:'Thầu B'}})];
 const s=snapshot({confirmed,queue}),visible=offline.visiblePins(confirmed,queue,scope.projectId,scope.drawingId,1),labels=offline.pinLabels(offline.allPins(confirmed,queue,scope.projectId,scope.drawingId,1));
 for(const p of visible){const report=s.pins.find(x=>x.id===p.id);for(const key of ['id','page','x','y','version','state','description','management','hasBefore','hasAfter','pending'])assert.deepEqual(report[key],p[key]);assert.equal(report.reportNo,offline.compactPinCode(labels.get(p.id)));}
});

test('an existing pin inherits photographs from its exact base, with local replacements winning',async()=>{
 const confirmed=[base({hasAfter:true})],queue=[op({version:3,before:'',after:B,description:'Cập nhật cuối ngày'}),op({operationId:'note2',version:4,afterOperationId:'operation_A',before:'',after:'',description:'Ghi chú cuối'})];
 const entry=snapshot({confirmed,queue}).entries[0],calls=[];
 assert.equal(entry.basePin.version,3);assert.equal(entry.pin.version,4);
 const result=await resolveReportDetail(entry,{loadMedia:async p=>{calls.push(p.version);return {before:A,after:C};},loadDetail:()=>assert.fail('complete local media must not request a server')});
 assert.deepEqual(calls,[3]);assert.deepEqual(result.media,{before:A,after:B});assert.equal(result.pin.description,'Ghi chú cuối');assert.deepEqual(result.pin.management,mg);
});

test('a child whose acknowledged parent left the queue can use the exact confirmed base',async()=>{
 const entry=snapshot({confirmed:[base({version:1})],queue:[op({version:1,afterOperationId:'acknowledged_parent',before:'',description:'Ghi chú sau chụp'})]}).entries[0];
 assert.equal(entry.error,'');assert.equal(entry.basePin.version,1);
 assert.deepEqual((await resolveReportDetail(entry,{loadMedia:async()=>({before:A})})).media,{before:A});
});

test('pending deletions suppress pins but retain their ordinal positions',()=>{
 const confirmed=[base({id:'deleted',createdAt:'2026-12-10'}),base({id:'kept',createdAt:'2026-12-11'})];
 const queue=[op({pinId:'deleted',version:3,action:'pinDelete',before:''}),op({pinId:'new_pin',operationId:'new_pin_op',createdAt:'2026-12-12'})];
 const s=snapshot({confirmed,queue});assert.deepEqual(s.pins.map(p=>[p.id,p.reportNo]),[['kept','2'],['new_pin','3']]);assert.equal(s.pendingCount,1);
 assert.equal(confirmed[0].deleted,undefined);assert.equal(queue.length,2);
});

test('confirmed tombstones and compact offline suffixes keep the map numbering',()=>{
 const confirmed=[base({id:'gone',deleted:true}),base({id:'later',createdAt:'2026-12-12',pinCode:'19-K12345678'})];
 const s=snapshot({confirmed});assert.equal(s.pins.length,1);assert.equal(s.pins[0].reportNo,offline.compactPinCode('19-K12345678'));assert.match(s.pins[0].reportNo,/^19[A-Z]{1,2}$/);
});

test('snapshot isolates UID, project, drawing and selected page while preserving other users as pin authors',()=>{
 const queue=[op(),op({pinId:'wrong_project',operationId:'b',projectId:'project_B'}),op({pinId:'wrong_drawing',operationId:'c',drawingId:'drawing_B'}),op({pinId:'wrong_page',operationId:'d',page:2})];
 const s=snapshot({pages:[1],confirmed:[base({id:'other_author',createdById:'user_B'})],queue});
 assert.deepEqual(s.pins.map(p=>p.id),['other_author','pin_A']);
 assert.throws(()=>snapshot({queueOwner:'user_B',queue}),errorCode('report_owner'));
 for(const field of ['uid','owner','ownerUid','cacheUid'])assert.throws(()=>snapshot({queue:[op({[field]:'user_B'})]}),errorCode('report_owner'));
 assert.throws(()=>snapshot({confirmed:[base({uid:'user_B'})]}),errorCode('report_owner'));
 assert.throws(()=>snapshot({queueOwner:undefined}),errorCode('report_owner'));
});

test('newer confirmed records never get mixed into an older queued edit',async()=>{
 const s=snapshot({confirmed:[base({version:4,description:'Ghi chú mới trên máy chủ',management:{...mg,contractor:'Thầu khác'}})],queue:[op({version:3,before:'',description:'Ghi chú trong hàng chờ'})]}),entry=s.entries[0];
 assert.equal(entry.errorCode,'report_base_changed');assert.equal(entry.basePin,null);assert.equal(entry.pin.management,undefined);assert.equal(entry.pin.hasBefore,false);assert.equal(entry.pin.description,'Ghi chú trong hàng chờ');assert.equal(s.issues[0].blocking,true);
 await assert.rejects(resolveReportDetail(entry,{loadMedia:()=>assert.fail(),loadDetail:()=>assert.fail()}),errorCode('report_base_changed'));
});

test('an explicit stale conflict is blocked even when the available base version matches',async()=>{
 for(const flag of [{conflict:true},{blocked:'stale_version'}]){
  const entry=snapshot({confirmed:[base()],queue:[op({version:3,...flag})]}).entries[0];assert.equal(entry.errorCode,'report_conflict');await assert.rejects(resolveReportDetail(entry),errorCode('report_conflict'));
 }
});

test('retry-blocked or restored local data can export coherently, with a pending warning',async()=>{
 for(const blocked of ['restored_review','temporary_error']){
  const s=snapshot({queue:[op({blocked})]});assert.equal(s.entries[0].error,'');assert.equal(s.issues[0].blocking,false);assert.equal(s.pins[0].pending,true);
  assert.deepEqual((await resolveReportDetail(s.entries[0])).media,{before:A});
 }
});

test('a blocked deletion stays visible as an explicit error and is never treated as a confirmed deletion',async()=>{
 const entry=snapshot({confirmed:[base()],queue:[op({version:3,action:'pinDelete',before:'',blocked:'role_delete_denied'})]}).entries[0];
 assert(entry);assert.equal(entry.pin.deleted,false);assert.equal(entry.errorCode,'report_delete_blocked');await assert.rejects(resolveReportDetail(entry),errorCode('report_delete_blocked'));
});

test('missing base, deleted base and unexpected server copy of a new pin are explicit errors',()=>{
 assert.equal(snapshot({queue:[op({version:3})]}).entries[0].errorCode,'report_base_missing');
 assert.equal(snapshot({confirmed:[base({deleted:true})],queue:[op({version:3})]}).entries[0].errorCode,'report_base_changed');
 assert.equal(snapshot({confirmed:[base({version:1})],queue:[op()]}).entries[0].errorCode,'report_base_changed');
});

test('orphan, branching, cyclic, duplicate and gapped queue chains cannot yield an ambiguous report',()=>{
 const cases=[
  [op({afterOperationId:'missing'})],
  [op(),op({operationId:'second_root',version:1})],
  [op(),op({operationId:'child_A',version:1,afterOperationId:'operation_A'}),op({operationId:'child_B',version:1,afterOperationId:'operation_A'})],
  [op({afterOperationId:'child'}),op({operationId:'child',version:1,afterOperationId:'operation_A'})],
  [op(),op()],
  [op(),op({operationId:'gap',version:2,afterOperationId:'operation_A'})],
  [op({version:3,action:'pinDelete'}),op({operationId:'after_delete',version:4,afterOperationId:'operation_A'})]
 ];
 for(const queue of cases)assert.equal(snapshot({queue}).entries[0].errorCode,'report_chain');
});

test('a still-queued parent in another pin, page or project cannot be mistaken for an acknowledged parent',()=>{
 for(const patch of [{pinId:'other_pin'},{page:2},{projectId:'project_B'},{drawingId:'drawing_B'}]){
  const queue=[op({operationId:'wrong_parent',...patch}),op({operationId:'child',version:3,afterOperationId:'wrong_parent',before:''})];
  const s=snapshot({pages:[1],confirmed:[base()],queue}),entry=s.entries.find(x=>x.pin.id==='pin_A');assert.equal(entry.errorCode,'report_chain');
 }
 const duplicate=[op({operationId:'same'}),op({pinId:'other_pin',operationId:'same'})];
 assert(snapshot({queue:duplicate}).entries.every(entry=>entry.errorCode==='report_chain'));
});

test('photograph integrity and valid geometry are checked before export',async()=>{
 for(const patch of [{before:'https://example.invalid/photo.jpg'},{before:'data:image/jpeg;base64,YmFk'},{x:2},{version:-1},{state:'unknown'},{action:'pinDelete',version:0},{description:'   '}]){
  const entry=snapshot({queue:[op(patch)]}).entries[0];assert.equal(entry.errorCode,'report_invalid');await assert.rejects(resolveReportDetail(entry),errorCode('report_invalid'));
 }
 assert.throws(()=>snapshot({confirmed:[base({pending:true})]}),errorCode('report_invalid'));
});

test('missing exact-version media may load from a read-only detail callback without replacing snapshot text',async()=>{
 const entry=snapshot({confirmed:[base()],queue:[op({version:3,before:'',description:'Local latest'})]}).entries[0],calls=[];
 const result=await resolveReportDetail(entry,{loadMedia:async()=>({}),loadDetail:async p=>{calls.push(p.version);return {pin:{...base(),description:'Same version server text'},media:{before:A},legacy:{contractor:'Nhà thầu cũ'}};}});
 assert.deepEqual(calls,[3]);assert.equal(result.pin.description,'Local latest');assert.deepEqual(result.media,{before:A});assert.deepEqual(result.legacy,{contractor:'Nhà thầu cũ'});
});

test('a changed server version, pin or page can never supply media for the old snapshot',async()=>{
 const entry=snapshot({confirmed:[base()]}).entries[0];
 for(const patch of [{version:4},{id:'another_pin'},{page:2},{deleted:true}])await assert.rejects(resolveReportDetail(entry,{loadDetail:async()=>({pin:base(patch),media:{before:A}})}),errorCode('report_base_changed'));
});

test('missing photographs fail specifically rather than export an empty photo box',async()=>{
 const entry=snapshot({confirmed:[base()]}).entries[0];
 await assert.rejects(resolveReportDetail(entry,{loadMedia:async()=>({})}),errorCode('report_photo_missing'));
 await assert.rejects(resolveReportDetail(entry,{loadMedia:async()=>({before:'data:image/jpeg;base64,YmFk'})}),errorCode('report_photo_invalid'));
});

test('no-image confirmed pins export without any network or media reads',async()=>{
 const entry=snapshot({confirmed:[base({hasBefore:false})]}).entries[0];
 const result=await resolveReportDetail(entry,{loadMedia:()=>assert.fail(),loadDetail:()=>assert.fail()});assert.deepEqual(result.media,{});assert.equal(result.pin.pending,undefined);
});

test('an imported pin without images still obtains its required original contractor and dates',async()=>{
 const entry=snapshot({confirmed:[base({legacyImported:true,hasBefore:false})]}).entries[0],calls=[];
 const original={contractor:'Thầu nhập cũ',foundAt:'2026-10-05',deadline:'2026-10-10'};
 const result=await resolveReportDetail(entry,{loadMedia:async p=>{calls.push(['cache',p.version]);return {};},loadDetail:async p=>{calls.push(['detail',p.version]);return {pin:base({legacyImported:true,hasBefore:false}),media:{},legacy:original};}});
 assert.deepEqual(calls,[['cache',3],['detail',3]]);assert.deepEqual(result.legacy,original);assert.deepEqual(result.media,{});
});

test('having all cached photos does not silently omit imported legacy metadata',async()=>{
 const entry=snapshot({confirmed:[base({legacyImported:true})]}).entries[0],calls=[];
 const result=await resolveReportDetail(entry,{loadMedia:async()=>{calls.push('cache');return {before:A};},loadDetail:async()=>{calls.push('detail');return {pin:base({legacyImported:true}),media:{before:A},legacy:{contractor:'Thầu cũ'}};}});
 assert.deepEqual(calls,['cache','detail']);assert.equal(result.legacy.contractor,'Thầu cũ');
});

test('exact-version cached legacy metadata permits offline export without a server call',async()=>{
 const legacy={contractor:'Thầu đã lưu',foundAt:'2026-10-02'};
 const entry=snapshot({confirmed:[base({legacyImported:true})],queue:[op({version:3,before:B,description:'Ghi chú mới'})]}).entries[0];
 const result=await resolveReportDetail(entry,{loadMedia:async()=>({before:A,legacy}),loadDetail:()=>assert.fail('cached legacy must work offline')});
 assert.deepEqual(result.media,{before:B});assert.deepEqual(result.legacy,legacy);assert.equal(result.pin.description,'Ghi chú mới');
 legacy.contractor='Changed';assert.equal(result.legacy.contractor,'Thầu đã lưu');assert(Object.isFrozen(result.legacy));
});

test('legacy metadata on the exact base or snapshot entry can be used without redundant reads',async()=>{
 const legacy={contractor:'Thầu gốc'};
 const entry=snapshot({confirmed:[base({legacyImported:true,hasBefore:false,legacy})]}).entries[0];
 const result=await resolveReportDetail(entry,{loadMedia:()=>assert.fail(),loadDetail:()=>assert.fail()});assert.deepEqual(result.legacy,legacy);
 const bare=snapshot({confirmed:[base({legacyImported:true,hasBefore:false})]}).entries[0];
 assert.deepEqual((await resolveReportDetail({...bare,legacy},{loadMedia:()=>assert.fail(),loadDetail:()=>assert.fail()})).legacy,legacy);
});

test('missing or malformed imported metadata produces a targeted error rather than blank report fields',async()=>{
 const entry=snapshot({confirmed:[base({legacyImported:true,hasBefore:false})]}).entries[0];
 for(const legacy of [undefined,null,[],false,'not metadata']){
  await assert.rejects(resolveReportDetail(entry,{loadMedia:async()=>({legacy}),loadDetail:async()=>({pin:base({legacyImported:true,hasBefore:false}),media:{},legacy})}),error=>error.code==='report_legacy_missing'&&error.message.includes('thông tin nhập cũ'));
 }
 await assert.rejects(resolveReportDetail(entry,{loadMedia:async()=>({})}),errorCode('report_legacy_missing'));
});

test('fetched imported metadata is rejected when the remote version changed, even with cached photographs',async()=>{
 const entry=snapshot({confirmed:[base({legacyImported:true})]}).entries[0];
 await assert.rejects(resolveReportDetail(entry,{loadMedia:async()=>({before:A}),loadDetail:async()=>({pin:base({legacyImported:true,version:4}),media:{before:A},legacy:{contractor:'Different version'}})}),errorCode('report_base_changed'));
});

test('identity/access invalidation before, during cache read and during server read cancels export',async()=>{
 const entry=snapshot({confirmed:[base()]}).entries[0];
 await assert.rejects(resolveReportDetail(entry,{alive:()=>false,loadMedia:()=>assert.fail()}),errorCode('report_cancelled'));
 let active=true;
 await assert.rejects(resolveReportDetail(entry,{alive:()=>active,loadMedia:async()=>{active=false;return {before:A};},loadDetail:()=>assert.fail()}),errorCode('report_cancelled'));
 active=true;
 await assert.rejects(resolveReportDetail(entry,{alive:()=>active,loadDetail:async()=>{active=false;return {pin:base(),media:{before:A}};}}),errorCode('report_cancelled'));
});

test('whole newer base wins among duplicate cache sources and the snapshot does not mutate them',()=>{
 const older=base({version:2,description:'Old'}),newer=base({version:3,description:'New',management:undefined});
 const s=snapshot({confirmed:[newer,older]});assert.equal(s.pins[0].description,'New');assert.equal(s.pins[0].management,undefined);assert.equal(older.description,'Old');
 newer.description='Later';assert.equal(s.pins[0].description,'New');
});

test('snapshot limits prevent unbounded export processing and all-pages scope includes cached high-number pages',()=>{
 const many=Array.from({length:201},(_,i)=>base({id:'pin_'+i}));assert.throws(()=>snapshot({confirmed:many}),errorCode('report_limit'));
 const queue=Array.from({length:101},(_,i)=>op({pinId:'pin_'+i,operationId:'op_'+i}));assert.throws(()=>snapshot({queue}),errorCode('report_limit'));
 const s=snapshot({confirmed:[base({page:45})],queue:[op({pinId:'high_page',page:90})]});assert.deepEqual(s.pins.map(p=>p.page),[45,90]);
});
