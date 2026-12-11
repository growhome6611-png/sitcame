// Disposable confirmed-photo cache, isolated from unsent drafts.
const LIMIT=24*1024*1024,COUNT=24,TTL=8*3600000;
function keyOf({uid,projectId,drawingId,pinId,version}){
 if(![uid,projectId,drawingId,pinId].every(x=>typeof x==='string'&&x.length>0&&x.length<=256)||!Number.isSafeInteger(version)||version<1)throw Error('invalid_photo_scope');
 return [uid,projectId,drawingId,pinId,version];
}
export function photoRecord(scope,media,at=Date.now()){
 const key=keyOf(scope),photos={};
 for(const k of ['before','after'])if(typeof media?.[k]==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(media[k]))photos[k]=media[k];
 const bytes=Object.values(photos).reduce((n,s)=>n+s.length*2,0);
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
 async removeUser(uid,projectId=null){return tx('readwrite',(s,done)=>{const r=s.getAllKeys();r.onsuccess=()=>{for(const k of r.result)if(Array.isArray(k)&&k[0]===uid&&(projectId===null||k[1]===projectId))s.delete(k);done(true);};});}
 };
}
