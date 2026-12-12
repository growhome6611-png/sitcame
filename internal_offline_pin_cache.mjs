// Confirmed data only. These stores never contain the outbox or PDF store.
// Prepared project pages are protected from incidental-cache eviction, but are
// still scoped to the user/project/drawing and subject to the same eight-hour TTL.
export const PIN_CACHE_TTL=8*60*60*1000;
export const PIN_CACHE_BYTES=4*1024*1024;
export const PIN_CACHE_PAGES=30;
function scope(uid,projectId,drawingId,page){
 if(![uid,projectId,drawingId].every(x=>typeof x==='string'&&x.length>0&&x.length<=256)||!Number.isInteger(page)||page<1||page>10000)throw Error('invalid_pin_cache_scope');
 return [uid,projectId,drawingId,page];
}
function makeRecord({uid,projectId,drawingId,page,rows,at=Date.now()},prepared=false){
 const key=scope(uid,projectId,drawingId,page);
 if(!Array.isArray(rows)||(!prepared&&rows.length>200)||!Number.isSafeInteger(at)||at<0)throw Error('invalid_pin_cache_rows');
 const ids=new Set();
 for(const p of rows){
  if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||p.page!==page||![p.x,p.y].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1)||p.pending===true)throw Error('invalid_pin_cache_rows');
  ids.add(p.id);
 }
 const json=JSON.stringify(rows),bytes=json.length*2;
 if(bytes>PIN_CACHE_BYTES)throw Error('pin_cache_limit');
 return {key,uid,projectId,drawingId,page,json,bytes,at,...(prepared?{prepared:true}:{})};
}
export function pinCacheRecord(input){return makeRecord(input);}
export function validPinCacheRecord(record,expected,now=Date.now()){
 try{
  const key=scope(expected.uid,expected.projectId,expected.drawingId,expected.page);
  if(!record||JSON.stringify(record.key)!==JSON.stringify(key)||!Number.isSafeInteger(now)||now<record.at||now-record.at>=PIN_CACHE_TTL||typeof record.json!=='string'||record.json.length*2>PIN_CACHE_BYTES)return null;
  const checked=makeRecord({...expected,rows:JSON.parse(record.json),at:record.at},record.prepared===true);
  if(checked.bytes!==record.bytes)return null;
  return JSON.parse(checked.json);
 }catch{return null;}
}
function metadata(record,rows){
 const prepared=record.prepared===true;
 return {key:record.key,uid:record.uid,projectId:record.projectId,drawingId:record.drawingId,page:record.page,at:record.at,bytes:record.bytes,prepared,bucket:prepared?'prepared':'transient',count:rows.length,
  signature:JSON.stringify(rows.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))),
  targets:rows.filter(x=>!x.deleted&&(x.hasBefore||x.hasAfter||x.legacyImported)).map(x=>({id:x.id,version:x.version,page:x.page,hasBefore:!!x.hasBefore,hasAfter:!!x.hasAfter,legacyImported:!!x.legacyImported}))};
}
function validMeta(value,now){
 try{
  if(!value||JSON.stringify(value.key)!==JSON.stringify(scope(value.uid,value.projectId,value.drawingId,value.page))||!Number.isSafeInteger(value.at)||value.at<0||!Number.isSafeInteger(now)||now<value.at||now-value.at>=PIN_CACHE_TTL||!Number.isSafeInteger(value.bytes)||value.bytes<4||value.bytes>PIN_CACHE_BYTES||!Number.isSafeInteger(value.count)||value.count<0||typeof value.signature!=='string'||!Array.isArray(value.targets))return null;
  return {uid:value.uid,projectId:value.projectId,drawingId:value.drawingId,page:value.page,at:value.at,bytes:value.bytes,count:value.count,prepared:value.prepared===true,signature:value.signature,targets:value.targets,expiresAt:value.at+PIN_CACHE_TTL};
 }catch{return null;}
}
export function createPinCache({indexedDB=globalThis.indexedDB,clock=()=>Date.now()}={}){
 let opening;
 function db(){
  return opening||(opening=new Promise((resolve,reject)=>{
   const r=indexedDB.open('sitecam_internal_confirmed_pins_v102',2);
   r.onupgradeneeded=()=>{
    const d=r.result,t=r.transaction,s=d.objectStoreNames.contains('pages')?t.objectStore('pages'):d.createObjectStore('pages',{keyPath:'key'});
    const m=d.objectStoreNames.contains('meta')?t.objectStore('meta'):d.createObjectStore('meta',{keyPath:'key'});
    if(!s.indexNames.contains('drawing'))s.createIndex('drawing',['uid','projectId','drawingId']);
    for(const [name,path] of [['bucket','bucket'],['project',['uid','projectId']],['drawing',['uid','projectId','drawingId']]])if(!m.indexNames.contains(name))m.createIndex(name,path);
    const c=s.openCursor();c.onsuccess=()=>{const row=c.result;if(!row)return;const record=row.value,rows=validPinCacheRecord(record,record,record.at);if(rows)m.put(metadata(record,rows));row.continue();};
   };
   r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opening=null;};resolve(d);};
   r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('pin_cache_blocked'));
  }).catch(e=>{opening=null;throw e;}));
 }
 async function transaction(mode,fn,{meta=true}={}){
  const d=await db();return new Promise((resolve,reject)=>{
   const t=d.transaction(meta?['pages','meta']:['pages'],mode),s=t.objectStore('pages'),m=meta?t.objectStore('meta'):null;let result;
   const fail=e=>{try{t.abort();}catch{}reject(e);};
   const guard=fn=>(...args)=>{try{return fn(...args);}catch(e){fail(e);}};
   t.oncomplete=()=>resolve(result);t.onabort=t.onerror=()=>reject(t.error||Error('pin_cache_transaction'));
   guard(fn)(s,m,v=>{result=v;},guard);
  });
 }
 async function save(input,prepared){
  const record=makeRecord(input,prepared);
  return transaction('readwrite',(s,m,done,guard)=>{
   const get=s.get(record.key);get.onsuccess=guard(()=>{
    const now=clock(),current=get.result;
    if(now<record.at||now-record.at>=PIN_CACHE_TTL||current&&current.at>record.at){done(false);return;}
    if(current?.prepared===true)record.prepared=true;
    const write=()=>{s.put(record);m.put(metadata(record,JSON.parse(record.json)));done(true);};
    if(record.prepared===true){write();return;}
    // Only the bounded incidental entries are read; project pages never enter
    // this LRU budget and are never removed by an ordinary save.
    const r=m.index('bucket').getAll('transient');r.onsuccess=guard(()=>{
     const keep=[];
     for(const x of r.result){
      if(JSON.stringify(x.key)===JSON.stringify(record.key))continue;
      if(!validMeta(x,now)){s.delete(x.key);m.delete(x.key);continue;}
      keep.push(x);
     }
     keep.sort((a,b)=>a.at-b.at);let bytes=keep.reduce((n,x)=>n+x.bytes,record.bytes);
     while(keep.length>=PIN_CACHE_PAGES||bytes>PIN_CACHE_BYTES){const x=keep.shift();s.delete(x.key);m.delete(x.key);bytes-=x.bytes;}
     write();
    });
   });
  });
 }
 async function inventory({uid,projectId,drawingId}){
  scope(uid,projectId,drawingId===undefined?'scope':drawingId,1);
  return transaction('readonly',(s,m,done,guard)=>{
   const out=[],now=clock(),r=drawingId===undefined?m.index('project').getAll([uid,projectId]):m.index('drawing').getAll([uid,projectId,drawingId]);
   r.onsuccess=guard(()=>{for(const entry of r.result){const value=validMeta(entry,now);if(!value)continue;const exists=s.getKey(entry.key);exists.onsuccess=()=>{if(exists.result!==undefined)out.push(value);};}done(out);});
  });
 }
 return {
  save:input=>save(input,false),
  savePrepared:input=>save(input,true),
  async load(expected){
   const key=scope(expected.uid,expected.projectId,expected.drawingId,expected.page);
   return transaction('readonly',(s,m,done)=>{const r=s.get(key);r.onsuccess=()=>done(validPinCacheRecord(r.result,expected,clock()));},{meta:false});
  },
  async loadDrawing({uid,projectId,drawingId}){
   scope(uid,projectId,drawingId,1);
   return transaction('readonly',(s,m,done)=>{
    const r=s.index('drawing').getAll([uid,projectId,drawingId]);r.onsuccess=()=>{
     const now=clock(),pages=[];
     for(const record of r.result){
      const expected={uid,projectId,drawingId,page:record.key[3]},rows=validPinCacheRecord(record,expected,now);
      if(rows)pages.push({page:expected.page,rows,at:record.at});
     }
     done(pages.sort((a,b)=>a.page-b.page));
    };
   },{meta:false});
  },
  async inspectMetadata(expected){
   const key=scope(expected.uid,expected.projectId,expected.drawingId,expected.page);
   return transaction('readonly',(s,m,done)=>{const r=m.get(key);r.onsuccess=()=>{const value=validMeta(r.result,clock());if(!value){done(null);return;}const exists=s.getKey(key);exists.onsuccess=()=>done(exists.result===undefined?null:value);};});
  },
  inventory,
  async pruneExpired({uid,projectId}){
   scope(uid,projectId,'scope',1);
   return transaction('readwrite',(s,m,done,guard)=>{
    const result={removed:0,bytes:0},now=clock(),r=m.index('project').getAll([uid,projectId]);
    r.onsuccess=guard(()=>{
     if(!Number.isSafeInteger(now)){done(result);return;}
     for(const entry of r.result){
      try{if(entry.uid!==uid||entry.projectId!==projectId||JSON.stringify(entry.key)!==JSON.stringify(scope(entry.uid,entry.projectId,entry.drawingId,entry.page))||!Number.isSafeInteger(entry.at)||entry.at<0||now>=entry.at&&now-entry.at<PIN_CACHE_TTL)continue;}catch{continue;}
      s.delete(entry.key);m.delete(entry.key);result.removed++;if(Number.isSafeInteger(entry.bytes)&&entry.bytes>0)result.bytes+=entry.bytes;
     }
     done(result);
    });
   });
  },
  async removeUser(uid,projectId=null){
   if(typeof uid!=='string'||!uid)throw Error('invalid_pin_cache_scope');
   return transaction('readwrite',(s,m,done)=>{for(const store of [s,m]){const r=store.openKeyCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;const k=c.key;if(Array.isArray(k)&&k[0]===uid&&(projectId===null||k[1]===projectId))store.delete(k);c.continue();};}done(true);});
  }
 };
}
