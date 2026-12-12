// Separate disposable cache: never contains the outbox or PDF store.
// Only use within an independently authorized session; cached rows are not proof of access.
export const PIN_CACHE_TTL=8*60*60*1000;
export const PIN_CACHE_BYTES=4*1024*1024;
export const PIN_CACHE_PAGES=30;
function scope(uid,projectId,drawingId,page){
 if(![uid,projectId,drawingId].every(x=>typeof x==='string'&&x.length>0&&x.length<=256)||!Number.isInteger(page)||page<1||page>10000)throw Error('invalid_pin_cache_scope');
 return [uid,projectId,drawingId,page];
}
export function pinCacheRecord({uid,projectId,drawingId,page,rows,at=Date.now()}){
 const key=scope(uid,projectId,drawingId,page);
 if(!Array.isArray(rows)||rows.length>200||!Number.isSafeInteger(at)||at<0)throw Error('invalid_pin_cache_rows');
 const ids=new Set();
 for(const p of rows){
  if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||p.page!==page||![p.x,p.y].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1)||p.pending===true)throw Error('invalid_pin_cache_rows');
  ids.add(p.id);
 }
 const json=JSON.stringify(rows),bytes=json.length*2;
 if(bytes>PIN_CACHE_BYTES)throw Error('pin_cache_limit');
 return {key,uid,projectId,drawingId,page,json,bytes,at};
}
export function validPinCacheRecord(record,expected,now=Date.now()){
 try{
  const key=scope(expected.uid,expected.projectId,expected.drawingId,expected.page);
  if(!record||JSON.stringify(record.key)!==JSON.stringify(key)||!Number.isSafeInteger(now)||now<record.at||now-record.at>=PIN_CACHE_TTL||typeof record.json!=='string'||record.json.length*2>PIN_CACHE_BYTES)return null;
  const checked=pinCacheRecord({...expected,rows:JSON.parse(record.json),at:record.at});
  if(checked.bytes!==record.bytes)return null;
  return JSON.parse(checked.json);
 }catch{return null;}
}
export function createPinCache({indexedDB=globalThis.indexedDB,clock=()=>Date.now()}={}){
 let opening;
 function db(){
  return opening||(opening=new Promise((resolve,reject)=>{
   const r=indexedDB.open('sitecam_internal_confirmed_pins_v102',1);
   r.onupgradeneeded=()=>r.result.createObjectStore('pages',{keyPath:'key'});
   r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opening=null;};resolve(d);};
   r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('pin_cache_blocked'));
  }).catch(e=>{opening=null;throw e;}));
 }
 async function transaction(mode,fn){
  const d=await db();return new Promise((resolve,reject)=>{
   const t=d.transaction('pages',mode),s=t.objectStore('pages');let result;
   t.oncomplete=()=>resolve(result);t.onabort=t.onerror=()=>reject(t.error||Error('pin_cache_transaction'));
   try{fn(s,v=>{result=v;});}catch(e){t.abort();reject(e);}
  });
 }
 return {
  async save(input){
   const record=pinCacheRecord(input);
   return transaction('readwrite',(s,done)=>{
    const r=s.getAll();r.onsuccess=()=>{
     const now=clock(),all=r.result;
     if(now<record.at||now-record.at>=PIN_CACHE_TTL){done(false);return;}
     const current=all.find(x=>JSON.stringify(x.key)===JSON.stringify(record.key));
     if(current&&current.at>record.at){done(false);return;}
     const keep=[];
     for(const x of all){
      if(JSON.stringify(x.key)===JSON.stringify(record.key))continue;
      if(!validPinCacheRecord(x,x,now)){s.delete(x.key);continue;}
      keep.push(x);
     }
     keep.sort((a,b)=>a.at-b.at);
     let bytes=keep.reduce((n,x)=>n+x.bytes,record.bytes);
     while(keep.length>=PIN_CACHE_PAGES||bytes>PIN_CACHE_BYTES){const x=keep.shift();s.delete(x.key);bytes-=x.bytes;}
     s.put(record);done(true);
    };
   });
  },
  async load(expected){
   const key=scope(expected.uid,expected.projectId,expected.drawingId,expected.page);
   return transaction('readonly',(s,done)=>{const r=s.get(key);r.onsuccess=()=>done(validPinCacheRecord(r.result,expected,clock()));});
  },
  // Read only this account/drawing's valid confirmed pages. This does not prepare,
  // refresh or change the cache, and includes cached pages beyond the first 30.
  async loadDrawing({uid,projectId,drawingId}){
   scope(uid,projectId,drawingId,1);
   return transaction('readonly',(s,done)=>{
    const r=s.getAll();r.onsuccess=()=>{
     const now=clock(),pages=[];
     for(const record of r.result){
      if(record?.key?.[0]!==uid||record.key[1]!==projectId||record.key[2]!==drawingId)continue;
      const expected={uid,projectId,drawingId,page:record.key[3]},rows=validPinCacheRecord(record,expected,now);
      if(rows)pages.push({page:expected.page,rows,at:record.at});
     }
     done(pages.sort((a,b)=>a.page-b.page));
    };
   });
  },
  async removeUser(uid,projectId=null){
   if(typeof uid!=='string'||!uid)throw Error('invalid_pin_cache_scope');
   return transaction('readwrite',(s,done)=>{const r=s.getAllKeys();r.onsuccess=()=>{for(const k of r.result)if(Array.isArray(k)&&k[0]===uid&&(projectId===null||k[1]===projectId))s.delete(k);done(true);};});
  }
 };
}
