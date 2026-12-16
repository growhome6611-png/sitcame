// Small change markers only. They never contain pins, photos, queued edits or
// access grants, and never make an offline package ready by themselves.
export const PROJECT_FRESHNESS_PREFIX='sitecam:offline-freshness:v1:';
const reasons=new Set(['write','pins','catalog','directory']);
const cleanId=value=>typeof value==='string'&&value.length>0&&value.length<=256&&!/[\u0000-\u001f\u007f]/.test(value);
const validToken=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,180}$/.test(value);
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
const storageDefault=()=>{try{return globalThis.localStorage;}catch{return null;}};
const fail=code=>{throw Object.assign(Error(code),{code});};
const empty=()=>Object.freeze({known:true,token:'',at:null,reason:null});
const unknown=()=>Object.freeze({known:false,token:null,at:null,reason:null});
const result=value=>Object.freeze({known:true,token:value.token,at:value.at,reason:value.reason});

function scopeOf(value){
 if(!cleanId(value?.uid)||!cleanId(value?.projectId))fail('invalid_project_freshness_scope');
 return {uid:value.uid,projectId:value.projectId};
}
const keyOf=scope=>PROJECT_FRESHNESS_PREFIX+JSON.stringify([scope.uid,scope.projectId]);
function keyScope(key){
 if(typeof key!=='string'||!key.startsWith(PROJECT_FRESHNESS_PREFIX))return null;
 try{const value=JSON.parse(key.slice(PROJECT_FRESHNESS_PREFIX.length));return Array.isArray(value)&&value.length===2?scopeOf({uid:value[0],projectId:value[1]}):null;}catch{return null;}
}
function parse(raw,scope,now){
 if(typeof raw!=='string'||raw.length>4096||!validTime(now))return null;
 try{
  const value=JSON.parse(raw);
  if(!value||Array.isArray(value)||value.v!==1||value.uid!==scope.uid||value.projectId!==scope.projectId||!validToken(value.token)||!validTime(value.at)||value.at>now||!reasons.has(value.reason))return null;
  if(Object.keys(value).some(key=>!['v','uid','projectId','token','at','reason'].includes(key)))return null;
  return value;
 }catch{return null;}
}

/**
 * Capture read(scope).token at the start of explicit project preparation and
 * store it as manifest.freshnessToken. Compare with a fresh read at every
 * readiness check. Never clear a marker when preparation finishes: another
 * tab may have invalidated it while that preparation was still running.
 *
 * A failed invalidation leaves this instance's scope unknown until a later
 * invalidate succeeds and is read back, or access teardown clears it. Callers
 * must also invalidate/remove their saved manifest on write failure if they
 * need the failure to survive a reload; unavailable storage cannot promise it.
 */
export function createProjectFreshness({storage=storageDefault(),clock=Date.now,token=()=>globalThis.crypto.randomUUID()}={}){
 const failedScopes=new Set();
 function read(value){
  const scope=scopeOf(value),key=keyOf(scope);
  if(failedScopes.has(key))return unknown();
  try{
   if(typeof storage?.getItem!=='function')return unknown();
   const now=clock();if(!validTime(now))return unknown();
   const raw=storage.getItem(key);
   if(raw===null)return empty();
   const saved=parse(raw,scope,now);return saved?result(saved):unknown();
  }catch{return unknown();}
 }
 function invalidate(value,reason){
  const scope=scopeOf(value),key=keyOf(scope);
  // Poison first: failures must not reveal a previously green package.
  failedScopes.add(key);
  if(!reasons.has(reason))fail('invalid_project_freshness_reason');
  if(typeof storage?.getItem!=='function'||typeof storage?.setItem!=='function')fail('project_freshness_storage_unavailable');
  const at=clock(),next=token();
  if(!validTime(at))fail('invalid_project_freshness_clock');
  if(!validToken(next))fail('invalid_project_freshness_token');
  const previous=storage.getItem(key);
  // Every change needs a new token, even with a fixed clock or injected source.
  if(parse(previous,scope,at)?.token===next)fail('project_freshness_token_reused');
  const saved={v:1,...scope,token:next,at,reason},raw=JSON.stringify(saved);
  storage.setItem(key,raw);
  if(storage.getItem(key)!==raw)fail('project_freshness_write_unconfirmed');
  const confirmedAt=clock();
  if(!validTime(confirmedAt)||confirmedAt<at)fail('invalid_project_freshness_clock');
  failedScopes.delete(key);
  return result(saved);
 }
 // Access/account teardown only. Project preparation must never call clear().
 function clear(uid,projectId=null){
  if(!cleanId(uid))fail('invalid_project_freshness_scope');
  if(projectId!==null){
   const key=keyOf(scopeOf({uid,projectId}));failedScopes.add(key);
   if(typeof storage?.removeItem!=='function'||typeof storage?.getItem!=='function')fail('project_freshness_storage_unavailable');
   storage.removeItem(key);
   if(storage.getItem(key)!==null)fail('project_freshness_clear_unconfirmed');
   failedScopes.delete(key);return true;
  }
  if(typeof storage?.key!=='function'||typeof storage?.removeItem!=='function'||typeof storage?.getItem!=='function')fail('project_freshness_storage_unavailable');
  const collect=()=>{
   const length=storage.length;if(!Number.isSafeInteger(length)||length<0)fail('project_freshness_storage_unavailable');
   const keys=[];for(let i=0;i<length;i++){const key=storage.key(i);if(keyScope(key)?.uid===uid)keys.push(key);}return keys;
  };
  for(const key of collect()){failedScopes.add(key);storage.removeItem(key);if(storage.getItem(key)!==null)fail('project_freshness_clear_unconfirmed');failedScopes.delete(key);}
  const remaining=collect();for(const key of remaining)failedScopes.add(key);
  if(remaining.length)fail('project_freshness_clear_unconfirmed');
  for(const key of failedScopes)if(keyScope(key)?.uid===uid){if(storage.getItem(key)!==null)fail('project_freshness_clear_unconfirmed');failedScopes.delete(key);}
  return true;
 }
 return Object.freeze({read,invalidate,clear});
}
