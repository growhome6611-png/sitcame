// Unsubmitted editor photos: separate from confirmed cache and sync journal.
// Never evict an unsent photo silently. Report quota errors to the editor.
const MAX=16*1024*1024;
export function draftPhotoKey(scope,kind){
 if(!scope||![scope.uid,scope.projectId,scope.drawingId,scope.pinId].every(v=>typeof v==='string'&&v.length>0&&v.length<=256)||!Number.isSafeInteger(scope.version)||scope.version<0||!['before','after'].includes(kind))throw Error('draft_photo_scope_invalid');
 return [scope.uid,scope.projectId,scope.drawingId,scope.pinId,scope.version,kind];
}
export function draftPhotoRecord(scope,kind,blob,at=Date.now()){
 if(!(blob instanceof Blob)||!/^image\/(jpeg|png|webp|heic|heif)$/i.test(blob.type)||blob.size<1||blob.size>MAX||!Number.isSafeInteger(at)||at<0)throw Error('draft_photo_invalid');
 return {key:draftPhotoKey(scope,kind),blob,at};
}
export function createDraftPhotos({indexedDB=globalThis.indexedDB,clock=()=>Date.now()}={}){
 let opening;
 function db(){return opening||(opening=new Promise((resolve,reject)=>{const r=indexedDB.open('sitecam_editor_photos_v102',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'key'});r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opening=null;};resolve(d);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('draft_photo_blocked'));}).catch(e=>{opening=null;throw e;}));}
 async function tx(mode,fn){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('photos',mode),s=t.objectStore('photos');let result;t.oncomplete=()=>resolve(result);t.onerror=t.onabort=()=>reject(t.error||Error('draft_photo_failed'));try{fn(s,v=>result=v);}catch(e){t.abort();reject(e);}});}
 return {
  async save(scope,kind,blob){const row=draftPhotoRecord(scope,kind,blob,clock());return tx('readwrite',(s,done)=>{const r=s.get(row.key);r.onsuccess=()=>{if(r.result?.at>row.at){done(false);return;}s.put(row);done(true);};});},
  async load(scope,kind){const key=draftPhotoKey(scope,kind);return tx('readonly',(s,done)=>{const r=s.get(key);r.onsuccess=()=>{try{const v=r.result;if(!v||JSON.stringify(v.key)!==JSON.stringify(key)){done(null);return;}done(draftPhotoRecord(scope,kind,v.blob,v.at).blob);}catch{done(null);}};});},
  async remove(scope){return tx('readwrite',(s,done)=>{for(const kind of ['before','after'])s.delete(draftPhotoKey(scope,kind));done(true);});}
 };
}
