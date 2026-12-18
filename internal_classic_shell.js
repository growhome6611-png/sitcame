/* RC3: original camera / original SiteWarning / persistent realtime drawing sheet.
   Same-origin direct calls, no auth token transfer and no legacy pin writes. */
(()=>{'use strict';
 const q=new URLSearchParams(location.search);if(q.get('legacy')==='1')return;const embedded=q.get('pinCamera')==='1'&&window.parent!==window;
 const sheet=document.getElementById('internalPlanShell'),openButton=document.getElementById('openPlan');if(!sheet||!openButton)return;
 const css=document.createElement('style');css.textContent=`
 #internalPlanShell[hidden]{display:none!important}
 #internalPlanShell:not([hidden]){position:fixed;inset:0;z-index:2147482900;background:#eef4f8;display:flex;flex-direction:column;width:100%;height:100dvh;overflow:hidden}
 #internalPlanShell iframe{display:block;flex:1;min-height:0;width:100%;border:0;background:#eef4f8}
 #classicPlanToolbar{display:flex;align-items:center;gap:6px;flex-shrink:0;padding:calc(4px + env(safe-area-inset-top,0px)) 7px 4px;background:#164b69;color:#fff;font:13px system-ui}
 #classicPlanToolbar button,#classicPlanToolbar a,#classicPinBanner button{border:1px solid #adc7d6;background:#eef7fc;color:#143c56;border-radius:7px;padding:6px 9px;text-decoration:none;font:600 13px system-ui}
 #classicPlanToolbar strong{flex:1;min-width:0;font-size:12px}
 #classicPinBanner{display:flex;align-items:center;gap:8px;padding:6px 8px;background:#164b69;color:#fff;font:13px system-ui;z-index:100}
 #classicPinBanner[hidden]{display:none!important}#classicPinBanner span{flex:1;min-width:0;overflow-wrap:anywhere}
 body.classic-pin-mode #choose,body.classic-pin-mode #openPlan,body.classic-pin-mode #openSiteWarning{visibility:hidden;pointer-events:none}
 html.sitecam-handheld #classicPlanToolbar{gap:calc(4 * var(--sc-touch-unit,1px));padding:calc(4 * var(--sc-touch-unit,1px));font-size:.875rem}
 html.sitecam-handheld #classicPlanToolbar strong{display:none}html.sitecam-handheld #classicPlanToolbar[data-frame-ready="true"]{display:none}html.sitecam-handheld #classicPlanToolbar button:first-child{margin-right:0}html.sitecam-handheld #classicPlanToolbar{justify-content:flex-start;gap:.125rem;padding:.125rem .25rem}html.sitecam-handheld #classicPlanToolbar button,html.sitecam-handheld #classicPlanToolbar a{min-height:2.25rem;padding:.25rem .375rem}
 html.sitecam-handheld #classicPlanToolbar button,html.sitecam-handheld #classicPlanToolbar a{font-size:.875rem;min-height:2.5rem;display:flex;align-items:center;padding:calc(5 * var(--sc-touch-unit,1px))}
 `;document.head.append(css);
 const toolbar=document.createElement('div');toolbar.id='classicPlanToolbar';
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;if(tag==='button')n.type='button';return n;};
 const back=make('button','‹ Camera'),title=make('strong','Mặt bằng · Firebase'),warning=make('button','Biên bản'),direct=make('a','↗');direct.href='/internal.html?v=10338';direct.target='_blank';direct.rel='noopener';direct.title='Mở mặt bằng riêng (không đóng phiên hiện tại)';toolbar.append(back,title,warning,direct);sheet.append(toolbar);
 const banner=document.createElement('div');banner.id='classicPinBanner';banner.hidden=true;const label=make('span',''),cancel=make('button','‹ Quay lại'),stamp=make('button','⚙ Dấu');stamp.title='Cài đặt dấu ảnh';stamp.id='classicPinStampSettings';stamp.onclick=()=>window.DHApp?.openSettings();const gallery=make('button','Nhập ảnh'),picker=document.createElement('input');gallery.id='classicPinPhotoImport';gallery.title='Nhập ảnh đã chụp trong máy';
 picker.type='file';picker.accept='image/jpeg,image/png,image/webp,image/heic,image/heif';picker.hidden=true;
 let pickTarget=null;
 gallery.onclick=()=>{if(!capture?.valid()||camera()?.busy())return;pickTarget=capture;picker.value='';picker.click();};
 picker.onchange=()=>{const file=picker.files[0],target=pickTarget;pickTarget=null;picker.value='';
  if(!file||!target||capture!==target||!target.valid()||camera()?.busy())return;
  if(!file.size||file.size>16*1024*1024||!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)){label.textContent='Chọn ảnh JPEG, PNG hoặc WebP tối đa 16 MB.';return;}
  finish(target,file);
 };
 banner.append(label,gallery,stamp,cancel,picker);const stage=document.getElementById('stage');stage.before(banner);
 let frame=null,previousOverflow='',capture=null,externalFinish=null;
 // A nested frame has no independent keyboard-sized visual viewport on mobile.
 // Resize the sheet using the TOP-LEVEL visible viewport, so its frame really shrinks.
 let viewportRAF=0;
 function fitPlanViewport(){viewportRAF=0;if(sheet.hidden)return;const vv=window.visualViewport;
  const h=vv?.height||window.innerHeight, y=vv?.offsetTop||0;
  sheet.style.top=y+'px';sheet.style.bottom='auto';sheet.style.height=Math.max(1,h)+'px';
 }
 function schedulePlanViewport(){if(!viewportRAF)viewportRAF=requestAnimationFrame(fitPlanViewport);}
 window.visualViewport?.addEventListener('resize',schedulePlanViewport,{passive:true});
 window.visualViewport?.addEventListener('scroll',schedulePlanViewport,{passive:true});
 window.addEventListener('resize',schedulePlanViewport,{passive:true});

 const camera=()=>window.SiteCamClassicCamera;
 function owns(w){return !!frame&&w===frame.contentWindow;}
 function show(){if(embedded)return false;if(!sheet.hidden)return true;if(capture)return false;if(!camera()?.canSwitch()){alert('Hãy lưu hoặc đóng ảnh đang chỉnh sửa trước khi chuyển mặt bằng.');return false;}
  window.SiteCamWarning?.close();window.fieldDrive?.close();window.fieldPlan?.close();document.getElementById('closeEditor')?.click();previousOverflow=document.body.style.overflow;
  sheet.hidden=false;sheet.classList.remove('hidden');document.body.style.overflow='hidden';fitPlanViewport();schedulePlanViewport();
  if(!frame){frame=document.createElement('iframe');frame.title='SiteCam – Mặt bằng đồng bộ tức thời';frame.allow='camera; microphone; clipboard-write; fullscreen; web-share';frame.allowFullscreen=true;frame.src='/internal.html?v=10338';sheet.append(frame);frame.addEventListener('load',()=>{try{const d=frame.contentDocument;toolbar.dataset.frameReady=String(!!d?.getElementById('classicCameraLink')&&!!d?.getElementById('classicWarningLink'));}catch{toolbar.dataset.frameReady='false';}});}
  return true;
 }
 function hide(){if(sheet.hidden)return;sheet.hidden=true;sheet.classList.add('hidden');document.body.style.overflow=previousOverflow;}
 function openWarning(){if(capture)return false;if(!window.SiteCamWarning?.open)return false;hide();window.SiteCamWarning.open();return true;}
 function beginCapture(c){if(!camera()?.begin(c))return false;capture=c;label.textContent=(c.meta.kind==='after'?'Ảnh khắc phục':'Ảnh hiện trạng')+' · '+c.meta.project+' · '+c.meta.drawing+' · T'+c.meta.page+' · #'+c.meta.code;banner.hidden=false;document.body.classList.add('classic-pin-mode');hide();return true;}
 function finish(c,blob){if(capture!==c)return false;const ok=c.valid();camera()?.end(c);capture=null;banner.hidden=true;document.body.classList.remove('classic-pin-mode');if(embedded){camera()?.stop();const done=externalFinish;externalFinish=null;done?.(ok?blob:null);return ok;}show();if(ok&&blob)c.accept(blob);else if(ok)c.cancel?.();else if(blob)alert('Ghim không còn được chọn. Ảnh chưa lưu; vui lòng mở lại ghim.');return ok;}
 back.onclick=hide;warning.onclick=openWarning;cancel.onclick=()=>{if(capture)finish(capture,null);};
 window.SiteCamClassicShell={
  open:show,close:hide,
 async syncWarning(w,source,record){if(!window.SiteCamWarning?.owns(w)||!frame?.contentWindow?.SiteCamNoticeSync)throw Error("Mở mặt bằng SiteCam và đăng nhập trước khi đồng bộ.");return frame.contentWindow.SiteCamNoticeSync(source,record);},
  switchFromPlan(w,view){if(!owns(w)||capture)return false;if(view==='camera'){hide();return true;}if(view==='warning')return openWarning();return false;},
  async requestWarningDraft(w,data,valid){if(!owns(w)||sheet.hidden||capture||typeof valid!=='function'||!valid()||!window.SiteCamWarning?.openDraft)return false;return window.SiteCamWarning.openDraft(data,valid);},
  requestPinCamera(w,c){if(!owns(w)||sheet.hidden||capture||!c?.meta||typeof c.valid!=='function'||typeof c.accept!=='function'||!c.valid())return false;
   return beginCapture(c);},
  attachStandalonePin(w,c,done){if(!embedded||w!==window.parent||capture||!c?.valid?.()||typeof done!=='function')return false;externalFinish=done;if(!beginCapture(c)){externalFinish=null;return false;}window.DHApp?.openCamera();return true;},
  finishPin:finish,cancelPin(){if(capture)finish(capture,null);}
 };
 // The existing horizontal swipe dispatches openPlan.click(); capture this exact event.
 // Original local/Drive drawings are still accessible at /?legacy=1.
 openButton.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();if(!capture)show();},true);
 document.addEventListener('click',e=>{if(capture&&e.target.closest?.('#choose,#openSiteWarning,#desktopPlan,#desktopDrive,#save')){e.preventDefault();e.stopImmediatePropagation();}},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!document.getElementById('editor')?.classList.contains('hidden'))return;if(capture){finish(capture,null);}else if(!sheet.hidden)hide();}},true);
 // Opening a new route is explicit; normal startup remains the old camera.
 function initial(){if(embedded)return;if(q.get('view')==='plan')show();else if(q.get('view')==='warning')openWarning();}
 if(document.readyState==='complete')initial();else window.addEventListener('load',initial,{once:true});
})();
