/* Dedicated V8 web push worker; never caches project data. */
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
function target(d){const page=Number(d?.page);if(d?.audience!=='contractor'||d?.sitecam!=='v8'||![d.p,d.d,d.pin,d.eventId].every(valid)||!Number.isInteger(page)||page<1||page>10000)return null;const url=new URL('/contractor.html',self.location.origin);url.search=new URLSearchParams({p:d.p,d:d.d,pin:d.pin,page:String(page)}).toString();return url.href;}
// Register before Firebase import so custom clicks are not intercepted by the SDK.
self.addEventListener('notificationclick',e=>{const d=e.notification.data;if(d?.sitecam!=='v8')return;const url=target(d);e.stopImmediatePropagation();e.notification.close();if(!url)return;e.waitUntil((async()=>{const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=cs.find(c=>c.url===url);if(existing)return existing.focus();return self.clients.openWindow(url);})());});
importScripts('/api/internal?pushWorker=1');
if(self.SITECAM_V8_CONFIG){
 importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js','https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');
 firebase.initializeApp(self.SITECAM_V8_CONFIG);
 firebase.messaging().onBackgroundMessage(payload=>{const d=payload.data;if(!target(d))return;return self.registration.showNotification('SiteCam / 工地相机',{body:d.kind==='deadline'?'Có lỗi được phân công cần khắc phục. Mở SiteCam để xem. / 请查看整改提醒。':'Có cập nhật lỗi của nhà thầu. Mở SiteCam để xem. / 请查看整改问题。',icon:'/icons/sitecam-192.png',tag:'sitecam-v8-'+d.eventId,data:d});});
}
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
