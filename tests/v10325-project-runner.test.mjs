import test from 'node:test';
import assert from 'node:assert/strict';
import {runProjectPreparation,projectDrawingSignature,projectPageSignature,summarizeProjectPreparation,summarizeProjectInventory} from '../internal_offline_project.mjs';

const NOW=Date.parse('2026-12-12T13:00:00Z'),TTL=8*3600000,jpeg='data:image/jpeg;base64,YQ==';
const pin=(id,page=1,change={})=>({id,page,version:1,hasBefore:true,hasAfter:false,legacyImported:false,deleted:false,...change});
function fixture({drawings=2,pages=2,rowsPerPage=1}={}){
 const records=Array.from({length:drawings},(_,i)=>({id:'drawing-'+i,name:'Bản vẽ '+i,size:100+i}));
 const storedPages=new Map(),storedMedia=new Map(),checkpoints=[],events=[];
 let now=NOW,current=true,view='drawing-0',inflight=0,peak=0;
 const pagesKey=(r,n)=>r.id+':'+n,mediaKey=(r,p)=>r.id+':'+p.id+':'+p.version;
 const wrap=(name,fn)=>async(...args)=>{inflight++;peak=Math.max(peak,inflight);events.push([name,args[0]?.id||null,args[1]?.id||args[1]||null]);try{await Promise.resolve();return await fn(...args);}finally{inflight--;}};
 const options={scope:{uid:'user-1',projectId:'project-1'},drawings:records,clock:()=>now,isCurrent:()=>current,yieldTask:async()=>{},
  prepareShared:wrap('shared',async()=>({ready:true,expiresAt:now+TTL})),
  prepareDrawing:wrap('drawing',async()=>({pages,expiresAt:now+TTL})),
  loadPage:wrap('page',async(r,n)=>Array.from({length:rowsPerPage},(_,i)=>pin('pin-'+n+'-'+i,n))),
  savePage:wrap('savePage',async(r,n,rows)=>{storedPages.set(pagesKey(r,n),structuredClone(rows));return {expiresAt:now+TTL};}),
  loadMedia:wrap('loadMedia',async(r,p)=>storedMedia.get(mediaKey(r,p))||null),
  fetchMedia:wrap('fetchMedia',async(r,p)=>({pin:structuredClone(p),media:{before:jpeg,...(p.hasAfter?{after:jpeg}:{}),...(p.legacyImported?{legacy:{contractor:'Thầu A'}}:{})}})),
  saveMedia:wrap('saveMedia',async(r,p,media,metadata)=>{const expiresAt=metadata.source==='cache'?metadata.cachedExpiresAt:now+TTL;storedMedia.set(mediaKey(r,p),{media:structuredClone(media),expiresAt});return {expiresAt};}),
  mediaComplete:(p,m)=>!!m&&(!p.hasBefore||!!m.before)&&(!p.hasAfter||!!m.after)&&(!p.legacyImported||!!m.legacy),
  checkpoint:async value=>checkpoints.push(structuredClone(value)),onProgress:()=>{}
 };
 return {options,records,storedPages,storedMedia,checkpoints,events,pagesKey,mediaKey,setCurrent:value=>current=value,setNow:value=>now=value,setView:value=>view=value,getView:()=>view,peak:()=>peak};
}
const run=f=>runProjectPreparation(f.options);

test('one explicit run prepares more than thirty drawings/pages and twenty-four media sequentially',async()=>{
 const f=fixture({drawings:35,pages:2,rowsPerPage:1}),r=await run(f);
 assert.equal(r.complete,true);assert.equal(r.percent,100);assert.deepEqual(r.counts,{drawings:35,drawingsReady:35,pages:70,pagesReady:70,media:70,mediaReady:70});
 assert.equal(f.storedPages.size,70);assert.equal(f.storedMedia.size,70);assert.equal(f.peak(),1);
 assert.equal(f.events.filter(x=>x[0]==='drawing').length,35);assert.equal(f.events.filter(x=>x[0]==='fetchMedia').length,70);
 for(const checkpoint of f.checkpoints)assert(!JSON.stringify(checkpoint).includes('data:image'));
 assert(Object.isFrozen(r));assert(Object.isFrozen(r.counts));assert(Object.isFrozen(r.drawings));
});

test('a paginated caller can provide over two hundred confirmed pins on a page without truncation',async()=>{
 const f=fixture({drawings:1,pages:1,rowsPerPage:257}),r=await run(f);
 assert.equal(r.complete,true);assert.equal(r.counts.mediaReady,257);assert.equal(f.storedMedia.size,257);assert.equal(f.storedPages.values().next().value.length,257);
});

test('empty pages and deleted pins still allow complete coverage without phantom image requests',async()=>{
 const f=fixture({drawings:1,pages:3});f.options.loadPage=async(r,n)=>n===1?[]:n===2?[pin('deleted',n,{deleted:true})]:[pin('plain',n,{hasBefore:false})];
 const r=await run(f);assert.equal(r.complete,true);assert.equal(r.counts.pagesReady,3);assert.equal(r.counts.media,0);assert.equal(f.storedMedia.size,0);
 assert(!f.events.some(x=>x[0]==='fetchMedia'));
});

test('legacy-only report information is prepared and counted as required media',async()=>{
 const f=fixture({drawings:1,pages:1});f.options.loadPage=async()=>[pin('legacy',1,{hasBefore:false,legacyImported:true})];
 const r=await run(f);assert.equal(r.complete,true);assert.equal(r.counts.mediaReady,1);assert.equal(f.storedMedia.values().next().value.media.legacy.contractor,'Thầu A');
});

test('valid cached media is copied into protected storage without redownload or extending expiry',async()=>{
 const f=fixture({drawings:1,pages:1}),first=await run(f),original=f.storedMedia.values().next().value.expiresAt;
 f.setNow(NOW+60000);f.events.length=0;const second=await run(f);
 assert.equal(first.complete,true);assert.equal(second.complete,true);assert.equal(second.expiresAt,original);
 assert(!f.events.some(x=>x[0]==='fetchMedia'));assert.equal(f.events.filter(x=>x[0]==='saveMedia').length,1);
 assert.equal(f.storedMedia.values().next().value.expiresAt,original);
});

test('accidentally renewing reused media cannot become a complete project',async()=>{
 const f=fixture({drawings:1,pages:1});await run(f);f.setNow(NOW+60000);
 f.options.saveMedia=async()=>({expiresAt:NOW+TTL+60000});const r=await run(f);
 assert.equal(r.complete,false);assert.equal(r.counts.mediaReady,0);assert.equal(r.failed,1);assert.equal(r.errors[0].code,'offline_project_reused_media_renewed');
});

test('expired or incomplete cached media is fetched again',async()=>{
 for(const entry of [{media:{before:jpeg},expiresAt:NOW},{media:{},expiresAt:NOW+TTL}]){
  const f=fixture({drawings:1,pages:1});f.storedMedia.set('drawing-0:pin-1-0:1',entry);const r=await run(f);
  assert.equal(r.complete,true);assert.equal(f.events.filter(x=>x[0]==='fetchMedia').length,1);
 }
});

test('a changed detail response never saves media under the old pin identity or version',async()=>{
 for(const change of [{id:'different'},{version:2},{page:2},{deleted:true},{hasAfter:true},{legacyImported:true}]){
  const f=fixture({drawings:1,pages:1});f.options.fetchMedia=async(r,p)=>({pin:{...p,...change},media:{before:jpeg,after:jpeg,legacy:{contractor:'A'}}});
  const r=await run(f);assert.equal(r.complete,false,JSON.stringify(change));assert.equal(r.failed,1);assert.equal(r.errors[0].code,'offline_project_pin_changed');assert.equal(f.storedMedia.size,0);
 }
});

test('missing required after-photo or legacy information produces a partial project',async()=>{
 const f=fixture({drawings:1,pages:1});f.options.loadPage=async()=>[pin('two',1,{hasAfter:true,legacyImported:true})];f.options.fetchMedia=async(r,p)=>({pin:p,media:{before:jpeg}});
 const r=await run(f);assert.equal(r.complete,false);assert.equal(r.errors[0].code,'offline_project_media_incomplete');assert.equal(f.storedMedia.size,0);
});

test('quota stops immediately and preserves writes completed before the failure',async()=>{
 const f=fixture({drawings:3,pages:1,rowsPerPage:3}),normal=f.options.saveMedia;let writes=0;
 f.options.saveMedia=async(...args)=>{if(++writes===3)throw new DOMException('Disk full','QuotaExceededError');return normal(...args);};
 await assert.rejects(run(f),error=>{assert.equal(error.name,'QuotaExceededError');assert.equal(error.preparation.complete,false);assert.equal(error.preparation.failed,1);assert.equal(error.preparation.counts.mediaReady,2);return true;});
 assert.equal(f.storedMedia.size,2);assert.equal(f.storedPages.size,1);assert.equal(f.events.filter(x=>x[0]==='drawing').length,1);
});

test('a revoked permission stops subsequent reads and propagates to the caller',async()=>{
 const f=fixture({drawings:3,pages:2}),normal=f.options.loadPage;let reads=0;
 f.options.loadPage=async(...args)=>{if(++reads===2)throw Object.assign(Error('permission-denied'),{code:'permission-denied'});return normal(...args);};
 await assert.rejects(run(f),error=>{assert.equal(error.code,'permission-denied');assert.equal(error.preparation.failed,1);assert.equal(error.preparation.counts.pagesReady,1);return true;});
 assert.equal(reads,2);assert.equal(f.storedPages.size,1);assert.equal(f.storedMedia.size,1);
});

test('caller-classified storage exhaustion halts before the next drawing',async()=>{
 const f=fixture({drawings:3});f.options.prepareDrawing=async()=>{throw Object.assign(Error('not enough reserve'),{code:'low_reserve'});};f.options.shouldStop=e=>e.code==='low_reserve';
 await assert.rejects(run(f),e=>e.code==='low_reserve'&&e.preparation.failed===1);
 assert.equal(f.storedPages.size,0);assert.equal(f.storedMedia.size,0);
});

test('changing the visible drawing within the captured project does not cancel preparation',async()=>{
 const f=fixture({drawings:3,pages:2}),normal=f.options.prepareDrawing;
 f.options.prepareDrawing=async r=>{f.setView(r.id);return normal(r);};const r=await run(f);
 assert.equal(f.getView(),'drawing-2');assert.equal(r.complete,true);assert.equal(r.counts.drawingsReady,3);
});

test('account or project cancellation during a response prevents its save and old-scope checkpoint',async()=>{
 const f=fixture({drawings:3,pages:1});let checkpointsBefore=0;
 f.options.fetchMedia=async(r,p)=>{checkpointsBefore=f.checkpoints.length;f.setCurrent(false);return {pin:p,media:{before:jpeg}};};
 const r=await run(f);assert.equal(r.cancelled,true);assert.equal(r.complete,false);assert.equal(f.storedMedia.size,0);assert.equal(f.checkpoints.length,checkpointsBefore);assert.equal(f.storedPages.size,1);
});

test('a cancelled run can resume from completed media without redownloading it',async()=>{
 const f=fixture({drawings:1,pages:2}),save=f.options.saveMedia;let writes=0;
 f.options.saveMedia=async(...args)=>{const r=await save(...args);if(++writes===1)f.setCurrent(false);return r;};
 const interrupted=await run(f);assert.equal(interrupted.cancelled,true);assert.equal(f.storedMedia.size,1);
 f.setCurrent(true);f.options.saveMedia=save;f.events.length=0;
 const resumed=await run(f);assert.equal(resumed.complete,true);assert.equal(f.events.filter(x=>x[0]==='fetchMedia').length,1);assert.equal(f.storedMedia.size,2);
});

test('corrupt, pending, wrong-page or duplicate pin rows never become a confirmed page',async()=>{
 const invalid=[[pin('a',2)],[pin('a',1,{pending:true})],[pin('a'),pin('a')],[pin('a',1,{version:0})],null];
 for(const rows of invalid){const f=fixture({drawings:1,pages:1});f.options.loadPage=async()=>rows;const r=await run(f);assert.equal(r.complete,false);assert.equal(r.counts.pagesReady,0);assert.equal(f.storedPages.size,0);}
});

test('ordinary failed pages are reported while later drawings continue, with bounded error metadata',async()=>{
 const f=fixture({drawings:2,pages:15});f.options.loadPage=async()=>{throw Error('read failed');};const r=await run(f);
 assert.equal(r.complete,false);assert.equal(r.failed,30);assert.equal(r.errors.length,20);assert.equal(r.counts.drawings,2);assert.equal(r.counts.pages,30);assert.equal(r.counts.pagesReady,0);
});

test('failed durable verification is not counted even when a write callback resolved',async()=>{
 const f=fixture({drawings:1,pages:1});f.options.savePage=async()=>false;const r=await run(f);
 assert.equal(r.complete,false);assert.equal(r.counts.pagesReady,0);assert.equal(r.counts.mediaReady,0);assert.equal(r.failed,1);
});

test('an expiry reached during a long preparation is not reported as complete',async()=>{
 const f=fixture({drawings:1,pages:1}),save=f.options.saveMedia;
 f.options.saveMedia=async(...args)=>{const r=await save(...args);f.setNow(NOW+TTL);return r;};const r=await run(f);
 assert.equal(r.complete,false);assert.equal(r.percent,null);assert.equal(r.counts.mediaReady,0);assert.equal(r.failed,1);
 assert.equal(summarizeProjectPreparation(r,{scope:f.options.scope,drawings:f.records,now:NOW+TTL}).state,'expired');
});

test('checkpoint persistence failure propagates without pretending the package is complete',async()=>{
 const f=fixture({drawings:1,pages:1});let checkpoints=0;f.options.checkpoint=async()=>{if(++checkpoints>1)throw new DOMException('manifest full','QuotaExceededError');};
 await assert.rejects(run(f),error=>{assert.equal(error.name,'QuotaExceededError');assert.equal(error.preparation.complete,false);return true;});
 assert.equal(f.storedPages.size,1);assert.equal(f.storedMedia.size,1);
});

test('invalid catalog and scope fail before making data requests',async()=>{
 for(const change of [{scope:{uid:'',projectId:'p'}},{drawings:[]},{drawings:[{id:'a',size:1},{id:'a',size:2}]},{drawings:[{id:'a',size:0}]}]){
  const f=fixture();await assert.rejects(runProjectPreparation({...f.options,...change}));assert.equal(f.events.length,0);
 }
});

test('drawing and page signatures ignore order but include offline identity and required-media changes',()=>{
 const a=[{id:'b',size:2,name:'B'},{id:'a',size:1,name:'A'}];assert.equal(projectDrawingSignature(a),projectDrawingSignature([...a].reverse()));
 assert.notEqual(projectDrawingSignature(a),projectDrawingSignature([{...a[0],size:3},a[1]]));
 assert.notEqual(projectDrawingSignature(a),projectDrawingSignature([{...a[0],name:'B2'},a[1]]));
 const rows=[pin('b'),pin('a')];assert.equal(projectPageSignature(rows),projectPageSignature([...rows].reverse()));assert.notEqual(projectPageSignature(rows),projectPageSignature([pin('b',1,{hasAfter:true}),pin('a')]));
});

test('manifest summaries reject another account/project/catalog and elapsed permission',async()=>{
 const f=fixture(),r=await run(f),options={scope:f.options.scope,drawings:f.records,now:NOW};
 assert.equal(summarizeProjectPreparation(r,options).ready,true);
 for(const change of [{scope:{uid:'other',projectId:'project-1'}},{scope:{uid:'user-1',projectId:'other'}},{drawings:[{...f.records[0],size:10000},f.records[1]]},{now:NOW-1}])assert.equal(summarizeProjectPreparation(r,{...options,...change}).state,'unknown');
 const expired=summarizeProjectPreparation(r,{...options,now:NOW+TTL});assert.equal(expired.state,'expired');assert.equal(expired.ready,false);assert.equal(expired.percent,null);
});

test('malformed or inflated manifest counters cannot produce a green complete summary',async()=>{
 const f=fixture(),r=await run(f),options={scope:f.options.scope,drawings:f.records,now:NOW};
 for(const mutate of [v=>v.counts.pagesReady++,v=>v.drawings[0].pagesReady=0,v=>v.drawings[0].pdfReady=false,v=>v.drawings[0].failed=1,v=>v.drawings[0].id=v.drawings[1].id,v=>v.drawings[0].expiresAt=NOW]){
  const v=structuredClone(r);mutate(v);const summary=summarizeProjectPreparation(v,options);assert.equal(summary.ready,false);assert.equal(summary.percent,null);
 }
});

async function inventoryFixture(options={}){
 const f=fixture(options),snapshot=await run(f),{uid,projectId}=f.options.scope;
 const pinInventory=[];
 for(const drawing of f.records)for(let page=1;page<=snapshot.drawings.find(r=>r.id===drawing.id).pages;page++){
  const rows=f.storedPages.get(f.pagesKey(drawing,page));
  pinInventory.push({uid,projectId,drawingId:drawing.id,page,at:NOW,expiresAt:NOW+TTL,prepared:true,count:rows.length,bytes:JSON.stringify(rows).length*2,signature:JSON.stringify(rows.map(r=>[r.id,r.version,!!r.deleted])),targets:rows.filter(r=>!r.deleted&&(r.hasBefore||r.hasAfter||r.legacyImported)).map(r=>({id:r.id,version:r.version,page:r.page,hasBefore:r.hasBefore,hasAfter:r.hasAfter,legacyImported:r.legacyImported}))});
 }
 const photoInventory=[...f.storedMedia].map(([key,value])=>{const [drawingId,pinId,version]=key.split(':');return {uid,projectId,drawingId,pinId,version:Number(version),at:value.expiresAt-TTL,expiresAt:value.expiresAt,prepared:true,bytes:100,hasBefore:!!value.media.before,hasAfter:!!value.media.after,hasLegacy:!!value.media.legacy};});
 return {scope:f.options.scope,catalog:f.records,manifest:{v:1,uid,projectId,name:'Công trình',directory:{version:1,contractors:['A'],engineers:['B']},directoryAt:NOW,updatedAt:NOW,catalog:f.records,snapshot,verified:true},pinInventory,photoInventory,pdfDrawingIds:f.records.map(r=>r.id),grants:f.records.map(r=>({drawingId:r.id,size:r.size,state:'valid',expiresAt:NOW+TTL})),shellReady:true,resumeDrawingId:f.records[0].id,currentPageStale:false,directoryReady:true,storageError:false,now:NOW};
}

test('metadata-only project reconciliation covers every drawing, page and photo beyond old cache caps',async()=>{
 const input=await inventoryFixture({drawings:35,pages:2}),r=summarizeProjectInventory(input);
 assert.equal(r.ready,true);assert.equal(r.percent,100);assert.equal(r.pagesKnown,true);assert.equal(r.mediaKnown,true);
 assert.deepEqual(r.counts,{drawings:35,drawingsReady:35,pdfReady:35,grantsReady:35,pages:70,pagesReady:70,media:70,mediaReady:70});
 assert.equal(r.drawings.length,35);assert.equal(r.missing.length,0);assert(!JSON.stringify(r).includes('data:image'));
 assert(Object.isFrozen(r));assert(Object.isFrozen(r.counts));assert(Object.isFrozen(r.drawings));
});

test('project inventory is pure and ignores foreign account, project and drawing metadata',async()=>{
 const input=await inventoryFixture(),before=structuredClone(input);
 const foreignPhoto={...input.photoInventory[0],uid:'other'},foreignPage={...input.pinInventory[0],projectId:'other'};
 input.photoInventory.push(foreignPhoto,{...foreignPhoto,uid:input.scope.uid,drawingId:'foreign-drawing'});input.pinInventory.push(foreignPage);
 const copy=structuredClone(input),r=summarizeProjectInventory(input);
 assert.equal(r.ready,true);assert.equal(r.counts.media,input.manifest.snapshot.counts.media);assert.deepEqual(input,copy);
 const missing=structuredClone(before);missing.photoInventory[0].uid='other';const partial=summarizeProjectInventory(missing);assert.equal(partial.ready,false);assert.equal(partial.counts.mediaReady,before.photoInventory.length-1);assert(partial.missing.includes('media'));
});

test('a newer or older cached photo version never satisfies another required exact version',async()=>{
 for(const version of [0,2]){const input=await inventoryFixture({drawings:1,pages:1});input.photoInventory[0].version=version;const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert.equal(r.counts.mediaReady,0);}
});

test('required before/after/legacy flags are verified from photo metadata',async()=>{
 for(const flag of ['hasBefore','hasAfter','legacyImported']){
  const input=await inventoryFixture({drawings:1,pages:1}),target=input.pinInventory[0].targets[0],media=input.photoInventory[0];
  target[flag]=true;media[flag==='legacyImported'?'hasLegacy':flag]=false;
  const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert.equal(r.counts.mediaReady,0);assert(r.missing.includes('media'));
 }
});

test('an absent pin page prevents claiming known project media totals',async()=>{
 const input=await inventoryFixture({drawings:2,pages:2});input.pinInventory.pop();const r=summarizeProjectInventory(input);
 assert.equal(r.ready,false);assert.equal(r.pagesKnown,true);assert.equal(r.mediaKnown,false);assert.equal(r.counts.pages,4);assert.equal(r.counts.pagesReady,3);assert.equal(r.counts.media,3);assert(r.missing.includes('pins'));
});

test('unprotected temporary caches do not qualify a whole-project package as retained',async()=>{
 for(const key of ['pinInventory','photoInventory']){const input=await inventoryFixture({drawings:1,pages:1});input[key][0].prepared=false;const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert.equal(r.percent,null);assert(r.missing.includes(key==='pinInventory'?'pins':'media'));}
});

test('a changed catalog, drawing size or unknown page count cannot pass readiness',async()=>{
 for(const mutate of [i=>i.catalog.push({id:'new-drawing',name:'New',size:200}),i=>i.catalog[0].size++,i=>i.manifest.snapshot.drawings[0].pages=null]){
  const input=structuredClone(await inventoryFixture()),catalogBefore=projectDrawingSignature(input.catalog);mutate(input);const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert.equal(r.pagesKnown,false);assert.equal(r.catalogChanged,projectDrawingSignature(input.catalog)!==catalogBefore);
 }
 const input=await inventoryFixture();input.catalog=[...input.catalog].reverse();assert.equal(summarizeProjectInventory(input).ready,true);
});

test('old complete caches never mask a failed or unverified refresh',async()=>{
 for(const mutate of [i=>i.manifest.verified=false,i=>i.manifest.snapshot.complete=false,i=>i.manifest.snapshot.failed=1,i=>i.manifest.snapshot.cancelled=true]){
  const input=structuredClone(await inventoryFixture());mutate(input);const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert(r.missing.includes('verification'));assert.equal(r.counts.pagesReady,r.counts.pages);
 }
});

test('program, directory, remembered drawing and known newer current pins remain independent requirements',async()=>{
 for(const [field,value,code] of [['shellReady',false,'shell'],['directoryReady',false,'directory'],['resumeDrawingId','missing','resume'],['currentPageStale',true,'stale']]){
  const input=await inventoryFixture();input[field]=value;const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert(r.missing.includes(code));
 }
});

test('each drawing needs its exact PDF and independently validated current grant',async()=>{
 for(const mutate of [i=>i.pdfDrawingIds.pop(),i=>i.grants.pop(),i=>i.grants[0].size++,i=>i.grants[0].state='unknown',i=>i.grants[0].uid='other']){
  const input=structuredClone(await inventoryFixture());mutate(input);const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert(r.missing.includes('pdf')||r.missing.includes('grants'));
 }
});

test('expired grant, directory, pin page or photo prevents green status immediately',async()=>{
 for(const mutate of [i=>i.grants[0].expiresAt=NOW,i=>{i.manifest.directoryAt=NOW-TTL;},i=>{i.pinInventory[0].at=NOW-TTL;i.pinInventory[0].expiresAt=NOW;},i=>{i.photoInventory[0].at=NOW-TTL;i.photoInventory[0].expiresAt=NOW;}]){
  const input=structuredClone(await inventoryFixture());mutate(input);const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert.equal(r.state,'expired');assert.equal(r.percent,null);
 }
 const input=await inventoryFixture();input.photoInventory[0].at=NOW-TTL+2000;input.photoInventory[0].expiresAt=NOW+2000;assert.equal(summarizeProjectInventory(input).expiresAt,NOW+2000);
});

test('storage failures and malformed scoped metadata stay unknown instead of fabricating completeness',async()=>{
 for(const mutate of [i=>i.storageError=true,i=>i.pinInventory[0].targets[0].page=900,i=>i.photoInventory[0].key=['other',i.scope.projectId,i.catalog[0].id,'pin-1-0',1],i=>i.pinInventory.push(structuredClone(i.pinInventory[0])),i=>i.photoInventory[0].hasBefore='yes',i=>i.manifest.snapshot.drawings={},i=>i.pinInventory=null]){
  const input=structuredClone(await inventoryFixture());mutate(input);const r=summarizeProjectInventory(input);assert.equal(r.ready,false);assert.equal(r.state,'unknown');assert.equal(r.percent,null);
 }
});
