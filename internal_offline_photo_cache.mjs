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
function photoMetadata(record){
 const [uid,projectId,drawingId,pinId,version]=record.key,prepared=record.prepared===true;
 return {key:record.key,uid,projectId,drawingId,pinId,version,at:record.at,bytes:record.bytes,prepared,bucket:prepared?'prepared':'transient',hasBefore:!!record.photos.before,hasAfter:!!record.photos.after,hasLegacy:!!record.photos.legacy};
}
function validMetadata(value,now){
 try{
  if(!value||JSON.stringify(value.key)!==JSON.stringify(keyOf(value))||!Number.isSafeInteger(value.at)||value.at<0||!Number.isSafeInteger(now)||now<value.at||now-value.at>=TTL||!Number.isSafeInteger(value.bytes)||value.bytes<1||value.bytes>LIMIT||![value.hasBefore,value.hasAfter,value.hasLegacy].every(x=>typeof x==='boolean')||!value.hasBefore&&!value.hasAfter&&!value.hasLegacy)return null;
  return {uid:value.uid,projectId:value.projectId,drawingId:value.drawingId,pinId:value.pinId,version:value.version,at:value.at,bytes:value.bytes,prepared:value.prepared===true,hasBefore:value.hasBefore,hasAfter:value.hasAfter,hasLegacy:value.hasLegacy,expiresAt:value.at+TTL};
 }catch{return null;}
}
export function createPhotoCache({indexedDB=globalThis.indexedDB,clock=()=>Date.now()}={}){
 let opening;
 function db(){return opening||(opening=new Promise((resolve,reject)=>{
  const r=indexedDB.open('sitecam_confirmed_photos_v102',2);
  r.onupgradeneeded=()=>{
   const d=r.result,t=r.transaction,s=d.objectStoreNames.contains('photos')?t.objectStore('photos'):d.createObjectStore('photos',{keyPath:'key'});
   const m=d.objectStoreNames.contains('meta')?t.objectStore('meta'):d.createObjectStore('meta',{keyPath:'key'});
   for(const [name,path] of [['bucket','bucket'],['project',['uid','projectId']],['drawing',['uid','projectId','drawingId']]])if(!m.indexNames.contains(name))m.createIndex(name,path);
   // The old store contained at most24 records. Stream that one-time upgrade;
   // subsequent eviction/inventory queries read only the small metadata store.
   const c=s.openCursor();c.onsuccess=()=>{const row=c.result;if(!row)return;const record=row.value;try{const [uid,projectId,drawingId,pinId,version]=record.key,scope={uid,projectId,drawingId,pinId,version};if(readPhoto(record,scope,record.at))m.put(photoMetadata(record));}catch{}row.continue();};
  };
  r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opening=null;};resolve(d);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('photo_cache_blocked'));
 }).catch(e=>{opening=null;throw e;}));}
 async function tx(mode,fn,{meta=true}={}){
  const d=await db();return new Promise((resolve,reject)=>{
   const t=d.transaction(meta?['photos','meta']:['photos'],mode),s=t.objectStore('photos'),m=meta?t.objectStore('meta'):null;let value;
   const fail=e=>{try{t.abort();}catch{}reject(e);};
   const guard=fn=>(...args)=>{try{return fn(...args);}catch(e){fail(e);}};
   t.oncomplete=()=>resolve(value);t.onabort=t.onerror=()=>reject(t.error||Error('photo_cache_failed'));guard(fn)(s,m,x=>{value=x;},guard);
  });
 }
 async function save(scope,media,at,prepared){
  const record=photoRecord(scope,media,at);if(prepared)record.prepared=true;
  return tx('readwrite',(s,m,done,guard)=>{
   const get=s.get(record.key);get.onsuccess=guard(()=>{
    const now=clock(),current=get.result;
    if(now<at||now-at>=TTL||current&&current.at>at){done(false);return;}
    if(current?.prepared===true)record.prepared=true;
    const write=()=>{s.put(record);m.put(photoMetadata(record));done(true);};
    if(record.prepared===true){write();return;}
    const r=m.index('bucket').getAll('transient');r.onsuccess=guard(()=>{
     const keep=[];
     for(const x of r.result){
      if(JSON.stringify(x.key)===JSON.stringify(record.key))continue;
      if(!validMetadata(x,now)){s.delete(x.key);m.delete(x.key);continue;}
      keep.push(x);
     }
     keep.sort((a,b)=>a.at-b.at);let bytes=keep.reduce((n,x)=>n+x.bytes,record.bytes);
     while(keep.length>=COUNT||bytes>LIMIT){const x=keep.shift();s.delete(x.key);m.delete(x.key);bytes-=x.bytes;}
     write();
    });
   });
  });
 }
 return {
  save:(scope,media,at=clock())=>save(scope,media,at,false),
  savePrepared:(scope,media,at=clock())=>save(scope,media,at,true),
  async load(scope){return tx('readonly',(s,m,done)=>{const r=s.get(keyOf(scope));r.onsuccess=()=>done(readPhoto(r.result,scope,clock()));},{meta:false});},
  // Keep this one-record read and the existing load/inspect return shapes.
  async inspect(scope){return tx('readonly',(s,m,done)=>{const r=s.get(keyOf(scope));r.onsuccess=()=>{const media=readPhoto(r.result,scope,clock()),expiresAt=media?r.result.at+TTL:null;done(media&&Number.isSafeInteger(expiresAt)?{media,expiresAt}:null);};},{meta:false});},
  async inspectMetadata(scope){
   const key=keyOf(scope);
   return tx('readonly',(s,m,done)=>{const r=m.get(key);r.onsuccess=()=>{const value=validMetadata(r.result,clock());if(!value){done(null);return;}const exists=s.getKey(key);exists.onsuccess=()=>done(exists.result===undefined?null:value);};});
  },
  async inventory({uid,projectId,drawingId}){
   keyOf({uid,projectId,drawingId:drawingId===undefined?'scope':drawingId,pinId:'scope',version:1});
   return tx('readonly',(s,m,done,guard)=>{
    const out=[],now=clock(),r=drawingId===undefined?m.index('project').getAll([uid,projectId]):m.index('drawing').getAll([uid,projectId,drawingId]);
    r.onsuccess=guard(()=>{for(const entry of r.result){const value=validMetadata(entry,now);if(!value)continue;const exists=s.getKey(entry.key);exists.onsuccess=()=>{if(exists.result!==undefined)out.push(value);};}done(out);});
   });
  },
  async pruneExpired({uid,projectId}){
   keyOf({uid,projectId,drawingId:'scope',pinId:'scope',version:1});
   return tx('readwrite',(s,m,done,guard)=>{
    const result={removed:0,bytes:0},now=clock(),r=m.index('project').getAll([uid,projectId]);
    r.onsuccess=guard(()=>{
     if(!Number.isSafeInteger(now)){done(result);return;}
     for(const entry of r.result){
      try{if(entry.uid!==uid||entry.projectId!==projectId||JSON.stringify(entry.key)!==JSON.stringify(keyOf(entry))||!Number.isSafeInteger(entry.at)||entry.at<0||now>=entry.at&&now-entry.at<TTL)continue;}catch{continue;}
      s.delete(entry.key);m.delete(entry.key);result.removed++;if(Number.isSafeInteger(entry.bytes)&&entry.bytes>0)result.bytes+=entry.bytes;
     }
     done(result);
    });
   });
  },
  async removeUser(uid,projectId=null){
   if(typeof uid!=='string'||!uid)throw Error('invalid_photo_scope');
   return tx('readwrite',(s,m,done)=>{for(const store of [s,m]){const r=store.openKeyCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;const k=c.key;if(Array.isArray(k)&&k[0]===uid&&(projectId===null||k[1]===projectId))store.delete(k);c.continue();};}done(true);});
  }
 };
}
