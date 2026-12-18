// Report-only snapshots. This module never writes an outbox, a cache or a server.
// Callers supply only confirmed rows from an authorized UID/project/drawing scope
// and re-check that scope before and after every asynchronous media read.
const MAX_PINS=200,MAX_OPERATIONS=100;
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const validPage=value=>Number.isInteger(value)&&value>=1&&value<=10000;
const version=value=>Number.isSafeInteger(value)&&value>=0;
const clone=value=>structuredClone(value);
function freeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  for(const child of Object.values(value))freeze(child);
  Object.freeze(value);
 }
 return value;
}
function fail(code,message){return Object.assign(Error(message),{code});}
const messages={
 report_chain:'Chuỗi ghi chú chờ gửi chưa đầy đủ. Mở Hàng chờ để đối chiếu ghim này.',
 report_conflict:'Ghim có xung đột chưa đối chiếu. Mở Hàng chờ trước khi đưa vào báo cáo.',
 report_base_missing:'Chưa lưu đủ dữ liệu gốc của ghim trên máy. Mở trang bản vẽ hoặc tải lại dữ liệu rồi thử lại.',
 report_base_changed:'Dữ liệu gốc của ghim đã thay đổi. Đối chiếu hàng chờ trước khi đưa vào báo cáo.',
 report_invalid:'Bản ghi của ghim chưa hợp lệ. Dữ liệu hàng chờ được giữ nguyên để đối chiếu.',
 report_delete_blocked:'Lệnh xóa ghim chưa thực hiện được. Đối chiếu hàng chờ trước khi đưa vào báo cáo.'
};
function errorFor(code){return messages[code]||messages.report_invalid;}
function inScope(value,projectId,drawingId){
 return (!value.projectId||value.projectId===projectId)&&(!value.drawingId||value.drawingId===drawingId);
}
function checkOwner(value,uid){
 for(const key of ['uid','owner','ownerUid','cacheUid']){
  if(value[key]!==undefined&&value[key]!==uid)throw fail('report_owner','Dữ liệu báo cáo thuộc tài khoản khác. Mở lại báo cáo bằng đúng tài khoản.');
 }
}
function validGeometry(value){return [value.x,value.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1);}
function photo(value){
 if(typeof value!=='string'||value.length>64000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 try{const bytes=atob(value.slice(value.indexOf(',')+1));return bytes.length>=4&&bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216&&bytes.charCodeAt(bytes.length-2)===255&&bytes.charCodeAt(bytes.length-1)===217;}catch{return false;}
}
function validOperation(op){
 return validId(op.operationId)&&version(op.version)&&validPage(op.page)&&validGeometry(op)
  &&typeof op.description==='string'&&op.description.length<=2000&&['open','progress','closed'].includes(op.state)
  &&(op.action===undefined||op.action==='pinDelete')
  &&(op.action!=='pinDelete'||op.version>=1)
  &&(op.description.trim()||op.action==='pinDelete'||op.approveImprovement===true||op.photoOnly===true&&op.version===0&&op.state==='open'&&!!op.before)
  &&(op.afterOperationId===undefined||validId(op.afterOperationId))
  &&['before','after'].every(key=>op[key]===undefined||op[key]===''||photo(op[key]));
}
// Acknowledged parents can disappear from the queue. Their child is valid only
// when its exact expected version is present in the confirmed snapshot.
function orderChain(operations){
 const byId=new Map(),children=new Map();
 for(const op of operations){if(byId.has(op.operationId))return null;byId.set(op.operationId,op);}
 const roots=[];
 for(const op of operations){
  if(!byId.has(op.afterOperationId)){roots.push(op);continue;}
  if(children.has(op.afterOperationId))return null;
  children.set(op.afterOperationId,op);
 }
 if(roots.length!==1)return null;
 const chain=[],seen=new Set();let next=roots[0];
 while(next&&!seen.has(next.operationId)){chain.push(next);seen.add(next.operationId);next=children.get(next.operationId);}
 if(chain.length!==operations.length||next)return null;
 for(let i=1;i<chain.length;i++)if(chain[i].version!==chain[i-1].version+1||chain[i-1].action==='pinDelete'||chain[i].page!==chain[0].page)return null;
 return chain;
}
function operationPin(op,prior){
 return {...prior,id:op.pinId,page:op.page,x:op.x,y:op.y,description:op.description,state:op.state,
  ...(op.pinCode?{pinCode:op.pinCode}:{}),...(op.management!==undefined?{management:clone(op.management)}:{}),
  createdById:prior?.createdById||op.createdById,createdAt:prior?.createdAt||op.queuedAt||'',
  version:op.version,pending:true,pendingPhoto:op.photoOnly===true&&!op.blocked&&!op.conflict,
  conflict:!!op.conflict,blocked:op.blocked||'',operationId:op.operationId,
  hasBefore:!!op.before||!!prior?.hasBefore,hasAfter:!!op.after||!!prior?.hasAfter,
  localBefore:op.before||prior?.localBefore||'',localAfter:op.after||prior?.localAfter||''};
}

/**
 * `queueOwner` must be the UID passed to Offline.list(), not an email or author.
 * `pages` is optional; omitted means all locally available drawing pages.
 * `offline` supplies the application's pinLabels/compactPinCode functions so
 * numbering stays identical to the map, including deleted-pin tombstones.
 * `entries` contains visible rows, including explicitly blocked error rows.
 */
export function createReportSnapshot({uid,queueOwner,projectId,drawingId,pages,confirmed=[],queue=[],offline}={}){
 if(!uid||queueOwner!==uid)throw fail('report_owner','Chưa xác nhận tài khoản sở hữu hàng chờ báo cáo.');
 if(!validId(projectId)||!validId(drawingId)||!Array.isArray(confirmed)||!Array.isArray(queue)||typeof offline?.pinLabels!=='function'||typeof offline?.compactPinCode!=='function')throw fail('report_scope','Phạm vi báo cáo chưa hợp lệ.');
 const selectedPages=pages==null?null:new Set(pages);
 if(selectedPages&&[...selectedPages].some(n=>!validPage(n)))throw fail('report_scope','Trang báo cáo chưa hợp lệ.');
 const selected=n=>!selectedPages||selectedPages.has(n),bases=new Map(),groups=new Map(),knownOperations=new Map();
 for(const row of queue)if(validId(row?.operationId))knownOperations.set(row.operationId,(knownOperations.get(row.operationId)||0)+1);
 for(const raw of confirmed){
  if(!raw||!inScope(raw,projectId,drawingId)||!selected(raw.page))continue;
  checkOwner(raw,uid);
  if(raw.pending)throw fail('report_invalid','Nguồn dữ liệu gốc chứa bản nháp chưa xác nhận.');
  if(!validId(raw.id)||!validPage(raw.page)||!validGeometry(raw)||!version(raw.version))throw fail('report_invalid',errorFor('report_invalid'));
  const prior=bases.get(raw.id);
  if(prior&&prior.page!==raw.page)throw fail('report_invalid','Một mã ghim xuất hiện trên nhiều trang. Tải lại dữ liệu rồi thử lại.');
  // Prefer a whole newer confirmed row; never mix fields from two versions.
  if(!prior||raw.version>=prior.version)bases.set(raw.id,clone(raw));
 }
 let operations=0;
 for(const raw of queue){
  if(!raw||raw.projectId!==projectId||raw.drawingId!==drawingId||!selected(raw.page))continue;
  checkOwner(raw,uid);
  if(!validId(raw.pinId))throw fail('report_invalid',errorFor('report_invalid'));
  if(++operations>MAX_OPERATIONS)throw fail('report_limit','Phạm vi có trên 100 cập nhật chờ. Hãy thu hẹp phạm vi báo cáo.');
  if(!groups.has(raw.pinId))groups.set(raw.pinId,[]);
  groups.get(raw.pinId).push(clone(raw));
 }
 const ids=new Set([...bases.keys(),...groups.keys()]);
 if(ids.size>MAX_PINS)throw fail('report_limit','Phạm vi có trên 200 ghim. Hãy chọn từng trang hoặc thu hẹp phạm vi.');
 const all=[],issues=[];
 for(const id of ids){
  const base=bases.get(id)||null,ops=groups.get(id)||[];
  if(!ops.length){all.push({pin:clone(base),basePin:clone(base),media:{},pending:false,operationIds:[],error:'',errorCode:''});continue;}
  let errorCode='',chain=orderChain(ops);
  if(ops.some(op=>!validOperation(op)))errorCode='report_invalid';
  else if(!chain||ops.some(op=>knownOperations.get(op.operationId)>1)||chain[0].afterOperationId&&knownOperations.has(chain[0].afterOperationId))errorCode='report_chain';
  else if(chain.some(op=>op.conflict||op.blocked==='stale_version'))errorCode='report_conflict';
  const first=chain?.[0]||ops[0];
  if(!errorCode){
   if(first.version===0){if(base||first.afterOperationId)errorCode=base?'report_base_changed':'report_chain';}
   else if(!base)errorCode='report_base_missing';
   else if(base.deleted||base.version!==first.version||base.page!==first.page)errorCode='report_base_changed';
  }
  // An invalid chain cannot borrow newer metadata or photographs. Keep its
  // latest local contents visible as an error row for deliberate correction.
  if(!chain)chain=[...ops].sort((a,b)=>(a.version||0)-(b.version||0)||String(a.queuedAt||'').localeCompare(String(b.queuedAt||'')));
  const exactBase=!errorCode&&base?clone(base):null;
  let pin=exactBase?clone(exactBase):null;const media={};
  for(const op of chain){
   if(op.action==='pinDelete'){
    if(op.blocked||op.conflict){errorCode||='report_delete_blocked';pin=operationPin(op,pin);pin.deleted=false;}
    else{pin=operationPin(op,pin);pin.deleted=true;}
   }else{pin=operationPin(op,pin);pin.deleted=false;}
   for(const key of ['before','after'])if(photo(op[key]))media[key]=op[key];
  }
  if(errorCode)pin.deleted=false;
  const entry={pin,basePin:exactBase,media,pending:true,operationIds:chain.map(op=>op.operationId),error:errorCode?errorFor(errorCode):'',errorCode};
  if(errorCode)issues.push({pinId:id,code:errorCode,message:entry.error,blocking:true});
  else if(chain.some(op=>op.blocked))issues.push({pinId:id,code:'report_pending_blocked',message:'Bản lưu trên máy đang chờ đối chiếu hoặc gửi lại; chưa xác nhận trên hệ thống.',blocking:false});
  all.push(entry);
 }
 all.sort((a,b)=>a.pin.page-b.pin.page||String(a.pin.createdAt||'').localeCompare(String(b.pin.createdAt||''))||a.pin.id.localeCompare(b.pin.id));
 for(const n of new Set(all.map(entry=>entry.pin.page))){
  const pageEntries=all.filter(entry=>entry.pin.page===n),labels=offline.pinLabels(pageEntries.map(entry=>clone(entry.pin)));
  for(const entry of pageEntries)entry.pin.reportNo=offline.compactPinCode(labels.get(entry.pin.id));
 }
 const entries=all.filter(entry=>!entry.pin.deleted);
 return freeze({entries,pins:entries.map(entry=>entry.pin),pendingCount:entries.filter(entry=>entry.pending).length,issues});
}

/**
 * Local queue images win. Missing inherited images and required imported legacy
 * metadata may be read from the exact confirmed base version through injected
 * read-only callbacks. No new local pin is ever sent to `loadDetail`, and a
 * changed remote version is rejected. Missing legacy fields never become
 * silently empty contractor/date fields in the exported report.
 */
export async function resolveReportDetail(entry,{loadMedia,loadDetail,alive=()=>true}={}){
 const check=()=>{if(!alive())throw fail('report_cancelled','Đã hủy báo cáo hoặc quyền truy cập đã thay đổi.');};
 check();
 if(!entry?.pin)throw fail('report_invalid',errorFor('report_invalid'));
 if(entry.error)throw fail(entry.errorCode||'report_invalid',entry.error);
 const pin=entry.pin,base=entry.basePin,media={...entry.media};
 const validLegacy=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 let legacy=validLegacy(entry.legacy)?clone(entry.legacy):validLegacy(base?.legacy)?clone(base.legacy):null;
 const missingLegacy=()=>!!pin.legacyImported&&!legacy;
 const missing=()=>['before','after'].filter(key=>pin[key==='before'?'hasBefore':'hasAfter']&&!media[key]);
 const add=source=>{for(const key of missing())if(source?.[key]){if(!photo(source[key]))throw fail('report_photo_invalid','Ghim '+pin.reportNo+' có ảnh không hợp lệ. Ảnh gốc và hàng chờ vẫn được giữ nguyên.');media[key]=source[key];}};
 if((missing().length||missingLegacy())&&base&&typeof loadMedia==='function'){
  const cached=await loadMedia(base);check();add(cached);if(validLegacy(cached?.legacy))legacy=clone(cached.legacy);
 }
 if((missing().length||missingLegacy())&&base&&typeof loadDetail==='function'){
  const detail=await loadDetail(base);check();
  if(!detail?.pin||detail.pin.id!==base.id||detail.pin.version!==base.version||detail.pin.page!==base.page||detail.pin.deleted)throw fail('report_base_changed','Ghim '+pin.reportNo+' đã thay đổi. Tải lại danh sách rồi xuất lại.');
  add(detail.media);if(validLegacy(detail.legacy))legacy=clone(detail.legacy);
 }
 if(missing().length)throw fail('report_photo_missing','Ghim '+pin.reportNo+' chưa lưu đủ ảnh trên máy. Kết nối mạng để tải ảnh của ghim này rồi xuất lại.');
 if(missingLegacy())throw fail('report_legacy_missing','Ghim '+pin.reportNo+' chưa lưu đủ thông tin nhập cũ (nhà thầu, ngày phát hiện và thông tin nguồn). Kết nối mạng để tải bổ sung rồi xuất lại; không cần gửi hàng chờ.');
 check();return freeze({pin:clone(pin),media,...(legacy?{legacy:clone(legacy)}:{})});
}
