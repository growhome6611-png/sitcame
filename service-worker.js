const CACHE = 'sitecam-v10.3.34-contractor-workspace';
const APP_SHELL = [
  '/', '/index.html', '/internal_classic_shell.js?v=10341', '/manifest.webmanifest', '/photo_geometry.js?v=6231', '/ui_locales.js',
  '/flutter_bridge.css?v=832','/flutter_bridge_core.js?v=832','/flutter_bridge.js?v=832','/quality_core.js?v=832','/quality_dashboard.js?v=832','/history_core.js?v=832','/history_panel.js?v=832',
  '/camera_ui.css','/camera_ui.js','/contractor_stats.js?v=6107','/web_drive_config.js','/drive_photos.js','/drive_photos.js?v=7220',
  '/review_workflow.js?v=6110','/live_sync.js','/live_sync.js?v=6160','/sync_media.js?v=6160','/sitecam_ops.js?v=6210','/sitewarning_bridge.js?v=10313','/engineer_tasks.js?v=6180','/sitewarning/index.html','/sitewarning/index.html?v=10313','/sitewarning/warning_import.js?v=9060','/warning_links.js?v=6235','/construction_daily.js?v=6230','/operations_center.js?v=6231','/workspace.js?v=8000','/desktop_manager.js','/desktop_manager.js?v=10313','/warning_register.js?v=6210','/sitewarning/favicon.svg','/sitewarning/icon-192.png','/sitewarning/icon-512.png','/sync_company.js?v=6160','/team_management.js?v=6237','/company_core.js?v=6150','/company_dashboard.js?v=6160','/patrol_productivity.js?v=6140','/translation_seed.js?v=6235','/translation_memory.js?v=6236','/management_core.js?v=6130','/management_dashboard.js?v=6130','/management_extras.js?v=6231','/handover_source.js','/handover_source.css','/handover.js?v=6190','/handover_merge.js?v=6190','/photo_geometry.js','/photo_geometry.js?v=6231','/dxf_viewer.js','/ui_locales.js','/cloud_sync.js',
  '/voice_controls_locales.js','/voice_entry.js','/voice_locales.js',
  '/voice_translator.html','/voice_translator.js','/dong_hui_logo.png',
  '/sitecam-pdf.mjs?v=6231','/sitecam-pdf-worker.mjs?v=6231','/sitecam-pdf-lib.js?v=6232',
  '/qr_setup.html','/qr_setup.js?v=7230','/setup_tools.js?v=7230','/setup_vendor.js?v=7230','/icons/sitecam-192.png','/icons/sitecam-512.png','/icons/apple-touch-icon.png'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    for (let i=0;i<APP_SHELL.length;i+=4) {
      await Promise.allSettled(APP_SHELL.slice(i,i+4).map(url=>cache.add(url)));
    }
  }).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith('sitecam-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || (/^\/contractor\.(html|js|css|webmanifest)$/.test(url.pathname) || /^\/contractor(?:_push_client|-push-sw)\.js$/.test(url.pathname)) || /^\/internal(?:\.html|\.js|_mobile\.css|_camera\.js|_report\.js|_warning\.js|_dashboard\.js|_notifications\.js|_push_client\.js|_migration\.js|_offline\.js|_zip_vendor\.js|_roster_excel\.mjs|_management\.mjs|_assignment\.mjs|_api_response\.mjs|_reliability\.mjs|_perf\.mjs|_classic_note\.mjs|_pin_style\.mjs|_legacy_report\.mjs|_warning_draft\.mjs|-push-sw\.js|\.webmanifest)$/.test(url.pathname) || /^\/company(?:\.html|_portal\.(?:js|css)|_bridge\.js|_drawing\.js|_push_client\.js|_setup_admin\.js|-push-sw\.js)$/.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(res => {
      if(res.ok){const copy=res.clone(); const key=url.pathname==='/'?'/index.html':url.pathname; caches.open(CACHE).then(c=>c.put(key,copy)).catch(()=>{});} return res;
    }).catch(async()=> (await caches.match(url.pathname==='/'?'/index.html':url.pathname)) || new Response('Offline: page not cached',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}}))); 
    return;
  }
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res && res.ok) { const copy=res.clone(); caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{}); }
    return res;
  })));
});
