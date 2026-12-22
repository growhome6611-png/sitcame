const KEY='sitecam_contractor_push_registration';
export function stored(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null;}}
const preference=uid=>'sitecam:contractor:push:'+uid;
export function wanted(uid){try{return localStorage.getItem(preference(uid))!=='off';}catch{return true;}}
export function setWanted(uid,value){localStorage.setItem(preference(uid),value?'on':'off');}
export function supported(vapidKey){return !!(vapidKey&&globalThis.isSecureContext&&globalThis.Notification&&navigator.serviceWorker&&globalThis.PushManager);}
function save(x){if(x)localStorage.setItem(KEY,JSON.stringify(x));else localStorage.removeItem(KEY);}
let sdkPromise;
const sdk=()=>sdkPromise||(sdkPromise=import('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging.js').catch(e=>{sdkPromise=null;throw e;}));
async function worker(){const r=await navigator.serviceWorker.register('/contractor-push-sw.js',{scope:'/contractor.html',updateViaCache:'none'});if(r.active)return r;const w=r.installing||r.waiting;if(!w)throw Error('Bộ nhận thông báo chưa sẵn sàng.');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>done(Error('Bộ nhận thông báo chưa sẵn sàng. Thử lại.')),15000);function done(e){clearTimeout(timer);w.removeEventListener('statechange',check);e?reject(e):resolve();}function check(){if(w.state==='activated')done();else if(w.state==='redundant')done(Error('Không cài được bộ nhận thông báo.'));}w.addEventListener('statechange',check);check();});return r;}
let stopMessage;
export async function enable({app,api,uid,projects,vapidKey,requestPermission=false,alive=()=>true}){
 if(!supported(vapidKey))throw Error('Thiết bị hoặc máy chủ chưa hỗ trợ thông báo đẩy.');
 const permission=requestPermission&&Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
 if(permission!=='granted')throw Error('Chưa cấp quyền thông báo. Kiểm tra cài đặt trình duyệt.');
 const s=await sdk();if(!await s.isSupported())throw Error('Trình duyệt không hỗ trợ FCM. iPhone: thêm cổng nhà thầu SiteCam vào màn hình chính và mở từ biểu tượng.');
 if(!alive())throw Error('Phiên đã thay đổi.');const m=s.getMessaging(app),reg=await worker(),token=await s.getToken(m,{vapidKey,serviceWorkerRegistration:reg});if(!token||!alive())throw Error('Không lấy được mã nhận thông báo hoặc phiên đã thay đổi.');
 const prev=stored();if(prev?.uid===uid&&prev.token!==token)await api('pushUnregister',{token:prev.token});
 const j=await api('pushRegister',{token,projects,portal:true});if(!alive())throw Error('Phiên đã thay đổi.');save({uid,token,projects:j.projects,expiresAt:j.expiresAt});
 attach(s,m,reg,alive);
 return j;
}
function attach(s,m,reg,alive){stopMessage?.();stopMessage=s.onMessage(m,payload=>{const d=payload?.data;if(d?.audience!=='contractor'||!alive()||Notification.permission!=='granted')return;const v=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);if(d.sitecam!=='v8'||![d.p,d.d,d.pin,d.eventId].every(v)||!Number.isInteger(Number(d.page))||Number(d.page)<1||Number(d.page)>10000)return;reg.showNotification('SiteCam / 工地相机',{body:'Có cập nhật lỗi của nhà thầu. Mở SiteCam để xem. / 请查看整改问题。',icon:'/icons/sitecam-192.png',tag:'sitecam-v8-'+d.eventId,data:d}).catch(()=>{});});}
export async function resume({app,uid,alive=()=>true}){const prev=stored();if(prev?.uid!==uid||prev.expiresAt<=Date.now()||globalThis.Notification?.permission!=='granted'||!navigator.serviceWorker)return;const s=await sdk();if(!await s.isSupported()||!alive())return;const reg=await worker();if(alive())attach(s,s.getMessaging(app),reg,alive);}
export async function disable({app,api,uid}){
 const prev=stored();let server=false,local=false;
 if(prev?.uid===uid)try{await api('pushUnregister',{token:prev.token});server=true;}catch{}
 try{const reg=await navigator.serviceWorker?.getRegistration('/contractor.html');if(reg?.scope===location.origin+'/contractor.html'){const sub=await reg.pushManager.getSubscription();if(!sub)local=true;else{try{const s=await sdk();await s.deleteToken(s.getMessaging(app));}catch{}const rest=await reg.pushManager.getSubscription();local=!rest||await rest.unsubscribe();}}else local=true;}catch{}
 if(local||server){stopMessage?.();stopMessage=null;save(null);return;}
 throw Error('Chưa tắt được thông báo. Hãy kết nối mạng hoặc tắt quyền thông báo trong cài đặt trình duyệt.');
}
export function parseLink(search){const q=new URLSearchParams(search),valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);const projectId=q.get('p'),drawingId=q.get('d'),id=q.get('pin'),page=Number(q.get('page'));return valid(projectId)&&valid(drawingId)&&valid(id)&&Number.isInteger(page)&&page>=1&&page<=10000?{projectId,drawingId,id,page}:null;}
