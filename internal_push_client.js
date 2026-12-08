const KEY='sitecam_v8_push_registration';
export function stored(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null;}}
function save(x){if(x)localStorage.setItem(KEY,JSON.stringify(x));else localStorage.removeItem(KEY);}
let sdkPromise;
const sdk=()=>sdkPromise||(sdkPromise=import('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging.js').catch(e=>{sdkPromise=null;throw e;}));
async function worker(){const r=await navigator.serviceWorker.register('/internal-push-sw.js',{scope:'/internal.html',updateViaCache:'none'});if(r.active)return r;const w=r.installing||r.waiting;if(!w)throw Error('Bộ nhận thông báo chưa sẵn sàng.');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>done(Error('Bộ nhận thông báo chưa sẵn sàng. Thử lại.')),15000);function done(e){clearTimeout(timer);w.removeEventListener('statechange',check);e?reject(e):resolve();}function check(){if(w.state==='activated')done();else if(w.state==='redundant')done(Error('Không cài được bộ nhận thông báo.'));}w.addEventListener('statechange',check);check();});return r;}
let stopMessage;
export async function enable({app,api,uid,projects,vapidKey,alive=()=>true}){
 if(!vapidKey||!globalThis.isSecureContext||!globalThis.Notification||!navigator.serviceWorker||!globalThis.PushManager)throw Error('Thiết bị hoặc máy chủ chưa hỗ trợ thông báo đẩy.');
 // Request permission directly from the click, before any network wait.
 if(await Notification.requestPermission()!=='granted')throw Error('Chưa cấp quyền thông báo. Kiểm tra cài đặt trình duyệt.');
 const s=await sdk();if(!await s.isSupported())throw Error('Trình duyệt không hỗ trợ FCM. iPhone: thêm SiteCam V8 vào màn hình chính và mở từ biểu tượng.');
 if(!alive())throw Error('Phiên đã thay đổi.');const m=s.getMessaging(app),reg=await worker(),token=await s.getToken(m,{vapidKey,serviceWorkerRegistration:reg});if(!token||!alive())throw Error('Không lấy được mã nhận thông báo hoặc phiên đã thay đổi.');
 const prev=stored();if(prev?.uid===uid&&prev.token!==token)await api('pushUnregister',{token:prev.token});
 const j=await api('pushRegister',{token,projects});if(!alive())throw Error('Phiên đã thay đổi.');save({uid,token,projects:j.projects,expiresAt:j.expiresAt});
 stopMessage?.();stopMessage=s.onMessage(m,()=>{}); // Firestore feed is authoritative in foreground; no duplicate toast.
 return j;
}
export async function disable({app,api,uid}){
 const prev=stored();let server=false,local=false;
 if(prev?.uid===uid)try{await api('pushUnregister',{token:prev.token});server=true;}catch{}
 try{const reg=await navigator.serviceWorker?.getRegistration('/internal.html');if(reg?.scope===location.origin+'/internal.html'){const sub=await reg.pushManager.getSubscription();if(!sub)local=true;else{try{const s=await sdk();await s.deleteToken(s.getMessaging(app));}catch{}const rest=await reg.pushManager.getSubscription();local=!rest||await rest.unsubscribe();}}else local=true;}catch{}
 if(local||server){stopMessage?.();stopMessage=null;save(null);return;}
 throw Error('Chưa tắt được thông báo. Hãy kết nối mạng hoặc tắt quyền thông báo trong cài đặt trình duyệt.');
}
export function parseLink(search){const q=new URLSearchParams(search),valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);const projectId=q.get('p'),drawingId=q.get('d'),id=q.get('pin'),page=Number(q.get('page'));return valid(projectId)&&valid(drawingId)&&valid(id)&&Number.isInteger(page)&&page>=1&&page<=10000?{projectId,drawingId,id,page}:null;}
