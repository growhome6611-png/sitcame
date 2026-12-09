import {normalize} from '/internal_management.mjs?v=9050';
/* V8.8: local outbox. The server remains authoritative; no direct Firestore writes. */
const DB='sitecam_v8_outbox', STORE='outbox';
export const LIMIT=100;
// RC8.5: bounded local storage. Never report a successful write before commit.
const LOCAL_TIMEOUT=8000, LOCK_TIMEOUT=10000;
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
export function list(owner){return change(owner,rows=>({result:rows}),false)}
export function add(owner,item){return change(owner,rows=>{if(rows.some(x=>x.operationId===item.operationId))return {rows,result:rows};if(rows.length>=LIMIT)throw Error('Hàng chờ đầy (100). Gửi hoặc sao lưu bản nháp trước.');const prior=rows.filter(x=>x.projectId===item.projectId&&x.drawingId===item.drawingId&&x.pinId===item.pinId);if(prior.length&&!(prior.length===1&&prior[0].photoOnly===true&&prior[0].version===0&&item.version===1&&item.afterOperationId===prior[0].operationId&&!prior[0].blocked&&!prior[0].conflict))throw Error('Ghim đã có bản nháp chờ. Mở hàng chờ để đối chiếu.');const next=[...rows,item];return {rows:next,result:next}})}
export function remove(owner,id,discard=false){return change(owner,rows=>{if(discard&&rows.some(x=>x.afterOperationId===id))throw Error('Ghim còn ghi chú chờ gửi. Bỏ ghi chú sau trước nếu thực sự muốn hủy.');const next=rows.filter(x=>x.operationId!==id);return {rows:next,result:next}})}
export function mark(owner,id,reason){return change(owner,rows=>{const next=rows.map(x=>x.operationId===id?{...x,conflict:reason==='stale_version'||x.conflict||false,blocked:reason}:x);return {rows:next,result:next}})}
export function retryBlocked(owner){return change(owner,rows=>{const next=rows.map(x=>x.conflict?x:{...x,blocked:''});return {rows:next,result:next}})}
export async function migrate(owner,key,storage=localStorage){const raw=storage.getItem(key);if(raw===null)return;const old=JSON.parse(raw);if(!Array.isArray(old)||old.some(x=>!x||typeof x.operationId!=='string'||!x.operationId||typeof x.pinId!=='string'))throw Error('Hàng chờ cũ không hợp lệ. Giữ nguyên dữ liệu cũ để phục hồi.');await change(owner,rows=>{if(storage.getItem(key)!==raw)return {rows};const ids=new Set(rows.map(x=>x.operationId)),next=[...rows];for(const x of old)if(!ids.has(x.operationId)){next.push(x);ids.add(x.operationId)}return {rows:next}});if(storage.getItem(key)===raw)storage.removeItem(key);}
export async function lock(owner,fn){if(!globalThis.navigator?.locks)return fn();const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),LOCK_TIMEOUT);try{return await navigator.locks.request('sitecam-v8-outbox:'+owner,{signal:ac.signal},async()=>{clearTimeout(timer);return fn()});}finally{clearTimeout(timer)}}
export function networkError(e){return e instanceof TypeError||['AbortError','TimeoutError','NetworkError'].includes(e?.name)||['auth/network-request-failed','unavailable','deadline-exceeded'].includes(e?.code)}
export function visiblePins(server,rows,p,d,n){const pins=new Map(server.map(x=>[x.id,x]));for(const x of rows){if(x.projectId!==p||x.drawingId!==d||x.page!==n)continue;const prior=pins.get(x.pinId);pins.set(x.pinId,{...prior,id:x.pinId,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,...(x.management!==undefined?{management:x.management}:{}),createdAt:prior?.createdAt||x.queuedAt||'',version:prior?.version||x.version,hasBefore:!!x.before||!!prior?.hasBefore,hasAfter:!!x.after||!!prior?.hasAfter,localBefore:x.before||prior?.localBefore||'',localAfter:x.after||prior?.localAfter||'',pendingPhoto:x.photoOnly===true&&!x.blocked&&!x.conflict,pending:true,conflict:!!x.conflict,blocked:x.blocked||'',operationId:x.operationId})}return [...pins.values()].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id))}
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
  if(!x||!['projectId','drawingId','pinId','operationId'].every(k=>validId(x[k]))||!Number.isSafeInteger(x.version)||x.version<0||!Number.isInteger(x.page)||x.page<1||x.page>10000||![x.x,x.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1)||typeof x.description!=='string'||(!x.description.trim()&&!(x.photoOnly===true&&x.version===0&&x.state==='open'&&!!x.before))||x.description.length>2000||!['open','progress','closed'].includes(x.state)||!validPhoto(x.before??'')||!validPhoto(x.after??''))bad();
  let management;try{if(x.management!==undefined)management=normalize(x.management)}catch{bad()}
  const k=JSON.stringify([x.projectId,x.drawingId,x.pinId]);const prior=pins.get(k);if(ids.has(x.operationId)||(prior&&!(prior.photoOnly===true&&prior.version===0&&x.version===1&&x.afterOperationId===prior.operationId)))bad();if(x.afterOperationId!==undefined&&!validId(x.afterOperationId))bad();ids.add(x.operationId);pins.set(k,x);
  return {projectId:x.projectId,drawingId:x.drawingId,pinId:x.pinId,operationId:x.operationId,version:x.version,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,...(management!==undefined?{management}:{}),before:x.before??'',after:x.after??'',...(x.photoOnly===true?{photoOnly:true}:{}),...(x.afterOperationId?{afterOperationId:x.afterOperationId}:{}),queuedAt:typeof x.queuedAt==='string'&&Number.isFinite(Date.parse(x.queuedAt))?new Date(x.queuedAt).toISOString():new Date().toISOString(),conflict:x.conflict===true||x.blocked==='stale_version',blocked:'restored_review'};
 });
}
export async function restore(owner,raw){const items=parseBackup(raw,owner);return change(owner,rows=>{const ids=new Set(rows.map(x=>x.operationId)),next=[...rows];let added=0,skipped=0;for(const x of items){const k=JSON.stringify([x.projectId,x.drawingId,x.pinId]);const prior=next.filter(y=>JSON.stringify([y.projectId,y.drawingId,y.pinId])===k);if(ids.has(x.operationId)||(prior.length&&!(prior.length===1&&prior[0].photoOnly===true&&prior[0].version===0&&x.version===1&&x.afterOperationId===prior[0].operationId))){skipped++;continue;}next.push(x);ids.add(x.operationId);added++;}if(next.length>LIMIT)throw Error('Vượt giới hạn 100 bản nháp. Không nhập thêm; hãy giữ file sao lưu.');return {rows:next,result:{added,skipped}}});}
