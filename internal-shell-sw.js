/* Public, versioned application assets only. Never cache API or project data. */
(() => {
 const CACHE='sitecamInternalShell-v102-stage70';
 const ASSETS=[
 '/internal.html','/company_portal.css?v=7230','/internal_mobile.css?v=10342',
 '/sitecam-firebase/firebase-app.js','/sitecam-firebase/firebase-auth.js','/sitecam-firebase/firebase-firestore.js',
 '/internal.webmanifest','/icons/sitecam-192.png','/dong_hui_logo.png','/internal.js?v=10342','/internal_preview_cache.mjs?v=10302',
 '/internal_offline_readiness.mjs?v=10331','/internal_offline_project.mjs?v=10333','/internal_offline_freshness.mjs?v=10333','/internal_report_preferences.mjs?v=10330','/internal_report_snapshot.mjs?v=10336','/internal_reliability.mjs?v=10000','/internal_perf.mjs?v=10308',
 '/internal_pin_style.mjs?v=10334','/internal_classic_note.mjs?v=10337',
 '/internal_personnel_tree.mjs?v=10341','/internal_personnel_excel.mjs?v=10335','/internal_roster_excel.mjs?v=10335','/internal_zip_vendor.js',
 '/internal_api_response.mjs?v=91010','/internal_assignment.mjs?v=91010',
 '/internal_management.mjs?v=91010','/internal_management.mjs?v=90006',
 '/internal_offline.js?v=10336','/internal_sync_mode.mjs?v=10329','/internal_push_client.js?v=10342',
 '/internal_notifications.js?v=10329','/company_bridge.js?v=91010',
 '/contractor.js?v=10342','/contractor_push_client.js?v=10342','/internal_contractor_storage.mjs?v=10341','/internal_contractor_work.mjs?v=10341','/internal_contractor_gestures.mjs?v=10342',
 '/internal_editor_scratch.mjs','/internal_editor_photos.mjs','/internal_offline_verify.mjs','/internal_offline_grant_store.mjs','/internal_offline_trust.mjs','/internal_offline_public_key.mjs','/internal_offline_resume.mjs','/internal_offline_pin_cache.mjs?v=10332','/internal_offline_photo_cache.mjs?v=10332',
 '/sitecam-pdf.mjs?v=6231','/sitecam-pdf-worker.mjs?v=6231','/internal_camera.js?v=10224','/internal_report.js?v=10341','/internal_legacy_report.mjs?v=10330','/internal_pin_style.mjs?v=9083','/internal_pin_style.mjs','/internal_management.mjs','/sitecam-pdf-lib.js?v=6232','/contractor_stats.js'
 ];
 const allowed=new Set(ASSETS);
 const navigationPath=u=>u.pathname==='/internal.html'&&(u.search===''||/^\?v=\d{5}$/.test(u.search)||/^\?p=[A-Za-z0-9_-]{1,100}&d=[A-Za-z0-9_-]{1,100}&pin=[A-Za-z0-9_-]{1,100}&page=\d{1,5}$/.test(u.search))?'/internal.html':null;
 const marker='/__sitecam_internal_shell_ready_v102_stage70__';
 // Use a complete earlier release if an update has activated before its new shell is prepared.
 async function previousNavigation(){const keys=(await caches.keys()).filter(k=>/^sitecamInternalShell-v102-stage\d+$/.test(k)&&k!==CACHE).sort((a,b)=>Number(b.split('stage').pop())-Number(a.split('stage').pop()));for(const key of keys){const c=await caches.open(key),stage=key.split('stage').pop();if(await c.match('/__sitecam_internal_shell_ready_v102_stage'+stage+'__')){const hit=await c.match('/internal.html');if(hit)return hit;}}return null;}
 async function previousAsset(path){if(!/^\/internal(?:[_.-][A-Za-z0-9_-]+)*\.(?:js|mjs|css)(?:\?v=\d+)?$/.test(path))return null;const keys=(await caches.keys()).filter(k=>/^sitecamInternalShell-v102-stage\d+$/.test(k)&&k!==CACHE).sort((a,b)=>Number(b.split('stage').pop())-Number(a.split('stage').pop()));for(const key of keys){const c=await caches.open(key),stage=key.split('stage').pop();if(await c.match('/__sitecam_internal_shell_ready_v102_stage'+stage+'__')){const hit=await c.match(path);if(hit)return hit;}}return null;}
 let preparing=null;
 async function prepare(){
  if(preparing)return preparing;
  preparing=(async()=>{
   const c=await caches.open(CACHE);await c.delete(marker);
   for(const path of ASSETS){
    const response=await fetch(path,{cache:'reload',credentials:'omit',redirect:'error'});
    if(!response.ok||response.redirected||response.type==='opaque')throw Error('Shell asset unavailable: '+path);
    const type=response.headers.get('content-type')||'';
    if(/\.(?:m?js)(?:\?|$)/.test(path)&&!/javascript|ecmascript/i.test(type))throw Error('Invalid script: '+path);
    await c.put(path,response);
   }
   await c.put(marker,new Response('ready'));
   return ASSETS.length;
  })().finally(()=>{preparing=null;});
  return preparing;
 }
 async function ready(){
  const c=await caches.open(CACHE);
  if(!await c.match(marker))return false;
  for(const p of ASSETS)if(!await c.match(p))return false;
  return true;
 }
 self.addEventListener('message',event=>{
  if(!['SITECAM_PREPARE_SHELL','SITECAM_CHECK_SHELL'].includes(event.data?.type)||!event.ports?.[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{try{
   if(event.data.type==='SITECAM_PREPARE_SHELL')await prepare();
   port.postMessage({ok:await ready(),version:'v102-stage2',release:'v102-stage70',count:ASSETS.length});
  }catch(e){port.postMessage({ok:false,version:'v102-stage2',error:String(e.message||e)});}})());
 });
 self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==self.location.origin||req.headers.has('authorization'))return;
  const nav=req.mode==='navigate'?navigationPath(u):null;
  const path=nav||u.pathname+u.search;
  // Never intercept API, deep links, arbitrary query parameters or third party assets.
  if(!allowed.has(path)&&!/^\/internal(?:[_.-][A-Za-z0-9_-]+)*\.(?:js|mjs|css)(?:\?v=\d+)?$/.test(path))return;
  event.respondWith((async()=>{
   try{return await fetch(req);}catch(error){
    const cached=await (await caches.open(CACHE)).match(path);
    if(cached&&await ready())return cached;
    const prior=nav?await previousNavigation():await previousAsset(path);
    if(prior)return prior;
    // Shared versioned SDK/PDF assets can also be recovered from complete older shells.
    if(allowed.has(path)&&!nav){for(const key of await caches.keys()){if(!/^sitecamInternalShell-v102-stage\d+$/.test(key)||key===CACHE)continue;const c=await caches.open(key),stage=key.split('stage').pop();if(await c.match('/__sitecam_internal_shell_ready_v102_stage'+stage+'__')){const hit=await c.match(path);if(hit)return hit;}}}
    if(nav)return new Response('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><h2>SiteCam chưa lưu đủ chương trình ngoại tuyến</h2><p>Kết nối Internet, mở bản vẽ và bấm Chuẩn bị ngoại tuyến công trình. Không xóa dữ liệu ứng dụng.</p>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
    throw error;
   }
  })());
 });
})();
