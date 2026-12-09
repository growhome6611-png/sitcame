/* RC3: original camera / original SiteWarning / persistent realtime drawing sheet.
   Same-origin direct calls, no auth token transfer and no legacy pin writes. */
(()=>{'use strict';
 const q=new URLSearchParams(location.search);if(q.get('legacy')==='1')return;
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
 body.classic-pin-mode #openSettings,body.classic-pin-mode #choose,body.classic-pin-mode #openPlan,body.classic-pin-mode #openSiteWarning{visibility:hidden;pointer-events:none}
 `;document.head.append(css);
 const toolbar=document.createElement('div');toolbar.id='classicPlanToolbar';
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;if(tag==='button')n.type='button';return n;};
 const back=make('button','‹ Camera'),title=make('strong','Mặt bằng · Firebase'),warning=make('button','Biên bản'),direct=make('a','↗');direct.href='/internal.html';direct.target='_blank';direct.rel='noopener';direct.title='Mở mặt bằng riêng (không đóng phiên hiện tại)';toolbar.append(back,title,warning,direct);sheet.append(toolbar);
 const banner=document.createElement('div');banner.id='classicPinBanner';banner.hidden=true;const label=make('span',''),cancel=make('button','‹ Quay lại');banner.append(label,cancel);const stage=document.getElementById('stage');stage.before(banner);
 let frame=null,previousOverflow='',capture=null;
 const camera=()=>window.SiteCamClassicCamera;
 function owns(w){return !!frame&&w===frame.contentWindow;}
 function show(){if(!sheet.hidden)return true;if(capture)return false;if(!camera()?.canSwitch()){alert('Hãy lưu hoặc đóng ảnh đang chỉnh sửa trước khi chuyển mặt bằng.');return false;}
  window.SiteCamWarning?.close();window.fieldDrive?.close();window.fieldPlan?.close();document.getElementById('closeEditor')?.click();previousOverflow=document.body.style.overflow;
  sheet.hidden=false;sheet.classList.remove('hidden');document.body.style.overflow='hidden';
  if(!frame){frame=document.createElement('iframe');frame.title='SiteCam – Mặt bằng đồng bộ tức thời';frame.allow='camera; microphone; clipboard-write; fullscreen';frame.allowFullscreen=true;frame.src='/internal.html';sheet.append(frame);}
  return true;
 }
 function hide(){if(sheet.hidden)return;sheet.hidden=true;sheet.classList.add('hidden');document.body.style.overflow=previousOverflow;}
 function openWarning(){if(capture)return false;if(!window.SiteCamWarning?.open)return false;hide();window.SiteCamWarning.open();return true;}
 function finish(c,blob){if(capture!==c)return false;const ok=c.valid();camera()?.end(c);capture=null;banner.hidden=true;document.body.classList.remove('classic-pin-mode');show();if(ok&&blob)c.accept(blob);else if(blob)alert('Ghim không còn được chọn. Ảnh chưa lưu; vui lòng mở lại ghim.');return ok;}
 back.onclick=hide;warning.onclick=openWarning;cancel.onclick=()=>{if(capture)finish(capture,null);};
 window.SiteCamClassicShell={
  open:show,close:hide,
 async syncWarning(w,source,record){if(!window.SiteCamWarning?.owns(w)||!frame?.contentWindow?.SiteCamNoticeSync)throw Error("Mở mặt bằng SiteCam và đăng nhập trước khi đồng bộ.");return frame.contentWindow.SiteCamNoticeSync(source,record);},
  switchFromPlan(w,view){if(!owns(w)||capture)return false;if(view==='camera'){hide();return true;}if(view==='warning')return openWarning();return false;},
  async requestWarningDraft(w,data,valid){if(!owns(w)||sheet.hidden||capture||typeof valid!=='function'||!valid()||!window.SiteCamWarning?.openDraft)return false;return window.SiteCamWarning.openDraft(data,valid);},
  requestPinCamera(w,c){if(!owns(w)||sheet.hidden||capture||!c?.meta||typeof c.valid!=='function'||typeof c.accept!=='function'||!c.valid())return false;
   if(!camera()?.begin(c))return false;capture=c;label.textContent=(c.meta.kind==='after'?'Ảnh khắc phục':'Ảnh hiện trạng')+' · '+c.meta.project+' · '+c.meta.drawing+' · T'+c.meta.page+' · #'+c.meta.code;banner.hidden=false;document.body.classList.add('classic-pin-mode');hide();return true;},
  finishPin:finish,cancelPin(){if(capture)finish(capture,null);}
 };
 // The existing horizontal swipe dispatches openPlan.click(); capture this exact event.
 // Original local/Drive drawings are still accessible at /?legacy=1.
 openButton.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();if(!capture)show();},true);
 document.addEventListener('click',e=>{if(capture&&e.target.closest?.('#openSettings,#choose,#openSiteWarning,#stampTouch,#markerTouch,#desktopPlan,#desktopDrive,#save')){e.preventDefault();e.stopImmediatePropagation();}},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(capture){finish(capture,null);}else if(!sheet.hidden)hide();}});
 // Opening a new route is explicit; normal startup remains the old camera.
 function initial(){if(q.get('view')==='plan')show();else if(q.get('view')==='warning')openWarning();}
 if(document.readyState==='complete')initial();else window.addEventListener('load',initial,{once:true});
})();
