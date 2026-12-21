import {readPdfChunks} from './internal_perf.mjs?v=10308';
import {validPhoto} from './internal_contractor_storage.mjs?v=10341';

export const accessLost=new Set(['portal_forbidden','member_required','invalid_login','login_required','member_blocked']);
const conflicts=new Set(['stale_version','portal_closed','not_found','operation_used']);
export function assignedPins(result,profile){
 if(!Array.isArray(result?.items))throw Error('Không đọc được danh sách lỗi.');
 return result.items.filter(pin=>pin.contractor===profile.contractor).sort((a,b)=>
  a.page-b.page||String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id));
}
export function photoPair(result){
 const media={};
 for(const kind of ['before','after'])if(validPhoto(result?.media?.[kind]))media[kind]=result.media[kind];
 return media;
}
export function completePhotoPair(pin,media){
 return (!pin.hasBefore||validPhoto(media?.before))&&(!pin.hasAfter||validPhoto(media?.after));
}
export async function contractorDetail(api,scope,pin,signal){
 const result=await api('contractorDetail',{...scope,pinId:pin.id},signal);
 if(result.pin?.id!==pin.id||result.pin?.contractor!==pin.contractor)throw Error('portal_forbidden');
 if(result.pin.version!==pin.version)throw Error('stale_version');
 return {pin:result.pin,media:photoPair(result)};
}
export async function contractorPdf(api,ctx,row,{alive,signal,progress=()=>{}}){
 return readPdfChunks({size:row.size,signal,alive,progress,
  fetchChunk:(offset,chunkSignal)=>api('contractorDrawingChunk',{...ctx,offset},chunkSignal)});
}

export async function prepareContractorProject({profile,store,previous,api,prepareShell,alive,signal,progress}){
 const check=()=>{if(!alive()||signal?.aborted)throw new DOMException('Aborted','AbortError');};
 check();
 progress('Đang chuẩn bị bộ chương trình ngoại tuyến…');
 const shell=await prepareShell();
 check();
 if(!shell?.ok)throw Error(shell?.error||'Chưa lưu được chương trình ngoại tuyến.');
 const request={projectId:profile.id,preferAssigned:true};
 const {items,preferredDrawingId}=await api('contractorDrawings',request,signal);
 check();
 if(!items.length)throw Error('Công trình chưa có bản vẽ hoặc lỗi được giao để tải.');
 const pack=store.start(profile,items.map(row=>({id:row.id,name:row.name,viewPdf:row.viewPdf===true,...(row.viewPdf?{size:row.size}:{})})));
 let committed=false;
 try{
  for(let i=0;i<pack.drawings.length;i++){
   check();
   const row=pack.drawings[i],ctx={projectId:profile.id,drawingId:row.id};
   progress('Đang lưu '+(i+1)+'/'+pack.drawings.length+' · '+row.name);
   const cached=previous?await store.loadDrawing(previous,row.id):null;
   const pins=assignedPins(await api('contractorPins',ctx,signal),profile);
   check();
   const bytes=row.viewPdf?(cached?.bytes?.byteLength===row.size?cached.bytes:await contractorPdf(api,ctx,row,{alive,signal})):null;
   const media=Object.create(null);
   const old=new Map(cached?.pins.map(pin=>[pin.id,pin.version]));
   for(let j=0;j<pins.length;j++){
    check();
    const pin=pins[j];
    if(!pin.hasBefore&&!pin.hasAfter)continue;
    if(old.get(pin.id)===pin.version&&completePhotoPair(pin,cached.media[pin.id]))media[pin.id]=cached.media[pin.id];
    else{
     const result=await contractorDetail(api,ctx,pin,signal);
     if(!completePhotoPair(pin,result.media))throw Error('Ảnh của ghim '+(pin.code||pin.id)+' chưa sẵn sàng. Thử tải lại.');
     media[pin.id]=result.media;
    }
    if((j+1)%5===0)progress('Đang lưu '+row.name+' · '+(j+1)+'/'+pins.length+' ghim');
   }
   check();await store.saveDrawing(pack,row,bytes,pins,media);
  }
  check();
  const latest=await api('contractorDrawings',{projectId:profile.id},signal);
  const signature=rows=>JSON.stringify(rows.map(row=>[row.id,row.name,!!row.viewPdf,row.size||0]));
  if(signature(items)!==signature(latest.items))throw Error('Danh mục bản vẽ vừa thay đổi. Bấm tải lại để cập nhật.');
  const envelope=await api('contractorOfflineGrant',{projectId:profile.id},signal);
  check();
  const saved=await store.publish({...pack,preferredDrawingId},envelope);
  committed=true;
  return saved;
 }finally{
  if(!committed)await store.discard(pack).catch(()=>{});
 }
}

export async function sendContractorPhotos({profile,items,api,store,alive,signal,progress}){
 let sent=0,blocked=0;
 const queue=items.filter(op=>op.projectId===profile.id&&op.contractor===profile.contractor&&!op.blocked).sort((a,b)=>a.queuedAt-b.queuedAt);
 for(const op of queue){
  if(!alive()||signal?.aborted)break;
  progress('Đang gửi ảnh '+(sent+blocked+1)+'/'+queue.length+'…');
  try{
   const result=await api('contractorSubmit',{projectId:op.projectId,drawingId:op.drawingId,pinId:op.pinId,
    version:op.version,operationId:op.operationId,after:op.after},signal);
   if(result.pin?.id!==op.pinId||result.pin.contractor!==profile.contractor||!Number.isSafeInteger(result.pin.version)||
    result.pin.version<=op.version||(!result.duplicate&&!result.pin.hasAfter))throw Error('Chưa xác nhận được ảnh đã gửi.');
   await store.finish(op);
   sent++;
  }catch(error){
   if(!conflicts.has(error.message))throw error;
   await store.finish(op,error.message);
   blocked++;
  }
 }
 return {sent,blocked};
}
