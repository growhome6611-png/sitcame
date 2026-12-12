/* SiteCam v6.3.9 - desktop manager: account/sync access without camera. */
(()=>{'use strict';
// A phone in desktop-site mode can report a 980px layout viewport.
const handheld=()=>/Android|iPhone|iPod|Mobile/i.test(navigator.userAgent)||(/Mac/i.test(navigator.platform)&&navigator.maxTouchPoints>1)||matchMedia('(pointer: coarse)').matches&&matchMedia('(hover: none)').matches;
const touch=handheld();
if(touch){
 const style=document.getElementById('desktop-manager-style');if(style)style.media='not all';
 document.documentElement.classList.add('sitecam-handheld');
 // Keep the original viewport and camera crop geometry. Remove only desktop width constraints.
 const mobileStyle=document.createElement('style');mobileStyle.id='sitecam-touch-camera-layout';
 mobileStyle.textContent='html.sitecam-handheld,html.sitecam-handheld body{width:100%;max-width:none;margin:0;}html.sitecam-handheld .app{width:100%!important;max-width:none!important;margin:0!important;}html.sitecam-handheld .desktop-manager{display:none!important;}';
 document.head.append(mobileStyle);
 const scale=()=>{const w=document.documentElement.clientWidth;const logical=Math.min(screen.width,screen.height);const baseline=logical>=280&&logical<=600?logical:390;document.documentElement.style.setProperty('--sc-touch-unit',Math.max(1,Math.min(3,w/baseline)).toFixed(3)+'px');};scale();window.addEventListener('resize',scale,{passive:true});
 const controls=document.createElement('style');controls.textContent=`
 html.sitecam-handheld .app>.camera-main-actions{grid-template-columns:1fr calc(84 * var(--sc-touch-unit,1px)) 1fr!important;padding:calc(8 * var(--sc-touch-unit,1px)) calc(12 * var(--sc-touch-unit,1px)) 0!important}
 html.sitecam-handheld .app>.camera-main-actions #capture{width:calc(64 * var(--sc-touch-unit,1px))!important;height:calc(64 * var(--sc-touch-unit,1px))!important;border-width:calc(4 * var(--sc-touch-unit,1px))!important}
 html.sitecam-handheld .app>.camera-main-actions .camera-side-icon{width:calc(48 * var(--sc-touch-unit,1px))!important;height:calc(48 * var(--sc-touch-unit,1px))!important}
 html.sitecam-handheld .camera-side-icon svg{width:calc(28 * var(--sc-touch-unit,1px));height:calc(28 * var(--sc-touch-unit,1px))}
 html.sitecam-handheld .camera-mode-labels{grid-template-columns:1fr calc(84 * var(--sc-touch-unit,1px)) 1fr!important;padding-bottom:calc(8 * var(--sc-touch-unit,1px))!important}
 html.sitecam-handheld .camera-mode-labels button{font-size:calc(15 * var(--sc-touch-unit,1px))!important;min-height:calc(44 * var(--sc-touch-unit,1px));white-space:normal!important}
 html.sitecam-handheld #stampSettingsQuick{width:calc(44 * var(--sc-touch-unit,1px));height:calc(44 * var(--sc-touch-unit,1px))}
 html.sitecam-handheld #stampSettingsQuick svg{width:calc(24 * var(--sc-touch-unit,1px));height:calc(24 * var(--sc-touch-unit,1px))}
 `;document.head.append(controls);
 return;
}
const isDesktop=()=>matchMedia('(min-width: 900px)').matches;
if(!isDesktop())return;
const app=document.querySelector('.app'); if(!app)return;
const bar=document.createElement('section');
bar.id='desktopManager';bar.className='desktop-manager';
bar.innerHTML=`
  <div class="desktop-manager-head">
    <div><strong>SiteCam · Chế độ máy tính</strong><small id="desktopAccount">Có thể quản lý dự án dù máy tính không có camera.</small></div>
    <button id="desktopInstall" type="button">⬇ Cài SiteCam</button>
  </div>
  <div class="desktop-manager-actions">
    <button id="desktopLogin" type="button">👤 Đăng nhập Google</button>
    <button id="desktopSync" type="button">☁ Đồng bộ / Nhận dữ liệu</button>
    <button id="desktopPlan" type="button">⌖ Mặt bằng & ghim ảnh</button>
    <button id="desktopSettings" type="button">⚙ Cài đặt</button>
  </div>
  <p id="desktopStatus" class="desktop-manager-status"></p>`;
const top=document.querySelector('.top');
(top?.parentNode||app).insertBefore(bar, top?.nextSibling||app.firstChild);
const $=id=>document.getElementById(id), status=(t,e=false)=>{const n=$('desktopStatus');if(n){n.textContent=t||'';n.classList.toggle('error',!!e)}};
function syncAccountLabel(){const api=window.SiteCamAccountSync;const email=api?.account||'';$('desktopAccount').textContent=email?`Đã đăng nhập: ${email}`:'Có thể đăng nhập Google và nhận dữ liệu dự án dù máy tính không có camera.';$('desktopLogin').textContent=email?'👤 Đã đăng nhập':'👤 Đăng nhập Google'}
$('desktopLogin').onclick=async()=>{try{if(!window.SiteCamAccountSync?.signIn){document.getElementById('openSettings')?.click();setTimeout(()=>document.querySelector('.sitecam-sync-panel')?.scrollIntoView({block:'start',behavior:'smooth'}),150);return}status('Đang mở đăng nhập Google…');await window.SiteCamAccountSync.signIn(true);syncAccountLabel();status('Đăng nhập Google thành công.')}catch(e){status(e?.message||String(e),true)}};
$('desktopSync').onclick=()=>{document.getElementById('openSettings')?.click();setTimeout(()=>document.querySelector('.sitecam-sync-panel')?.scrollIntoView({block:'start',behavior:'smooth'}),160)};
$('desktopPlan').onclick=()=>document.getElementById('openPlan')?.click();
$('desktopSettings').onclick=()=>document.getElementById('openSettings')?.click();
let installPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('desktopInstall').disabled=false;status('SiteCam đã sẵn sàng để cài trên máy tính.')});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('desktopInstall').textContent='✓ Đã cài SiteCam';$('desktopInstall').disabled=true;status('SiteCam đã được cài trên máy tính.')});
$('desktopInstall').onclick=async()=>{if(matchMedia('(display-mode: standalone)').matches){status('Bạn đang mở SiteCam ở chế độ ứng dụng.');return}if(installPrompt){installPrompt.prompt();const r=await installPrompt.userChoice;status(r?.outcome==='accepted'?'Đang cài SiteCam…':'Bạn đã đóng hộp thoại cài đặt.');if(r?.outcome==='accepted')installPrompt=null;return}status('Nếu nút cài chưa xuất hiện: Chrome/Edge → biểu tượng Cài ứng dụng ở thanh địa chỉ, hoặc menu ⋮ → Cài đặt SiteCam.');};
setInterval(()=>{if(!document.hidden)syncAccountLabel()},5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncAccountLabel()});syncAccountLabel();
})();
