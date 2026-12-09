import {normalize} from '/internal_management.mjs?v=9050';
/* V8.8: local outbox. The server remains authoritative; no direct Firestore writes. */
const DB='sitecam_v8_outbox', STORE='outbox';
export const LIMIT=100;
let opening;
function database(){return opening||(opening=new Promise((resolve,reject)=>{
 const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();opening=null};resolve(db)};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Kho ban nhap dang bi khoa. Dong tab SiteCam khac va thu lai.'));
}).catch(e=>{opening=null;throw e}));}
// Read/modify/write one account in a single transaction; resolve only after commit.
async function change(owner,fn,write=true){if(!owner)throw Error('Missing owner');const db=await database();return new Promise((resolve,reject)=>{
 let result,error;const t=db.transaction(STORE,write?'readwrite':'readonly'),s=t.objectStore(STORE),r=s.get(owner);
 r.onsuccess=()=>{try{const current=r.result||[];if(!Array.isArray(current))throw Error('Invalid outbox');const next=fn(current);result=next.result;if(write)s.put(next.rows,owner)}catch(e){error=e;t.abort()}};
 t.oncomplete=()=>resolve(result);t.onabort=()=>reject(error||t.error||Error('Local save aborted'));t.onerror=()=>{};
});}
export function list(owner){return change(owner,rows=>({result:rows}),false)}
export function add(owner,item){return change(owner,rows=>{if(rows.some(x=>x.operationId===item.operationId))return {rows,result:rows};if(rows.length>=LIMIT)throw Error('Hàng chờ đầy (100). Gửi hoặc sao lưu bản nháp trước.');if(rows.some(x=>x.projectId===item.projectId&&x.drawingId===item.drawingId&&x.pinId===item.pinId))throw Error('Ghim đã có bản nháp chờ. Mở hàng chờ để đối chiếu.');const next=[...rows,item];return {rows:next,result:next}})}
export function remove(owner,id){return change(owner,rows=>{const next=rows.filter(x=>x.operationId!==id);return {rows:next,result:next}})}
export function mark(owner,id,reason){return change(owner,rows=>{const next=rows.map(x=>x.operationId===id?{...x,conflict:reason==='stale_version'||x.conflict||false,blocked:reason}:x);return {rows:next,result:next}})}
export function retryBlocked(owner){return change(owner,rows=>{const next=rows.map(x=>x.conflict?x:{...x,blocked:''});return {rows:next,result:next}})}
export async function migrate(owner,key,storage=localStorage){const raw=storage.getItem(key);if(raw===null)return;const old=JSON.parse(raw);if(!Array.isArray(old)||old.some(x=>!x||typeof x.operationId!=='string'||!x.operationId||typeof x.pinId!=='string'))throw Error('Hàng chờ cũ không hợp lệ. Giữ nguyên dữ liệu cũ để phục hồi.');await change(owner,rows=>{if(storage.getItem(key)!==raw)return {rows};const ids=new Set(rows.map(x=>x.operationId)),next=[...rows];for(const x of old)if(!ids.has(x.operationId)){next.push(x);ids.add(x.operationId)}return {rows:next}});if(storage.getItem(key)===raw)storage.removeItem(key);}
export async function lock(owner,fn){if(globalThis.navigator?.locks)return navigator.locks.request('sitecam-v8-outbox:'+owner,fn);return fn()}
export function networkError(e){return e instanceof TypeError||['AbortError','TimeoutError','NetworkError'].includes(e?.name)||['auth/network-request-failed','unavailable','deadline-exceeded'].includes(e?.code)}
export function visiblePins(server,rows,p,d,n){const pins=new Map(server.map(x=>[x.id,x]));for(const x of rows){if(x.projectId!==p||x.drawingId!==d||x.page!==n)continue;const prior=pins.get(x.pinId);pins.set(x.pinId,{...prior,id:x.pinId,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,...(x.management!==undefined?{management:x.management}:{}),createdAt:prior?.createdAt||x.queuedAt||'',pending:true,conflict:!!x.conflict,blocked:x.blocked||'',operationId:x.operationId})}return [...pins.values()].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id))}
export function backup(owner,rows){return JSON.stringify({format:'sitecam-v8-outbox-backup',version:1,owner,exportedAt:new Date().toISOString(),items:rows},null,2)}

// V9 release candidate: restore only a validated backup for the same UID.
export const BACKUP_MAX=16*1024*1024;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
function validPhoto(v){if(v==='')return true;if(typeof v!=='string'||v.length>64000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return false;try{const b=atob(v.split(',')[1]);return b.length>=4&&b.charCodeAt(0)===255&&b.charCodeAt(1)===216&&b.charCodeAt(b.length-2)===255&&b.charCodeAt(b.length-1)===217}catch{return false}}
export function parseBackup(raw,owner){
 if(typeof raw!=='string'||raw.length>BACKUP_MAX)throw Error('File sao lưu quá lớn hoặc không hợp lệ.');
 const v=JSON.parse(raw);if(!v||v.format!=='sitecam-v8-outbox-backup'||v.version!==1||!Array.isArray(v.items)||v.items.length>LIMIT)throw Error('Không đúng định dạng sao lưu hàng chờ SiteCam.');
 if(!owner||v.owner!==owner)throw Error('File thuộc định danh khác. Không thể phục hồi vào tài khoản này.');
 const ids=new Set(),pins=new Set();return v.items.map((x,i)=>{
  const bad=()=>{throw Error('Bản nháp '+(i+1)+' không hợp lệ. Chưa nhập dữ liệu.')};
  if(!x||!['projectId','drawingId','pinId','operationId'].every(k=>validId(x[k]))||!Number.isSafeInteger(x.version)||x.version<0||!Number.isInteger(x.page)||x.page<1||x.page>10000||![x.x,x.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1)||typeof x.description!=='string'||!x.description.trim()||x.description.length>2000||!['open','progress','closed'].includes(x.state)||!validPhoto(x.before??'')||!validPhoto(x.after??''))bad();
  let management;try{if(x.management!==undefined)management=normalize(x.management)}catch{bad()}
  const k=JSON.stringify([x.projectId,x.drawingId,x.pinId]);if(ids.has(x.operationId)||pins.has(k))bad();ids.add(x.operationId);pins.add(k);
  return {projectId:x.projectId,drawingId:x.drawingId,pinId:x.pinId,operationId:x.operationId,version:x.version,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,...(management!==undefined?{management}:{}),before:x.before??'',after:x.after??'',queuedAt:typeof x.queuedAt==='string'&&Number.isFinite(Date.parse(x.queuedAt))?new Date(x.queuedAt).toISOString():new Date().toISOString(),conflict:x.conflict===true||x.blocked==='stale_version',blocked:'restored_review'};
 });
}
export async function restore(owner,raw){const items=parseBackup(raw,owner);return change(owner,rows=>{const ids=new Set(rows.map(x=>x.operationId)),pins=new Set(rows.map(x=>JSON.stringify([x.projectId,x.drawingId,x.pinId]))),next=[...rows];let added=0,skipped=0;for(const x of items){const k=JSON.stringify([x.projectId,x.drawingId,x.pinId]);if(ids.has(x.operationId)||pins.has(k)){skipped++;continue;}next.push(x);ids.add(x.operationId);pins.add(k);added++;}if(next.length>LIMIT)throw Error('Vượt giới hạn 100 bản nháp. Không nhập thêm; hãy giữ file sao lưu.');return {rows:next,result:{added,skipped}}});}
