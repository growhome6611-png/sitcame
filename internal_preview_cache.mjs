// Disposable raster previews only. Never use for reports or as proof of authorization.
export const MAX_PREVIEW_BYTES=24*1024*1024,MAX_PREVIEWS=60,MAX_EDGE=1280;
export function previewKey(scope){
 const {uid,projectId,drawingId,fingerprint,page}=scope;
 if(![uid,projectId,drawingId,fingerprint].every(x=>typeof x==='string'&&x.length>0&&x.length<=256)||!Number.isSafeInteger(page)||page<1)throw Error('invalid_preview_scope');
 return [uid,projectId,drawingId,fingerprint,page];
}
export function previewSize(w,h){if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('invalid_preview_size');const s=Math.min(1,MAX_EDGE/Math.max(w,h));return [Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))];}
export function createPreviewCache({indexedDB=globalThis.indexedDB,clock=Date.now}={}){
 let opening;
 function db(){return opening||(opening=new Promise((resolve,reject)=>{const r=indexedDB.open('sitecam_drawing_preview_v103',1);r.onupgradeneeded=()=>r.result.createObjectStore('pages',{keyPath:'key'});r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opening=null;};resolve(d);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('preview_blocked'));}).catch(e=>{opening=null;throw e;}));}
 async function tx(mode,fn){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('pages',mode),s=t.objectStore('pages');let out;t.oncomplete=()=>resolve(out);t.onabort=t.onerror=()=>reject(t.error||Error('preview_transaction'));try{fn(s,v=>out=v);}catch(e){t.abort();reject(e);}});}
 function valid(x){return !!x&&x.blob instanceof Blob&&x.blob.type==='image/jpeg'&&x.blob.size>0&&x.blob.size<=2*1024*1024&&x.bytes===x.blob.size&&Number.isSafeInteger(x.at);}
 return {
 async load(scope){const key=previewKey(scope);return tx('readonly',(s,done)=>{const r=s.get(key);r.onsuccess=()=>done(valid(r.result)?r.result.blob:null);});},
 async save(scope,blob){const key=previewKey(scope),record={key,blob,bytes:blob?.size,at:clock()};if(!valid(record))return false;return tx('readwrite',(s,done)=>{const r=s.getAll();r.onsuccess=()=>{const keep=[];for(const x of r.result){if(JSON.stringify(x.key)===JSON.stringify(key))continue;if(!valid(x)){s.delete(x.key);continue;}keep.push(x);}keep.sort((a,b)=>a.at-b.at);let bytes=keep.reduce((n,x)=>n+x.bytes,record.bytes);while(keep.length>=MAX_PREVIEWS||bytes>MAX_PREVIEW_BYTES){const x=keep.shift();s.delete(x.key);bytes-=x.bytes;}s.put(record);done(true);};});},
 async removeUser(uid,projectId=null){return tx('readwrite',(s,done)=>{const r=s.getAllKeys();r.onsuccess=()=>{for(const k of r.result)if(Array.isArray(k)&&k[0]===uid&&(projectId===null||k[1]===projectId))s.delete(k);done(true);};});}
 };
}

export function adjacentPages(page,total){if(!Number.isSafeInteger(page)||!Number.isSafeInteger(total)||page<1||page>total)return [];return [page+1,page-1].filter(n=>n>=1&&n<=total);}
