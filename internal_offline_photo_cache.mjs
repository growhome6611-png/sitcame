// Disposable confirmed-photo/report-metadata cache, isolated from unsent drafts.
const LIMIT=24*1024*1024,COUNT=24,TTL=8*3600000;
export const REPORT_LEGACY_BYTES=16*1024;
const legacyTextLimits={projectName:180,planName:180,code:1000,location:1000,contractor:1000,engineer:1000,foundAt:1000,deadline:1000,resolvedAt:1000,severity:20,issueType:20,status:20};
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
function legacyBytes(value){const json=JSON.stringify(value);return Math.max(json.length*2,new TextEncoder().encode(json).byteLength);}
// Migration source.note may contain 30,000 characters. Reports already use the
// confirmed pin.description, so retain only their original metadata here. Unknown
// transport fields, hashes and the original note are deliberately not cached.
export function normalizeReportLegacy(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return null;
 const result={};
 for(const [key,limit] of Object.entries(legacyTextLimits)){
  if(!own(value,key))continue;
  const text=value[key];
  if(typeof text!=='string'||text.length>limit||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text))return null;
  if(key==='status'&&!['open','progress','closed','review'].includes(text))return null;
  result[key]=text;
 }
 // internal_migration_core.normalize always stores these as numbers, including
 // when an old import supplied a string. Never coerce malformed cache values.
 for(const key of ['repeats','repairDays']){
  if(!own(value,key))continue;
  if(!Number.isSafeInteger(value[key]))return null;
  result[key]=value[key];
 }
 if(!Object.keys(result).length||legacyBytes(result)>REPORT_LEGACY_BYTES)return null;
 return result;
}
function keyOf({uid,projectId,drawingId,pinId,version}){
 if(![uid,projectId,drawingId,pinId].every(x=>typeof x==='string'&&x.length>0&&x.length<=256)||!Number.isSafeInteger(version)||version<1)throw Error('invalid_photo_scope');
 return [uid,projectId,drawingId,pinId,version];
}
export function photoRecord(scope,media,at=Date.now()){
 const key=keyOf(scope),photos={};
 for(const k of ['before','after'])if(typeof media?.[k]==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(media[k]))photos[k]=media[k];
 let bytes=Object.values(photos).reduce((n,s)=>n+s.length*2,0);
 if(media?.legacy!==undefined){
  const legacy=normalizeReportLegacy(media.legacy);
  if(!legacy)throw Error('invalid_report_legacy');
  photos.legacy=legacy;bytes+=legacyBytes(legacy);
 }
 if(!bytes||bytes>LIMIT||!Number.isSafeInteger(at)||at<0)throw Error('invalid_photo_record');
 return {key,photos,bytes,at};
}
export function readPhoto(record,scope,now=Date.now()){
 try{if(!record||JSON.stringify(record.key)!==JSON.stringify(keyOf(scope))||!Number.isSafeInteger(now)||now<record.at||now-record.at>=TTL)return null;
 const r=photoRecord(scope,record.photos,record.at);return r.bytes===record.bytes?r.photos:null;}catch{return null;}
}
export function createPhotoCache({indexedDB=globalThis.indexedDB,clock=()=>Date.now()}={}){
 let opening;
 function db(){return opening||(opening=new Promise((resolve,reject)=>{const r=indexedDB.open('sitecam_confirmed_photos_v102',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'key'});r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opening=null;};resolve(d);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('photo_cache_blocked'));}).catch(e=>{opening=null;throw e;}));}
 async function tx(mode,fn){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('photos',mode),s=t.objectStore('photos');let value;t.oncomplete=()=>resolve(value);t.onabort=t.onerror=()=>reject(t.error||Error('photo_cache_failed'));try{fn(s,x=>{value=x;});}catch(e){t.abort();reject(e);}});}
 return {
 async save(scope,media,at=clock()){
 const record=photoRecord(scope,media,at);
 return tx('readwrite',(s,done)=>{const r=s.getAll();r.onsuccess=()=>{const now=clock(),keep=[];if(now<at||now-at>=TTL){done(false);return;}for(const x of r.result){if(JSON.stringify(x.key)===JSON.stringify(record.key)){if(x.at>at){done(false);return;}continue;}if(!Number.isSafeInteger(x.at)||now<x.at||now-x.at>=TTL||!Number.isSafeInteger(x.bytes)||x.bytes<1||x.bytes>LIMIT){s.delete(x.key);continue;}keep.push(x);}keep.sort((a,b)=>a.at-b.at);let bytes=keep.reduce((n,x)=>n+x.bytes,record.bytes);while(keep.length>=COUNT||bytes>LIMIT){const x=keep.shift();s.delete(x.key);bytes-=x.bytes;}s.put(record);done(true);};});
 },
 async load(scope){return tx('readonly',(s,done)=>{const r=s.get(keyOf(scope));r.onsuccess=()=>done(readPhoto(r.result,scope,clock()));});},
 // Read media and its expiry from the same record/transaction. This never
 // renews timestamps or removes expired entries; load() keeps its old shape.
 async inspect(scope){return tx('readonly',(s,done)=>{const r=s.get(keyOf(scope));r.onsuccess=()=>{const media=readPhoto(r.result,scope,clock()),expiresAt=media?r.result.at+TTL:null;done(media&&Number.isSafeInteger(expiresAt)?{media,expiresAt}:null);};});},
 async removeUser(uid,projectId=null){return tx('readwrite',(s,done)=>{const r=s.getAllKeys();r.onsuccess=()=>{for(const k of r.result)if(Array.isArray(k)&&k[0]===uid&&(projectId===null||k[1]===projectId))s.delete(k);done(true);};});}
 };
}
