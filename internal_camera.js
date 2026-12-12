// V8.2: dedicated, lazy camera. No authentication, database or network writes.
const $=id=>document.getElementById(id);
const text=v=>String(v||'').replace(/\s+/g,' ').trim();
export function stampLines(meta,now=new Date(),native=false){return [
  'DONG HUI · '+(meta.kind==='after'?'KHẮC PHỤC':'HIỆN TRẠNG'),
  'Công trình: '+text(meta.project),
  'Bản vẽ: '+text(meta.drawing)+' · T'+meta.page,
  'Tên hiển thị: '+text(meta.person)+' · #'+text(meta.code||meta.pin).slice(0,32),
  (native?'Ghi dấu: ':'Chụp: ')+now.toLocaleString('vi-VN',{hour12:false})
];}
export function outputSize(w,h,edge=1440){if(!(w>0&&h>0))throw Error('Camera chưa sẵn sàng.');const k=Math.min(1,edge/Math.max(w,h));return [Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k))];}
function fit(ctx,s,max){if(ctx.measureText(s).width<=max)return s;let a=Array.from(s);while(a.length&&ctx.measureText(a.join('')+'…').width>max)a.pop();return a.join('')+'…';}
let logoPromise;
function logo(){return logoPromise||(logoPromise=new Promise(resolve=>{const i=new Image();const timer=setTimeout(()=>resolve(null),1500);i.onload=()=>{clearTimeout(timer);resolve(i)};i.onerror=()=>{clearTimeout(timer);resolve(null)};i.src='/dong_hui_logo.png';}).then(image=>{if(!image)logoPromise=null;return image;}));}
export async function stampedBlob(source,w,h,meta,now=new Date(),native=false){const [cw,ch]=outputSize(w,h),c=document.createElement('canvas');c.width=cw;c.height=ch;const g=c.getContext('2d',{alpha:false});if(!g)throw Error('Không tạo được ảnh.');g.drawImage(source,0,0,cw,ch);const fs=Math.max(8,Math.min(Math.round(Math.min(cw,ch)*.038),Math.floor(ch/9))),pad=Math.max(3,Math.round(fs*.45)),lh=Math.ceil(fs*1.2),lines=stampLines(meta,now,native),height=lh*lines.length+pad*2,y=ch-height;
 g.fillStyle='rgba(10,24,38,.78)';g.fillRect(0,y,cw,height);g.fillStyle='#18577c';g.fillRect(0,y,cw,lh+pad);g.textBaseline='middle';g.font='bold '+fs+'px Arial,sans-serif';const im=await logo();let left=pad;if(im&&im.naturalWidth&&im.naturalHeight){const ih=lh*.85,iw=Math.min(ih*im.naturalWidth/im.naturalHeight,cw*.18);g.fillStyle='#fff';g.fillRect(pad,y+pad/2,iw,ih);g.drawImage(im,pad,y+pad/2,iw,ih);left+=iw+pad;}g.fillStyle='#fff';g.fillText(fit(g,lines[0],cw-left-pad),left,y+pad+lh/2);g.font=fs+'px Arial,sans-serif';for(let i=1;i<lines.length;i++)g.fillText(fit(g,lines[i],cw-2*pad),pad,y+pad+lh*(i+.5));return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Không tạo được JPEG.')),'image/jpeg',.88));}
export async function stampNative(file,meta){const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();return await stampedBlob(im,im.naturalWidth,im.naturalHeight,meta,new Date(),true);}finally{URL.revokeObjectURL(url);}}
let generation=0,stream=null,current=null,facing='environment',shot=null,previewUrl='',busy=false;
function stop(){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('scCameraVideo').srcObject=null;}
function clearShot(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';shot=null;$('scCameraStill').removeAttribute('src');$('scCameraStill').hidden=true;$('scCameraVideo').hidden=false;$('scCameraReview').hidden=true;$('scCameraControls').hidden=false;}
export function closeCamera(){generation++;current=null;busy=false;stop();clearShot();$('scCamera').hidden=true;}
function live(g,c){return generation===g&&current===c&&c?.valid();}
function status(s){$('scCameraStatus').textContent=s;}
async function start(){const c=current;if(!c)return;const g=++generation;stop();clearShot();$('scCameraShutter').disabled=true;$('scCameraFlip').disabled=true;status('Đang mở camera…');try{if(!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:1440},height:{ideal:1440},frameRate:{ideal:30,max:30}}});if(!live(g,c)){s.getTracks().forEach(t=>t.stop());return;}stream=s;const v=$('scCameraVideo');v.srcObject=s;await v.play();if(!live(g,c))return; if(!v.videoWidth)await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Camera chưa có hình.')),4000);v.addEventListener('loadedmetadata',()=>{clearTimeout(t);resolve();},{once:true});});if(!live(g,c))return;if(!v.videoWidth)throw Error('Camera chưa có hình.');$('scCameraShutter').disabled=false;$('scCameraFlip').disabled=false;status('');}catch(e){if(!live(g,c))return;stop();status('Không mở được camera trực tiếp. Chọn Camera máy hoặc quay lại.');$('scCameraFlip').disabled=false;}}
export function openCamera(context){closeCamera();if(document.hidden||!context.valid())return;current=context;facing='environment';$('scCameraTitle').textContent=context.meta.kind==='after'?'Ảnh khắc phục / 整改照片':'Ảnh hiện trạng / 现场照片';$('scCameraInfo').textContent=stampLines(context.meta).slice(1,4).join('\n');$('scCamera').hidden=false;void start();}
$('scCameraClose').onclick=()=>{const c=current;closeCamera();if(c?.valid())c.cancel?.();};
$('scCameraNative').onclick=()=>{const c=current;closeCamera();if(c?.valid())c.native();};
$('scCameraFlip').onclick=()=>{if(busy)return;facing=facing==='environment'?'user':'environment';void start();};
$('scCameraShutter').onclick=async()=>{const c=current,g=generation,v=$('scCameraVideo');if(busy||!stream||!live(g,c)||!v.videoWidth)return;busy=true;$('scCameraShutter').disabled=true;$('scCameraFlip').disabled=true;try{const b=await stampedBlob(v,v.videoWidth,v.videoHeight,c.meta,new Date());if(!live(g,c))return;shot=b;previewUrl=URL.createObjectURL(b);$('scCameraStill').src=previewUrl;$('scCameraStill').hidden=false;$('scCameraVideo').hidden=true;$('scCameraControls').hidden=true;$('scCameraReview').hidden=false;stop();status('Ảnh đã đóng dấu. Dùng ảnh hoặc chụp lại.');}catch(e){if(live(g,c)){status(e.message);$('scCameraShutter').disabled=false;$('scCameraFlip').disabled=false;}}finally{if(live(g,c))busy=false;}};
$('scCameraRetake').onclick=()=>{if(!busy)void start();};
$('scCameraUse').onclick=()=>{const c=current,b=shot;if(!b||!c?.valid())return;closeCamera();c.accept(b);};
$('scCameraDownload').onclick=()=>{if(!shot||!current?.valid())return;const a=document.createElement('a');a.href=previewUrl;a.download='SiteCam-'+current.meta.pin.slice(0,8)+'-'+Date.now()+'.jpg';document.body.append(a);a.click();a.remove();};
window.addEventListener('pagehide',closeCamera);document.addEventListener('visibilitychange',()=>{if(document.hidden&&current){const c=current;if(shot){stop();return;}closeCamera();if(c.valid())c.cancel?.();}});
