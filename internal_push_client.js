const KEY='sitecam_v8_push_registration';
export function stored(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null;}}
function save(x){if(x)localStorage.setItem(KEY,JSON.stringify(x));else localStorage.removeItem(KEY);}
let sdkPromise;
const sdk=()=>sdkPromise||(sdkPromise=import('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging.js').catch(e=>{sdkPromise=null;throw e;}));
async function worker(){const r=await navigator.serviceWorker.register('/internal-push-sw.js',{scope:'/internal.html',updateViaCache:'none'});if(r.active)return r;const w=r.installing||r.waiting;if(!w)throw Error('Bộ nhận thông báo chưa sẵn sàng.');await new Promise((resolve,reject)=>{const timer=setTimeout(()=>done(Error('Bộ nhận thông báo chưa sẵn sàng. Thử lại.')),15000);function done(e){clearTimeout(timer);w.removeEventListener('statechange',check);e?reject(e):resolve();}function check(){if(w.state==='activated')done();else if(w.state==='redundant')done(Error('Không cài được bộ nhận thông báo.'));}w.addEventListener('statechange',check);check();});return r;}
// Prepare public app resources without requesting notification permission.
export async function shellStatus(prepare=false){
 if(!globalThis.isSecureContext||!navigator.serviceWorker||!globalThis.MessageChannel)throw Error('Thiết bị chưa hỗ trợ lưu chương trình ngoại tuyến.');
 const reg=prepare?await worker():await navigator.serviceWorker.getRegistration('/internal.html');
 if(!reg||reg.scope!==location.origin+'/internal.html')return {ok:false,error:'Chưa chuẩn bị bộ chương trình.'};
 if(prepare&&navigator.onLine)await reg.update().catch(()=>{});
 const pending=reg.installing||reg.waiting;
 if(pending)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>finish(Error('Bộ chương trình mới chưa kích hoạt. Thử lại.')),15000);function finish(err){clearTimeout(timer);pending.removeEventListener('statechange',check);err?reject(err):resolve();}function check(){if(pending.state==='activated')finish();else if(pending.state==='redundant')finish(Error('Không kích hoạt được bộ chương trình mới.'));}pending.addEventListener('statechange',check);check();});
 const w=reg.active;
 if(!w)throw Error('Service Worker chưa hoạt động.');
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel();
  const finish=(err,result)=>{clearTimeout(timer);channel.port1.close();err?reject(err):resolve(result);};
  const timer=setTimeout(()=>finish(Error('Kiểm tra bộ chương trình quá thời gian. Thử lại khi có mạng.')),prepare?120000:15000);
  channel.port1.onmessage=e=>{const result=e.data;if(result?.version==='v102-stage2'&&result.release!=='v102-stage53'){finish(null,{ok:false,error:'Bộ chương trình ngoại tuyến chưa cập nhật phiên bản mới.'});return;}finish(result&&result.version==='v102-stage2'&&typeof result.ok==='boolean'?null:Error('Phản hồi Service Worker không hợp lệ.'),result);};
  try{w.postMessage({type:prepare?'SITECAM_PREPARE_SHELL':'SITECAM_CHECK_SHELL'},[channel.port2]);}catch(e){finish(e);}
 });
}
let stopMessage;
export async function enable({app,api,uid,projects,vapidKey,alive=()=>true}){
 if(!vapidKey||!globalThis.isSecureContext||!globalThis.Notification||!navigator.serviceWorker||!globalThis.PushManager)throw Error('Thiết bị hoặc máy chủ chưa hỗ trợ thông báo đẩy.');
 // Request permission directly from the click, before any network wait.
 if(await Notification.requestPermission()!=='granted')throw Error('Chưa cấp quyền thông báo. Kiểm tra cài đặt trình duyệt.');
 const s=await sdk();if(!await s.isSupported())throw Error('Trình duyệt không hỗ trợ FCM. iPhone: thêm SiteCam V8 vào màn hình chính và mở từ biểu tượng.');
 if(!alive())throw Error('Phiên đã thay đổi.');const m=s.getMessaging(app),reg=await worker(),token=await s.getToken(m,{vapidKey,serviceWorkerRegistration:reg});if(!token||!alive())throw Error('Không lấy được mã nhận thông báo hoặc phiên đã thay đổi.');
 const prev=stored();if(prev?.uid===uid&&prev.token!==token)await api('pushUnregister',{token:prev.token});
 const j=await api('pushRegister',{token,projects});if(!alive())throw Error('Phiên đã thay đổi.');save({uid,token,projects:j.projects,expiresAt:j.expiresAt});
 attach(s,m,reg,alive);
 return j;
}
function attach(s,m,reg,alive){stopMessage?.();stopMessage=s.onMessage(m,payload=>{const d=payload?.data;if(d?.kind!=='deadline'||!alive()||Notification.permission!=='granted')return;const v=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);if(d.sitecam!=='v8'||![d.p,d.d,d.pin,d.eventId].every(v)||!Number.isInteger(Number(d.page))||Number(d.page)<1||Number(d.page)>10000)return;reg.showNotification('SiteCam / 工地相机',{body:'Có lỗi được phân công cần khắc phục. Mở SiteCam để xem. / 请查看整改提醒。',icon:'/icons/sitecam-192.png',tag:'sitecam-v8-'+d.eventId,data:d}).catch(()=>{});});}
export async function resume({app,uid,alive=()=>true}){const prev=stored();if(prev?.uid!==uid||prev.expiresAt<=Date.now()||globalThis.Notification?.permission!=='granted'||!navigator.serviceWorker)return;const s=await sdk();if(!await s.isSupported()||!alive())return;const reg=await worker();if(alive())attach(s,s.getMessaging(app),reg,alive);}
export async function disable({app,api,uid}){
 const prev=stored();let server=false,local=false;
 if(prev?.uid===uid)try{await api('pushUnregister',{token:prev.token});server=true;}catch{}
 try{const reg=await navigator.serviceWorker?.getRegistration('/internal.html');if(reg?.scope===location.origin+'/internal.html'){const sub=await reg.pushManager.getSubscription();if(!sub)local=true;else{try{const s=await sdk();await s.deleteToken(s.getMessaging(app));}catch{}const rest=await reg.pushManager.getSubscription();local=!rest||await rest.unsubscribe();}}else local=true;}catch{}
 if(local||server){stopMessage?.();stopMessage=null;save(null);return;}
 throw Error('Chưa tắt được thông báo. Hãy kết nối mạng hoặc tắt quyền thông báo trong cài đặt trình duyệt.');
}
export function parseLink(search){const q=new URLSearchParams(search),valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);const projectId=q.get('p'),drawingId=q.get('d'),id=q.get('pin'),page=Number(q.get('page'));return valid(projectId)&&valid(drawingId)&&valid(id)&&Number.isInteger(page)&&page>=1&&page<=10000?{projectId,drawingId,id,page}:null;}
