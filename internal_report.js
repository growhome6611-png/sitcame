import {createClassicRenderer,adaptPin} from './internal_legacy_report.mjs?v=10330';
import {drawPin} from './internal_pin_style.mjs?v=10334';
import {current,levels,types,overdue} from './internal_management.mjs';
// V8.3 local report generator. No Firebase writes, external fonts, or third-party upload.
const W=1240,H=1754,M=78,R=W-M,CW=R-M;
const FONT='Arial, "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", sans-serif';
const states={open:'未处理 / Chưa xử lý',progress:'处理中 / Đang xử lý',closed:'已处理 / Đã xử lý'};
const safe=s=>String(s??'');
function font(ctx,size,bold=false){ctx.font=`${bold?'bold ':''}${size}px ${FONT}`;ctx.fillStyle='#111';ctx.textBaseline='top';ctx.textAlign='left';}
export function wrap(ctx,text,max){const lines=[];const segment=typeof Intl.Segmenter==='function'?new Intl.Segmenter('vi',{granularity:'grapheme'}):null;for(const para of safe(text).replace(/\r\n?/g,'\n').split('\n')){let line='';for(const word of para.match(/\s+|[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u3400-\u9fff\u3000-\u303f\uff00-\uffef]+/gu)||[]){if(line&&ctx.measureText(line+word).width>max){lines.push(line.trimEnd());line='';}if(!line&&/^\s+$/.test(word))continue;if(ctx.measureText(word).width<=max){line+=word;continue;}for(const char of segment?Array.from(segment.segment(word),x=>x.segment):Array.from(word)){if(line&&ctx.measureText(line+char).width>max){lines.push(line);line='';}line+=char;}}lines.push(line.trimEnd());}return lines;}
function write(ctx,text,x,y,max,size=25,bold=false){font(ctx,size,bold);const lines=wrap(ctx,text,max);for(const s of lines){ctx.fillText(s,x,y);y+=Math.ceil(size*1.38);}return y;}
function border(ctx,x,y,w,h){ctx.strokeStyle='#333';ctx.lineWidth=1.5;ctx.strokeRect(x+.75,y+.75,w-1.5,h-1.5);}
function line(ctx,x,y,x2,y2){ctx.strokeStyle='#333';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();}
function center(ctx,text,x,y,w,size=25,bold=false){font(ctx,size,bold);ctx.textAlign='center';ctx.fillText(text,x+w/2,y);ctx.textAlign='left';}
function image(src){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Không đọc được ảnh.'));i.src=src;});}
async function loadPhoto(src){if(!src)return null;if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src))throw Error('Ảnh báo cáo không hợp lệ.');return image(src);}
function contain(ctx,im,x,y,w,h){const iw=im.width||im.naturalWidth,ih=im.height||im.naturalHeight,k=Math.min(w/iw,h/ih),a=iw*k,b=ih*k,px=x+(w-a)/2,py=y+(h-b)/2;ctx.drawImage(im,px,py,a,b);return {x:px,y:py,w:a,h:b};}
function date(s){const d=new Date(s);return Number.isFinite(+d)?d.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour12:false}):'—';}
function makeCanvas(){const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);return {c,ctx};}
function base(ctx,meta,p,seq,total,continuation,logo){if(logo)contain(ctx,logo,M,46,96,70);font(ctx,24,true);ctx.fillText('DONG HUI  |  SITE CAM',M+110,52);font(ctx,20);ctx.fillText(meta.improvementReport?'施工单位 / NHÀ THẦU':'内部巡查 / TUẦN TRA NỘI BỘ',M+110,83);line(ctx,M,125,R,125);center(ctx,'现场问题整改记录',M,145,CW,36,true);center(ctx,meta.improvementReport?'BÁO CÁO CẢI THIỆN':'BÁO CÁO HIỆN TRẠNG VÀ KHẮC PHỤC',M,195,CW,31,true);let y=250;y=write(ctx,'项目 / Công trình: '+meta.project,M,y,CW,25,true);y=write(ctx,'图纸 / Bản vẽ: '+meta.drawing,M,y,CW,25);y=write(ctx,`图纸页 / Trang bản vẽ: ${p.page}   ·   报告项 / Mục: ${seq}/${total}   ·   编号 / ID: ${safe(p.id).slice(0,12)}`,M,y,CW,23);if(p.reportNo!==undefined&&p.reportNo!==null)y=write(ctx,'图上编号 / Ghim trên trang: '+p.reportNo,M,y,CW,23);if(continuation)y=write(ctx,'续页 / Trang tiếp theo của cùng ghim',M,y,CW,23,true);return y+12;}
function localNote(meta){return meta.localCount>0?'本机数据未同步 / Có dữ liệu trên máy chưa đồng bộ':'';}
function footer(ctx,meta,p,part){line(ctx,M,H-93,R,H-93);write(ctx,'导出 / Xuất: '+date(meta.at)+' (UTC+7) · Phiên bản ghim / 版本 '+p.version,M,H-79,CW,19);font(ctx,19);ctx.fillText('编制人 / Người lập: '+(meta.author||'—'),M,H-52,CW-250);ctx.textAlign='right';ctx.fillText((meta.noticeCode?'SiteWarning '+meta.noticeCode:'SiteCam')+' · '+part,R,H-52);ctx.textAlign='left';if(localNote(meta)){font(ctx,17);ctx.fillText(localNote(meta),M,H-25,CW);}}
function section(ctx,title,y){return write(ctx,title,M,y,CW,26,true)+4;}
function photoBox(ctx,im,label,x,y,w,h){border(ctx,x,y,w,h);center(ctx,label,x,y+10,w,24,true);line(ctx,x,y+47,x+w,y+47);if(im)contain(ctx,im,x+10,y+57,w-20,h-67);else center(ctx,'无照片 / Chưa có ảnh',x,y+Math.round(h/2),w,22);}
// One issue per first page; all text is retained by continuation pages.
export async function issuePages(meta,p,media,plan,seq,total,translation,emit,alive,logo){
 const [before,after]=await Promise.all([loadPhoto(media.before),loadPhoto(media.after)]);if(!alive())throw Error('Đã hủy báo cáo.');
 let {c,ctx}=makeCanvas(),y=base(ctx,meta,p,seq,total,false,logo),part=1;
 try{
 y=write(ctx,'状态 / Trạng thái: '+(states[p.state]||safe(p.state)),M,y,CW,25,true);
 y=write(ctx,'创建 / Tạo: '+safe(p.createdBy)+' · '+date(p.createdAt),M,y,CW,22);
 y=write(ctx,'更新 / Cập nhật: '+safe(p.updatedBy)+' · '+date(p.updatedAt),M,y,CW,22)+8;
 if(y>H-650)throw Error('Thông tin đầu báo cáo quá dài để trình bày. Hãy rút gọn tên công trình/bản vẽ.');
 if(plan){
  y=section(ctx,'位置示意 / Vị trí trên bản vẽ',y);const available=H-105-y-115, mapH=Math.min(320,Math.max(180,Math.floor(available*.45)));
  border(ctx,M,y,CW,mapH);const loc=contain(ctx,plan,M+10,y+10,CW-20,mapH-20);
  if(Number.isFinite(p.x)&&Number.isFinite(p.y)){
   const px=loc.x+loc.w*Math.max(0,Math.min(1,p.x)),py=loc.y+loc.h*Math.max(0,Math.min(1,p.y));
   ctx.strokeStyle='#111';ctx.lineWidth=3;ctx.beginPath();ctx.arc(px,py,15,0,2*Math.PI);ctx.stroke();ctx.beginPath();ctx.moveTo(px-22,py);ctx.lineTo(px+22,py);ctx.moveTo(px,py-22);ctx.lineTo(px,py+22);ctx.stroke();
  }
  y+=mapH+16;
 }
 y=section(ctx,'照片对比 / So sánh ảnh',y);const gap=12,w=(CW-gap)/2,ph=Math.min(350,Math.max(180,H-105-y-100));
 photoBox(ctx,before,'整改前 / Hiện trạng',M,y,w,ph);photoBox(ctx,after,'整改后 / Khắc phục',M+w+gap,y,w,ph);y+=ph+16;
 const blocks=[['原文 / Nội dung gốc',safe(p.description)],['补充译文 / Bản dịch bổ sung',safe(translation)||'未提供 / Chưa cung cấp']];
 const nextPage=async()=>{footer(ctx,meta,p,part);await emit(c);c.width=c.height=1;if(!alive())throw Error('Đã hủy báo cáo.');({c,ctx}=makeCanvas());part++;y=base(ctx,meta,p,seq,total,true,logo);};
 for(const [title,value] of blocks){if(y+90>H-105)await nextPage();y=section(ctx,title,y);font(ctx,25);const lines=wrap(ctx,value,CW);for(const s of lines){if(y+35>H-105){await nextPage();y=section(ctx,title+' (续 / tiếp)',y);}font(ctx,25);ctx.fillText(s,M,y);y+=35;}y+=12;}
 footer(ctx,meta,p,part);await emit(c);return part;
 }finally{c.width=c.height=1;}
}

// RC2: classic SiteCam report: marked drawing first, then a four-column issue sheet.
// Missing structured V9 fields remain blank. Imported metadata is explicitly labelled source data.
function fitLines(ctx,value,x,y,w,h,size=25,bold=false){let lines;for(;size>=14;size--){font(ctx,size,bold);lines=wrap(ctx,value,w);if(lines.length*Math.ceil(size*1.3)<=h)break;}if(size<14)throw Error('Thông tin báo cáo quá dài. Hãy rút gọn tiêu đề.');for(const l of lines){ctx.fillText(l,x,y);y+=Math.ceil(size*1.3);}return y;}
function classicHeader(ctx,meta,title,sub,w=W){font(ctx,25,true);ctx.fillText('DONG HUI',42,30);fitLines(ctx,meta.project,220,30,w-440,62,24,true);font(ctx,20);ctx.textAlign='right';ctx.fillText(new Date(meta.at).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),w-42,30);ctx.textAlign='left';center(ctx,title,42,98,w-84,33,true);fitLines(ctx,sub,42,145,w-84,65,23);}
function classicMap(meta,plan,page,items,pinStyle,quality,trim=false){const c=document.createElement('canvas');c.width=quality==='print'?2380:1785;c.height=quality==='print'?1684:1263;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);classicHeader(ctx,meta,'问题位置图 / MẶT BẰNG VỊ TRÍ LỖI',meta.drawing+' · Trang '+page+' · '+items.length+' ghim',c.width);let rect,originX=0,originY=0,scaleX,scaleY;
 if(trim){const crop=planInkBounds(plan,items[0].pin);let x0=crop.x,y0=crop.y,x1=crop.x+crop.w,y1=crop.y+crop.h;const pad=Math.max(8,Math.ceil(Math.max(plan.width,plan.height)*.015));for(const {pin} of items){x0=Math.max(0,Math.min(x0,Math.floor(pin.x*plan.width-pad)));y0=Math.max(0,Math.min(y0,Math.floor(pin.y*plan.height-pad)));x1=Math.min(plan.width,Math.max(x1,Math.ceil(pin.x*plan.width+pad)));y1=Math.min(plan.height,Math.max(y1,Math.ceil(pin.y*plan.height+pad)));}const w=x1-x0,h=y1-y0,k=Math.min((c.width-84)/w,(c.height-308)/h);rect={x:42+(c.width-84-w*k)/2,y:218+(c.height-308-h*k)/2,w:w*k,h:h*k};ctx.drawImage(plan,x0,y0,w,h,rect.x,rect.y,rect.w,rect.h);originX=x0;originY=y0;scaleX=scaleY=k;}
 else{rect=contain(ctx,plan,42,218,c.width-84,c.height-308);scaleX=rect.w/plan.width;scaleY=rect.h/plan.height;}
 for(const item of items){const p=item.pin,x=rect.x+(p.x*plan.width-originX)*scaleX,y=rect.y+(p.y*plan.height-originY)*scaleY;const label=String(item.reportNo),match=/^(\d+)([A-Z]{1,2})$/.exec(label),[num,suffix]=match?[match[1],match[2]]:label.split('-'),size=Math.max(24,(pinStyle?.size||24)*1.35);drawPin(ctx,p,x,y,size,pinStyle,num);if(suffix){ctx.save();ctx.font='bold 16px system-ui';ctx.textAlign='center';ctx.textBaseline='top';const w=ctx.measureText(suffix).width+8;ctx.fillStyle='#fff';ctx.fillRect(x-w/2,y,w,21);ctx.fillStyle='#172b3b';ctx.fillText(suffix,x,y+2);ctx.restore();}}line(ctx,42,c.height-72,c.width-42,c.height-72);font(ctx,18);ctx.fillText('SiteCam · 图纸页 / Trang '+page+' · Số ghim trên bản vẽ, không phải STT báo cáo.',42,c.height-60,c.width-84);ctx.fillText('编制人 / Người lập: '+(meta.author||'—'),42,c.height-34,(c.width-84)*.52);if(localNote(meta)){font(ctx,17);ctx.textAlign='right';ctx.fillText(localNote(meta),c.width-42,c.height-34,(c.width-84)*.46);ctx.textAlign='left';}return c;}
function shortDate(s){if(!s)return '—';if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4);const d=new Date(s);return Number.isFinite(+d)?d.toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';}
async function classicIssuePages(meta,p,media,seq,total,translation,legacy,emit,alive){const [before,after]=await Promise.all([loadPhoto(media.before),loadPhoto(media.after)]);if(!alive())throw Error('Đã hủy báo cáo.');const t=document.createElement('canvas').getContext('2d');font(t,27);const m=current(p);const prefix=[m.issueType!=='unclassified'?types[m.issueType]:'',m.location?'位置 / Vị trí: '+m.location:''].filter(Boolean).join('\n');const raw=(prefix?prefix+'\n':'')+(translation?'补充译文 / Bản dịch:\n'+translation+'\n\n':'')+'原文 / Nội dung gốc:\n'+safe(p.description);const lines=wrap(t,raw,244);const capacity=36;const parts=Math.max(1,Math.ceil(lines.length/capacity));const src=p.management?current(p):legacy||{};const origin=p.management?'':' (gốc)';const done=p.state==='closed'?(p.resolvedAt??legacy?.resolvedAt):'';const fields=[['施工单位 / Nhà thầu'+origin,src.contractor||'—'],['严重程度 / Mức độ'+origin,levels[src.severity]||src.severity||'—'],['重复次数 / Số lần'+origin,src.repeats==null?'—':String(src.repeats)],['发现日期 / Phát hiện',shortDate(legacy?.foundAt||p.createdAt)],['整改时间 / Số ngày'+origin,src.repairDays==null?'—':String(src.repairDays)],['整改期限 / Hạn'+origin,shortDate(src.deadline)],['状态 / Trạng thái',(states[p.state]||safe(p.state))+(overdue(p)?' · Quá hạn / 逾期':'')],['完成日期 / Hoàn thành',shortDate(done)],['负责工程师 / Kỹ sư'+origin,src.engineer||'—']];
for(let part=0;part<parts;part++){if(!alive())throw Error('Đã hủy báo cáo.');const {c,ctx}=makeCanvas();try{classicHeader(ctx,meta,'现场问题整改记录 / BÁO CÁO KHẮC PHỤC',meta.drawing+' · Trang '+p.page+' · Mục '+seq+'/'+total+(part?' · Tiếp '+(part+1):''));const x=[42,110,610,880,1198],top=218,head=302,bottom=1654;ctx.fillStyle='#e9f3fb';ctx.fillRect(x[0],top,x[4]-x[0],head-top);for(let k=0;k<4;k++){border(ctx,x[k],top,x[k+1]-x[k],bottom-top);line(ctx,x[k],head,x[k+1],head);const labels=['序号 / STT','整改前后 / Ảnh trước – sau','问题描述 / Nội dung','详细信息 / Thông tin'];fitLines(ctx,labels[k],x[k]+7,top+12,x[k+1]-x[k]-14,66,24,true);}center(ctx,String(seq),x[0],head+20,x[1]-x[0],30,true);
const ph=(bottom-head)/2;photoBox(ctx,before,'整改前 / Hiện trạng',x[1]+8,head+12,x[2]-x[1]-16,ph-24);photoBox(ctx,after,'整改后 / Khắc phục',x[1]+8,head+ph+12,x[2]-x[1]-16,ph-24);font(ctx,25,true);ctx.fillText('Ghim '+p.reportNo,x[2]+12,head+20);let yy=head+74;font(ctx,27);for(const text of lines.slice(part*capacity,(part+1)*capacity)){ctx.fillText(text,x[2]+12,yy);yy+=34;}const weights=[1,1,.8,1,1,1,1.8,1,1],unit=(bottom-head)/weights.reduce((a,b)=>a+b,0);let dy=head;for(let k=0;k<fields.length;k++){const h=weights[k]*unit;line(ctx,x[3],dy,x[4],dy);fitLines(ctx,fields[k][0],x[3]+10,dy+10,x[4]-x[3]-20,54,20,true);try{fitLines(ctx,safe(fields[k][1]),x[3]+10,dy+62,x[4]-x[3]-20,h-69,32,true);}catch{font(ctx,16);ctx.fillText('Xem dữ liệu gốc / 原始数据',x[3]+10,dy+62);}dy+=h;}font(ctx,18);ctx.fillText('Dữ liệu (gốc): từ gói nhập cũ, không phải trạng thái hiện tại.',42,1674);ctx.fillText('SiteCam · '+seq+'/'+total+' · '+(part+1)+'/'+parts,42,1700);await emit(c);}finally{c.width=c.height=1;}}
}
// Fit the actual wrapped bilingual text, not a character count. Keep description prominent.
export function layoutLandscapeInfo(ctx,blocks,width,height){
 const make=(factSize,descriptionSize)=>{
  const rows=[];
  for(const {label,value,emphasis} of blocks){
   const size=emphasis?descriptionSize:factSize,bold=!!emphasis;
   font(ctx,size,bold);
   const step=Math.ceil(size*1.28);
   for(const text of wrap(ctx,label+': '+safe(value),width))rows.push({text,size,bold,step});
  }
  return rows;
 };
 const sum=rows=>rows.reduce((h,r)=>h+r.step,0);
 let rows=make(25,29);
 if(sum(rows)<=height){
  // First grow both groups, then use any remaining space for the description.
  let fs=25,ds=29;
  for(let n=26;n<=43;n++){
   const d=Math.round(n*1.20),candidate=make(n,d);
   if(sum(candidate)<=height){rows=candidate;fs=n;ds=d;}
  }
  for(let d=ds+1;d<=58;d++){
   const candidate=make(fs,d);if(sum(candidate)<=height)rows=candidate;
  }
 }
 // Never drop content or squeeze below the readable minimum: continue on another page.
 const pages=[];let page=[],used=0;
 for(const row of rows){
  if(page.length&&used+row.step>height){pages.push(page);page=[];used=0;}
  page.push(row);used+=row.step;
 }
 if(page.length)pages.push(page);
 // A small extra gap distributes leftover space without creating large blank lines.
 return pages.map(page=>({rows:page,extra:page.length>1?Math.min(5,Math.max(0,(height-sum(page))/(page.length-1))):0}));
}
// Trim blank paper margins, not the actual drawing. Always retain the pin position.
export function planInkBounds(plan,p){
 const w=plan.width,h=plan.height,full={x:0,y:0,w,h};
 try{const data=plan.getContext('2d').getImageData(0,0,w,h).data;let x0=w,y0=h,x1=-1,y1=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;if(data[k+3]>32&&Math.min(data[k],data[k+1],data[k+2])<225){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
 if(x1<x0||y1<y0)return full;
 const px=Math.max(0,Math.min(w-1,p.x*w)),py=Math.max(0,Math.min(h-1,p.y*h)),pad=Math.max(8,Math.ceil(Math.max(w,h)*.015));
 x0=Math.max(0,Math.floor(Math.min(x0,px)-pad));y0=Math.max(0,Math.floor(Math.min(y0,py)-pad));x1=Math.min(w,Math.ceil(Math.max(x1+1,px)+pad));y1=Math.min(h,Math.ceil(Math.max(y1+1,py)+pad));return {x:x0,y:y0,w:x1-x0,h:y1-y0};
 }catch{return full;}
}
// A4 landscape, one issue per sheet unless text requires continuation.
export async function landscapeIssuePages(meta,p,media,plan,seq,total,translation,legacy,emit,alive,logo,quality,author){
 const before=await loadPhoto(media.before);if(!alive())throw Error('Đã hủy báo cáo.');
 const W=1754,H=1240,margin=44,gap=16,leftW=760,rightX=margin+leftW+gap,rightW=W-margin-rightX;
 const top=172,bottom=1180,mapH=465,infoY=top+mapH+gap,infoH=bottom-infoY;
 const t=document.createElement('canvas').getContext('2d'),m=current(p),src=p.management?m:(legacy||{}),origin=p.management?'':' (gốc)';
 const type=types[m.issueType]||'—',severity={low:'A',medium:'B',high:'C',critical:'D'}[src.severity]||'—';
 const facts=[['施工单位 / Nhà thầu'+origin,src.contractor||'—'],['发现日期 / Ngày phát hiện',shortDate(legacy?.foundAt||p.createdAt)],['整改期限 / Hạn hoàn thành'+origin,shortDate(src.deadline)],['状态 / Tình trạng',(states[p.state]||safe(p.state)||'—')+(overdue(p,undefined)?' · Quá hạn / 逾期':'')],['完成日期 / Ngày hoàn thành',p.state==='closed'?shortDate(p.resolvedAt||legacy?.resolvedAt):'—'],['问题类型 / Loại lỗi',type+' · '+severity]];
 const blocks=facts.map(([label,value])=>({label,value}));
 if(src.engineer)blocks.push({label:'工程师 / Kỹ sư'+origin,value:src.engineer});
 blocks.push({label:'问题描述 / Nội dung lỗi',value:p.description||'—',emphasis:true});
 if(translation)blocks.push({label:'补充译文 / Bản dịch',value:translation,emphasis:true});
 const infoPages=layoutLandscapeInfo(t,blocks,rightW-28,infoH-64),parts=infoPages.length;
 for(let part=0;part<parts;part++){
  if(!alive())throw Error('Đã hủy báo cáo.');const c=document.createElement('canvas'),factor=quality==='print'?1.35:1;c.width=Math.round(W*factor);c.height=Math.round(H*factor);const g=c.getContext('2d');g.scale(c.width/W,c.height/H);g.fillStyle='#fff';g.fillRect(0,0,W,H);
  try{
   if(logo)contain(g,logo,margin,24,80,62);font(g,23,true);g.fillText('DONG HUI | SITECAM',margin+92,30);
   center(g,'现场问题整改记录 / BÁO CÁO LỖI HIỆN TRƯỜNG',margin,78,W-2*margin,34,true);
   const head='项目 / Công trình: '+safe(meta.project)+'  ·  图纸 / Bản vẽ: '+safe(meta.drawing)+'  ·  页 / Trang: '+p.page+'  ·  Ghim '+safe(p.reportNo);
   fitLines(g,head,margin,124,W-2*margin,44,24,true);
   photoBox(g,before,'整改前 / ẢNH HIỆN TRẠNG · GHIM '+safe(p.reportNo),margin,top,leftW,bottom-top);
   border(g,rightX,top,rightW,mapH);center(g,'位置示意 / MẶT BẰNG VỊ TRÍ LỖI',rightX,top+10,rightW,24,true);line(g,rightX,top+47,rightX+rightW,top+47);
   const crop=planInkBounds(plan,p),box={x:rightX+2,y:top+49,w:rightW-4,h:mapH-51};
   const scale=Math.min(box.w/crop.w,box.h/crop.h),rect={x:box.x+(box.w-crop.w*scale)/2,y:box.y+(box.h-crop.h*scale)/2,w:crop.w*scale,h:crop.h*scale};
   g.drawImage(plan,crop.x,crop.y,crop.w,crop.h,rect.x,rect.y,rect.w,rect.h);
   const px=rect.x+(Math.max(0,Math.min(1,p.x))*plan.width-crop.x)*scale,py=rect.y+(Math.max(0,Math.min(1,p.y))*plan.height-crop.y)*scale;
   g.save();g.strokeStyle='#fff';g.lineWidth=7;g.beginPath();g.arc(px,py,17,0,2*Math.PI);g.stroke();g.strokeStyle='#c00000';g.lineWidth=4;g.stroke();g.beginPath();g.moveTo(px-23,py);g.lineTo(px+23,py);g.moveTo(px,py-23);g.lineTo(px,py+23);g.stroke();
   const label=String(p.reportNo??''),n=/^(\d+)([A-Z]{1,2})$/.exec(label);const main=n?n[1]:label,suffix=n?n[2]:'';g.font='bold 30px '+FONT;const a=g.measureText(main).width;g.font='bold 10px '+FONT;const b=g.measureText(suffix).width;const lw=a+b+18,lx=Math.max(rightX+5,Math.min(rightX+rightW-lw-5,px+22)),ly=Math.max(top+50,Math.min(top+mapH-38,py-40));g.fillStyle='#fff';g.fillRect(lx,ly,lw,36);g.strokeStyle='#c00000';g.lineWidth=1.5;g.strokeRect(lx,ly,lw,36);g.textAlign='left';g.textBaseline='alphabetic';g.fillStyle='#c00000';g.font='bold 30px '+FONT;g.fillText(main,lx+7,ly+28);g.font='bold 10px '+FONT;g.fillText(suffix,lx+7+a+2,ly+28);g.restore();
   border(g,rightX,infoY,rightW,infoH);center(g,'问题信息 / THÔNG TIN LỖI'+(parts>1?' · '+(part+1)+'/'+parts:''),rightX,infoY+10,rightW,24,true);line(g,rightX,infoY+47,rightX+rightW,infoY+47);
   let yy=infoY+54;const page=infoPages[part];for(const row of page.rows){font(g,row.size,row.bold);g.fillText(row.text,rightX+14,yy);yy+=row.step+page.extra;}
   font(g,19);g.fillText('导出 / Xuất: '+date(meta.at)+' · 编制人 / Người lập: '+(safe(author)||'—'),margin,1192,W-2*margin-180);g.textAlign='right';g.fillText('SiteCam · '+seq+'/'+total+' · '+(part+1)+'/'+parts,W-margin,1192);g.textAlign='left';if(localNote(meta)){font(g,17);g.fillText(localNote(meta),margin,1219,W-2*margin);}
   await emit(c);
  }finally{c.width=c.height=1;}
 }
}

// Phone-friendly contractor report: one issue per portrait sheet, no dense side columns.
export async function contractorIssuePages(meta,p,media,seq,total,translation,legacy,emit,alive,logo,quality,author){
 const im=await loadPhoto(media.before||media.after),W=1240,H=1754,M=36,CW=W-2*M,top=112,photoH=1100,by=top+photoH,left=350,right=CW-left,bodyH=H-by-65;
 const measure=document.createElement('canvas').getContext('2d'),m=p.management?current(p):(legacy||current(p)),contractor=m.contractor||'—';
 const blocks=[{label:'问题描述 / Nội dung lỗi',value:p.description||'—',emphasis:true}];if(translation)blocks.push({label:'补充译文 / Bản dịch',value:translation,emphasis:true});
 const pages=layoutLandscapeInfo(measure,blocks,right-30,bodyH-65);
 for(let part=0;part<pages.length;part++){
 if(!alive())throw Error('Đã hủy báo cáo.');const c=document.createElement('canvas'),factor=quality==='print'?1.35:1;c.width=Math.round(W*factor);c.height=Math.round(H*factor);const g=c.getContext('2d');g.scale(c.width/W,c.height/H);g.fillStyle='#fff';g.fillRect(0,0,W,H);
 try{if(logo)contain(g,logo,M,12,55,50);font(g,26,true);g.fillText('DONG HUI | SITECAM',M+66,16);g.textAlign='right';g.fillText('GHIM '+safe(p.reportNo),W-M,16);g.textAlign='left';
 fitLines(g,'项目 / Công trình: '+safe(meta.project)+' · '+safe(meta.drawing)+' · T'+p.page,M,55,CW,50,24,true);
 border(g,M,top,CW,photoH);center(g,media.before?'现场照片 / ẢNH HIỆN TRẠNG':media.after?'整改照片 / ẢNH KHẮC PHỤC':'现场照片 / ẢNH HIỆN TRẠNG',M,top+8,CW,26,true);line(g,M,top+43,W-M,top+43);
 if(im)contain(g,im,M+3,top+46,CW-6,photoH-49);else center(g,'无照片 / Chưa có ảnh',M,top+photoH/2,CW,32,true);
 border(g,M,by,left,bodyH);border(g,M+left,by,right,bodyH);center(g,'施工单位 / Nhà thầu',M,by+12,left,24,true);
 // Fit the full contractor name into the cell; use the largest readable bold font.
 const nameW=left-24,nameH=bodyH-76,nameTop=by+60;
 let nameSize=160,names=[],step=0;
 for(;nameSize>=14;nameSize--){font(g,nameSize,true);names=wrap(g,contractor,nameW);step=Math.ceil(nameSize*1.12);if(names.length*step<=nameH&&names.every(v=>g.measureText(v).width<=nameW))break;}
 if(nameSize<14)throw Error('Tên nhà thầu quá dài để hiển thị đầy đủ.');
 // Prefer keeping a single short name intact when that still permits large text.
 font(g,48,true);if(!contractor.includes('\n')&&g.measureText(contractor).width<=nameW){let single=48;for(let n=49;n<=160;n++){font(g,n,true);if(g.measureText(contractor).width>nameW||Math.ceil(n*1.12)>nameH)break;single=n;}if(single>=nameSize*.65){nameSize=single;names=[contractor];step=Math.ceil(single*1.12);}}
 font(g,nameSize,true);g.textAlign='center';let y=nameTop+Math.max(0,(nameH-names.length*step)/2);for(const name of names){g.fillText(name,M+left/2,y);y+=step;}g.textAlign='left';
 center(g,'问题描述 / NỘI DUNG LỖI',M+left,by+12,right,25,true);
 let yy=by+55;for(const row of pages[part].rows){font(g,row.size,row.bold);g.fillText(row.text,M+left+15,yy);yy+=row.step+pages[part].extra;}
 font(g,19);g.fillText('导出 / Xuất: '+date(meta.at)+' · 编制人 / Người lập: '+(safe(author)||'—'),M,H-42,CW-150);g.textAlign='right';g.fillText(seq+'/'+total+' · '+(part+1)+'/'+pages.length,W-M,H-42);g.textAlign='left';if(localNote(meta)){font(g,17);g.fillText(localNote(meta),M,H-21,CW);}
 await emit(c);
 }finally{c.width=c.height=1;}
 }
}
let libPromise;
function pdfLib(){if(globalThis.PDFLib)return Promise.resolve(globalThis.PDFLib);return libPromise||(libPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/sitecam-pdf-lib.js?v=6232';s.onload=()=>globalThis.PDFLib?resolve(globalThis.PDFLib):reject(Error('Không tải được thư viện PDF.'));s.onerror=()=>reject(Error('Không tải được thư viện PDF.'));document.head.append(s);}).catch(e=>{libPromise=null;throw e;}));}
function canvasBlob(c,type,quality){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Không tạo được ảnh báo cáo.')),type,quality));}
const table=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
// ZIP STORE, ASCII entry names, PNG already compressed. No CDN dependency.
export function zipImages(entries){let offset=0,centralSize=0;const local=[],central=[];for(const {name,bytes} of entries){const n=new TextEncoder().encode(name),crc=crc32(bytes),l=new Uint8Array(30+n.length),v=new DataView(l.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,n.length,true);l.set(n,30);const h=new Uint8Array(46+n.length),d=new DataView(h.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,bytes.length,true);d.setUint32(24,bytes.length,true);d.setUint16(28,n.length,true);d.setUint32(42,offset,true);h.set(n,46);local.push(l,bytes);central.push(h);offset+=l.length+bytes.length;centralSize+=h.length;}const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return new Blob([...local,...central,end],{type:'application/zip'});}
export async function buildReport({meta,items,detail,planFor,alive,progress,format,layout='modern',quality='fast',author='',includeStats=true,issueType='all',pinStyle={}}){if(!items.length||items.length>30)throw Error('Chọn từ 1 đến 30 ghim mỗi lần.');if(!['pdf','png'].includes(format))throw Error('Định dạng không hỗ trợ.');author=safe(author||meta.author).trim();meta={...meta,author,localCount:Math.max(Number.isFinite(meta.localCount)?meta.localCount:0,items.filter(item=>item.pin.pending).length)};const classic=layout==='classic',landscape=layout==='landscape',contractor=layout==='contractor',renderer=(classic||contractor)?createClassicRenderer(meta,{quality,author,includeStats:contractor||includeStats,issueType}):null;
 // Start two immutable detail reads while the map, stats and PDF engine are prepared.
 // The caller supplies an authorized local snapshot or an exact confirmed version; exporting never uploads.
 const requests=new Map();const start=i=>{if(i>=items.length||requests.has(i)||!alive())return;requests.set(i,Promise.resolve().then(()=>{if(!alive())throw Error('Đã hủy báo cáo.');return detail(items[i].pin);}).then(value=>({value}),error=>({error})));};start(0);start(1);
 const [doc,logo]=await Promise.all([format==='pdf'?pdfLib().then(lib=>lib.PDFDocument.create()):null,classic?null:image('/dong_hui_logo.png').catch(()=>null)]);const entries=[];let count=0,bytesTotal=0;
 const emit=async c=>{if(!alive())throw Error('Đã hủy báo cáo.');if(++count>120)throw Error('Báo cáo quá dài. Chia thành các nhóm nhỏ.');const jpeg=!!doc||classic||landscape||contractor,blob=await canvasBlob(c,jpeg?'image/jpeg':'image/png',classic?renderer.profile.jpeg:.92),bytes=new Uint8Array(await blob.arrayBuffer());bytesTotal+=bytes.length;if(bytesTotal>45*1024*1024)throw Error('Báo cáo vượt 45 MiB. Chia thành các nhóm nhỏ.');if(doc){const im=await doc.embedJpg(bytes),land=c.width>c.height,pg=doc.addPage(land?[841.89,595.28]:[595.28,841.89]);pg.drawImage(im,{x:0,y:0,width:pg.getWidth(),height:pg.getHeight()});}else entries.push({name:`SiteCam_${String(count).padStart(3,'0')}.${jpeg?'jpg':'png'}`,bytes});};
 if(contractor){progress('Đang lập bảng thống kê lỗi…');await renderer.stats(items.map(item=>adaptPin(item.pin,item.translation)),emit,alive);}
 if(classic||contractor){const groups=new Map();for(const item of items){if(!groups.has(item.pin.page))groups.set(item.pin.page,[]);groups.get(item.pin.page).push({pin:item.pin,reportNo:item.pin.reportNo});}for(const [page,rows] of groups){if(!alive())throw Error('Đã hủy báo cáo.');progress('Đang lập mặt bằng trang '+page+'…');const plan=await planFor(page);if(!alive())throw Error('Đã hủy báo cáo.');const c=classicMap(meta,plan,page,rows,pinStyle,quality,contractor);try{await emit(c);}finally{c.width=c.height=1;}}}
 const adapted=classic?items.map(item=>adaptPin(item.pin,item.translation)):[],reportPages=classic?renderer.rows(adapted):[];
 if(classic)await renderer.stats(adapted,emit,alive);

 let pageIndex=0;
 for(let i=0;i<items.length;i++){if(!alive())throw Error('Đã hủy báo cáo.');const item=items[i];progress(`Đang đọc ảnh và lập báo cáo ${i+1}/${items.length}…`);const res=await requests.get(i);requests.delete(i);if(res.error)throw res.error;const r=res.value;if(!alive())throw Error('Đã hủy báo cáo.');if(!r.pin||r.pin.id!==item.pin.id||r.pin.version!==item.pin.version)throw Error('Ghim vừa thay đổi. Hãy tải lại danh sách báo cáo.');start(i+2);const p={...r.pin,reportNo:item.pin.reportNo};if(p.hasBefore&&!r.media?.before||p.hasAfter&&!r.media?.after)throw Error('Thiếu ảnh báo cáo. Hãy kiểm tra ảnh đã lưu trên máy hoặc tải ảnh rồi thử lại.');if(classic){const pin=adaptPin(p,item.translation,r.legacy);const [before,after]=await Promise.all([loadPhoto(r.media?.before),loadPhoto(r.media?.after)]);while(pageIndex<reportPages.length&&reportPages[pageIndex].index===i+1){const row={...reportPages[pageIndex],pin};const c=renderer.render(row,pageIndex,reportPages.length,{before,after});try{await emit(c);}finally{c.width=c.height=1;}pageIndex++;}}else if(contractor){await contractorIssuePages(meta,p,r.media||{},i+1,items.length,item.translation,r.legacy,emit,alive,logo,quality,author);}else{const plan=await planFor(p.page);if(!alive())throw Error('Đã hủy báo cáo.');if(landscape)await landscapeIssuePages(meta,p,r.media||{},plan,i+1,items.length,item.translation,r.legacy,emit,alive,logo,quality,author);else await issuePages(meta,p,r.media||{},plan,i+1,items.length,item.translation,emit,alive,logo);}}

 if(!alive())throw Error('Đã hủy báo cáo.');if(doc){doc.setTitle(meta.improvementReport?'SiteCam - Báo cáo cải thiện':'SiteCam - Bao cao hien trang va khac phuc');doc.setAuthor(author||'Dong Hui');if(localNote(meta))doc.setSubject(localNote(meta));return {blob:new Blob([await doc.save()],{type:'application/pdf'}),ext:'pdf',count};}const ext=classic||landscape||contractor?'jpg':'png';return {blob:entries.length===1?new Blob([entries[0].bytes],{type:classic||landscape||contractor?'image/jpeg':'image/png'}):zipImages(entries),ext:entries.length===1?ext:'zip',count};}
