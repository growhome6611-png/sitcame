// Preferences and one bounded synchronization pass. No network/storage queue logic.
export const MANUAL='manual',AUTO='auto';
export const SYNC_MODE_PREFIX='sitecam_sync_mode_v1:';
const validUid=uid=>typeof uid==='string'&&uid.length>0&&uid.length<=128;
export function storageKey(uid){if(!validUid(uid))throw Error('sync_identity_required');return SYNC_MODE_PREFIX+encodeURIComponent(uid);}
function browserStorage(){try{return globalThis.localStorage;}catch{return null;}}
export function createSyncPolicy({storage=browserStorage()}={}){
 const fallback=new Map();
 function mode(uid){
  if(!validUid(uid)||fallback.has(uid))return MANUAL;
  try{return storage?.getItem(storageKey(uid))===AUTO?AUTO:MANUAL;}catch{return MANUAL;}
 }
 function setMode(uid,value){
  if(!validUid(uid))throw Error('sync_identity_required');
  if(value!==MANUAL&&value!==AUTO)throw Error('sync_mode_invalid');
  try{
   if(!storage?.setItem||!storage?.getItem)throw Error('unavailable');
   const key=storageKey(uid);storage.setItem(key,value);
   if(storage.getItem(key)!==value)throw Error('unconfirmed');
   fallback.delete(uid);return value;
  }catch{fallback.set(uid,MANUAL);throw Error('sync_preference_unavailable');}
 }
 return Object.freeze({mode,setMode,allowsBackground:uid=>mode(uid)===AUTO,storageKey});
}

const partial=result=>!!result&&(result.partial===true||result.complete===false||['remaining','pending','blocked','conflicts','failed'].some(k=>Number.isFinite(result[k])&&result[k]>0));
const copy=result=>result&&typeof result==='object'?Object.freeze({...result}):result??null;
export function createSyncRunner({upload,refresh,onState=()=>{},clock=Date.now}={}){
 if(typeof upload!=='function'||typeof refresh!=='function')throw TypeError('sync_adapters_required');
 let active=null,last=Object.freeze({status:'idle',phase:null,uid:'',startedAt:null,finishedAt:null,upload:null,refresh:null,progress:null,error:null});
 function publish(job,patch){
  if(active!==job)return;
  last=Object.freeze({...last,...patch});
  try{onState(last);}catch{/* Rendering errors must not restart or duplicate an upload. */}
 }
 function current(job){if(active!==job||job.controller.signal.aborted)return false;try{return job.alive()===true;}catch{return false;}}
 function finish(job,status,error=null){
  const result=Object.freeze({status,uid:job.uid,startedAt:job.startedAt,finishedAt:clock(),upload:job.upload,refresh:job.refresh,error});
  if(active===job){
   last=Object.freeze({...last,...result,phase:null,progress:null});active=null;
   try{onState(last);}catch{/* The completed transfer is not retried for a UI error. */}
  }
  return result;
 }
 async function execute(job){
  const ctx=Object.freeze({uid:job.uid,signal:job.controller.signal,isCurrent:()=>current(job),progress:value=>{if(current(job))publish(job,{progress:copy(value)});}});
  try{
   if(!current(job))return finish(job,'cancelled');
   publish(job,{status:'running',phase:'upload',uid:job.uid,startedAt:job.startedAt,finishedAt:null,upload:null,refresh:null,progress:null,error:null});
   if(!current(job))return finish(job,'cancelled');
   job.upload=copy(await upload(ctx));
   if(!current(job))return finish(job,'cancelled');
   publish(job,{phase:'refresh',upload:job.upload,progress:null});
   if(!current(job))return finish(job,'cancelled');
   job.refresh=copy(await refresh(ctx));
   if(!current(job))return finish(job,'cancelled');
   return finish(job,partial(job.upload)||partial(job.refresh)?'partial':'complete');
  }catch(error){return finish(job,current(job)?(job.upload===null?'failed':'partial'):'cancelled',error);}
 }
 function cancel(){if(active)active.controller.abort();}
 function run({uid,alive=()=>true}={}){
  if(!validUid(uid))return Promise.reject(Error('sync_identity_required'));
  if(typeof alive!=='function')return Promise.reject(TypeError('sync_alive_required'));
  if(active&&active.uid===uid&&current(active))return active.promise;
  if(active)active.controller.abort();
  const job={uid,alive,controller:new AbortController(),startedAt:clock(),upload:null,refresh:null,promise:null};
  active=job;
  // Set the promise before invoking adapters or UI callbacks, including reentrant clicks.
  job.promise=Promise.resolve().then(()=>execute(job));
  return job.promise;
 }
 return Object.freeze({run,cancel,state:()=>last,busy:()=>active!==null});
}
