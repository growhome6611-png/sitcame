import {normalize} from '/internal_management.mjs?v=90006';
/* V8.8: local outbox. The server remains authoritative; no direct Firestore writes. */
const DB='sitecam_v8_outbox', STORE='outbox';
export const LIMIT=100;
// RC8.5: bounded local storage. Never report a successful write before commit.
const LOCAL_TIMEOUT=8000;
let opening;
function database(){
 if(opening)return opening;
 let attempt;
 attempt=new Promise((resolve,reject)=>{
  let ended=false,timer;
  const fail=e=>{if(ended)return;ended=true;clearTimeout(timer);reject(e)};
  const r=indexedDB.open(DB,1);
  timer=setTimeout(()=>fail(Error('Kho bản nháp phản hồi quá lâu. Đóng các tab SiteCam khác rồi thử lại; không xóa dữ liệu.')),LOCAL_TIMEOUT);
  r.onupgradeneeded=()=>{if(ended){try{r.transaction.abort()}catch{};return;}if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE);};
  r.onsuccess=()=>{const db=r.result;if(ended){db.close();return;}ended=true;clearTimeout(timer);db.onversionchange=()=>{db.close();if(opening===attempt)opening=null};db.onclose=()=>{if(opening===attempt)opening=null};resolve(db)};
  r.onerror=()=>fail(r.error||Error('Không mở được kho bản nháp.'));
  r.onblocked=()=>fail(Error('Kho bản nháp đang bị khóa. Đóng tab SiteCam khác rồi thử lại.'));
 });
 opening=attempt;attempt.catch(()=>{if(opening===attempt)opening=null});return attempt;
}
// Read/modify/write one account in a single transaction; resolve only after commit.
async function change(owner,fn,write=true){if(!owner)throw Error('Missing owner');const db=await database();return new Promise((resolve,reject)=>{
 let result,error,ended=false;const t=db.transaction(STORE,write?'readwrite':'readonly'),s=t.objectStore(STORE),r=s.get(owner);
 const finish=(ok,v)=>{if(ended)return;ended=true;clearTimeout(timer);ok?resolve(v):reject(v)};
 const timer=setTimeout(()=>{error=Error('Kho bản nháp phản hồi quá lâu. Chưa xác nhận lưu; nội dung vẫn giữ trong cửa sổ. Thử lại.');try{t.abort()}catch{}finish(false,error);},LOCAL_TIMEOUT);
 r.onsuccess=()=>{if(ended)return;try{const current=r.result||[];if(!Array.isArray(current))throw Error('Invalid outbox');const next=fn(current);result=next.result;if(write)s.put(next.rows,owner)}catch(e){error=e;try{t.abort()}catch{finish(false,e)}}};
 t.oncomplete=()=>finish(true,result);t.onabort=()=>finish(false,error||t.error||Error('Local save aborted'));t.onerror=()=>{};
});}
function legacy_list(owner){return change(owner,rows=>({result:rows}),false)}
function legacy_add(owner,item){return change(owner,rows=>{if(rows.some(x=>x.operationId===item.operationId))return {rows,result:rows};if(rows.length>=LIMIT)throw Error('Hàng chờ đầy (100). Gửi hoặc sao lưu bản nháp trước.');const prior=rows.filter(x=>x.projectId===item.projectId&&x.drawingId===item.drawingId&&x.pinId===item.pinId);if(prior.length&&!(prior.length===1&&prior[0].photoOnly===true&&prior[0].version===0&&item.version===1&&item.afterOperationId===prior[0].operationId&&!prior[0].blocked&&!prior[0].conflict))throw Error('Ghim đã có bản nháp chờ. Mở hàng chờ để đối chiếu.');const next=[...rows,item];return {rows:next,result:next}})}
function legacy_remove(owner,id,discard=false){return change(owner,rows=>{if(discard&&rows.some(x=>x.afterOperationId===id))throw Error('Ghim còn ghi chú chờ gửi. Bỏ ghi chú sau trước nếu thực sự muốn hủy.');const next=rows.filter(x=>x.operationId!==id);return {rows:next,result:next}})}
function legacy_mark(owner,id,reason){return change(owner,rows=>{const next=rows.map(x=>x.operationId===id?{...x,conflict:reason==='stale_version'||x.conflict||false,blocked:reason}:x);return {rows:next,result:next}})}
function legacy_retryBlocked(owner){return change(owner,rows=>{const next=rows.map(x=>x.conflict?x:{...x,blocked:''});return {rows:next,result:next}})}
async function legacy_migrate(owner,key,storage=localStorage){const raw=storage.getItem(key);if(raw===null)return;const old=JSON.parse(raw);if(!Array.isArray(old)||old.some(x=>!x||typeof x.operationId!=='string'||!x.operationId||typeof x.pinId!=='string'))throw Error('Hàng chờ cũ không hợp lệ. Giữ nguyên dữ liệu cũ để phục hồi.');await change(owner,rows=>{if(storage.getItem(key)!==raw)return {rows};const ids=new Set(rows.map(x=>x.operationId)),next=[...rows];for(const x of old)if(!ids.has(x.operationId)){next.push(x);ids.add(x.operationId)}return {rows:next}});if(storage.getItem(key)===raw)storage.removeItem(key);}
// Keep the existing lock name so an older tab cannot send concurrently.
// Do not queue a timed AbortController request: a busy lock is not a data error.
export async function tryLock(owner,fn){
 const locks=globalThis.navigator?.locks;
 if(!locks)return {acquired:true,value:await fn()};
 return locks.request('sitecam-v8-outbox:'+owner,{ifAvailable:true},async held=>held?{acquired:true,value:await fn()}:{acquired:false});
}
export async function lock(owner,fn){const result=await tryLock(owner,fn);if(!result.acquired)throw Error('Một cửa sổ SiteCam khác đang gửi dữ liệu. Không xóa bản nháp; thử lại khi cửa sổ đó kết thúc.');return result.value;}

export function networkError(e){return e instanceof TypeError||['AbortError','TimeoutError','NetworkError'].includes(e?.name)||['auth/network-request-failed','unavailable','deadline-exceeded'].includes(e?.code)}
export function allPins(server,rows,p,d,n){const pins=new Map(server.map(x=>[x.id,x]));for(const x of rows){if(x.projectId!==p||x.drawingId!==d||x.page!==n)continue;const prior=pins.get(x.pinId);if(x.action==='pinDelete'){if(!x.blocked&&!x.conflict)pins.set(x.pinId,{...prior,id:x.pinId,page:x.page,x:x.x,y:x.y,deleted:true,description:x.description,createdAt:prior?.createdAt||x.queuedAt||'',pinCode:prior?.pinCode||x.pinCode,pending:true});continue;}pins.set(x.pinId,{...prior,...(x.pinCode?{pinCode:x.pinCode}:{}),createdById:prior?.createdById||x.createdById,id:x.pinId,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,...(x.management!==undefined?{management:x.management}:{}),createdAt:prior?.createdAt||x.queuedAt||'',version:Math.max(prior?.version||0,x.version),hasBefore:!!x.before||!!prior?.hasBefore,hasAfter:!!x.after||!!prior?.hasAfter,localBefore:x.before||prior?.localBefore||'',localAfter:x.after||prior?.localAfter||'',pendingPhoto:x.photoOnly===true&&!x.blocked&&!x.conflict,pending:true,conflict:!!x.conflict,blocked:x.blocked||'',operationId:x.operationId})}return [...pins.values()].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id))}
export function visiblePins(server,rows,p,d,n){return allPins(server,rows,p,d,n).filter(x=>!x.deleted)}
export function pinLabels(pins){let legacy=0;return new Map([...pins].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id)).map(p=>[p.id,p.pinCode||String(++legacy)]));}
export function compactPinCode(code){const s=String(code??'');const m=/^(\d{1,9})-([A-Z0-9]{1,11})$/.exec(s);if(!m)return s;let h=2166136261;for(const c of m[2]){h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;}let n=h%702;const suffix=n<26?String.fromCharCode(65+n):String.fromCharCode(65+Math.floor((n-26)/26),65+(n-26)%26);return m[1]+suffix;}
export function newPinCode(pins,name,id){const nums=[...pinLabels(pins).values()].map(x=>parseInt(x,10)||0);const n=Math.max(0,...nums)+1;const initials=String(name||'').replace(/đ/gi,'d').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().split(/[^A-Za-z0-9]+/).filter(Boolean).map(x=>x[0]).join('').toUpperCase().slice(0,3)||'K';const tail=id.replace(/-/g,'').slice(-8).toUpperCase();if(!/^[A-F0-9]{8}$/.test(tail))throw Error('Không tạo được mã ghim.');return n+'-'+initials+tail;}
export function backup(owner,rows){return JSON.stringify({format:'sitecam-v8-outbox-backup',version:1,owner,exportedAt:new Date().toISOString(),items:rows},null,2)}

// V9 release candidate: restore only a validated backup for the same UID.
export const BACKUP_MAX=16*1024*1024;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
function validPhoto(v){if(v==='')return true;if(typeof v!=='string'||v.length>64000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return false;try{const b=atob(v.split(',')[1]);return b.length>=4&&b.charCodeAt(0)===255&&b.charCodeAt(1)===216&&b.charCodeAt(b.length-2)===255&&b.charCodeAt(b.length-1)===217}catch{return false}}
export function parseBackup(raw,owner){
 if(typeof raw!=='string'||raw.length>BACKUP_MAX)throw Error('File sao lưu quá lớn hoặc không hợp lệ.');
 const v=JSON.parse(raw);if(!v||v.format!=='sitecam-v8-outbox-backup'||v.version!==1||!Array.isArray(v.items)||v.items.length>LIMIT)throw Error('Không đúng định dạng sao lưu hàng chờ SiteCam.');
 if(!owner||v.owner!==owner)throw Error('File thuộc định danh khác. Không thể phục hồi vào tài khoản này.');
 const ids=new Set(),pins=new Map();return v.items.map((x,i)=>{
  const bad=()=>{throw Error('Bản nháp '+(i+1)+' không hợp lệ. Chưa nhập dữ liệu.')};
  if(!x||!['projectId','drawingId','pinId','operationId'].every(k=>validId(x[k]))||!Number.isSafeInteger(x.version)||x.version<0||!Number.isInteger(x.page)||x.page<1||x.page>10000||![x.x,x.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1)||typeof x.description!=='string'||(!x.description.trim()&&x.action!=='pinDelete'&&x.approveImprovement!==true&&!(x.photoOnly===true&&x.version===0&&x.state==='open'&&!!x.before))||x.description.length>2000||!['open','progress','closed'].includes(x.state)||!validPhoto(x.before??'')||!validPhoto(x.after??''))bad();
  if(x.approveImprovement!==undefined&&(x.approveImprovement!==true||x.action!==undefined||x.version<1||x.state!=='closed'||x.before||x.after))bad();
  let management;try{if(x.management!==undefined)management=normalize(x.management)}catch{bad()}
  const k=JSON.stringify([x.projectId,x.drawingId,x.pinId]);const prior=pins.get(k);if(x.action!==undefined&&x.action!=='pinDelete')bad();if(x.action==='pinDelete'&&x.version<1)bad();if(x.pinCode!==undefined&&(typeof x.pinCode!=='string'||!/^\d{1,9}-[A-Z0-9]{1,3}[A-F0-9]{8}$/.test(x.pinCode)))bad();if(ids.has(x.operationId)||(prior&&!(x.version===prior.version+1&&x.afterOperationId===prior.operationId&&prior.action!=='pinDelete')))bad();if(x.afterOperationId!==undefined&&!validId(x.afterOperationId))bad();ids.add(x.operationId);pins.set(k,x);
  return {...(x.action?{action:x.action}:{}),...(x.approveImprovement===true?{approveImprovement:true}:{}),...(x.pinCode?{pinCode:x.pinCode}:{}),...(typeof x.createdById==='string'?{createdById:x.createdById}:{}),projectId:x.projectId,drawingId:x.drawingId,pinId:x.pinId,operationId:x.operationId,version:x.version,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,...(management!==undefined?{management}:{}),before:x.before??'',after:x.after??'',...(x.photoOnly===true?{photoOnly:true}:{}),...(x.afterOperationId?{afterOperationId:x.afterOperationId}:{}),queuedAt:typeof x.queuedAt==='string'&&Number.isFinite(Date.parse(x.queuedAt))?new Date(x.queuedAt).toISOString():new Date().toISOString(),conflict:x.conflict===true||x.blocked==='stale_version',blocked:'restored_review'};
 });
}
async function legacy_restore(owner,raw){const items=parseBackup(raw,owner);return change(owner,rows=>{const ids=new Set(rows.map(x=>x.operationId)),next=[...rows];let added=0,skipped=0;for(const x of items){const k=JSON.stringify([x.projectId,x.drawingId,x.pinId]);const prior=next.filter(y=>JSON.stringify([y.projectId,y.drawingId,y.pinId])===k);if(ids.has(x.operationId)||(prior.length&&!(prior.length===1&&prior[0].photoOnly===true&&prior[0].version===0&&x.version===1&&x.afterOperationId===prior[0].operationId))){skipped++;continue;}next.push(x);ids.add(x.operationId);added++;}if(next.length>LIMIT)throw Error('Vượt giới hạn 100 bản nháp. Không nhập thêm; hãy giữ file sao lưu.');return {rows:next,result:{added,skipped}}});}

// RC8.7: durable, per-operation localStorage journal. No IndexedDB or network
// await on the normal save path. The old store is preserved and recovered separately.
const FAST_PREFIX='sitecam_v9_fast_outbox:';
const ARCHIVE_PREFIX='sitecam_v10322_outbox_archive:';
const legacyCache=new Map(), legacyJobs=new Map(), legacyErrors=new Map(), legacyRevision=new Map();
const prefix=owner=>FAST_PREFIX+encodeURIComponent(owner)+':';
const fastKey=(owner,id)=>prefix(owner)+encodeURIComponent(id);
const archiveKey=owner=>ARCHIVE_PREFIX+encodeURIComponent(owner);
// Reserve two tiny keys while fast storage is writable. The permanent key
// means this protocol is in use; removing :journal activates durable storage.
// Removal still works when localStorage has no space for another value.
function reserveArchive(owner){
 if(!owner)throw Error('Missing owner');const key=archiveKey(owner);
 if(localStorage.getItem(key)!==null)return;
 localStorage.setItem(key+':journal','1');
 if(localStorage.getItem(key+':journal')!=='1')throw Error('Chưa xác nhận kho bản nháp.');
 localStorage.setItem(key,'1');
 if(localStorage.getItem(key)!=='1')throw Error('Chưa xác nhận kho bản nháp.');
}
function usesArchive(owner){const key=archiveKey(owner);return (localStorage.getItem(key)!==null&&localStorage.getItem(key+':journal')===null)||(legacyCache.get(owner)||[]).length>0;}
function beginArchive(owner){
 try{
  reserveArchive(owner);const key=archiveKey(owner)+':journal';
  localStorage.removeItem(key);
  if(localStorage.getItem(key)!==null)throw Error('unconfirmed');
 }catch{throw Object.assign(Error('Chưa xác nhận kho lưu trên máy. Nội dung và ảnh vẫn giữ trong cửa sổ; hãy sao lưu hàng chờ rồi thử lại.'),{code:'local_archive_marker_unavailable'});}
}
async function freshArchive(owner){if(usesArchive(owner)){replaceLegacy(owner,await legacy_list(owner));legacyErrors.delete(owner);}}
function journalSnapshot(owner){
 if(!owner)throw Error('Missing owner');const keys=[],p=prefix(owner);
 for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(p))keys.push(k)}
 return keys.flatMap(key=>{const raw=localStorage.getItem(key);if(raw===null)return [];const row=JSON.parse(raw);if(!row||typeof row.operationId!=='string'||fastKey(owner,row.operationId)!==key)throw Error('Bản nháp nhanh không hợp lệ. Không xóa dữ liệu.');return [{key,raw,row}]});
}
function fastRows(owner){return journalSnapshot(owner).map(x=>x.row);}
function mergeRows(old,fast){const map=new Map(old.map(x=>[x.operationId,x]));for(const x of fast)map.set(x.operationId,x);return [...map.values()].sort((a,b)=>String(a.queuedAt||'').localeCompare(String(b.queuedAt||''))||(a.afterOperationId===b.operationId?1:b.afterOperationId===a.operationId?-1:0));}
export function list(owner){return mergeRows(legacyCache.get(owner)||[],fastRows(owner));}
export function legacyStatus(owner){return legacyErrors.get(owner)||(!legacyCache.has(owner)?'checking':'');}
function rev(owner){return legacyRevision.get(owner)||0;}
function replaceLegacy(owner,rows){legacyRevision.set(owner,rev(owner)+1);legacyCache.set(owner,rows);}
// Old localStorage migration and IDB read happen on a separate path. A failed
// read never deletes old data and never disables new saves or new dispatches.
export function recoverLegacy(owner,key){
 if(legacyJobs.has(owner))return legacyJobs.get(owner);
 const start=rev(owner);
 const job=(async()=>{try{await legacy_migrate(owner,key);const rows=await legacy_list(owner);if(rev(owner)===start)legacyCache.set(owner,rows);legacyErrors.delete(owner);return true;}catch(e){legacyErrors.set(owner,e.message||String(e));return false;}})().finally(()=>legacyJobs.delete(owner));
 legacyJobs.set(owner,job);return job;
}
// For account switch only, fail closed if we cannot confirm the old queue.
export async function migrate(owner,key){if(!await recoverLegacy(owner,key))throw Error('Chưa kiểm tra được kho bản nháp cũ. Không đổi tài khoản hoặc xóa dữ liệu.');}
function allowedNext(prior,item){const last=prior.at(-1);return !!last&&!prior.some(x=>x.blocked||x.conflict||x.action==='pinDelete')&&Number.isSafeInteger(last.version)&&item.version===last.version+1&&item.afterOperationId===last.operationId;}
export function pendingEdit(pin,rows,p,d,n){const chain=rows.filter(x=>x.projectId===p&&x.drawingId===d&&x.pinId===pin.id&&x.page===n);const last=chain.at(-1);if(!last||last.operationId!==pin.operationId||chain.some(x=>x.blocked||x.conflict||x.action==='pinDelete')||!Number.isSafeInteger(last.version)||last.version<0)return null;return {...pin,version:last.version+1,afterOperationId:last.operationId,projectId:p,drawingId:d};}
function putFast(owner,item){const k=fastKey(owner,item.operationId),raw=JSON.stringify(item);localStorage.setItem(k,raw);if(localStorage.getItem(k)!==raw)throw Error('Chưa xác nhận lưu nhanh.');}
function appendRows(rows,item){
 if(rows.some(x=>x.operationId===item.operationId))return rows;
 if(rows.length>=LIMIT)throw Error('Hàng chờ đầy (100). Gửi hoặc sao lưu bản nháp trước.');
 const prior=rows.filter(x=>x.projectId===item.projectId&&x.drawingId===item.drawingId&&x.pinId===item.pinId);
 if(prior.length&&!allowedNext(prior,item))throw Error('Ghim đã có bản nháp chờ. Mở hàng chờ để đối chiếu.');
 return [...rows,item];
}
export function add(owner,item){
 const rows=list(owner);if(rows.some(x=>x.operationId===item.operationId))return rows;
 appendRows(rows,item);
 try{reserveArchive(owner);putFast(owner,item)}catch(e){throw Object.assign(Error('Không lưu được bộ nhớ nhanh (có thể đã đầy hoặc bị chặn). Nội dung và ảnh vẫn giữ trong cửa sổ. Hãy gửi hàng chờ hoặc sao lưu; không xóa dữ liệu.'),{code:'local_fast_unavailable'});}
 return list(owner);
}

// V10.3.22: local-only archival makes an end-of-day queue practical without
// turning every Save into a network operation. The 100-operation bound stays.
export function shouldCompact(owner){const journal=journalSnapshot(owner);return journal.length>=12||journal.reduce((n,x)=>n+x.raw.length*2,0)>=512*1024;}
function pruneJournal(journal){
 let compacted=0,bytes=0;
 for(const x of journal){
  try{
   // A changed/newer journal value always wins over the archived snapshot.
   if(localStorage.getItem(x.key)!==x.raw)continue;
   localStorage.removeItem(x.key);
   if(localStorage.getItem(x.key)===null){compacted++;bytes+=x.raw.length*2;}
  }catch{/* The confirmed IndexedDB copy is durable; leave a journal duplicate. */}
 }
 return {compacted,bytes};
}
async function archiveJournal(owner,item){
 // Publish archive use before the commit. A stale tab must consult IndexedDB
 // before saving, marking or removing; BroadcastChannel delivery is optional.
 // If we cannot publish this marker, leave the journal/editor untouched.
 beginArchive(owner);
 const saved=await change(owner,rows=>{
  // Read fresh database rows and journal values inside this transaction. A
  // stale in-memory legacy cache must never overwrite another tab's records.
  const journal=journalSnapshot(owner),current=mergeRows(rows,journal.map(x=>x.row));
  const next=item?appendRows(current,item):current;
  if(next.length>LIMIT)throw Error('Hàng chờ vượt 100 cập nhật. Giữ bản sao lưu và xử lý hàng chờ trước.');
  return {rows:next,result:{rows:next,journal}};
 });
 // change() resolves only after the transaction has committed successfully.
 replaceLegacy(owner,saved.rows);legacyErrors.delete(owner);
 return saved;
}
// Like add/remove/mark, the caller holds Offline.lock(owner, ...). An account
// using only the journal retains the immediate save path. After the first
// archive, a bounded local read checks the current count and ordered pin chain.
export async function addDurable(owner,item){
 await freshArchive(owner);
 try{return add(owner,item);}catch(error){if(error.code!=='local_fast_unavailable'||!globalThis.navigator?.locks)throw error;}
 const saved=await archiveJournal(owner,item);
 pruneJournal(saved.journal);
 return list(owner);
}
export async function compact(owner,{force=false}={}){
 // Old and current SiteCam tabs use this same lock name. Without that browser
 // primitive we skip pruning rather than resurrect a concurrent deletion.
 if(!globalThis.navigator?.locks)return {acquired:false,compacted:0,bytes:0,reason:'lock_unavailable'};
 const held=await tryLock(owner,async()=>{
  if(!force&&!shouldCompact(owner))return {compacted:0,bytes:0,reason:'below_threshold'};
  const saved=await archiveJournal(owner);
  return {...pruneJournal(saved.journal),stored:saved.journal.length};
 });
 return held.acquired?{acquired:true,...held.value}:{acquired:false,compacted:0,bytes:0,reason:'busy'};
}
export async function remove(owner,id,discard=false){
 const rows=list(owner);if(discard&&rows.some(x=>x.afterOperationId===id))throw Error('Ghim còn ghi chú chờ gửi. Bỏ ghi chú sau trước nếu thực sự muốn hủy.');
 // Legacy and journal may contain identical IDs after an upgrade. Remove old
 // copy first, keeping the journal durable if the old transaction fails.
 if(usesArchive(owner))replaceLegacy(owner,await legacy_remove(owner,id,discard));
 localStorage.removeItem(fastKey(owner,id));return list(owner);
}
export async function mark(owner,id,reason){const row=fastRows(owner).find(x=>x.operationId===id);if(row)putFast(owner,{...row,conflict:reason==='stale_version'||row.conflict||false,blocked:reason});if(usesArchive(owner))replaceLegacy(owner,await legacy_mark(owner,id,reason));return list(owner);}
export async function retryBlocked(owner){for(const x of fastRows(owner))if(!x.conflict&&x.blocked)putFast(owner,{...x,blocked:''});if(usesArchive(owner))replaceLegacy(owner,await legacy_retryBlocked(owner));return list(owner);}
export async function restore(owner,raw){const items=parseBackup(raw,owner);await freshArchive(owner);reserveArchive(owner);let added=0,skipped=0;for(const x of items){const rows=list(owner),prior=rows.filter(y=>y.projectId===x.projectId&&y.drawingId===x.drawingId&&y.pinId===x.pinId);if(rows.some(y=>y.operationId===x.operationId)||(prior.length&&!allowedNext(prior.map(y=>y.blocked==='restored_review'?{...y,blocked:''}:y),x))){skipped++;continue;}if(rows.length>=LIMIT)throw Error('Hàng chờ đầy. Các bản đã phục hồi vẫn an toàn; giữ file sao lưu.');putFast(owner,x);added++;}return {added,skipped};}
