/* Public, versioned application assets only. Never cache API or project data. */
(() => {
 const CACHE='sitecamInternalShell-v102-stage14';
 const ASSETS=[
 '/internal.html','/company_portal.css?v=7230','/internal_mobile.css?v=10000',
 '/sitecam-firebase/firebase-app.js','/sitecam-firebase/firebase-auth.js','/sitecam-firebase/firebase-firestore.js',
 '/internal.webmanifest','/icons/sitecam-192.png','/internal.js?v=10211',
 '/internal_reliability.mjs?v=10000','/internal_perf.mjs?v=10100',
 '/internal_pin_style.mjs?v=91010','/internal_classic_note.mjs?v=91010',
 '/internal_api_response.mjs?v=91010','/internal_assignment.mjs?v=91010',
 '/internal_management.mjs?v=91010','/internal_management.mjs?v=90006',
 '/internal_offline.js?v=91010','/internal_push_client.js?v=10200',
 '/internal_notifications.js?v=91010','/company_bridge.js?v=91010',
 '/internal_editor_scratch.mjs','/internal_editor_photos.mjs','/internal_offline_verify.mjs','/internal_offline_grant_store.mjs','/internal_offline_trust.mjs','/internal_offline_public_key.mjs','/internal_offline_resume.mjs','/internal_offline_pin_cache.mjs','/internal_offline_photo_cache.mjs',
 '/sitecam-pdf.mjs?v=6231','/sitecam-pdf-worker.mjs?v=6231','/internal_camera.js?v=8200'
 ];
 const allowed=new Set(ASSETS);
 const marker='/__sitecam_internal_shell_ready_v102_stage14__';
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
   port.postMessage({ok:await ready(),version:'v102-stage2',count:ASSETS.length});
  }catch(e){port.postMessage({ok:false,version:'v102-stage2',error:String(e.message||e)});}})());
 });
 self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==self.location.origin||req.headers.has('authorization'))return;
  const path=req.mode==='navigate'&&u.pathname==='/internal.html'&&/^\?v=\d{5}$/.test(u.search)?'/internal.html':u.pathname+u.search;
  // Never intercept API, deep links, arbitrary query parameters or third party assets.
  if(!allowed.has(path))return;
  event.respondWith((async()=>{
   try{return await fetch(req);}catch(error){
    if(!await ready())throw error;
    const cached=await (await caches.open(CACHE)).match(path);
    if(!cached)throw error;
    return cached;
   }
  })());
 });
})();
