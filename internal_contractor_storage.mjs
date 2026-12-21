import {verifyOfflineGrant} from './internal_offline_verify.mjs';

const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const fail=code=>{throw Error(code);};
const JPEG=/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
export const validPhoto=value=>typeof value==='string'&&value.length<=64000&&JPEG.test(value);
export const sameContractorScope=(a,b)=>!!a&&!!b&&a.id===b.id&&a.contractor===b.contractor&&
 a.fullDrawings===b.fullDrawings&&(a.generation||0)===(b.generation||0);
const drawingKey=(pack,id)=>[pack.uid,pack.projectId,pack.revision,id];
const outboxKey=op=>[op.uid,op.projectId,op.drawingId,op.pinId];

export function createContractorStorage({indexedDB=globalThis.indexedDB,uid,publicKey,clock=()=>Date.now()}){
 if(!validId(uid))fail('invalid_offline_scope');
 let database;
 function open(){
  return database??=(new Promise((resolve,reject)=>{
   const req=indexedDB.open('sitecam_contractor_offline_v1',1);
   req.onupgradeneeded=()=>{
    const db=req.result;
    db.createObjectStore('projects',{keyPath:'key'}).createIndex('uid','uid');
    db.createObjectStore('drawings',{keyPath:'key'}).createIndex('revision','revision');
    db.createObjectStore('outbox',{keyPath:'key'}).createIndex('uid','uid');
   };
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();database=null;};resolve(db);};
   req.onerror=req.onblocked=()=>reject(req.error||Error('Không mở được bộ nhớ ngoại tuyến.'));
  }).catch(error=>{database=null;throw error;}));
 }
 async function transaction(names,mode,run){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(names,mode);
   let result,problem;
   const stores=Object.fromEntries(names.map(name=>[name,tx.objectStore(name)]));
   const get=(request,receive)=>{request.onsuccess=()=>{
    try{receive(request.result);}catch(error){problem=error;tx.abort();}
   };};
   tx.oncomplete=()=>resolve(result);
   tx.onabort=tx.onerror=()=>reject(problem||tx.error||Error('Không lưu được dữ liệu ngoại tuyến.'));
   try{run(stores,get,value=>{result=value;});}catch(error){problem=error;tx.abort();}
  });
 }
 const read=(store,key)=>transaction([store],'readonly',(s,get,set)=>get(s[store].get(key),set));
 const cleanRevision=(store,revision)=>{
  const req=store.index('revision').openCursor(revision);
  req.onsuccess=()=>{const row=req.result;if(row){if(row.value.uid===uid)row.delete();row.continue();}};
 };
 function verify(grant,projectId){
  return verifyOfflineGrant(grant,{publicKey,uid,projectId,contractor:true,now:clock()});
 }
 function checkEntry(pack,drawing,entry){
  if(!entry||entry.uid!==uid||entry.revision!==pack.revision||entry.id!==drawing.id||
   !Array.isArray(entry.pins)||entry.pins.length>200||typeof entry.media!=='object'||!entry.media)fail('invalid_offline_drawing');
  if(drawing.viewPdf?(!(entry.bytes instanceof Uint8Array)||entry.bytes.byteLength!==drawing.size||!pack.profile.fullDrawings):entry.bytes!==null)fail('invalid_offline_drawing');
  const ids=new Set();
  for(const pin of entry.pins){
   if(!validId(pin?.id)||ids.has(pin.id)||!Number.isSafeInteger(pin.version)||pin.version<1||
    !Number.isSafeInteger(pin.page)||pin.page<1||pin.page>10000||pin.contractor!==pack.profile.contractor||
    typeof pin.description!=='string'||pin.description.length>2000||!['open','progress','closed'].includes(pin.state))fail('invalid_offline_pin');
   const pictures=entry.media[pin.id];
   if(pin.hasBefore&&!validPhoto(pictures?.before)||pin.hasAfter&&!validPhoto(pictures?.after))fail('invalid_offline_photo');
   ids.add(pin.id);
  }
  return entry;
 }
 async function unpack(value){
  if(value?.uid!==uid||!validId(value.projectId)||!validId(value.revision)||!Array.isArray(value.drawings)||value.drawings.length>100)return null;
  try{
   const signed=await verify(value.envelope,value.projectId);
   const profile={...signed.contractor,generation:signed.generation};
   const seen=new Set();
   for(const d of value.drawings){
    if(!validId(d?.id)||seen.has(d.id)||typeof d.name!=='string'||!d.name||d.name.length>180||
     d.viewPdf&&(!profile.fullDrawings||!Number.isSafeInteger(d.size)||d.size<5||d.size>24*1024*1024))return null;
    seen.add(d.id);
   }
   return {...value,profile,expiry:signed.exp};
  }catch{return null;}
 }
 function start(profile,drawings){
  if(!validId(profile?.id)||!Array.isArray(drawings)||drawings.length>100)fail('invalid_offline_scope');
  return {uid,projectId:profile.id,revision:crypto.randomUUID(),startedAt:clock(),profile,drawings};
 }
 async function saveDrawing(pack,drawing,bytes,pins,media){
  const row={key:drawingKey(pack,drawing.id),uid,id:drawing.id,revision:pack.revision,bytes,pins,media};
  checkEntry(pack,drawing,row);
  return transaction(['drawings'],'readwrite',s=>s.drawings.put(row));
 }
 async function publish(pack,envelope){
  const value={key:[uid,pack.projectId],uid,projectId:pack.projectId,revision:pack.revision,startedAt:pack.startedAt,
   envelope,drawings:pack.drawings,preferredDrawingId:pack.drawings.some(row=>row.id===pack.preferredDrawingId)?pack.preferredDrawingId:''};
  const verified=await unpack(value);
  if(!verified||!sameContractorScope(verified.profile,pack.profile))fail('offline_grant_invalid');
  return transaction(['projects','drawings'],'readwrite',(s,get,set)=>{
   get(s.projects.get(value.key),previous=>{
    if(previous?.revision!==pack.revision&&previous?.startedAt>=pack.startedAt)fail('Đã có bản ngoại tuyến mới hơn.');
    let remaining=pack.drawings.length;
    if(!remaining)fail('invalid_offline_drawing');
    for(const drawing of pack.drawings)get(s.drawings.getKey(drawingKey(pack,drawing.id)),key=>{
     if(!key||clock()>=verified.expiry)fail('invalid_offline_drawing');
     if(--remaining)return;
     s.projects.put(value);
     if(previous?.revision&&previous.revision!==value.revision)cleanRevision(s.drawings,previous.revision);
     set(verified);
    });
   });
  });
 }
 const discard=pack=>transaction(['drawings'],'readwrite',s=>cleanRevision(s.drawings,pack.revision));
 async function removeProject(projectId){
  return transaction(['projects','drawings'],'readwrite',(s,get)=>{
   const key=[uid,projectId];
   get(s.projects.get(key),old=>{if(old?.revision)cleanRevision(s.drawings,old.revision);s.projects.delete(key);});
  });
 }
 async function list(){
  const stored=await transaction(['projects'],'readonly',(s,get,set)=>get(s.projects.index('uid').getAll(uid),set));
  return (await Promise.all(stored.map(unpack))).filter(Boolean);
 }
 async function loadDrawing(pack,id){
  if(pack?.uid!==uid||clock()>=pack.expiry)return null;
  const drawing=pack.drawings.find(row=>row.id===id);
  if(!drawing)return null;
  const value=await read('drawings',drawingKey(pack,id));
  if(clock()>=pack.expiry||!value)return null;
  return checkEntry(pack,drawing,value);
 }
 async function enqueue(value,{replace=false}={}){
  if(![value.projectId,value.drawingId,value.pinId,value.operationId].every(validId)||
   !validPhoto(value.after)||!Number.isSafeInteger(value.version)||value.version<1||typeof value.contractor!=='string')fail('invalid_photo');
  const op={...value,uid,queuedAt:clock(),blocked:''};
  op.key=outboxKey(op);
  return transaction(['outbox'],'readwrite',(s,get)=>{
   get(s.outbox.get(op.key),previous=>{
    if(previous&&(!replace||!previous.blocked))fail('contractor_photo_pending');
    get(s.outbox.index('uid').count(uid),count=>{
     if(count>=100&&!previous)fail('contractor_outbox_full');
     s.outbox.put(op);
    });
   });
  });
 }
 const pending=()=>transaction(['outbox'],'readonly',(s,get,set)=>get(s.outbox.index('uid').getAll(uid),set));
 function finish(op,blocked=''){
  if(op.uid!==uid)return;
  return transaction(['outbox'],'readwrite',(s,get)=>{
   const key=outboxKey(op);
   get(s.outbox.get(key),current=>{
    if(current?.operationId!==op.operationId)return;
    if(blocked)s.outbox.put({...current,blocked});else s.outbox.delete(key);
   });
  });
 }
 return {start,saveDrawing,publish,discard,removeProject,list,loadDrawing,enqueue,pending,finish};
}
