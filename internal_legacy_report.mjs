// RC8.3: original SiteCam table geometry and drawing routine, adapted to Firebase pins.
import {current,dayVN} from './internal_management.mjs';
import {paintPin} from './internal_pin_style.mjs';
const REPORT_PAGE_W=1684,REPORT_PAGE_H=2380,REPORT_PAGE_COLUMNS=[96,708,380,400];
const date=s=>/^\d{4}-\d{2}-\d{2}/.test(s||'')?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'—';
const M=(vi)=>vi;
const reportNameLabel=()=> '编制人 / Người lập';
const reportDetailLabel=()=> '详细信息 / Thông tin chi tiết';
const reportStatusLabel=s=>({open:'未整改 / Chưa xử lý',progress:'整改中 / Đang xử lý',closed:'已整改 / Đã xử lý'})[s]||'—';
const issueTypeColor=p=>({safety:'#dc2626',quality:'#c45b08'})[p.issueType]||'#64748b';
const reportIssueTypeLabel=p=>({safety:'安全 / An toàn',quality:'质量 / Chất lượng',progress:'进度 / Tiến độ'})[p.issueType]||'未分类 / Chưa phân loại';
function reportDetailLines(t,p){const today=dayVN(),done=p.status==='closed'&&p.resolvedAt?dayVN(Date.parse(p.resolvedAt)):'',due=p.deadline||'';const n=due?Math.round((Date.parse(done||today)-Date.parse(due))/86400000):null;let timing='未设期限 / Chưa đặt hạn',color='#64748b';if(p.status==='closed'&&!done)timing='完成日期未知 / Chưa rõ ngày xong';else if(n!==null&&Number.isFinite(n)){if(p.status==='closed'){timing=n>0?`逾期完成 ${n} 天 / Trễ ${n} ngày`:'按期 / Đúng hạn';color=n>0?'#b76b00':'#16804d';}else {timing=n>0?`逾期 ${n} 天 / Quá hạn ${n} ngày`:n===0?'今日到期 / Đến hạn hôm nay':`剩余 ${-n} 天 / Còn ${-n} ngày`;color=n>0?'#bd2432':'#64748b';}}return [[t.headers[4],(p.contractor||'—').toUpperCase(),'#075d9d','contractor'],[t.headers[3],p.severity||'—',({low:'#1b8054',medium:'#c47c00',high:'#d45120',critical:'#bd2432'})[p.severity]||'#64748b','severity'],[t.headers[7],String(p.repeats??'—'),'#1775aa','repeat'],[t.headers[6],date(p.createdAt),'#235d91','found'],['整改天数 / Số ngày sửa',p.repairDays?String(p.repairDays)+' 天 / ngày':'—','#b76b00','duration'],['整改期限 / Hạn hoàn thành',date(due),'#235d91','deadline'],['整改状态 / Tình trạng',reportStatusLabel(p.status)+'\n'+timing,color,'status'],[t.headers[10],date(done),done?'#16804d':'#a44439','completed'],[t.headers[5],p.engineer||'—','#334155','engineer']];}
export function adaptPin(p,translation='',legacy){const m=p.management?current(p):{...current(p),...(legacy||{})};return {...p,...m,code:String(p.reportNo??'—'),status:p.state,photoName:p.hasBefore?'before':'',afterName:p.hasAfter?'after':'',note:[p.description,translation].filter(Boolean).join('\n')};}
function reportWrap(ctx,text,maxWidth,maxLines){const out=[];for(const rawLine of String(text||'').split(/\n/)){let line='';for(const part of rawLine.split(/(?<=\s)|(?=\s)/u)){const proposed=line+part;if(ctx.measureText(proposed).width<=maxWidth){line=proposed;continue}if(line.trim())out.push(line.trim());line='';for(const char of Array.from(part)){if(ctx.measureText(line+char).width>maxWidth&&line){out.push(line);line=''}line+=char}if(out.length>=maxLines)return out.slice(0,maxLines)}if(line.trim())out.push(line.trim());if(out.length>=maxLines)return out.slice(0,maxLines)}return out}
function reportText(ctx,text,x,y,w,h,opt={}){const size=opt.size||25,lineHeight=opt.lineHeight||size*1.35;ctx.save();ctx.fillStyle=opt.color||'#1f2937';ctx.font=`${opt.bold?'700':'400'} ${size}px 'Noto Sans', 'DejaVu Sans', 'Noto Sans CJK SC', sans-serif`;ctx.textAlign=opt.align||'left';ctx.textBaseline='top';const lines=reportWrap(ctx,text,w,Math.max(1,Math.floor(h/lineHeight)));for(let i=0;i<lines.length;i++){const xx=opt.align==='center'?x+w/2:opt.align==='right'?x+w:x;ctx.fillText(lines[i],xx,y+i*lineHeight,w)}ctx.restore()}
function reportFitText(ctx,text,x,y,w,h,initial=27,bold=false,color){let size=initial;for(;size>15;size--){ctx.font=`${bold?'700':'400'} ${size}px 'Noto Sans', 'DejaVu Sans', 'Noto Sans CJK SC', sans-serif`;if(reportWrap(ctx,text,w,1000).length*size*1.35<=h)break}reportText(ctx,text,x,y,w,h,{size,lineHeight:size*1.35,bold,color})}
function reportPhoto(ctx,img,x,y,w,h,empty){ctx.save();ctx.fillStyle='#f3f6f9';ctx.fillRect(x,y,w,h);if(img){const iw=img.width||img.naturalWidth,ih=img.height||img.naturalHeight,r=Math.min(w/iw,h/ih),dw=iw*r,dh=ih*r;ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh)}else reportText(ctx,empty,x+10,y+h/2-15,w-20,48,{size:21,color:'#8898a8',align:'center'});ctx.restore()}
const REPORT_DESC_SIZE=112,REPORT_DESC_LINE=136;
function reportLayout(pageIndex){const top=pageIndex===0?230:125,headBottom=top+95,bottom=2240;return {top,headBottom,bottom,descW:352,descH:bottom-headBottom-365}}
function reportInline(ctx,text,x,y,w,size=24,bold=false,color='#1f2937',align='left',cellHeight=0){text=String(text).replace(/\n/g,' / ');let font=size;while(font>14){ctx.font=`${bold?'700':'400'} ${font}px 'Noto Sans', 'DejaVu Sans', 'Noto Sans CJK SC', sans-serif`;if(ctx.measureText(text).width<=w)break;font--}reportText(ctx,text,x,cellHeight?y+(cellHeight-font)/2:y,w,font*1.4,{size:font,bold,color,align})}
function reportDetailValue(ctx,text,x,y,w,h,initial,color){
 const fontFamily="'Noto Sans', 'DejaVu Sans', 'Noto Sans CJK SC', sans-serif";
 let size=initial,lines,lineHeight;
 ctx.save();
 for(;size>=8;size--){ctx.font=`700 ${size}px ${fontFamily}`;lineHeight=Math.ceil(size*1.18);lines=reportWrap(ctx,text,w,100000);if(lines.length*lineHeight<=h)break}
 // Fit in both dimensions. Extremely long fields are scaled as a group instead of dropping text.
 const scale=Math.min(1,h/Math.max(1,lines.length*lineHeight));
 ctx.translate(x,y);ctx.scale(scale,scale);ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle=color;
 lines.forEach((line,i)=>ctx.fillText(line,0,i*lineHeight,w));ctx.restore();
}

export function createClassicRenderer(meta,options){const reportOptions={company:'DONG HUI',author:options.author||'',primary:'zh',secondary:'vi'},profile=options.quality==='print'?{scale:1,jpeg:.9}:{scale:.75,jpeg:.82};
const title=options.issueType==='safety'?'施工安全问题整改台账 / DANH MỤC LỖI AN TOÀN VÀ THEO DÕI KHẮC PHỤC':options.issueType==='quality'?'施工质量问题整改台账 / DANH MỤC LỖI CHẤT LƯỢNG VÀ THEO DÕI KHẮC PHỤC':'施工问题整改台账 / DANH MỤC LỖI THI CÔNG VÀ THEO DÕI KHẮC PHỤC';
const t={title,project:'工程 / Công trình',month:'月份 / Tháng',headers:['序号 / STT','现状照片 / Ảnh hiện trạng','问题描述 / Mô tả lỗi','严重程度 / Mức độ','责任分包 / Nhà thầu','负责人 / Kỹ sư','发现日期 / Ngày phát hiện','重复次数 / Số lần lặp','整改期限 / Hạn sửa','整改照片 / Ảnh sau sửa','完成日期 / Ngày xong'],pin:'标记 / Ghim',beforeEmpty:'尚无照片 / Chưa có ảnh',afterEmpty:'尚无照片 / Chưa có ảnh sau sửa',missing:'照片缺失 / Thiếu ảnh',severity:['A / 轻微','B / 一般','C / 严重','D / 重大'],page:'页 / Trang'};
const RL=()=>t,reportIssueDescription=p=>p.note||'—';
function drawReportPage(ctx,rows,projectName,pageIndex,pageCount,pictures){
 const t=RL(),left=50,{top,headBottom,bottom}=reportLayout(pageIndex),row=rows[0],pin=row?.pin;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,REPORT_PAGE_W,REPORT_PAGE_H);
 reportInline(ctx,reportOptions?.company||'DONG HUI',left,30,380,30,true);
 reportInline(ctx,`${t.project}: ${projectName}`,450,30,734,30,true,'#1f2937','center');
 reportInline(ctx,`${t.month}: ${String(new Date(meta.at).getMonth()+1).padStart(2,'0')}/${new Date(meta.at).getFullYear()}`,1204,30,430,30,false,'#1f2937','right');
 if(pageIndex===0)reportFitText(ctx,t.title,left,95,1584,100,34,true);
 const labels=[t.headers[0],`${t.headers[1]} / ${t.headers[9]}`,t.headers[2],reportDetailLabel()];
 ctx.fillStyle='#e9f3fb';ctx.fillRect(left,top,1584,headBottom-top);let x=left;
 labels.forEach((label,i)=>{reportInline(ctx,label,x+8,top,REPORT_PAGE_COLUMNS[i]-16,25,true,'#1f2937','center',headBottom-top);x+=REPORT_PAGE_COLUMNS[i]});
 ctx.strokeStyle='#557084';ctx.lineWidth=2;for(const yy of [top,headBottom,bottom]){ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(left+1584,yy);ctx.stroke()}
 x=left;for(const width of [...REPORT_PAGE_COLUMNS,0]){ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();x+=width}
 if(pin){
  const y=headBottom,photoX=left+96+16,photoW=676,half=(bottom-y-50)/2;
  reportInline(ctx,t.headers[1],photoX,y+14,photoW,26,true,'#235778');reportPhoto(ctx,pictures[0]?.before,photoX,y+60,photoW,half-65,pin.photoName?t.missing:t.beforeEmpty);
  reportInline(ctx,t.headers[9],photoX,y+half+26,photoW,26,true,'#235778');reportPhoto(ctx,pictures[0]?.after,photoX,y+half+72,photoW,half-65,pin.afterName?t.missing:t.afterEmpty);
  reportText(ctx,String(row.index),left+4,y+22,88,80,{size:32,bold:true,align:'center'});
  const descX=left+804+14,descW=352,detailX=left+1184+14,detailW=372;
  reportInline(ctx,`${t.pin} ${pin.code}${row.continued?' · '+M('tiếp','continued','续'):''}`,descX,y+20,descW,36,true);
  reportInline(ctx,reportIssueTypeLabel(pin),descX,y+69,descW,30,true,issueTypeColor(pin));
  reportText(ctx,row.description??reportIssueDescription(pin),descX,y+150,descW,reportLayout(pageIndex).descH,{size:REPORT_DESC_SIZE,lineHeight:REPORT_DESC_LINE});
  reportInline(ctx,reportStatusLabel(pin.status),descX,bottom-95,descW,30,true);
  // Allocate a larger, independent two-band status cell; preserve the page and photo layout.
  const detailLines=reportDetailLines(t,pin),weights={contractor:.86,severity:1.04,repeat:.82,found:.9,duration:.9,deadline:.9,status:2.6,completed:.9,engineer:.92};
  const unit=(bottom-y-26)/detailLines.reduce((sum,line)=>sum+(weights[line[3]]||1),0);
  let detailY=y+14;
  detailLines.forEach(([label,value,color,kind],i)=>{
   const cellH=unit*(weights[kind]||1),yy=detailY;detailY+=cellH;
   ctx.fillStyle=i%2?'#f5f9fc':'#fff';ctx.fillRect(detailX-5,yy-5,detailW+10,cellH-8);
   const size=kind==='duration'?68:kind==='contractor'||kind==='engineer'?76:kind==='repeat'?112:92;
   const valueY=yy+42,valueH=cellH-60;
   reportInline(ctx,label,detailX,yy+5,detailW-(kind==='severity'?44:0),26,true);
   if(kind==='severity'){
    const severityIndex={low:0,medium:1,high:2,critical:3}[pin.severity]??1;
    const severityText=pin.severity?['A · Nhẹ / 轻微','B · Trung bình / 一般','C · Nặng / 严重','D · Nghiêm trọng / 重大'][severityIndex]:'—';
    reportDetailValue(ctx,severityText,detailX,valueY,detailW,valueH,size,color);
    const badge={shape:severityIndex===3?'triangle':severityIndex===2?'square':'circle',color:severityIndex===3?'#dc2626':severityIndex===2?'#f28c18':'#168b52',opacity:100};
    if(pin.severity)paintPin(ctx,pin,detailX+detailW-18,yy+40,36,badge);
   }else if(kind==='status'){
    const [stateText,timingText]=String(value).split('\n');
    // Each semantic line has its own fitting region. Bilingual text may wrap
    // within that region, never into the other line or outside the cell.
    const gap=16,firstH=Math.floor((valueH-gap)*.48),secondY=valueY+firstH+gap,secondH=valueH-firstH-gap;
    const stateColor=({open:'#64748b',progress:'#b76b00',review:'#2563a5',closed:'#16804d'})[pin.status]||'#64748b';
    const drawBand=(text,bandY,bandH,maxSize,ink)=>{
     const parts=String(text||'—').split(' / '),partGap=parts.length>1?6:0,partH=(bandH-partGap*(parts.length-1))/parts.length;
     parts.forEach((part,j)=>{
      // Prefer a single line per language at a readable size. Long translations
      // may wrap rather than being reduced to an unreadable line.
      let fit=maxSize;ctx.save();
      for(;fit>=40;fit--){ctx.font=`700 ${fit}px 'Noto Sans', 'DejaVu Sans', 'Noto Sans CJK SC', sans-serif`;if(ctx.measureText(part).width<=detailW&&Math.ceil(fit*1.18)<=partH)break}
      ctx.restore();
      reportDetailValue(ctx,part,detailX,bandY+j*(partH+partGap),detailW,partH,fit>=40?fit:maxSize,ink);
     });
    };
    drawBand(stateText,valueY,firstH,72,stateColor);
    ctx.fillStyle='#cbd5e1';ctx.fillRect(detailX,valueY+firstH+6,detailW,2);
    drawBand(timingText,secondY,secondH,82,color);
   }else if(kind==='deadline'){
    // Only the printed/display date is shortened; Excel and source retain the year.
    const shortDate=String(value).replace(/^(\d{2}\/\d{2})\/\d{4}$/,'$1');
    reportDetailValue(ctx,shortDate,detailX,valueY,detailW,valueH,size,color);
   }else reportDetailValue(ctx,String(value),detailX,valueY,detailW,valueH,size,color);
   ctx.fillStyle=color;ctx.fillRect(detailX,yy+cellH-12,detailW,5);
  });
 }
 reportInline(ctx,`${reportNameLabel()}: ${reportOptions?.author||'—'}`,left,2300,990,24);
 if(meta.localCount>0)reportInline(ctx,'本机数据未同步 / Có dữ liệu trên máy chưa đồng bộ',left,2338,1584,20);
 reportText(ctx,`${t.page} ${pageIndex+1}/${pageCount} · ${new Date(meta.at).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}`,1050,2300,584,70,{size:28,align:'right'});
}


function canvas(){const c=document.createElement('canvas');c.width=Math.round(REPORT_PAGE_W*profile.scale);c.height=Math.round(REPORT_PAGE_H*profile.scale);const ctx=c.getContext('2d');ctx.scale(profile.scale,profile.scale);return {c,ctx};}
function rows(items){const ctx=document.createElement('canvas').getContext('2d'),out=[];for(let i=0;i<items.length;i++){const pin=items[i];ctx.font=`400 ${REPORT_DESC_SIZE}px 'Noto Sans','DejaVu Sans','Noto Sans CJK SC',sans-serif`;const lines=reportWrap(ctx,reportIssueDescription(pin),352,100000);let offset=0;do{const capacity=Math.floor(reportLayout(out.length).descH/REPORT_DESC_LINE);out.push({pin,index:i+1,description:lines.slice(offset,offset+capacity).join('\n'),continued:offset>0});offset+=capacity;}while(offset<lines.length);}return out;}
function render(row,number,total,pictures){const {c,ctx}=canvas();drawReportPage(ctx,[row],meta.project,number,total,[pictures]);return c;}
async function stats(items,emit,alive){if(!options.includeStats)return;await import('./contractor_stats.js');const S=window.ContractorStats,L=S.labels('zh','vi',t),groups=S.aggregate(items,L.unknown),pages=S.chunks(groups);if(items.some(p=>!p.severity))L.note+=' · 未评级按 B 统计 / Lỗi chưa có mức độ được tính vào B theo mẫu cũ.';for(let i=0;i<pages.length;i++){if(!alive())throw Error('Đã hủy báo cáo.');const {c,ctx}=canvas();S.drawPage(ctx,pages[i],L,{company:'DONG HUI',project:meta.project,plan:meta.drawing,date:date(meta.at),author:reportNameLabel()+': '+(options.author||'—')},i,pages.length,groups);if(meta.localCount>0)reportInline(ctx,'本机数据未同步 / Có dữ liệu trên máy chưa đồng bộ',50,2280,1584,20);try{await emit(c);}finally{c.width=c.height=1;}}}
return {rows,render,stats,profile};}
