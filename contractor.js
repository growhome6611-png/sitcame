import * as Push from './contractor_push_client.js?v=10342';
import {combinePdfSignals,getMediaLRU,putMediaLRU} from './internal_perf.mjs?v=10308';
import {pinLifecycle} from './internal_pin_style.mjs?v=10334';
import {readApiResponse} from './internal_api_response.mjs?v=91010';
import {OFFLINE_TRUSTED_KEY} from './internal_offline_trust.mjs';
import {createContractorStorage,sameContractorScope,validPhoto} from './internal_contractor_storage.mjs?v=10341';
import {accessLost,assignedPins,completePhotoPair,contractorDetail,contractorPdf,prepareContractorProject,sendContractorPhotos} from './internal_contractor_work.mjs?v=10341';
import {mountPlanGestures} from './internal_contractor_gestures.mjs?v=10342';
import {createSyncPolicy} from './internal_sync_mode.mjs?v=10329';
import {temporaryDownload} from './internal_reliability.mjs?v=10000';

const stateLabels={open:'Chưa xử lý',progress:'Đang xử lý',closed:'Đã nghiệm thu'};
const errors={
 portal_forbidden:'Quyền nhà thầu đã thay đổi. Tải lại hoặc liên hệ quản trị viên.',
 member_required:'Cần đăng nhập bằng mã nhà thầu.',
 not_found:'Bản vẽ hoặc lỗi này không còn thuộc phạm vi của bạn.',
 stale_version:'Lỗi vừa thay đổi. Đóng và mở lại lỗi để gửi ảnh.',
 portal_closed:'Lỗi này đã được nghiệm thu.',
 personal_used:'Mã này đã dùng đủ 3 thiết bị. Hãy liên hệ quản trị viên.',
 invalid_code:'Mã không hợp lệ hoặc đã bị thu hồi.',
 personal_device_conflict:'Thiết bị đã có hồ sơ khác ở công trình này. Hãy liên hệ quản trị viên.',
 member_blocked:'Quyền công trình đã bị thu hồi.',
 portal_limit:'Có quá nhiều bản vẽ hoặc ghim trong công trình. Hãy liên hệ quản trị viên.',
 invalid_photo:'Ảnh cải thiện chưa hợp lệ.',
 contractor_photo_pending:'Ghim này đã có ảnh chờ đồng bộ.',
 contractor_outbox_full:'Thiết bị đã lưu 100 ảnh chờ. Đồng bộ trước khi lưu thêm.',
 offline_signing_not_configured:'Máy chủ chưa bật quyền dùng ngoại tuyến.',
 offline_grant_invalid:'Chưa xác nhận được quyền ngoại tuyến. Kết nối mạng và chuẩn bị lại.'
};
const lostAccess=new Set(['portal_forbidden','member_required','invalid_login','login_required','member_blocked']);
const pinLabel=p=>p.code||p.id.slice(0,8);
export const contractorError=error=>errors[error.message]||error.message;
export const contractorJump=Push.parseLink;

export async function createContractorConnection(config,{offline=false}={}){
 // Use the existing named Firebase app so previously activated devices keep their UID.
 const base=offline?'/sitecam-firebase/':'https://www.gstatic.com/firebasejs/11.10.0/';
 const [M,A]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js')]);
 const app=M.getApps().find(app=>app.name==='sitecam-contractor')||M.initializeApp(config,'sitecam-contractor');
 const auth=A.getAuth(app);
 await A.setPersistence(auth,A.browserLocalPersistence);
 await auth.authStateReady();
 return {app,async connect(create=false){
  if(!auth.currentUser&&create)await A.signInAnonymously(auth);
  const current=auth.currentUser;
  if(!current?.isAnonymous)return null;
  return {uid:current.uid,app,isCurrent:()=>auth.currentUser===current,signOut:()=>A.signOut(auth),async api(op,fields={},signal){
   if(auth.currentUser!==current)throw Error('login_required');
   const token=await current.getIdToken();
   const timeout=AbortSignal.timeout(45000);
   const response=await fetch('/api/internal',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({...fields,op}),signal:combinePdfSignals(signal,timeout)});
   const body=await readApiResponse(response);
   if(auth.currentUser!==current)throw Error('login_required');
   if(!response.ok)throw Error(body.error||'HTTP '+response.status);
   return body;
  }};
 }};
}

async function compressPhoto(file){
 if(!file||file.size>30*1024*1024)throw Error('Chọn ảnh dưới 30 MB.');
 const image=await createImageBitmap(file);
 const canvas=document.createElement('canvas');
 try{
  for(const max of [1000,800,640,480,360]){
   const scale=Math.min(1,max/Math.max(image.width,image.height));
   canvas.width=Math.max(1,Math.round(image.width*scale));
   canvas.height=Math.max(1,Math.round(image.height*scale));
   const context=canvas.getContext('2d');
   context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
   context.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.85,.65,.45,.3]){
    const data=canvas.toDataURL('image/jpeg',quality);
    if(data.length<=64000)return data;
   }
  }
  throw Error('Không thể nén ảnh.');
 }finally{image.close();}
}

export function contractorStorage(uid){return createContractorStorage({uid,publicKey:OFFLINE_TRUSTED_KEY});}

export function mountContractor({root,api,app,uid,vapidKey,say,showProfile,onEmpty,store,prepareShell,isIdentityCurrent=()=>true}){
 const f=Object.fromEntries([...root.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el]));
 const packs=new Map(),mediaCache=new Map();
 const auto=createSyncPolicy(),download=temporaryDownload(f.reportDownload);
 let projects=[],drawings=[],pins=[],queued=[],selection=null,selectedFile=null,selectedURL='';
 let controller,job,viewRun=0,detailRun=0,mounted=true,task,doc,renderTask,page=1;
 let verifying=false,storedDrawing=null,expiryTimer,reportRun=0,preparing=false;
 let pushTask=null,pushAttached='',pushError='',pushStopping=false,summaryTouch=null;
 const alive=()=>mounted&&isIdentityCurrent();
 const sayIf=msg=>{if(alive())say(msg);};
 const scope=()=>({projectId:f.project.value,drawingId:f.drawing.value});
 const profile=()=>projects.find(p=>p.id===f.project.value);
 const drawing=()=>drawings.find(d=>d.id===f.drawing.value);
 const packFor=p=>{
  const pack=p&&packs.get(p.id);
  return pack&&Date.now()<pack.expiry&&sameContractorScope(pack.profile,p)?pack:null;
 };
 const allowed=()=>alive()&&!!profile()&&(navigator.onLine||!!packFor(profile()));
 const preparedRows=()=>[...packs.values()].filter(row=>Date.now()<row.expiry).map(row=>row.profile);
 const photoOp=pin=>queued.find(op=>op.projectId===scope().projectId&&op.drawingId===scope().drawingId&&
  op.pinId===pin.id&&op.contractor===pin.contractor);
 const needsImprovement=pin=>{
  const pending=photoOp(pin);
  return pin.state!=='closed'&&!pin.hasAfter&&(!pending||!!pending.blocked);
 };
 const visible=()=>pins.filter(p=>f.filter.value==='all'||f.filter.value==='needs'||p.state===f.filter.value);
 const keyFor=(ctx,pin)=>JSON.stringify([ctx.projectId,ctx.drawingId,pin.id,pin.version]);
 const accessError=error=>accessLost.has(error.message);
 const preferencesKey='sitecam:contractor:last:'+uid;
 const gestures=mountPlanGestures({scroll:f.scroll,paper:f.paper,active:()=>!!doc&&allowed()});
 const prefer=()=>{try{return JSON.parse(localStorage.getItem(preferencesKey))||{};}catch{return {};}};
 function remember(){try{localStorage.setItem(preferencesKey,JSON.stringify({...scope(),page}));}catch{}}

 function clearPhotoSelection(){
  selectedFile=null;f.photo.value=f.camera.value='';
  if(selectedURL)URL.revokeObjectURL(selectedURL);
  selectedURL='';f.selectedPhoto.hidden=true;f.selectedPhoto.removeAttribute('src');
 }
 function closeDetail(){
  detailRun++;selection=null;clearPhotoSelection();
  if(f.detail.open)f.detail.close();
  f.detailStatus.textContent='';
  for(const el of [f.before,f.after]){el.hidden=true;el.removeAttribute('src');}
 }
 function closeReport(){reportRun++;download.clear();if(f.report.open)f.report.close();f.reportRows.replaceChildren();}
 function clearDrawing(){
  viewRun++;controller?.abort();controller=null;
  renderTask?.cancel();renderTask=null;
  if(task)void task.destroy().catch(()=>{});
  task=null;doc=null;storedDrawing=null;page=1;f.pdf.hidden=true;gestures.reset();
  f.page.textContent='–';f.prev.disabled=f.next.disabled=true;
  f.marks.replaceChildren();f.canvas.width=f.canvas.height=0;
  pins=[];f.rows.replaceChildren();f.count.textContent='Lỗi được giao / 整改问题';
  closeDetail();closeReport();updateControls();
 }
 function selectOptions(el,items,choice,placeholder){
  el.replaceChildren(new Option(placeholder,''));
  for(const item of items)el.add(new Option(item.name,item.id));
  el.value=items.some(item=>item.id===choice)?choice:items[0]?.id||'';
  el.disabled=!!job||!items.length;
 }
 function updateControls(){
  const p=profile(),inProject=queued.filter(op=>op.projectId===p?.id&&op.contractor===p.contractor);
  updatePushControls();
  f.project.disabled=!!job||!projects.length;f.drawing.disabled=!!job||!drawings.length;
  f.refresh.disabled=!!job||!navigator.onLine;
  f.prepare.disabled=!!job||!navigator.onLine||!p;
  f.stopPrepare.hidden=!preparing;
  f.reportOpen.disabled=!allowed()||!pins.length||!!job;
  f.expand.disabled=!doc;
  f.auto.checked=auto.mode(uid)==='auto';
  f.waiting.textContent=inProject.length;f.waiting.hidden=!inProject.length;
  const issues=allowed()?pins.filter(needsImprovement).length:0;
  f.issueBadge.textContent=issues>99?'99+':issues;f.issueBadge.hidden=!issues;
  f.issuesToggle.setAttribute('aria-label',`${issues} lỗi cần cải thiện trên bản vẽ`);
  updatePanelButtons();
  const pack=packFor(p),state=[];
  if(!navigator.onLine)state.push('Ngoại tuyến');
  else if(pack)state.push('Đã tải về máy '+new Date(pack.startedAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}));
  if(pack)state.push('Quyền ngoại tuyến đến '+new Date(pack.expiry).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}));
  if(inProject.length)state.push(inProject.length+' ảnh chờ gửi');
  if(inProject.some(x=>x.blocked))state.push(inProject.filter(x=>x.blocked).length+' ảnh cần đối chiếu');
  f.offlineStatus.textContent=state.join(' · ');
  clearTimeout(expiryTimer);
  if(alive()&&!navigator.onLine&&pack)expiryTimer=setTimeout(()=>void handleOffline(),Math.max(0,pack.expiry-Date.now())+10);
 }
 function pushRegistration(){
  const saved=Push.stored();
  return saved?.uid===uid&&saved.expiresAt>Date.now()&&globalThis.Notification?.permission==='granted'?saved:null;
 }
 function updatePushControls(){
  const supported=Push.supported(vapidKey),permission=globalThis.Notification?.permission;
  const wanted=Push.wanted(uid),registered=!!pushRegistration();
  f.pushOn.hidden=!supported||permission==='denied'||(wanted&&registered&&!pushError);
  f.pushOn.textContent=permission==='default'?'Cấp quyền':'Bật trên thiết bị';
  f.pushOff.hidden=!registered;
  f.pushOn.disabled=f.pushOff.disabled=!!pushTask||pushStopping||!navigator.onLine||!projects.length;
  f.pushStatus.textContent=pushTask||pushStopping?'Đang cập nhật thông báo…':pushError||(
   !supported?'Thông báo trong SiteCam đang bật.':!wanted?'Thông báo trên thiết bị đã tắt.':
   registered?'Thông báo trên thiết bị đang bật.':permission==='denied'?'Cấp quyền thông báo trong cài đặt trình duyệt.':
   permission==='default'?'Cho phép để nhận thông báo ngoài SiteCam.':'Thông báo trên thiết bị đang chờ kết nối.');
 }
 async function syncPush(requestPermission=false){
  const permission=globalThis.Notification?.permission;
  if(!alive()||!Push.wanted(uid)||!navigator.onLine||!projects.length||!Push.supported(vapidKey)||
   (permission!=='granted'&&!(requestPermission&&permission==='default')))return;
  if(pushTask||pushStopping)return;
  const ids=projects.map(p=>p.id).sort(),key=ids.join('|'),saved=pushRegistration();
  const current=saved?.projects?.length===ids.length&&ids.every(id=>saved.projects.includes(id));
  if(current&&pushAttached===key)return;
  pushError='';
  pushTask=current?Push.resume({app,uid,alive}):Push.enable({app,api,uid,projects:ids,vapidKey,requestPermission,alive});
  updatePushControls();
  try{await pushTask;pushAttached=key;}
  catch(error){pushError=contractorError(error);}
  finally{pushTask=null;if(alive())updatePushControls();}
 }
 async function readQueue(){
  queued=await store.pending();if(alive())updateControls();
 }
 async function forgetProject(projectId){
  if(!projectId)return;
  packs.delete(projectId);mediaCache.clear();
  await store.removeProject(projectId).catch(()=>{});
 }
 function fail(error,run=viewRun){
  if(!alive()||run!==viewRun||error.name==='AbortError')return;
  if(accessError(error)){
   void forgetProject(scope().projectId);
   clearDrawing();drawings=[];selectOptions(f.drawing,[],'','Chọn bản vẽ');
   updateControls();
  }
  sayIf(contractorError(error));
 }
 function action(fn){return async()=>{const run=viewRun;try{await fn();}catch(error){fail(error,run);}};}

 function renderMarks(){
  f.marks.replaceChildren();
  if(!doc||!allowed())return;
  for(const pin of visible()){
   if(pin.page!==page||!Number.isFinite(pin.x)||!Number.isFinite(pin.y))continue;
   const local=photoOp(pin),button=document.createElement('button');
   button.type='button';button.className='contractor-mark';button.dataset.pinId=pin.id;
   button.dataset.lifecycle=pinLifecycle(local?{...pin,localAfter:local.after}:pin);
   button.dataset.issueType=pin.issueType||'';if(local)button.dataset.pending='true';
   button.style.left=(pin.x*100)+'%';button.style.top=(pin.y*100)+'%';
   button.textContent=pinLabel(pin);button.setAttribute('aria-label','Ghim '+pinLabel(pin)+' · '+pin.description);
   button.onclick=action(()=>openIssue(pin,true));f.marks.append(button);
  }
 }
 function renderList(){
  const issues=allowed()?(f.filter.value==='needs'?pins.filter(needsImprovement):visible()):[];
  f.count.textContent='Lỗi được giao / 整改问题 ('+issues.length+')';
  f.rows.replaceChildren();
  for(const pin of issues){
   const local=photoOp(pin),button=document.createElement('button');
   button.type='button';button.className='contractor-issue';
   const heading=document.createElement('strong');
   heading.textContent='Ghim '+pinLabel(pin)+' · Trang '+pin.page+' · '+(stateLabels[pin.state]||'')+
    (local?(local.blocked?' · Ảnh cần đối chiếu':' · Ảnh chờ đồng bộ'):'');
   const note=document.createElement('span');note.textContent=pin.description;
   button.append(heading,note);button.onclick=action(()=>openIssue(pin));f.rows.append(button);
  }
  if(!issues.length)f.rows.textContent='Không có lỗi phù hợp.';
  renderMarks();updateControls();
 }
 async function raster(current,number,max=2000){
  const pdfPage=await current.getPage(number),natural=pdfPage.getViewport({scale:1});
  const viewport=pdfPage.getViewport({scale:Math.min(2.5,max/Math.max(natural.width,natural.height))});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  const render=pdfPage.render({canvasContext:canvas.getContext('2d'),viewport});
  return {canvas,render};
 }
 async function renderPage(number,run=viewRun){
  const current=doc;
  if(!current||!allowed()||number<1||number>current.numPages)return;
  f.prev.disabled=f.next.disabled=true;
  const {canvas,render}=await raster(current,number);
  if(!allowed()||run!==viewRun||current!==doc){render.cancel();await render.promise.catch(()=>{});return;}
  renderTask?.cancel();renderTask=render;
  try{await render.promise;}
  catch(error){if(error.name==='RenderingCancelledException'||run!==viewRun)return;throw error;}
  finally{if(renderTask===render)renderTask=null;}
  if(!allowed()||run!==viewRun||current!==doc||renderTask)return;
  const target=f.canvas;target.width=canvas.width;target.height=canvas.height;
  target.getContext('2d').drawImage(canvas,0,0);canvas.width=canvas.height=0;
  page=number;f.page.textContent=page+'/'+doc.numPages;
  f.prev.disabled=page<=1;f.next.disabled=page>=doc.numPages;
  f.pdf.hidden=false;remember();renderMarks();updateControls();
 }
 async function loadPdf(row,initialPage,ctx,run,signal){
  const current=()=>allowed()&&run===viewRun&&!signal.aborted;
  const lib=await import('/sitecam-pdf.mjs?v=6231');
  if(!current())return;
  let data=storedDrawing?.bytes?.byteLength===row.size?storedDrawing.bytes.slice():null;
  if(!data){
   if(!navigator.onLine)throw Error('Bản vẽ chưa được tải về máy.');
   data=await contractorPdf(api,ctx,row,{signal,alive:current,
    progress:(n,total)=>{if(current())sayIf('Đang tải bản vẽ '+Math.round(n/total*100)+'%…');}});
  }
  if(!current())return;
  lib.GlobalWorkerOptions.workerSrc='/sitecam-pdf-worker.mjs?v=6231';
  const loading=lib.getDocument({data,isEvalSupported:false});
  task=loading;
  const loaded=await loading.promise;
  if(!current())return;
  doc=loaded;await renderPage(Math.min(doc.numPages,Math.max(1,initialPage)),run);
 }
 async function loadDrawing(jump,preferredPage){
  clearDrawing();
  const run=viewRun,row=drawing(),ctx=scope(),p=profile();
  if(!row||!p)return;
  controller=new AbortController();const {signal}=controller;
  const current=()=>allowed()&&run===viewRun;
  sayIf('Đang tải lỗi được giao…');
  try{
   const pack=packFor(p);
   if(pack)storedDrawing=await store.loadDrawing(pack,row.id).catch(()=>null);
   if(!current())return;
   if(navigator.onLine)pins=assignedPins(await api('contractorPins',ctx,signal),p);
   else{
    if(!storedDrawing)throw Error('Bản vẽ chưa có dữ liệu trên máy. Kết nối mạng để tải.');
    pins=assignedPins({items:storedDrawing.pins},p);
   }
   if(!current())return;
   const highlighted=jump?.drawingId===ctx.drawingId?pins.find(pin=>pin.id===jump.id):null;
   if(!row.viewPdf)f.issues.open=true;
   renderList();
   if(!row.viewPdf){remember();sayIf('Tài khoản này có quyền xem lỗi được giao. Liên hệ quản trị viên để được cấp quyền xem PDF.');}
   else{
    sayIf('Đang tải bản vẽ…');
    const first=highlighted||pins.find(pin=>pin.state!=='closed')||pins[0];
    try{await loadPdf(row,highlighted?.page||preferredPage||first?.page||1,ctx,run,signal);}
    catch(error){
     if(!current()||accessError(error)||error.message==='not_found')throw error;
     f.issues.open=true;
     sayIf('Chưa mở được PDF. Bạn vẫn có thể xem lỗi trong danh sách.');
    }
    if(!current())return;
    if(doc)sayIf(pins.length?'Chạm ghim để xem lỗi và lưu ảnh cải thiện.':'Bản vẽ này chưa có lỗi được giao.');
   }
   if(highlighted&&current())await openIssue(highlighted,true);
  }catch(error){fail(error,run);}
 }
 async function loadProject(preferredDrawing='',jump=null,preferredPage){
  clearDrawing();const run=viewRun;
  drawings=[];selectOptions(f.drawing,[],'','Chọn bản vẽ');
  const selected=profile();if(!selected)return;
  showProfile([selected.memberName,selected.title||'Nhà thầu',selected.contractor,selected.category].filter(Boolean).join(' · '));
  sayIf('Đang tải danh mục bản vẽ…');controller=new AbortController();
  try{
   const pack=packFor(selected);
   const result=navigator.onLine?await api('contractorDrawings',{projectId:selected.id,preferAssigned:!preferredDrawing},controller.signal):
    {items:pack?.drawings||[],preferredDrawingId:pack?.preferredDrawingId};
   if(!alive()||run!==viewRun)return;
   drawings=result.items;
   selectOptions(f.drawing,drawings,preferredDrawing||result.preferredDrawingId,'Chọn bản vẽ');
   if(!drawings.length){sayIf(navigator.onLine?'Chưa có bản vẽ chứa lỗi được giao cho '+selected.contractor+'.':'Công trình chưa có bản đã tải trên máy.');updateControls();return;}
   await loadDrawing(jump,f.drawing.value===preferredDrawing?preferredPage:undefined);
  }catch(error){fail(error,run);}
 }
 async function refresh({items,projectId,drawingId,jump=null,preferredPage}={}){
  const prev=prefer(),selectedProject=projectId||scope().projectId||prev.projectId;
  const selectedDrawing=drawingId|| (selectedProject===prev.projectId?prev.drawingId:'');
  clearDrawing();const run=viewRun;mediaCache.clear();
  drawings=[];selectOptions(f.drawing,[],'','Chọn bản vẽ');
  sayIf('Đang kiểm tra quyền nhà thầu…');controller=new AbortController();
  try{
   const saved=await store.list().catch(()=>[]);
   if(!alive()||run!==viewRun)return;
   packs.clear();for(const pack of saved)packs.set(pack.projectId,pack);
   const result=items??(navigator.onLine?(await api('contractorProjects',{},controller.signal)).items:preparedRows());
   if(!alive()||run!==viewRun)return;
   if(navigator.onLine)for(const pack of saved){
    if(!sameContractorScope(pack.profile,result.find(p=>p.id===pack.projectId)))await forgetProject(pack.projectId);
   }
   await readQueue().catch(()=>{queued=[];});
   if(!alive()||run!==viewRun)return;
   projects=result;
   selectOptions(f.project,projects,jump?.projectId||selectedProject,'Chọn công trình');
   updateControls();
   if(!projects.length){onEmpty(navigator.onLine?'':'Chưa có công trình đã tải trên máy hoặc quyền ngoại tuyến đã hết hạn.');return;}
   void syncPush();
   const keep=f.project.value===selectedProject;
   await loadProject(jump?.drawingId||(keep?selectedDrawing:''),jump,preferredPage??(keep&&selectedDrawing===prev.drawingId?prev.page:undefined));
  }catch(error){fail(error,run);}
 }

 function localMedia(ctx,pin){
  const key=keyFor(ctx,pin),cached=getMediaLRU(mediaCache,key);
  const stored=storedDrawing?.pins.find(p=>p.id===pin.id&&p.version===pin.version);
  return cached||(stored?storedDrawing.media[pin.id]:null)||{};
 }
 async function mediaFor(ctx,pin){
  if(!allowed())throw Error('offline_grant_invalid');
  let media=localMedia(ctx,pin);
  if(!completePhotoPair(pin,media)&&!navigator.onLine){
   const pack=packFor(profile()),run=viewRun;
   const saved=pack&&await store.loadDrawing(pack,ctx.drawingId);
   if(!allowed()||run!==viewRun)throw Error('offline_grant_invalid');
   if(saved){storedDrawing=saved;media=localMedia(ctx,pin);}
  }
  if(!completePhotoPair(pin,media)){
   if(!navigator.onLine)throw Error('Ảnh ghim này chưa được tải về máy.');
   const response=await contractorDetail(api,ctx,pin,controller?.signal);
   media=response.media;
   if(!allowed()||scope().projectId!==ctx.projectId||scope().drawingId!==ctx.drawingId)throw Error('offline_grant_invalid');
   putMediaLRU(mediaCache,keyFor(ctx,pin),media);
  }
  return media;
 }
 function showPhotos(media){
  for(const key of ['before','after']){
   if(validPhoto(media[key])){f[key].src=media[key];f[key].hidden=false;}
   else{f[key].removeAttribute('src');f[key].hidden=true;}
  }
 }
 async function openIssue(pin,fromPage=false){
  if(!allowed()||!pins.some(item=>item.id===pin.id&&item.version===pin.version))return;
  closeDetail();
  const request=detailRun,run=viewRun,ctx=scope();
  if(!fromPage&&doc&&pin.page!==page)await renderPage(pin.page,run);
  if(!allowed()||run!==viewRun||request!==detailRun)return;
  const local=photoOp(pin);
  selection={...ctx,pinId:pin.id,version:pin.version,contractor:pin.contractor,replace:!!local?.blocked};
  f.title.textContent='Ghim '+pinLabel(pin)+' · Trang '+pin.page;
  f.description.textContent=pin.description;
  f.meta.textContent=[pin.contractor,stateLabels[pin.state],pin.deadline?'Hạn: '+pin.deadline:''].filter(Boolean).join(' · ');
  f.submitPanel.hidden=pin.state==='closed'||!!(local&&!local.blocked);
  f.submit.disabled=true;
  f.detailStatus.textContent=local?(local.blocked?'Ảnh đang chờ cần đối chiếu. Có thể chọn ảnh khác để thay thế.':'Ảnh đã lưu trên máy, chờ đồng bộ.'):'';
  showPhotos({...localMedia(ctx,pin),...(local?{after:local.after}:{})});
  if(!completePhotoPair(pin,localMedia(ctx,pin))&&!local)f.detailStatus.textContent='Đang tải ảnh…';
  f.detail.showModal();
  try{
   const media=await mediaFor(ctx,pin);
   if(!allowed()||run!==viewRun||request!==detailRun)return;
   showPhotos({...media,...(local?{after:local.after}:{})});
   if(!local)f.detailStatus.textContent='';
  }catch(error){
   if(!alive()||run!==viewRun||request!==detailRun)return;
   if(accessError(error)){fail(error,run);return;}
   f.detailStatus.textContent=contractorError(error);
  }
 }
 function choosePhoto(input){
  const file=input.files?.[0];
  if(!file||!selection)return;
  if(selectedURL)URL.revokeObjectURL(selectedURL);
  selectedURL=URL.createObjectURL(file);selectedFile=file;
  f.selectedPhoto.src=selectedURL;f.selectedPhoto.hidden=false;f.submit.disabled=false;
 }
 async function savePhoto(){
  const draft=selection,file=selectedFile,run=viewRun;
  if(!draft||!file||f.submit.disabled||!allowed())return;
  f.submit.disabled=true;
  try{
   const after=await compressPhoto(file);
   if(!allowed()||run!==viewRun||draft!==selection||file!==selectedFile)return;
   if(draft.replace&&!confirm('Thay ảnh đang chờ đối chiếu bằng ảnh vừa chọn?'))return;
   await store.enqueue({...draft,after,operationId:crypto.randomUUID()},{replace:draft.replace});
   await readQueue();
   if(!alive()||run!==viewRun||draft!==selection)return;
   closeDetail();renderList();sayIf('Đã lưu ảnh cải thiện trên máy · chờ đồng bộ.');
   if(auto.mode(uid)==='auto'&&navigator.onLine)void synchronize();
  }catch(error){if(run===viewRun&&draft===selection)f.detailStatus.textContent=contractorError(error);}
  finally{if(draft===selection)f.submit.disabled=!selectedFile;}
 }
 async function prepare(p,check,signal){
  const previous=packFor(p);
  const pack=await prepareContractorProject({profile:p,store,previous,api,prepareShell,alive:check,signal,progress:sayIf});
  if(check()){
   packs.set(p.id,pack);
   const run=viewRun,ctx=scope();
   if(ctx.projectId===p.id&&ctx.drawingId){
    const saved=await store.loadDrawing(pack,ctx.drawingId);
    if(check()&&run===viewRun)storedDrawing=saved;
   }
  }
  return pack;
 }
 async function prepareOffline(){
  const p=profile();if(!p||job||!navigator.onLine)return;
  const current=job=new AbortController();
  const check=()=>alive()&&job===current&&!current.signal.aborted;
  preparing=true;updateControls();
  try{
   const pack=await prepare(p,check,current.signal);
   if(check())sayIf('Đã lưu '+pack.drawings.length+' bản vẽ và ảnh lỗi được giao.');
  }catch(error){if(check())fail(error);}
  finally{if(job===current){job=null;preparing=false;updateControls();}}
 }
 async function synchronize(){
  if(job||!navigator.onLine||!alive())return;
  const ctx=scope(),p=profile(),saved=prefer();
  const previousPage=doc?page:saved.projectId===ctx.projectId&&saved.drawingId===ctx.drawingId?saved.page:undefined;
  const current=job=new AbortController(),{signal}=current;
  const check=()=>alive()&&job===current&&!signal.aborted;
  updateControls();
  try{
   const result=await api('contractorProjects',{},signal);
   if(!check())return;
   const newest=result.items.find(item=>item.id===p?.id);
   if(!sameContractorScope(p,newest)){
    if(p)await forgetProject(p.id);
    if(check())await refresh({items:result.items,projectId:ctx.projectId});
    return;
   }
   await readQueue();
   if(!check())return;
   const {sent,blocked}=await sendContractorPhotos({profile:newest,items:queued,store,api,alive:check,signal,progress:sayIf});
   if(!check())return;
   let warning='';
   if(packFor(newest)){
    try{await prepare(newest,check,signal);}
    catch(error){if(accessError(error))throw error;warning=' · Chưa làm mới được bản ngoại tuyến';}
   }
   if(!check())return;
   await refresh({items:result.items,projectId:ctx.projectId,drawingId:ctx.drawingId,preferredPage:previousPage});
   if(check())sayIf((sent?'Đã gửi '+sent+' ảnh. Chờ kỹ sư nghiệm thu.':'Đã tải cập nhật của công trình.')+(blocked?' '+blocked+' ảnh cần đối chiếu.':'')+warning);
  }catch(error){if(check()){await readQueue().catch(()=>{});fail(error);}}
  finally{if(job===current){job=null;updateControls();}}
 }

 function openReport(){
  if(!allowed()||!pins.length)return;
  closeReport();
  f.reportContext.textContent=profile().name+' · '+drawing().name;
  const improved=visible().filter(pin=>pin.hasAfter||photoOp(pin));
  const options=improved.length?improved:visible();
  for(const pin of options){
   const label=document.createElement('label'),box=document.createElement('input');
   box.type='checkbox';box.value=pin.id;box.checked=f.reportRows.children.length<30;
   label.append(box,document.createTextNode('Ghim '+pinLabel(pin)+' · '+pin.description));f.reportRows.append(label);
  }
  f.reportStatus.textContent='Chọn tối đa 30 ghim mỗi báo cáo.';
  f.report.showModal();
 }
 async function exportReport(format){
  if(!allowed()||!f.report.open||f.exportPdf.disabled)return;
  const ids=new Set([...f.reportRows.querySelectorAll('input:checked')].map(item=>item.value));
  if(!ids.size||ids.size>30){f.reportStatus.textContent='Chọn từ 1 đến 30 ghim.';return;}
  const run=++reportRun,screen=viewRun,ctx=scope(),p=profile(),row=drawing(),current=doc;
  const active=()=>allowed()&&screen===viewRun&&run===reportRun&&f.report.open;
  const chosen=pins.filter(pin=>ids.has(pin.id));
  const pending=new Map(chosen.map(pin=>[pin.id,photoOp(pin)]));
  const snapshot=chosen.map(pin=>({pin:{...pin,reportNo:pinLabel(pin),pending:!!pending.get(pin.id)}}));
  f.exportPdf.disabled=f.exportImages.disabled=true;
  let previewCanvas,previewPage;
  const progress=message=>{if(active())f.reportStatus.textContent=message;};
  try{
   const report=await import('/internal_report.js?v=10341');
   const result=await report.buildReport({
    meta:{project:p.name,drawing:row.name,at:new Date().toISOString(),improvementReport:true},
    items:snapshot,author:p.memberName,alive:active,progress,format,
    detail:async pin=>({pin,media:{...await mediaFor(ctx,pin),...(pending.get(pin.id)?{after:pending.get(pin.id).after}:{})}}),
    planFor:async number=>{
     if(!current||!active())return null;
     if(previewCanvas&&previewPage===number)return previewCanvas;
     if(previewCanvas)previewCanvas.width=previewCanvas.height=0;
     const {canvas,render}=await raster(current,number,1100);
     previewCanvas=canvas;previewPage=number;
     await render.promise;
     if(!active()){canvas.width=canvas.height=0;throw Error('Đã hủy báo cáo.');}
     return canvas;
    },
   });
   if(active()){
    download.show(result.blob,'SiteCam_Bao_cao_cai_thien.'+result.ext);
    progress('Đã xuất báo cáo.');
   }
  }catch(error){progress(contractorError(error));}
  finally{if(previewCanvas)previewCanvas.width=previewCanvas.height=0;f.exportPdf.disabled=f.exportImages.disabled=false;}
 }

 f.project.onchange=()=>void loadProject();
 f.drawing.onchange=()=>void loadDrawing();
 f.refresh.onclick=synchronize;
 f.prepare.onclick=prepareOffline;
 f.stopPrepare.onclick=()=>{job?.abort();sayIf('Đã dừng tải. Bản ngoại tuyến đã lưu trước đó vẫn dùng được.');};
 f.auto.onchange=action(()=>{try{auto.setMode(uid,f.auto.checked?'auto':'manual');}finally{updateControls();}if(f.auto.checked&&navigator.onLine)void synchronize();});
 f.filter.onchange=renderList;
 function updatePanelButtons(){
  for(const btn of [f.notify,f.issuesToggle])btn.setAttribute('aria-expanded',String(f.issues.open));
 }
 f.issuesToggle.onclick=()=>{
  if(f.issues.open&&f.filter.value==='needs'){f.issues.open=false;return;}
  f.filter.value='needs';renderList();f.issues.open=true;f.issues.scrollTop=0;
 };
 f.notify.onclick=()=>{
  f.issues.open=true;f.issues.scrollTop=0;
  f.pushStatus.focus({preventScroll:true});
 };
 f.issues.ontoggle=updatePanelButtons;
 f.count.ontouchstart=event=>{summaryTouch=event.touches.length===1?event.touches[0].clientY:null;};
 f.count.ontouchend=event=>{
  if(summaryTouch===null)return;
  const delta=event.changedTouches[0].clientY-summaryTouch;summaryTouch=null;
  if(Math.abs(delta)<28)return;
  event.preventDefault();f.issues.open=delta<0;
 };
 f.count.ontouchcancel=()=>{summaryTouch=null;};
 f.close.onclick=closeDetail;f.detail.oncancel=event=>{event.preventDefault();closeDetail();};
 f.photo.onchange=()=>choosePhoto(f.photo);f.camera.onchange=()=>choosePhoto(f.camera);
 f.galleryOpen.onclick=()=>f.photo.click();f.cameraOpen.onclick=()=>f.camera.click();f.submit.onclick=savePhoto;
 f.prev.onclick=action(()=>renderPage(page-1));f.next.onclick=action(()=>renderPage(page+1));
 f.expand.onclick=()=>{f.expand.setAttribute('aria-pressed',String(root.classList.toggle('contractor-full')));};
 f.reportOpen.onclick=openReport;f.reportClose.onclick=closeReport;
 f.report.oncancel=event=>{event.preventDefault();closeReport();};
 f.exportPdf.onclick=()=>exportReport('pdf');f.exportImages.onclick=()=>exportReport('png');
 const disablePush=async()=>{await pushTask?.catch(()=>{});await Push.disable({app,api,uid});};
 f.pushOn.onclick=action(()=>{Push.setWanted(uid,true);return syncPush(true);});
 f.pushOff.onclick=async()=>{
  if(pushStopping)return;
  pushStopping=true;updatePushControls();
  try{Push.setWanted(uid,false);await disablePush();pushAttached=pushError='';}
  catch(error){pushError=contractorError(error);}
  finally{pushStopping=false;if(alive())updatePushControls();}
 };
 async function handleOffline(){
  job?.abort();
  if(alive()&&packFor(profile())&&drawing()&&(doc||!drawing().viewPdf)){
   updateControls();sayIf('Ngoại tuyến · Chạm ghim để xem lỗi hoặc lưu ảnh cải thiện.');return;
  }
  const last=scope();
  await refresh({projectId:last.projectId,drawingId:last.drawingId,preferredPage:page});
 }
 function handleOnline(){
  void syncPush();
  if(f.detail.open||f.report.open){updateControls();sayIf('Đã có mạng. Bấm Đồng bộ để gửi ảnh đã lưu.');return;}
  if(auto.mode(uid)==='auto')void synchronize();
  else if(!job)void refresh();
 }
 document.addEventListener('visibilitychange',checkAccess);
 window.addEventListener('offline',handleOffline);
 window.addEventListener('online',handleOnline);
 const automaticCheck=setInterval(()=>{if(auto.mode(uid)==='auto')void checkAccess();},30000);
 async function checkAccess(){
  const before=profile(),run=viewRun;
  if(document.hidden||!before||verifying||!alive()||!navigator.onLine||job)return;
  void syncPush();
  verifying=true;
  try{
   const result=await api('contractorProjects');
   if(!alive()||run!==viewRun)return;
   const current=result.items.find(p=>p.id===before.id);
   if(!sameContractorScope(before,current)){
    await forgetProject(before.id);
    await refresh({items:result.items,projectId:before.id});
   }else if(auto.mode(uid)==='auto'&&!f.detail.open&&!f.report.open){
    await readQueue();
    if(!alive()||run!==viewRun||job)return;
    if(queued.some(op=>op.projectId===before.id&&op.contractor===before.contractor&&!op.blocked)){void synchronize();return;}
    if(drawing()){
     const latest=assignedPins(await api('contractorPins',scope(),controller?.signal),before);
     if(alive()&&run===viewRun&&navigator.onLine&&(latest.length!==pins.length||latest.some((pin,i)=>pin.id!==pins[i]?.id||pin.version!==pins[i]?.version))){
      pins=latest;renderList();
     }
    }
   }
  }catch(error){if(accessError(error))fail(error,run);}
  finally{verifying=false;}
 }
 return {refresh,disablePush,destroy(){
  mounted=false;job?.abort();clearDrawing();clearTimeout(expiryTimer);clearInterval(automaticCheck);gestures.destroy();projects=[];drawings=[];queued=[];mediaCache.clear();
  root.classList.remove('contractor-full');f.expand.setAttribute('aria-pressed','false');
  f.issues.open=false;f.filter.value='all';
  selectOptions(f.project,[],'','Chọn công trình');selectOptions(f.drawing,[],'','Chọn bản vẽ');
  document.removeEventListener('visibilitychange',checkAccess);
  window.removeEventListener('offline',handleOffline);
  window.removeEventListener('online',handleOnline);
 }};
}
