// Sequential, explicit project preparation. Callers provide authorization,
// network and durable-storage adapters; this module never sends queued edits.
const cleanId=value=>typeof value==='string'&&value.length>0&&value.length<=256;
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
const count=value=>Number.isSafeInteger(value)&&value>=0;
const codeOf=error=>String(error?.code||error?.name&&error.name!=='Error'&&error.name||error?.message||'offline_project_failed').slice(0,180);
const cancelled=()=>Object.assign(Error('offline_project_cancelled'),{code:'offline_project_cancelled'});
const fail=code=>{throw Object.assign(Error(code),{code});};
const revoked=error=>['permission-denied','project_forbidden','member_blocked','access_revoked'].includes(error?.code||error?.message);
const stopError=error=>revoked(error)||['QuotaExceededError','AbortError','TimeoutError'].includes(error?.name)||['resource-exhausted','unavailable','offline_storage_full'].includes(error?.code||error?.message);
const yieldTurn=()=>new Promise(resolve=>setTimeout(resolve,0));

function scopeOf(scope){
 if(!scope||!cleanId(scope.uid)||!cleanId(scope.projectId))fail('invalid_offline_project_scope');
 return {uid:scope.uid,projectId:scope.projectId};
}
function drawingList(drawings){
 if(!Array.isArray(drawings)||drawings.length===0)fail('offline_project_no_drawings');
 const seen=new Set();
 return drawings.map(item=>{
  if(!item||!cleanId(item.id)||seen.has(item.id)||!Number.isSafeInteger(item.size)||item.size<1)fail('invalid_offline_project_catalog');
  seen.add(item.id);
  return Object.freeze({...item});
 });
}
export function projectDrawingSignature(drawings){
 return JSON.stringify(drawingList(drawings).map(r=>[r.id,r.size,typeof r.name==='string'?r.name:'']).sort((a,b)=>a[0].localeCompare(b[0])));
}
const pageSignature=rows=>JSON.stringify(rows.map(r=>[r.id,r.version,!!r.deleted,!!r.hasBefore,!!r.hasAfter,!!r.legacyImported]).sort((a,b)=>a[0].localeCompare(b[0])));
export function projectPageSignature(rows){return pageSignature(rows);}
function confirmedRows(rows,page){
 if(!Array.isArray(rows))fail('offline_project_page_unconfirmed');
 const ids=new Set();
 for(const pin of rows){
  if(!pin||!cleanId(pin.id)||ids.has(pin.id)||pin.page!==page||pin.pending===true||!Number.isSafeInteger(pin.version)||pin.version<1)fail('offline_project_page_unconfirmed');
  ids.add(pin.id);
 }
 return rows;
}
const needsMedia=pin=>!pin.deleted&&(pin.hasBefore||pin.hasAfter||pin.legacyImported);
const exactPin=(expected,actual)=>actual&&actual.id===expected.id&&actual.version===expected.version&&actual.page===expected.page&&!actual.deleted&&!!actual.hasBefore===!!expected.hasBefore&&!!actual.hasAfter===!!expected.hasAfter&&!!actual.legacyImported===!!expected.legacyImported;

/**
 * Required adapters:
 * prepareShared() -> true or {ready:true, expiresAt?}
 * prepareDrawing(drawing) -> {pages, expiresAt}; PDF and grant must be verified.
 * loadPage(drawing, page) -> all server-confirmed rows (including an empty page).
 * savePage(drawing, page, rows) -> {expiresAt}; resolve only after durable readback.
 * loadMedia(drawing,pin) -> {media,expiresAt} or null.
 * fetchMedia(drawing,pin) -> {pin,media}; the pin must still have the exact version.
 * saveMedia(drawing,pin,media,{source,cachedExpiresAt}) -> {expiresAt}, after readback.
 * mediaComplete(pin,media) -> boolean, including required legacy report metadata.
 *
 * The caller retains original expiry when copying reused media into protected
 * storage. No view/drawing/page identity belongs in isCurrent: it represents the
 * captured account/project/access scope. Cancel, quota and permission failures
 * preserve all completed writes. Fatal errors are rethrown with .preparation.
 */
export async function runProjectPreparation(options={}){
 const scope=scopeOf(options.scope),drawings=drawingList(options.drawings),clock=options.clock||Date.now;
 const isCurrent=options.isCurrent||(()=>true),checkpoint=options.checkpoint||(()=>{}),onProgress=options.onProgress||(()=>{}),yieldTask=options.yieldTask||yieldTurn;
 for(const key of ['prepareShared','prepareDrawing','loadPage','savePage','loadMedia','fetchMedia','saveMedia','mediaComplete'])if(typeof options[key]!=='function')fail('missing_project_adapter_'+key);
 const startedAt=clock();if(!validTime(startedAt))fail('invalid_offline_project_clock');
 const model={v:1,...scope,catalogSignature:projectDrawingSignature(drawings),startedAt,checkedAt:startedAt,sharedReady:false,expiresAt:null,cancelled:false,failed:0,errors:[],drawings:drawings.map(r=>({id:r.id,size:r.size,pages:null,pagesReady:0,mediaTotal:0,mediaReady:0,pdfReady:false,grantReady:false,expiresAt:null,failed:0}))};
 let stage='shared',item=null,page=null,pin=null,fatal=null;const reported=new Map();
 const current=()=>{if(!isCurrent())throw cancelled();};
 const expiry=(value,row=null)=>{
  const now=clock();if(!validTime(value)||!validTime(now)||value<=now)fail('offline_project_expired');
  model.expiresAt=model.expiresAt===null?value:Math.min(model.expiresAt,value);
  if(row)row.expiresAt=row.expiresAt===null?value:Math.min(row.expiresAt,value);
  return value;
 };
 const snapshot=()=>{
  const now=clock(),rows=model.drawings.map(r=>Object.freeze({...r,complete:r.pdfReady&&r.grantReady&&Number.isSafeInteger(r.pages)&&r.pages>0&&r.pagesReady===r.pages&&r.mediaReady===r.mediaTotal&&r.failed===0&&validTime(r.expiresAt)&&r.expiresAt>now}));
  const totals={drawings:rows.length,drawingsReady:rows.filter(r=>r.complete).length,pages:rows.reduce((n,r)=>n+(r.pages||0),0),pagesReady:rows.reduce((n,r)=>n+r.pagesReady,0),media:rows.reduce((n,r)=>n+r.mediaTotal,0),mediaReady:rows.reduce((n,r)=>n+r.mediaReady,0)};
  const complete=model.sharedReady&&!model.cancelled&&model.failed===0&&rows.every(r=>r.complete)&&validTime(now)&&now>=startedAt&&validTime(model.expiresAt)&&model.expiresAt>now;
  return Object.freeze({...model,checkedAt:now,complete,percent:complete?100:null,stage,drawingId:item?.id||null,page,pinId:pin?.id||null,counts:Object.freeze(totals),drawings:Object.freeze(rows),errors:Object.freeze(model.errors.map(x=>Object.freeze({...x})))});
 };
 const report=()=>{const result=snapshot();onProgress(result);return result;};
 const saveCheckpoint=async()=>{current();await checkpoint(snapshot());current();};
 const recordError=error=>{
  const event=JSON.stringify([stage,item?.id||null,page,pin?.id||null]);
  if(reported.get(error)===event)return;
  reported.set(error,event);
  model.failed++;const row=item&&model.drawings.find(x=>x.id===item.id);if(row)row.failed++;
  if(model.errors.length<20)model.errors.push({stage,drawingId:item?.id||null,page,pinId:pin?.id||null,code:codeOf(error)});
 };
 const handle=error=>{
  if(error?.code==='offline_project_cancelled'||!isCurrent())throw cancelled();
  recordError(error);
  if(stopError(error)||options.shouldStop?.(error)===true)throw error;
 };
 try{
  current();report();
  const shared=await options.prepareShared();current();
  if(shared!==true&&shared?.ready!==true)fail('offline_project_shared_incomplete');
  model.sharedReady=true;if(shared?.expiresAt!==undefined)expiry(shared.expiresAt);
  await saveCheckpoint();
  for(let index=0;index<drawings.length;index++){
   current();item=drawings[index];const row=model.drawings[index];page=pin=null;stage='drawing';report();
   try{
    const prepared=await options.prepareDrawing(item);current();
    if(!prepared||!Number.isSafeInteger(prepared.pages)||prepared.pages<1||prepared.pages>10000||prepared.pdfReady===false||prepared.grantReady===false)fail('offline_project_drawing_incomplete');
    expiry(prepared.expiresAt,row);row.pages=prepared.pages;row.pdfReady=row.grantReady=true;
   }catch(error){handle(error);await saveCheckpoint();report();continue;}
   for(page=1;page<=row.pages;page++){
    current();pin=null;stage='page';report();
    try{
     const rows=confirmedRows(await options.loadPage(item,page),page);current();
     const targets=rows.filter(needsMedia);row.mediaTotal+=targets.length;
     const stored=await options.savePage(item,page,rows);current();
     expiry(stored?.expiresAt,row);row.pagesReady++;
     for(const target of targets){
      current();pin=target;stage='media';report();
      try{
       let source='cache',candidate=await options.loadMedia(item,pin);current();
       if(!candidate||!validTime(candidate.expiresAt)||candidate.expiresAt<=clock()||options.mediaComplete(pin,candidate.media)!==true){
        source='network';const fetched=await options.fetchMedia(item,pin);current();
        if(!exactPin(pin,fetched?.pin))fail('offline_project_pin_changed');
        if(options.mediaComplete(pin,fetched.media)!==true)fail('offline_project_media_incomplete');
        candidate={media:fetched.media,expiresAt:null};
       }
       const persisted=await options.saveMedia(item,pin,candidate.media,{source,cachedExpiresAt:candidate.expiresAt});current();
       if(source==='cache'&&persisted?.expiresAt>candidate.expiresAt)fail('offline_project_reused_media_renewed');
       expiry(persisted?.expiresAt,row);row.mediaReady++;
      }catch(error){handle(error);}
      await yieldTask();current();
     }
    }catch(error){handle(error);}
    pin=null;stage='page';await saveCheckpoint();report();await yieldTask();current();
   }
   page=pin=null;stage='drawing';await saveCheckpoint();report();
  }
  stage='verify';item=page=pin=null;report();current();
 }catch(error){
  if(error?.code==='offline_project_cancelled'||!isCurrent())model.cancelled=true;
  else {fatal=error;recordError(error);}
 }
 stage=model.cancelled?'cancelled':fatal?'stopped':'complete';item=page=pin=null;
 let result=snapshot();
 // Never checkpoint into a different account/project after cancellation.
 if(isCurrent()){
  try{await checkpoint(result);}catch(error){recordError(error);fatal=fatal||error;stage='stopped';result=snapshot();}
 }
 onProgress(result);
 if(fatal){try{fatal.preparation=result;}catch{}throw fatal;}
 return result;
}

// This is a presentation summary, not authorization or proof of stored bytes.
// Supply a manifest that has just been reconciled with local cache metadata.
export function summarizeProjectPreparation(manifest,{scope,drawings,now=Date.now()}={}){
 let valid=false;
 try{const s=scopeOf(scope);valid=manifest?.v===1&&manifest.uid===s.uid&&manifest.projectId===s.projectId&&manifest.catalogSignature===projectDrawingSignature(drawings)&&validTime(manifest.checkedAt)&&validTime(now)&&manifest.checkedAt<=now&&Array.isArray(manifest.drawings)&&manifest.drawings.length===drawings.length;}catch{}
 const empty=Object.freeze({drawings:Array.isArray(drawings)?drawings.length:0,drawingsReady:0,pages:0,pagesReady:0,media:0,mediaReady:0});
 if(!valid)return Object.freeze({state:'unknown',ready:false,percent:null,counts:empty,expiresAt:null});
 const c=manifest.counts;
 const expected=new Map(drawings.map(r=>[r.id,r.size])),seen=new Set();
 const rowsValid=manifest.drawings.every(r=>{
  if(!r||seen.has(r.id)||expected.get(r.id)!==r.size||![r.pagesReady,r.mediaTotal,r.mediaReady,r.failed].every(count)||(r.pages!==null&&(!Number.isSafeInteger(r.pages)||r.pages<1||r.pages>10000))||r.pagesReady>(r.pages||0)||r.mediaReady>r.mediaTotal)return false;
  seen.add(r.id);return true;
 });
 const computed=rowsValid?{drawings:manifest.drawings.length,drawingsReady:manifest.drawings.filter(r=>r.complete===true).length,pages:manifest.drawings.reduce((n,r)=>n+(r.pages||0),0),pagesReady:manifest.drawings.reduce((n,r)=>n+r.pagesReady,0),media:manifest.drawings.reduce((n,r)=>n+r.mediaTotal,0),mediaReady:manifest.drawings.reduce((n,r)=>n+r.mediaReady,0)}:null;
 const countsValid=computed&&c&&Object.keys(computed).every(k=>count(c[k])&&c[k]===computed[k]);
 const times=[manifest.expiresAt,...manifest.drawings.map(r=>r?.expiresAt)].filter(validTime),expiresAt=times.length?Math.min(...times):null;
 const expired=expiresAt!==null&&expiresAt<=now;
 const ready=!!(countsValid&&manifest.complete===true&&manifest.sharedReady===true&&manifest.cancelled!==true&&manifest.failed===0&&!expired&&expiresAt!==null&&expiresAt>now&&c.drawingsReady===c.drawings&&c.pages>0&&c.pagesReady===c.pages&&c.mediaReady===c.media&&manifest.drawings.every(r=>r.pdfReady===true&&r.grantReady===true&&r.failed===0&&r.pagesReady===r.pages&&r.mediaReady===r.mediaTotal&&validTime(r.expiresAt)&&r.expiresAt>now));
 return Object.freeze({state:expired?'expired':ready?'ready':countsValid?'partial':'unknown',ready,percent:ready?100:null,counts:countsValid?Object.freeze({...c}):empty,expiresAt});
}

/** Reconcile a project package against fresh, scoped metadata-only inventories.
 * The inventories must come from the cache's read-only inventory(), which also
 * verifies each underlying record exists. This function does no I/O and does
 * not grant access. It never counts an unrelated account, project or version.
 */
export function summarizeProjectInventory(input={}){
 const {manifest,scope,catalog,pinInventory,photoInventory,pdfDrawingIds,grants,shellReady,resumeDrawingId,currentPageStale=false,directoryReady=false,storageError=false,freshness={known:true,token:''},now=Date.now()}=input;
 const missing=new Set(),times=[],rows=[];let unknown=storageError===true,expired=false,catalogChanged=false,pagesKnown=true,mediaKnown=true;
 const counts={drawings:Array.isArray(catalog)?catalog.length:0,drawingsReady:0,pdfReady:0,grantsReady:0,pages:0,pagesReady:0,media:0,mediaReady:0};
 const finish=ready=>Object.freeze({ready:!!ready,state:unknown?'unknown':expired?'expired':ready?'ready':'partial',percent:ready?100:null,counts:Object.freeze(counts),pagesKnown,mediaKnown,expiresAt:times.length?Math.min(...times):null,missing:Object.freeze([...missing]),drawings:Object.freeze(rows),catalogChanged});
 let expected,signature;
 try{scopeOf(scope);expected=drawingList(catalog);signature=projectDrawingSignature(expected);if(!validTime(now))throw Error('clock');}
 catch{unknown=true;pagesKnown=mediaKnown=false;missing.add('manifest');return finish(false);}
 const expectedIds=new Set(expected.map(r=>r.id));
 const baseValid=manifest?.v===1&&manifest.uid===scope.uid&&manifest.projectId===scope.projectId&&manifest.snapshot?.v===1&&manifest.snapshot.uid===scope.uid&&manifest.snapshot.projectId===scope.projectId&&Array.isArray(manifest.snapshot.drawings);
 if(!baseValid){unknown=true;missing.add('manifest');}
 if(baseValid){
  try{catalogChanged=projectDrawingSignature(manifest.catalog)!==signature||manifest.snapshot.catalogSignature!==signature;}catch{catalogChanged=true;}
  if(catalogChanged)missing.add('catalog');
 }
 const snapshot=baseValid?manifest.snapshot:null;
 if(!baseValid||manifest.verified!==true||snapshot.complete!==true||snapshot.cancelled===true||snapshot.failed!==0)missing.add('verification');
 const savedToken=manifest?.freshnessToken??'',validFreshnessToken=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{0,180}$/.test(value);
 if(freshness?.known!==true||!validFreshnessToken(freshness.token)||!validFreshnessToken(savedToken)){unknown=true;missing.add('updates');}
 else if(freshness.token!==savedToken)missing.add('updates');
 const noteExpiry=value=>{if(validTime(value)){times.push(value);if(value<=now)expired=true;}};
 if(snapshot)noteExpiry(snapshot.expiresAt);
 if(directoryReady!==true||!baseValid||!validTime(manifest.directoryAt)||manifest.directoryAt>now||now-manifest.directoryAt>=8*3600000)missing.add('directory');
 if(baseValid&&validTime(manifest.directoryAt))noteExpiry(manifest.directoryAt+8*3600000);
 if(shellReady!==true)missing.add('shell');
 if(!expectedIds.has(resumeDrawingId))missing.add('resume');
 if(currentPageStale===true)missing.add('stale');else if(currentPageStale!==false){unknown=true;missing.add('stale');}
 if(storageError===true)missing.add('storage');
 const inventoryScope=value=>value?.uid===scope.uid&&value.projectId===scope.projectId;
 const timeValid=value=>validTime(value?.at)&&value.at<=now&&validTime(value.expiresAt)&&value.expiresAt===value.at+8*3600000&&value.expiresAt>now;
 const photos=new Map(),pages=new Map(),drawingInfo=new Map(),grantInfo=new Map();
 const putUnique=(map,key,value)=>{if(map.has(key)){unknown=true;missing.add('storage');return;}map.set(key,value);};
 if(!Array.isArray(pinInventory)||!Array.isArray(photoInventory)||!Array.isArray(pdfDrawingIds)||!Array.isArray(grants)){unknown=true;missing.add('storage');}
 for(const value of Array.isArray(photoInventory)?photoInventory:[]){
  if(!inventoryScope(value)||!expectedIds.has(value.drawingId))continue;
  if(!cleanId(value.pinId)||!Number.isSafeInteger(value.version)||value.version<1||![value.hasBefore,value.hasAfter,value.hasLegacy].every(x=>typeof x==='boolean')){unknown=true;missing.add('storage');continue;}
  const key=JSON.stringify([value.drawingId,value.pinId,value.version]);
  if(value.key!==undefined&&JSON.stringify(value.key)!==JSON.stringify([scope.uid,scope.projectId,value.drawingId,value.pinId,value.version])){unknown=true;missing.add('storage');continue;}
  putUnique(photos,key,value);
 }
 for(const value of Array.isArray(pinInventory)?pinInventory:[]){
  if(!inventoryScope(value)||!expectedIds.has(value.drawingId))continue;
  if(!Number.isSafeInteger(value.page)||value.page<1||value.page>10000||!count(value.count)||!Array.isArray(value.targets)||value.targets.length>value.count){unknown=true;missing.add('storage');continue;}
  if(value.key!==undefined&&JSON.stringify(value.key)!==JSON.stringify([scope.uid,scope.projectId,value.drawingId,value.page])){unknown=true;missing.add('storage');continue;}
  const seen=new Set();let valid=true;
  for(const target of value.targets){
   if(!target||!cleanId(target.id)||seen.has(target.id)||!Number.isSafeInteger(target.version)||target.version<1||target.page!==value.page||![target.hasBefore,target.hasAfter,target.legacyImported].every(x=>typeof x==='boolean')||!needsMedia(target)){valid=false;break;}
   seen.add(target.id);
  }
  if(!valid){unknown=true;missing.add('storage');continue;}
  putUnique(pages,JSON.stringify([value.drawingId,value.page]),value);
 }
 for(const value of snapshot?.drawings||[]){if(value&&expectedIds.has(value.id))putUnique(drawingInfo,value.id,value);}
 for(const value of Array.isArray(grants)?grants:[]){
  if(!value||!expectedIds.has(value.drawingId))continue;
  if(value.uid!==undefined&&value.uid!==scope.uid||value.projectId!==undefined&&value.projectId!==scope.projectId)continue;
  putUnique(grantInfo,value.drawingId,value);
 }
 const pdfs=new Set(Array.isArray(pdfDrawingIds)?pdfDrawingIds:[]);
 for(const drawing of expected){
  const info=drawingInfo.get(drawing.id),g=grantInfo.get(drawing.id);
  const known=!!info&&info.size===drawing.size&&Number.isSafeInteger(info.pages)&&info.pages>0&&info.pages<=10000;
  const row={id:drawing.id,pages:known?info.pages:null,pagesReady:0,media:0,mediaReady:0,pdfReady:pdfs.has(drawing.id),grantReady:!!g&&g.size===drawing.size&&g.state==='valid'&&validTime(g.expiresAt)&&g.expiresAt>now,ready:false};
  if(g?.size===drawing.size&&['valid','expired'].includes(g.state))noteExpiry(g.expiresAt);
  if(row.pdfReady)counts.pdfReady++;else missing.add('pdf');
  if(row.grantReady){counts.grantsReady++;noteExpiry(g.expiresAt);}else{missing.add('grants');if(g?.state==='expired'||g?.state==='valid'&&validTime(g.expiresAt)&&g.expiresAt<=now)expired=true;}
  if(!known){pagesKnown=mediaKnown=false;missing.add('pins');rows.push(Object.freeze(row));continue;}
  counts.pages+=info.pages;
  for(let n=1;n<=info.pages;n++){
   const record=pages.get(JSON.stringify([drawing.id,n]));
   if(!record||!timeValid(record)||record.prepared!==true){mediaKnown=false;missing.add('pins');if(record&&validTime(record.expiresAt)&&record.expiresAt<=now)expired=true;continue;}
   row.pagesReady++;counts.pagesReady++;noteExpiry(record.expiresAt);
   for(const target of record.targets){
    row.media++;counts.media++;
    const media=photos.get(JSON.stringify([drawing.id,target.id,target.version]));
    if(media&&timeValid(media)&&media.prepared===true&&(!target.hasBefore||media.hasBefore)&&(!target.hasAfter||media.hasAfter)&&(!target.legacyImported||media.hasLegacy)){row.mediaReady++;counts.mediaReady++;noteExpiry(media.expiresAt);}
    else{missing.add('media');if(media&&validTime(media.expiresAt)&&media.expiresAt<=now)expired=true;}
   }
  }
  row.ready=row.pdfReady&&row.grantReady&&row.pagesReady===info.pages&&row.mediaReady===row.media;
  if(row.ready)counts.drawingsReady++;
  rows.push(Object.freeze(row));
 }
 const ready=baseValid&&!catalogChanged&&!unknown&&!expired&&missing.size===0&&pagesKnown&&mediaKnown&&counts.drawingsReady===expected.length;
 return finish(ready);
}
