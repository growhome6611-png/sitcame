// RC8.1: safe handling of Vercel/proxy errors; never render arbitrary response content.
export async function readApiResponse(r){
 const status=r.status;let body;
 try{body=JSON.parse(await r.text());}catch{throw Error('api_http_'+status);}
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('api_http_'+status);
 if(!r.ok){const code=typeof body.error==='string'&&/^[a-z][a-z0-9_]{1,79}$/.test(body.error)?body.error:'api_http_'+status;throw Error(code);}
 return body;
}
export function startupMessage(e){const code=e?.message||'';const m=/^api_http_(\d{3})$/.exec(code);if(m){const n=+m[1];if(n===401||n===403)return 'API bị chặn quyền truy cập (HTTP '+n+'). Kiểm tra Vercel Preview.';if(n===404)return 'Không tìm thấy API (HTTP 404). Kiểm tra thư mục api/internal.js khi triển khai.';if(n>=500)return 'Máy chủ Vercel/API đang lỗi (HTTP '+n+'). Quản trị viên cần kiểm tra Runtime Logs.';return 'API trả về phản hồi không hợp lệ (HTTP '+n+').';}return ''; }
