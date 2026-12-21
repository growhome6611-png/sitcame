import * as Push from './contractor_push_client.js?v=10340';
import {combinePdfSignals,readPdfChunks} from './internal_perf.mjs?v=10308';
import {pinLifecycle} from './internal_pin_style.mjs?v=10334';
import {readApiResponse} from './internal_api_response.mjs?v=91010';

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
 invalid_photo:'Ảnh cải thiện chưa hợp lệ.'
};
const lostAccess=new Set(['portal_forbidden','member_required','invalid_login','login_required','member_blocked']);
const pinLabel=p=>p.code||p.id.slice(0,8);
export const contractorError=error=>errors[error.message]||error.message;
export const contractorJump=Push.parseLink;

export async function createContractorConnection(config){
 // Use the existing named Firebase app so previously activated devices keep their UID.
 const base='https://www.gstatic.com/firebasejs/11.10.0/';
 const [M,A]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js')]);
 const app=M.getApps().find(app=>app.name==='sitecam-contractor')||M.initializeApp(config,'sitecam-contractor');
 const auth=A.getAuth(app);
 await A.setPersistence(auth,A.browserLocalPersistence);
 await auth.authStateReady();
 return {app,async connect(create=false){
  if(!auth.currentUser&&create)await A.signInAnonymously(auth);
  const current=auth.currentUser;
  if(!current?.isAnonymous)return null;
  return {uid:current.uid,app,signOut:()=>A.signOut(auth),async api(op,fields={},signal){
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

export function mountContractor({root,api,app,uid,vapidKey,say,showProfile,onEmpty}){
 const f=Object.fromEntries([...root.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el]));
 let projects=[],drawings=[],pins=[],selection=null,operation=null;
 let controller,viewRun=0,detailRun=0,alive=true,task,doc,renderTask,page=1,zoom=1;
 let verifying=false;
 const showStatus=msg=>{if(alive)say(msg);};
 const scope=()=>({projectId:f.project.value,drawingId:f.drawing.value});
 const visible=()=>pins.filter(p=>f.filter.value==='all'||p.state===f.filter.value);
 const profile=()=>projects.find(p=>p.id===f.project.value);
 const drawing=()=>drawings.find(d=>d.id===f.drawing.value);

 function closeDetail(){
  detailRun++;
  selection=null;operation=null;
  if(f.detail.open)f.detail.close();
  f.photo.value='';f.detailStatus.textContent='';
  for(const el of [f.before,f.after]){el.hidden=true;el.removeAttribute('src');}
 }
 function clearDrawing(){
  viewRun++;controller?.abort();controller=null;
  renderTask?.cancel();renderTask=null;
  if(task)void task.destroy().catch(()=>{});
  task=null;doc=null;page=1;zoom=1;f.pdf.hidden=true;
  f.marks.replaceChildren();f.canvas.width=f.canvas.height=0;
  f.scroll.scrollTop=f.scroll.scrollLeft=0;
  f.paper.style.removeProperty('width');
  pins=[];f.rows.replaceChildren();f.count.textContent='Lỗi được giao / 整改问题';
  closeDetail();
 }
 function selectOptions(el,items,choice,placeholder){
  el.replaceChildren(new Option(placeholder,''));
  for(const item of items)el.add(new Option(item.name,item.id));
  el.value=items.some(item=>item.id===choice)?choice:items[0]?.id||'';
  el.disabled=!items.length;
 }
 function updatePush(){
  const saved=Push.stored(),enabled=saved?.uid===uid&&saved.expiresAt>Date.now()&&globalThis.Notification?.permission==='granted';
  f.pushOn.hidden=!!enabled;
  f.pushOn.disabled=!vapidKey||!projects.length;
  f.pushOff.hidden=!enabled;
 }
 function fail(error,run=viewRun){
  if(!alive||run!==viewRun||error.name==='AbortError')return;
  if(lostAccess.has(error.message)){
   clearDrawing();drawings=[];selectOptions(f.drawing,[],'','Chọn bản vẽ');
  }
  showStatus(contractorError(error));
 }
 function action(fn){return async()=>{const run=viewRun;try{await fn();}catch(error){fail(error,run);}};}

 function renderMarks(){
  f.marks.replaceChildren();
  if(!doc)return;
  for(const p of visible()){
   if(p.page!==page||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
   const button=document.createElement('button');
   button.type='button';button.className='contractor-mark';button.dataset.pinId=p.id;
   button.dataset.lifecycle=pinLifecycle(p);button.dataset.issueType=p.issueType||'';
   button.style.left=(p.x*100)+'%';button.style.top=(p.y*100)+'%';
   button.textContent=pinLabel(p);button.setAttribute('aria-label','Ghim '+pinLabel(p)+' · '+p.description);
   button.onclick=action(()=>openIssue(p,true));
   f.marks.append(button);
  }
 }
 function renderList(){
  const issues=visible();
  f.count.textContent='Lỗi được giao / 整改问题 ('+issues.length+')';
  f.rows.replaceChildren();
  for(const pin of issues){
   const button=document.createElement('button');
   button.type='button';button.className='contractor-issue';
   const heading=document.createElement('strong');
   heading.textContent='Ghim '+pinLabel(pin)+' · Trang '+pin.page+' · '+(stateLabels[pin.state]||'');
   const note=document.createElement('span');note.textContent=pin.description;
   button.append(heading,note);button.onclick=action(()=>openIssue(pin));f.rows.append(button);
  }
  if(!issues.length)f.rows.textContent='Không có lỗi phù hợp.';
  renderMarks();
 }
 function updateZoom(){
  f.paper.style.width=(100*zoom)+'%';
  f.zoomOut.disabled=zoom<=1;f.zoomIn.disabled=zoom>=3;
 }
 async function renderPage(number,run=viewRun){
  const current=doc;
  if(!current||number<1||number>current.numPages)return;
  const pdfPage=await current.getPage(number);
  if(!alive||run!==viewRun||current!==doc)return;
  const natural=pdfPage.getViewport({scale:1});
  const viewport=pdfPage.getViewport({scale:Math.min(2,2000/Math.max(natural.width,natural.height))});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  const render=pdfPage.render({canvasContext:canvas.getContext('2d'),viewport});
  renderTask?.cancel();renderTask=render;
  f.prev.disabled=f.next.disabled=true;
  try{await render.promise;}
  catch(error){if(error.name==='RenderingCancelledException'||run!==viewRun)return;throw error;}
  finally{if(renderTask===render)renderTask=null;}
  if(!alive||run!==viewRun||current!==doc||renderTask)return;
  const target=f.canvas;target.width=canvas.width;target.height=canvas.height;
  target.getContext('2d').drawImage(canvas,0,0);canvas.width=canvas.height=0;
  page=number;f.page.textContent=page+'/'+doc.numPages;
  f.prev.disabled=page<=1;f.next.disabled=page>=doc.numPages;
  f.pdf.hidden=false;updateZoom();renderMarks();
 }
 async function loadPdf(row,initialPage,ctx,run,signal){
  const current=()=>alive&&run===viewRun&&!signal.aborted;
  const lib=await import('/sitecam-pdf.mjs?v=6231');
  if(!current())return;
  const data=await readPdfChunks({size:row.size,signal,alive:current,fetchChunk:(offset,chunkSignal)=>api('contractorDrawingChunk',{...ctx,offset},chunkSignal),
   progress:(n,total)=>{if(current())showStatus('Đang tải bản vẽ '+Math.round(n/total*100)+'%…');}});
  if(!current())return;
  lib.GlobalWorkerOptions.workerSrc='/sitecam-pdf-worker.mjs?v=6231';
  const loading=lib.getDocument({data,isEvalSupported:false,disableFontFace:false});
  task=loading;
  const loaded=await loading.promise;
  if(!current())return;
  doc=loaded;
  await renderPage(Math.min(doc.numPages,Math.max(1,initialPage)),run);
 }
 async function loadDrawing(jump){
  clearDrawing();const run=viewRun;
  const row=drawing(),ctx=scope();
  if(!row)return;
  controller=new AbortController();const {signal}=controller;
  const current=()=>alive&&run===viewRun;
  showStatus('Đang tải lỗi được giao…');
  try{
   const result=await api('contractorPins',ctx,signal);
   if(!current())return;
   pins=result.items.sort((a,b)=>a.page-b.page||String(a.createdAt||'').localeCompare(String(b.createdAt||''))||a.id.localeCompare(b.id));
   const highlighted=jump?.drawingId===ctx.drawingId?pins.find(pin=>pin.id===jump.id):null;
   f.issues.open=!row.viewPdf;
   renderList();
   if(!row.viewPdf)showStatus('Mã này có quyền xem lỗi được giao. Liên hệ quản trị viên để được cấp quyền xem PDF.');
   else{
    showStatus('Đang tải bản vẽ…');
    const first=highlighted||pins.find(pin=>pin.state!=='closed')||pins[0];
    try{await loadPdf(row,first?.page||1,ctx,run,signal);}
    catch(error){
     if(!current()||lostAccess.has(error.message)||error.message==='not_found')throw error;
     f.issues.open=true;
     showStatus('Chưa tải được PDF. Bạn vẫn có thể mở lỗi trong danh sách. Bấm Tải lại để thử lại.');
     if(highlighted)await openIssue(highlighted);
     return;
    }
    if(!current())return;
    showStatus(pins.length?'Chạm ghim để xem lỗi và gửi ảnh cải thiện.':'Bản vẽ này chưa có lỗi được giao cho nhà thầu của bạn.');
   }
   if(highlighted&&current())await openIssue(highlighted,true);
  }catch(error){fail(error,run);}
 }
 async function loadProject(preferredDrawing='',jump=null){
  clearDrawing();const run=viewRun;
  drawings=[];selectOptions(f.drawing,[],'','Chọn bản vẽ');
  const selected=profile();if(!selected)return;
  showProfile([selected.memberName,selected.title||'Nhà thầu',selected.contractor,selected.category].filter(Boolean).join(' · '));
  showStatus('Đang tải danh mục bản vẽ…');
  controller=new AbortController();
  try{
   const result=await api('contractorDrawings',{projectId:selected.id,preferAssigned:!preferredDrawing},controller.signal);
   if(!alive||run!==viewRun)return;
   drawings=result.items;
   selectOptions(f.drawing,drawings,preferredDrawing||result.preferredDrawingId,'Chọn bản vẽ');
   if(!drawings.length){showStatus('Chưa có bản vẽ chứa lỗi được giao cho '+selected.contractor+'. Hãy kiểm tra nhà thầu được gán trên ghim.');return;}
   await loadDrawing(jump);
  }catch(error){fail(error,run);}
 }
 async function refresh({items,projectId=f.project.value,drawingId=f.drawing.value,jump=null}={}){
  clearDrawing();const run=viewRun;
  drawings=[];selectOptions(f.drawing,[],'','Chọn bản vẽ');
  showStatus('Đang kiểm tra quyền nhà thầu…');
  controller=new AbortController();
  try{
   const result=items??(await api('contractorProjects',{},controller.signal)).items;
   if(!alive||run!==viewRun)return;
   projects=result;updatePush();
   selectOptions(f.project,projects,jump?.projectId||projectId,'Chọn công trình');
   if(!projects.length){onEmpty();return;}
   await loadProject(jump?.drawingId||drawingId,jump);
  }catch(error){fail(error,run);}
 }
 async function openIssue(pin,fromPage=false){
  closeDetail();
  const request=detailRun,run=viewRun,ctx=scope();
  if(!fromPage&&doc&&pin.page!==page)await renderPage(pin.page,run);
  if(!alive||run!==viewRun||request!==detailRun)return;
  f.title.textContent='Ghim '+pinLabel(pin)+' · Trang '+pin.page;
  f.description.textContent='';f.meta.textContent='';f.submitPanel.hidden=true;
  f.detailStatus.textContent='Đang tải ảnh và nội dung lỗi…';f.detail.showModal();
  try{
   const result=await api('contractorDetail',{...ctx,pinId:pin.id},controller?.signal);
   if(!alive||run!==viewRun||request!==detailRun)return;
   const issue=result.pin;
   selection={...ctx,pinId:issue.id,version:issue.version};
   f.description.textContent=issue.description;
   f.meta.textContent=[issue.contractor,stateLabels[issue.state],issue.deadline?'Hạn: '+issue.deadline:''].filter(Boolean).join(' · ');
   for(const key of ['before','after']){
    const src=result.media[key];
    if(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src||'')){f[key].src=src;f[key].hidden=false;}
   }
   f.submitPanel.hidden=issue.state==='closed';
   f.detailStatus.textContent='';
  }catch(error){
   if(!alive||run!==viewRun||request!==detailRun)return;
   if(lostAccess.has(error.message)){fail(error,run);return;}
   f.detailStatus.textContent=contractorError(error);
  }
 }
 async function submitPhoto(){
  const draft=selection,run=viewRun;
  if(!draft||f.submit.disabled)return;
  f.submit.disabled=true;
  try{
   if(!operation){
    const after=await compressPhoto(f.photo.files[0]);
    if(draft!==selection||run!==viewRun||!alive)return;
    operation={after,operationId:crypto.randomUUID()};
   }
   if(!confirm('Gửi ảnh cải thiện để kỹ sư kiểm tra?'))return;
   await api('contractorSubmit',{...draft,...operation},controller?.signal);
   if(!alive||run!==viewRun||draft!==selection)return;
   const previousPage=page;
   closeDetail();
   const result=await api('contractorPins',scope(),controller?.signal);
   if(!alive||run!==viewRun)return;
   pins=result.items;page=previousPage;renderList();showStatus('Đã gửi ảnh. Chờ kỹ sư nghiệm thu.');
  }catch(error){
   if(!alive||run!==viewRun||draft!==selection)return;
   if(lostAccess.has(error.message))fail(error,run);
   else f.detailStatus.textContent=contractorError(error);
  }finally{f.submit.disabled=false;}
 }

 f.project.onchange=()=>void loadProject();
 f.drawing.onchange=()=>void loadDrawing();
 f.refresh.onclick=()=>void refresh();
 f.filter.onchange=renderList;
 f.close.onclick=closeDetail;
 f.detail.oncancel=event=>{event.preventDefault();closeDetail();};
 f.photo.onchange=()=>{operation=null;};
 f.submit.onclick=submitPhoto;
 f.prev.onclick=action(()=>renderPage(page-1));f.next.onclick=action(()=>renderPage(page+1));
 f.zoomOut.onclick=()=>{zoom=Math.max(1,zoom-.5);updateZoom();};
 f.zoomIn.onclick=()=>{zoom=Math.min(3,zoom+.5);updateZoom();};
 const disablePush=()=>Push.disable({app,api,uid});
 f.pushOn.onclick=action(async()=>{await Push.enable({app,api,uid,vapidKey,projects:projects.map(p=>p.id),alive:()=>alive});updatePush();showStatus('Đã bật thông báo.');});
 f.pushOff.onclick=action(async()=>{await disablePush();updatePush();showStatus('Đã tắt thông báo.');});
 document.addEventListener('visibilitychange',checkAccess);
 async function checkAccess(){
  const before=profile(),run=viewRun;
  if(document.hidden||!before||verifying||!alive||!navigator.onLine)return;
  verifying=true;
  try{
   const result=await api('contractorProjects');
   if(!alive||run!==viewRun)return;
   const current=result.items.find(p=>p.id===before.id);
   if(!current||current.contractor!==before.contractor||current.fullDrawings!==before.fullDrawings){
    clearDrawing();
    await refresh({items:result.items,projectId:before.id,drawingId:''});
   }
  }catch(error){if(lostAccess.has(error.message))fail(error,run);}
  finally{verifying=false;}
 }
 Push.resume({app,uid,alive:()=>alive}).catch(()=>{});
 return {refresh,disablePush,destroy(){
  alive=false;clearDrawing();projects=[];drawings=[];
  selectOptions(f.project,[],'','Chọn công trình');selectOptions(f.drawing,[],'','Chọn bản vẽ');
  document.removeEventListener('visibilitychange',checkAccess);
 }};
}
