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
export function visiblePins(server,rows,p,d,n){const pins=new Map(server.map(x=>[x.id,x]));for(const x of rows){if(x.projectId!==p||x.drawingId!==d||x.page!==n)continue;const prior=pins.get(x.pinId);pins.set(x.pinId,{...prior,id:x.pinId,page:x.page,x:x.x,y:x.y,description:x.description,state:x.state,createdAt:prior?.createdAt||x.queuedAt||'',pending:true,conflict:!!x.conflict,blocked:x.blocked||'',operationId:x.operationId})}return [...pins.values()].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id))}
export function backup(owner,rows){return JSON.stringify({format:'sitecam-v8-outbox-backup',version:1,owner,exportedAt:new Date().toISOString(),items:rows},null,2)}
