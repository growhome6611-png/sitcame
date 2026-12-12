import {checkNotice} from './internal_management.mjs';
// RC4: prepare a SiteWarning draft from verified, saved Firebase issues.
// No Firestore writes, no legacy pin writes, no automatic issue publication.
const typeSet=new Set(['quality','safety','progress']);
const text=v=>String(v??'').trim();
function photo(src,name){
  if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src))throw Error('Ảnh đã đồng bộ không hợp lệ: '+name);
  const bytes=atob(src.split(',')[1]);
  return {name,blob:new Blob([Uint8Array.from(bytes,c=>c.charCodeAt(0))],{type:'image/jpeg'})};
}
export async function prepareWarning({items,meta,notice,detail,alive=()=>true,progress=()=>{}}){
  const check=()=>{if(!alive())throw Error('Phiên công trình đã thay đổi.');};check();
  if(!Array.isArray(items)||!items.length||items.length>15)throw Error('Chọn 1–15 ghim đã lưu.');
  if(!typeSet.has(notice.type)||!text(notice.contractor)||!text(notice.engineer)||!/^\d{4}-\d{2}-\d{2}$/.test(notice.deadline)||!text(notice.instruction))throw Error('Nhập nhà thầu, kỹ sư, hạn và yêu cầu khắc phục.');
  const lines=[],images=[],missing=[],keys=[];let size=0;
  for(let i=0;i<items.length;i++){
    const {pin,translation}=items[i];check();if(!pin.id||!pin.version||!text(pin.description)||!Number.isInteger(pin.page))throw Error('Chỉ chọn ghim đã lưu và có nội dung.');
    progress(`Đang đọc ghim ${i+1}/${items.length}…`);const r=await detail(pin);check();
    if(r.pin?.id!==pin.id||r.pin.version!==pin.version)throw Error('Ghim đã thay đổi. Tải lại danh sách trước khi lập biên bản.');
    checkNotice([{pin:r.pin}],notice);const ref=`Trang ${pin.page} · Ghim ${pin.reportNo||pin.id}`;const media=r.media||{};
    const pics=[];for(const k of ['before','after']){if(!media[k]){if(k==='before'||(k==='after'&&r.pin.hasAfter))missing.push(ref+' – '+(k==='before'?'hiện trạng':'khắc phục'));continue;}
      const im=photo(media[k],ref+' – '+(k==='before'?'hiện trạng':'khắc phục'));size+=im.blob.size;if(size>12*1024*1024)throw Error('Tổng ảnh vượt 12 MiB. Chia thành nhiều biên bản.');images.push(im);pics.push(images.length+' ('+(k==='before'?'hiện trạng':'khắc phục')+')');}
    const location=text(r.pin.management?.location);lines.push(`${ref}${location?'\nVị trí / 位置: '+location:''}\n${text(r.pin.description)}${text(translation)?'\n'+text(translation):''}\nẢnh / 照片: ${pics.join(', ')||'—'}`);
    keys.push({id:pin.id,page:pin.page,version:pin.version,number:pin.reportNo||null});
  }
  const token=crypto.randomUUID();return {token,code:'SC-'+new Date().toISOString().slice(0,10).replace(/-/g,'')+'-'+token.slice(0,8).toUpperCase(),project:meta.project,item:meta.drawing,contractor:text(notice.contractor),contract:text(notice.contract),engineer:text(notice.engineer),type:notice.type,images,missing,content:lines.join('\n\n')+'\n\n整改期限 / Hạn khắc phục: '+notice.deadline+(text(notice.basis)?'\nCăn cứ / 依据: '+text(notice.basis):'')+'\n'+text(notice.instruction),firebaseSource:{projectId:meta.projectId,drawingId:meta.drawingId,keys}};
}
