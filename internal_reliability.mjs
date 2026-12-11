// Read-only diagnostics. Never infer server acknowledgement from local counts.
export function queueHealth(rows,{online=true,legacy='',now=Date.now()}={}){
 const ids=new Set(rows.map(x=>x.operationId));let conflict=0,blocked=0,dependent=0,ready=0,oldest=null;
 for(const x of rows){if(x.conflict)conflict++;else if(x.blocked)blocked++;else if(x.afterOperationId&&ids.has(x.afterOperationId))dependent++;else ready++;const t=Date.parse(x.queuedAt);if(Number.isFinite(t)&&t<=now)oldest=oldest===null?t:Math.min(oldest,t);}
 return {total:rows.length,ready,blocked,conflict,dependent,online,legacy,oldest};
}
export function queueMessage(h){return [(h.online?'Có mạng (chưa xác nhận kết nối máy chủ)':'Mất mạng'),`Chờ gửi: ${h.ready} · Chờ bản trước: ${h.dependent} · Bị chặn: ${h.blocked} · Xung đột: ${h.conflict}`,h.legacy==='checking'?'Đang đọc kho bản nháp cũ; số liệu có thể chưa đầy đủ.':h.legacy?'Chưa đọc hết kho cũ: '+h.legacy:'Đã kiểm tra kho bản nháp cũ.',h.oldest!==null?'Bản chờ lâu nhất: '+new Date(h.oldest).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'',!h.total&&!h.legacy?'Không có bản nháp chờ trên thiết bị này (không phải xác nhận mọi dữ liệu trên máy chủ).':''].filter(Boolean).join('\n');}
// In-memory fallback link for Android/iOS PWA downloads; no persistent file cache.
export function temporaryDownload(link,{ttl=120000,urls=URL,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let url='',timer=0;function clear(){if(timer)clearTimer(timer);timer=0;if(url)urls.revokeObjectURL(url);url='';link.hidden=true;link.removeAttribute('href');link.removeAttribute('download');link.textContent='';}
 function show(blob,name){clear();url=urls.createObjectURL(blob);link.href=url;link.download=name;link.textContent='Nếu chưa thấy file, chạm để tải: '+name;link.hidden=false;timer=setTimer(clear,ttl);try{link.click();}catch{}return name;}
 return {show,clear};
}
