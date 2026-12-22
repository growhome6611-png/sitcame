import {createPreviewCache,previewSize,adjacentPages} from '/internal_preview_cache.mjs?v=10302';
import {createEditorScratch} from '/internal_editor_scratch.mjs';
import {createDraftPhotos} from '/internal_editor_photos.mjs';
const editorPhotos=createDraftPhotos();let photoScratchChain=Promise.resolve();
function enqueuePhotoScratch(fn){const job=photoScratchChain.then(fn);photoScratchChain=job.catch(()=>{});return job;}
import {queueHealth,queueMessage,temporaryDownload} from '/internal_reliability.mjs?v=10000';
import {readPdfChunks,readPdfChunkResponse,putMediaLRU,getMediaLRU,detailRegion,normalizeQuality,qualityProfile,nextQuality,retryPdfError,pdfWorkerCount,combinePdfSignals,normalizeDrawingOrder,sortDrawings} from '/internal_perf.mjs?v=10308';
import {normalizeStyle,drawPin,pinLifecycle} from '/internal_pin_style.mjs?v=10334';
import {createClassicNote} from '/internal_classic_note.mjs?v=10337';
import {readApiResponse,startupMessage} from '/internal_api_response.mjs?v=91010';
let historyCursor=null,historyRun=0;
import * as Assignment from '/internal_assignment.mjs?v=91010';
import * as Mg from '/internal_management.mjs?v=91010';
import * as Offline from '/internal_offline.js?v=10336';
import {createSyncPolicy,createSyncRunner} from '/internal_sync_mode.mjs?v=10329';
import {createReportPreferences} from '/internal_report_preferences.mjs?v=10330';
import {summarizeOfflineReadiness,inspectStoredOfflineGrant} from '/internal_offline_readiness.mjs?v=10331';
import {runProjectPreparation,projectDrawingSignature,projectPageSignature,summarizeProjectInventory} from '/internal_offline_project.mjs?v=10333';
import {createProjectFreshness,PROJECT_FRESHNESS_PREFIX} from '/internal_offline_freshness.mjs?v=10333';
import {createReportSnapshot,resolveReportDetail} from '/internal_report_snapshot.mjs?v=10336';
import {normalizeReportLegacy} from '/internal_offline_photo_cache.mjs?v=10332';
const reportPreferences=createReportPreferences();
const projectFreshness=createProjectFreshness();
import * as Push from '/internal_push_client.js?v=10342';
import {mountNotifications,LIMIT as NOTICE_LIMIT} from '/internal_notifications.js?v=10329';
import {thumbnail} from './company_bridge.js?v=91010';
const $=id=>document.getElementById(id),say=t=>$('notice').textContent=t,uid=()=>crypto.randomUUID();
const verifiedPages=new Set();
// Confirmed page snapshots, session only. Never store photo bodies or pending edits.
let durablePinCache;
async function pinCache(){if(!durablePinCache){const m=await import('/internal_offline_pin_cache.mjs?v=10332');durablePinCache??=m.createPinCache();}return durablePinCache;}
const offlinePinPages=new Map();let offlinePinRun=0,offlinePinBytes=0;
function clearOfflinePinPages(){offlinePinRun++;offlinePinPages.clear();offlinePinBytes=0;}
function keepOfflinePinPage(key,rows){
  const bytes=JSON.stringify(rows).length*2,limit=4*1024*1024;
  const old=offlinePinPages.get(key);if(old){offlinePinBytes-=old.bytes;offlinePinPages.delete(key);}
  if(rows.length>200||bytes>limit)return false;
  while(offlinePinPages.size>=30||offlinePinBytes+bytes>limit){const k=offlinePinPages.keys().next().value;offlinePinBytes-=offlinePinPages.get(k).bytes;offlinePinPages.delete(k);}
  offlinePinPages.set(key,{rows,bytes,at:Date.now()});offlinePinBytes+=bytes;return true;
}
async function prepareOfflinePins(currentOnly=false){
  if(!pdf||!session||session.companyIdentity||!navigator.onLine)throw Error('Mở PDF và kết nối mạng bằng tài khoản hỗ trợ ngoại tuyến.');
  const p=project,d=drawing,selectedPage=page,e=epoch,l=loadEpoch,doc=pdf,u=session.uid,run=++offlinePinRun,status=$('offlinePinStatus');
  const alive=()=>run===offlinePinRun&&e===epoch&&l===loadEpoch&&p===project&&d===drawing&&selectedPage===page&&doc===pdf&&u===session?.uid;
  await api('projectAccess',{projectId:p});if(!alive())return;lastAccess={uid:u,p,at:Date.now()};
  const pages=currentOnly?[page]:[page,...Array.from({length:Math.min(doc.numPages,30)},(_,i)=>i+1).filter(n=>n!==page)].slice(0,30);
  let done=0,skipped=0,durable=0;
  for(const n of pages){
    if(!alive()||!navigator.onLine||!offlineAllowed(p))return;
    status.textContent='Đang chuẩn bị ghim '+(done+skipped+1)+'/'+pages.length+' trang…';
    const q=F.query(F.collection(db,'sitecamV8Projects',p,'drawings',d,'pins'),F.where('page','==',n),F.limit(201));
    const snapshotKey=JSON.stringify([p,d,n]),previous=offlinePinPages.get(snapshotKey);
    // Reuse only a recent server-confirmed snapshot from the live listener.
    const live=previous&&n===page&&!marksCache&&verifiedPages.has(snapshotKey)&&Date.now()-previous.at<30000;
    let rows;
    if(live)rows=previous.rows;
    else{
      const snap=await bootDeadline(F.getDocsFromServer(q),'Đọc ghim quá thời gian.',15000);
      if(!alive()||!offlineAllowed(p))return;
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||snap.size>200){skipped++;continue;}
      rows=snap.docs.map(x=>x.data()).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))||String(a.id).localeCompare(String(b.id)));
    }
    if(offlinePinPages.get(snapshotKey)!==previous&&offlinePinPages.has(snapshotKey))rows=offlinePinPages.get(snapshotKey).rows;
    if(keepOfflinePinPage(snapshotKey,rows)){
      done++;const record=offlinePinPages.get(snapshotKey);
      try{const cache=await pinCache();if(!alive()||!offlineAllowed(p))return;if(await bootDeadline(cache.save({uid:u,projectId:p,drawingId:d,page:n,rows,at:record.at}),'Kho ghim phản hồi quá lâu.',5000))durable++;}catch(err){console.warn('SiteCam pin cache:',err.message);}
    }else skipped++;
  }
  if(alive()){const retained=pages.filter(n=>offlinePinPages.has(JSON.stringify([p,d,n]))).length;status.textContent=retained+'/'+doc.numPages+' trang trong phiên · '+durable+' lượt ghi IndexedDB thành công (có thể loại trang cũ khi đầy) · '+skipped+' trang bỏ qua; không gồm ảnh gốc.';}
}

let saveAttempt=null,autoPhotoDraft=null;
let pendingRows=[],queueReady=false,queueRun=0,retryTimer=0,retryDelay=5000,saveBusy=false,lastAccess=null,marksCache=false,marksConfirmedAt=0,markSignature='',recoverBoot=null;
let pushApp,pushKey="",pushJump=Push.parseLink(location.search),pushBusy=false;
let auth,A,F,db,user,session,epoch=0,project='',drawing='',catalog=[],pdf=null,loading=null,renderTask=null,page=1,zoom=1,marks=[],draft=null,placing=false,stopProjects,stopDrawings,stopPins,stopMember,stopProject,loadEpoch=0,renderEpoch=0,flushing=false,renderBusy=false;
// Manual synchronization is the default. Local commits never require a server round trip.
const syncPolicy=createSyncPolicy();
let manualSyncBusy=false,manualSyncMessage='',lastManualSync=null,localCompactTimer=0,manualSyncPreparation=null;
const dataReaders=new Set();
function syncAutomatic(){return !!session&&syncPolicy.allowsBackground(session.uid);}
function syncLastKey(u){return 'sitecam_sync_last_v1:'+encodeURIComponent(u);}
function loadLastManualSync(){lastManualSync=null;try{const r=JSON.parse(localStorage.getItem(syncLastKey(session.uid)));if(Number.isFinite(r?.at))lastManualSync=r;}catch{}}
function renderManualSync(){
 const button=$('syncNow');if(!button)return;
 const count=session&&queueReady?pendingRows.length:0,busy=manualSyncBusy||flushing;
 button.disabled=!session||saveBusy||busy||offlineMutation||!navigator.onLine;
 button.setAttribute('aria-busy',busy?'true':'false');
 const label=(busy?'Đang đồng bộ…':'Đồng bộ')+(count?' · '+count+' mục chờ gửi':'');
 $('syncNowLabel').textContent=label;button.title=label;button.setAttribute('aria-label',label);
 $('syncPending').hidden=!count;$('syncPending').textContent=String(count);
 const automatic=syncAutomatic(),modeDisabled=!session||manualSyncBusy;
 $('syncAuto').checked=automatic;$('syncAuto').disabled=modeDisabled;
 $('syncAutoLabel').title=automatic?'Đồng bộ tự động đang bật':'Đồng bộ thủ công · tích để bật tự động';
 $('syncMode').value=automatic?'auto':'manual';$('syncMode').disabled=modeDisabled;
 $('syncModeHelp').textContent=syncAutomatic()?'Tự gửi hàng chờ và nhận cập nhật khi có mạng.':'Ảnh và ghi chú được lưu trên máy. Bấm Đồng bộ để gửi hàng chờ và nhận dữ liệu mới; các thiết bị khác chỉ thấy sau khi gửi thành công.';
 $('manualSyncStatus').textContent=!session?'Đăng nhập để đồng bộ.':manualSyncMessage||(!navigator.onLine?'Chưa có mạng · '+count+' mục chờ gửi.':!queueReady?'Đang kiểm tra dữ liệu trên máy.':syncAutomatic()?'Đồng bộ tự động · '+count+' mục chờ gửi.':'Lưu trên máy · '+count+' mục chờ gửi.');
 if(count>=Offline.LIMIT*.8&&!busy)$('manualSyncStatus').textContent+=' Hàng chờ '+count+'/'+Offline.LIMIT+' cập nhật; nên đồng bộ sớm để tiếp tục lưu.';
 $('syncLastTime').textContent=lastManualSync?'Lần đồng bộ hoàn tất: '+new Date(lastManualSync.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+(lastManualSync.projectName?' · '+lastManualSync.projectName:''):'Chưa có lần đồng bộ thủ công hoàn tất trên phiên thiết bị này.';
}
// Content readers use one server snapshot in manual mode. Small identity/access
// listeners remain active so revocation never depends on a bulk data refresh.
function watchData(ref,next,error,{document=false,kind='',security=false,initial=true}={}){
 let stopped=false,version=0,readGeneration=0,unsubscribe=null;
 const reader={kind,security,async read(signal){
  if(stopped||signal?.aborted)return {skipped:true};
  const request=version,read=++readGeneration;
  const current=()=>!stopped&&request===version&&read===readGeneration&&!signal?.aborted;
  try{
   const snapshot=await readServer(document?F.getDocFromServer(ref):F.getDocsFromServer(ref),signal);
   if(!current())return {skipped:true};
   await next(snapshot);return {updated:true};
  }catch(e){if(!current())return {skipped:true};throw e;}
 },restart(readOnce=true){
  version++;readGeneration++;unsubscribe?.();unsubscribe=null;
  if(stopped)return;
  if(security||syncAutomatic()){
   const request=version;unsubscribe=F.onSnapshot(ref,{includeMetadataChanges:true},s=>{if(!stopped&&request===version){if(!s.metadata?.fromCache)readGeneration++;next(s);}},e=>{if(!stopped&&request===version){readGeneration++;error(e);}});
  }else if(readOnce){const request=version;void reader.read().catch(e=>{if(!stopped&&request===version)error(e);});}
 }};
 dataReaders.add(reader);reader.restart(initial);
 return ()=>{stopped=true;version++;readGeneration++;unsubscribe?.();dataReaders.delete(reader);};
}
function readServer(promise,signal){
 if(signal?.aborted){Promise.resolve(promise).catch(()=>{});return Promise.reject(new DOMException('Aborted','AbortError'));}
 let abort;
 const cancelled=signal?new Promise((_,reject)=>{abort=()=>reject(new DOMException('Aborted','AbortError'));signal.addEventListener('abort',abort,{once:true});}):new Promise(()=>{});
 return bootDeadline(Promise.race([promise,cancelled]),'Đọc dữ liệu quá thời gian. Bấm Đồng bộ để thử lại.',15000).catch(e=>{if(e.message==='Đọc dữ liệu quá thời gian. Bấm Đồng bộ để thử lại.')e.name='TimeoutError';throw e;}).finally(()=>{if(abort)signal.removeEventListener('abort',abort);});
}
async function refreshReaders(kind,ctx){
 let updated=0,skipped=0;
 for(const r of [...dataReaders].filter(r=>r.kind===kind)){
  if(!ctx.isCurrent())return {updated,skipped,cancelled:true};
  const out=await r.read(ctx.signal);if(out.updated)updated++;else if(out.skipped)skipped++;
 }
 return {updated,skipped};
}
async function refreshManualData(ctx){
 let updated=0,failed=0,skipped=0;
 const capture=()=>({p:project,d:drawing,n:page,l:loadEpoch,doc:pdf});
 let view=capture();
 const sameView=()=>view.p===project&&view.d===drawing&&view.n===page&&view.l===loadEpoch&&view.doc===pdf;
 const moved=()=>({updated,failed,partial:true,scopeChanged:true});
 ctx.progress({message:'Đang kiểm tra quyền và danh sách công trình…'});
 if(session.multiProjectPilot===true&&session.role==='member'&&!session.companyIdentity){
  const r=await api('multiRefresh',{},ctx.signal);if(!ctx.isCurrent())return {updated,cancelled:true};
  if(r.multi)session.multiPersonId=r.personId;
  if(r.revoked&&joinedRows.some(x=>x.id===project&&x.multiPersonId))projectError(Error('project_forbidden'));
 }
 if(session.companyIdentity){const result=await api('companyCatalog',{},ctx.signal);if(!ctx.isCurrent())return {updated,cancelled:true};applyCompanyCatalog?.(result.items);updated++;}
 else {const r=await refreshReaders('projects',ctx);updated+=r.updated;skipped+=r.skipped;}
 if(!ctx.isCurrent())return {updated,cancelled:true};
 if(!sameView())return moved();
 const p=project;
 if(p){
  let grant;
  try{grant=await api('projectAccess',{projectId:p},ctx.signal);}
  catch(e){if(ctx.isCurrent()&&project===p&&['project_forbidden','not_found','member_blocked'].includes(e.message))projectError(e);throw e;}
  if(!ctx.isCurrent())return {updated,cancelled:true};
  if(!sameView())return moved();
  lastAccess={uid:session.uid,p,at:Date.now()};sharedDirectory=Assignment.directoryOf(grant.project);observePreparedDirectory(session.uid,p,sharedDirectory);deniedProjects.delete(p);refreshDirectoryOptions();roleUI();
  // Access errors deliberately tear down the content scope. Rebuild it only
  // after a successful access check; normal sync keeps the existing PDF intact.
  const restore=!stopDrawings;
  if(restore){watchDrawings(true,{initial:false,autoOpen:false});view=capture();}
  ctx.progress({message:'Đang cập nhật danh mục bản vẽ và ghim trang đang xem…'});
  const drawings=await refreshReaders('drawings',ctx);updated+=drawings.updated;skipped+=drawings.skipped;
  if(!ctx.isCurrent())return {updated,cancelled:true};
  if(!sameView())return moved();
  if(restore&&!pdf&&catalog.length&&$('drawings').value){
   const selected=$('drawings').value;
   await openPdf();
   if(!ctx.isCurrent())return {updated,cancelled:true};
   if(project!==p||drawing!==selected||!pdf)return moved();
   view=capture();
  }
  const hasPins=[...dataReaders].some(r=>r.kind==='pins');
  if(drawing&&!hasPins)return moved();
  const pins=await refreshReaders('pins',ctx);updated+=pins.updated;skipped+=pins.skipped;
  if(!ctx.isCurrent())return {updated,cancelled:true};
  if(!sameView())return moved();
 }
 ctx.progress({message:'Đang cập nhật thông báo…'});
 const notices=await notifications.refresh({signal:ctx.signal});
 updated+=notices.updated||0;failed+=notices.failed||0;skipped+=notices.skipped||0;
 if(!sameView())return moved();
 const result={updated,failed,skipped,projectName:joinedRows.find(x=>x.id===project)?.name||'',scope:'current-page',partial:skipped>0||notices.partial===true||notices.cancelled===true,cancelled:notices.cancelled===true};
 if(!ctx.isCurrent())return {...result,cancelled:true};
 const requested=manualSyncPreparation;
 const wasPrepared=requested?.uid===ctx.uid&&requested.projectId===p&&requested.epoch===epoch&&requested.prepared;
 if(p&&!session.companyIdentity&&(wasPrepared||readProjectPackage(ctx.uid,p))){
  ctx.progress({message:'Đang cập nhật dữ liệu ngoại tuyến của toàn công trình…'});
  const ready=await prepareProjectPdfs({syncContext:ctx});
  if(!ctx.isCurrent()||project!==p)return {...result,offlineRequested:true,offlineReady:false,partial:true,cancelled:true,scopeChanged:true};
  return {...result,scope:'prepared-project',offlineRequested:true,offlineReady:ready===true,partial:result.partial||ready!==true};
 }
 return result;
}

const syncRunner=createSyncRunner({
 upload:async ctx=>{
  if(!navigator.onLine)throw Error('Chưa có mạng. Dữ liệu vẫn lưu trên máy.');
  await Offline.migrate(ctx.uid,queueKey());if(!ctx.isCurrent())return {pending:pendingRows.length,cancelled:true};
  queueStatus();for(const key of retryOps.keys())if(key.startsWith(ctx.uid+':'))retryOps.delete(key);
  return flush({manual:true,signal:ctx.signal,alive:ctx.isCurrent,progress:ctx.progress});
 },
 refresh:refreshManualData,
 onState:state=>{
  if(state.uid!==session?.uid)return;
  manualSyncBusy=state.status==='running';
  if(manualSyncBusy)manualSyncMessage=(state.phase==='refresh'?'Đã gửi '+(state.upload?.sent||0)+' cập nhật · ':'')+(state.progress?.message||(state.phase==='upload'?'Đang gửi dữ liệu đã lưu trên máy…':'Đang nhận dữ liệu mới…'));
  else if(state.status==='complete'){
   const sent=state.upload?.sent||0;manualSyncMessage='Đã gửi '+sent+' cập nhật · '+(state.refresh?.offlineReady?'đã cập nhật ngoại tuyến toàn công trình.':'đã nhận danh mục, ghim trang đang xem và thông báo.');
   lastManualSync={at:state.finishedAt,projectName:state.refresh?.projectName||''};try{localStorage.setItem(syncLastKey(state.uid),JSON.stringify(lastManualSync));}catch{}
  }else if(state.status==='partial')manualSyncMessage='Đã gửi '+(state.upload?.sent||0)+' cập nhật · còn '+(state.upload?.pending??pendingRows.length)+' mục chờ. '+(state.error?'Chưa nhận đủ dữ liệu: '+(labels[state.error.message]||state.error.message):state.refresh?.scopeChanged?'Công trình hoặc trang đang xem đã thay đổi. Bấm Đồng bộ để cập nhật phạm vi mới.':state.refresh?.offlineRequested&&!state.refresh.offlineReady?'Gói ngoại tuyến chưa cập nhật đủ. Bấm Chuẩn bị ngoại tuyến để tiếp tục tải phần còn thiếu.':state.refresh?.failed||state.refresh?.partial?'Chưa nhận đủ dữ liệu mới. Bấm Đồng bộ để thử lại.':'Kiểm tra hàng chờ/xung đột rồi bấm Đồng bộ lại.');
  else if(state.status==='failed')manualSyncMessage='Chưa đồng bộ xong. Dữ liệu vẫn lưu trên máy. '+(labels[state.error?.message]||state.error?.message||'Thử lại khi có mạng.');
  else if(state.status==='cancelled')manualSyncMessage='Đã dừng đồng bộ; các mục chưa được xác nhận vẫn ở hàng chờ.';
  renderManualSync();offlineActions();if(['complete','partial','failed','cancelled'].includes(state.status))scheduleOfflineReadiness();
 }
});
async function runManualSync(){
 if(!session||syncRunner.busy())return;
 if(saveBusy||flushing){manualSyncMessage='Đang hoàn tất một lượt lưu/gửi. Vui lòng đợi.';renderManualSync();return;}
 if(offlineMutation||offlineAutoBusy||grantBusy||autoGrantBusy||shellBusy){manualSyncMessage='Đang chuẩn bị dữ liệu ngoại tuyến. Hoàn tất hoặc dừng lượt này trước khi đồng bộ.';renderManualSync();return;}
 if(!navigator.onLine){manualSyncMessage='Chưa có mạng. Ảnh và ghi chú vẫn lưu trên máy; bấm Đồng bộ khi có mạng.';renderManualSync();return;}
 if(editorDirty()){manualSyncMessage='Lưu hoặc đóng ghi chú đang sửa trước khi đồng bộ.';renderManualSync();return;}
 if(coldOfflineGrant){try{sessionStorage.setItem('sitecam_manual_sync_resume',JSON.stringify({uid:session.uid,at:Date.now()}));}catch{}reconnectColdOffline();return;}
 const e=epoch,u=session.uid,p=project,request=grantRequest;
 manualSyncPreparation={uid:u,projectId:p,epoch:e,prepared:!!readProjectPackage(u,p)};
 return syncRunner.run({uid:u,alive:()=>e===epoch&&session?.uid===u&&project===p&&request===grantRequest});
}
function applySyncMode(mode,{persist=true}={}){
 if(!session)return;
 if(persist)syncPolicy.setMode(session.uid,mode);
 manualSyncMessage='';clearTimeout(retryTimer);retryTimer=0;
 if(!syncAutomatic()){
  clearTimeout(autoPrepareTimer);autoPrepareTimer=0;clearTimeout(projectAutoTimer);projectAutoTimer=0;offlineBatchCancel=true;
  cancelDrawingPrefetch();stopOfflinePhotos();
 }
 $('offlineAutomatic').checked=autoPrepareEnabled();$('offlineAutomatic').disabled=!syncAutomatic();
 notifications.setAutomatic(syncAutomatic());
 for(const r of dataReaders)if(!r.security)r.restart(syncAutomatic());
 watchMultiMembership();if(session.companyIdentity)watchProjects();
 renderManualSync();
 if(syncAutomatic()){
  if(coldOfflineGrant&&navigator.onLine)reconnectColdOffline();
  else{void flush();scheduleAutomaticOffline();}
 }
}
$('syncNow').onclick=()=>void runManualSync();
$('fieldDataToggle').onclick=()=>{
 const details=$('fieldDataDetails');details.hidden=!details.hidden;
 $('fieldDataToggle').setAttribute('aria-expanded',String(!details.hidden));
};
function changeSyncMode(mode){
 try{applySyncMode(mode);}
 catch(e){applySyncMode('manual',{persist:false});manualSyncMessage=labels[e.message]||'Chưa lưu được chế độ. Tiếp tục lưu trên máy.';renderManualSync();}
}
$('syncMode').onchange=()=>changeSyncMode($('syncMode').value);
$('syncAuto').onchange=()=>changeSyncMode($('syncAuto').checked?'auto':'manual');
window.addEventListener('storage',event=>{if(session&&event.key===syncPolicy.storageKey(session.uid))applySyncMode(syncPolicy.mode(session.uid),{persist:false});});
function scheduleLocalCompaction(){
 clearTimeout(localCompactTimer);if(!session||!Offline.shouldCompact?.(session.uid))return;
 const e=epoch,u=session.uid;
 localCompactTimer=setTimeout(async()=>{
  if(e!==epoch||session?.uid!==u||saveBusy||flushing){if(e===epoch)scheduleLocalCompaction();return;}
  try{const r=await Offline.compact(u);if(e===epoch&&session?.uid===u&&r.compacted){queueStatus();bus?.postMessage('durable-change');}}
  catch{/* Keep the journal and editor intact when durable storage is unavailable. */}
 },1500);
}
const labels={pin_improvement_required:'Ghim chưa có ảnh cải thiện đã lưu.',pin_already_approved:'Ghim đã được nghiệm thu.',invalid_code_alias:"Mã quản lý cần 6–40 ký tự chữ/số, bắt đầu bằng chữ.",code_alias_used:"Mã quản lý đã được dành cho hồ sơ khác. Chọn mã khác.",personal_not_active:"Mã đã thu hồi hoặc không còn thuộc quyền hiện tại.",role_company_own_only:'Cấp công ty chỉ được sửa lỗi chưa đóng do chính thiết bị này tạo.',company_device_conflict:'Thiết bị đã có hồ sơ công ty hoặc công trình. Dùng hồ sơ trình duyệt riêng; không xóa dữ liệu nếu còn bản nháp.',personal_used:'Mã đã đủ 3 thiết bị. Liên hệ quản trị viên.',personal_exists:'Hồ sơ đã có mã. Tải lại danh sách để cấp lại.',personal_not_in_directory:'Tên không có trong danh mục phân công.',personal_device_conflict:'Thiết bị đã có hồ sơ khác hoặc bị khóa. Liên hệ quản trị viên.',personal_manage_code:'Quản lý quyền này trong mục Hồ sơ và mã riêng.',personal_only:'Công trình đã chuyển sang chỉ dùng mã riêng.',role_read_only:'Vai trò này chỉ được xem và xuất báo cáo. Bản nháp đã lưu vẫn giữ để đối chiếu.',role_approval_required:'Chỉ người có quyền nghiệm thu được xác nhận, mở lại hoặc sửa lỗi đã đóng.',stale_project_role:'Vai trò đã thay đổi. Tải lại danh sách thành viên.',role_invalid_member:'Không thể đổi vai trò của thiết bị này.',catalog_limit:'Danh sách vượt giới hạn an toàn. Không thay đổi dữ liệu.',catalog_state_changed:'Dữ liệu vừa thay đổi. Tải lại danh sách.',server_module_error:'Máy chủ không nạp được mô-đun SiteCam. Kiểm tra Runtime Logs và triển khai đầy đủ mã nguồn.',server_error:'Máy chủ SiteCam gặp lỗi. Kiểm tra Runtime Logs trên Vercel.',invalid_reminder_binding:"Liên kết không hợp lệ hoặc thành viên không còn quyền.",stale_reminder_settings:"Danh mục hoặc liên kết đã thay đổi. Tải lại trước khi lưu.",reminder_scan_limit:"Vượt giới hạn quét. Không gửi kết quả thiếu.",invalid_directory:'Danh mục không hợp lệ: tối đa 100 tên mỗi loại, không trùng tên.',stale_directory:'Danh mục đã được cập nhật ở thiết bị khác. Tải lại và đối chiếu trước khi lưu.',pin_code_conflict:'Mã ghim trùng hoàn toàn. Bản nháp vẫn giữ; quản trị viên cần đối chiếu.',pin_delete_forbidden:'Chỉ người tạo hoặc quản trị viên được xóa ghim.',pin_deleted:'Ghim đã bị xóa; bản nháp được giữ để đối chiếu.',invalid_management:'Thông tin quản lý lỗi không hợp lệ. Kiểm tra bản nháp.',invalid_folder:'Link thư mục không hợp lệ.',folder_incomplete:'Drive trả về danh sách chưa đầy đủ. Thử lại.',drawing_drive_error:'Không đọc được Drive. Kiểm tra quyền Người xem của tài khoản dịch vụ.',drawing_invalid_file:'PDF không hợp lệ hoặc vượt 24 MiB.',invalid_code:'Mã không hợp lệ, hết hạn hoặc công trình đã khóa.',join_rate:'Quá nhiều lần nhập mã. Thử lại sau 10 phút.',member_blocked:'Thiết bị đã bị quản trị viên khóa.',project_forbidden:'Chưa tham gia, mã đã được đặt lại hoặc công trình bị khóa.',anonymous_required:'Hãy sử dụng chế độ thành viên.',member_required:'Tài khoản Google này không phải quản trị viên.',admin_required:'Chỉ quản trị viên được thực hiện.',stale_version:'Người khác vừa cập nhật lỗi này. Bản nháp được giữ trong hàng chờ; mở lại lỗi và đối chiếu trước khi nhập lại.',drawing_changed:'PDF đã đổi phiên bản. Đăng ký PDF với mã mới để giữ đúng tọa độ.',drawing_not_configured:'Chưa cấu hình tài khoản đọc Drive.',not_configured:'Chưa cấu hình Firebase cho môi trường Vercel này.'};
Object.assign(labels,{multi_device_conflict:'Thiết bị đang dùng mã nhân sự chung. Liên hệ quản trị viên để đổi liên kết; không xóa dữ liệu khi còn bản nháp.',multi_identity_conflict:'Thiết bị đang gắn với một nhân sự khác. Liên hệ quản trị viên; không xóa dữ liệu khi còn bản nháp.',multi_pilot_disabled:'Chức năng mã dùng chung chưa được bật ở môi trường này.',multi_stale_revision:'Mã vừa được thay đổi ở nơi khác. Kiểm tra lại trạng thái trước khi thao tác.',multi_no_eligible_projects:'Thiết bị chưa thể tham gia công trình bằng mã dùng chung. Nếu thiết bị đã dùng mã riêng hoặc mã cũ tại các công trình được liên kết, các quyền đó được giữ nguyên và không tự chuyển sang mã chung. Hãy tiếp tục dùng phiên hiện tại; nhờ quản trị viên kiểm tra liên kết hồ sơ, quyền và trạng thái công trình.',multi_project_ambiguous:'Nhân sự có nhiều hồ sơ trong cùng công trình. Giữ một hồ sơ đúng trước khi cấp mã.',multi_not_active:'Mã dùng chung đã bị thu hồi hoặc chưa được cấp.',multi_exists:'Nhân sự đã có mã. Kiểm tra trạng thái và chọn Cấp lại mã khi cần.',multi_activation_pending:'Chưa thể đổi mã đang dùng. Kiểm tra cấu hình thử nghiệm với quản trị viên.',people_already_linked:'Hồ sơ này đã được liên kết với nhân sự khác.',multi_device_not_found:'Thiết bị không còn thuộc mã này. Kiểm tra lại trạng thái.',multi_device_revoked:'Thiết bị này đã bị thu hồi khỏi mã dùng chung. Liên hệ quản trị viên.',multi_project_limit:'Mỗi nhân sự được liên kết tối đa 30 công trình.'});
Object.assign(labels,{automatic_code_only:'Chỉ cấp mã tự động. Tải lại ứng dụng.',permanent_code_only:'Mã mới không hết hạn. Tải lại ứng dụng.',code_vault_not_configured:'Kho mã chưa được cấu hình: thêm SITECAM_CODE_VAULT_KEY trên Vercel.',invalid_bulk_rows:'Danh sách nhập không hợp lệ.',bulk_duplicate:'Hồ sơ trùng trong danh sách.',bulk_name_conflict:'Tên trùng danh mục nhưng khác cách viết. Hãy kiểm tra chính tả.'});
const work=fn=>async e=>{const btn=e?.currentTarget;if(btn?.tagName==='BUTTON')btn.disabled=true;try{await fn(e)}catch(err){say(labels[err.message]||startupMessage(err)||err.message||String(err))}finally{if(btn?.tagName==='BUTTON')btn.disabled=false}};
let activePdfDownload=null;
function clearPdf(keepEditor=false){activePdfDownload?.abort();activePdfDownload=null;cancelDetail();cancelDrawingPrefetch();resetOfflineLibrary();clearPageRasters();clearPinMedia();hideQuick();resetPinFilter();$('contractorFilterPanel').hidden=true;$('contractorFilterToggle').setAttribute('aria-expanded','false');updateMapContractors([]);$('clearPinFilter').hidden=true;lastRaster=null;$('drawingSpeed').textContent='';markSignature='';marksCache=false;closeReport();renderBusy=false;clearTimeout(resizeTimer);loadEpoch++;renderEpoch++;stopPins?.();stopPins=null;renderTask?.cancel();renderTask=null;const old=loading||pdf;loading=null;pdf=null;old?.destroy?.().catch(()=>{});marks=[];$('marks').replaceChildren();$('pins').replaceChildren();$('canvas').width=1;$('canvas').height=1;$('page').textContent='–';$('count').textContent='';$('duePage').textContent='';$('sync').textContent='';setPlacing(false);resetSurface();if(!keepEditor)closeEditor();else{cameraRequest++;closeSharedPinCamera();cameraModule?.closeCamera();nativeStampPending=false;nativeTarget=null;}offlineActions();}
const classicNote=createClassicNote({editor:$('editor'),byId:$,dayVN:Mg.dayVN,deadlineFrom:Assignment.deadlineFrom,refreshDue:refreshDueEditor,notice:$('notice')});
function closeEditor(){saveAttempt=null;autoPhotoDraft=null;saveFeedback('');classicNote.unmount();resetPinHistory();hideQuick();$('editor').classList.remove('quick-note-mode');$('legacyInfo').hidden=true;$('legacyText').textContent='';cameraRequest++;closeSharedPinCamera();cameraModule?.closeCamera();nativeStampPending=false;nativeTarget=null;$('save').disabled=false;draft=null;$('editor').hidden=true;for(const id of ['before','after']){for(const k of [id,id+'Pick'])$(k).value='';$(id+'File').textContent='';selectedPhotos[id]=null;}for(const id of ['beforePreview','afterPreview']){$(id).hidden=true;$(id).removeAttribute('src')}}
function teardown(){window.SiteCamWarning?.close();clearTranslationSettings();syncRunner.cancel();manualSyncBusy=false;manualSyncMessage='';lastManualSync=null;manualSyncPreparation=null;clearTimeout(localCompactTimer);stopMultiRefresh?.();stopMultiRefresh=null;sharedRecovery=null;deniedProjects.clear();clearTimeout(coldOfflineTimer);coldOfflineGrant=null;coldOfflineExpired=false;grantRequest++;clearOfflinePinPages();backupDownload.clear();invalidateRosterDownload();$('queueHealth').textContent=$('backupStatus').textContent='';localMedia.clear();clearTimeout(recoveryTimer);recoveryTimer=0;resetDirectory();clearTimeout(retryTimer);retryTimer=0;retryDelay=5000;pendingRows=[];queueReady=false;queueRun++;lastAccess=null;verifiedPages.clear();closeMigration();notifications.reset();closeDashboard();dashboardJump=null;stopCompany?.();stopCompany=null;projectWatchRun++;resetCompanyAdmin();stopProjects?.();stopDrawings?.();stopMember?.();stopProject?.();stopProjects=stopDrawings=stopMember=stopProject=null;resetInvite();clearPdf();session=null;renderCompactConnection();refreshPushUI();project=drawing='';catalog=[];$('body').hidden=true;$('admin').hidden=true;$('admin').open=false;$('adminToggle').hidden=true;$('joinToggle').hidden=true;$('joinPanel').hidden=true;document.body.classList.remove('plan-full');resetMemberDirectory();personnelTree?.clear();$('who').textContent='';}
async function api(op,b={},signal=null){if(coldOfflineGrant)throw Error('Cần xác thực lại trên máy chủ.');const who=user,e=epoch;if(!who)throw Error('login_required');const token=await bootDeadline(who.getIdToken(),'Kết nối đăng nhập quá thời gian. Thử lại.',12000);if(signal?.aborted)throw new DOMException('Aborted','AbortError');const timeout=AbortSignal.timeout(45000);const requestSignal=combinePdfSignals(signal,timeout);const r=await fetch('/api/internal',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({...b,op}),signal:requestSignal});const j=op==='drawingChunk'&&b.binary===true?await readPdfChunkResponse(r,readApiResponse):await readApiResponse(r);if(who!==user||e!==epoch)throw Error('Phiên đăng nhập đã thay đổi.');if(!r.ok)throw Error(j.error||'HTTP '+r.status);return j;}
let drawingOrder='natural';try{drawingOrder=normalizeDrawingOrder(localStorage.getItem('sitecam_drawing_order'));}catch{}
function refreshDrawingOptions(selected=$('drawings').value,placeholder='Chọn bản vẽ'){options($('drawings'),sortDrawings(catalog,drawingOrder),selected,placeholder);}
$('drawingOrder').value=drawingOrder;
$('drawingSortToggle').onclick=()=>{const panel=$('drawingSortPanel');panel.hidden=!panel.hidden;$('drawingSortToggle').setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)$('drawingOrder').focus();};
$('drawingOrder').onchange=()=>{drawingOrder=normalizeDrawingOrder($('drawingOrder').value);try{localStorage.setItem('sitecam_drawing_order',drawingOrder);}catch{}refreshDrawingOptions();$('drawingSortPanel').hidden=true;$('drawingSortToggle').setAttribute('aria-expanded','false');};
function options(node,items,selected,placeholder){node.replaceChildren();const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;node.append(o)};add('',placeholder);items.forEach(x=>add(x.id,x.name));node.value=items.some(x=>x.id===selected)?selected:'';}
function listenerError(e){epoch++;teardown();say('Mất quyền hoặc lỗi kết nối dữ liệu: '+e.message+'. Đăng nhập lại để thử.');}
function resetInvite(){resetPersonal();resetCatalogManage();clearFolder(); $('invite').hidden=true;$('issuedCode').value=$('issuedLink').value='';$('joinQR').hidden=true;$('codeStatus').textContent='';$('members').replaceChildren();}
let joinedRows=[],desiredProject='',stopCompany=null,projectWatchRun=0,applyCompanyCatalog=null;
const deniedProjects=new Set();
let stopMultiRefresh=null,multiRefreshBusy=false,sharedRecovery=null;
function sharedRowKey(row){return row?JSON.stringify([row.id,row.multiPersonId,row.multiRevision,row.projectRole,row.memberName,row.title]):'';}
async function recoverDeniedSharedProject(){
 const p=project,row=joinedRows.find(x=>x.id===p),e=epoch,u=session?.uid;
 if(!session||session.role!=='member'||!row?.multiPersonId||!deniedProjects.has(p)||!navigator.onLine||coldOfflineGrant)return;
 const key=JSON.stringify([e,u,sharedRowKey(row)]);if(sharedRecovery?.key===key)return;
 const request={key};sharedRecovery=request;
 try{
  const r=await api('projectAccess',{projectId:p});
  if(sharedRecovery!==request||e!==epoch||u!==session?.uid||p!==project||sharedRowKey(joinedRows.find(x=>x.id===p))!==sharedRowKey(row)||r.projectRole!==row.projectRole)return;
  deniedProjects.delete(p);roleUI();
  const keepEditor=editorDirty()||saveBusy;watchDrawings(keepEditor);
  if(keepEditor){$('editor').hidden=false;saveFeedback(canChangePin(draft)?'Đã xác nhận quyền công trình mới. Nội dung và ảnh đang sửa vẫn được giữ. Hoàn tất hoặc đóng ghi chú, rồi bấm Mở để tải lại bản vẽ.':'Quyền mới chỉ cho xem. Nội dung và ảnh đang sửa vẫn được giữ trong cửa sổ; chưa tự gửi. Đóng ghi chú trước khi mở lại bản vẽ.');}
 }catch{}finally{if(sharedRecovery===request)sharedRecovery=null;}
}
function watchMultiMembership(){
 stopMultiRefresh?.();stopMultiRefresh=null;
 if(!syncAutomatic())return;
 if(session?.role!=='member'||session.companyIdentity||session.multiProjectPilot!==true)return;
 const e=epoch,u=session.uid;let stopped=false;
 const tick=async()=>{
  if(stopped||multiRefreshBusy||e!==epoch||session?.uid!==u||!navigator.onLine||document.hidden||coldOfflineGrant)return;
  multiRefreshBusy=true;
  try{
   const r=await api('multiRefresh');
   if(stopped||e!==epoch||session?.uid!==u)return;
   if(r.multi)session.multiPersonId=r.personId||session.multiPersonId;
   if(r.revoked){
    const removed=joinedRows.filter(x=>x.multiPersonId);
    for(const row of removed)forgetOfflineGrant(u,row.id);
    if(removed.some(x=>x.id===project))projectError(Error('project_forbidden'));
   }else if(r.multi)void recoverDeniedSharedProject();
  }catch(err){
   if(!stopped&&e===epoch&&err.message==='multi_pilot_disabled'){stopped=true;stopMultiRefresh?.();}
  }finally{multiRefreshBusy=false;}
 };
 const timer=setInterval(tick,30000);
 document.addEventListener('visibilitychange',tick);window.addEventListener('online',tick);
 stopMultiRefresh=()=>{stopped=true;clearInterval(timer);document.removeEventListener('visibilitychange',tick);window.removeEventListener('online',tick);};
 void tick();
}
const roleNames={company:'Quản lý cấp công ty · ghi nhận lỗi',admin:'Quản trị viên / 管理员',legacy:'Thành viên cũ / 原成员',engineer:'Kỹ sư / 工程师',supervisor:'Chỉ huy trưởng / 项目负责人',manager:'Giám đốc hạng mục / 项目经理',support:'Nhân sự hỗ trợ · chỉ xem / 现场支持（只读）'};
function projectRole(){if(deniedProjects.has(project))return 'support';if(coldOfflineGrant)return offlineAllowed(project)?coldOfflineGrant.role:'support';if(session?.role==='admin')return 'admin';if(session?.companyIdentity)return session.company&&joinedRows.some(x=>x.id===project)?'company':'support';const row=joinedRows.find(x=>x.id===project);return !row?'support':row.projectRole===undefined?'legacy':['engineer','supervisor','manager','support'].includes(row.projectRole)?row.projectRole:'support';}
function canChangePin(p){if(coldOfflineGrant?.role==='admin'&&p?.state==='closed')return false;if(coldOfflineGrant&&(!offlineAllowed(project)||!verifiedPages.has(JSON.stringify([project,drawing,page]))||p&&(p.page!==page||p.projectId&&p.projectId!==project||p.drawingId&&p.drawingId!==drawing)))return false;const role=projectRole();if(role==='company')return !p||p.state!=='closed'&&p.createdById===session.uid;return ['admin','legacy','manager','supervisor','engineer'].includes(role)&&!(role==='engineer'&&p?.state==='closed');}
function canApprove(){if(coldOfflineGrant)return false;return ['admin','legacy','manager','supervisor'].includes(projectRole());}
function roleUI(){rememberReportAuthor();renderCompactConnection();renderManualSync();const role=projectRole();const person=joinedRows.find(x=>x.id===project);const company=session?.company;const label=company?'Cấp công ty · ghi nhận lỗi':roleNames[role];$('projectRoleStatus').textContent=project&&session?.role!=='admin'?[person?.title||company?.title,label,person?.category||company?.department].filter(Boolean).join(' · '):'';if(session?.role==='member')$('who').textContent=company?[company.name,company.title,company.department].filter(Boolean).join(' · '):person?.memberName?[person.memberName,person.title||roleNames[role]].filter(Boolean).join(' · '):'Thành viên · '+session.uid;$('newPin').disabled=!canChangePin(null);if(!canChangePin(null))setPlacing(false);if(draft){const locked=!canChangePin(draft);for(const el of $('editor').querySelectorAll('input,textarea,select'))el.disabled=locked;for(const id of ['mgCalcDeadline','mgCopyLegacy','beforeCamera','beforeGallery','afterCamera','afterGallery'])$(id).disabled=locked;$('save').disabled=locked||saveBusy;const closed=$('state').querySelector('option[value=closed]');if(closed)closed.disabled=!canApprove();$('roleEditStatus').textContent=locked?'Chỉ xem · không có quyền sửa lỗi này':!canApprove()?(canReviewImprovement()?'Có thể nghiệm thu trong mục So sánh ảnh khi đã lưu ảnh cải thiện.':'Tài khoản chỉ xem.'):'';}if(quickPin)hideQuick();if(reportCtx)reportCount();}

function projectError(e){
 if(!session?.companyIdentity&&Offline.networkError(e)){say('Kết nối gián đoạn · giữ bản vẽ và quyền ngoại tuyến đã xác minh.');return;}
 const keepEditor=editorDirty()||saveBusy;persistEditorScratch();deniedProjects.add(project);
 forgetOfflineGrant(session?.uid,project);clearOfflinePinPages();localMedia.clear();resetDirectory();lastAccess=null;verifiedPages.clear();closeMigration();notifications.invalidate(project);notifications.close();closeDashboard();dashboardJump=null;stopDrawings?.();stopDrawings=null;stopProject?.();stopProject=null;clearPdf(keepEditor);catalog=[];options($('drawings'),[],'','Chọn bản vẽ');roleUI();
 if(keepEditor){$('editor').hidden=false;saveFeedback('Quyền công trình đã bị thu hồi hoặc thay đổi. Nội dung đang sửa vẫn giữ trong cửa sổ này; bản nháp đã lưu vẫn nằm trong hàng chờ. Hãy sao chép ghi chú hoặc lưu ảnh trước khi đóng.');}
 say(labels[e.message]||'Không còn quyền truy cập công trình hoặc mất kết nối. Chọn lại công trình / nhập mã mới.');
}
function selectProject(p){if(projectPreparation&&p!==project)projectPreparation.controller.abort();if(saveBusy){$('projects').value=project;return say('Đang lưu bản nháp. Hãy thử lại sau khi lưu xong.');}grantRequest++;$('offlineGrantStatus').textContent='Chưa kiểm tra giấy phép công trình này.';invalidateRosterDownload();lastAccess=null;resetDirectory();closeMigration();closeDashboard();if(dashboardJump?.projectId!==p)dashboardJump=null;project=p;resetMemberDirectory();roleUI();notifications.sync(joinedRows,p);if(session)try{localStorage.setItem('sitecam_v8_last_'+session.uid,p)}catch{}resetInvite();$('adminProject').textContent=joinedRows.find(x=>x.id===p)?.name||'Chưa chọn công trình';watchDrawings();if($('admin').open&&$('personnelAdvanced').open)void listMembers();}
function watchProjects(){stopProjects?.();stopProjects=null;const run=++projectWatchRun,e=epoch,admin=session.role==='admin',company=session.company;if(session.companyIdentity&&!company){joinedRows=[];options($('projects'),[],'','Chọn công trình');selectProject('');$('joinPanel').hidden=false;return;}const alive=()=>e===epoch&&run===projectWatchRun;const apply=rows=>{if(!alive())return;const previousRole=projectRole(),previousPerson=joinedRows.find(x=>x.id===project);const removed=joinedRows.filter(r=>!rows.some(x=>x.id===r.id));if(removed.length){persistEditorScratch();closeDashboard();for(const row of removed)forgetOfflineGrant(session?.uid,row.id);}joinedRows=rows;const currentPerson=joinedRows.find(x=>x.id===project);if(previousRole!==projectRole()||previousPerson?.memberName!==currentPerson?.memberName||previousPerson?.category!==currentPerson?.category||previousPerson?.title!==currentPerson?.title)roleUI();if(admin)$('adminProject').textContent=rows.find(x=>x.id===project)?.name||'Chưa chọn công trình';if(!admin)$('joinPanel').hidden=(!!company||rows.length>0)&&!joinRequested;options($('projects'),rows,project,'Chọn công trình');notifications.sync(rows,project);refreshPushUI();if(pushJump){const target=pushJump;pushJump=null;history.replaceState(null,"",location.pathname+location.hash);if(rows.some(p=>p.id===target.projectId)){desiredProject="";work(async()=>{await api("projectAccess",{projectId:target.projectId});dashboardNavigate(target);})();return;}say("Không có quyền mở thông báo này.");}if(project&&!rows.some(p=>p.id===project)){desiredProject='';projectError(Error('project_forbidden'));if(editorDirty()||saveBusy)return;selectProject('');say('Quyền công trình đã bị thu hồi. Bản nháp đã lưu vẫn được giữ.');}const target=desiredProject||(!project&&rows.length?rows[0].id:'');if(target&&rows.some(x=>x.id===target)){desiredProject='';$('projects').value=target;if(project!==target)selectProject(target);}void recoverDeniedSharedProject();};
if(company){let stopped=false,busy=false;const tick=async()=>{if(stopped||busy||!alive()||!navigator.onLine)return;busy=true;try{const r=await api('companyCatalog');if(!stopped&&alive())apply(r.items.map(x=>({id:x.id,name:x.name,projectRole:'company',memberName:company.name,title:company.title,category:company.department})));}catch(err){if(!stopped&&alive()){if(err.message==='project_forbidden')listenerError(err);else say(labels[err.message]||err.message);}}finally{busy=false;}};const timer=syncAutomatic()?setInterval(tick,30000):null;if(syncAutomatic()){document.addEventListener('visibilitychange',tick);window.addEventListener('online',tick);}applyCompanyCatalog=items=>{if(alive())apply(items.map(x=>({id:x.id,name:x.name,projectRole:'company',memberName:company.name,title:company.title,category:company.department})));};stopProjects=()=>{stopped=true;clearInterval(timer);applyCompanyCatalog=null;document.removeEventListener('visibilitychange',tick);window.removeEventListener('online',tick);};void tick();return;}
const col=admin?F.collection(db,'sitecamV8Projects'):F.collection(db,'sitecamV8Devices',session.uid,'projects');stopProjects=watchData(col,s=>{if(!alive()||s.metadata.fromCache)return;apply(s.docs.map(d=>d.data()).filter(x=>admin?x.archived!==true:x.active&&!x.blocked&&!x.archivedProject).map(x=>admin?x:{id:x.id,name:x.projectName,projectRole:x.projectRole,memberName:x.name,category:x.category,title:x.title,multiPersonId:x.multiPersonId,multiRevision:x.multiRevision}));},err=>{if(alive())listenerError(err)},{kind:'projects',security:!admin});}

function watchCompany(){stopCompany?.();stopCompany=null;if(!session?.companyIdentity)return;const e=epoch,u=session.uid;stopCompany=F.onSnapshot(F.doc(db,'sitecamV8CompanyDevices',u),{includeMetadataChanges:true},snap=>{if(e!==epoch||session?.uid!==u||snap.metadata.fromCache)return;const g=snap.data();const next=g?.active===true&&g.scope==='company'?{name:g.name,title:g.title,department:g.department}:null;if(JSON.stringify(session.company||null)===JSON.stringify(next))return;session.company=next;joinedRows=[];selectProject('');watchProjects();roleUI();if(!next)say('Mã cấp công ty đã bị thu hồi. Nhập mã mới.');},err=>{if(e===epoch)listenerError(err)});}
function watchDrawings(keepEditor=false,{initial=true,autoOpen=true}={}){const previousDrawing=keepEditor?drawing:'';clearOfflinePinPages();stopDrawings?.();stopProject?.();stopDrawings=stopProject=null;clearPdf(keepEditor);drawing=previousDrawing;catalog=[];options($('drawings'),[],'','Chọn bản vẽ');if(!project)return;const p=project,e=epoch;let first=true;
 stopProject=watchData(F.doc(db,'sitecamV8Projects',p),s=>{if(e!==epoch||project!==p)return;if(!s.metadata.fromCache){if(!s.exists())projectError(Error('project_forbidden'));else {if(deniedProjects.delete(p))roleUI();lastAccess={uid:session.uid,p,at:Date.now()};sharedDirectory=Assignment.directoryOf(s.data());observePreparedDirectory(session.uid,p,sharedDirectory);refreshDirectoryOptions();}}},err=>{if(e===epoch&&project===p)projectError(err)},{document:true,kind:'access',security:true});
 const allDrawings=F.collection(db,'sitecamV8Projects',p,'drawings');stopDrawings=watchData(session.company?F.query(allDrawings,F.where('active','==',true)):allDrawings,s=>{if(e!==epoch||project!==p)return;if(s.metadata.fromCache)return;catalog=s.docs.map(x=>x.data()).filter(d=>d.active).map(d=>({...d,name:String(d.name||d.id)}));observePreparedCatalog(session.uid,p,catalog);refreshDrawingOptions(drawing||$('drawings').value);scheduleProjectOffline();if(drawing&&!catalog.some(d=>d.id===drawing)){clearPdf(keepEditor&&(editorDirty()||saveBusy));drawing='';}if(first&&keepEditor&&(draft||saveBusy)){first=false;return;}if(first&&dashboardJump?.projectId===p){first=false;const target=dashboardJump;dashboardJump=null;work(()=>jumpToPin(target))();return;}if(first&&catalog.length){first=false;const remembered=localStorage.getItem('sitecam_v8_drawing_'+session.uid+':'+p);if(['member','admin'].includes(session.role)||remembered){$('drawings').value=catalog.find(x=>x.id===remembered)?.id||sortDrawings(catalog,drawingOrder)[0].id;if(autoOpen)work(openPdf)();}}scheduleOfflineReadiness();},err=>{if(e===epoch&&project===p)projectError(err)},{kind:'drawings',initial});}
// V8.9: filtering is local to the visible PDF page; stable ordinal and pending safety.
const mgIds={contractor:'mgContractor',engineer:'mgEngineer',issueType:'mgIssueType',severity:'mgSeverity',repeats:'mgRepeats',repairDays:'mgRepairDays',deadline:'mgDeadline',location:'mgLocation'};
const filterIds=['filterContractor','filterEngineer','filterType','filterSeverity','filterDue','filterDueKind'];
function mgFilters(){return {contractor:$('filterContractor').value.trim(),engineer:$('filterEngineer').value.trim(),type:$('filterType').value,severity:$('filterSeverity').value,due:$('filterDue').checked,dueKind:$('filterDueKind').value};}
function mgRead(){const m={};for(const [k,id] of Object.entries(mgIds)){const v=$(id).value;m[k]=['repeats','repairDays'].includes(k)?(v===''?null:Number(v)):v;}return m;}
function updateIssueChoices(){const select=$('mgIssueType');for(const o of select.options){const legacy=!['safety','quality'].includes(o.value);o.hidden=legacy&&o.value!==select.value;o.disabled=legacy&&o.value!==select.value;}}
function mgWrite(m){for(const [k,id] of Object.entries(mgIds))$(id).value=m[k]??'';updateIssueChoices();}
$('mgIssueType').addEventListener('change',updateIssueChoices);
function mgDirty(){return !!draft&&JSON.stringify(mgRead())!==JSON.stringify(Mg.current(draft));}
function defaultPhotoEngineer(pin){
 const field=$('mgEngineer');
 if(pin.version||pin.pending||projectRole()!=='engineer'||field.value.trim())return;
 field.value=reportPreferences.resolveAuthor({session,user,joinedRows,projectId:pin.projectId,remember:false});
}
let sharedDirectory=Assignment.directoryOf(null),directoryEdit=null,directoryRun=0;
function resetDirectory(){resetReminders();sharedDirectory=Assignment.directoryOf(null);directoryEdit=null;directoryRun++;$('directoryEditor').hidden=true;$('directoryStatus').textContent='';$('directoryContractors').value=$('directoryEngineers').value='';refreshDirectoryOptions(false);}
function refreshDirectoryOptions(includeMarks=true){for(const [key,list,pick,group] of [['contractor','mgContractorList','mgContractorPick','contractors'],['engineer','mgEngineerList','mgEngineerPick','engineers']]){const names=[...new Set([...sharedDirectory[group],...(includeMarks&&key==='contractor'?marks.map(x=>Mg.current(x)[key]).filter(Boolean):[])])].sort((a,b)=>a.localeCompare(b,'vi'));$(list).replaceChildren(...names.map(name=>{const o=document.createElement('option');o.value=name;return o;}));const sel=$(pick);options(sel,names.map(name=>({id:name,name})), '', 'Chọn từ danh mục');sel.onchange=()=>{if(sel.value)$(mgIds[key]).value=sel.value;sel.value='';};}updateMapContractors(includeMarks?Offline.allPins(marks,pendingRows,project,drawing,page).filter(p=>!p.deleted):[]);}
$('directoryLoad').onclick=work(async()=>{const p=needProject(),run=++directoryRun;const r=await api('projectAccess',{projectId:p});if(p!==project||run!==directoryRun)return;const dir=Assignment.directoryOf(r.project);directoryEdit={p,version:dir.version};$('directoryContractors').value=dir.contractors.join('\n');$('directoryEngineers').value=dir.engineers.join('\n');$('directoryEditor').hidden=false;$('directoryStatus').textContent='Phiên bản '+dir.version;});
$('directorySave').onclick=work(async()=>{const ctx=directoryEdit;if(!ctx||ctx.p!==project||session?.role!=='admin')return;const parse=id=>$(id).value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const directory=Assignment.normalizeDirectory({contractors:parse('directoryContractors'),engineers:parse('directoryEngineers')});const run=++directoryRun;const r=await api('directorySave',{projectId:ctx.p,version:ctx.version,directory});if(run!==directoryRun||ctx.p!==project)return;directoryEdit={p:ctx.p,version:r.version};sharedDirectory=r;refreshDirectoryOptions();$('directoryStatus').textContent='Đã lưu danh mục · phiên bản '+r.version;});
let reminderCtx=null,reminderRun=0;
function resetReminders(){reminderCtx=null;reminderRun++;$('reminderEditor').hidden=true;$('reminderRows').replaceChildren();$('reminderResult').textContent=$('reminderStatus').textContent='';$('reminderEnabled').checked=false;$('reminderContractors').checked=false;}
$('reminderLoad').onclick=work(async()=>{const p=needProject(),run=++reminderRun;const r=await api('reminderSettings',{projectId:p});if(p!==project||run!==reminderRun)return;reminderCtx={p,r,selects:[]};$('reminderRows').replaceChildren();$('reminderResult').textContent='';for(const name of r.engineers){const row=document.createElement('label'),sel=document.createElement('select');row.textContent=name;const none=document.createElement('option');none.value='';none.textContent='Chưa liên kết';sel.append(none);for(const m of r.members){const o=document.createElement('option');o.value=m.uid;o.textContent=m.name+' · '+m.uid;sel.append(o);}const binding=r.bindings.find(b=>b.name===name);if(binding&&binding.generation===r.generation&&r.members.some(m=>m.uid===binding.uid)){sel.value=binding.uid;}else if(binding){row.append(document.createTextNode(' (liên kết cũ không còn hiệu lực)'));}row.append(sel);$('reminderRows').append(row);reminderCtx.selects.push({name,sel});}$('reminderEnabled').checked=r.enabled;$('reminderContractors').checked=r.contractorEnabled===true;$('reminderEditor').hidden=false;$('reminderStatus').textContent='Đã tải · phiên bản '+r.version+'. Kiểm tra UID trước khi lưu.'+(r.savedDirectoryVersion!==r.directoryVersion?' Danh mục đã thay đổi; xác nhận lại liên kết trước khi gửi.':'');});
$('reminderSave').onclick=work(async()=>{const ctx=reminderCtx;if(!ctx||ctx.p!==project||session?.role!=='admin')return;const enabled=$('reminderEnabled').checked,bindings=ctx.selects.filter(x=>x.sel.value).map(x=>({name:x.name,uid:x.sel.value}));if(!confirm('Lưu liên kết? Các ghim cũ có tên kỹ sư khớp chính xác cũng được đưa vào nhắc hạn.'))return;const r=await api('reminderSave',{projectId:ctx.p,version:ctx.r.version,directoryVersion:ctx.r.directoryVersion,enabled,contractorEnabled:$('reminderContractors').checked,bindings});if(ctx!==reminderCtx||ctx.p!==project)return;ctx.r={...ctx.r,...r};$('reminderStatus').textContent='Đã lưu · phiên bản '+r.version+'. '+(r.enabled?'Đã cho phép lịch gửi trong công trình. Kiểm tra trạng thái máy chủ trước khi sử dụng.':'Đã tắt lịch gửi.');$('reminderResult').textContent='';});
$('reminderPreview').onclick=work(async()=>{const ctx=reminderCtx;if(!ctx||ctx.p!==project)return;const r=await api('reminderPreview',{projectId:ctx.p});if(ctx!==reminderCtx||ctx.p!==project)return;const reasons={no_engineer:'Chưa phân công kỹ sư',not_in_directory:'Tên kỹ sư không có trong danh mục',directory_changed:'Danh mục đã đổi, cần lưu lại liên kết',not_linked:'Kỹ sư chưa liên kết thiết bị',generation_changed:'Liên kết thuộc phiên truy cập cũ',member_inactive:'Thiết bị bị khóa hoặc không còn quyền'};const pushText=x=>x.pushStatus==='registered'?'Đã đăng ký FCM: '+x.devices+' thiết bị':x.pushStatus==='none'?'Chưa có thiết bị FCM hợp lệ':x.pushStatus==='limit'?'Vượt giới hạn thiết bị':x.pushStatus==='unknown'?'Không kiểm tra được FCM':'Chưa kiểm tra FCM';$('reminderResult').textContent=[r.locked?'Công trình đang khóa':r.enabled?'Đã cho phép lịch gửi':'Chưa cho phép lịch gửi','Lỗi cần nhắc chưa có liên kết hợp lệ: '+r.unassigned,...Object.entries(r.reasons||{}).map(([k,n])=>(reasons[k]||k)+': '+n),...(r.missing||[]).map(x=>'• '+x.drawing+' | Trang '+x.page+' | Ghim '+x.pin+' | '+(x.engineer||'Chưa phân công')+' — '+(reasons[x.reason]||x.reason)),...(r.unassigned>(r.missing||[]).length?['Chỉ hiển thị tối đa 50 ghim; còn '+(r.unassigned-(r.missing||[]).length)+' ghim.']:[]),'Người nhận hợp lệ: '+r.recipients.length,...r.recipients.map(x=>((x.label||ctx.r.members.find(m=>m.uid===x.uid)?.name||x.uid)+(x.portal?' (nhà thầu)':'')+' · '+x.uid.slice(0,8))+' · quá hạn '+x.overdue+' · hôm nay '+x.today+' · 1–3 ngày '+x.soon+' | '+pushText(x)),r.pushConfigured===false?'Máy chủ chưa cấu hình khóa VAPID.':'Đăng ký FCM không bảo đảm thông báo đã đến thiết bị.','Mã công trình (cấu hình máy chủ): '+(r.projectId||ctx.p),...(r.scheduler?[r.scheduler.ready?'Máy chủ: đã cấu hình cho công trình này (chưa xác nhận lịch thực chạy).':!r.scheduler.production?'Máy chủ: bản thử nghiệm, không chạy lịch Production.':!r.scheduler.enabled?'Máy chủ: lịch gửi đang tắt.':!r.scheduler.secretReady?'Máy chủ: thiếu khóa bảo vệ lịch.':!r.scheduler.selected?'Máy chủ: chưa chọn công trình này để chạy lịch.':'Máy chủ: chưa sẵn sàng.','Lịch dự kiến: 07:00 giờ Việt Nam, mỗi ngày một lần.']:[]),'Kết quả gửi hôm nay (FCM tiếp nhận, không bảo đảm đã đến máy):',...r.recipients.map(x=>((x.label||ctx.r.members.find(m=>m.uid===x.uid)?.name||x.uid)+(x.portal?' (nhà thầu)':'')+' · '+x.uid.slice(0,8))+' · '+({none:'Chưa có lần gửi',claimed:'Đã giữ lượt gửi, chưa rõ kết quả',accepted:'FCM đã tiếp nhận',partial:'FCM tiếp nhận một phần',failed:'Gửi thất bại',unknown:'Chưa kiểm tra được'}[x.delivery?.state]||'Chưa kiểm tra')+(x.delivery?.state==='accepted'||x.delivery?.state==='partial'?' ('+x.delivery.accepted+' thiết bị)':'')),'Chỉ kiểm tra dữ liệu đã lưu. Không gửi thông báo.'].join('\n');});
function refreshDueEditor(){if(!draft)return;const v=Assignment.dueStatus({state:$('state').value,management:{deadline:$('mgDeadline').value}});$('mgDueStatus').textContent=v.label;}
$('mgCalcDeadline').onclick=work(()=>{if(!draft)return;$('mgDeadline').value=Assignment.deadlineFrom(Mg.dayVN(),Number($('mgRepairDays').value));refreshDueEditor();});
$('mgDeadline').addEventListener('input',refreshDueEditor);$('state').addEventListener('change',refreshDueEditor);
function mgInit(p){mgWrite(Mg.current(p));$('managementPanel').open=false;$('mgCopyLegacy').hidden=true;$('mgCopyLegacy').onclick=null;refreshDirectoryOptions();refreshDueEditor();const found=p.createdAt?new Date(p.createdAt).toLocaleDateString('vi-VN'):'—';const closed=p.state==='closed'&&p.resolvedAt?new Date(p.resolvedAt).toLocaleDateString('vi-VN'):'—';$('mgDates').textContent='发现日期 / Phát hiện: '+found+' · 完成日期 / Hoàn thành: '+closed;}
function mgLegacy(l){$('mgCopyLegacy').hidden=false;$('mgCopyLegacy').onclick=()=>{if(!draft||!confirm('Điền thông tin từ dữ liệu gốc vào bản nháp? Kiểm tra lại trước khi lưu.'))return;const m=Mg.empty();for(const k of ['contractor','engineer','location'])m[k]=String(l[k]||'').slice(0,k==='location'?200:100);if(Object.hasOwn(Mg.types,l.issueType))m.issueType=l.issueType;if(Object.hasOwn(Mg.levels,l.severity))m.severity=l.severity;for(const k of ['repeats','repairDays'])if(Number.isInteger(l[k])&&l[k]>=1&&l[k]<=(k==='repeats'?999:365))m[k]=l[k];const d=String(l.deadline||'');try{if(/^\d{4}-\d{2}-\d{2}$/.test(d))m.deadline=Mg.normalize({deadline:d}).deadline;else if(/^\d{4}-\d{2}-\d{2}T/.test(d)&&Number.isFinite(Date.parse(d)))m.deadline=Mg.dayVN(Date.parse(d));}catch{}mgWrite(m);refreshDueEditor();$('managementPanel').open=true;};}
function contractorKey(name){const v=String(name??'').trim().normalize('NFC').toLocaleLowerCase('vi');return v?'name:'+v:'unassigned';}
function contractorMatches(pin,key){return !key||contractorKey(Mg.current(pin).contractor)===key;}
function contractorOptions(node,pins,names=[],keep=node.value){const entries=new Map();for(const name of [...names,...pins.map(p=>Mg.current(p).contractor)]){const key=contractorKey(name);if(key!=='unassigned'&&!entries.has(key))entries.set(key,String(name).trim());}if(keep.startsWith('name:')&&!entries.has(keep))entries.set(keep,keep.slice(5));const rows=[{id:'',name:'Tất cả nhà thầu'},...Array.from(entries,([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'vi')),{id:'unassigned',name:'Chưa nhập nhà thầu'}];const signature=JSON.stringify(rows);if(node.dataset.contractorOptions!==signature){node.replaceChildren(...rows.map(r=>{const o=document.createElement('option');o.value=r.id;o.textContent=r.name;return o;}));node.dataset.contractorOptions=signature;}node.value=keep;}
function updateMapContractors(pins){const node=$('mapContractor');contractorOptions(node,pins,sharedDirectory.contractors);const button=$('contractorFilterToggle');button.classList.toggle('contractor-active',!!node.value);button.title=node.value?'Đang lọc: '+node.selectedOptions[0]?.textContent:'Lọc theo nhà thầu phụ';}
$('contractorFilterToggle').onclick=()=>{const panel=$('contractorFilterPanel');panel.hidden=!panel.hidden;$('contractorFilterToggle').setAttribute('aria-expanded',String(!panel.hidden));};
$('mapContractor').onchange=()=>{hideQuick();$('filterContractor').value='';renderMarks();};
function resetPinFilter(){$('mapContractor').value='';for(const id of filterIds){if(id==='filterDue')$(id).checked=false;else $(id).value='';} $('pinFilter').value='all';$('pinSearch').value='';markSignature=''; }
function searchText(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim();}
let pinStyle=normalizeStyle(),smoothView=true,quality='balanced';try{quality=normalizeQuality(localStorage.getItem('sitecam_internal_quality'),localStorage.getItem('sitecam_internal_smooth'));}catch{}try{const legacy=JSON.parse(localStorage.getItem('dh_stamp_v2')||'null');pinStyle=normalizeStyle(JSON.parse(localStorage.getItem('sitecam_internal_pin_style')||'null')||legacy?.planPinStyle||{});smoothView=true;}catch{}
function paintMark(btn,p,code){if(p.pending&&(p.conflict||p.blocked))return;const size=pinStyle.size,dpr=Math.min(2,window.devicePixelRatio||1),c=document.createElement('canvas');btn.classList.add('classic-mark');btn.style.setProperty('--pin-size',size+'px');c.width=c.height=Math.ceil(size*dpr);c.style.width=c.style.height=size+'px';const ctx=c.getContext('2d');ctx.scale(dpr,dpr);drawPin(ctx,p,size/2,size,size-2,pinStyle,code);btn.replaceChildren(c);}
function styleControls(){for(const [id,key] of [['pinShape','shape'],['pinCriticalShape','criticalShape'],['pinSize','size'],['pinOpacity','opacity']])$(id).value=pinStyle[key];$('pinSizeValue').textContent=pinStyle.size+' px';$('pinOpacityValue').textContent=pinStyle.opacity+'%';}
styleControls();for(const [id,key] of [['pinShape','shape'],['pinCriticalShape','criticalShape'],['pinSize','size'],['pinOpacity','opacity']])$(id).oninput=()=>{pinStyle=normalizeStyle({...pinStyle,[key]:$(id).value});try{localStorage.setItem('sitecam_internal_pin_style',JSON.stringify(pinStyle));}catch{}styleControls();markSignature='';renderMarks();};
$('pinStyleToggle').onclick=()=>{$('pinStylePanel').hidden=!$('pinStylePanel').hidden;$('pinStyleToggle').setAttribute('aria-expanded',String(!$('pinStylePanel').hidden));};
function smoothControl(){const button=$('smoothView');button.textContent={turbo:'⚡',balanced:'◐',hd:'HD'}[quality];button.title='Chất lượng bản vẽ / 图纸画质: '+qualityProfile(quality).label;button.setAttribute('aria-label',button.title);button.setAttribute('aria-expanded',String(!$('qualityPanel').hidden));$('drawingQuality').value=quality;}
smoothControl();$('smoothView').onclick=()=>{$('qualityPanel').hidden=!$('qualityPanel').hidden;smoothControl();};
$('drawingQuality').onchange=work(async()=>{if(saveBusy||draft||renderBusy){smoothControl();return;}quality=normalizeQuality($('drawingQuality').value);try{localStorage.setItem('sitecam_internal_quality',quality);}catch{}$('qualityPanel').hidden=true;smoothControl();cancelDetail();cancelDrawingPrefetch();lastRaster=null;clearPageRasters();if(pdf)await showPage(page,centerAnchor());});
function renderMarks(){const layer=$('marks'),list=$('pins');const all=pdf&&(coldOfflineGrant?offlineAllowed(project):navigator.onLine||offlineAllowed(project))?Offline.allPins(marks,pendingRows,project,drawing,page):[],shown=all.filter(p=>!p.deleted);const contractor=$('mapContractor').value;const filter=$('pinFilter').value,query=searchText($('pinSearch').value),mf=mgFilters(),active=!!contractor||filter!=='all'||!!query||Object.values(mf).some(Boolean);const sig=JSON.stringify([contractor,filter,query,mf,Mg.dayVN(),all.map(p=>[p.id,p.pinCode,p.deleted,p.x,p.y,p.state,p.description,p.version,p.hasAfter,!!p.localAfter,p.pending,p.conflict,p.blocked,p.management,p.translations])]);if(sig===markSignature)return;updateMapContractors(shown);const previousQuick=quickPin;markSignature=sig;layer.replaceChildren();list.replaceChildren();let count=0;const serverNums=Offline.pinLabels(all),counts=new Map();for(const p of shown){const n=String(serverNums.get(p.id)).split('-')[0];counts.set(n,(counts.get(n)||0)+1);}const fullLabel=p=>serverNums.get(p.id)||'…';const compactCounts=new Map();for(const p of shown){const k=Offline.compactPinCode(fullLabel(p));compactCounts.set(k,(compactCounts.get(k)||0)+1);}shown.forEach((p,i)=>{const full=fullLabel(p),code=Offline.compactPinCode(full),num=String(full).split('-')[0],collision=compactCounts.get(code)>1;if(!contractorMatches(p,contractor))return;if(!p.pending&&(filter==='pending'||(filter!=='all'&&filter!==p.state)||(query&&!searchText(p.description).includes(query)&&!searchText(code).includes(query))||!Mg.matches(p,mf)||(mf.dueKind&&Assignment.dueStatus(p).kind!==mf.dueKind)))return;count++;const btn=document.createElement('button');btn.dataset.pinId=p.id;btn.dataset.lifecycle=pinLifecycle(p);btn.className='mark '+p.state+(p.pending&&(p.blocked||p.conflict)?' local-pending':'');btn.style.left=p.x*100+'%';btn.style.top=p.y*100+'%';btn.textContent=p.pending&&(p.blocked||p.conflict)?'…':num;paintMark(btn,p,num);if(counts.get(num)>1&&full.includes('-')){const tag=document.createElement('span');tag.className='pin-suffix';tag.textContent=code.slice(num.length)+(collision?'!':'');btn.append(tag);}btn.title=[p.description,{accepted:'Đã nghiệm thu',overdue:'Quá hạn',improved:'Đã có cải thiện'}[btn.dataset.lifecycle],Mg.summary(p),collision?'Trùng ký hiệu ngắn: '+full:'',p.pending?'Chưa gửi':''].filter(Boolean).join(' · ');btn.setAttribute('aria-label','Ghim '+code+' · '+btn.title);const click=p.pending&&(p.blocked||p.conflict)?()=>{$('queuePanel').open=true;queueStatus();}:work(()=>showQuick(p));btn.onclick=click;layer.append(btn);const row=document.createElement('button');row.className='pinListRow '+(p.pending?'pending':p.state);row.textContent=`${code}${collision?' ⚠':''}. ${p.description} · ${p.pending?(p.conflict?'Xung đột – chưa gửi':p.blocked?'Bị chặn – chưa gửi':'Chờ đồng bộ'):(p.state==='closed'?'Đã nghiệm thu':p.state==='progress'?'Đang xử lý':'Chưa xử lý')}`;const info=[Mg.summary(p),Assignment.dueStatus(p).label].filter(Boolean).join(' · ');if(info){const small=document.createElement('small');small.textContent=info;row.append(small);}if(collision)row.title='Trùng ký hiệu ngắn: '+full;row.onclick=p.pending?click:work(()=>detail(p));list.append(row)});if(previousQuick){const latest=shown.find(x=>x.id===previousQuick.id&&contractorMatches(x,contractor));if(latest&&!$('quickPin').hidden){quickPin=latest;$('quickNote').textContent=latest.description||'Chưa có ghi chú / 暂无备注';renderQuickTranslation(latest);}else if(previousQuick.version||previousQuick.pending)hideQuick();}$('count').textContent=pdf?(active?count+'/'+shown.length:shown.length)+' ghim trên trang'+(shown.some(x=>x.pending)?' · Có bản nháp trên máy':''):'';const due=Assignment.dueCounts(shown.filter(p=>!p.pending&&contractorMatches(p,contractor)));$('duePage').textContent=pdf&&(due.overdue||due.today||due.soon)?`Trang này: ${due.overdue} quá hạn · ${due.today} đến hạn · ${due.soon} sắp hạn${marksCache?' (dữ liệu lưu)':''}`:'';$('clearPinFilter').hidden=!active||!pdf;if(pdf&&count===0&&active){const empty=document.createElement('p');empty.className='muted';empty.textContent='Không có ghim phù hợp / 无匹配问题';list.append(empty);}}
for(const id of filterIds)$(id).oninput=()=>{if(id==='filterContractor')$('mapContractor').value='';renderMarks();};$('pinFilter').onchange=renderMarks;$('pinSearch').oninput=renderMarks;$('clearPinFilter').onclick=()=>{resetPinFilter();renderMarks();};

let pinWatchSequence=0;
function watchPins(){const sequence=++pinWatchSequence;let serverSeen=false;stopPins?.();const p=project,d=drawing,n=page,e=epoch;marks=[];markSignature='';marksCache=true;marksConfirmedAt=0;const key=JSON.stringify([p,d,n]),prepared=offlinePinPages.get(key);if(!navigator.onLine&&offlineAllowed(p)&&prepared){marks=prepared.rows;verifiedPages.add(key);}$('sync').textContent=prepared&&!navigator.onLine?'Ghim lưu tạm — chưa đồng bộ':'Đang kết nối…';renderMarks();if(!navigator.onLine&&offlineAllowed(p)&&!prepared){const u=session.uid,l=loadEpoch;void pinCache().then(c=>c.load({uid:u,projectId:p,drawingId:d,page:n})).then(rows=>{if(!rows||serverSeen||sequence!==pinWatchSequence||l!==loadEpoch||e!==epoch||p!==project||d!==drawing||n!==page||u!==session?.uid||navigator.onLine||!offlineAllowed(p)||!pdf)return;keepOfflinePinPage(key,rows);marks=rows;marksCache=true;verifiedPages.add(key);markSignature='';renderMarks();if(coldOfflineGrant)roleUI();$('sync').textContent='Ghim khôi phục từ thiết bị — chưa đồng bộ';}).catch(()=>{});}if(coldOfflineGrant){stopPins=()=>{pinWatchSequence++;};roleUI();return;}stopPins=watchData(F.query(F.collection(db,'sitecamV8Projects',p,'drawings',d,'pins'),F.where('page','==',n)),s=>{if(sequence!==pinWatchSequence||e!==epoch||p!==project||d!==drawing||n!==page)return;const pk=JSON.stringify([p,d,n]);if(!s.metadata.fromCache){serverSeen=true;verifiedPages.add(pk);}if(s.metadata.fromCache&&(!verifiedPages.has(pk)||!offlineAllowed(p))){marks=[];markSignature='';marksCache=true;hideQuick();renderMarks();$('sync').textContent='Chưa xác nhận dữ liệu trang này';return;}if(s.metadata.fromCache)clearPinMedia();const saved=offlinePinPages.get(pk);if(s.metadata.fromCache&&saved&&offlineAllowed(p)){marks=saved.rows;}else{marks=s.docs.map(x=>x.data()).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites&&offlineAllowed(p)){marksConfirmedAt=Date.now();keepOfflinePinPage(pk,marks);if(s.docChanges().length)scheduleAutomaticOffline();}}marksCache=s.metadata.fromCache;renderMarks();if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)scheduleOfflineReadiness();$('sync').textContent=s.metadata.fromCache?'Dữ liệu tạm — chưa xác nhận kết nối':(syncAutomatic()?'Đã kết nối đồng bộ tức thời':'Dữ liệu đã đọc · bấm Đồng bộ để cập nhật');if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)return observePreparedPage(session.uid,p,d,n,marks,marksConfirmedAt||Date.now());},err=>{if(e===epoch&&p===project&&d===drawing)projectError(err)},{kind:'pins'});}
let pdfCache,pdfLibPromise,lastRaster=null;
const drawingPreviews=createPreviewCache();
function previewScope(doc,n){const f=doc?.fingerprints?.[0],u=session?.uid;if(!u||!f||session.companyIdentity||!offlineAllowed(project))return null;return {uid:u,projectId:project,drawingId:drawing,fingerprint:f,page:n};}
async function saveDrawingPreview(scope,canvas,valid=()=>true){try{if(!scope||!canvas.width||!canvas.height)return;const [w,h]=previewSize(canvas.width,canvas.height),c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{alpha:false});g.fillStyle='white';g.fillRect(0,0,w,h);g.drawImage(canvas,0,0,w,h);const b=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.86));c.width=c.height=1;if(b&&valid()&&scope.uid===session?.uid&&scope.projectId===project&&scope.drawingId===drawing&&offlineAllowed(project))await drawingPreviews.save(scope,b);}catch{}}

// Low-resolution adjacent previews, strictly serial and disposable.
let prefetchTimer=0,prefetchRun=0,prefetchTask=null,prefetchBusy=false;
function cancelDrawingPrefetch(){clearTimeout(prefetchTimer);prefetchRun++;prefetchTask?.cancel();}
function prefetchIdle(){return qualityProfile(quality).prefetch&&!detailBusy&&zoom<=qualityProfile(quality).baseZoom&&!document.hidden&&!draft&&!saveBusy&&!renderBusy&&!nativeStampPending&&!nativeTarget&&!standaloneCamera&&$('scCamera').hidden&&!offlineMutation&&!offlineAutoBusy&&!reportBusy&&!pointers.size;}
function scheduleDrawingPrefetch(){
 cancelDrawingPrefetch();
 if(!syncAutomatic()||!pdf||!qualityProfile(quality).prefetch||!previewScope(pdf,page))return;
 const doc=pdf,n=page,e=epoch,l=loadEpoch,run=prefetchRun;
 const alive=()=>run===prefetchRun&&doc===pdf&&n===page&&e===epoch&&l===loadEpoch&&!!previewScope(doc,n)&&prefetchIdle();
 prefetchTimer=setTimeout(async()=>{
  if(!alive()||prefetchBusy)return;
  prefetchBusy=true;
  try{
   await requireOfflineSpace(2*1024*1024);if(!alive())return;
   for(const next of adjacentPages(n,doc.numPages)){
    if(!alive())return;
    const scope=previewScope(doc,next);
    if(await bootDeadline(drawingPreviews.load(scope),'Preview timeout',300).catch(()=>null))continue;
    if(!alive())return;
    let canvas=null,task=null;
    try{
     const pg=await doc.getPage(next);if(!alive())return;
     const base=pg.getViewport({scale:1}),factor=Math.min(1,1280/Math.max(base.width,base.height));
     const v=pg.getViewport({scale:factor});canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(v.width));canvas.height=Math.max(1,Math.ceil(v.height));
     task=pg.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:v});prefetchTask=task;
     task.onContinue=resume=>{if(alive())setTimeout(()=>{if(alive())resume();else task.cancel();},0);else task.cancel();};
     await task.promise;if(!alive())return;
     await saveDrawingPreview(scope,canvas,alive);
    }catch{}finally{if(prefetchTask===task)prefetchTask=null;if(canvas)canvas.width=canvas.height=1;}
   }
  }catch{}finally{prefetchBusy=false;}
 },1800);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDrawingPrefetch();else scheduleDrawingPrefetch();});
document.addEventListener('pointerdown',cancelDrawingPrefetch,true);
document.addEventListener('keydown',cancelDrawingPrefetch,true);
// Session-only raster cache; never stores pins, photos or PDF bytes.
const pageRasters=new Map();let rasterPixels=0;
function clearPageRasters(){for(const c of pageRasters.values()){c.width=1;c.height=1;}pageRasters.clear();rasterPixels=0;}
function rasterHit(key){const c=pageRasters.get(key);if(c){pageRasters.delete(key);pageRasters.set(key,c);}return c;}
function keepRaster(key,c){const limit=4000000, pixels=c.width*c.height;if(pixels>limit)return false;const previous=pageRasters.get(key);if(previous){rasterPixels-=previous.width*previous.height;previous.width=1;previous.height=1;pageRasters.delete(key);}while(pageRasters.size>=3||rasterPixels+pixels>limit){const k=pageRasters.keys().next().value,old=pageRasters.get(k);rasterPixels-=old.width*old.height;old.width=1;old.height=1;pageRasters.delete(k);}pageRasters.set(key,c);rasterPixels+=pixels;return true;}
function pdfLibrary(){return pdfLibPromise||(pdfLibPromise=import('/sitecam-pdf.mjs?v=6231').catch(e=>{pdfLibPromise=null;throw e}));}
function offlineAllowed(p){if(coldOfflineGrant)return !coldOfflineExpired&&!!session&&session.uid===coldOfflineGrant.uid&&p===coldOfflineGrant.projectId&&drawing===coldOfflineGrant.drawing.id&&Date.now()>=coldOfflineGrant.iat&&Date.now()<coldOfflineGrant.exp;const age=Date.now()-lastAccess?.at;return !!session&&!session.companyIdentity&&lastAccess?.uid===session.uid&&lastAccess.p===p&&Number.isFinite(age)&&age>=0&&age<8*60*60*1000;}

function cacheDb(){return pdfCache||(pdfCache=new Promise((resolve,reject)=>{const req=indexedDB.open('sitecam_internal_pdf_v801',1);req.onupgradeneeded=()=>req.result.createObjectStore('pdf');req.onsuccess=()=>{const d=req.result;d.onversionchange=()=>{d.close();pdfCache=null;};resolve(d)};req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Kho PDF đang bị khóa.'));}).catch(e=>{pdfCache=null;throw e;}));}
// Read one PDF at a time; do not enumerate other users or projects.
let offlineScanRun=0,offlineMutation=false;
const STORAGE_RESERVE=32*1024*1024;
async function offlineStorageEstimate(){
 try{const info=await navigator.storage?.estimate?.();if(Number.isFinite(info?.quota)&&info.quota>0&&Number.isFinite(info?.usage)&&info.usage>=0)return {quota:info.quota,usage:info.usage,free:Math.max(0,info.quota-info.usage)};}catch{}
 return null;
}
async function showOfflineStorage(){
 const u=session?.uid,p=project,e=epoch,info=await offlineStorageEstimate();
 if(e!==epoch||u!==session?.uid||p!==project)return;
 $('offlineStorageStatus').textContent=info?'Kho trình duyệt: '+(info.usage/1048576).toFixed(1)+' MiB đã dùng · còn khoảng '+(info.free/1048576).toFixed(1)+' MiB'+(info.free<STORAGE_RESERVE?' · Bộ nhớ thấp, tạm dừng tải thêm tự động.':''):'Trình duyệt chưa cung cấp ước tính dung lượng.';
}
async function requireOfflineSpace(extra=0){
 const info=await offlineStorageEstimate();
 if(info&&info.free<STORAGE_RESERVE+extra)throw Object.assign(Error('Kho trình duyệt còn ít dung lượng. Tạm dừng tải ngoại tuyến để dành chỗ lưu bản nháp. Không tự xóa dữ liệu.'),{code:'offline_storage_full'});
}
$('offlineStorageCheck').onclick=work(showOfflineStorage);
function resetOfflineLibrary(){cancelOfflineReadiness();if(currentProjectPreparation())renderProjectPreparation();else setOfflineProgress(null,'Ngoại tuyến: chờ mở bản vẽ để kiểm tra',false,{state:'unknown',detail:'Chuẩn bị trước khi đi hiện trường · lưu trên máy trong ngày · đồng bộ cuối ngày.'});if(!currentProjectPreparation())$('offlineBatchStatus').textContent='Một lần chuẩn bị toàn bộ bản vẽ, trang ghim, ảnh và danh mục của công trình đang chọn.';$('offlineAutoStatus').textContent='Bấm Chuẩn bị để tải dữ liệu bản vẽ đang mở; không gửi hàng chờ.';readinessRun++;$('offlineReadinessStatus').textContent='';stopOfflinePhotos('Ảnh chuẩn bị được lưu trên thiết bị trong giới hạn dung lượng và thời hạn.');offlineScanRun++;$('offlineLibraryRows').replaceChildren();$('offlineLibraryStatus').textContent='Chọn công trình và kiểm tra bộ nhớ.';$('offlineLibrary').open=false;}
async function scanOfflineLibrary(){
  if(offlineMutation)return;
  const run=++offlineScanRun,p=needProject(),user=session?.uid,e=epoch,items=[...catalog].sort((a,b)=>Number(b.id===drawing)-Number(a.id===drawing)),root=$('offlineLibraryRows'),status=$('offlineLibraryStatus');
  const alive=()=>run===offlineScanRun&&e===epoch&&p===project&&user===session?.uid;
  root.replaceChildren();
  void showOfflineStorage();
  if(!session||session.companyIdentity){status.textContent='Tài khoản này không hỗ trợ lưu PDF ngoại tuyến.';return;}
  if(navigator.onLine){await api('projectAccess',{projectId:p});if(!alive())return;lastAccess={uid:user,p,at:Date.now()};}
  if(!alive())return;
  if(!offlineAllowed(p)){status.textContent='Cần kết nối mạng để xác nhận quyền.';return;}
  let count=0,total=0,unknown=0;
  status.textContent='Đang kiểm tra bộ nhớ PDF…';
  for(const r of items){
    if(!alive())return;
    let state='missing';
    try{const bytes=await bootDeadline(cacheGet(user+':'+p+':'+r.id+':'+r.size),'Kho PDF phản hồi quá lâu.',3500);if(bytes instanceof Uint8Array&&bytes.length===r.size){state='ready';count++;total+=bytes.length;}}catch(_){state='unknown';unknown++;}
    if(!alive()||!offlineAllowed(p))return;
    const row=document.createElement('div'),label=document.createElement('p'),button=document.createElement('button');label.textContent=r.name+' · '+(r.size/1048576).toFixed(1)+' MiB · '+({ready:'Đã tải PDF',missing:'Chưa tải đủ PDF',unknown:'Không kiểm tra được'})[state];button.type='button';button.textContent=state==='ready'?'Xóa PDF trên máy':'Tải PDF';button.disabled=state==='unknown'||state==='ready'&&r.id===drawing;if(state==='ready'&&r.id===drawing){button.textContent='Đang sử dụng';}button.onclick=work(async()=>{if(!alive()||offlineMutation)return;await changeOfflinePdf(r,state==='ready',p,user,e);});row.append(label,button);root.append(row);
    status.textContent=count+'/'+items.length+' PDF đã tải · '+(total/1048576).toFixed(1)+' MiB'+(unknown?' · '+unknown+' chưa xác định':'');
  }
  if(alive()&&!items.length)status.textContent='Chưa có bản vẽ.';
  try{const info=await navigator.storage?.estimate?.();if(alive()&&Number.isFinite(info?.quota)&&Number.isFinite(info?.usage))status.textContent+=' · Kho trình duyệt còn khoảng '+(Math.max(0,info.quota-info.usage)/1048576).toFixed(0)+' MiB (ước tính)';}catch(_){}
}
async function changeOfflinePdf(r,remove,p,user,e){
  const alive=()=>e===epoch&&p===project&&user===session?.uid&&!!session&&!session.companyIdentity&&catalog.some(x=>x.id===r.id&&x.size===r.size);
  if(!alive()||offlineMutation) return;
  if(remove&&(r.id===drawing||!queueReady||pendingRows.some(x=>x.projectId===p&&x.drawingId===r.id)))return say('Không xóa PDF đang mở hoặc có bản nháp chưa đồng bộ; cần xác nhận hàng chờ trước.');
  if(remove&&!confirm('Chỉ xóa PDF lưu trên thiết bị này? Không xóa ghim, ảnh, bản nháp hoặc bản vẽ trên máy chủ.'))return;
  if(!remove&&!navigator.onLine)throw Error('Cần kết nối mạng để tải PDF.');
  offlineMutation=true;const status=$('offlineLibraryStatus');
  try{
    if(navigator.onLine){await api('projectAccess',{projectId:p});if(!alive())return;lastAccess={uid:user,p,at:Date.now()};}
    if(!alive()||!offlineAllowed(p))throw Error('Cần xác nhận quyền công trình.');
    const key=user+':'+p+':'+r.id+':'+r.size;
    if(remove){
      const db=await cacheDb();if(!alive()||!offlineAllowed(p))return;
      if(r.id===drawing||!queueReady||Offline.list(user).some(x=>x.projectId===p&&x.drawingId===r.id))throw Error('PDF đang sử dụng hoặc còn bản nháp chưa đồng bộ.');
      await new Promise((resolve,reject)=>{const tx=db.transaction('pdf','readwrite');tx.objectStore('pdf').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('Không xóa được PDF.'));tx.onabort=()=>reject(tx.error||Error('Xóa PDF bị hủy.'));});
    }else{
      status.textContent='Đang tải '+r.name+'…';
      await getPdf(r,p,alive,true,(done,size)=>{if(alive())status.textContent='Đang tải '+r.name+' · '+Math.round(done/size*100)+'%';});
    }
  }finally{offlineMutation=false;}
  if(alive())await scanOfflineLibrary();
}
const projectPackagePrefix='sitecam:offline-project:v1:';
let projectPreparation=null;
const projectPackageKey=(u,p)=>projectPackagePrefix+JSON.stringify([u,p]);
function readProjectPackage(u,p){
 if(!u||!p)return null;
 try{
  const raw=localStorage.getItem(projectPackageKey(u,p));if(!raw||raw.length>2000000)return null;
  const v=JSON.parse(raw);
  if(v?.v!==1||v.uid!==u||v.projectId!==p||typeof v.name!=='string'||v.name.length>180||!Array.isArray(v.catalog)||!v.catalog.length||!Array.isArray(v.snapshot?.drawings))return null;
  projectDrawingSignature(v.catalog);
  const directory=Assignment.normalizeDirectory({contractors:v.directory?.contractors,engineers:v.directory?.engineers});
  v.directory={...directory,version:Number.isSafeInteger(v.directory?.version)?v.directory.version:0};
  return v;
 }catch{return null;}
}
function writeProjectPackage(value){
 const raw=JSON.stringify(value);if(raw.length>2000000)throw Error('Thông tin công trình vượt dung lượng lưu trên máy.');
 localStorage.setItem(projectPackageKey(value.uid,value.projectId),raw);
}
function invalidatePreparedProject(u,p,reason){
 if(!u||!p)return false;
 // Check storage directly: an unreadable package must not silently permit an
 // acknowledgement to discard the only durable copy of a pending operation.
 if(!localStorage.getItem(projectPackageKey(u,p)))return false;
 const pack=readProjectPackage(u,p);if(!pack)return false;
 try{projectFreshness.invalidate({uid:u,projectId:p},reason);}
 catch(err){
  // The marker may fail at quota. Preserve all data stores and make the package
  // itself fail closed for the next tab/reload before reporting the failure.
  const invalidatedToken=uid();
  try{writeProjectPackage({...pack,verified:false,preparationToken:invalidatedToken,updatedAt:Date.now()});const saved=readProjectPackage(u,p);if(saved?.verified!==false||saved.preparationToken!==invalidatedToken)throw err;}
  catch{try{localStorage.removeItem(projectPackageKey(u,p));if(localStorage.getItem(projectPackageKey(u,p))===null)projectFreshness.invalidate({uid:u,projectId:p},reason);}catch{}}
  if(u===session?.uid&&p===project)scheduleOfflineReadiness(0);
  throw Object.assign(Error('Chưa lưu được trạng thái cập nhật ngoại tuyến. Dữ liệu chờ gửi vẫn được giữ để thử lại.'),{code:'offline_freshness_unconfirmed',cause:err});
 }
 if(u===session?.uid&&p===project)scheduleOfflineReadiness();
 return true;
}
function directorySignature(value){
 const normalized=Assignment.normalizeDirectory({contractors:value?.contractors,engineers:value?.engineers});
 return JSON.stringify({...normalized,version:Number.isSafeInteger(value?.version)?value.version:0});
}
function observePreparedCatalog(u,p,items){
 const pack=readProjectPackage(u,p);if(!pack)return;
 try{if(!items.length||projectDrawingSignature(pack.catalog)!==projectDrawingSignature(items))invalidatePreparedProject(u,p,'catalog');}
 catch(err){say(err.message||'Chưa xác nhận được danh mục ngoại tuyến.');}
}
function observePreparedDirectory(u,p,value){
 const pack=readProjectPackage(u,p);if(!pack)return;
 try{if(directorySignature(pack.directory)!==directorySignature(value))invalidatePreparedProject(u,p,'directory');}
 catch(err){say(err.message||'Chưa xác nhận được danh mục ngoại tuyến.');}
}
async function observePreparedPage(u,p,d,n,rows,at){
 const e=epoch,job=currentProjectPreparation(),key=JSON.stringify([d,n]);
 try{
  if(job&&job.u===u&&job.p===p){
   const signature=projectPageSignature(rows),read=job.pageReads.get(key);
   job.pageObservations.set(key,signature);
   // Navigation can expose an acknowledged page that this pass has not read
   // yet. Reconcile it at loadPage; a newer observation after that read is a
   // real change and must invalidate the in-flight package.
   if(read===undefined||read===signature)return;
   invalidatePreparedProject(u,p,'pins');
   return;
  }
  if(!readProjectPackage(u,p))return;
  const stored=await (await pinCache()).inspectMetadata({uid:u,projectId:p,drawingId:d,page:n});
  if(u!==session?.uid||e!==epoch||deniedProjects.has(p)||!readProjectPackage(u,p)||!stored||stored.at>at)return;
  const signature=JSON.stringify(rows.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
  if(stored.signature!==signature)invalidatePreparedProject(u,p,'pins');
 }catch(err){say(err.message||'Chưa xác nhận được trang ghim ngoại tuyến.');}
}
function clearProjectPackage(u,p=null){
 if(!u)return;
 try{projectFreshness.clear(u,p===null?undefined:p);}catch{}
 try{if(p!==null){localStorage.removeItem(projectPackageKey(u,p));return;}const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(projectPackagePrefix))continue;try{if(JSON.parse(k.slice(projectPackagePrefix.length))[0]===u)keys.push(k);}catch{}}for(const k of keys)localStorage.removeItem(k);}catch{}
}
window.addEventListener('storage',event=>{if(session&&(event.key?.startsWith(PROJECT_FRESHNESS_PREFIX)||event.key?.startsWith(projectPackagePrefix)))scheduleOfflineReadiness();});
function currentProjectPreparation(){const j=projectPreparation;return j&&j.u===session?.uid&&j.p===project&&j.e===epoch&&!deniedProjects.has(project)?j:null;}
function renderProjectPreparation(){
 const j=currentProjectPreparation();if(!j)return;
 const s=j.progress,c=s?.counts;
 const detail=[j.name||j.p,c?'Bản vẽ '+c.drawingsReady+'/'+c.drawings+' · Trang ghim '+c.pagesReady+' · Ghim đủ ảnh '+c.mediaReady:'Đang đọc danh mục công trình',j.caption||''].filter(Boolean).join('\n');
 const percent=c?Math.min(99,Math.floor(5+90*c.drawingsReady/Math.max(1,c.drawings))):0;
 setOfflineProgress(percent,j.fromSync?'Đang cập nhật ngoại tuyến sau đồng bộ':'Đang chuẩn bị toàn công trình',false,{state:'loading',detail});
 $('offlineBatchStatus').textContent=detail;
}
function stopProjectPreparation(){offlineBatchCancel=true;projectPreparation?.controller.abort();const j=currentProjectPreparation();if(j){j.caption='Đang dừng · phần đã lưu được giữ lại';renderProjectPreparation();}}
async function projectPdfInventory(u,p,items){
 const db=await cacheDb();return new Promise((resolve,reject)=>{const tx=db.transaction('pdf','readonly'),s=tx.objectStore('pdf'),ids=[];for(const r of items){const q=s.getKey(u+':'+p+':'+r.id+':'+r.size);q.onsuccess=()=>{if(q.result!==undefined)ids.push(r.id);};}tx.oncomplete=()=>resolve(ids);tx.onerror=tx.onabort=()=>reject(tx.error||Error('Không kiểm tra được kho PDF.'));});
}
async function readProjectCollection(p,d,n,alive,signal){
 const col=d?F.collection(db,'sitecamV8Projects',p,'drawings',d,'pins'):F.collection(db,'sitecamV8Projects',p,'drawings');
 const rows=[],seen=new Set();let cursor=null;
 for(;;){
  if(!alive())throw new DOMException('Đã dừng chuẩn bị.','AbortError');
  const filters=[...(d?[F.where('page','==',n)]:[]),F.orderBy(F.documentId()),F.limit(200),...(cursor?[F.startAfter(cursor)]:[])];
  const snap=await readServer(F.getDocsFromServer(F.query(col,...filters)),signal);
  if(!alive())throw new DOMException('Đã dừng chuẩn bị.','AbortError');
  if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('Dữ liệu chưa được máy chủ xác nhận.');
  for(const doc of snap.docs){if(seen.has(doc.id))throw Error('Danh sách đang thay đổi. Bấm Chuẩn bị để cập nhật lại.');seen.add(doc.id);rows.push({...doc.data(),id:doc.id});}
  if(snap.docs.length<200)break;
  cursor=snap.docs[snap.docs.length-1];await new Promise(resolve=>setTimeout(resolve,0));
 }
 return d?rows:rows.filter(r=>r.active===true).map(r=>({...r,name:String(r.name||r.id)}));
}
let readinessRun=0,readinessTimer=0,readinessExpiryTimer=0,readinessBusy=false,readinessLastCheck=0;
function cancelOfflineReadiness(){clearTimeout(readinessTimer);clearTimeout(readinessExpiryTimer);readinessTimer=readinessExpiryTimer=0;readinessRun++;readinessBusy=false;}
function offlineActions(){
 const eligible=!!session&&!!pdf&&!!drawing&&!session.companyIdentity&&session.adminOwner!==false&&!deniedProjects.has(project);
 const busy=readinessBusy||offlineAutoBusy||offlineMutation||grantBusy||autoGrantBusy||shellBusy||manualSyncBusy||flushing;
 $('offlineQuickPrepare').disabled=!eligible||busy||!navigator.onLine||!!coldOfflineGrant;
 $('offlineQuickCheck').disabled=!eligible||busy;
 const preparing=!!currentProjectPreparation();$('offlineQuickCheck').hidden=preparing;$('offlineQuickStop').hidden=!preparing;
 $('offlineQuickCheck').setAttribute('aria-busy',String(readinessBusy));
 $('offlineGrantPrepare').disabled=!eligible||!navigator.onLine||!!coldOfflineGrant||grantBusy||manualSyncBusy||flushing||offlineMutation||shellBusy;
}
function scheduleOfflineReadiness(delay=300){
 clearTimeout(readinessTimer);
 if(!session||!pdf||!drawing||document.hidden||offlineAutoBusy||offlineMutation)return;
 const u=session.uid,p=project,d=drawing,n=page,e=epoch,l=loadEpoch,doc=pdf;
 readinessTimer=setTimeout(()=>{
  readinessTimer=0;
  if(u!==session?.uid||p!==project||d!==drawing||n!==page||e!==epoch||l!==loadEpoch||doc!==pdf||document.hidden||offlineAutoBusy||offlineMutation)return;
  void checkOfflineReadiness({automatic:true});
 },Math.max(0,delay));
}
async function checkDrawingOfflineReadiness({automatic=false}={}){
 const run=++readinessRun,p=project,d=drawing,n=page,e=epoch,l=loadEpoch,u=session?.uid,doc=pdf,status=$('offlineReadinessStatus');
 clearTimeout(readinessTimer);clearTimeout(readinessExpiryTimer);readinessTimer=readinessExpiryTimer=0;
 const alive=()=>run===readinessRun&&e===epoch&&l===loadEpoch&&p===project&&d===drawing&&n===page&&u===session?.uid&&doc===pdf&&!deniedProjects.has(p);
 if(!doc||!session){setOfflineProgress(null,'Ngoại tuyến: mở bản vẽ để kiểm tra',false,{state:'unknown',detail:'Trước khi đi hiện trường: chuẩn bị dữ liệu. Cuối ngày: bấm Đồng bộ.'});offlineActions();return;}
 if(session.companyIdentity){status.textContent='Tài khoản cấp công ty cần kết nối mạng; chưa hỗ trợ mở lại ngoại tuyến.';setOfflineProgress(null,'Ngoại tuyến: tài khoản này cần có mạng',false,{state:'unknown',detail:status.textContent});offlineActions();return;}
 readinessBusy=true;offlineActions();status.textContent='Đang kiểm tra dữ liệu đã lưu trên máy…';
 setOfflineProgress(null,'Ngoại tuyến: đang kiểm tra dữ liệu đã lưu',false,{state:'loading',detail:'Kiểm tra trên thiết bị · không gửi hàng chờ hoặc tải dữ liệu công trình.'});
 try{
  if(!offlineAllowed(p)){
   status.textContent='Quyền ngoại tuyến đã hết hạn hoặc chưa được xác nhận. Kết nối mạng và bấm Chuẩn bị ngoại tuyến.';
   setOfflineProgress(null,'Ngoại tuyến: cần xác nhận lại quyền',false,{state:'expired',detail:status.textContent});return;
  }
  const r=catalog.find(x=>x.id===d),now=Date.now(),input={checkedAt:now,scopeLabel:(r?.name||d)+' · trang '+n,pdfReady:null,shellReady:null,grantValid:false,grantState:'missing',resumeReady:false,pinPages:0,totalPages:doc.numPages,currentPageReady:false,mediaReady:0,mediaTotal:0,pending:queueReady?pendingRows.filter(x=>x.projectId===p).length:undefined};
  let records=[],current=null,currentRecord=null,grant=null;const mediaExpiries=[];
  const tasks=await Promise.allSettled([
   (async()=>{if(!r)return false;const bytes=await bootDeadline(cacheGet(u+':'+p+':'+r.id+':'+r.size),'Kho PDF phản hồi quá lâu.',3500);return bytes instanceof Uint8Array&&bytes.length===r.size;})(),
   (async()=>{const cache=await pinCache();return bootDeadline(cache.loadDrawing({uid:u,projectId:p,drawingId:d}),'Kho ghim phản hồi quá lâu.',3500);})(),
   bootDeadline(Push.shellStatus(false),'Kiểm tra chương trình quá lâu.',5000),
   (async()=>{const {OFFLINE_TRUSTED_KEY}=await import('/internal_offline_trust.mjs');return inspectStoredOfflineGrant({storage:localStorage,publicKey:OFFLINE_TRUSTED_KEY,uid:u,projectId:p,drawingId:d,now});})()
  ]);
  if(!alive())return;if(!offlineAllowed(p))throw Error('Quyền ngoại tuyến đã hết hạn. Bấm Chuẩn bị khi có mạng.');
  if(tasks[0].status==='fulfilled')input.pdfReady=tasks[0].value;else input.pdfError=true;
  if(tasks[1].status==='fulfilled'){
   records=tasks[1].value.filter(x=>x.page>=1&&x.page<=doc.numPages);input.pinPages=records.length;currentRecord=records.find(x=>x.page===n);current=currentRecord?.rows||null;input.currentPageReady=!!current;
  }else input.pinError=true;
  if(tasks[2].status==='fulfilled')input.shellReady=tasks[2].value.ok===true;else input.shellError=true;
  if(tasks[3].status==='fulfilled'){
   const result=tasks[3].value;grant=result.grant;
   input.grantState=result.state;input.grantExpiresAt=result.expiresAt;
   input.grantValid=result.state==='valid'&&grant?.drawing?.size===r?.size;
   if(result.state==='valid'&&!input.grantValid)input.grantState='missing';
   if(input.grantValid)input.grantMinutes=Math.max(0,Math.floor((grant.exp-Date.now())/60000));
  }else input.grantError=true;
  try{const resume=JSON.parse(localStorage.getItem('sitecam:offline-resume:v1'));input.resumeReady=resume?.uid===u&&resume.projectId===p&&resume.drawingId===d;}catch{input.resumeReady=false;}
  const targets=(current||[]).filter(x=>!x.deleted&&(x.hasBefore||x.hasAfter||x.legacyImported));input.mediaTotal=targets.length;
  if(current&&targets.length){
   try{const photos=await photoCache();
    for(const pin of targets){
     if(!alive())return;if(!offlineAllowed(p))throw Error('offline_expired');
     const stored=await bootDeadline(photos.inspect({uid:u,projectId:p,drawingId:d,pinId:pin.id,version:pin.version}),'Kho ảnh phản hồi quá lâu.',2500),v=stored?.media;
     if(v&&(!pin.hasBefore||!!v.before)&&(!pin.hasAfter||!!v.after)&&(!pin.legacyImported||!!normalizeReportLegacy(v.legacy))){input.mediaReady++;mediaExpiries.push(stored.expiresAt);}
    }
   }catch{input.photoError=true;}
  }
  if(!alive())return;if(!offlineAllowed(p))throw Error('Quyền ngoại tuyến đã hết hạn. Bấm Chuẩn bị khi có mạng.');
  if(current&&!marksCache&&verifiedPages.has(JSON.stringify([p,d,n]))&&currentRecord.at<=marksConfirmedAt){
   const signature=rows=>JSON.stringify(rows.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
   input.currentPageStale=signature(current)!==signature(marks);
  }
  input.checkedAt=Date.now();
  if(records.some(x=>x.at+8*3600000<=input.checkedAt))input.pinError=true;
  if(mediaExpiries.some(x=>x<=input.checkedAt))input.photoError=true;
  const result=summarizeOfflineReadiness(input),time=new Date(input.checkedAt).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'});
  const name=Array.from(r?.name||d),shortName=name.length>32?name.slice(0,29).join('')+'…':name.join('');
  const missing=[];
  if(input.pdfReady!==true)missing.push('PDF');
  if(input.shellReady!==true)missing.push('chương trình');
  if(result.grantState!=='valid')missing.push('quyền');
  if(input.resumeReady!==true)missing.push('ghi nhớ bản vẽ');
  if(!input.currentPageReady)missing.push('ghim trang này');
  const counts=result.counts,lines=[shortName+' · T'+n+' · '+time,'Ghim '+(counts.pinPages??'?')+'/'+(counts.totalPages??'?')+' trang · Ảnh T'+n+': '+(input.currentPageReady?(counts.mediaReady??'?')+'/'+(counts.mediaTotal??'?'):'chưa rõ')];
  if(missing.length)lines.push('Cần bổ sung: '+missing.join(', '));
  if(input.currentPageStale)lines.push('Có ghim mới · cần chuẩn bị lại');
  if(result.state==='expired')lines.push('Cần chuẩn bị lại khi có mạng');
  if(result.state==='unknown')lines.push('Chưa kiểm tra đủ · xem chi tiết ở nút Wi-Fi');
  const headline={ready:'Ngoại tuyến: sẵn sàng trang này',expired:'Ngoại tuyến: quyền đã hết hạn',unknown:'Ngoại tuyến: chưa xác nhận'}[result.state]||result.headline;
  status.textContent=result.lines.join('\n');$('offlineProgressDetail').title=result.detail;
  setOfflineProgress(result.percent,headline,result.ready,{state:result.state,detail:lines.join('\n')});readinessLastCheck=input.checkedAt;
  const expiry=Math.min(...[grant?.exp,...records.map(x=>x.at+8*3600000),...mediaExpiries].filter(x=>Number.isSafeInteger(x)));
  if(Number.isFinite(expiry))readinessExpiryTimer=setTimeout(()=>{if(alive())scheduleOfflineReadiness(0);},Math.max(1,expiry-Date.now()+5));
  return {...result,diskPages:result.counts.pinPages,readyMedia:result.counts.mediaReady,targets:result.counts.mediaTotal};
 }catch(err){
  if(alive()){status.textContent='Chưa kiểm tra được đầy đủ: '+(labels[err.message]||err.message);setOfflineProgress(null,'Ngoại tuyến: chưa xác nhận đầy đủ',false,{state:'unknown',detail:status.textContent});}
 }finally{if(run===readinessRun){readinessBusy=false;offlineActions();}}
}
async function checkOfflineReadiness(options={}){return readProjectPackage(session?.uid,project)?checkProjectOfflineReadiness(options):checkDrawingOfflineReadiness(options);}
async function checkProjectOfflineReadiness(){
 const run=++readinessRun,u=session?.uid,p=project,e=epoch,sourceCatalog=catalog,status=$('offlineReadinessStatus');
 clearTimeout(readinessTimer);clearTimeout(readinessExpiryTimer);readinessTimer=readinessExpiryTimer=0;
 const alive=()=>run===readinessRun&&u===session?.uid&&p===project&&e===epoch&&catalog===sourceCatalog&&!deniedProjects.has(p);
 if(!u||!p||session.companyIdentity)return;
 const pack=readProjectPackage(u,p),items=[...catalog];
 if(!pack){status.textContent='Chưa có lượt chuẩn bị toàn bộ công trình trên thiết bị này. Bấm Chuẩn bị ngoại tuyến khi có mạng để lưu toàn bộ bản vẽ, ghim và ảnh.';setOfflineProgress(null,'Ngoại tuyến: chưa chuẩn bị toàn công trình',false,{state:'partial',detail:(joinedRows.find(x=>x.id===p)?.name||p)+'\n'+status.textContent});offlineActions();return;}
 if(!offlineAllowed(p)){setOfflineProgress(null,'Ngoại tuyến: cần xác nhận lại quyền',false,{state:'expired',detail:pack.name+'\nKết nối mạng và bấm Chuẩn bị ngoại tuyến.'});offlineActions();return;}
 readinessBusy=true;offlineActions();
 setOfflineProgress(null,'Đang kiểm tra công trình đã lưu',false,{state:'loading',detail:pack.name+'\nĐọc danh sách lưu trên thiết bị · không tải lại PDF hoặc ảnh.'});
 try{
  const tasks=await Promise.allSettled([
   bootDeadline((async()=> (await pinCache()).inventory({uid:u,projectId:p}))(),'Kiểm tra ghim công trình quá thời gian.',8000),
   bootDeadline((async()=> (await photoCache()).inventory({uid:u,projectId:p}))(),'Kiểm tra ảnh công trình quá thời gian.',8000),
   bootDeadline(projectPdfInventory(u,p,items),'Kiểm tra kho PDF quá thời gian.',8000),bootDeadline(Push.shellStatus(false),'Kiểm tra chương trình quá thời gian.',5000),
   (async()=>{const {OFFLINE_TRUSTED_KEY}=await import('/internal_offline_trust.mjs');const rows=[];for(const r of items){if(!alive())return [];const result=await inspectStoredOfflineGrant({storage:localStorage,publicKey:OFFLINE_TRUSTED_KEY,uid:u,projectId:p,drawingId:r.id,now:Date.now()});rows.push({drawingId:r.id,size:result.grant?.drawing?.size,state:result.state,expiresAt:result.expiresAt});}return rows;})()
  ]);
  if(!alive())return;
  if(!offlineAllowed(p))throw Error('Quyền ngoại tuyến đã hết hạn. Kết nối mạng và chuẩn bị lại.');
  const read=i=>tasks[i].status==='fulfilled'?tasks[i].value:[];
  const pins=read(0),photos=read(1),pdfIds=read(2),grants=read(4),shellReady=tasks[3].status==='fulfilled'&&tasks[3].value.ok===true;
  let resumeDrawingId='';try{const v=JSON.parse(localStorage.getItem('sitecam:offline-resume:v1'));if(v?.uid===u&&v.projectId===p)resumeDrawingId=v.drawingId;}catch{}
  const current=pins.find(r=>r.drawingId===drawing&&r.page===page);
  const signature=JSON.stringify(marks.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
  const stale=!!current&&!marksCache&&verifiedPages.has(JSON.stringify([p,drawing,page]))&&current.at<=marksConfirmedAt&&current.signature!==signature;
  const now=Date.now(),directoryReady=Number.isSafeInteger(pack.directoryAt)&&now>=pack.directoryAt&&now-pack.directoryAt<8*3600000;
  const result=summarizeProjectInventory({manifest:pack,scope:{uid:u,projectId:p},catalog:items,pinInventory:pins,photoInventory:photos,pdfDrawingIds:pdfIds,grants,shellReady,resumeDrawingId,currentPageStale:stale,directoryReady,storageError:tasks.some(r=>r.status==='rejected'),freshness:projectFreshness.read({uid:u,projectId:p}),now});
  if(!alive())return;
  const c=result.counts,time=new Date(now).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'});
  const labels={manifest:'thông tin công trình',catalog:'danh mục mới',directory:'nhà thầu/kỹ sư',shell:'chương trình',resume:'bản vẽ mở lại',pdf:'PDF',grants:'quyền ngoại tuyến',pins:'trang ghim',media:'ảnh/thông tin nguồn',stale:'ghim vừa cập nhật',updates:'dữ liệu mới sau lần chuẩn bị',verification:'lượt chuẩn bị chưa hoàn tất',storage:'kiểm tra bộ nhớ'};
  const missing=[...new Set(result.missing.map(k=>labels[k]||k))];
  const name=Array.from(pack.name||p),shortName=name.length>32?name.slice(0,29).join('')+'…':name.join('');$('offlineProgressDetail').title=pack.name;
  const preparedAt=Number.isSafeInteger(pack.snapshot?.checkedAt)?new Date(pack.snapshot.checkedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'';
  const details=[shortName+' · kiểm tra '+time,'PDF '+c.pdfReady+'/'+c.drawings+' · Trang ghim '+c.pagesReady+'/'+(result.pagesKnown?c.pages:'?')+' · Ghim ảnh '+c.mediaReady+'/'+(result.mediaKnown?c.media:'?')];
  if(preparedAt)details.push('Lượt lưu trên máy: '+preparedAt);
  if(!result.ready&&missing.length)details.push('Cần bổ sung: '+missing.join(', '));
  const headline=result.ready?'Ngoại tuyến: sẵn sàng toàn công trình':result.state==='expired'?'Ngoại tuyến: quyền/dữ liệu đã hết hạn':result.state==='unknown'?'Ngoại tuyến: chưa xác nhận công trình':result.missing.includes('updates')?'Ngoại tuyến: có dữ liệu mới, cần cập nhật':'Ngoại tuyến: công trình đã lưu một phần';
  setOfflineProgress(result.percent,headline,result.ready,{state:result.state,detail:details.join('\n')});
  status.textContent=[pack.name,...details.slice(1),'Quyền: '+c.grantsReady+'/'+c.drawings+' bản vẽ','Danh mục: '+pack.directory.contractors.length+' nhà thầu · '+pack.directory.engineers.length+' kỹ sư',...result.drawings.map(r=>(items.find(x=>x.id===r.id)?.name||r.id)+': '+r.pagesReady+'/'+(r.pages??'?')+' trang · '+r.mediaReady+'/'+r.media+' ghim đủ ảnh'),result.ready?'Đã kiểm tra toàn bộ bản vẽ trong công trình theo lượt chuẩn bị đã lưu.':'Phần đã lưu vẫn được giữ. Bấm Chuẩn bị ngoại tuyến để tiếp tục bổ sung.'].join('\n');
  readinessLastCheck=now;
  if(Number.isSafeInteger(result.expiresAt)&&result.expiresAt>now)readinessExpiryTimer=setTimeout(()=>{if(alive())scheduleOfflineReadiness(0);},Math.max(1,result.expiresAt-Date.now()+5));
  return result;
 }catch(err){if(alive()){status.textContent='Chưa kiểm tra được công trình: '+(err.message||err);setOfflineProgress(null,'Ngoại tuyến: chưa xác nhận công trình',false,{state:'unknown',detail:status.textContent});}}
 finally{if(run===readinessRun){readinessBusy=false;offlineActions();}}
}
$('offlineReadiness').onclick=work(()=>checkDrawingOfflineReadiness());
$('offlineQuickCheck').onclick=work(()=>checkProjectOfflineReadiness());
$('offlineQuickPrepare').onclick=work(()=>prepareProjectPdfs());
$('offlineQuickStop').onclick=stopProjectPreparation;
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(readinessTimer);}else if(Date.now()-readinessLastCheck>5000)scheduleOfflineReadiness();});
let offlineAutoBusy=false;
async function prepareOfflineCurrent(automatic=false){
 if(manualSyncBusy||flushing||offlineAutoBusy||grantBusy||autoGrantBusy||offlineMutation||shellBusy||$('offlinePreparePhotos').disabled||$('offlinePreparePins').disabled||$('offlineGrantPrepare').disabled)return;
 const status=$('offlineAutoStatus'),advanced=$('offlineAdvanced'),button=$('offlineAutoPrepare');
 const u=session?.uid,p=project,d=drawing,n=page,e=epoch,l=loadEpoch,doc=pdf,r=catalog.find(x=>x.id===d);
 if(!u||!r||!doc||!['member','admin'].includes(session.role)||session.companyIdentity||coldOfflineGrant||!navigator.onLine){status.textContent='Mở bản vẽ bằng tài khoản được cấp quyền khi có mạng.';return;}
 const alive=()=>navigator.onLine&&u===session?.uid&&p===project&&d===drawing&&n===page&&e===epoch&&l===loadEpoch&&doc===pdf&&(!automatic||autoPrepareEnabled()&&!document.hidden);
 const check=()=>{if(!alive())throw Error('Đã đổi trang, bản vẽ hoặc mất mạng. Hãy chuẩn bị lại.');};
 cancelOfflineReadiness();offlineAutoBusy=true;button.disabled=true;advanced.inert=true;offlineActions();
 const step=(index,text)=>{status.textContent=index+'/6 · '+text;setOfflineProgress(Math.min(95,(index-1)*18),'Đang chuẩn bị bản vẽ · '+text,false,{state:'loading',detail:r.name+' · không gửi hàng chờ'});};
 try{
  if(automatic===true){await requireOfflineSpace();check();}
  step(1,'Cấp quyền ngoại tuyến…');if(!await prepareOfflineGrant())throw Error($('offlineGrantStatus').textContent);check();
  step(2,'Kiểm tra chương trình…');if(!await checkShell(false)&&!await checkShell(true))throw Error($('offlineShellStatus').textContent);check();
  step(3,'Lưu PDF…');await getPdf(r,p,alive,true);check();
  step(4,'Lưu ghim…');await prepareOfflinePins(automatic===true);check();
  step(5,'Lưu ảnh trang hiện tại…');await prepareOfflinePhotos();check();
  step(6,'Kiểm tra dữ liệu đã lưu…');const result=await checkDrawingOfflineReadiness();check();
  if(!result?.restartReady)throw Error('Chưa đủ điều kiện mở lại ngoại tuyến. Xem kiểm tra chi tiết.');
  try{localStorage.setItem('sitecam:offline-page:'+JSON.stringify([u,p,d]),String(n));}catch{}
  status.textContent='Sẵn sàng thử mở lại ngoại tuyến · '+result.diskPages+'/'+doc.numPages+' trang ghim · '+result.readyMedia+'/'+result.targets+' ghim có đủ ảnh trang này'+(result.diskPages!==doc.numPages||result.readyMedia!==result.targets?' · Một phần dữ liệu chưa lưu.':'')+'.';
  if(!automatic)advanced.open=false;
  if(autoPrepareEnabled())scheduleProjectOffline();
  return true;
 }catch(err){if(u===session?.uid&&p===project&&d===drawing&&n===page&&l===loadEpoch){status.textContent='Chưa hoàn tất: '+(labels[err.message]||err.message);if($('offlineProgress').dataset.state==='loading')setOfflineProgress(null,'Ngoại tuyến: chuẩn bị chưa hoàn tất',false,{state:'partial',detail:status.textContent});if(!automatic)advanced.open=true;}}
 finally{const changed=u!==session?.uid||p!==project||d!==drawing||n!==page||e!==epoch||l!==loadEpoch||doc!==pdf;offlineAutoBusy=false;button.disabled=false;advanced.inert=false;offlineActions();if(changed&&session&&pdf)scheduleOfflineReadiness(0);}
}
$('offlineAutoPrepare').onclick=work(()=>prepareOfflineCurrent(false));
// Opt-in per device. Prepare only the visible drawing after a quiet period.
let autoPrepareTimer=0,autoPrepareLast='',autoPrepareAt=0,autoPrepareSignature='';
const autoPrepareKey='sitecam:automatic-offline:v1';
const autoPrepareEnabled=()=>{if(!syncAutomatic())return false;try{return localStorage.getItem(autoPrepareKey)!=='0';}catch{return false;}};
$('offlineAutomatic').checked=autoPrepareEnabled();$('offlineAutomatic').disabled=!syncAutomatic();
$('offlineAutomatic').onchange=()=>{try{localStorage.setItem(autoPrepareKey,$('offlineAutomatic').checked?'1':'0');}catch{$('offlineAutomatic').checked=false;}scheduleAutomaticOffline();scheduleProjectOffline();};
function scheduleAutomaticOffline(){
 clearTimeout(autoPrepareTimer);scheduleProjectOffline();
 if(manualSyncBusy||flushing||!autoPrepareEnabled()||document.hidden||!navigator.onLine||coldOfflineGrant||!pdf||!['member','admin'].includes(session?.role)||session.companyIdentity)return;
 const u=session.uid,p=project,d=drawing,n=page,l=loadEpoch,e=epoch,doc=pdf;
 const key=JSON.stringify([u,p,d,n]);
 const signature=JSON.stringify(marks.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 if(key===autoPrepareLast&&signature===autoPrepareSignature&&Date.now()-autoPrepareAt<15*60000)return;
 autoPrepareTimer=setTimeout(async()=>{
  if(!autoPrepareEnabled()||document.hidden||!navigator.onLine||coldOfflineGrant||e!==epoch||l!==loadEpoch||u!==session?.uid||p!==project||d!==drawing||n!==page||doc!==pdf)return;
  if(manualSyncBusy||flushing||draft||saveBusy||renderBusy||nativeStampPending||nativeTarget||!$('scCamera').hidden||offlineAutoBusy||offlineMutation||grantBusy||autoGrantBusy||shellBusy||$('offlinePreparePhotos').disabled||$('offlinePreparePins').disabled||$('offlineGrantPrepare').disabled){scheduleAutomaticOffline();return;}
  autoPrepareLast=key;autoPrepareSignature=signature;autoPrepareAt=Date.now();
  const ready=await prepareOfflineCurrent(true);
  if(!ready){scheduleProjectOffline();autoPrepareLast='';autoPrepareAt=0;if(navigator.onLine&&autoPrepareEnabled()&&!document.hidden)setTimeout(scheduleAutomaticOffline,30000);}
  else scheduleProjectOffline();
 },15000);
}
window.addEventListener('online',scheduleAutomaticOffline);
document.addEventListener('visibilitychange',scheduleAutomaticOffline);

let offlineBatchCancel=false;
let projectAutoTimer=0,projectAutoKey='',projectAutoAt=0,projectAutoRunning=false;
function scheduleProjectOffline(){
 if(manualSyncBusy||flushing||!autoPrepareEnabled()||!navigator.onLine||document.hidden||!project||!catalog.length||!['member','admin'].includes(session?.role)||session.companyIdentity||coldOfflineGrant)return;
 if(projectAutoRunning||projectAutoTimer)return;
 const u=session.uid,p=project,e=epoch,key=JSON.stringify([u,p,catalog.map(r=>[r.id,r.size]).sort()]);
 if(key===projectAutoKey&&Date.now()-projectAutoAt<30*60000)return;
 if(!offlineMutation)setOfflineProgress(null,'Ngoại tuyến: đang chờ tự động tải');
 projectAutoTimer=setTimeout(async()=>{
  projectAutoTimer=0;
  if(!autoPrepareEnabled()||!navigator.onLine||document.hidden||u!==session?.uid||p!==project||e!==epoch){scheduleProjectOffline();return;}
  if(manualSyncBusy||flushing||!pdf||!drawing||draft||saveBusy||renderBusy||nativeStampPending||nativeTarget||!$('scCamera').hidden||offlineAutoBusy||offlineMutation||grantBusy||autoGrantBusy||shellBusy){scheduleProjectOffline();return;}
  projectAutoRunning=true;
  try{const done=await prepareProjectPdfs();if(u===session?.uid&&p===project&&e===epoch){projectAutoKey=key;projectAutoAt=Date.now()-(done?0:29*60000);}}finally{projectAutoRunning=false;}
  if(navigator.onLine&&autoPrepareEnabled())setTimeout(scheduleProjectOffline,65000);
 },3000);
}
setInterval(scheduleProjectOffline,60000);
window.addEventListener('online',scheduleProjectOffline);
document.addEventListener('visibilitychange',scheduleProjectOffline);
let autoShellBusy=false,autoShellAt=0;
async function ensureLatestOfflineShell(){
 if(manualSyncBusy||flushing||!syncAutomatic()||autoShellBusy||shellBusy||!navigator.onLine||document.hidden||Date.now()-autoShellAt<60000)return;
 autoShellBusy=true;autoShellAt=Date.now();
 try{if(!await checkShell(false)&&!await checkShell(true)){autoShellAt=0;setTimeout(()=>void ensureLatestOfflineShell(),30000);}}finally{autoShellBusy=false;}
}
window.addEventListener('online',()=>void ensureLatestOfflineShell());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void ensureLatestOfflineShell();});
$('offlineBatchStop').onclick=stopProjectPreparation;
function setOfflineProgress(value,message,ready=false,{state,detail}={}){
 const el=$('offlineProgress'),bar=$('offlineProgressBar');if(!el||!bar)return;
 const n=value===null?null:Math.max(0,Math.min(ready?100:99,Math.floor(value)));
 el.dataset.ready=String(ready);el.dataset.state=state||(ready?'ready':n===null?'unknown':'loading');
 const toggle=$('fieldDataToggle');toggle.dataset.offlineState=el.dataset.state;
 toggle.title=message+(n===null?'':' · '+n+'%');
 toggle.setAttribute('aria-label','Thông tin đồng bộ và ngoại tuyến · '+toggle.title);
 const prepare=$('offlineQuickPrepare');prepare.setAttribute('aria-busy',String(n!==null&&!ready&&!!currentProjectPreparation()));
 bar.value=n??0;bar.hidden=n===null;$('offlineProgressPercent').textContent=n===null?'':n+'%';$('offlineProgressText').textContent=message;
 if(detail!==undefined)$('offlineProgressDetail').textContent=detail;
}

async function prepareProjectPdfs({syncContext=null}={}){
 const status=$('offlineBatchStatus'),stop=$('offlineBatchStop'),advanced=$('offlineAdvanced'),button=$('offlineBatchPrepare');
 const fromSync=!!syncContext&&syncContext.uid===session?.uid&&syncContext.isCurrent();
 if(syncContext&&!fromSync)return false;
 if(offlineAutoBusy||offlineMutation||grantBusy||autoGrantBusy||shellBusy||(manualSyncBusy&&!fromSync)||flushing)return false;
 const u=session?.uid,p=project,e=epoch,request=grantRequest;
 if(!u||!p||!catalog.length||!['member','admin'].includes(session.role)||session.companyIdentity||coldOfflineGrant||!navigator.onLine){status.textContent='Chọn công trình được cấp quyền khi có mạng.';return;}
 const controller=new AbortController(),signal=controller.signal;
 const parentAbort=()=>controller.abort();
 if(syncContext?.signal?.aborted)controller.abort();else syncContext?.signal?.addEventListener('abort',parentAbort,{once:true});
 const scope=()=>u===session?.uid&&p===project&&e===epoch&&!deniedProjects.has(p);
 const alive=()=>scope()&&request===grantRequest&&navigator.onLine&&!signal.aborted&&!offlineBatchCancel&&(!syncContext||syncContext.isCurrent());
 const check=()=>{if(!alive())throw new DOMException('Đã dừng chuẩn bị công trình.','AbortError');};
 const oldPack=readProjectPackage(u,p);
 const job={u,p,e,controller,fromSync,packageToken:uid(),pageReads:new Map(),pageObservations:new Map(),name:joinedRows.find(x=>x.id===p)?.name||p,caption:'Đang kiểm tra quyền và danh mục bản vẽ',progress:null};
 let pack=null,result=null,error=null,lastCheckpoint=0,packageWritten=false,items=[],pins,photos,grantStoreForProject;
 const ownsPackage=()=>{const current=readProjectPackage(u,p);return packageWritten?current?.preparationToken===job.packageToken:!!current===!!oldPack&&(current?.preparationToken??null)===(oldPack?.preparationToken??null);};
 const checkPackageOwner=()=>{if(!ownsPackage())throw Error('Một lượt chuẩn bị khác đã thay đổi gói ngoại tuyến. Phần đã lưu được giữ lại; hãy kiểm tra và chuẩn bị lại.');};
 cancelOfflineReadiness();projectPreparation=job;offlineMutation=true;offlineBatchCancel=false;stop.hidden=false;button.disabled=true;$('offlineAutoPrepare').disabled=true;advanced.inert=true;offlineActions();renderManualSync();renderProjectPreparation();
 const checkpoint=async snapshot=>{
  check();
  const previous=new Map((pack?.snapshot?.drawings||oldPack?.snapshot?.drawings||[]).map(r=>[r.id,r]));
  const adjusted={...snapshot,drawings:snapshot.drawings.map(r=>({...r,pages:r.pages??(previous.get(r.id)?.size===r.size?previous.get(r.id)?.pages:null)}))};
  pack={...pack,snapshot:adjusted,updatedAt:Date.now(),verified:false};
  const force=['shared','drawing','complete','stopped','cancelled'].includes(snapshot.stage);
  if(force||Date.now()-lastCheckpoint>750){checkPackageOwner();writeProjectPackage(pack);packageWritten=true;checkPackageOwner();lastCheckpoint=Date.now();}
 };
 const caption=s=>{
  const name=items.find(r=>r.id===s.drawingId)?.name||'';
  const phase={shared:'Lưu chương trình và danh mục',drawing:'Chuẩn bị PDF và quyền',page:'Lưu ghim',media:'Lưu ảnh và thông tin báo cáo',verify:'Kiểm tra dữ liệu đã lưu',complete:'Đang xác nhận kết quả toàn công trình',stopped:'Đã dừng ở phần chưa hoàn tất',cancelled:'Đã dừng'}[s.stage]||'Đang chuẩn bị';
  return [phase,name,s.page?'Trang '+s.page:''].filter(Boolean).join(' · ');
 };
 try{
  let freshnessAtStart=projectFreshness.read({uid:u,projectId:p});
  if(!freshnessAtStart.known)freshnessAtStart=projectFreshness.invalidate({uid:u,projectId:p},'catalog');
  if(oldPack)writeProjectPackage({...oldPack,verified:false,updatedAt:Date.now()});
  const access=await api('projectAccess',{projectId:p},signal);check();lastAccess={uid:u,p,at:Date.now()};
  const {OFFLINE_TRUSTED_KEY,sameOfflineKey}=await import('/internal_offline_trust.mjs');check();
  if(!sameOfflineKey(OFFLINE_TRUSTED_KEY,grantPublicKey))throw Error('Chưa cấu hình khóa tin cậy ngoại tuyến.');
  const dir=Assignment.directoryOf(access.project),directory={...Assignment.normalizeDirectory({contractors:dir.contractors,engineers:dir.engineers}),version:dir.version};
  items=await readProjectCollection(p,null,null,alive,signal);check();
  if(!items.length)throw Error('Công trình chưa có bản vẽ đang sử dụng.');
  projectDrawingSignature(items);
  items.sort((a,b)=>Number(b.id===drawing)-Number(a.id===drawing)||a.name.localeCompare(b.name,'vi'));
  catalog=items;refreshDrawingOptions($('drawings').value||drawing);sharedDirectory=directory;refreshDirectoryOptions();
  job.name=String(access.project?.name||job.name).slice(0,180);
  pack={v:1,uid:u,projectId:p,name:job.name,directory,directoryAt:Date.now(),catalog:items.map(r=>({id:r.id,name:String(r.name||r.id),size:r.size})),freshnessToken:freshnessAtStart.token,preparationToken:job.packageToken,updatedAt:Date.now(),verified:false,snapshot:null};
  [pins,photos,grantStoreForProject]=await Promise.all([pinCache(),photoCache(),offlineGrantStore()]);check();
  await pins.pruneExpired({uid:u,projectId:p});check();await photos.pruneExpired({uid:u,projectId:p});check();
  result=await runProjectPreparation({
   scope:{uid:u,projectId:p},drawings:items,isCurrent:alive,checkpoint,
   shouldStop:err=>['project_forbidden','member_blocked','permission-denied','not_found','offline_storage_full'].includes(err.code||err.message)||err.name==='QuotaExceededError',
   onProgress:s=>{job.progress=s;job.caption=caption(s);if(scope())renderProjectPreparation();syncContext?.progress({message:'Đang cập nhật ngoại tuyến · '+job.caption});},
   prepareShared:async()=>{
    check();if(!await checkShell(false)&&!await checkShell(true))throw Error('Chưa lưu đủ chương trình ngoại tuyến.');check();
    return {ready:true,expiresAt:pack.directoryAt+8*3600000};
   },
   prepareDrawing:async r=>{
    check();job.caption='Đang chuẩn bị '+r.name;renderProjectPreparation();
    const same=()=>alive()&&catalog.some(x=>x.id===r.id&&x.size===r.size);
    const bytes=await getPdf(r,p,same,true,(done,size)=>{if(same()){job.caption=r.name+' · PDF '+Math.round(done/size*100)+'%';renderProjectPreparation();}},signal);check();
    if(!(bytes instanceof Uint8Array)||bytes.length!==r.size)throw Error('PDF chưa lưu đủ.');
    const envelope=await api('offlineGrant',{projectId:p,drawingId:r.id},signal);check();
    const grant=await grantStoreForProject.save(envelope,u,p,r.id);
    if(!alive()){if(session?.uid!==u||deniedProjects.has(p))grantStoreForProject.remove(u,p);check();}
    if(grant.drawing?.size!==r.size)throw Error('Bản vẽ đã thay đổi; cần chuẩn bị lại.');
    let pages=drawing===r.id&&pdf?pdf.numPages:null;
    const known=oldPack?.catalog.find(x=>x.id===r.id&&x.size===r.size)&&oldPack.snapshot.drawings.find(x=>x.id===r.id&&x.size===r.size);
    if(!pages&&Number.isSafeInteger(known?.pages)&&known.pages>0)pages=known.pages;
    if(!pages){
     const lib=await pdfLibrary();check();lib.GlobalWorkerOptions.workerSrc='/sitecam-pdf-worker.mjs?v=6231';
     const task=lib.getDocument({data:bytes,isEvalSupported:false});
     try{const doc=await bootDeadline(task.promise,'Đọc số trang PDF quá thời gian.',15000);check();pages=doc.numPages;}
     finally{await task.destroy().catch(()=>{});}
    }
    const verified=await inspectStoredOfflineGrant({storage:localStorage,publicKey:OFFLINE_TRUSTED_KEY,uid:u,projectId:p,drawingId:r.id});check();
    if(verified.state!=='valid'||verified.grant?.drawing?.size!==r.size)throw Error('Chưa xác nhận quyền ngoại tuyến của bản vẽ.');
    return {pages,expiresAt:verified.expiresAt};
   },
   loadPage:async(r,n)=>{
    check();const rows=await readProjectCollection(p,r.id,n,alive,signal);check();
    const key=JSON.stringify([r.id,n]),signature=projectPageSignature(rows),observed=job.pageObservations.get(key);
    job.pageReads.set(key,signature);
    if(observed!==undefined&&observed!==signature)invalidatePreparedProject(u,p,'pins');
    return rows;
   },
   savePage:async(r,n,rows)=>{
    check();const pageScope={uid:u,projectId:p,drawingId:r.id,page:n},old=await pins.inspectMetadata(pageScope);check();
    await requireOfflineSpace(Math.max(0,JSON.stringify(rows).length*2-(old?.bytes||0)));check();
    const at=Date.now();if(!await pins.savePrepared({...pageScope,rows,at}))throw Error('Chưa ghi được đầy đủ trang ghim.');check();
    const saved=await pins.inspectMetadata(pageScope);check();
    const signature=JSON.stringify(rows.map(x=>[x.id,x.version,!!x.deleted]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    if(!saved?.prepared||saved.signature!==signature)throw Error('Trang ghim đã thay đổi trong khi lưu.');
    return {expiresAt:saved.expiresAt};
   },
   loadMedia:async(r,pin)=>{check();const value=await photos.inspect({uid:u,projectId:p,drawingId:r.id,pinId:pin.id,version:pin.version});check();return value;},
   fetchMedia:async(r,pin)=>{
    check();const detail=await api('detail',{projectId:p,drawingId:r.id,pinId:pin.id},signal);check();
    return {pin:detail.pin,media:{...detail.media,...(detail.legacy?{legacy:detail.legacy}:{})}};
   },
   mediaComplete:(pin,media)=>!!media&&(!pin.hasBefore||!!media.before)&&(!pin.hasAfter||!!media.after)&&(!pin.legacyImported||!!normalizeReportLegacy(media.legacy)),
   saveMedia:async(r,pin,media,{source,cachedExpiresAt})=>{
    check();const photoScope={uid:u,projectId:p,drawingId:r.id,pinId:pin.id,version:pin.version};
    const previous=await photos.inspectMetadata(photoScope);check();
    const full=v=>v&&(!pin.hasBefore||v.hasBefore)&&(!pin.hasAfter||v.hasAfter)&&(!pin.legacyImported||v.hasLegacy);
    if(source==='cache'&&previous?.prepared&&full(previous))return {expiresAt:Math.min(previous.expiresAt,cachedExpiresAt)};
    const bytes=JSON.stringify(media).length*2;await requireOfflineSpace(Math.max(0,bytes-(previous?.bytes||0)));check();
    const at=source==='cache'?cachedExpiresAt-8*3600000:Date.now();
    if(!await photos.savePrepared(photoScope,media,at))throw Error('Chưa ghi được đầy đủ ảnh.');check();
    const saved=await photos.inspectMetadata(photoScope);check();
    if(!saved?.prepared||!full(saved))throw Error('Ảnh chưa được lưu đầy đủ.');
    return {expiresAt:saved.expiresAt};
   }
  });
  check();
  job.caption='Kiểm tra lại danh mục và bản vẽ mở lại';renderProjectPreparation();
  const latest=await readProjectCollection(p,null,null,alive,signal);check();
  if(projectDrawingSignature(latest)!==projectDrawingSignature(items)){catalog=latest;refreshDrawingOptions(drawing);throw Error('Danh mục bản vẽ vừa thay đổi. Phần đã tải được giữ lại; bấm Chuẩn bị để bổ sung.');}
  const currentAccess=await api('projectAccess',{projectId:p},signal);check();
  const latestDirectory=Assignment.directoryOf(currentAccess.project),latestName=String(currentAccess.project?.name||job.name).slice(0,180);
  if(directorySignature(latestDirectory)!==directorySignature(pack.directory)||latestName!==pack.name){
   sharedDirectory=latestDirectory;refreshDirectoryOptions();invalidatePreparedProject(u,p,'directory');
   throw Error('Thông tin công trình hoặc danh mục nhà thầu/kỹ sư vừa thay đổi. Bấm Chuẩn bị ngoại tuyến để cập nhật tiếp.');
  }
  const selected=items.find(r=>r.id===drawing)||items[0];
  // The batch has already saved this signed grant. Verify it read-only, then
  // write only the selection hint synchronously after the final scope check.
  const remembered=await inspectStoredOfflineGrant({storage:localStorage,publicKey:OFFLINE_TRUSTED_KEY,uid:u,projectId:p,drawingId:selected.id});
  check();checkPackageOwner();
  if(remembered.state!=='valid'||remembered.grant?.drawing?.size!==selected.size)throw Error('Chưa xác nhận bản vẽ để mở lại ngoại tuyến.');
  const freshness=projectFreshness.read({uid:u,projectId:p});
  if(!freshness.known||freshness.token!==pack.freshnessToken)throw Error('Có dữ liệu mới trong lúc chuẩn bị. Phần đã tải được giữ lại; bấm Chuẩn bị ngoại tuyến để cập nhật tiếp.');
  localStorage.setItem('sitecam:offline-resume:v1',JSON.stringify({uid:u,projectId:p,drawingId:selected.id}));
  if(drawing===selected.id&&Number.isSafeInteger(page))try{localStorage.setItem('sitecam:offline-page:'+JSON.stringify([u,p,selected.id]),String(page));}catch{}
  pack={...pack,snapshot:result,verified:result.complete===true,updatedAt:Date.now()};
  writeProjectPackage(pack);check();
  status.textContent=result.complete?'Đã chuẩn bị toàn bộ công trình. Đang kiểm tra dữ liệu đã lưu…':'Công trình đã lưu một phần; bấm Chuẩn bị để tiếp tục bổ sung.';
 }catch(err){
  error=err;
  if(scope()){
   if(pack?.snapshot&&ownsPackage()){pack={...pack,verified:false,updatedAt:Date.now()};try{writeProjectPackage(pack);}catch{}}
   const reason=err.name==='QuotaExceededError'||err.code==='offline_storage_full'?'Bộ nhớ thiết bị chưa đủ. Phần đã tải được giữ lại; dành thêm dung lượng rồi bấm Chuẩn bị để tiếp tục.':signal.aborted||!navigator.onLine?'Đã dừng. Phần đã tải được giữ lại; bấm Chuẩn bị khi muốn tiếp tục.':labels[err.message]||err.message;
   status.textContent='Chưa hoàn tất công trình: '+reason;
   setOfflineProgress(null,'Ngoại tuyến: công trình đã lưu một phần',false,{state:'partial',detail:job.name+'\n'+reason});
  }
  if(scope()&&['project_forbidden','member_blocked','permission-denied'].includes(err.code||err.message))projectError(err);
 }finally{
  syncContext?.signal?.removeEventListener('abort',parentAbort);
  if(projectPreparation===job)projectPreparation=null;
  offlineMutation=false;stop.hidden=true;button.disabled=false;$('offlineAutoPrepare').disabled=false;advanced.inert=false;offlineActions();renderManualSync();
 }
 if(scope()&&pack?.snapshot){
  const saved=await checkProjectOfflineReadiness();
  if(error&&scope())$('offlineBatchStatus').textContent+=' \n'+(labels[error.message]||error.message);
  return !error&&result?.complete===true&&!!saved?.ready;
 }
 if(session&&pdf)scheduleOfflineReadiness(0);
 return false;
}


$('offlineBatchPrepare').onclick=work(prepareProjectPdfs);
let grantPublicKey=null,grantStore=null,grantRequest=0,coldOfflineGrant=null,coldOfflineTimer=0,coldOfflineExpired=false;
const offlineConfigKey='sitecam:offline-firebase-public-config:v1';
function rememberPublicFirebaseConfig(config){try{const clean={};for(const k of ['apiKey','authDomain','projectId','appId','storageBucket','messagingSenderId','measurementId','databaseURL'])if(typeof config?.[k]==='string'&&config[k].length<=500)clean[k]=config[k];if(clean.apiKey&&clean.projectId&&clean.appId)localStorage.setItem(offlineConfigKey,JSON.stringify(clean));}catch{}}
function readPublicFirebaseConfig(){try{const c=JSON.parse(localStorage.getItem(offlineConfigKey));return c&&typeof c.apiKey==='string'&&typeof c.projectId==='string'&&typeof c.appId==='string'?c:null;}catch{return null;}}
let coldSwitchBusy=false;
async function switchColdDrawing(id){
 const old=coldOfflineGrant,u=session?.uid,p=project,e=epoch,l=loadEpoch,oldDoc=pdf;
 const select=$('drawings');
 if(coldSwitchBusy||saveBusy||editorDirty()||nativeStampPending||nativeTarget||!$('scCamera').hidden||navigator.onLine||!old||!offlineAllowed(p)){select.value=drawing;return say('Lưu hoặc đóng nội dung đang chỉnh sửa trước khi đổi bản vẽ; nếu có mạng hãy xác thực lại.');}
 if(id===drawing)return;
 if(!catalog.some(r=>r.id===id)){select.value=drawing;return;}
 const alive=()=>e===epoch&&l===loadEpoch&&u===session?.uid&&p===project&&coldOfflineGrant===old&&pdf===oldDoc&&!navigator.onLine&&offlineAllowed(p)&&!saveBusy&&!editorDirty()&&!nativeStampPending&&!nativeTarget&&$('scCamera').hidden;
 coldSwitchBusy=true;select.disabled=true;let nextDoc=null,nextLoading=null;
 try{
  const store=await coldDrawingGrants(u,p),g=await store.load(u,p,id);
  if(!alive()||!g?.drawing)throw Error('Giấy phép bản vẽ chưa hợp lệ.');
  const bytes=await bootDeadline(cacheGet(u+':'+p+':'+id+':'+g.drawing.size),'Kho PDF phản hồi quá lâu.',5000);
  if(!alive()||!(bytes instanceof Uint8Array)||bytes.length!==g.drawing.size)throw Error('PDF chưa lưu đủ.');
  const lib=await pdfLibrary();if(!alive())throw Error('Phiên đã thay đổi.');
  lib.GlobalWorkerOptions.workerSrc='/sitecam-pdf-worker.mjs?v=6231';nextLoading=lib.getDocument({data:bytes,isEvalSupported:false});nextDoc=await nextLoading.promise;
  const confirmed=await store.load(u,p,id);
  if(!alive()||!confirmed||confirmed.iat!==g.iat||confirmed.exp!==g.exp||confirmed.role!==g.role||confirmed.generation!==g.generation||confirmed.drawing.size!==g.drawing.size)throw Error('Giấy phép đã thay đổi.');
  clearTimeout(coldOfflineTimer);clearPdf();clearOfflinePinPages();verifiedPages.clear();
  coldOfflineGrant=confirmed;coldOfflineExpired=false;drawing=id;lastAccess={uid:u,p,at:confirmed.iat};pdf=nextDoc;loading=nextLoading;nextDoc=null;nextLoading=null;page=1;zoom=1;select.value=id;roleUI();
  coldOfflineTimer=setTimeout(()=>{if(e===epoch&&coldOfflineGrant===confirmed)expireColdOffline();},Math.max(0,confirmed.exp-Date.now()));
  await showPage(1);if(e===epoch&&session?.uid===u&&project===p&&drawing===id&&coldOfflineGrant===confirmed&&offlineAllowed(p)){try{const {RESUME_KEY}=await import('/internal_offline_resume.mjs');if(e===epoch&&session?.uid===u&&project===p&&drawing===id&&coldOfflineGrant===confirmed&&offlineAllowed(p))localStorage.setItem(RESUME_KEY,JSON.stringify({uid:u,projectId:p,drawingId:id}));}catch{}say('Đã mở bản vẽ lưu trên thiết bị. Chỉ sửa trang có ghim đã xác nhận.');}
 }catch(err){if(e===epoch&&p===project){select.value=drawing;say(err.message);}}
 finally{if(nextLoading)await nextLoading.destroy().catch(()=>{});coldSwitchBusy=false;select.disabled=false;}
}
async function coldDrawingGrants(uid,p){const {OFFLINE_TRUSTED_KEY}=await import('/internal_offline_trust.mjs');const {createOfflineGrantStore}=await import('/internal_offline_grant_store.mjs');return createOfflineGrantStore({storage:localStorage,publicKey:OFFLINE_TRUSTED_KEY});}
// Open the remembered PDF first; enumerate other authorized PDFs only after rendering.
async function loadColdDrawingCatalog(u,e,p){
 const alive=()=>e===epoch&&user===u&&session?.uid===u.uid&&project===p&&!navigator.onLine&&!!coldOfflineGrant&&offlineAllowed(p);
 try{
  const store=await coldDrawingGrants(u.uid,p);
  const pack=readProjectPackage(u.uid,p),all=await store.listDrawings(u.uid,p);
  const grants=all.filter(g=>!pack||pack.catalog.some(r=>r.id===g.drawing.id&&r.size===g.drawing.size));
  if(!alive())return;
  const available=new Set(await bootDeadline(projectPdfInventory(u.uid,p,grants.map(g=>g.drawing)),'Kiểm tra danh sách PDF quá thời gian.',8000));
  if(!alive())return;
  const rows=catalog.filter(r=>r.id===drawing);
  for(const other of grants){
   if(!alive())return;
   if(rows.some(x=>x.id===other.drawing.id)||!available.has(other.drawing.id))continue;
   if(!pack){const bytes=await bootDeadline(cacheGet(u.uid+':'+p+':'+other.drawing.id+':'+other.drawing.size),'Kho PDF phản hồi quá lâu.',3500).catch(()=>null);if(!alive())return;if(!(bytes instanceof Uint8Array)||bytes.length!==other.drawing.size)continue;}
   const confirmed=await store.load(u.uid,p,other.drawing.id);
   if(!alive())return;
   if(!confirmed||confirmed.iat!==other.iat||confirmed.exp!==other.exp||confirmed.drawing?.size!==other.drawing.size)continue;
   rows.push({...confirmed.drawing,active:true});
  }
  if(alive()){catalog=rows;refreshDrawingOptions($('drawings').value,'Bản vẽ');scheduleOfflineReadiness(0);}
 }catch(err){console.warn('SiteCam offline catalog:',err?.name||'Error');}
}
async function restoreColdOffline(u,e){if(!u?.uid||navigator.onLine)return false;const {createOfflineResume}=await import('/internal_offline_resume.mjs');const result=await createOfflineResume({storage:localStorage}).restore(u.uid,(uid,p,d)=>bootDeadline(cacheGet(uid+':'+p+':'+d.id+':'+d.size),'Kho PDF phản hồi quá lâu.',5000));if(!result||e!==epoch||user!==u||navigator.onLine)return false;const g=result.grant;if((g.role==='admin')===!!u.isAnonymous)return false;session={uid:g.uid,role:g.role==='admin'?'admin':'member',email:g.role==='admin'?(u.email||'Quản trị viên'):'',companyIdentity:false};if(g.role==='admin')$('who').textContent=(u.email||'')+' · Quản trị viên ngoại tuyến';loadLastManualSync();notifications.setAutomatic(syncAutomatic());coldOfflineGrant=g;project=g.projectId;drawing=g.drawing.id;catalog=[{...g.drawing,active:true}];const preparedProject=readProjectPackage(g.uid,g.projectId),preparedDirectory=preparedProject&&Number.isSafeInteger(preparedProject.directoryAt)&&Date.now()>=preparedProject.directoryAt&&Date.now()-preparedProject.directoryAt<8*3600000;sharedDirectory=preparedDirectory?preparedProject.directory:Assignment.directoryOf(null);joinedRows=[{id:project,name:preparedDirectory?preparedProject.name:project,projectRole:g.role}];lastAccess={uid:g.uid,p:project,at:g.iat};refreshDirectoryOptions(false);$('body').hidden=false;$('admin').hidden=$('adminToggle').hidden=$('joinToggle').hidden=$('joinPanel').hidden=true;$('login').disabled=$('anonymous').disabled=$('logout').disabled=true;options($('projects'),joinedRows,project,'Công trình');refreshDrawingOptions(drawing,'Bản vẽ');roleUI();queueStatus();const lib=await pdfLibrary();if(e!==epoch||navigator.onLine||!offlineAllowed(project))throw Error('Phiên ngoại tuyến không còn hợp lệ.');lib.GlobalWorkerOptions.workerSrc='/sitecam-pdf-worker.mjs?v=6231';loading=lib.getDocument({data:result.bytes,isEvalSupported:false});const doc=await loading.promise;if(e!==epoch||navigator.onLine||!offlineAllowed(project)){doc.destroy().catch(()=>{});throw Error('Phiên ngoại tuyến không còn hợp lệ.');}pdf=doc;page=1;zoom=1;let resumePage=1;try{const n=Number(localStorage.getItem('sitecam:offline-page:'+JSON.stringify([g.uid,g.projectId,g.drawing.id])));if(Number.isInteger(n)&&n>=1&&n<=doc.numPages){const c=await pinCache();const rows=await bootDeadline(c.load({uid:g.uid,projectId:g.projectId,drawingId:g.drawing.id,page:n}),'Kho ghim phản hồi quá lâu.',2500);if(rows)resumePage=n;}}catch{}if(e!==epoch||navigator.onLine||!offlineAllowed(project))throw Error('Phiên ngoại tuyến không còn hợp lệ.');await showPage(resumePage);if(e!==epoch)return false;clearTimeout(coldOfflineTimer);coldOfflineTimer=setTimeout(()=>{if(e===epoch&&coldOfflineGrant)expireColdOffline();},Math.max(0,g.exp-Date.now()));say('Đã mở bản vẽ ngoại tuyến · chỉ sửa trang ghim đã xác nhận theo quyền được cấp; chưa nghiệm thu hoặc xóa lỗi.');void loadColdDrawingCatalog(u,e,g.projectId);return true;}
async function rememberOfflineSelection(grant,uid,p,d){const {OFFLINE_TRUSTED_KEY,sameOfflineKey}=await import('/internal_offline_trust.mjs');if(!sameOfflineKey(OFFLINE_TRUSTED_KEY,grantPublicKey))return false;const {createOfflineResume}=await import('/internal_offline_resume.mjs');const resume=createOfflineResume({storage:localStorage});await resume.remember(grant,{uid,projectId:p,drawingId:d},grantPublicKey);return true;}
function clearOfflineSelection(uid,p=null){try{const key='sitecam:offline-resume:v1',s=JSON.parse(localStorage.getItem(key));if(s?.uid===uid&&(p===null||s.projectId===p))localStorage.removeItem(key);}catch{}}
async function offlineGrantStore(){
 if(!grantPublicKey)throw Error('Máy chủ chưa cấu hình quyền ngoại tuyến.');
 if(!grantStore){const m=await import('/internal_offline_grant_store.mjs');grantStore??=m.createOfflineGrantStore({storage:localStorage,publicKey:grantPublicKey});}
 return grantStore;
}
function forgetOfflineGrant(uid,p){
 grantRequest++;clearOfflineSelection(uid,p);clearProjectPackage(uid,p);
 if(uid&&p){void drawingPreviews.removeUser(uid,p).catch(()=>{});void pinCache().then(c=>c.removeUser(uid,p)).catch(()=>{});void photoCache().then(c=>c.removeUser(uid,p)).catch(()=>{});}
 if(uid&&p)try{grantStore?.remove(uid,p);const prefix='sitecam:offline-grant:v1:',keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(prefix)){try{const a=JSON.parse(k.slice(prefix.length));if(Array.isArray(a)&&a[0]===uid&&a[1]===p)keys.push(k);}catch{}}}for(const k of keys)localStorage.removeItem(k);}catch{}
}
function forgetOfflineUser(uid){
 grantRequest++;clearOfflineSelection(uid);clearProjectPackage(uid);
 if(uid){void drawingPreviews.removeUser(uid).catch(()=>{});void pinCache().then(c=>c.removeUser(uid)).catch(()=>{});void photoCache().then(c=>c.removeUser(uid)).catch(()=>{});}
 if(!uid)return;
 try{grantStore?.clearUser(uid);const prefix='sitecam:offline-grant:v1:',keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(prefix)){try{if(JSON.parse(k.slice(prefix.length))[0]===uid)keys.push(k);}catch{}}}for(const k of keys)localStorage.removeItem(k);}catch{}
}
let grantBusy=false,autoGrantBusy=false,lastAutoGrantAttempt=0;
async function prepareOfflineGrant(){
 if(grantBusy||manualSyncBusy||flushing)return false;grantBusy=true;
 try{return await issueCurrentOfflineGrant();}finally{grantBusy=false;}
}
async function issueCurrentOfflineGrant(){
 const status=$('offlineGrantStatus'),uid=session?.uid,p=project,d=drawing,e=epoch,l=loadEpoch,run=++grantRequest;
 const alive=()=>run===grantRequest&&e===epoch&&uid===session?.uid&&p===project&&d===drawing&&l===loadEpoch;
 if(!uid||!p||!d||!pdf||!['member','admin'].includes(session.role)||session.companyIdentity||!navigator.onLine){status.textContent='Chọn công trình được cấp quyền và kết nối mạng.';return;}
 status.textContent='Đang xác nhận quyền với máy chủ…';
 try{
  const store=await offlineGrantStore();
  if(!alive())return;
  const grant=await api('offlineGrant',{projectId:p,drawingId:d});
  if(!alive())return;
  const verified=await store.save(grant,uid,p,d);
  if(!alive()){store.remove(uid,p);return;}
  const remembered=await rememberOfflineSelection(grant,uid,p,d);
  if(!alive()){clearOfflineSelection(uid,p);store.remove(uid,p);return;}
  status.textContent='Đã lưu giấy phép đến '+new Date(verified.exp).toLocaleString('vi-VN')+(remembered?'. Đã ghi nhớ bản vẽ để khôi phục; đang thử nghiệm.':'. Chưa cấu hình khóa tin cậy để mở lại offline.');
  return remembered;
 }catch(err){if(alive())status.textContent='Chưa cấp được giấy phép: '+(err.message==='offline_grant_invalid'?'Giấy phép không hợp lệ. Kiểm tra ngày giờ tự động trên thiết bị và thử lại.':(err.message||err));return false;}
}
$('offlineGrantPrepare').onclick=work(prepareOfflineGrant);
// Refresh only an explicitly prepared drawing, never silently enable offline access.
async function refreshPreparedOfflineGrant(){
 if(manualSyncBusy||flushing||!syncAutomatic()||autoGrantBusy||grantBusy||offlineAutoBusy||offlineMutation||document.hidden||!navigator.onLine||coldOfflineGrant||!pdf||!['member','admin'].includes(session?.role)||session.companyIdentity||!grantPublicKey)return;
 const u=session.uid,p=project,d=drawing,e=epoch,l=loadEpoch,doc=pdf;
 if(!p||!d)return;
 const alive=()=>!document.hidden&&navigator.onLine&&!coldOfflineGrant&&session?.uid===u&&project===p&&drawing===d&&epoch===e&&loadEpoch===l&&pdf===doc;
 autoGrantBusy=true;
 try{
  const {RESUME_KEY}=await import('/internal_offline_resume.mjs');
  const scope=JSON.parse(localStorage.getItem(RESUME_KEY));
  if(!alive()||scope?.uid!==u||scope.projectId!==p||scope.drawingId!==d)return;
  const store=await offlineGrantStore();const grant=await store.load(u,p,d);
  if(!alive()||manualSyncBusy||flushing||grantBusy||offlineAutoBusy||localStorage.getItem(RESUME_KEY)!==JSON.stringify(scope))return;
  if(grant&&grant.exp-Date.now()>60*60000)return;
  if(Date.now()-lastAutoGrantAttempt<5*60000)return;
  lastAutoGrantAttempt=Date.now();
  await prepareOfflineGrant();
 }catch(err){console.warn('SiteCam offline renewal:',err?.name||'Error');}
 finally{autoGrantBusy=false;}
}
window.addEventListener('online',()=>void refreshPreparedOfflineGrant());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshPreparedOfflineGrant();});
setInterval(()=>void refreshPreparedOfflineGrant(),60000);
let shellBusy=false;
async function checkShell(prepare){
 if(shellBusy)return;
 const status=$('offlineShellStatus'),a=$('offlineShellPrepare'),b=$('offlineShellCheck');
 if(prepare&&!navigator.onLine){status.textContent='Cần kết nối mạng để chuẩn bị chương trình.';return;}
 shellBusy=true;a.disabled=b.disabled=true;
 status.textContent=prepare?'Đang lưu bộ chương trình…':'Đang kiểm tra bộ chương trình…';
 try{
  const r=await Push.shellStatus(prepare);
  status.textContent=r.ok?'Đã lưu đủ '+r.count+' tài nguyên chương trình.':(r.error||'Bộ chương trình chưa đầy đủ. Hãy chuẩn bị khi có mạng.');return !!r.ok;
 }catch(err){status.textContent='Chưa xác nhận được bộ chương trình: '+(err.message||err);}
 finally{shellBusy=false;a.disabled=b.disabled=false;}
}
$('offlineShellPrepare').onclick=()=>checkShell(true);
$('offlineShellCheck').onclick=()=>checkShell(false);
$('offlineScan').onclick=work(scanOfflineLibrary);
$('offlinePreparePins').onclick=work(()=>prepareOfflinePins(false));
$('offlinePreparePhotos').onclick=work(prepareOfflinePhotos);
$('offlineStopPhotos').onclick=()=>stopOfflinePhotos();
async function cacheGet(key){const db=await cacheDb();return new Promise((resolve,reject)=>{const r=db.transaction('pdf').objectStore('pdf').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function cachePut(key,bytes){const db=await cacheDb();return new Promise((resolve,reject)=>{const t=db.transaction('pdf','readwrite');t.objectStore('pdf').put(bytes,key);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
async function getPdf(r,p,alive,store=false,onProgress=null,signal=null){const key=session.uid+':'+p+':'+r.id+':'+r.size;
 // Read only a local candidate in parallel; never expose bytes before authorization.
 if(!navigator.onLine&&(store||!offlineAllowed(p)))throw Error('Cần kết nối mạng để xác nhận quyền mở bản vẽ.');
 const cached=session.companyIdentity?Promise.resolve(undefined):bootDeadline(cacheGet(key),'Kho PDF phản hồi quá lâu.',3500).catch(()=>undefined);
 if(navigator.onLine){await api('projectAccess',{projectId:p});if(!alive())throw Error('Đã đổi công trình.');lastAccess={uid:session.uid,p,at:Date.now()};}
 if(!alive())throw Error('Đã đổi công trình.');let bytes=await cached;if(!alive())throw Error('Đã đổi công trình.');if(bytes instanceof Uint8Array&&bytes.length===r.size)return bytes;if(!navigator.onLine)throw Error('PDF chưa tải về máy. Kết nối mạng để tải.');
 if(store){await requireOfflineSpace(r.size);if(!alive())throw Error('Đã đổi công trình.');}
 say('Đang tải '+r.name+' 0%');bytes=await readPdfChunks({size:r.size,alive,workers:pdfWorkerCount(navigator.connection,quality),signal,retries:2,retryable:retryPdfError,onRetry:(_,attempt)=>{if(alive())say('Mạng chậm · đang tải lại phần lỗi ('+attempt+'/2) · '+r.name);},fetchChunk:(offset,chunkSignal)=>api('drawingChunk',{projectId:p,drawingId:r.id,offset,binary:true},chunkSignal),progress:(done,size)=>{if(alive()){say('Đang tải '+r.name+' '+Math.round(done/size*100)+'%');onProgress?.(done,size);}}});
 if(!alive())throw Error('Đã đổi công trình.');if(!session.companyIdentity)try{await requireOfflineSpace(bytes.length);if(!alive())throw Error('Đã đổi công trình.');await cachePut(key,bytes)}catch(err){if(store)throw err;if(!alive())throw err;}return bytes;}

async function openPdf(){if(saveBusy)return;if(coldOfflineGrant)return switchColdDrawing($('drawings').value);const selected=$('drawings').value,r=catalog.find(x=>x.id===selected);if(!r)throw Error('Chọn bản vẽ.');clearPdf();drawing=selected;const n=loadEpoch,p=project,e=epoch;const alive=()=>e===epoch&&n===loadEpoch&&p===project&&drawing===selected;const controller=new AbortController();activePdfDownload=controller;let bytes,lib;try{[bytes,lib]=await Promise.all([getPdf(r,p,alive,false,null,controller.signal),pdfLibrary()]);}finally{controller.abort();if(activePdfDownload===controller)activePdfDownload=null;}if(!alive())return;lib.GlobalWorkerOptions.workerSrc='/sitecam-pdf-worker.mjs?v=6231';loading=lib.getDocument({data:bytes,isEvalSupported:false});const doc=await loading.promise;if(!alive()){doc.destroy().catch(()=>{});return}pdf=doc;page=1;zoom=1;await showPage(1);if(!alive())return;try{localStorage.setItem('sitecam_v8_drawing_'+session.uid+':'+p,selected)}catch{}say('Chạm giữ vị trí để ghim · Chạm ghim để xem ảnh / ghi chú.');void refreshPreparedOfflineGrant();scheduleAutomaticOffline();scheduleProjectOffline();}
async function showPage(n,anchor=null){if(saveBusy)return;if(!pdf||n<1||n>pdf.numPages)return;cancelDetail();cancelDrawingPrefetch();const change=n!==page||!stopPins;if(change){cancelOfflineReadiness();if(currentProjectPreparation())renderProjectPreparation();else setOfflineProgress(null,'Ngoại tuyến: đang kiểm tra trang đã mở',false,{state:'loading',detail:'Chỉ kiểm tra dữ liệu đã lưu trên thiết bị.'});$('offlineReadinessStatus').textContent='';stopOfflinePhotos('Đã chuyển trang; hãy chuẩn bị ảnh trang này.');cancelGesture();clearTimeout(resizeTimer);stopPins?.();stopPins=null;marks=[];renderMarks();closeEditor();}setPlacing(false);page=n;scheduleAutomaticOffline();const r=++renderEpoch,doc=pdf;renderBusy=true;renderTask?.cancel();renderTask=null;let p;try{p=await doc.getPage(n)}catch(e){if(r===renderEpoch)renderBusy=false;throw e}if(r!==renderEpoch)return;const base=p.getViewport({scale:1});baseSize={width:base.width,height:base.height};layoutPaper(zoom,change?null:anchor);const profile=qualityProfile(quality),size=paperSize(profile.baseZoom),ratio=Math.min(window.devicePixelRatio||1,profile.dpr,Math.sqrt(profile.maxPixels/(size.width*size.height)),profile.maxSide/size.width,profile.maxSide/size.height),v=p.getViewport({scale:size.width/base.width*ratio});const rasterKey=[doc,n,Math.ceil(v.width),Math.ceil(v.height)];if(!change&&lastRaster&&rasterKey.every((x,i)=>x===lastRaster[i])){renderBusy=false;scheduleDetail();return;}const cacheKey=JSON.stringify(rasterKey.slice(1)),cached=rasterHit(cacheKey);if(cached){const canvas=$('canvas');canvas.width=cached.width;canvas.height=cached.height;canvas.getContext('2d').drawImage(cached,0,0);lastRaster=rasterKey;renderBusy=false;$('page').textContent=page+'/'+pdf.numPages;if(change||!stopPins)watchPins();else renderMarks();scheduleDrawingPrefetch();scheduleDetail();if(change)scheduleOfflineReadiness();offlineActions();return;}const previewStart=performance.now(),scope=previewScope(doc,n);if(change){const canvas=$('canvas');canvas.width=canvas.height=1;lastRaster=null;}$('page').textContent=n+'/'+doc.numPages;
if(change&&scope){let bitmap;try{const blob=await bootDeadline(drawingPreviews.load(scope),'Preview timeout',250).catch(()=>null);if(blob&&r===renderEpoch&&offlineAllowed(project)&&typeof createImageBitmap==='function'){bitmap=await createImageBitmap(blob);if(r===renderEpoch&&doc===pdf&&offlineAllowed(project)){const canvas=$('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);$('drawingSpeed').textContent='Xem trước · '+Math.round(performance.now()-previewStart)+' ms · đang dựng chi tiết';}}}catch{}finally{bitmap?.close();}}
if(r!==renderEpoch)return;const scratch=document.createElement('canvas');scratch.width=Math.max(1,Math.ceil(v.width));scratch.height=Math.max(1,Math.ceil(v.height));const task=p.render({canvasContext:scratch.getContext('2d'),viewport:v});renderTask=task;try{await task.promise}catch(e){scratch.width=scratch.height=1;if(r!==renderEpoch||e.name==='RenderingCancelledException')return;throw e}finally{if(renderTask===task){renderTask=null;if(r===renderEpoch)renderBusy=false;}}if(r!==renderEpoch){scratch.width=scratch.height=1;return;}const canvas=$('canvas');canvas.width=scratch.width;canvas.height=scratch.height;canvas.getContext('2d').drawImage(scratch,0,0);lastRaster=rasterKey;$('drawingSpeed').textContent='Chi tiết · '+Math.round(performance.now()-previewStart)+' ms';if(scope)void saveDrawingPreview(scope,scratch);if(!keepRaster(cacheKey,scratch))scratch.width=scratch.height=1;$('page').textContent=page+'/'+pdf.numPages;if(change||!stopPins)watchPins();else renderMarks();scheduleDrawingPrefetch();scheduleDetail();if(change)scheduleOfflineReadiness();offlineActions();}
// Deduplicate detail requests and keep the most recently viewed photos in memory.
const pinMedia=new Map(),localMedia=new Map();let mediaGeneration=0;
function localMediaKey(p,projectId=project,drawingId=drawing){return JSON.stringify([session?.uid,projectId,drawingId,p.id,p.version]);}
function rememberMedia(p,media,projectId=project,drawingId=drawing){if(!session||!p?.version)return;const key=localMediaKey(p,projectId,drawingId),old=localMedia.get(key)||{};const next={...old};for(const k of ['before','after'])if(typeof media?.[k]==='string'&&media[k].startsWith('data:image/jpeg;base64,'))next[k]=media[k];const legacy=normalizeReportLegacy(media?.legacy);if(legacy)next.legacy=legacy;if(!next.before&&!next.after&&!next.legacy)return;putMediaLRU(localMedia,key,next);}
let offlinePhotoRun=0;
function stopOfflinePhotos(message='Đã dừng chuẩn bị ảnh.'){
  offlinePhotoRun++;
  $('offlineStopPhotos').disabled=true;
  $('offlinePreparePhotos').disabled=false;
  $('offlinePhotoStatus').textContent=message;
}
async function prepareOfflinePhotos(){
  if(!pdf||!session||session.companyIdentity||!navigator.onLine)throw Error('Mở PDF và kết nối mạng bằng tài khoản hỗ trợ ngoại tuyến.');
  const p=project,d=drawing,n=page,e=epoch,l=loadEpoch,u=session.uid,run=++offlinePhotoRun;
  const status=$('offlinePhotoStatus'),start=$('offlinePreparePhotos'),stop=$('offlineStopPhotos');
  const alive=()=>run===offlinePhotoRun&&e===epoch&&l===loadEpoch&&p===project&&d===drawing&&n===page&&u===session?.uid;
  start.disabled=true;stop.disabled=false;
  const jpeg=x=>typeof x==='string'&&x.startsWith('data:image/jpeg;base64,');
  try{
    await api('projectAccess',{projectId:p});if(!alive())return;lastAccess={uid:u,p,at:Date.now()};
    const q=F.query(F.collection(db,'sitecamV8Projects',p,'drawings',d,'pins'),F.where('page','==',n),F.limit(201));
    const snap=await bootDeadline(F.getDocsFromServer(q),'Đọc ghim quá thời gian.',15000);
    if(!alive())return;
    if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||snap.size>200)throw Error('Không xác nhận được toàn bộ ghim; hãy chọn trang ít ghim hơn.');
    const all=snap.docs.map(x=>x.data()).filter(x=>!x.deleted&&x.version&&(x.hasBefore||x.hasAfter||x.legacyImported));
    const targets=all.slice(0,24);let done=0,failed=0;const cache=await photoCache();if(!alive())return;
    const keys=[];
    for(const pin of targets){
      if(!alive()||!navigator.onLine||!offlineAllowed(p))break;
      status.textContent='Chuẩn bị ảnh '+(done+failed+1)+'/'+targets.length+' ghim…';
      try{
        const key=localMediaKey(pin,p,d),photoScope={uid:u,projectId:p,drawingId:d,pinId:pin.id,version:pin.version};
        const stored=await bootDeadline(cache.load(photoScope),'Kiểm tra ảnh quá thời gian.',3500).catch(()=>null);
        if(!alive()||!offlineAllowed(p))break;
        if(stored&&(!pin.hasBefore||jpeg(stored.before))&&(!pin.hasAfter||jpeg(stored.after))&&(!pin.legacyImported||stored.legacy)){keys.push({key,pin});done++;continue;}
        const old=getMediaLRU(localMedia,key);
        if(!(old&&(!pin.hasBefore||jpeg(old.before))&&(!pin.hasAfter||jpeg(old.after))&&(!pin.legacyImported||old.legacy))){
          const r=await bootDeadline(api('detail',{projectId:p,drawingId:d,pinId:pin.id}),'Tải ảnh quá thời gian.',15000);
          if(!alive()||!offlineAllowed(p))break;
          if(r.pin?.version!==pin.version||r.pin?.id!==pin.id){failed++;continue;}
          rememberMedia(pin,{...r.media,...(r.legacy?{legacy:r.legacy}:{})},p,d);
        }
        const media=localMedia.get(key);if(!media||!alive()||!offlineAllowed(p)){failed++;continue;}if(!await bootDeadline(cache.save({uid:u,projectId:p,drawingId:d,pinId:pin.id,version:pin.version},media),'Lưu ảnh quá thời gian.',5000)){failed++;continue;}if(!alive())break;keys.push({key,pin});done++;
      }catch(err){if(['project_forbidden','member_blocked','not_found'].includes(err?.message))throw err;failed++;}
    }
    if(alive()){
      let ready=0;for(const {pin} of keys){if(!alive())return;const v=await bootDeadline(cache.load({uid:u,projectId:p,drawingId:d,pinId:pin.id,version:pin.version}),'Kiểm tra ảnh quá thời gian.',3500);if(v&&(!pin.hasBefore||jpeg(v.before))&&(!pin.hasAfter||jpeg(v.after))&&(!pin.legacyImported||v.legacy))ready++;}if(alive())status.textContent=ready+'/'+all.length+' ghim có đủ ảnh IndexedDB · '+failed+' lỗi tải/lưu; giới hạn 24 ghim/24 MiB, hiệu lực 8 giờ.';
    }
  }catch(err){if(alive())status.textContent='Không hoàn tất: '+(labels[err.message]||err.message);}
  finally{if(run===offlinePhotoRun){start.disabled=false;stop.disabled=true;}}
}
let durablePhotoCache;
async function photoCache(){if(!durablePhotoCache){const m=await import('/internal_offline_photo_cache.mjs?v=10332');durablePhotoCache??=m.createPhotoCache();}return durablePhotoCache;}
async function restorePhoto(p, timeout=3500){
 const u=session?.uid,pr=project,d=drawing,e=epoch,l=loadEpoch,n=page;
 if(!u||!p.version||p.pending||!offlineAllowed(pr))return {};
 try{
  const scope={uid:u,projectId:pr,drawingId:d,pinId:p.id,version:p.version};
  const media=await bootDeadline(photoCache().then(cache=>cache.load(scope)),'Kho ảnh phản hồi quá lâu.',timeout);
  if(e===epoch&&l===loadEpoch&&n===page&&u===session?.uid&&pr===project&&d===drawing&&offlineAllowed(pr)&&media){
   rememberMedia(p,media,pr,d);
   return media;
  }
 }catch{}
 return {};
}
function cachedMedia(p){if(!offlineAllowed(project))return {};const cached=getMediaLRU(localMedia,localMediaKey(p))||{};return {...cached,...(p.localBefore?{before:p.localBefore}:{}),...(p.localAfter?{after:p.localAfter}:{})};}
function clearPinMedia(){mediaGeneration++;pinMedia.clear();}
function pinMediaKey(p){return JSON.stringify([epoch,project,drawing,p.id,p.version]);}
function pinDetail(p, photosOnly=false){
 const key=pinMediaKey(p)+(photosOnly?':photo':''),hit=pinMedia.get(key),now=Date.now();
 const generation=mediaGeneration,projectId=project,drawingId=drawing,owner=session?.uid,activePage=page;
 const alive=()=>generation===mediaGeneration&&projectId===project&&drawingId===drawing&&owner===session?.uid;
 const allowed=()=>alive()&&!deniedProjects.has(projectId)&&offlineAllowed(projectId);
 if(p.version&&hit&&now-hit.at<30000&&allowed()&&!marksCache)return hit.promise;
 const promise=(async()=>{
  if(photosOnly&&p.version&&!p.pending&&allowed()&&verifiedPages.has(JSON.stringify([projectId,drawingId,activePage]))){
   const complete=media=>(media.before||!p.hasBefore)&&(media.after||!p.hasAfter);
   const memory=cachedMedia(p);
   if(complete(memory))return {pin:p,media:memory};
   const media={...memory,...await restorePhoto(p,300)};
   if(!alive()||activePage!==page)throw new DOMException('Aborted','AbortError');
   if(allowed()&&complete(media))return {pin:p,media};
  }
  const result=await api('detail',{projectId,drawingId,pinId:p.id});
  if(!allowed()||!p.version||result.pin?.version!==p.version)return result;
  const media={...result.media,...(result.legacy?{legacy:result.legacy}:{})};
  rememberMedia(p,media,projectId,drawingId);
  if(media.before||media.after)void photoCache().then(cache=>{
   if(allowed())return cache.save({uid:owner,projectId,drawingId,pinId:p.id,version:p.version},media);
  }).catch(()=>{});
  return result;
 })();
 if(p.version){
  const entry={at:now,promise};pinMedia.set(key,entry);
  while(pinMedia.size>8)pinMedia.delete(pinMedia.keys().next().value);
  const release=()=>{if(pinMedia.get(key)===entry)pinMedia.delete(key);};
  promise.then(release,release);
 }
 return promise;
}
function fillEditorMedia(p,r){if(!draft||draft.id!==p.id||draft.version!==p.version||r.pin?.version!==p.version)return;for(const k of ['before','after'])if(!selectedPhotos[k]&&r.media?.[k]&&/^data:image\/jpeg;base64,/.test(r.media[k])){$(k+'Preview').src=r.media[k];$(k+'Preview').hidden=false;}}
async function detail(p){hideQuick();if(renderBusy||saveBusy)return;if(!navigator.onLine){if(!canLeaveEditor())return;if(!offlineAllowed(project)||!verifiedPages.has(JSON.stringify([project,drawing,page]))||!p.version||p.pending)throw Error('Cần kết nối mạng để mở chi tiết này.');const e=epoch,l=loadEpoch,n=page,seq=quickSeq,old=draft;const media=await restorePhoto(p);if(e!==epoch||l!==loadEpoch||n!==page||seq!==quickSeq||draft!==old||saveBusy||!offlineAllowed(project)||!canLeaveEditor())return;edit(p,{...media,...cachedMedia(p)});$('audit').textContent+=' · Ngoại tuyến: ảnh đã lưu trên thiết bị; ảnh không chọn sẽ giữ nguyên.';return;}const e=epoch,l=loadEpoch,n=page,oldDraft=draft,seq=quickSeq;const result=await pinDetail(p);if(seq!==quickSeq||e!==epoch||l!==loadEpoch||n!==page||draft!==oldDraft||saveBusy)return;if(editorDirty()&&!canLeaveEditor())return;edit(result.pin,result.media);if(result.legacy){const l=result.legacy;if(!result.pin.management)mgLegacy(l);$('legacyInfo').hidden=false;$('legacyText').textContent=['Mã ghim cũ: '+l.code,'Công trình nguồn: '+l.projectName,'Bản vẽ nguồn: '+l.planName,'Nhà thầu: '+l.contractor,'Kỹ sư: '+l.engineer,'Vị trí: '+l.location,'Ngày phát hiện: '+l.foundAt,'Hạn khắc phục: '+l.deadline,'Ngày hoàn thành: '+l.resolvedAt,'Trạng thái nguồn: '+l.status,'Loại / mức độ: '+l.issueType+' / '+l.severity,'Nội dung gốc:\n'+l.note].join('\n');}}
function canLeaveEditor(){return !saveBusy&&(!editorDirty()||confirm('Nội dung chưa lưu. Bỏ thay đổi để chuyển vị trí? / 尚未保存，确认离开？'));}
const editorScratch=createEditorScratch({storage:localStorage});
function scratchScope(p=draft){return session?.uid&&p?{uid:session.uid,projectId:p.projectId,drawingId:p.drawingId,pinId:p.id}:null;}
function persistEditorScratch(){const scope=scratchScope();if(!scope||!editorDirty()||!canChangePin(draft))return;try{editorScratch.save(scope,{description:$('description').value,state:$('state').value,version:draft.version||0,page:draft.page,x:draft.x,y:draft.y});}catch(e){saveFeedback('Không lưu tạm được ghi chú: '+e.message);}}
async function restoreEditorScratch(){if(!session||!pdf||!project||!drawing||!canChangePin(null)||!verifiedPages.has(JSON.stringify([project,drawing,page])))return say('Mở trang bản vẽ đã xác nhận quyền trước khi phục hồi.');if(draft||saveBusy)return say('Đóng ghi chú đang mở trước khi phục hồi.');let rows;try{rows=editorScratch.list(session.uid,project,drawing).filter(r=>r.value.page===page);}catch(e){return say('Không đọc được bản nháp: '+e.message);}if(!rows.length)return say('Không có ghi chú lưu tạm trên trang này.');const visible=Offline.visiblePins(marks,pendingRows,project,drawing,page);const eligible=rows.filter(({scope,value})=>{const p=visible.find(x=>x.id===scope.pinId);return p?!p.deleted&&!p.pending&&(p.version||0)===value.version&&canChangePin(p):value.version===0&&!marks.some(x=>x.id===scope.pinId)&&!pendingRows.some(x=>x.projectId===project&&x.drawingId===drawing&&x.pinId===scope.pinId);});if(!eligible.length)return say('Các bản nháp đang xung đột hoặc chưa đồng bộ. Dữ liệu lưu tạm vẫn được giữ; không tự ghi đè.');const {scope,value}=eligible[0];const existing=visible.find(p=>p.id===scope.pinId);if(rows.length!==eligible.length)say('Có '+(rows.length-eligible.length)+' bản nháp xung đột được giữ nguyên.');if(!confirm('Phục hồi ghi chú lưu tạm lúc '+new Date(value.at).toLocaleString('vi-VN')+'? Khôi phục nội dung và ảnh đã lưu tạm.'))return;edit(existing||{id:scope.pinId,page:value.page,x:value.x,y:value.y,version:0,state:'open',description:''});$('description').value=value.description;$('state').value=value.state;const opened=draft,e=epoch;try{const photos=await enqueuePhotoScratch(()=>Promise.all(['before','after'].map(k=>editorPhotos.load({...scope,version:value.version},k))));if(draft!==opened||e!==epoch||!canChangePin(opened))return;for(const [i,k] of ['before','after'].entries())if(photos[i]&&!selectedPhotos[k])choosePhoto(k,photos[i],opened.id,false);saveFeedback('Đã phục hồi bản nháp. Kiểm tra ảnh và thông tin quản lý trước khi lưu.');}catch(err){if(draft===opened&&e===epoch)saveFeedback('Đã phục hồi văn bản; chưa đọc được ảnh lưu tạm: '+err.message);}}
$('description').addEventListener('input',persistEditorScratch);$('state').addEventListener('change',persistEditorScratch);window.addEventListener('pagehide',persistEditorScratch);$('restoreScratch').onclick=restoreEditorScratch;
function editorDirty(){return !!draft&&($('description').value!==(draft.description||'')||$('state').value!==(draft.state||'open')||!!selectedPhotos.before||!!selectedPhotos.after||nativeStampPending||mgDirty());}
function edit(p,media={}){closeEditor();draft={...p,projectId:project,drawingId:drawing};$('description').value=p.description||'';$('state').value=p.state||'open';mgInit(p);$('editorTitle').textContent=p.version?'Cập nhật lỗi / 更新':'Lỗi mới / 新问题';$('audit').textContent=p.version?'Tạo: '+p.createdBy+' · Cập nhật: '+p.updatedBy+' · '+new Date(p.updatedAt).toLocaleString('vi-VN'):'';for(const k of ['before','after'])if(media[k]&&/^data:image\/jpeg;base64,/.test(media[k])){$(k+'Preview').src=media[k];$(k+'Preview').hidden=false}$('pinHistoryPanel').hidden=!p.version;$('editor').hidden=false;$('editor').scrollTop=0;roleUI(); $('editor').focus?.();}
// V8.8 durable local outbox; never acknowledge before transaction commit.
const queueOwner=()=>session?.uid||'';
const queueKey=()=> 'sitecam_v8_pending_'+(session.role==='admin'?session.email:session.uid);
let bus=null;try{bus=new BroadcastChannel('sitecam-v8-outbox');bus.onmessage=event=>{if(session){if(event.data==='durable-change')recoverOldQueue();else{queueStatus();void flush();}}}}catch{}
function refreshQueueRows(rows){pendingRows=rows;renderMarks();renderQueue();}
const backupDownload=temporaryDownload($('backupDownloadLink'),{ttl:300000});
const rosterFileDownload=temporaryDownload($('rosterDownloadLink'));
let rosterDownloadRun=0;
function invalidateRosterDownload(){rosterDownloadRun++;rosterFileDownload.clear();}
function rosterDownloadAlive(e,run,p=null){return e===epoch&&run===rosterDownloadRun&&session?.role==='admin'&&$('admin').open&&(!p||p===project);}
function updateQueueHealth(){renderCompactConnection();if(!session||!queueReady)return;$('queueHealth').textContent=queueMessage(queueHealth(pendingRows,{online:navigator.onLine,legacy:Offline.legacyStatus(queueOwner())}));}
function renderCompactConnection(){
 offlineActions();const b=$('connectionToggle'),q=$('queueToggle');if(!b||!q)return;
 const online=navigator.onLine,state=online?(coldOfflineGrant?'reconnect':'online'):'offline';
 const label=state==='reconnect'?'Có mạng, cần xác thực lại':online?'Có kết nối mạng':'Ngoại tuyến';
 b.dataset.connection=state;b.title=label;b.setAttribute('aria-label',label+' · xem chi tiết');
 const warning=!!session&&(!queueReady||pendingRows.some(x=>x.conflict||x.blocked));
 q.dataset.warning=warning?'true':'false';q.dataset.pending=session&&queueReady&&pendingRows.length?String(pendingRows.length):'';
 const detail=!session?'Hàng chờ':!queueReady?'Chưa xác nhận hàng chờ':pendingRows.length+' cập nhật chưa gửi'+(warning?' · Có mục cần xử lý':'');q.title=detail;q.setAttribute('aria-label',detail);
}
$('connectionToggle').onclick=()=>{const panel=$('offlineLibrary');panel.open=!panel.open;$('connectionToggle').setAttribute('aria-expanded',String(panel.open));};
$('offlineLibrary').addEventListener('toggle',()=>{$('connectionToggle').setAttribute('aria-expanded',String($('offlineLibrary').open));});
window.addEventListener('online',renderCompactConnection);window.addEventListener('offline',renderCompactConnection);
function renderQueue(){renderManualSync();if(!session)return;updateQueueHealth();const q=pendingRows,holder=$('queue');holder.replaceChildren(document.createTextNode(q.length+' cập nhật chưa gửi'+(Offline.legacyStatus(queueOwner())?' · Đang kiểm tra kho cũ; chưa xóa dữ liệu':'')+(q.some(x=>x.conflict)?' · Có xung đột, cần đối chiếu':'')+(q.some(x=>x.blocked&&!x.conflict)?' · Có bản nháp bị chặn':'')));$('queueToggle').dataset.pending=q.length?String(q.length):'';for(const x of q){const row=document.createElement('div');row.className='outbox-row';row.textContent=(x.conflict?'Xung đột: ':x.blocked==='restored_review'?'Phục hồi – chờ kiểm tra: ':x.blocked?'Bị chặn ('+x.blocked+'): ':'Chờ: ')+(x.action==='pinDelete'?'Xóa ghim · ':x.approveImprovement===true?'Nghiệm thu · ':'')+x.description;const context=document.createElement('small');context.className='outbox-context';context.textContent=(joinedRows.find(r=>r.id===x.projectId)?.name||x.projectId)+' · '+(x.projectId===project?catalog.find(r=>r.id===x.drawingId)?.name||x.drawingId:x.drawingId)+' · Trang '+x.page;row.append(context);const copy=document.createElement('button');copy.textContent='Xem bản nháp';copy.onclick=()=>{if(row.querySelector('textarea'))return;const a=document.createElement('textarea');a.readOnly=true;a.value=x.description+(x.management?'\n'+Mg.summary({management:x.management,state:x.state}):'');row.append(a);for(const k of ['before','after'])if(x[k]){const link=document.createElement('a');link.href=x[k];link.download=k+'-'+x.pinId+'.jpg';link.textContent='Tải ảnh '+(k==='before'?'hiện trạng':'khắc phục');row.append(link)}};const del=document.createElement('button');del.textContent='Bỏ bản nháp';del.onclick=work(async()=>{if(flushing)throw Error('Đang gửi. Hãy đợi kết thúc.');const owner=queueOwner(),e=epoch;if(!confirm('Bỏ cập nhật chưa gửi này? Không thể hoàn tác.'))return;await Offline.lock(owner,async()=>{if(e!==epoch)return;await Offline.remove(owner,x.operationId,true)});queueStatus();bus?.postMessage('durable-change')});row.append(copy,del);holder.append(row)}$('backupQueue').disabled=!q.length;}
// Render current journal immediately; old IndexedDB recovery is independent.
let recoveryTimer=0;
function queueStatus(){if(!session)return;const owner=queueOwner();try{queueReady=true;refreshQueueRows(Offline.list(owner));}catch(err){queueReady=false;renderCompactConnection();$('queueHealth').textContent='Không xác nhận được hàng chờ. Không xóa dữ liệu hoặc đổi tài khoản.';$('backupQueue').disabled=true;$('queue').textContent='Không đọc được bộ nhớ nhanh: '+err.message+'. Không xóa dữ liệu.';}}
function recoverOldQueue(){if(!session)return;const e=epoch,owner=queueOwner(),key=queueKey();clearTimeout(recoveryTimer);Offline.recoverLegacy(owner,key).then(ok=>{if(e!==epoch||session?.uid!==owner)return;queueStatus();scheduleLocalCompaction();if(!ok||syncAutomatic())recoveryTimer=setTimeout(()=>{if(!document.hidden)recoverOldQueue();},ok?60000:30000);if(ok&&syncAutomatic()&&navigator.onLine&&pendingRows.some(x=>!x.blocked&&!x.conflict))void flush();});}
window.addEventListener('storage',e=>{if(session&&(e.key?.startsWith('sitecam_v9_fast_outbox:')||e.key?.startsWith('sitecam_v10322_outbox_archive:'))){clearTimeout(recoveryTimer);recoveryTimer=setTimeout(recoverOldQueue,100);}});
// V9.0.1: retry only runnable operations, with a separate cooldown per ID.
// One network request per Web Lock. Keep server idempotency and dependencies.
const retryOps=new Map();
const retryKey=(owner,id)=>owner+':'+id;
const terminalQueueErrors=new Set(['stale_version','project_forbidden','not_found','member_blocked','drawing_changed','operation_used','admin_required','member_required','invalid_photo','invalid_text','invalid_state','invalid_location','invalid_id','invalid_management','pin_deleted','pin_not_deleted','pin_delete_forbidden','pin_code_conflict','invalid_pin_code','role_read_only','role_approval_required','role_company_own_only','pin_improvement_required','pin_already_approved']);
function deferOp(owner,id){const key=retryKey(owner,id),old=retryOps.get(key),delay=Math.min(60000,old?old.delay*2:5000);retryOps.set(key,{delay,until:Date.now()+delay});}
function scheduleRetry(delay=retryDelay){clearTimeout(retryTimer);retryTimer=0;if(!syncAutomatic()||!session||!navigator.onLine||document.hidden)return;retryTimer=setTimeout(()=>{retryTimer=0;void flush()},Math.max(100,delay));}
function runnable(rows,owner){const ids=new Set(rows.map(x=>x.operationId));return rows.filter(x=>!x.blocked&&!x.conflict&&(!x.afterOperationId||!ids.has(x.afterOperationId))&&(retryOps.get(retryKey(owner,x.operationId))?.until||0)<=Date.now());}
async function flush({manual=false,signal,alive=()=>true,progress=()=>{}}={}){
 const owner=queueOwner(),e=epoch;
 const summarize=(extra={})=>{const rows=owner?Offline.list(owner):[];return {sent:0,pending:rows.length,blocked:rows.filter(x=>x.blocked&&!x.conflict).length,conflicts:rows.filter(x=>x.conflict).length,failed:0,...extra};};
 if(!manual&&!syncAutomatic())return summarize({skipped:true});
 if(coldOfflineGrant||flushing||!session||!navigator.onLine||signal?.aborted)return summarize({partial:true,skipped:true});
 clearTimeout(retryTimer);retryTimer=0;flushing=true;renderManualSync();
 let busyElsewhere=false,changed=false,failed=0,sent=0,attempted=new Set();
 const active=()=>e===epoch&&session?.uid===owner&&navigator.onLine&&!signal?.aborted&&alive()&&(manual||syncAutomatic());
 try{
  // A manual pass drains the rows present at its start, yielding between records.
  // New records and failed dependencies remain safely queued for the next pass.
  const horizon=new Set(Offline.list(owner).map(x=>x.operationId));
  const bound=manual?horizon.size:4;
  for(let n=0;n<bound&&active();n++){
   const result=await Offline.tryLock(owner,async()=>{
    if(!active())return 'stop';
    const rows=Offline.list(owner),ids=new Set(rows.map(x=>x.operationId));
    const item=rows.find(x=>horizon.has(x.operationId)&&!attempted.has(x.operationId)&&!x.blocked&&!x.conflict&&(!x.afterOperationId||!ids.has(x.afterOperationId))&&(manual||(retryOps.get(retryKey(owner,x.operationId))?.until||0)<=Date.now()));
    if(!item)return 'stop';
    attempted.add(item.operationId);
    progress({message:'Đang gửi '+attempted.size+'/'+horizon.size+' cập nhật…',sent,total:horizon.size});
    try{
     const saved=await api(item.action||'save',item,signal);if(!active())return 'stop';
     if(saved.pin?.id!==item.pinId||item.action==='pinDelete'&&saved.pin.deleted!==true&&!saved.duplicate||item.approveImprovement===true&&saved.pin.state!=='closed'&&!saved.duplicate||!Number.isSafeInteger(saved.pin.version)||saved.pin.version<item.version+1)throw Error('Chưa xác nhận đúng ghim trên máy chủ');
     invalidatePreparedProject(owner,item.projectId,'write');
     if(saved.pin.version===item.version+1){const prior=localMedia.get(localMediaKey({id:item.pinId,version:item.version},item.projectId,item.drawingId))||{};rememberMedia(saved.pin,{...prior,...(item.before?{before:item.before}:{}),...(item.after?{after:item.after}:{})},item.projectId,item.drawingId);}
     await Offline.remove(owner,item.operationId);
     sent++;changed=true;retryOps.delete(retryKey(owner,item.operationId));
     // Inform other windows even if the active identity changed during the commit.
     bus?.postMessage('durable-change');
     if(e!==epoch||session?.uid!==owner)return 'stop';
     if(item.projectId===project&&item.drawingId===drawing&&item.page===page){const old=marks.find(x=>x.id===saved.pin.id);if(!old||Number(old.version)<=Number(saved.pin.version)){marks=marks.filter(x=>x.id!==saved.pin.id).concat(saved.pin);}}
     retryDelay=5000;queueStatus();
     if(!manual)say('Đã lưu lên máy chủ.'+(['failed','partial','limit'].includes(saved.push)?' Một số thông báo đẩy chưa gửi được.':''));
     return 'next';
    }catch(err){
     if(!active())return 'stop';
     if(terminalQueueErrors.has(err.message)){try{await Offline.mark(owner,item.operationId,err.message);changed=true;queueStatus();bus?.postMessage('durable-change');say(labels[err.message]||err.message);return 'next';}catch{}}
     failed++;if(!manual)deferOp(owner,item.operationId);
     say('Một cập nhật chưa gửi được. Bản nháp vẫn lưu trên máy; '+(manual?'bấm Đồng bộ để thử lại. ':'tự thử lại. ')+(err?.name==='AbortError'||err?.name==='TimeoutError'?'Kết nối quá thời gian.':labels[err.message]||startupMessage(err)||err.message||'Lỗi kết nối.'));
     return manual?'stop':'next';
    }
   });
   if(!result.acquired){busyElsewhere=true;break;}
   if(result.value==='stop')break;
   await new Promise(resolve=>setTimeout(resolve,0));
  }
 }catch(err){if(e===epoch){failed++;say('Chưa xử lý được hàng chờ. Dữ liệu vẫn lưu trên máy. '+(err?.message||''));}}
 finally{
  flushing=false;
  if(e===epoch&&session?.uid===owner){
   queueStatus();
   if(!manual&&syncAutomatic()){
    const rows=pendingRows,ids=new Set(rows.map(x=>x.operationId));
    const ready=rows.filter(x=>!x.blocked&&!x.conflict&&(!x.afterOperationId||!ids.has(x.afterOperationId)));
    if(busyElsewhere&&ready.length){say('Một cửa sổ SiteCam đang gửi dữ liệu. Sẽ tự thử lại; nếu kéo dài, sao lưu rồi đóng các cửa sổ SiteCam khác.');scheduleRetry(2000);}
    else if(ready.length){const now=Date.now(),next=Math.min(...ready.map(x=>Math.max(0,(retryOps.get(retryKey(owner,x.operationId))?.until||0)-now)));scheduleRetry(failed&&!changed?Math.max(1000,next):Math.max(100,next));}
    else if(!rows.length&&changed)say('Đã đồng bộ hết hàng chờ.');
   }
   renderManualSync();scheduleLocalCompaction();
  }
 }
 return summarize({sent,failed,busyElsewhere,partial:busyElsewhere||!active(),cancelled:!active()});
}
// RC8.5: local commit is the only prerequisite for closing the editor.
// A retry of an identical snapshot reuses its operation id, including when a
// transaction completed but the browser did not deliver the acknowledgement.
function saveFeedback(message){$('saveFeedback').textContent=message;}
function setSaveBusy(b){saveBusy=b;renderManualSync();$('save').disabled=b||!canChangePin(draft);$('cancel').disabled=b;$('closeEdit').disabled=b;$('editor').classList.toggle('saving-note',b);}
$('save').onclick=async()=>{
 if(!draft||!session||saveBusy)return;
 if(!canChangePin(draft))return say('Không có quyền sửa lỗi này. Nội dung chưa lưu vẫn ở cửa sổ.');
 if($('state').value==='closed'&&!canApprove())return say(labels.role_approval_required);
 const opened=draft,who=epoch,owner=queueOwner(),p={...draft};
 const same=()=>who===epoch&&session?.uid===owner&&draft===opened;
 const normalLabel=$('save').textContent;
 let committed=false;
 try{
  saveFeedback('');
  if((coldOfflineGrant||!navigator.onLine)&&!offlineAllowed(project))throw Error('Phiên ngoại tuyến đã hết hạn. Kết nối mạng để tiếp tục.');
  const description=$('description').value.trim(),state=$('state').value;
  const photoOnly=autoPhotoDraft===opened&&!p.version&&!description&&!!selectedPhotos.before;if(!description&&!photoOnly)throw Error('Nhập mô tả lỗi.');
  if((!p.version||!p.description)&&!photoOnly&&!['safety','quality'].includes($('mgIssueType').value))throw Error('Chọn An toàn hoặc Chất lượng.');
  const before=selectedPhotos.before,after=selectedPhotos.after;
  let management;
  try{
   if(Object.values(mgIds).some(id=>!$(id).checkValidity()))throw Error();
   if(photoOnly){const engineer=$('mgEngineer').value.trim();if(engineer)management=Mg.normalize({engineer});}
   else if(mgDirty())management=Mg.normalize(mgRead());
  }catch{throw Error('Kiểm tra số lần lặp, số ngày, hạn khắc phục và thông tin quản lý.');}
  setSaveBusy(true);document.activeElement?.blur();$('save').textContent='Đang lưu…';saveFeedback('Đang lưu trên thiết bị…');
  const [beforeData,afterData]=before||after?await bootDeadline(Promise.all([before?thumbnail(before):'',after?thumbnail(after):'']),'Xử lý ảnh quá thời gian. Ảnh và nội dung vẫn giữ trong cửa sổ; thử lại.',12000):['',''];
  if(!same())throw Error('Phiên đã thay đổi.');
  const content={projectId:p.projectId,drawingId:p.drawingId,pinId:p.id,...(p.pinCode?{pinCode:p.pinCode}:{}),createdById:p.createdById||(session.role==='admin'?session.email:session.uid),version:p.version||0,x:p.x,y:p.y,page:p.page,description,state,...(photoOnly?{photoOnly:true}:{}),...(p.afterOperationId?{afterOperationId:p.afterOperationId}:{}),...(management!==undefined?{management}:{}),before:beforeData,after:afterData};
  const signature=JSON.stringify(content);
  if(saveAttempt?.draft!==opened||saveAttempt.signature!==signature)saveAttempt={draft:opened,signature,item:{...content,operationId:uid(),queuedAt:new Date().toISOString()}};
  const item=saveAttempt.item;
  if(!same()||coldOfflineGrant&&!offlineAllowed(project))throw Error('Phiên đã thay đổi hoặc hết hạn.');
  const rows=await Offline.lock(owner,async()=>{if(!same()||!canChangePin(opened)||((coldOfflineGrant||!navigator.onLine)&&!offlineAllowed(project)))throw Error('Phiên hoặc quyền đã thay đổi.');return Offline.addDurable(owner,item);});
  committed=true;
  const committedScope={uid:owner,projectId:p.projectId,drawingId:p.drawingId,pinId:p.id};try{editorScratch.remove(committedScope);}catch{}void enqueuePhotoScratch(()=>editorPhotos.remove({...committedScope,version:p.version||0})).catch(err=>console.warn('SiteCam draft photo cleanup:',err.message)); // The local journal or durable fallback committed before the editor closes.
  if(who!==epoch||session?.uid!==owner)return;
  ++queueRun;pendingRows=rows;queueReady=true;
  if(same()){$('save').textContent=normalLabel;closeEditor();if(photoOnly){const local=Offline.visiblePins(marks,rows,p.projectId,p.drawingId,p.page).find(x=>x.id===p.id);if(local){edit({...local,version:1,afterOperationId:item.operationId},{before:beforeData,after:afterData});classicNote.mount(draft);}}}
  say(photoOnly?'Ảnh đã lưu trên thiết bị.': 'Đã lưu trên thiết bị.');
  // Release the UI before rendering marks, refreshing the queue or using Firebase.
  setTimeout(()=>{if(who!==epoch||session?.uid!==owner)return;try{renderMarks();renderQueue();}catch(err){console.warn('SiteCam queue render',err);markSignature='';}try{bus?.postMessage('durable-change')}catch{}scheduleLocalCompaction();manualSyncMessage='';renderManualSync();void flush();},0);
 }catch(err){
  if(who!==epoch)return;
  const message=labels[err.message]||startupMessage(err)||err.message||String(err);
  if(committed){say('Đã lưu trên thiết bị; mở hàng chờ để kiểm tra đồng bộ.');void flush();}
  else if(same()){$('editor').hidden=false;say(message);saveFeedback(message);}
 }finally{
  setSaveBusy(false);
  if(same())$('save').textContent=normalLabel;
  if(syncAutomatic()&&coldOfflineGrant&&navigator.onLine&&!editorDirty())reconnectColdOffline();
 }
};
$('backupQueue').onclick=work(async()=>{backupDownload.clear();const owner=queueOwner(),e=epoch;const rows=await Offline.list(owner);if(e!==epoch||!rows.length)return;const blob=new Blob([Offline.backup(owner,rows)],{type:'application/json'});backupDownload.show(blob,'SiteCam_pending_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');$('backupStatus').textContent=Offline.legacyStatus(owner)?'Bản sao chỉ gồm các mục đọc được; kho cũ chưa kiểm tra xong. Không xóa dữ liệu gốc.':'Đã tạo bản sao cục bộ. Hãy kiểm tra file đã lưu trước khi xử lý hàng chờ.';say('Đã tạo file sao lưu các bản nháp đọc được. '+(Offline.legacyStatus(owner)?'Kho cũ chưa kiểm tra xong; file có thể chưa đầy đủ. ':'')+'Lưu riêng vì có dữ liệu công trình.');});
$('restoreQueue').onclick=()=>{if(!session||saveBusy||flushing)return say('Hãy hoàn tất thao tác đang thực hiện.');$('restoreQueueFile').click();};
$('restoreQueueFile').onchange=work(async()=>{const input=$('restoreQueueFile'),file=input.files?.[0];input.value='';if(!file||!session)return;if(file.size>Offline.BACKUP_MAX)throw Error('File sao lưu vượt 16 MiB.');const e=epoch,owner=queueOwner(),raw=await file.text();const items=Offline.parseBackup(raw,owner);if(e!==epoch||!session)return;if(!confirm('Phục hồi '+items.length+' bản nháp cùng định danh? Dữ liệu hiện có không bị ghi đè. Bản nhập sẽ chờ kiểm tra trước khi gửi.'))return;const result=await Offline.lock(owner,async()=>{if(e!==epoch||!session)throw Error('Phiên đã thay đổi.');return Offline.restore(owner,raw)});bus?.postMessage('durable-change');if(e!==epoch)return;queueStatus();say('Đã phục hồi '+result.added+' bản nháp; bỏ qua '+result.skipped+' bản trùng. Kiểm tra hàng chờ rồi bấm Gửi lại nếu phù hợp.');});
async function allowAccountSwitch(){if(saveBusy||flushing){say('Đang lưu hoặc gửi bản nháp. Thử lại sau.');return false;}if(editorDirty()){say('Hãy lưu hoặc đóng bản nháp đang chỉnh sửa trước.');return false;}const who=auth?.currentUser;if(!who)return true;const e=epoch,owner=who.uid;try{const key='sitecam_v8_pending_'+(who.isAnonymous?owner:(session?.email||who.email||owner));await Offline.migrate(owner,key);const rows=await Offline.list(owner);if(e!==epoch||auth.currentUser!==who)return false;if(rows.length){if(session){$('queuePanel').open=true;queueStatus();}say('Còn '+rows.length+' bản nháp chưa gửi. Hãy gửi hoặc sao lưu, đối chiếu và xử lý hàng chờ trước khi đổi tài khoản.');return false;}return true;}catch(err){say('Không kiểm tra được hàng chờ. Chưa đổi tài khoản: '+err.message);return false;}}
$('keepStorage').onclick=work(async()=>{const s=navigator.storage;if(!s?.persist)throw Error('Trình duyệt chưa hỗ trợ yêu cầu lưu bền.');const granted=await s.persist();const est=await s.estimate?.();$('storageStatus').textContent=(granted?'Đã cấp lưu bền.':'Chưa được cấp lưu bền; hãy giữ bản sao lưu.')+(est?.usage!==undefined?' Đang dùng khoảng '+Math.round(est.usage/1048576)+' MiB cho trang web.':'');});
$('retry').onclick=work(async()=>{if(!session||!navigator.onLine)return say('Chưa có mạng. Bản nháp vẫn lưu trên máy.');const e=epoch,owner=queueOwner();if(flushing)return say('Đang gửi một cập nhật. Các bản nháp vẫn lưu trên máy.');recoverOldQueue();for(const key of retryOps.keys())if(key.startsWith(owner+':'))retryOps.delete(key);await Offline.lock(owner,()=>Offline.retryBlocked(owner));if(e===epoch){retryDelay=5000;await runManualSync();}});
window.addEventListener('offline',()=>{if(contractorView){say('Mất mạng. Cần kết nối để tải bản vẽ hoặc gửi ảnh cải thiện.');return;}manualSyncMessage='';renderManualSync();cancelDetail();updateQueueHealth();if(session?.companyIdentity){projectError(Error('Cần kết nối mạng để xem dữ liệu cấp công ty.'));return;}clearPinMedia();clearTimeout(retryTimer);retryTimer=0;$('sync').textContent='Ngoại tuyến · dữ liệu trên máy';say('Mất mạng. Không đóng trang; ghim đã lưu sẽ chờ đồng bộ.');});
function expireColdOffline(){if(!coldOfflineGrant||coldOfflineExpired)return;cancelOfflineReadiness();setOfflineProgress(null,'Ngoại tuyến: quyền mở lại đã hết hạn',false,{state:'expired',detail:'Kết nối mạng để xác thực lại; hàng chờ vẫn lưu trên máy.'});cancelDetail();cancelDrawingPrefetch();persistEditorScratch();coldOfflineExpired=true;clearTimeout(coldOfflineTimer);cameraRequest++;cameraModule?.closeCamera();closeSharedPinCamera();nativeTarget=null;nativeStampPending=false;stopPins?.();stopPins=null;renderEpoch++;renderTask?.cancel();renderTask=null;renderBusy=false;clearPageRasters();localMedia.clear();clearOfflinePinPages();verifiedPages.clear();marks=[];markSignature='';hideQuick();closeReport();$('canvas').width=1;$('canvas').height=1;resetSurface();const old=loading||pdf;loading=null;pdf=null;old?.destroy?.().catch(()=>{});renderMarks();roleUI();if(draft){$('editor').hidden=false;saveFeedback('Giấy phép đã hết hạn. Nội dung chưa lưu được giữ trong cửa sổ này; không tự gửi. Hãy sao chép ghi chú hoặc lưu ảnh đã chọn trước khi đóng.');}say('Giấy phép ngoại tuyến hết hạn. Bản nháp đã lưu vẫn an toàn. Kết nối mạng để xác thực lại.');if(syncAutomatic()&&navigator.onLine&&!editorDirty())reconnectColdOffline();}
function reconnectColdOffline(){if(!coldOfflineGrant||!navigator.onLine)return;if(saveBusy||editorDirty()||nativeStampPending||nativeTarget||!$('scCamera').hidden){say('Đã có mạng. Hãy lưu hoặc đóng nội dung đang sửa trước khi xác thực lại.');return;}location.reload();}
window.addEventListener('online',()=>{
 if(contractorView){say('Đã có mạng. Bấm Tải lại để cập nhật lỗi được giao.');return;}
 manualSyncMessage='';renderManualSync();
 if(coldOfflineGrant){if(syncAutomatic())reconnectColdOffline();return;}
 updateQueueHealth();retryDelay=5000;recoverOldQueue();
 if(recoverBoot){const retry=recoverBoot;recoverBoot=null;retry();return;}
 if(!syncAutomatic())return;
 if(session?.company&&project)watchDrawings();
 if(session&&project){const e=epoch,p=project;api('projectAccess',{projectId:p}).then(()=>{if(e===epoch&&p===project)lastAccess={uid:session.uid,p,at:Date.now()};}).catch(err=>{if(e===epoch&&p===project&&['project_forbidden','not_found','member_blocked'].includes(err.message))projectError(err)});}
 void flush();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;renderManualSync();if(coldOfflineGrant){if(!offlineAllowed(project))expireColdOffline();if(syncAutomatic()&&navigator.onLine)reconnectColdOffline();return;}if(session&&navigator.onLine){recoverOldQueue();if(syncAutomatic())void flush();}});
$('cancel').onclick=$('closeEdit').onclick=()=>{if(saveBusy)return;if(editorDirty()&&!confirm('Nội dung hoặc ảnh chưa lưu. Đóng và bỏ thay đổi? / 尚未保存，确认关闭？'))return;closeEditor();if(syncAutomatic()&&coldOfflineGrant&&navigator.onLine)reconnectColdOffline();};$('projects').onchange=()=>{if(coldOfflineGrant){$('projects').value=project;return;}if(!canLeaveEditor()){$('projects').value=project;return;}selectProject($('projects').value)};$('drawings').onchange=()=>{if(coldOfflineGrant){void switchColdDrawing($('drawings').value);return;}if(!canLeaveEditor()){$('drawings').value=drawing;return;}if($('drawings').value)work(openPdf)();else{clearPdf();drawing='';}};$('open').onclick=work(()=>{if(canLeaveEditor())return openPdf()});$('prev').onclick=work(()=>{if(page>1&&canLeaveEditor())return showPage(page-1)});$('next').onclick=work(()=>{if(pdf&&page<pdf.numPages&&canLeaveEditor())return showPage(page+1)});$('page').onclick=work(async()=>{if(!pdf||saveBusy)return;const raw=prompt('Đến trang / 跳转页 (1–'+pdf.numPages+')',String(page));if(raw===null)return;const n=Number(raw.trim());if(!/^\d+$/.test(raw.trim())||!Number.isInteger(n)||n<1||n>pdf.numPages)throw Error('Số trang không hợp lệ / 页码无效');if(n===page||canLeaveEditor())await showPage(n);});$('minus').onclick=work(()=>changeZoom(zoom/1.3));$('plus').onclick=work(()=>changeZoom(zoom*1.3));$('fit').onclick=work(()=>{zoom=1;return showPage(page)});$('newPin').onclick=()=>{if(!canChangePin(null))return say(labels.role_read_only);if(!pdf)return say('Mở bản vẽ trước.');setPlacing(!placing);say(placing?'Chạm vị trí cần ghim.':'Đã hủy chọn vị trí.');};
const needProject=()=>{if(!project)throw Error('Chọn công trình trước.');return project;};
const codePattern=/^(?:(?:ST|NT|CT)-(?:[A-Z][A-Z0-9]{5,39}-)?|SC-)[A-F0-9]{32}$/;
const entryChoiceKey='sitecam_entry_role';
let contractorConfig,contractorModule,contractorConnection,contractorSession,contractorView;
let resumeAccount,joinAfterAuth='',joinInProgress=false;
function entryRole(){try{return localStorage.getItem(entryChoiceKey)||'';}catch{return '';}}
function rememberEntryRole(role){try{localStorage.setItem(entryChoiceKey,role);}catch{}}
function closeContractor(){
 contractorView?.destroy();contractorView=null;contractorSession=null;
 $('contractorWorkspace').hidden=$('contractorWho').hidden=true;
 $('contractorWho').textContent='';
}
async function showContractor({code='',search='',quiet=false}={}){
 const offline=!navigator.onLine;
 if(offline&&code||!contractorConfig){
  if(quiet)return false;
  throw Error('Cần kết nối mạng để mở công trình nhà thầu.');
 }
 let scope=epoch;
 try{
  contractorModule??=import('/contractor.js?v=10342').catch(error=>{contractorModule=null;throw error;});
  const module=await contractorModule;
  contractorConnection??=module.createContractorConnection(contractorConfig,{offline}).catch(error=>{contractorConnection=null;throw error;});
  const connection=await bootDeadline(contractorConnection,'Không khôi phục được phiên nhà thầu. Hãy thử lại.',14000);
  if(scope!==epoch)return false;
  const identity=await connection.connect(!!code);
  if(scope!==epoch)return false;
  if(!identity){if(quiet)return false;throw Error('Không mở được phiên nhà thầu trên thiết bị này.');}
  const grant=code?await identity.api('join',{code}):null;
  if(grant&&grant.projectRole!=='contractor')throw Error('Mã này không phải mã nhà thầu.');
  const storage=module.contractorStorage(identity.uid);
  const items=offline?(await storage.list()).map(pack=>pack.profile):(await identity.api('contractorProjects')).items;
  if(scope!==epoch)return false;
  if(saveBusy||flushing||editorDirty())throw Error('Lưu hoặc đóng ghi chú đang sửa trước khi đổi tài khoản.');
  if(!items.length){
   if(quiet)return false;
   throw Error('Thiết bị chưa được cấp quyền nhà thầu. Nhập mã NT do quản trị viên cấp.');
  }
  const jump=search?module.contractorJump(search):null;
  scope=++epoch;teardown();closeContractor();contractorSession=identity;
  rememberEntryRole('contractor');joinRequested=false;
  $('joinCode').value='';joinMode();$('joinPanel').hidden=true;
  $('contractorWho').hidden=$('contractorWorkspace').hidden=false;
  $('anonymous').hidden=true;$('joinToggle').hidden=$('logout').hidden=false;
  contractorView=module.mountContractor({
   root:$('contractorWorkspace'),api:identity.api,app:identity.app,uid:identity.uid,vapidKey:pushKey,say,
   store:storage,isIdentityCurrent:identity.isCurrent,prepareShell:()=>Push.shellStatus(true),
   showProfile:text=>{$('contractorWho').textContent=text;},
   onEmpty:message=>{$('contractorWho').textContent='';$('joinPanel').hidden=false;say(message||'Thiết bị chưa có quyền nhà thầu còn hiệu lực. Nhập mã được cấp để tham gia.');}
  });
  await contractorView.refresh({items,projectId:grant?.projectId,jump});
  return true;
 }catch(error){
  if(quiet||scope!==epoch)return false;
  const module=contractorModule&&await contractorModule.catch(()=>null);
  throw Error(module?.contractorError(error)||error.message);
 }
}
function completeJoinAfterAuth(){
 if(!joinAfterAuth||!session||joinInProgress)return;
 $('joinCode').value=joinAfterAuth;
 joinAfterAuth='';
 joinMode();$('joinPanel').hidden=false;
 setTimeout(()=>$('join').click(),0);
}
function parseJoin(raw){
 let code=raw.trim();
 if(/^https:\/\//i.test(code)){
  const url=new URL(code);
  if(url.origin!==location.origin||!['/','/internal.html','/contractor.html'].includes(url.pathname))throw Error('Link không thuộc SiteCam này.');
  code=new URLSearchParams(url.hash.slice(1)).get('join')||'';
 }
 return code.trim().toUpperCase();
}
function joinMode(){let code='';try{code=parseJoin($('joinCode').value)}catch{}$('legacyJoinName').hidden=!code.startsWith('SC-');}
$('joinCode').addEventListener('input',joinMode);
$('joinCode').addEventListener('paste',()=>setTimeout(()=>{
 let code;
 try{code=parseJoin($('joinCode').value);}catch{return;}
 if(codePattern.test(code)&&!code.startsWith('SC-'))$('join').click();
},0));
for(const id of ['joinCode','joinName'])$(id).addEventListener('keydown',event=>{
 if(event.key==='Enter'&&!event.isComposing){event.preventDefault();$('join').click();}
});
$('join').onclick=work(async()=>{
 if(joinInProgress)return;
 joinInProgress=true;
 try{
  if(saveBusy||flushing||editorDirty())throw Error('Lưu hoặc đóng ghi chú đang sửa trước khi nhập mã khác.');
  const code=parseJoin($('joinCode').value),name=$('joinName').value.trim();
  if(!codePattern.test(code))throw Error('Kiểm tra lại mã truy cập SiteCam.');
  if(code.startsWith('SC-')&&!name)throw Error('Nhập họ tên để dùng mã chung SC.');
  if(!navigator.onLine)throw Error('Cần kết nối mạng để xác thực mã.');
  if(code.startsWith('NT-')){say('Đang xác thực mã nhà thầu…');await showContractor({code});return;}
  if(contractorView){
   rememberEntryRole('member');closeContractor();
   await resumeAccount(auth.currentUser,{skipContractor:true});
   $('joinCode').value=code;joinMode();$('joinPanel').hidden=false;
  }
  if(!user||!session){
   joinAfterAuth=code;
   try{
    if(!user&&!auth.currentUser)await A.signInAnonymously(auth);
   }catch(error){joinAfterAuth='';throw error;}
   return;
  }
  const r=await api('join',{name,code});
  rememberEntryRole('member');$('joinCode').value='';joinMode();joinRequested=false;$('joinPanel').hidden=true;
  try{localStorage.setItem('sitecam_v8_display_name',r.memberName||name)}catch{}
  if(r.company){stopMultiRefresh?.();stopMultiRefresh=null;session.companyIdentity=true;session.company=r.company;desiredProject='';joinedRows=[];selectProject('');watchCompany();watchProjects();roleUI();refreshPushUI();say('Đã kích hoạt quyền xem và ghi nhận lỗi toàn công ty.');return;}
  const projects=Array.isArray(r.projects)?r.projects:[];
 const selected=r.projectId||projects[0]?.projectId||'';desiredProject=selected;
 if(selected&&joinedRows.some(x=>x.id===selected)){desiredProject='';$('projects').value=selected;if(project!==selected)selectProject(selected);}
 if(r.multi){session.multiPersonId=r.personId;watchMultiMembership();say((r.memberName?r.memberName+' · ':'')+'Đã đăng nhập '+projects.length+' công trình bằng một mã · '+r.deviceCount+'/'+(r.maxDevices||3)+' thiết bị. Chọn công trình trong danh sách.'+(r.excludedCount?' Có '+r.excludedCount+' hồ sơ chưa đủ điều kiện; liên hệ quản trị viên.':''));}
 else say((r.memberName?r.memberName+' · ':'')+'Đã tham gia '+(r.name||'công trình')+'. Đang nhận danh mục bản vẽ.');
 }finally{joinInProgress=false;completeJoinAfterAuth();}
});
const codeViewRun={company:0,personal:0};
function hideSavedCode(prefix){codeViewRun[prefix]++;$(prefix+'Output').hidden=true;$(prefix+'Code').value=$(prefix+'Link').value='';$(prefix+'CodeOwner').textContent='';}
for(const prefix of ['company','personal'])$(prefix+'HideCode').onclick=()=>hideSavedCode(prefix);
function savedCodeButton(v,company,p,valid){const btn=document.createElement('button');btn.type='button';btn.textContent='Xem / sao chép mã';btn.disabled=!v.enabled;btn.onclick=work(async()=>{if(!valid()||session?.role!=='admin')return;const prefix=company?'company':'personal';hideSavedCode(prefix);const seq=codeViewRun[prefix];const r=await api(company?'companyExport':'personalExport',company?{profileId:v.id}:{projectId:p,inviteId:v.id});if(!valid()||session?.role!=='admin'||seq!==codeViewRun[prefix])return;const x=r.items.find(x=>x.id===v.id);if(!x?.code)throw Error('Không có mã còn hiệu lực đã lưu. Có thể bỏ hạn mã cũ hoặc cấp lại khi cần.');$(prefix+'CodeOwner').textContent=(company?'Toàn công ty':r.projectName)+' · '+(x.contractor||x.name)+' · '+(x.title||'');$(prefix+'Code').value=x.code;$(prefix+'Link').value=location.origin+'/internal.html'+'#join='+encodeURIComponent(x.code);$(prefix+'Output').hidden=false;$(prefix+'Output').scrollIntoView({block:'nearest'});});return btn;}
let companyRun=0;
function resetCompanyAdmin(){hideSavedCode('company');rosterClear();companyRun++;$('companyPanel').hidden=true;$('companyRows').replaceChildren();$('companyOutput').hidden=true;$('companyCode').value=$('companyLink').value=$('companyName').value=$('companyTitle').value=$('companyDepartment').value='';$('companyStatus').textContent='';}
async function loadCompany(){const run=++companyRun,e=epoch;const r=await api('companyList');if(e!==epoch||run!==companyRun||session?.role!=='admin')return;$('companyPanel').hidden=false;const root=$('companyRows');root.replaceChildren();for(const v of r.items){const row=document.createElement('div'),label=document.createElement('p'),edit=document.createElement('button'),issue=document.createElement('button'),revoke=document.createElement('button');label.textContent=[v.name,v.department,v.title,v.alias,v.enabled?(v.deviceCount+'/3 thiết bị'+(v.permanent?' · không hết hạn':v.expiresAt<=Date.now()?' · hết hạn kích hoạt':'')):'Chưa cấp mã / đã thu hồi'].filter(Boolean).join(' · ');edit.textContent='Chọn hồ sơ';edit.onclick=()=>{hideSavedCode('company');$('companyName').value=v.name;$('companyTitle').value=v.title;$('companyDepartment').value=v.department;};issue.textContent=v.enabled?'Cấp lại mã':'Tạo mã CT';issue.onclick=work(async()=>{if(v.enabled&&!confirm('Cấp lại mã? Tất cả thiết bị cũ của '+v.name+' sẽ mất quyền.'))return;hideSavedCode('company');const out=await api('companyIssue',{profileId:v.id,days:0,replace:v.enabled});if(e!==epoch)return;$('companyCodeOwner').textContent='Toàn công ty · '+v.name+' · '+v.title;$('companyCode').value=out.code;$('companyLink').value=location.origin+'/internal.html#join='+out.code;$('companyOutput').hidden=false;await loadCompany();if(!out.vaultSaved)rosterStatus('Mã CT vừa cấp chưa được lưu trong kho mã. Hãy sao chép ngay hoặc cấu hình kho mã rồi cấp lại khi thích hợp.');});revoke.textContent='Xóa mã / thu hồi';revoke.disabled=!v.enabled;revoke.onclick=work(async()=>{if(!confirm('Thu hồi quyền toàn công ty của '+v.name+'?'))return;hideSavedCode('company');await api('companyRevoke',{profileId:v.id});if(e!==epoch)return;$('companyOutput').hidden=true;$('companyCode').value=$('companyLink').value='';await loadCompany();});const permanent=document.createElement('button');permanent.textContent='Không hết hạn';permanent.disabled=!v.enabled||v.permanent;permanent.onclick=work(async()=>{if(e!==epoch||!confirm('Giữ nguyên mã '+v.name+' và bỏ hạn kích hoạt? Mã sẽ dùng được đến khi bạn thu hồi.'))return;await api('companyPermanent',{profileId:v.id});if(e===epoch)await loadCompany();});row.append(label,edit,savedCodeButton(v,true,null,()=>e===epoch&&run===companyRun),issue,permanent,revoke);root.append(row);}$('companyStatus').textContent='Đã tải '+r.items.length+' hồ sơ cấp công ty.';}
// V9.1.10 admin-only workbook. No codes are stored in browser storage.
let rosterReview=null,rosterRun=0,rosterBusy=false;
const rosterModule=()=>bootDeadline(import('/internal_roster_excel.mjs?v=10326'),'Không tải được bộ đọc Excel sau 15 giây. Kiểm tra mạng rồi thử lại.',15000);
const rosterAdmin=()=>{if(session?.role!=='admin')throw Error('admin_required');};
let peopleData={items:[],links:[]},peopleProject='',peopleRun=0;
let multiRun=0,multiRecord=null,multiTimer=null,multiBusy=false;
function multiHide(){clearTimeout(multiTimer);multiTimer=null;$('multiCode').value='';$('multiOutput').hidden=true;}
function multiControls(){
 const allowed=session?.role==='admin'&&session.multiProjectPilot===true;
 const selected=$('peopleSelect').value,ready=!!multiRecord&&multiRecord.id===selected&&!multiBusy;
 $('multiLoad').disabled=multiBusy||!selected;
 $('multiIssue').disabled=!allowed||!ready||multiRecord.enabled===true;
 $('multiReplace').disabled=!allowed||!ready||multiRecord.enabled!==true;
 $('multiRevoke').disabled=!allowed||!ready||multiRecord.enabled!==true;
 for(const button of $('multiDevices').querySelectorAll('button'))button.disabled=!allowed||!ready||multiRecord.enabled!==true;
 $('multiCapability').textContent=allowed?'Một mã dùng cho các công trình đã liên kết, tối đa 3 thiết bị.':'Chức năng mã dùng chung chưa được bật ở môi trường này. Bạn vẫn có thể kiểm tra trạng thái.';
}
function multiClear(){multiRun++;multiRecord=null;multiHide();$('multiStatus').textContent='';$('multiProjects').replaceChildren();$('multiDevices').replaceChildren();multiControls();}
function multiCurrent(e,run,id){return e===epoch&&run===multiRun&&session?.role==='admin'&&$('peopleSelect').value===id&&$('admin').open&&$('multiPanel').open;}
const multiReasons={project_unavailable:'Công trình đang khóa hoặc lưu trữ',profile_inactive:'Hồ sơ đã thu hồi, hết hạn hoặc đổi thế hệ',unsupported_role:'Hồ sơ không thuộc nhóm nhân sự công trình',profile_missing_or_ambiguous:'Thiếu hoặc trùng hồ sơ',profile_mismatch:'Hồ sơ chưa khớp',existing_membership:'Thiết bị đã có hồ sơ khác tại công trình'};
function multiShowStatus(r,id){
 multiRecord={...r,id};
 $('multiStatus').textContent=(r.enabled?'Đã cấp mã':'Chưa có mã hoạt động')+' · '+r.deviceCount+'/'+(r.maxDevices||3)+' thiết bị'+(r.projectWarning?' · Cần kiểm tra liên kết công trình':'');
 const projects=$('multiProjects'),devices=$('multiDevices');projects.replaceChildren();devices.replaceChildren();
 if(r.projectWarning){const warning=document.createElement('p');warning.textContent='Chưa xác nhận được danh sách công trình: '+(labels[r.projectWarning]||'Liên kết hồ sơ chưa hợp lệ.')+' Bạn vẫn có thể thu hồi mã hoặc thiết bị.';projects.append(warning);}
 if(Array.isArray(r.projects)){
  const title=document.createElement('strong');title.textContent='Công trình và vai trò';projects.append(title);
  for(const p of r.projects){const row=document.createElement('p');row.textContent=[p.name||p.projectId,p.title,roleNames[p.role]||p.role,p.eligible?'Đủ điều kiện':(multiReasons[p.reason]||'Chưa đủ điều kiện')].filter(Boolean).join(' · ');projects.append(row);}
  if(!r.projects.length&&!r.projectWarning)projects.append(document.createTextNode(' Chưa liên kết hồ sơ công trình.'));
 }
 if(Array.isArray(r.devices)&&r.devices.length){
  const title=document.createElement('strong');title.textContent='Thiết bị đã dùng mã';devices.append(title);
  for(const [i,d] of r.devices.entries()){
   const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');row.className='tools';
   label.textContent='Thiết bị '+(i+1)+' · '+d.uid;label.style.overflowWrap='anywhere';
   button.type='button';button.textContent='Thu hồi thiết bị '+(i+1);button.onclick=multiWork(()=>multiChange('multiDeviceRevoke',false,d.uid));
   row.append(label,button);devices.append(row);
  }
 }
 multiControls();
}
const multiWork=fn=>async()=>{
 if(multiBusy)return;multiBusy=true;multiControls();
 try{await fn();}catch(err){say(labels[err.message]||err.message);}
 finally{multiBusy=false;multiControls();}
};
$('multiLoad').onclick=multiWork(async()=>{
 rosterAdmin();multiClear();const id=$('peopleSelect').value,e=epoch,run=multiRun;
 if(!id)throw Error('Chọn nhân sự đã lưu.');
 try{const r=await api('multiStatus',{personId:id});if(multiCurrent(e,run,id))multiShowStatus(r,id);}
 catch(err){if(multiCurrent(e,run,id))$('multiStatus').textContent='Không tải được trạng thái mã: '+(labels[err.message]||err.message);}
});
async function multiChange(op,replace=false,deviceUid=''){
 rosterAdmin();if(session.multiProjectPilot!==true)throw Error('multi_pilot_disabled');
 const id=$('peopleSelect').value,old=multiRecord,e=epoch;
 if(!old||old.id!==id)throw Error('Kiểm tra trạng thái mã trước.');
 const message=op==='multiDeviceRevoke'?'Thu hồi thiết bị này ở tất cả công trình dùng mã chung? Thiết bị này không thể dùng lại mã hiện tại. Các thiết bị khác vẫn hoạt động.':op==='multiRevoke'?'Thu hồi mã dùng chung và quyền của các thiết bị tại mọi công trình đã liên kết?':replace?'Cấp lại mã dùng chung? Mã cũ và các phiên dùng mã cũ sẽ mất hiệu lực.':'Tạo mã dùng chung cho các công trình đã liên kết với nhân sự này?';
 if(!confirm(message))return;
 multiClear();const run=multiRun;
 try{
  const r=await api(op,{personId:id,revision:old.revision,replace,...(deviceUid?{uid:deviceUid}:{})});
  if(!multiCurrent(e,run,id))return;multiShowStatus(r,id);
  if(r.code){$('multiCode').value=r.code;$('multiOutput').hidden=false;multiTimer=setTimeout(multiHide,120000);}
 }catch(err){if(multiCurrent(e,run,id))$('multiStatus').textContent='Không thực hiện được: '+(labels[err.message]||err.message);}
}
$('multiIssue').onclick=multiWork(()=>multiChange('multiIssue'));
$('multiReplace').onclick=multiWork(()=>multiChange('multiIssue',true));
$('multiRevoke').onclick=multiWork(()=>multiChange('multiRevoke'));
$('multiHide').onclick=multiHide;
$('multiCopy').onclick=work(async()=>{rosterAdmin();const code=$('multiCode').value;if(!code||$('multiOutput').hidden)return;await navigator.clipboard.writeText(code);});
$('admin').addEventListener('toggle',()=>{if(!$('admin').open)multiClear();});
$('multiPanel').addEventListener('toggle',()=>{if(!$('multiPanel').open)multiClear();else multiControls();});
function showPerson(){
 multiClear();const id=$('peopleSelect').value,v=peopleData.items.find(x=>x.id===id),e=epoch;
 $('peopleName').value=v?.name||'';$('peopleUnit').value=v?.unit||'';
 const root=$('peopleLinks');root.replaceChildren();
 for(const l of peopleData.links.filter(x=>x.personId===id)){
  const row=document.createElement('div'),label=document.createElement('p'),unlink=document.createElement('button');
  const projectName=joinedRows.find(x=>x.id===l.projectId)?.name||l.projectId;
  label.textContent=projectName+' · Hồ sơ '+l.inviteId.slice(0,10);
  unlink.type='button';unlink.textContent='Gỡ liên kết công trình';unlink.disabled=session?.multiProjectPilot!==true;
  unlink.onclick=async()=>{
   if(session?.role!=='admin'||session.multiProjectPilot!==true||$('peopleSelect').value!==id||e!==epoch)return;
   if(!confirm('Gỡ '+projectName+' khỏi mã dùng chung của nhân sự này? Quyền từ mã dùng chung tại công trình này sẽ mất hiệu lực. Các công trình khác, mã riêng và dữ liệu đã tạo vẫn giữ.'))return;
   unlink.disabled=true;
   try{await api('peopleUnlink',{personId:id,projectId:l.projectId,inviteId:l.inviteId});if(e===epoch&&$('peopleSelect').value===id)await loadPeople(id);}
   catch(err){if(e===epoch)say(labels[err.message]||err.message);}
   finally{if(row.isConnected)unlink.disabled=session?.multiProjectPilot!==true;}
  };
  row.append(label,unlink);root.append(row);
 }
 $('peopleStatus').textContent=v?'Mã định danh: '+v.id+' · '+root.childElementCount+' hồ sơ đã liên kết. Chức vụ và quyền theo từng hồ sơ công trình.':'';
}
async function loadPeople(selected=''){
 rosterAdmin();const e=epoch,p=project,run=++peopleRun;
 const [data,invites]=await Promise.all([api('peopleList'),p?api('personalList',{projectId:p}):Promise.resolve({items:[]})]);
 if(e!==epoch||p!==project||run!==peopleRun||session?.role!=='admin')return;
 peopleData=data;peopleProject=p;
 options($('peopleSelect'),data.items.map(x=>({id:x.id,name:x.name+' · '+x.unit})),selected,'Tạo người mới');
 options($('peopleInvite'),invites.items.filter(x=>['engineer','supervisor','manager','support'].includes(x.role)).map(x=>({id:x.id,name:x.name+' · '+(x.title||roleNames[x.role]||x.role)})),'','Chọn hồ sơ nhân sự');
 showPerson();if(!selected)$('peopleStatus').textContent=data.items.length+' định danh · '+data.links.length+' liên kết. Chọn hoặc tạo nhân sự.';
}
$('peopleLoad').onclick=work(()=>loadPeople());
$('peopleSelect').onchange=()=>{peopleRun++;showPerson();};
$('peopleSave').onclick=work(async()=>{rosterAdmin();const e=epoch,id=$('peopleSelect').value,run=++peopleRun;const r=await api('peopleSave',{personId:id||null,name:$('peopleName').value.trim(),unit:$('peopleUnit').value.trim()});if(e===epoch&&run===peopleRun)await loadPeople(r.id);});
$('peopleLink').onclick=work(async()=>{
 rosterAdmin();const e=epoch,personId=$('peopleSelect').value,inviteId=$('peopleInvite').value,p=project,run=++peopleRun;
 if(!personId||!inviteId||!p||peopleProject!==p)throw Error('Chọn nhân sự, tải và chọn hồ sơ công trình hiện tại.');
 if(!confirm('Xác nhận hồ sơ công trình thuộc đúng nhân sự này? Nếu đã có mã dùng chung, công trình này sẽ được thêm vào quyền của mã đó.'))return;
 await api('peopleLink',{personId,projectId:p,inviteId});if(e===epoch&&p===project&&run===peopleRun)await loadPeople(personId);
});
function rosterClear(){peopleRun++;multiClear();peopleData={items:[],links:[]};peopleProject='';$('peopleSelect').replaceChildren(new Option('Tạo người mới',''));$('peopleInvite').replaceChildren(new Option('Tải hồ sơ công trình',''));$('peopleName').value=$('peopleUnit').value=$('peopleStatus').textContent='';$('peopleLinks').replaceChildren();invalidateRosterDownload();rosterRun++;rosterReview=null;$('rosterReview').hidden=true;$('rosterRows').replaceChildren();$('rosterStatus').textContent='';$('rosterFile').value='';multiControls();}
const rosterStatus=s=>$('rosterStatus').textContent=s;
const rosterLabels={engineer:'Kỹ sư',supervisor:'Chỉ huy trưởng',manager:'Giám đốc hạng mục',support:'Nhân sự hỗ trợ',contractor:'Nhà thầu',company:'Cấp công ty'};
function rosterDownload(blob,name){rosterFileDownload.show(blob,name);}
$('rosterTemplate').onclick=work(async()=>{invalidateRosterDownload();const e=epoch,run=rosterDownloadRun;try{rosterAdmin();const m=await rosterModule(),blob=await m.workbook(m.HEADERS,[]);if(!rosterDownloadAlive(e,run))return;rosterDownload(blob,'SiteCam_Mau_nhap_nhan_su.xlsx');rosterStatus('Đã tạo mẫu. Nếu chưa tải, chạm đường dẫn bên dưới.');}catch(err){if(rosterDownloadAlive(e,run))rosterStatus('Không thể tạo mẫu: '+(labels[err.message]||err.message));}});
$('rosterFile').onchange=()=>{rosterRun++;rosterReview=null;$('rosterReview').hidden=true;$('rosterRows').replaceChildren();rosterStatus('Bấm Kiểm tra danh sách để đọc tệp.');};
$('rosterPreview').onclick=work(async()=>{const run=++rosterRun,e=epoch;const current=()=>e===epoch&&run===rosterRun;rosterReview=null;$('rosterReview').hidden=true;$('rosterRows').replaceChildren();try{rosterAdmin();if(rosterBusy)throw Error('Đang nhập danh sách.');const file=$('rosterFile').files[0];if(!file)throw Error('Chọn file Excel trước.');rosterStatus('Đang tải bộ đọc Excel…');const m=await rosterModule();if(!current())return;rosterStatus('Đang đọc file Excel…');const rows=await bootDeadline(m.readRoster(file),'Đọc Excel quá 20 giây. Kiểm tra mạng hoặc chọn lại tệp.',20000);if(!current())return;rosterStatus('Đã đọc '+rows.length+' hồ sơ. Đang kiểm tra tên công trình…');const cat=await bootDeadline(api('catalogProjects'),'Không tải được danh mục công trình sau 25 giây. Kiểm tra mạng rồi thử lại.',25000);if(!current())return;const data=m.validateRoster(rows,cat.items);rosterReview={...data,e,run};const root=$('rosterRows');for(const v of data.preview){const p=document.createElement('p');p.textContent=[v.line+'. '+v.project,rosterLabels[v.role],v.name,v.contractor,v.category,v.title,v.alias,v.role==='contractor'?(v.pdf?'Toàn bộ PDF':'Chỉ lỗi được giao'):''].filter(Boolean).join(' · ');root.append(p);}$('rosterSummary').textContent=data.preview.length+' hồ sơ · '+data.groups.length+' nhóm công trình/cấp công ty.';$('rosterReview').hidden=false;rosterStatus('Đã kiểm tra cú pháp. Kiểm tra lại quyền trước khi cấp mã.');}catch(err){if(current()){rosterReview=null;$('rosterReview').hidden=true;rosterStatus('Không thể kiểm tra: '+(labels[err.message]||startupMessage(err)||err.message||String(err))+'\nChưa tạo mã. Sửa lỗi rồi bấm Kiểm tra danh sách lại.');}}});
$('rosterApply').onclick=work(async()=>{rosterAdmin();const ctx=rosterReview;if(!ctx||ctx.e!==epoch||ctx.run!==rosterRun||rosterBusy)throw Error('Kiểm tra lại danh sách trước.');if(!confirm('Tạo mã cho hồ sơ mới của '+ctx.preview.length+' dòng? Không thay mã của hồ sơ đã tồn tại. Kiểm tra quyền PDF của nhà thầu.'))return;const days=0,lines=[];rosterBusy=true;$('rosterFile').disabled=$('rosterPreview').disabled=true;try{for(const g of ctx.groups){if(ctx.e!==epoch||ctx.run!==rosterRun)break;try{const r=await api(g.projectId?'personalBulkImport':'companyBulkImport',{...(g.projectId?{projectId:g.projectId}:{}),rows:g.rows,days});lines.push(g.name+': thêm '+r.added.length+' · giữ nguyên '+r.skipped.length+(r.skipped.length?' ('+r.skipped.map(x=>x.contractor||x.name).join(', ')+')':''));}catch(err){lines.push(g.name+': chưa xác nhận nhập – '+(labels[err.message]||err.message));}if(ctx.e===epoch)rosterStatus(lines.join('\n'));}if(ctx.e===epoch&&ctx.run===rosterRun){rosterReview=null;$('rosterReview').hidden=true;rosterStatus(lines.join('\n')+'\nXuất Excel mã để kiểm tra kết quả. Có thể nhập lại tệp; hồ sơ đã có sẽ không bị thay đổi.');if($('companyPanel').hidden===false)await loadCompany();if(project&&$('personalPanel').hidden===false)await loadPersonal();}}finally{rosterBusy=false;$('rosterFile').disabled=$('rosterPreview').disabled=false;}});
const rosterState={active:'Còn hạn kích hoạt',expired:'Hết hạn kích hoạt',revoked:'Đã thu hồi / chưa cấp',old_generation:'Thế hệ cũ',not_saved:'Không có mã lưu được'};
async function rosterExport(companyScope,e,run){rosterAdmin();const p=companyScope?null:needProject();if(!confirm('Xuất mã đăng nhập '+(companyScope?'cấp công ty':'của công trình đang chọn')+'? File chứa thông tin đăng nhập nhạy cảm.'))return;rosterStatus('Đang đọc danh sách mã từ máy chủ…');const r=await api(companyScope?'companyExport':'personalExport',p?{projectId:p}:{});if(!rosterDownloadAlive(e,run,p))return;const m=await rosterModule(),name=companyScope?'Toan_cong_ty':r.projectName,rows=r.items.map(v=>[companyScope?'Toàn công ty':r.projectName,companyScope?'Cấp công ty':rosterLabels[v.role]||v.role,v.name,v.contractor||'',v.department||v.category||'',v.title||'',v.role==='contractor'?(v.fullDrawings?'Có':'Không'):'',v.deviceCount+'/'+v.maxDevices,v.permanent?'Không hết hạn':v.expiresAt?new Date(v.expiresAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'',rosterState[v.status]||v.status,v.code||'',v.code?location.origin+'/internal.html'+'#join='+encodeURIComponent(v.code):'']);const headers=[...m.HEADERS,'Thiết bị','Hạn kích hoạt (VN)','Trạng thái','Mã đăng nhập','Link mời'];const blob=await m.workbook(headers,rows);if(!rosterDownloadAlive(e,run,p))return;rosterDownload(blob,'SiteCam_Ma_'+name.replace(/[^\p{L}\p{N}_-]+/gu,'_')+'_'+new Date().toISOString().slice(0,10)+'.xlsx');rosterStatus('Đã xuất '+rows.length+' hồ sơ, '+r.items.filter(v=>v.code).length+' mã còn hạn và có bản lưu. Link dùng địa chỉ ứng dụng hiện tại.');}
async function exportRosterWithStatus(scope){invalidateRosterDownload();const e=epoch,p=project,run=rosterDownloadRun;try{await rosterExport(scope,e,run);}catch(err){if(rosterDownloadAlive(e,run,scope?null:p)){rosterFileDownload.clear();rosterStatus('Không thể xuất Excel: '+(labels[err.message]||startupMessage(err)||err.message||String(err))+'\nKiểm tra kết nối và cấu hình kho mã, rồi thử lại.');}}}
$('rosterExportProject').onclick=work(()=>exportRosterWithStatus(false));$('rosterExportCompany').onclick=work(()=>exportRosterWithStatus(true));
$('admin').addEventListener('toggle',()=>{if(!$('admin').open)invalidateRosterDownload();});
$('companyLoad').onclick=work(loadCompany);
$('companySave').onclick=work(async()=>{const e=epoch;await api('companyProfileSave',{name:$('companyName').value.trim(),title:$('companyTitle').value.trim(),department:$('companyDepartment').value.trim()});if(e!==epoch)return;await loadCompany();say('Đã lưu hồ sơ. Bấm Tạo mã CT tại danh sách.');});
for(const [button,input] of [['companyCopy','companyCode'],['companyCopyLink','companyLink']])$(button).onclick=work(async()=>{const el=$(input);if(!el.value)return;if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(el.value);else{el.select();document.execCommand('copy');}say('Đã sao chép.');});
let personalCtx=null,personalRun=0;
function resetPersonal(){hideSavedCode('personal');personalRun++;personalCtx=null;$('personalPanel').hidden=true;$('personalOutput').hidden=true;$('personalCode').value=$('personalLink').value='';$('personalRows').replaceChildren();$('personalStatus').textContent='';}
function personalFields(preferred=''){const vendor=$('personalRole').value==='contractor',dir=personalCtx?.directory||{};const names=vendor?dir.contractors:dir.engineers;$('personalRepLabel').hidden=$('personalPdfLabel').hidden=!vendor;options($('personalName'),(names||[]).map(name=>({id:name,name})),preferred,'Chọn tên');}
const personalLabels={engineer:'Kỹ sư',supervisor:'Chỉ huy trưởng',manager:'Giám đốc hạng mục',support:'Nhân sự hỗ trợ hiện trường',contractor:'Nhà thầu'};
function renderPersonal(r,p){const e=epoch;personalCtx=r;$('personalPanel').hidden=false;$('personalOnly').disabled=r.personalOnly===true;$('personalOnly').textContent=r.personalOnly?'Đã tắt mã chung':'Chỉ dùng mã riêng (tắt mã chung)';personalFields($('personalName').value);const root=$('personalRows');root.replaceChildren();for(const v of r.items){const row=document.createElement('div'),label=document.createElement('p'),edit=document.createElement('button'),revoke=document.createElement('button');label.textContent=[v.name,v.title,v.alias,v.permanent?'Không hết hạn':'',personalLabels[v.role],v.contractor,v.category,v.role==='contractor'?(v.fullDrawings?'Toàn bộ PDF':'Chỉ lỗi của mình'):'',!v.enabled?'Đã thu hồi':v.generation!==r.generation?'Thế hệ cũ':v.redeemed?'Đã kích hoạt '+(v.deviceCount||1)+'/'+(v.maxDevices||3)+' thiết bị':!v.permanent&&v.expiresAt<=Date.now()?'Mã hết hạn':'Chờ nhập mã'].filter(Boolean).join(' · ');edit.textContent='Chọn hồ sơ';edit.onclick=()=>{hideSavedCode('personal');$('personalRole').value=v.role;personalFields(v.role==='contractor'?v.contractor:v.name);$('personalRep').value=v.name;$('personalCategory').value=v.category||'';$('personalTitle').value=v.title||'';$('personalPdf').checked=v.fullDrawings===true;};revoke.textContent='Xóa mã / thu hồi';revoke.disabled=!v.enabled;revoke.onclick=work(async()=>{if(p!==project||!confirm('Thu hồi mã và quyền của '+v.name+'? Yêu cầu đồng bộ bản nháp trước.'))return;hideSavedCode('personal');await api('personalRevoke',{projectId:p,inviteId:v.id});if(p===project){$('personalOutput').hidden=true;$('personalCode').value=$('personalLink').value='';await loadPersonal();}});const permanent=document.createElement('button');permanent.textContent='Không hết hạn';permanent.disabled=!v.enabled||v.permanent||v.generation!==r.generation;permanent.onclick=work(async()=>{if(p!==project||!confirm('Giữ nguyên mã '+v.name+' và bỏ hạn kích hoạt? Mã sẽ dùng được đến khi bạn thu hồi.'))return;await api('personalPermanent',{projectId:p,inviteId:v.id});if(p===project)await loadPersonal();});const issue=document.createElement('button');issue.type='button';issue.textContent=v.enabled?'Cấp lại mã':'Tạo mã mới';issue.onclick=work(async()=>{if(e!==epoch||p!==project||personalCtx!==r)return;if(v.enabled&&!confirm('Cấp lại mã cho '+v.name+'? Mọi thiết bị cũ sẽ mất quyền. Đồng bộ hết dữ liệu trước.'))return;hideSavedCode('personal');const out=await api('personalIssue',{projectId:p,role:v.role,name:v.name,contractor:v.contractor,category:v.category,title:v.title,fullDrawings:v.fullDrawings===true,days:0,replace:v.enabled});if(e!==epoch||p!==project)return;$('personalCodeOwner').textContent=(joinedRows.find(x=>x.id===p)?.name||p)+' · '+(v.contractor?v.contractor+' · '+v.name:v.name)+' · '+v.title;$('personalCode').value=out.code;$('personalLink').value=location.origin+'/internal.html'+'#join='+encodeURIComponent(out.code);$('personalOutput').hidden=false;await loadPersonal();});row.append(label,edit,savedCodeButton(v,false,p,()=>e===epoch&&p===project&&personalCtx===r),issue,permanent,revoke);root.append(row);}for(const [kind,names] of [['engineer',r.directory.engineers],['contractor',r.directory.contractors]])for(const name of names){if(r.items.some(v=>kind==='contractor'?v.role==='contractor'&&v.contractor===name:v.role!=='contractor'&&v.name===name))continue;const row=document.createElement('div'),label=document.createElement('p'),btn=document.createElement('button');label.textContent=name+' · '+personalLabels[kind]+' · Chưa cấp mã';btn.textContent='Chọn để cấp mã';btn.onclick=()=>{$('personalRole').value=kind;personalFields(name);$('personalRep').value='';$('personalCategory').value='';$('personalTitle').value='';$('personalPdf').checked=false;};row.append(label,btn);root.append(row);}}
async function loadPersonal(){const p=needProject(),run=++personalRun;const r=await api('personalList',{projectId:p});if(p!==project||run!==personalRun)return;renderPersonal(r,p);$('personalStatus').textContent='Đã tải '+r.items.length+' hồ sơ. Chỉ quản trị viên được tạo mã.';}
$('personalLoad').onclick=work(loadPersonal);$('personalName').onchange=()=>hideSavedCode('personal');$('personalRole').onchange=()=>{hideSavedCode('personal');personalFields();$('personalTitle').value='';};
$('personalIssue').onclick=work(async()=>{const p=needProject(),role=$('personalRole').value,choice=$('personalName').value,vendor=role==='contractor',name=vendor?$('personalRep').value.trim():choice;if(vendor&&!name)throw Error('Nhập họ tên người được cấp mã nhà thầu.');if(!choice)throw Error('Chọn tên trong danh mục.');const old=personalCtx?.items.find(x=>vendor?x.role==='contractor'&&x.contractor===choice&&x.name===name:x.role!=='contractor'&&x.name===choice);const replace=!!old?.enabled;if(replace&&!confirm('Cấp lại mã cho '+name+'? Tất cả thiết bị cũ sẽ mất quyền. Hãy đồng bộ hết dữ liệu trước.'))return;if(vendor&&$('personalPdf').checked&&!confirm('Cho nhà thầu xem toàn bộ bản vẽ PDF của công trình? Chỉ cấp khi được phép chia sẻ.'))return;hideSavedCode('personal');const r=await api('personalIssue',{projectId:p,role,name,contractor:vendor?choice:'',category:$('personalCategory').value.trim(),title:$('personalTitle').value.trim(),fullDrawings:vendor&&$('personalPdf').checked,days:0,replace});if(p!==project)return;$('personalCodeOwner').textContent=(r.projectName||p)+' · '+(vendor?choice+' · '+name:name)+' · '+(r.profile?.title||'');$('personalCode').value=r.code;$('personalLink').value=location.origin+'/internal.html'+'#join='+r.code;$('personalOutput').hidden=false;await loadPersonal();if(!r.vaultSaved)rosterStatus('Mã vừa cấp chưa được lưu trong kho mã. Hãy sao chép ngay hoặc cấu hình kho mã rồi cấp lại khi thích hợp.');});
$('personalOnly').onclick=work(async()=>{const p=needProject();if(!confirm('Tắt mã chung SC của công trình này? Các thiết bị đã tham gia vẫn giữ quyền. Có thể tiếp tục cấp mã riêng.'))return;await api('personalOnly',{projectId:p});if(p===project)await loadPersonal();});
$('personalCopy').onclick=work(()=>navigator.clipboard.writeText($('personalCode').value));$('personalCopyLink').onclick=work(()=>navigator.clipboard.writeText($('personalLink').value));
$('downloadAll').onclick=work(async()=>{const p=needProject(),e=epoch,items=[...catalog];if(!items.length)throw Error('Chưa có bản vẽ.');if(!confirm('Tải '+items.length+' PDF ('+Math.ceil(items.reduce((a,x)=>a+x.size,0)/1048576)+' MiB) vào bộ nhớ trình duyệt?'))return;for(const r of items)await getPdf(r,p,()=>e===epoch&&p===project,true);say('Đã tải '+items.length+' PDF vào bộ nhớ máy. Có thể dùng PDF đã tải khi mất mạng trong phiên đang mở (tối đa 8 giờ từ lần xác nhận quyền). Mở app mới cần mạng.');});
$('codeInfo').onclick=work(async()=>{const p=needProject(),r=await api('codeInfo',{projectId:p});if(p!==project)return;$('codeStatus').textContent=r.active?'Mã đang hoạt động'+(r.expiresAt?' đến '+new Date(r.expiresAt).toLocaleString('vi-VN'):' · Không hết hạn'):'Không có mã còn hiệu lực';});
$('rotate').onclick=work(async()=>{const p=needProject();if(!confirm('Tạo mã mới? Mã cũ sẽ không dùng để tham gia được nữa.'))return;const r=await api('codeRotate',{projectId:p,days:Number($('days').value),reset:$('reset').checked});if(p!==project)return;resetInvite();$('issuedCode').value=r.code;$('issuedLink').value=location.origin+'/internal.html#join='+encodeURIComponent(r.code);$('invite').hidden=false;$('codeStatus').textContent='Mã mới · '+(r.expiresAt?new Date(r.expiresAt).toLocaleString('vi-VN'):'Không hết hạn')+' · Hãy lưu mã ngay; máy chủ chỉ lưu mã băm.';});
$('deleteCode').onclick=work(async()=>{const p=needProject();if(!confirm('Xóa mã mời? Không xóa bản vẽ hoặc ghim.'))return;await api('codeDelete',{projectId:p,reset:$('reset').checked});if(p===project)resetInvite();say('Đã xóa mã.');});
for(const [id,locked] of [['lock',true],['unlock',false]])$(id).onclick=work(async()=>{const p=needProject();if(!confirm(locked?'Khóa quyền truy cập thành viên công trình?':'Mở lại công trình?'))return;await api('projectLock',{projectId:p,locked});say(locked?'Đã khóa.':'Đã mở khóa.');});
$('copyCode').onclick=work(()=>navigator.clipboard.writeText($('issuedCode').value));$('copyLink').onclick=work(()=>navigator.clipboard.writeText($('issuedLink').value));$('showQR').onclick=work(async()=>{const link=$('issuedLink').value;if(!link)return;await import('/setup_vendor.js?v=7230');if(link!==$('issuedLink').value)return;const {QRCode,QRErrorCorrectLevel}=window.SiteCamSetupQR;const qr=new QRCode(-1,QRErrorCorrectLevel.M);qr.addData(link);qr.make();const n=qr.getModuleCount(),c=$('joinQR'),k=5;c.width=c.height=(n+8)*k;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*k,(y+4)*k,k,k);c.hidden=false;});
for(const op of ['contractorGrant','contractorRevoke'])$(op).onclick=work(async()=>{const p=needProject(),uid=$('contractorUid').value.trim(),name=$('contractorPerson').value.trim(),contractor=$('contractorName').value.trim();if(!confirm((op==='contractorGrant'?'Cấp quyền giới hạn':'Thu hồi quyền')+' cho UID '+uid+' tại công trình '+p+'?'))return;await api(op,{projectId:p,uid,name,contractor});if(p!==project)return;$('contractorStatus').textContent='Đã lưu quyền nhà thầu.';await listMembers();});
let memberDirectoryRun=0,memberDirectory=null;
const memberRoles=['engineer','supervisor','manager','support'];
const rosterRole=r=>r==='contractor'?'Nhà thầu':roleNames[r]||'Chưa xác định';
function resetMemberDirectory(){
 memberDirectoryRun++;memberDirectory=null;
 $('members').replaceChildren();$('membersStatus').textContent='';
}
const memberNode=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const memberButton=(text,action)=>{
 const button=memberNode('button',text);button.type='button';button.onclick=work(action);return button;
};
function renderMemberDirectory(openId=''){
 const state=memberDirectory,box=$('members');
 box.replaceChildren();
 if(!state)return;
 const {rows,p,alive}=state,query=searchText($('memberSearch').value);
 const shown=rows.filter(({row,devices})=>row.id===openId||!query||searchText([row.name,rosterRole(row.role),row.title,row.category,row.contractor,row.id,...devices.map(d=>d.id)].join(' ')).includes(query));
 $('membersStatus').textContent=shown.length+'/'+rows.length+' hồ sơ · '+state.deviceCount+' thiết bị';
 for(const {row,devices} of shown){
  const card=memberNode('details');card.className='member-card';card.open=row.id===openId;
  const source=row.kind==='profile'?(devices.some(d=>d.shared)?'Mã đa công trình':'Mã riêng'):'Thiết bị công trình';
  card.append(memberNode('summary',[row.name||'Chưa có tên',rosterRole(row.role),source].join(' · ')));
  card.append(memberNode('p',[row.status,row.contractor,row.updatedAt?'Cập nhật '+new Date(row.updatedAt).toLocaleString('vi-VN'):''].filter(Boolean).join(' · ')));
  for(const device of devices.length?devices:row.kind==='member'?[row]:[]){
   card.append(memberNode('p','UID '+device.id+' · '+device.status+(device.joinedAt?' · Tham gia '+new Date(device.joinedAt).toLocaleDateString('vi-VN'):'')));
  }
  if(row.kind==='member'&&row.profileId){card.append(memberNode('p','Thiết bị liên kết chưa tìm thấy hồ sơ gốc.'));box.append(card);continue;}
  const form=memberNode('form'),grid=memberNode('div');
  grid.className='member-fields';
  const input=(label,value)=>{
   const field=memberNode('label',label),i=memberNode('input');i.value=value||'';i.maxLength=100;
   field.append(i);grid.append(field);return i;
  };
  const name=input('Họ và tên',row.name);name.required=true;
  const roleLabel=memberNode('label','Loại tài khoản'),role=memberNode('select');
  for(const key of row.role==='contractor'?['contractor']:[...(row.role==='legacy'?['legacy']:[]),...memberRoles]){
   const option=memberNode('option',rosterRole(key));option.value=key;role.append(option);
  }
  role.value=row.role;role.disabled=row.role==='contractor';roleLabel.append(role);grid.append(roleLabel);
  const title=input('Chức vụ',row.title),category=input('Nhóm nhân sự',row.category);
  const actions=memberNode('div');actions.className='tools';
  const save=memberNode('button','Lưu thông tin');save.type='submit';
  const status=memberNode('small');status.setAttribute('role','status');
  actions.append(save);form.append(grid,actions,status);card.append(form);
  form.onsubmit=event=>{
   event.preventDefault();
   if(!alive()||save.disabled)return;
   if(role.value!==row.role&&!confirm('Đổi loại tài khoản của '+row.name+' tại công trình này? Thiết bị sẽ nhận quyền mới khi kết nối mạng.'))return;
   const data={projectId:p,kind:row.kind,id:row.id,revision:row.revision,name:name.value,role:role.value,title:title.value,category:category.value};
   save.disabled=true;status.textContent='Đang lưu…';
   void api('memberProfileSave',data).then(async()=>{
    if(!alive())return;
    await listMembers(row.id);
    if(p===project&&session?.role==='admin'&&$('admin').open)say('Đã cập nhật thông tin thành viên.');
   }).catch(err=>{
    if(alive())status.textContent=err.message==='stale_member_profile'?'Thông tin đã đổi ở thiết bị khác. Bấm Tải lại danh sách rồi sửa tiếp.':({invalid_account_type:'Không thể đổi giữa tài khoản nhà thầu và nhân sự tại đây.',member_name_exists:'Tên này đã có trong một hồ sơ khác của công trình.'}[err.message]||labels[err.message]||err.message);
   }).finally(()=>{save.disabled=false;});
  };
  if(row.kind==='member'&&row.role!=='contractor'){
   actions.append(memberButton(row.blocked?'Cấp lại quyền':'Khóa thiết bị',async()=>{
    if(!alive()||!confirm((row.blocked?'Cấp lại quyền cho ':'Khóa thiết bị của ')+row.name+'?'))return;
    await api('memberSave',{projectId:p,uid:row.id,active:row.blocked});
    if(alive())await listMembers(row.id);
   }));
  }
  if(row.kind==='member'&&row.role==='contractor'){
   actions.append(memberButton('Chọn thiết bị nhà thầu',()=>{
    if(!alive())return;
    $('contractorUid').value=row.id;$('contractorPerson').value=row.name;$('contractorName').value=row.contractor;
   }));
  }
  box.append(card);
 }
}
async function listMembers(openId=''){
 if(session?.role!=='admin'||!project||!$('admin').open)return;
 const p=needProject(),e=epoch,u=session.uid,run=++memberDirectoryRun;
 const alive=()=>run===memberDirectoryRun&&e===epoch&&p===project&&u===session?.uid&&session.role==='admin'&&$('admin').open;
 memberDirectory=null;renderMemberDirectory();$('membersStatus').textContent='Đang tải danh sách thành viên…';
 async function readAll(kind){
  const rows=[],seen=new Set();let cursor=null;
  do{
   if(!alive())return [];
   const r=await api('memberDirectory',{projectId:p,kind,cursor});
   if(!alive())return [];
   for(const item of r.items||[]){
    if(seen.has(item.id))throw Error('Danh sách vừa thay đổi. Hãy tải lại.');
    seen.add(item.id);rows.push(item);
   }
   cursor=r.next||null;
   if(cursor&&cursor!==rows.at(-1)?.id)throw Error('Danh sách trả về không hợp lệ.');
  }while(cursor);
  return rows;
 }
 try{
  const [devices,profiles]=await Promise.all([readAll('member'),readAll('profile')]);
  if(!alive())return;
  const groups=new Map(profiles.map(row=>[row.id,{row,devices:[]}]));
  const rows=[...groups.values()];
  for(const row of devices){
   const group=groups.get(row.profileId);
   if(group)group.devices.push(row);else rows.push({row,devices:[]});
  }
  rows.sort((a,b)=>a.row.name.localeCompare(b.row.name,'vi')||a.row.id.localeCompare(b.row.id));
  memberDirectory={p,alive,rows,deviceCount:devices.length};
  renderMemberDirectory(openId);
 }catch(err){if(alive())$('membersStatus').textContent=labels[err.message]||err.message;}
}
$('listMembers').onclick=work(()=>listMembers());
$('memberSearch').oninput=()=>renderMemberDirectory();
let personnelTree=null,personnelImport=null,legacyAutoRoster=null;
function loadAdvancedRoster(){
 const key=epoch+'/'+project;
 if(legacyAutoRoster?.key===key)return;
 const request=legacyAutoRoster={key};
 void listMembers().finally(()=>{if(legacyAutoRoster===request)legacyAutoRoster=null;});
}
async function loadPersonnelTree(){
 if(!$('admin').open||session?.role!=='admin')return;
 const scope=epoch;
 try{
  if(!personnelTree){
   const module=await (personnelImport??=import('/internal_personnel_tree.mjs?v=10341').catch(error=>{personnelImport=null;throw error;}));
   if(scope!==epoch||!$('admin').open||session?.role!=='admin')return;
   personnelTree??=module.mountPersonnelTree({
    root:$('personnelTree'),request:api,
    isCurrent:()=>session?.role==='admin'&&$('admin').open,
    selectedProject:()=>project,describeError:error=>labels[error.message]||startupMessage(error),
   });
  }
  await personnelTree.load();
 }catch(err){if(scope===epoch&&$('admin').open)$('personnelStatus').textContent=labels[err.message]||err.message;}
}
$('admin').addEventListener('toggle',()=>{
 if($('admin').open){
  void loadPersonnelTree();
  if($('personnelAdvanced').open)loadAdvancedRoster();
 }else {personnelTree?.clear();resetMemberDirectory();}
});
$('personnelAdvanced').addEventListener('toggle',()=>{
 if($('personnelAdvanced').open&&$('admin').open)loadAdvancedRoster();
});
$('personnelRefresh').addEventListener('click',()=>{if(!personnelTree)void loadPersonnelTree();});
let catalogRun=0,manageProjects=[],manageDrawings=[];
function resetCatalogManage(){catalogRun++;manageProjects=[];manageDrawings=[];$('catalogEditor').hidden=true;$('catalogStatus').textContent='';}
function catalogControls(){const p=manageProjects.find(x=>x.id===$('catalogProject').value),d=manageDrawings.find(x=>x.id===$('catalogDrawing').value);for(const [id,enabled] of [['catalogProjectRename',p&&!p.archived],['catalogProjectArchive',p&&!p.archived],['catalogProjectRestore',p?.archived],['catalogDrawingRename',d?.active],['catalogDrawingArchive',d?.active],['catalogDrawingRestore',d?.archived]])$(id).disabled=!enabled;}
async function loadManageDrawings(preferred=''){const r=++catalogRun,p=manageProjects.find(x=>x.id===$('catalogProject').value);manageDrawings=[];options($('catalogDrawing'),[],'','Chọn bản vẽ');catalogControls();if(!p||p.archived)return;const result=await api('catalogDrawings',{projectId:p.id});if(r!==catalogRun||session?.role!=='admin')return;manageDrawings=result.items;options($('catalogDrawing'),manageDrawings.map(x=>({...x,name:x.name+(x.archived?' [Thùng rác]':'')})),preferred,'Chọn bản vẽ');catalogControls();}
async function loadManageCatalog(preferred=project,preferredDrawing=drawing){if(session?.role!=='admin')throw Error('admin_required');const r=++catalogRun;$('catalogStatus').textContent='Đang tải danh sách…';const result=await api('catalogProjects');if(r!==catalogRun||session?.role!=='admin')return;manageProjects=result.items;options($('catalogProject'),manageProjects.map(x=>({...x,name:x.name+(x.archived?' [Thùng rác]':'')})),preferred,'Chọn công trình');$('catalogEditor').hidden=false;await loadManageDrawings(preferredDrawing);$('catalogStatus').textContent='Chọn công trình hoặc bản vẽ cần quản lý.';}
async function changeCatalog(kind,action){if(session?.role!=='admin')throw Error('admin_required');const p=manageProjects.find(x=>x.id===$('catalogProject').value),d=manageDrawings.find(x=>x.id===$('catalogDrawing').value),target=kind==='project'?p:d;if(!p||!target)throw Error('Chọn đối tượng trước.');const args={projectId:p.id,...(kind==='drawing'?{drawingId:d.id}:{})};if(action==='Rename'){const name=prompt('Tên mới / 新名称',target.name);if(name===null)return;if(!name.trim()||name.trim().length>180)throw Error('Tên không hợp lệ.');args.name=name.trim();}else if(action==='Archive'){if(saveBusy||editorDirty()||pendingRows.some(x=>x.projectId===p.id&&(kind==='project'||x.drawingId===d.id)))throw Error('Còn bản nháp hoặc hàng chờ. Đồng bộ hết trước khi xóa.');if(!confirm('Đưa '+target.name+' vào thùng rác? Không xóa PDF Drive, ghim, ảnh. Hãy bảo đảm các thiết bị khác đã đồng bộ hết.'))return;}else if(!confirm('Khôi phục '+target.name+'?'+(kind==='project'?' Quyền và mã cũ có thể hoạt động trở lại.':'')))return;
 await api(kind+action,args);await loadManageCatalog(p.id,d?.id||'');$('catalogStatus').textContent=action==='Archive'?'Đã đưa vào thùng rác.':action==='Restore'?'Đã khôi phục.':'Đã đổi tên.';say($('catalogStatus').textContent);}
$('catalogLoad').onclick=work(()=>loadManageCatalog());$('catalogProject').onchange=work(()=>loadManageDrawings());$('catalogDrawing').onchange=catalogControls;for(const [kind,cap] of [['project','Project'],['drawing','Drawing']])for(const action of ['Rename','Archive','Restore'])$('catalog'+cap+action).onclick=work(()=>changeCatalog(kind,action));
$('newProject').onclick=work(async()=>{const id=uid();desiredProject=id;await api('projectCreate',{projectId:id,name:$('projectName').value});if(!syncAutomatic())await refreshReaders('projects',{isCurrent:()=>!!session});if(joinedRows.some(x=>x.id===id)){$('projects').value=id;selectProject(id);desiredProject='';}$('projectName').value='';say('Đã tạo công trình.')});$('register').onclick=work(async()=>{if(!project)throw Error('Chọn công trình.');const raw=$('driveFile').value.trim(),match=raw.match(/(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{10,150})/);await api('drawingRegister',{projectId:project,drawingId:uid(),name:$('drawingName').value,fileId:match?match[1]:raw});say('Đã đăng ký PDF.');$('driveFile').value=$('drawingName').value='';if(!syncAutomatic())await refreshReaders('drawings',{isCurrent:()=>!!session});});
// RC2.1: distinguish startup stages and report errors instead of leaving a blank shell.
function bootDeadline(promise,label,ms=25000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms);})]).finally(()=>clearTimeout(timer));}
async function boot(){try{say('Đang đọc cấu hình máy chủ…');const controller=new AbortController();const configTimer=setTimeout(()=>controller.abort(),20000);let cfg;try{if(!navigator.onLine){const config=readPublicFirebaseConfig();if(!config)throw Error('Chưa chuẩn bị phiên ngoại tuyến.');cfg={configured:true,config};}else cfg=await bootDeadline((async()=>readApiResponse(await fetch('/api/internal',{cache:'no-store',signal:controller.signal})))(),'Máy chủ cấu hình phản hồi quá thời gian.',20000);}catch(err){if(err.name==='AbortError'||err.name==='TimeoutError')throw Error('Máy chủ cấu hình phản hồi quá thời gian.');throw err;}finally{clearTimeout(configTimer);}if(cfg.configured!==true)throw Error('not_configured');contractorConfig=cfg.config;grantPublicKey=cfg.offlinePublicKey||null;if(navigator.onLine)rememberPublicFirebaseConfig(cfg.config);say('Đang tải Firebase…');const base='/sitecam-firebase/',[M,a,f]=await bootDeadline(Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]),'Tải Firebase quá thời gian. Kiểm tra mạng hoặc trình chặn nội dung rồi tải lại.');A=a;F=f;const app=M.initializeApp(cfg.config,'sitecam-internal');pushApp=app;pushKey=cfg.vapidKey||'';auth=A.getAuth(app);db=F.getFirestore(app);say('Đang khôi phục phiên đăng nhập…');if(navigator.onLine)await bootDeadline(A.setPersistence(auth,A.browserLocalPersistence),'Không khôi phục được bộ nhớ đăng nhập. Tải lại trang; không xóa dữ liệu.');
const query=new URLSearchParams(location.search),contractorEntry=query.get('contractor')==='1';
let invited=new URLSearchParams(location.hash.slice(1)).get('join')||'',initialEntry=true;
let contractorSearch=contractorEntry?location.search:'';
if(invited||contractorEntry){
 $('joinCode').value=invited;joinMode();
 if(contractorEntry){pushJump=null;for(const key of ['contractor','p','d','pin','page'])query.delete(key);}
 history.replaceState(null,'',location.pathname+(query.toString()?'?'+query:''));
}
try{$('joinName').value=localStorage.getItem('sitecam_v8_display_name')||'';}catch{}
$('anonymous').onclick=work(async()=>{if(auth.currentUser?.isAnonymous)return;if(auth.currentUser&&!confirm('Chuyển sang chế độ thành viên?'))return;if(!await allowAccountSwitch())return;if(auth.currentUser)await disablePushBeforeSwitch();await A.signInAnonymously(auth);});
$('login').onclick=work(async()=>{if(auth.currentUser?.isAnonymous&&!confirm('Chuyển sang quản trị sẽ mất phiên thành viên trên máy. Bản nháp cũ vẫn lưu nhưng có thể không gửi lại được. Tiếp tục?'))return;if(!await allowAccountSwitch())return;if(auth.currentUser)await disablePushBeforeSwitch();await A.signInWithPopup(auth,new A.GoogleAuthProvider());});
$('logout').onclick=work(async()=>{
 if(contractorSession){
  if(!confirm('Đăng xuất nhà thầu khỏi thiết bị này? Bạn sẽ cần nhập lại mã truy cập.'))return;
  if(!navigator.onLine)throw Error('Cần kết nối mạng để đăng xuất và tắt nhận thông báo.');
  if(contractorView)await contractorView.disablePush();
  await contractorSession.signOut();
  rememberEntryRole('');closeContractor();
  await resumeAccount(auth.currentUser,{skipContractor:true});
  return;
 }
 if(auth.currentUser?.isAnonymous&&!confirm('Đăng xuất sẽ mất định danh thành viên trên thiết bị này; cần mã mời mới để tham gia lại. Tiếp tục?'))return;if(!await allowAccountSwitch())return;await disablePushBeforeSwitch();await A.signOut(auth);});
const resumeSession=resumeAccount=async (u,{skipContractor=false}={})=>{
 closeContractor();epoch++;teardown();desiredProject='';joinedRows=[];user=u;
 $('login').hidden=!!u&&!u.isAnonymous;$('anonymous').hidden=!!u&&u.isAnonymous;$('logout').hidden=!u;
 $('joinPanel').hidden=!!u&&!u.isAnonymous;
 const first=initialEntry;initialEntry=false;
 let inviteError='';
 if(first&&!skipContractor&&!navigator.onLine&&entryRole()==='contractor'){
  if(await showContractor({quiet:true}))return;
  say('Chưa mở được công trình nhà thầu ngoại tuyến. Kết nối mạng để xác thực hoặc tải lại dữ liệu.');
  return;
 }
 if(first&&!skipContractor&&!joinAfterAuth&&navigator.onLine){
  let code='';
  try{code=parseJoin(invited);}catch(error){inviteError=error.message;}
  const canEnter=!u||u.isAnonymous||contractorEntry;
  if(canEnter&&code.startsWith('NT-')&&codePattern.test(code)){
   say('Đang xác thực mã nhà thầu…');
   try{if(await showContractor({code,search:contractorSearch}))return;}catch(error){inviteError=error.message;}
  }else if(canEnter&&(contractorEntry||(!code&&entryRole()==='contractor'))){
   say('Đang mở công trình nhà thầu…');
   if(await showContractor({search:contractorSearch,quiet:true}))return;
   if(contractorEntry)inviteError='Nhập mã NT để mở công trình nhà thầu.';
  }
 }
 if(!u){if(!navigator.onLine){say('Không tìm thấy phiên thành viên trên thiết bị này. Kết nối mạng để xác thực; không xóa dữ liệu.');return;}say(inviteError||'Chọn Thành viên (không cần Gmail), nhập mã truy cập hoặc đăng nhập quản trị.');
  if(first&&!inviteError&&invited&&!invited.trim().toUpperCase().startsWith('NT-')&&codePattern.test(invited.trim().toUpperCase())&&!invited.trim().toUpperCase().startsWith('SC-')){
   setTimeout(()=>$('join').click(),0);
  }
  return;
 }const e=epoch;try{if(!navigator.onLine){if(await restoreColdOffline(u,e))return;throw Error('Chưa có bản vẽ ngoại tuyến đủ điều kiện khôi phục.');}const s=await api('session');if(e!==epoch)return;session=s;loadLastManualSync();$('offlineAutomatic').checked=autoPrepareEnabled();$('offlineAutomatic').disabled=!syncAutomatic();notifications.setAutomatic(syncAutomatic());renderManualSync();refreshPushUI();Push.resume({app:pushApp,uid:s.uid,alive:()=>epoch===e&&session?.uid===s.uid}).catch(()=>{});notifications.start(s.uid);try{desiredProject=localStorage.getItem('sitecam_v8_last_'+s.uid)||''}catch{}$('body').hidden=false;$('admin').hidden=s.role!=='admin';$('adminToggle').hidden=s.role!=='admin';$('joinToggle').hidden=s.role!=='member';joinRequested=!!invited;$('joinPanel').hidden=s.role==='admin';$('who').textContent=s.role==='admin'?s.email+' · Quản trị viên':'Thành viên · '+s.uid;say(inviteError||'Đã kết nối.');watchCompany();watchProjects();watchMultiMembership();roleUI();queueStatus();recoverOldQueue();void flush();
 completeJoinAfterAuth();
 if(first&&!inviteError&&s.role==='member'&&invited&&!invited.trim().toUpperCase().startsWith('NT-')&&codePattern.test(invited.trim().toUpperCase())&&!invited.trim().toUpperCase().startsWith('SC-'))setTimeout(()=>$('join').click(),0);
 invited='';contractorSearch='';
 try{const intent=JSON.parse(sessionStorage.getItem('sitecam_manual_sync_resume'));sessionStorage.removeItem('sitecam_manual_sync_resume');if(intent?.uid===s.uid&&Date.now()-intent.at>=0&&Date.now()-intent.at<300000)setTimeout(()=>void runManualSync(),0);}catch{}}catch(err){if(e!==epoch)return;if(coldOfflineGrant)teardown();$('anonymous').hidden=false;say(labels[err.message]||startupMessage(err)||err.message);if(Offline.networkError(err)||!navigator.onLine)recoverBoot=()=>resumeSession(auth.currentUser);}};const authTimer=setTimeout(()=>{say('Chưa nhận được phiên Firebase. Kiểm tra mạng rồi tải lại trang; không xóa dữ liệu.');$('bootRetry').hidden=false;},25000);A.onAuthStateChanged(auth,u=>{clearTimeout(authTimer);$('bootRetry').hidden=true;$('login').disabled=$('anonymous').disabled=false;recoverBoot=null;resumeSession(u).catch(err=>{console.error('SiteCam session initialization:',err);say('Không khởi tạo được phiên SiteCam: '+(labels[err.message]||startupMessage(err)||err.message||'Lỗi không xác định')+'. Tải lại trang; không xóa dữ liệu.');});},err=>{clearTimeout(authTimer);$('bootRetry').hidden=false;say('Lỗi xác thực Firebase: '+(err.code||'Không xác định')+'. Tải lại trang; không xóa dữ liệu.');});}catch(e){console.error('SiteCam startup:',e);say('Không khởi động được SiteCam: '+(labels[e.message]||startupMessage(e)||e.message||'Lỗi không xác định')+'. Kiểm tra mạng và tải lại trang.');$('login').disabled=$('anonymous').disabled=true;$('bootRetry').hidden=false;recoverBoot=()=>location.reload();}}


// V8.1: UI only; same server, queue, document paths and normalized pin coordinates.
const icons={dashToggle:'<path d="M4 19h16M6 16V9m6 7V4m6 12v-5"/>',adminToggle:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',joinToggle:'<path d="M12 4v16M4 12h16"/>',logout:'<path d="M10 4H4v16h6M10 12h11m-4-4 4 4-4 4"/>',downloadAll:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',fit:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12h8m-4-4v8"/>',newPin:'<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><path d="M12 7v6m-3-3h6"/>',pinsToggle:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/>',reportToggle:'<path d="M5 3h10l4 4v14H5zM15 3v5h4M8 12h8M8 16h8"/>',queueToggle:'<path d="M3 7h18v14H3zM3 7l3-4h12l3 4M9 12h6"/>'};
for(const [id,path] of Object.entries(icons))$(id).innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
let joinRequested=false,baseSize=null,selectedPhotos={before:null,after:null},folderRows=[],folderProject='',folderBusy=false;
function setPlacing(v){placing=v;$('newPin').setAttribute('aria-pressed',String(v));$('scroll').classList.toggle('placing',v);}
function resetSurface(){baseSize=null;cancelGesture();$('paper').classList.remove('ready');$('paper').style.width=$('paper').style.height='';$('emptyPlan').hidden=false;}
function paperSize(z){const box=$('scroll');const fit=Math.max(.02,Math.min((box.clientWidth-6)/baseSize.width,(box.clientHeight-6)/baseSize.height));return {width:Math.max(1,baseSize.width*fit*z),height:Math.max(1,baseSize.height*fit*z)};}
function getAnchor(x,y){const r=$('paper').getBoundingClientRect(),s=$('scroll').getBoundingClientRect();return {x:Math.max(0,Math.min(1,(x-r.left)/r.width)),y:Math.max(0,Math.min(1,(y-r.top)/r.height)),cx:x-s.left,cy:y-s.top};}
function centerAnchor(){const s=$('scroll').getBoundingClientRect();return getAnchor(s.left+s.width/2,s.top+s.height/2);}
function layoutPaper(z,a){if(!baseSize)return;const s=$('scroll'),p=$('paper'),sz=paperSize(z);p.style.width=sz.width+'px';p.style.height=sz.height+'px';p.classList.add('ready');$('emptyPlan').hidden=true;if(a){const pr=p.getBoundingClientRect(),sr=s.getBoundingClientRect();s.scrollLeft+=pr.left-sr.left+pr.width*a.x-a.cx;s.scrollTop+=pr.top-sr.top+pr.height*a.y-a.cy;}else{s.scrollLeft=s.scrollTop=0;}}
async function changeZoom(z,a=centerAnchor()){if(!pdf||!baseSize)return;zoom=Math.max(1,Math.min(6,z));layoutPaper(zoom,a);if(!smoothView||!lastRaster)await showPage(page,a);else scheduleDetail();}

// RC2: old-style pin action bubble. No direct writes; editor and durable queue remain the only save path.
let quickSeq=0,quickTimer=0,quickPin=null;
function hideQuick(){quickSeq++;clearTimeout(quickTimer);quickPin=null;const box=$('quickPin');if(box){box.hidden=true;$('quickThumb').removeAttribute('src');$('quickThumb').hidden=true;$('quickEmpty').hidden=false;}closeFieldPhoto();document.querySelectorAll('.mark.quickSelected').forEach(n=>n.classList.remove('quickSelected'));$('marks')?.querySelector('.quickDraft')?.remove();}
function positionQuick(p){const box=$('quickPin'),paper=$('paper').getBoundingClientRect(),v=$('scroll').getBoundingClientRect();const x=paper.left+p.x*paper.width,y=paper.top+p.y*paper.height;if(x<v.left||x>v.right||y<v.top||y>v.bottom){hideQuick();return false;}box.classList.remove('quickSplit');if(y-v.top>80&&v.bottom-y>box.offsetHeight-20)box.classList.add('quickSplit');const w=box.offsetWidth,h=box.offsetHeight;const left=Math.max(v.left+4,Math.min(v.right-w-4,x-w/2));let top=y+20;if(top+h>v.bottom-4)top=y-h-24;top=Math.max(v.top+4,Math.min(v.bottom-h-4,top));box.style.left=left+'px';box.style.top=top+'px';return true;}
function armQuick(){clearTimeout(quickTimer);quickTimer=setTimeout(hideQuick,7000);}
async function showQuick(p){if(renderBusy||saveBusy||!session||!pdf||!canLeaveEditor())return;closeEditor();if(!navigator.onLine&&(!offlineAllowed(project)||!verifiedPages.has(JSON.stringify([project,drawing,page]))))return say('Cần kết nối mạng để xác nhận quyền.');const seq=++quickSeq,e=epoch,l=loadEpoch,n=page,pr=project,d=drawing;quickPin=p;for(const id of ['quickBefore','quickAfter'])$(id).hidden=!canChangePin(p);$('quickCompare').hidden=!(p.hasBefore||p.hasAfter||p.localBefore||p.localAfter);$('quickDelete').hidden=!canDeletePin(p);$('quickWarning').hidden=!canApprove()||!p.version||!!p.pending;const box=$('quickPin');$('quickNote').textContent=p.description||'Chưa có ghi chú / 暂无备注';renderQuickTranslation(p);
 const shortCode=Offline.compactPinCode(p.pinCode),shortCollision=!!p.pinCode&&Offline.allPins(marks,pendingRows,project,drawing,page).some(x=>x.id!==p.id&&!x.deleted&&Offline.compactPinCode(x.pinCode)===shortCode);$('quickState').textContent=(p.pinCode?shortCode+(shortCollision?' · Trùng ký hiệu; mã đối chiếu: '+p.pinCode:'')+' · ':'')+(p.pending?'Đã lưu trên thiết bị':!p.version?'新标记 / Ghim mới – chưa lưu':p.state==='closed'?'已验收 / Đã nghiệm thu':p.state==='progress'?'整改中 / Đang xử lý':'未整改 / Chưa xử lý');$('quickThumb').hidden=true;$('quickEmpty').hidden=false;$('quickEmpty').textContent=p.hasBefore||p.hasAfter?'…':'📷';box.hidden=false;let mark=[...$('marks').children].find(b=>b.dataset.pinId===p.id);if(!p.version&&!p.pending){mark=document.createElement('button');mark.type='button';mark.className='mark local-pending quickDraft';mark.style.left=p.x*100+'%';mark.style.top=p.y*100+'%';mark.textContent='+';mark.title='Ghim mới chưa lưu';mark.onclick=()=>{};$('marks').append(mark);}mark?.classList.add('quickSelected');if(!positionQuick(p))return;if(p.version||p.pending)armQuick();let cached=cachedMedia(p);if(!navigator.onLine&&p.version&&!p.pending&&!cached.before&&!cached.after){cached={...await restorePhoto(p),...cachedMedia(p)};if(seq!==quickSeq||e!==epoch||l!==loadEpoch||n!==page||!quickPin||quickPin.id!==p.id||!offlineAllowed(pr))return;}const localSrc=cached.before||cached.after;$('quickThumb').dataset.kind=cached.before?'before':'after';if(localSrc){$('quickThumb').src=localSrc;$('quickThumb').hidden=false;$('quickEmpty').hidden=true;positionQuick(p);}if(p.pending||localSrc)return;if(!navigator.onLine||!p.version){if(p.version&&(p.hasBefore||p.hasAfter))$('quickEmpty').textContent='☁';return;}if(!p.hasBefore&&!p.hasAfter)return;try{const r=await pinDetail(p,true);if(seq!==quickSeq||e!==epoch||l!==loadEpoch||n!==page||!quickPin||quickPin.id!==p.id||quickPin.version!==p.version||r.pin?.version!==p.version)return;const src=r.media?.before||r.media?.after;$('quickThumb').dataset.kind=r.media?.before?'before':'after';if(typeof src==='string'&&/^data:image\/jpeg;base64,/.test(src)){$('quickThumb').src=src;$('quickThumb').hidden=false;$('quickEmpty').hidden=true;positionQuick(p);}}catch(err){if(seq===quickSeq){$('quickEmpty').textContent='!';if(['project_forbidden','member_blocked'].includes(err.message))hideQuick();}}}
async function quickEdit(kind,compact=false){let p=quickPin;const e=epoch,l=loadEpoch,n=page;if(!p)return;p=Offline.visiblePins(marks,pendingRows,project,drawing,page).find(x=>x.id===p.id)||p;if(!canChangePin(p)){if(p.version)await detail(p);else say(labels.role_read_only);return;}if(p.pending){const next=Offline.pendingEdit(p,Offline.list(queueOwner()),project,drawing,page);if(!next){say('Bản nháp cần đối chiếu trong hàng chờ.');return;}hideQuick();edit(next,cachedMedia(p));}else {hideQuick();if(p.version&&compact&&!p.legacyImported&&!p.pending){if(!navigator.onLine){await detail(p);}else edit(p,cachedMedia(p));const opened=draft;if(navigator.onLine&&(p.hasBefore||p.hasAfter))pinDetail(p,true).then(r=>{if(e===epoch&&l===loadEpoch&&draft===opened)fillEditorMedia(p,r);}).catch(()=>{});}else if(p.version)await detail(p);else edit(p);}if(e===epoch&&l===loadEpoch&&n===page&&draft?.id===p.id){if(compact){classicNote.mount(draft);}if(kind){const auto=kind==='before'&&!p.version&&!p.pending;if(auto){autoPhotoDraft=draft;$('editor').hidden=true;}await openPinCamera(kind,auto);}}}
function newDraftPin(a){const id=uid(),name=session.role==='admin'?session.email:localStorage.getItem('sitecam_v8_display_name')||'';return {id,pinCode:Offline.newPinCode(Offline.allPins(marks,pendingRows,project,drawing,page),name,id),createdById:session.role==='admin'?session.email:session.uid,version:0,page,x:a.x,y:a.y,description:'',state:'open'};}
function canDeletePin(p){
 return !!session&&!coldOfflineGrant&&['admin','company','legacy','manager','supervisor','engineer'].includes(projectRole())
  &&!!(p?.version||p?.pending)&&(session.role==='admin'||p.createdById===session.uid)&&!p.deleted&&!p.conflict&&!p.blocked;
}
async function deleteQuick(){const p=quickPin;if(!p||!canDeletePin(p))return say('Chỉ người tạo hoặc quản trị viên được xóa ghim.');if(!confirm('Xóa ghim này? Ảnh và lịch sử vẫn được giữ trong thùng rác.'))return;const owner=queueOwner(),e=epoch;const prior=pendingRows.filter(x=>x.projectId===project&&x.drawingId===drawing&&x.pinId===p.id).at(-1);const item={action:'pinDelete',projectId:project,drawingId:drawing,pinId:p.id,operationId:uid(),version:prior?prior.version+1:p.version,page:p.page,x:p.x,y:p.y,description:p.description||'',state:p.state||'open',before:'',after:'',...(p.pinCode?{pinCode:p.pinCode}:{}),...(prior?{afterOperationId:prior.operationId}:{}),queuedAt:new Date().toISOString()};try{const rows=await Offline.lock(owner,async()=>{if(e!==epoch||session?.uid!==owner||project!==item.projectId||drawing!==item.drawingId||page!==item.page||!canDeletePin(p))throw Error('Phiên hoặc quyền đã thay đổi.');return Offline.addDurable(owner,item);});bus?.postMessage('durable-change');if(e!==epoch||session?.uid!==owner)return;hideQuick();refreshQueueRows(rows);scheduleLocalCompaction();manualSyncMessage='';renderManualSync();say(syncAutomatic()?'Đã xóa trên thiết bị; sẽ tự đồng bộ.':'Đã xóa trên thiết bị; bấm Đồng bộ để gửi.');void flush();}catch(err){if(e===epoch)say(labels[err.message]||err.message);}}
$('quickDelete').onclick=work(deleteQuick);
$('trashToggle').onclick=work(async()=>{if(!session||!drawing||!pdf)return say('Mở bản vẽ trước.');if(session.role!=='admin')return say('Chỉ quản trị viên được khôi phục.');const box=$('trashRows');box.replaceChildren();$('trashPanel').open=true;for(const p of marks.filter(x=>x.deleted)){const row=document.createElement('div'),button=document.createElement('button');row.textContent='Ghim '+Offline.compactPinCode(Offline.pinLabels(marks).get(p.id)||p.id)+' · '+p.description+' ';button.textContent='Khôi phục';button.onclick=work(async()=>{if(!confirm('Khôi phục ghim này?'))return;const pr=project,dr=drawing,n=page,e=epoch;const r=await api('pinRestore',{projectId:pr,drawingId:dr,pinId:p.id,operationId:uid(),version:p.version});if(e===epoch&&pr===project&&dr===drawing&&n===page){marks=marks.filter(x=>x.id!==p.id).concat(r.pin);renderMarks();row.remove();}});row.append(button);box.append(row);}if(!box.children.length)box.textContent='Không có ghim đã xóa trên trang hiện tại.';});
$('quickBefore').onclick=work(()=>quickEdit('before'));$('quickAfter').onclick=work(()=>quickEdit('after'));$('quickNote').onclick=work(()=>quickEdit(null,true));$('quickWarning').onclick=()=>{const p=quickPin;if(p?.version&&!p.pending)openReport('pdf',p.id);};
let fieldPhoto=null,fieldPhotoTarget=null,fieldPhotoTrigger=null;
const fieldKinds=['before','after'];
const fieldIds={before:['fieldBefore','quickLarge','fieldBeforeReplace','fieldBeforeZoom'],after:['fieldAfter','quickAfterLarge','fieldAfterReplace','fieldAfterZoom']};
const imageSrc=src=>typeof src==='string'&&/^data:image\/(jpeg|png|webp|gif|avif|bmp|heic|heif);base64,/i.test(src)?src:'';
function closeFieldPhoto(restoreFocus=false){
 fieldPhoto=null;fieldPhotoTarget=null;
 closeFieldZoom();
 $('quickPhoto').hidden=true;$('fieldPhotoStatus').textContent='';
 for(const k of fieldKinds){const img=$(fieldIds[k][1]);img.removeAttribute('src');img.hidden=true;}
 if(restoreFocus&&fieldPhotoTrigger?.isConnected&&!fieldPhotoTrigger.closest('[hidden]'))fieldPhotoTrigger.focus();
 fieldPhotoTrigger=null;
}
function fieldPhotoAlive(view){
 return fieldPhoto===view&&view.epoch===epoch&&view.project===project&&view.drawing===drawing&&session?.uid===view.uid
  &&(navigator.onLine||offlineAllowed(project))
  &&(view.editor?draft===view.pin:quickPin?.id===view.pin.id&&quickPin?.version===view.pin.version);
}
function closeFieldZoom(){
 const dialog=$('fieldZoomView');if(dialog.open)dialog.close();$('fieldZoomImage').removeAttribute('src');
}
function canReviewImprovement(){
 return !!session&&['admin','company','legacy','manager','supervisor','engineer'].includes(projectRole());
}
function canApprovePhoto(view){
 const p=view.pin;
 return canReviewImprovement()&&!coldOfflineGrant&&!saveBusy&&(!view.editor||!editorDirty())
  &&!!(p.version||p.pending)&&p.state!=='closed'&&!p.deleted&&!p.conflict&&!p.blocked&&!!imageSrc(view.media.after);
}
function paintFieldPhoto(view){
 if(!fieldPhotoAlive(view))return;
 const both=view.mode==='both';
 $('fieldPhotoTitle').textContent=both?'So sánh ảnh lỗi và ảnh cải thiện':view.mode==='before'?'Ảnh lỗi':'Ảnh cải thiện';
 $('fieldPhotoSlots').dataset.mode=view.mode;
 $('fieldCompareToggle').hidden=both;
 $('fieldCompareDetails').hidden=!both;
 const info=Mg.current(view.pin);
 $('fieldIssue').textContent=view.pin.description||'Chưa có nội dung';
 $('fieldContractor').textContent=info.contractor||'Chưa phân công';
 $('fieldEngineer').textContent=info.engineer||'Chưa phân công';
 $('fieldApproveLabel').hidden=!canReviewImprovement();
 const approval=$('fieldApprove');approval.checked=view.pin.state==='closed';approval.disabled=!both||!canApprovePhoto(view);
 $('fieldApproveLabel').title=approval.checked?'Đã nghiệm thu':!view.media.after?'Cần ảnh cải thiện để nghiệm thu':'Xác nhận nghiệm thu ảnh cải thiện';
 for(const k of fieldKinds){
  const [slot,id,replace,zoomId]=fieldIds[k],figure=$(slot),img=$(id),source=imageSrc(view.media[k]);
  figure.hidden=!both&&k!==view.mode;
  if(source)img.src=source;else img.removeAttribute('src');
  img.hidden=$(zoomId).hidden=!source;figure.querySelector('small').hidden=!!source;
  $(replace).hidden=!canChangePin(view.pin)||!!(view.pin.pending&&(view.pin.conflict||view.pin.blocked));
  $(replace).textContent=source?'Thay ảnh':'Nhập ảnh trong máy';
 }
}
async function openFieldPhoto(pin,mode,editor=false){
 if(!pin||!session||(!navigator.onLine&&!offlineAllowed(project)))return;
 const trigger=document.activeElement;
 clearTimeout(quickTimer);closeFieldPhoto();
 fieldPhotoTrigger=trigger;
 const media=editor?Object.fromEntries(fieldKinds.map(k=>[k,imageSrc($(k+'Preview').getAttribute('src'))])):cachedMedia(pin);
 const view=fieldPhoto={pin,mode,media,editor,epoch,project,drawing,uid:session.uid};
 if(!editor&&mode!=='both')view.media[mode] ||= imageSrc($('quickThumb').getAttribute('src'));
 $('quickPhoto').hidden=false;paintFieldPhoto(view);$('quickPhotoClose').focus();
 if(editor||!pin.version||pin.pending||fieldKinds.every(k=>view.media[k]||!pin[k==='before'?'hasBefore':'hasAfter']))return;
 try{
  $('fieldPhotoStatus').textContent='Đang đọc ảnh…';
  const r=navigator.onLine?await pinDetail(pin,true):{pin,media:await restorePhoto(pin)};
  if(!fieldPhotoAlive(view))return;
  if(r.pin?.version===pin.version)Object.assign(view.media,r.media);
  $('fieldPhotoStatus').textContent=navigator.onLine?'':'Ngoại tuyến · ảnh đã lưu trên máy';
  paintFieldPhoto(view);
 }catch(err){
  if(!fieldPhotoAlive(view))return;
  if(['project_forbidden','member_blocked'].includes(err.message)){hideQuick();say(labels[err.message]||err.message);return;}
  $('fieldPhotoStatus').textContent=labels[err.message]||'Chưa đọc được ảnh. Vui lòng thử lại.';
 }
}
$('quickThumb').tabIndex=0;
$('quickThumb').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('quickThumb').click();}};
$('quickThumb').onclick=work(()=>openFieldPhoto(quickPin,$('quickThumb').dataset.kind||'before'));
$('quickCompare').onclick=work(()=>openFieldPhoto(quickPin,'both'));
$('editorCompare').onclick=work(()=>openFieldPhoto(draft,'both',true));
$('quickPhotoClose').onclick=()=>{closeFieldPhoto(true);if(quickPin)armQuick();};
$('fieldZoomClose').onclick=closeFieldZoom;
$('fieldZoomView').oncancel=event=>{event.preventDefault();closeFieldZoom();};
$('fieldApprove').onchange=work(async()=>{
 const view=fieldPhoto;
 if(!view||!fieldPhotoAlive(view)||!canApprovePhoto(view)){if(view)paintFieldPhoto(view);return;}
 if(!navigator.onLine&&!offlineAllowed(project)){paintFieldPhoto(view);return say('Cần xác nhận quyền ngoại tuyến trước khi nghiệm thu.');}
 setSaveBusy(true);$('fieldApprove').disabled=true;
 try{
  const rows=await Offline.lock(view.uid,async()=>{
   if(!fieldPhotoAlive(view)||!canReviewImprovement())throw Error('Phiên hoặc quyền đã thay đổi.');
   const queued=Offline.list(view.uid),current=Offline.visiblePins(marks,queued,view.project,view.drawing,page).find(p=>p.id===view.pin.id);
   if(!current||current.version!==view.pin.version||current.state==='closed'||current.operationId!==view.pin.operationId
     ||current.conflict||current.blocked||(!current.hasAfter&&!current.localAfter))throw Error('Ghim hoặc ảnh cải thiện đã thay đổi. Mở lại ghim để kiểm tra.');
   const p=current.pending?Offline.pendingEdit(current,queued,view.project,view.drawing,page):current;
   if(!p)throw Error('Hàng chờ của ghim cần đối chiếu trước khi nghiệm thu.');
   return Offline.addDurable(view.uid,{projectId:view.project,drawingId:view.drawing,pinId:p.id,operationId:uid(),
    version:p.version,page:p.page,x:p.x,y:p.y,description:p.description||'',state:'closed',approveImprovement:true,
    before:'',after:'',...(p.pinCode?{pinCode:p.pinCode}:{}),...(p.createdById?{createdById:p.createdById}:{}),
    ...(p.afterOperationId?{afterOperationId:p.afterOperationId}:{}),queuedAt:new Date().toISOString()});
  });
  bus?.postMessage('durable-change');
  if(view.epoch!==epoch||view.uid!==session?.uid)return;
  ++queueRun;queueReady=true;
  if(view.editor&&draft===view.pin)closeEditor();else hideQuick();
  manualSyncMessage='';refreshQueueRows(rows);scheduleLocalCompaction();
  say(syncAutomatic()?'Đã nghiệm thu trên thiết bị; sẽ tự đồng bộ.':'Đã nghiệm thu trên thiết bị; bấm Đồng bộ để gửi.');
 }catch(error){
  if(fieldPhotoAlive(view))$('fieldPhotoStatus').textContent=labels[error.message]||error.message;
 }finally{
  setSaveBusy(false);
  if(fieldPhotoAlive(view))paintFieldPhoto(view);
  if(view.epoch===epoch&&view.uid===session?.uid)void flush();
 }
});
$('fieldCompareToggle').onclick=()=>{if(fieldPhoto){fieldPhoto.mode='both';paintFieldPhoto(fieldPhoto);}};
$('quickPhoto').onclick=e=>{if(e.target===$('quickPhoto'))$('quickPhotoClose').click();};
$('quickEmpty').onclick=work(()=>quickEdit('before'));
for(const k of fieldKinds){
 const preview=$(k+'Preview');
 preview.tabIndex=0;preview.setAttribute('role','button');preview.setAttribute('aria-label',k==='before'?'Xem và thay ảnh lỗi':'Xem và thay ảnh cải thiện');
 preview.onclick=work(()=>openFieldPhoto(draft,k,true));
 preview.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();preview.click();}};
 $(fieldIds[k][3]).onclick=()=>{
  const view=fieldPhoto;if(!view||!fieldPhotoAlive(view))return;
  const source=imageSrc(view.media[k]);if(!source)return;
  const title=$(fieldIds[k][0]).querySelector('figcaption').textContent,dialog=$('fieldZoomView');
  $('fieldZoomTitle').textContent=$('fieldZoomImage').alt=title;$('fieldZoomImage').src=source;dialog.showModal();
 };
 $(fieldIds[k][2]).onclick=()=>{
  const view=fieldPhoto;if(!view||!fieldPhotoAlive(view)||!canChangePin(view.pin))return;
  fieldPhotoTarget={view,k};$('fieldPhotoPicker').value='';$('fieldPhotoPicker').click();
 };
}
$('fieldPhotoPicker').onchange=work(async()=>{
 const f=$('fieldPhotoPicker').files[0],target=fieldPhotoTarget;
 fieldPhotoTarget=null;$('fieldPhotoPicker').value='';
 if(!f||!target||!fieldPhotoAlive(target.view)||!canChangePin(target.view.pin))return;
 const {view,k}=target;
 if(!validFieldFile(f))return;
 closeFieldPhoto();
 if(!view.editor)await quickEdit();
 if(draft?.id!==view.pin.id||epoch!==view.epoch||project!==view.project||drawing!==view.drawing||!canChangePin(draft))return;
 choosePhoto(k,f,draft.id);
 saveFeedback('Đã chọn ảnh. Bấm Lưu để lưu ảnh vào ghim.');
});
$('scroll').addEventListener('scroll',()=>{if(quickPin&&!fieldPhoto)hideQuick();},{passive:true});
document.addEventListener('pointerdown',e=>{if(quickPin&&!e.target.closest('#quickPin,#quickPhoto,.mark'))hideQuick();},{passive:true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('fieldZoomView').open){if(fieldPhoto)$('quickPhotoClose').click();else if(quickPin)hideQuick();}});
window.addEventListener('resize',()=>{if(quickPin&&!fieldPhoto)hideQuick();});

let pointers=new Map(),holdTimer=0,gesture=null,holdReady=false,resizeTimer=0,gestureFrame=0,pendingLayout=null;
function flushGestureLayout(){if(gestureFrame)cancelAnimationFrame(gestureFrame);gestureFrame=0;const fn=pendingLayout;pendingLayout=null;fn?.();}
function scheduleGestureLayout(fn){pendingLayout=fn;if(!gestureFrame)gestureFrame=requestAnimationFrame(flushGestureLayout);}
function discardGestureLayout(){if(gestureFrame)cancelAnimationFrame(gestureFrame);gestureFrame=0;pendingLayout=null;}
function cancelGesture(){discardGestureLayout();clearTimeout(holdTimer);pointers.clear();gesture=null;holdReady=false;}
function placeAt(x,y,capture){if(!canChangePin(null))return say(labels.role_read_only);if(!pdf||!baseSize||renderBusy||draft)return;if(!navigator.onLine&&!offlineAllowed(project))return say('Phiên ngoại tuyến hết hạn. Kết nối mạng trước.');const r=$('paper').getBoundingClientRect();if(x<r.left||x>r.right||y<r.top||y>r.bottom)return;const a=getAnchor(x,y);setPlacing(false);void showQuick(newDraftPin(a)).catch(err=>say(err.message));if(capture&&navigator.vibrate)navigator.vibrate(20);}
const view=$('scroll');

let detailTimer=0,detailRun=0,detailTask=null,detailBusy=false;
function cancelDetail(){
 clearTimeout(detailTimer);detailRun++;detailTask?.cancel();
 const c=$('deepZoomCanvas');c.hidden=true;c.style.display='none';c.width=c.height=1;
}
function detailAllowed(){return !!session&&(navigator.onLine&&!coldOfflineGrant||offlineAllowed(project));}
function scheduleDetail(){
 cancelDetail();
 const profile=qualityProfile(quality);if(!pdf||!baseSize||!profile.detailPixels||zoom<=profile.baseZoom||!lastRaster||document.hidden||!detailAllowed())return;
 const doc=pdf,n=page,e=epoch,l=loadEpoch,run=detailRun;
 const alive=()=>run===detailRun&&doc===pdf&&n===page&&e===epoch&&l===loadEpoch&&qualityProfile(quality)===profile&&zoom>profile.baseZoom&&detailAllowed()&&!document.hidden&&!renderBusy&&!pointers.size&&!draft&&!saveBusy&&!reportBusy;
 detailTimer=setTimeout(async()=>{
  if(!alive())return;
  if(detailBusy||prefetchBusy){scheduleDetail();return;}
  detailBusy=true;cancelDrawingPrefetch();
  let scratch=null,task=null;
  try{
   const pg=await doc.getPage(n);if(!alive())return;
   const paper=$('paper').getBoundingClientRect(),box=view.getBoundingClientRect();
   const region=detailRegion(paper,{left:box.left+view.clientLeft,top:box.top+view.clientTop,width:view.clientWidth,height:view.clientHeight},Math.min(window.devicePixelRatio||1,profile.dpr),profile.detailPixels);
   if(!region)return;
   const base=pg.getViewport({scale:1}),viewport=pg.getViewport({scale:paper.width/base.width});
   scratch=document.createElement('canvas');scratch.width=region.width;scratch.height=region.height;
   task=pg.render({canvasContext:scratch.getContext('2d',{alpha:false}),viewport,transform:[region.sx,0,0,region.sy,-region.x*region.sx,-region.y*region.sy]});detailTask=task;
   task.onContinue=resume=>{if(alive())resume();else task.cancel();};
   await task.promise;if(!alive())return;
   const c=$('deepZoomCanvas');c.width=region.width;c.height=region.height;c.getContext('2d').drawImage(scratch,0,0);
   Object.assign(c.style,{left:region.x+'px',top:region.y+'px',width:region.w+'px',height:region.h+'px',display:'block'});
   c.hidden=false;
  }catch{}finally{if(detailTask===task)detailTask=null;if(scratch)scratch.width=scratch.height=1;detailBusy=false;}
 },profile.detailDelay);
}
view.addEventListener('scroll',scheduleDetail,{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDetail();else scheduleDetail();});

function pair(){const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};}
view.addEventListener('pointerdown',e=>{if(!pdf||!baseSize||renderBusy||e.target.closest('.mark')||e.button!==0)return;cancelDetail();hideQuick();if(pointers.size>=2)return;e.preventDefault();view.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});holdReady=false;clearTimeout(holdTimer);if(pointers.size===2){flushGestureLayout();const q=pair();gesture={kind:'pinch',start:Math.max(1,q.d),z:zoom,anchor:getAnchor(q.x,q.y),changed:true};return;}gesture={kind:'pan',x:e.clientX,y:e.clientY,l:view.scrollLeft,t:view.scrollTop,moved:false};if(e.target===$('canvas')&&!placing&&canChangePin(null))holdTimer=setTimeout(()=>{if(gesture?.kind==='pan'&&!gesture.moved){holdReady=true;say('Thả tay để tạo ghim, chọn chụp ảnh hoặc ghi chú.');}},550);});
view.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId)||!gesture)return;e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(gesture.kind==='pinch'&&pointers.size===2){const q=pair(),g=gesture;zoom=Math.max(1,Math.min(6,g.z*q.d/g.start));const z=zoom;scheduleGestureLayout(()=>{const r=view.getBoundingClientRect();layoutPaper(z,{...g.anchor,cx:q.x-r.left,cy:q.y-r.top});});return;}if(gesture.kind==='pan'){const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(Math.hypot(dx,dy)>8){gesture.moved=true;holdReady=false;clearTimeout(holdTimer);}if(gesture.moved){const g=gesture;scheduleGestureLayout(()=>{view.scrollLeft=g.l-dx;view.scrollTop=g.t-dy;});}}});
function endPointer(e,cancel=false){if(!pointers.has(e.pointerId))return;if(cancel)discardGestureLayout();else flushGestureLayout();clearTimeout(holdTimer);pointers.delete(e.pointerId);const g=gesture;if(g?.kind==='pinch'){if(!pointers.size){gesture=null;if(!smoothView||!lastRaster)work(()=>showPage(page,centerAnchor()))();else scheduleDetail();}return;}if(!cancel&&g&&!g.moved){if(holdReady||placing)placeAt(e.clientX,e.clientY,holdReady);}gesture=null;holdReady=false;scheduleDetail();}
view.addEventListener('pointerup',e=>endPointer(e));view.addEventListener('pointercancel',e=>endPointer(e,true));view.addEventListener('lostpointercapture',e=>endPointer(e,true));view.addEventListener('contextmenu',e=>e.preventDefault());
view.addEventListener('wheel',e=>{if(!pdf||!baseSize||!e.ctrlKey)return;e.preventDefault();const a=getAnchor(e.clientX,e.clientY);zoom=Math.max(1,Math.min(6,zoom*Math.exp(-e.deltaY*.005)));layoutPaper(zoom,a);clearTimeout(resizeTimer);if(!smoothView||!lastRaster)resizeTimer=setTimeout(()=>work(()=>showPage(page,a))(),150);else scheduleDetail();},{passive:false});
$('full').onclick=()=>{document.body.classList.toggle('plan-full');$('full').setAttribute('aria-pressed',String(document.body.classList.contains('plan-full')));$('full').title=document.body.classList.contains('plan-full')?'Thoát toàn màn hình / 退出全屏':'Toàn màn hình / 全屏';$('full').setAttribute('aria-label',$('full').title);};
new ResizeObserver(()=>{if(!pdf||!baseSize||gesture||draft)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(pdf&&baseSize&&!gesture&&!draft)work(()=>showPage(page,centerAnchor()))();},180);}).observe(view);
$('adminToggle').onclick=()=>{$('admin').open=!$('admin').open;};$('joinToggle').onclick=()=>{joinRequested=$('joinPanel').hidden;$('joinPanel').hidden=!joinRequested;};$('pinsToggle').onclick=()=>{$('pinPanel').open=!$('pinPanel').open;if($('pinPanel').open)$('queuePanel').open=false;};$('queueToggle').onclick=()=>{$('queuePanel').open=!$('queuePanel').open;if($('queuePanel').open)$('pinPanel').open=false;};for(const [panel,btn] of [['pinPanel','pinsToggle'],['queuePanel','queueToggle'],['admin','adminToggle']]){const sync=()=>$(btn).setAttribute('aria-expanded',String($(panel).open));$(panel).addEventListener('toggle',sync);sync();}
// V8.2 dedicated camera is loaded only when requested; retain existing save/queue contract.
let cameraModule=null,cameraRequest=0,nativeStampPending=false,nativeTarget=null;
let standaloneCamera=null;
function closeSharedPinCamera(notify=false){const c=standaloneCamera;if(!c)return;standaloneCamera=null;clearTimeout(c.timer);try{c.frame.contentWindow.SiteCamClassicShell?.cancelPin();}catch{}c.root.remove();if(notify)c.context.cancel?.();}
function openSharedPinCamera(context){
 closeSharedPinCamera();
 const root=document.createElement('section');root.style.cssText='position:fixed;inset:0;z-index:2147483000;background:#eef4f8;display:flex;flex-direction:column;';
 const header=document.createElement('div');header.style.cssText='display:flex;align-items:center;padding:6px 8px;gap:8px;background:#164b69;color:white;';
 const label=document.createElement('span');label.textContent='Đang mở camera SiteCam…';label.style.flex='1';const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Đóng';cancel.onclick=()=>closeSharedPinCamera(true);header.append(label,cancel);
 const frame=document.createElement('iframe');frame.title='Camera SiteCam';frame.allow='camera; microphone';frame.style.cssText='flex:1;min-height:0;width:100%;border:0';root.append(header,frame);
 const c={root,frame,timer:null,context};standaloneCamera=c;
 const fail=()=>{if(standaloneCamera!==c)return;closeSharedPinCamera(true);say('Không mở được camera chung. Tải lại SiteCam và thử lại.');};
 frame.onload=()=>{if(standaloneCamera!==c)return;if(!context.valid()){closeSharedPinCamera();return;}try{const shell=frame.contentWindow.SiteCamClassicShell;if(!shell?.attachStandalonePin(window,context,blob=>{if(standaloneCamera!==c)return;const valid=context.valid();standaloneCamera=null;clearTimeout(c.timer);root.remove();if(valid&&blob)context.accept(blob);else if(valid)context.cancel?.();}))return fail();clearTimeout(c.timer);label.textContent='Camera · Ghim '+context.meta.code; }catch{fail();}};
 c.timer=setTimeout(fail,20000);frame.src='/index.html?pinCamera=1&v=10319';document.body.append(root);
}
function cameraMeta(k,p){const labels=Offline.pinLabels(Offline.allPins(marks,pendingRows,project,drawing,page)),m=mgRead();const code=p.pinCode||labels.get(p.id)||(!p.version?String(labels.size+1):'');if(!code)throw Error('Chưa xác định được số ghim. Hãy tải lại mặt bằng.');return {kind:k,project:joinedRows.find(x=>x.id===p.projectId)?.name||p.projectId,drawing:catalog.find(x=>x.id===p.drawingId)?.name||p.drawingId,page:p.page,pin:p.id,code:Offline.compactPinCode(code),person:session.role==='admin'?session.email:joinedRows.find(x=>x.id===p.projectId)?.memberName||localStorage.getItem('sitecam_v8_display_name')||'',location:m.location,contractor:m.contractor,description:$('description').value};}
function validFieldFile(f){
 if(f instanceof Blob&&f.size>0&&f.size<=16*1024*1024&&/^image\/(jpeg|png|webp|heic|heif)$/i.test(f.type))return true;
 const message='Chọn ảnh JPEG, PNG hoặc WebP tối đa 16 MB. Thiết bị cần hỗ trợ ảnh HEIC/HEIF.';
 saveFeedback(message);say(message);if(fieldPhoto)$('fieldPhotoStatus').textContent=message;return false;
}
let editorGalleryTarget=null;
function choosePhoto(k,f,target,keep=true){if(!canChangePin(draft)||!f||draft?.id!==target||!validFieldFile(f))return false;const opened=draft;selectedPhotos[k]=f;if(k==='before')defaultPhotoEngineer(opened);if(keep){persistEditorScratch();const p=draft,scope={...scratchScope(p),version:p.version||0};void enqueuePhotoScratch(()=>editorPhotos.save(scope,k,f)).then(ok=>{if(draft===p&&selectedPhotos[k]===f&&!ok)saveFeedback('Ảnh lưu tạm đã thay đổi ở phiên khác.');}).catch(err=>{if(draft===p&&selectedPhotos[k]===f)saveFeedback('Chưa lưu tạm được ảnh. Hãy bấm lưu trước khi đóng: '+err.message);});}$(k+'File').textContent=f.name||'Ảnh SiteCam đã đóng dấu';const reader=new FileReader();reader.onload=()=>{if(draft===opened&&selectedPhotos[k]===f){$(k+'Preview').src=reader.result;$(k+'Preview').hidden=false;}};reader.readAsDataURL(f);return true;}
async function openPinCamera(k,auto=false){if(!canChangePin(draft))return say(labels.role_read_only);if(!draft||!session||nativeStampPending)return;const p=draft,e=epoch,req=++cameraRequest,valid=()=>req===cameraRequest&&e===epoch&&draft===p&&!!session&&canChangePin(p);try{const context={meta:cameraMeta(k,p),valid,accept:b=>{if(!valid())return;const file=b instanceof Blob?b:new File([b],b.name||"SiteCam.jpg",{type:b.type});if(choosePhoto(k,file,p.id)){if(auto)void $('save').onclick();}else if(valid())$('editor').hidden=false;},cancel:()=>{if(valid()&&auto)closeEditor();}};if(window.parent!==window){const shell=window.parent.SiteCamClassicShell;if(shell?.requestPinCamera(window,context))return;if(shell)throw Error('Camera đang bận. Hãy đóng ảnh hoặc cài đặt đang mở rồi thử lại.');}openSharedPinCamera(context);}catch(err){if(valid()){if(auto)closeEditor();say(err.message||'Không mở được camera. Hãy thử lại.');}}}
for(const k of ['before','after']){$(k+'Camera').onclick=()=>openPinCamera(k);$(k+'Gallery').onclick=()=>{if(!nativeStampPending&&canChangePin(draft)){editorGalleryTarget={k,pin:draft};$(k+'Pick').value='';$(k+'Pick').click();}};$(k+'Pick').onchange=()=>{const f=$(k+'Pick').files[0],target=editorGalleryTarget;editorGalleryTarget=null;$(k+'Pick').value='';if(target?.k===k&&target.pin===draft)choosePhoto(k,f,draft.id);};$(k).onchange=async()=>{const f=$(k).files[0],target=nativeTarget;nativeTarget=null;const p=target?.p,e=target?.e;if(!f||!p||target.k!==k||draft!==p||epoch!==e||!session||nativeStampPending){if(target?.auto&&draft===p&&epoch===e){$('editor').hidden=false;}return;}nativeStampPending=true;const req=++cameraRequest;const valid=()=>req===cameraRequest&&e===epoch&&draft===p&&!!session;const old=$('save').disabled;$('save').disabled=true;$(k+'File').textContent='Đang đóng dấu…';try{if(!target||target.k!==k)throw Error('Hãy mở lại camera SiteCam.');const mod=cameraModule??=await import('/internal_camera.js?v=10224');if(!valid()||!canChangePin(p))return;const blob=await mod.stampNative(f,cameraMeta(k,p));if(!valid()||!canChangePin(p))return;choosePhoto(k,blob,p.id);nativeStampPending=false;if(target.auto)void $('save').onclick();}catch(err){if(valid()){$(k+'File').textContent='Không đóng dấu được. Hãy chọn lại ảnh.';}}finally{if(valid()){nativeStampPending=false;$('save').disabled=old||!canChangePin(p);}}};}
function clearFolder(){folderRows=[];folderProject='';$('folderResults').hidden=true;$('folderFiles').replaceChildren();$('folderStatus').textContent='';}
$('folderScan').onclick=work(async()=>{if(folderBusy)return;const p=needProject(),raw=$('folderLink').value.trim(),m=raw.match(/\/folders\/([A-Za-z0-9_-]{10,150})/),id=m?m[1]:raw;clearFolder();const e=epoch,r=await api('folderList',{projectId:p,folderId:id});if(project!==p||e!==epoch)return;folderRows=r.files;folderProject=p;$('folderResults').hidden=false;$('folderStatus').textContent=r.files.length+' PDF · '+r.files.filter(f=>f.status==='new'||f.status==='revision').length+' có thể đăng ký'+(r.truncated?' · Chỉ hiển thị 200 tệp đầu.':'');for(const f of folderRows){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=f.drawingId;input.disabled=!['new','revision'].includes(f.status);input.checked=f.status==='new';label.append(input,document.createTextNode(f.name+' · '+(f.status==='existing'?'Đã có':f.status==='revision'?'Phiên bản khác — chọn thủ công':f.status==='invalid'?'Không hỗ trợ':'Mới')));$('folderFiles').append(label);}});
$('folderSelect').onclick=()=>{for(const n of $('folderFiles').querySelectorAll('input:not(:disabled)'))if(folderRows.find(f=>f.drawingId===n.value)?.status==='new')n.checked=true;};
$('folderImport').onclick=work(async()=>{if(folderBusy)return;const p=needProject();if(folderProject!==p)throw Error('Quét lại thư mục.');const rows=folderRows.filter(f=>[...$('folderFiles').querySelectorAll('input:checked:not(:disabled)')].some(n=>n.value===f.drawingId));if(!rows.length)throw Error('Chọn PDF trước.');if(!confirm('Đăng ký '+rows.length+' PDF? Phiên bản cũ và ghim cũ được giữ nguyên.'))return;folderBusy=true;$('folderScan').disabled=true;let ok=0,fail=0;try{for(const f of rows){if(project!==p||folderProject!==p||!session)break;try{await api('drawingRegister',{projectId:p,drawingId:f.drawingId,name:f.name,fileId:f.fileId,expectedVersion:f.version,expectedMd5:f.md5});ok++;f.status='existing';}catch(e){if(e.message==='id_used'){ok++;f.status='existing';}else{fail++;f.error=e.message;}}if(folderProject!==p)break;const n=[...$('folderFiles').querySelectorAll('input')].find(x=>x.value===f.drawingId);if(n&&f.status==='existing'){n.checked=false;n.disabled=true;n.parentElement.append(' · Đã đăng ký');}else if(n)n.parentElement.append(' · Lỗi: '+f.error);$('folderStatus').textContent='Đã đăng ký '+ok+' / '+rows.length+' · lỗi '+fail;}}finally{folderBusy=false;$('folderScan').disabled=false;}});

const translationErrors={
 invalid_translation_key:'API key chưa đúng định dạng.',
 code_vault_not_configured:'Máy chủ chưa cấu hình kho lưu API key.',
 translation_key_unavailable:'Không đọc được API key đã lưu. Hãy nhập và lưu lại key.',
 translation_key_missing:'Chưa lưu API key cho dịch vụ này. Vào Quản trị → Cài đặt dịch nội dung lỗi.',
 translation_provider_rejected:'Dịch vụ từ chối yêu cầu. Kiểm tra API key và quyền sử dụng dịch vụ.',
 translation_provider_unavailable:'Dịch vụ dịch đang phản hồi chậm hoặc gặp lỗi. Bấm dịch lại để tiếp tục.',
 translation_quota:'Đã đạt giới hạn của dịch vụ dịch. Kiểm tra hạn mức rồi thử lại.',
 translation_invalid_result:'Dịch vụ trả về kết quả chưa đầy đủ. Bấm dịch lại để tiếp tục.'
};
function translationMessage(error){return translationErrors[error.message]||labels[error.message]||error.message;}
const translationProviders=[['google','Google'],['gemini','Gemini']];
let translationSettingsRun=0;
async function translationSettings(provider,remove=false){
 const panel=$('translationSettings'),status=$('translationSettingsStatus');
 if(session?.role!=='admin'||!$('admin').open||!panel.open)return;
 if(!navigator.onLine){status.textContent='Cần kết nối mạng để cấu hình dịch vụ.';return;}
 const suffix=translationProviders.find(row=>row[0]===provider)?.[1];
 const input=suffix?$('translation'+suffix+'Key'):null;
 if(remove&&!confirm('Gỡ API key của dịch vụ này? Bản dịch đã lưu vẫn dùng được.'))return;
 const run=++translationSettingsRun,e=epoch;
 const alive=()=>e===epoch&&run===translationSettingsRun&&session?.role==='admin'&&$('admin').open&&panel.open;
 for(const [,name] of translationProviders)for(const action of ['Save','Remove'])$('translation'+name+action).disabled=true;
 status.textContent='Đang đọc cấu hình…';
 try{
  const config=provider?await api('translationSaveKey',{provider,remove,...(remove?{}:{key:input.value})}):await api('translationStatus');
  if(!alive())return;
  if(input)input.value='';
  for(const [id,name] of translationProviders)$('translation'+name+'State').textContent=config.configured[id]?'Đã lưu API key':'Chưa có API key';
  status.textContent=provider?(remove?'Đã gỡ API key.':'Đã lưu API key.') : '';
 }catch(error){if(alive())status.textContent=translationMessage(error);}
 finally{if(alive())for(const [,name] of translationProviders)for(const action of ['Save','Remove'])$('translation'+name+action).disabled=false;}
}
function clearTranslationSettings(){
 translationSettingsRun++;
 $('translationSettingsStatus').textContent='';
 for(const [,name] of translationProviders){
  $('translation'+name+'Key').value='';
  $('translation'+name+'State').textContent='';
  for(const action of ['Save','Remove'])$('translation'+name+action).disabled=false;
 }
}
$('translationSettings').ontoggle=()=>{$('translationSettings').open?void translationSettings():clearTranslationSettings();};
$('admin').addEventListener('toggle',()=>{if(!$('admin').open){$('translationSettings').open=false;clearTranslationSettings();}});
for(const [provider,name] of translationProviders){
 $('translation'+name+'Save').onclick=()=>translationSettings(provider);
 $('translation'+name+'Remove').onclick=()=>translationSettings(provider,true);
}

// Reports use authorized snapshots, including local drafts and saved translations.
let reportRun=0,reportRows=[],reportCtx=null,reportURL='',reportFile=null,reportBusy=false;
let reportTranslationJob=null;
function reportTranslationText(pin,target='zh-CN'){
 const targets=[target,target==='vi'?'zh-CN':'vi'];
 for(const language of targets){
  const value=pin.translations?.[language];
  if(value&&value.source===pin.description?.trim()&&typeof value.text==='string'&&value.text.trim())return value.text;
 }
 return '';
}
function renderQuickTranslation(pin){
 const translation=reportTranslationText(pin),note=$('quickTranslation');
 note.textContent=translation;
 note.hidden=!translation;
}
function translatedRow(pin,result,target){
 if(pin.id!==result.id||pin.description?.trim()!==result.translation?.source)return pin;
 const prior=pin.translations?.[target];
 if(prior?.source===result.translation.source&&prior.text===result.translation.text&&prior.provider===result.translation.provider)return pin;
 return {...pin,translations:{...pin.translations,[target]:result.translation}};
}
function applyReportTranslations(ctx,drawingId,results,target){
 if(drawingId!==ctx.d)return;
 const translated=new Map(results.filter(row=>row.translation).map(row=>[row.id,row]));
 if(!translated.size)return;
 const update=pin=>translated.has(pin.id)?translatedRow(pin,translated.get(pin.id),target):pin;
 for(const row of reportRows){
  row.pin=update(row.pin);
  if(!row.translationEdited)row.translation=reportTranslationText(row.pin,target);
 }
 const updated=marks.map(update);
 if(updated.every((pin,index)=>pin===marks[index]))return;
 marks=updated;
 renderMarks();
 const key=JSON.stringify([ctx.p,ctx.d,ctx.page]);
 if(offlineAllowed(ctx.p)&&verifiedPages.has(key)&&marksConfirmedAt){
  const rows=marks,at=marksConfirmedAt;
  keepOfflinePinPage(key,rows);
  void pinCache().then(cache=>{
   if(reportCtx===ctx&&session?.uid===ctx.u&&offlineAllowed(ctx.p))return cache.save({uid:ctx.u,projectId:ctx.p,drawingId:ctx.d,page:ctx.page,rows,at});
  }).catch(()=>{});
 }
}
async function runReportTranslation(scope){
 if(reportBusy||!reportCtx||session?.role!=='admin')return;
 const status=$('reportTranslateStatus');
 if(!navigator.onLine||coldOfflineGrant){status.textContent='Cần kết nối mạng để dịch nội dung lỗi.';return;}
 const ctx=reportCtx,provider=$('reportTranslateProvider').value,target=$('reportTranslateTarget').value;
 const selected=reportRows.filter(row=>row.checked&&reportMatches(row.pin)&&!row.error);
 const pending=selected.filter(row=>row.pin.pending||!row.pin.version).length;
 const manual=selected.filter(row=>row.translationEdited&&row.translation.trim()&&!row.pin.pending&&row.pin.version).length;
 const ids=selected.filter(row=>!row.pin.pending&&row.pin.version&&!(row.translationEdited&&row.translation.trim())).map(row=>row.pin.id);
 if(scope==='selected'&&!ids.length){status.textContent=pending?'Ghim đang chờ đồng bộ. Hãy đồng bộ để dịch.':manual?'Các ghim đã chọn có bản dịch trong báo cáo này.':'Chọn ít nhất một ghim cần dịch.';return;}
 if(scope!=='selected'&&!confirm(scope==='project'?'Dịch toàn bộ lỗi đã đồng bộ trong công trình này?':'Dịch toàn bộ lỗi đã đồng bộ trên bản vẽ này?'))return;
 const run=++reportRun,controller=new AbortController();
 const alive=()=>reportAlive(ctx,run)&&session.role==='admin';
 reportTranslationJob=controller;
 setReportBusy(true);reportInvalidateOutput();$('reportTranslateStop').hidden=false;
 const counts={translated:0,saved:manual,empty:0,busy:0,changed:0};
 const summary=()=>`Đã dịch ${counts.translated} · Đã có bản dịch ${counts.saved}${counts.empty?' · Trống hoặc đã xóa '+counts.empty:''}${counts.busy+counts.changed?' · Cần thử lại '+(counts.busy+counts.changed):''}${scope==='selected'&&pending?' · Chờ đồng bộ '+pending:''}`;
 async function batch(drawingId,data){
  const result=await api('translationBatch',{projectId:ctx.p,drawingId,provider,target,...data},controller.signal);
  if(!alive()||controller.signal.aborted)throw new DOMException('Aborted','AbortError');
  for(const item of result.items)counts[item.status]++;
  applyReportTranslations(ctx,drawingId,result.items,target);
  status.textContent=summary();
  return result.nextCursor;
 }
 try{
  status.textContent='Đang chuẩn bị danh sách lỗi…';
  if(scope==='selected'){
   for(let i=0;i<ids.length;i+=8)await batch(ctx.d,{pinIds:ids.slice(i,i+8)});
  }else{
   const drawings=scope==='project'?(await readProjectCollection(ctx.p,null,null,alive,controller.signal)).filter(row=>!row.archived):[{id:ctx.d}];
   for(const row of drawings){
    let cursor=null;
    do{cursor=await batch(row.id,{cursor});}while(cursor);
   }
  }
  if(alive())status.textContent=summary();
 }catch(error){if(alive())status.textContent=(controller.signal.aborted?'Đã dừng.':translationMessage(error))+' '+summary();}
 finally{
  if(reportTranslationJob===controller)reportTranslationJob=null;
  if(alive()){$('reportTranslateStop').hidden=true;setReportBusy(false);displayReportRows();}
 }
}
for(const [id,scope] of [['reportTranslateSelected','selected'],['reportTranslateDrawing','drawing'],['reportTranslateProject','project']])$(id).onclick=()=>runReportTranslation(scope);
$('reportTranslateStop').onclick=()=>reportTranslationJob?.abort();
$('reportTranslateTarget').onchange=()=>{
 for(const row of reportRows)if(!row.translationEdited)row.translation=reportTranslationText(row.pin,$('reportTranslateTarget').value);
 reportInvalidateOutput();displayReportRows();
};
function rememberReportAuthor(){
 if(!session)return '';
 const name=reportPreferences.resolveAuthor({session,user,joinedRows,projectId:project});
 if(reportCtx&&!reportCtx.authorEdited&&!reportBusy&&reportCtx.u===session.uid){if($('reportAuthor').value!==name)releaseReportURL();$('reportAuthor').value=name;reportCtx.author=name;}
 return name;
}
function reportSettings(){return {layout:$('reportLayout').value,quality:$('reportQuality').value,issueType:$('reportIssueType').value,sort:$('reportSort').value,includeStats:$('reportStats').checked,scope:$('reportScope').value,state:$('reportFilter').value,contractor:$('reportContractor').value};}
function saveReportSettings(){
 if(!session||!reportCtx)return;
 reportCtx.contractor=$('reportContractor').value;
 const saved=reportPreferences.save({uid:session.uid,projectId:project},reportSettings());
 $('reportSettingsStatus').textContent=saved?'Đã nhớ lựa chọn báo cáo cho tài khoản này trên thiết bị.':'Lựa chọn đang dùng trong phiên này; bộ nhớ chưa lưu được để dùng sau khi mở lại.';
}
function reportAccessValid(c){
 if(!c||c.u!==session?.uid||deniedProjects.has(c.p)||c.e!==epoch||c.p!==project||c.d!==drawing)return false;
 if(session.companyIdentity)return !!session.company&&navigator.onLine&&!!c.authorized&&joinedRows.some(r=>r.id===c.p);
 return offlineAllowed(c.p);
}
async function authorizeReport(c,run,forceOnline=false){
 if(!reportAlive(c,run))throw Error('Đã hủy báo cáo.');
 if(!forceOnline&&!session.companyIdentity&&reportAccessValid(c))return;
 if(!navigator.onLine||coldOfflineGrant)throw Error('Quyền ngoại tuyến đã hết hạn hoặc chưa được xác nhận. Kết nối mạng để mở lại công trình.');
 try{await api('projectAccess',{projectId:c.p});}catch(err){
  if(reportAlive(c,run)&&['project_forbidden','member_blocked','not_found'].includes(err.message))projectError(err);
  throw err;
 }
 if(!reportAlive(c,run))throw Error('Đã hủy báo cáo.');
 c.authorized=true;
 if(!session.companyIdentity)lastAccess={uid:c.u,p:c.p,at:Date.now()};
 if(!reportAccessValid(c))throw Error('Không còn quyền xuất báo cáo công trình này.');
}
function reportSourceMessage(c){
 const notes=['Dữ liệu đã lưu trên thiết bị',c.snapshot?.pendingCount?c.snapshot.pendingCount+' ghim chưa đồng bộ':''];
 if(c.missingPages)notes.push(c.missingPages+' trang chưa có đủ dữ liệu ghim trên máy');
 if(c.queueIncomplete)notes.push('Chưa đọc đủ hàng chờ cũ; bấm Tải lại sau khi kho dữ liệu sẵn sàng');
 if(c.cacheFailed)notes.push('Chưa đọc được kho ghim; đang dùng trang đã mở và hàng chờ');
 const blocked=c.snapshot?.issues?.filter(r=>r.blocking).length||0;if(blocked)notes.push(blocked+' ghim cần đối chiếu, chưa thể đưa vào báo cáo');
 return notes.filter(Boolean).join(' · ')+'.';
}
function releaseReportURL(){if(reportURL)URL.revokeObjectURL(reportURL);reportURL='';reportFile=null;$('reportShare').hidden=true;$('reportShare').disabled=false;$('reportDownload').hidden=true;$('reportDownload').removeAttribute('href');$('reportOpen').hidden=true;$('reportOpen').removeAttribute('href');$('warningShare').hidden=true;$('warningMessage').value='';}
function closeReport(){reportTranslationJob?.abort();reportTranslationJob=null;$('reportTranslateStop').hidden=true;reportRun++;reportBusy=false;reportCtx=null;reportRows=[];releaseReportURL();$('reportPanel').hidden=true;$('warningForm').hidden=true;$('warningConfirm').checked=false;for(const k of ['warningContractor','warningContract','warningEngineer','warningDeadline','warningBasis'])$(k).value='';$('warningType').value='';$('warningSelection').textContent='Chưa chọn ghim.';$('warningInstruction').value='请按期整改并通知工程师复查。 / Yêu cầu khắc phục đúng hạn và báo kỹ sư kiểm tra lại.';$('reportRows').replaceChildren();$('reportStatus').textContent='';}
function reportAlive(c,run){return !!c&&reportCtx===c&&run===reportRun&&!!session&&c.u===session.uid&&c.e===epoch&&c.l===loadEpoch&&c.p===project&&c.d===drawing&&c.doc===pdf&&!deniedProjects.has(c.p)&&!$('reportPanel').hidden;}
function setReportBusy(b){reportBusy=b;for(const k of ['reportTranslateProvider','reportTranslateTarget','reportTranslateSelected','reportTranslateDrawing','reportTranslateProject','reportQuality','reportIssueType','reportSort','reportAuthor','reportStats','reportLayout','reportScope','reportFilter','reportContractor','reportLoad','reportSelect','reportNone','reportPDF','reportPNG','warningToggle','warningClassic','warningPDF','warningType','warningContractor','warningContract','warningEngineer','warningDeadline','warningBasis','warningInstruction','warningConfirm'])$(k).disabled=b;for(const el of $('reportRows').querySelectorAll('input,textarea'))el.disabled=b||el.dataset.reportInvalid==='true';}
function reportStatus(t){$('reportStatus').textContent=t;}
function reportCount(){
 const rows=reportRows.filter(r=>r.checked&&reportMatches(r.pin)&&!r.error),n=rows.length,pending=rows.some(r=>r.pin.pending);
 $('reportCount').textContent=`Đã chọn ${n} / ${reportRows.filter(r=>reportMatches(r.pin)&&!r.error).length} ghim phù hợp · tối đa 30 mỗi lần`;
 $('reportPDF').disabled=$('reportPNG').disabled=reportBusy||!n;
 $('warningToggle').disabled=reportBusy||!n||pending||!canApprove();
 $('warningToggle').title=pending?'Biên bản chính thức cần ghim đã đồng bộ. Có thể xuất PDF hoặc ảnh báo cáo ngay.':'';
 $('warningPDF').disabled=$('warningClassic').disabled=reportBusy||pending||!canApprove()||!n||n>15||!$('warningConfirm').checked;
}
function reportInvalidateOutput(){releaseReportURL();$('warningConfirm').checked=false;reportStatus('');reportCount();}
function fillWarningSelection(){const rows=reportRows.filter(r=>r.checked&&reportMatches(r.pin)),selected=rows.map(r=>Mg.current(r.pin));const common=k=>selected.length&&selected.every(m=>m[k]===selected[0][k])?selected[0][k]:'';for(const [k,id] of [['contractor','warningContractor'],['engineer','warningEngineer'],['deadline','warningDeadline']])$(id).value=common(k)||'';const type=common('issueType');if(['quality','safety','progress'].includes(type))$('warningType').value=type;else $('warningType').value='';if(!$('warningEngineer').value&&rows.length)try{$('warningEngineer').value=rememberReportAuthor();}catch{}$('warningConfirm').checked=false;$('warningSelection').textContent=rows.length?'Đã chọn '+rows.length+' ghim · '+(common('contractor')||'Cần kiểm tra nhà thầu')+' · '+(type&&type!=='unclassified'?({quality:'Chất lượng',safety:'An toàn',progress:'Tiến độ'}[type]||type):'Cần xác nhận loại lỗi'):'Chưa chọn ghim.';reportCount();}
function reportMatches(p){const state=$('reportFilter').value;return (state==='all'||p.state===state)&&contractorMatches(p,$('reportContractor').value)&&Mg.matches(p,{type:$('reportIssueType').value==='all'?'':$('reportIssueType').value});}
function displayReportRows(){
 const holder=$('reportRows');holder.replaceChildren();
 for(const r of reportRows.filter(r=>reportMatches(r.pin))){
  const row=document.createElement('div');row.className='reportRow';
  const label=document.createElement('label'),check=document.createElement('input'),text=document.createElement('span');
  check.type='checkbox';check.checked=r.checked;check.disabled=!!r.error;check.dataset.reportInvalid=String(!!r.error);
  text.textContent=`Trang ${r.pin.page} · Ghim ${r.pin.reportNo} · ${r.pin.state==='closed'?'Đã xử lý':r.pin.state==='progress'?'Đang xử lý':'Chưa xử lý'} · ${r.pin.description}${Mg.summary(r.pin)?' · '+Mg.summary(r.pin):''}`;
  label.append(check,text);row.append(label);
  const note=document.createElement('small');note.textContent=r.error?String(r.error):r.pin.pending?'Lưu trên máy · Chưa đồng bộ':'Dữ liệu đã đồng bộ, đang lưu trên máy';
  const translation=document.createElement('textarea');translation.placeholder='补充译文 / Bản dịch bổ sung (không bắt buộc)';translation.setAttribute('aria-label','Bản dịch bổ sung '+r.pin.id);translation.maxLength=4000;translation.rows=2;translation.value=r.translation;translation.hidden=!r.checked;
  check.onchange=()=>{if(check.checked&&reportRows.filter(x=>x.checked).length>=30){check.checked=false;reportStatus('Tối đa 30 ghim mỗi lần.');return;}r.checked=check.checked;translation.hidden=!r.checked;reportInvalidateOutput();if(!$('warningForm').hidden)fillWarningSelection();reportCount();};
  translation.oninput=()=>{r.translation=translation.value;r.translationEdited=true;reportInvalidateOutput();};row.append(note,translation);holder.append(row);
 }
 if(!$('warningForm').hidden)fillWarningSelection();reportCount();
}
async function reportLoad(autoSelect=false,seed=null){
 const c=reportCtx;if(!c||reportBusy)return;
 const run=++reportRun;reportInvalidateOutput();c.snapshot=null;$('reportSourceStatus').textContent='';reportRows=[];displayReportRows();setReportBusy(true);reportStatus('Đang đọc ảnh và ghi chú đã lưu trên thiết bị…');
 try{
  await authorizeReport(c,run);if(!reportAlive(c,run))return;
  c.queueIncomplete=!await bootDeadline(Offline.recoverLegacy(c.u,queueKey()),'Kho hàng chờ phản hồi quá lâu.',8500).catch(()=>false);
  if(!reportAlive(c,run))return;if(!reportAccessValid(c))throw Error('Quyền xuất báo cáo đã hết hạn hoặc thay đổi. Mở lại công trình để tiếp tục.');
  const queue=Offline.list(c.u),pageOnly=$('reportScope').value==='page',pages=new Map();c.cacheFailed=false;
  const keep=(n,rows,at=0)=>{if(!Number.isInteger(n)||n<1||n>c.doc.numPages||pageOnly&&n!==c.page)return;const old=pages.get(n);if(!old||at>=old.at)pages.set(n,{rows,at});};
  try{
   const cache=await pinCache(),saved=await bootDeadline(cache.loadDrawing({uid:c.u,projectId:c.p,drawingId:c.d}),'Kho ghim phản hồi quá lâu.',3500);
   if(!reportAlive(c,run))return;if(!reportAccessValid(c))throw Error('Quyền xuất báo cáo đã hết hạn hoặc thay đổi. Mở lại công trình để tiếp tục.');
   for(const record of saved)keep(record.page,record.rows,record.at);
  }catch{c.cacheFailed=true;}
  for(const [key,record] of offlinePinPages){const [p,d,n]=JSON.parse(key);if(p===c.p&&d===c.d&&Date.now()>=record.at&&Date.now()-record.at<8*3600000)keep(n,record.rows,record.at);}
  const currentKey=JSON.stringify([c.p,c.d,c.page]);
  if(page===c.page&&verifiedPages.has(currentKey)){
   const byId=new Map((pages.get(c.page)?.rows||[]).map(p=>[p.id,p]));
   for(const pin of marks){const old=byId.get(pin.id);if(!pin.pending&&(!old||(pin.version||0)>=(old.version||0)))byId.set(pin.id,pin);}
   keep(c.page,[...byId.values()],Date.now());
  }
  const scopePages=pageOnly?[c.page]:[...new Set([...pages.keys(),...queue.filter(r=>r.projectId===c.p&&r.drawingId===c.d&&r.page>=1&&r.page<=c.doc.numPages).map(r=>r.page),c.page])];
  c.missingPages=pageOnly?(pages.has(c.page)?0:1):Math.max(0,c.doc.numPages-pages.size);
  c.snapshot=createReportSnapshot({uid:c.u,queueOwner:c.u,projectId:c.p,drawingId:c.d,pages:scopePages,confirmed:[...pages.values()].flatMap(r=>r.rows),queue,offline:Offline});
  c.at=new Date().toISOString();
  if(!reportAlive(c,run))return;if(!reportAccessValid(c))throw Error('Quyền xuất báo cáo đã hết hạn hoặc thay đổi. Mở lại công trình để tiếp tục.');
  contractorOptions($('reportContractor'),c.snapshot.pins,sharedDirectory.contractors,'');
  const choices=[...$('reportContractor').options].map(o=>o.value);$('reportContractor').value=choices.includes(c.contractor)?c.contractor:'';
  reportRows=c.snapshot.entries.map(entry=>({pin:entry.pin,entry,error:entry.error,checked:!entry.error&&reportMatches(entry.pin)&&!!seed&&entry.pin.id===seed,translation:reportTranslationText(entry.pin,$('reportTranslateTarget').value),translationEdited:false}));
  if(autoSelect&&!seed)selectMatchingReport();displayReportRows();
  $('reportSourceStatus').textContent=reportSourceMessage(c);
  reportStatus(reportRows.length?(reportRows.filter(r=>reportMatches(r.pin)&&!r.error).length>30?'Có hơn 30 ghim phù hợp. Xuất theo từng nhóm hoặc lọc theo trang, loại lỗi, nhà thầu.':'Chọn ghim rồi xuất PDF hoặc ảnh. Không cần đồng bộ trước.'):'Chưa có ghim đã lưu trong phạm vi này. Chọn trang hoặc kiểm tra bộ lọc.');
 }catch(err){if(reportAlive(c,run))reportStatus(labels[err.message]||startupMessage(err)||err.message);}
 finally{if(reportAlive(c,run)){setReportBusy(false);rememberReportAuthor();reportCount();}}
}
function openReport(preferred='pdf',seed=null){
 if(!session||!pdf||!drawing||renderBusy)return say('Mở bản vẽ trước khi xuất báo cáo.');if(!canLeaveEditor())return;
 closeEditor();closeReport();
 const settings=reportPreferences.load({uid:session.uid,projectId:project});
 $('reportFormatHint').textContent=preferred==='png'?'Ảnh báo cáo / 报告图片':'PDF báo cáo / PDF报告';
 $('reportPDF').classList.toggle('preferred',preferred==='pdf');$('reportPNG').classList.toggle('preferred',preferred==='png');
 reportCtx={u:session.uid,p:project,d:drawing,page,e:epoch,l:loadEpoch,doc:pdf,contractor:seed?'':settings.contractor,authorEdited:false,projectName:joinedRows.find(x=>x.id===project)?.name||project,drawingName:catalog.find(x=>x.id===drawing)?.name||drawing};
 $('reportContext').textContent=reportCtx.projectName+' · '+reportCtx.drawingName+' · Trang '+page;
 for(const [id,key] of [['reportLayout','layout'],['reportQuality','quality'],['reportSort','sort'],['reportScope','scope'],['reportFilter','state'],['reportIssueType','issueType']])$(id).value=settings[key];
 $('reportStats').checked=settings.includeStats;$('reportAuthor').value=rememberReportAuthor();
 $('reportSettingsStatus').textContent='Lựa chọn mẫu, chất lượng và bộ lọc được nhớ theo tài khoản trên thiết bị.';
 $('reportSourceStatus').textContent='';
 if(seed){$('reportScope').value='page';$('reportFilter').value='all';$('reportIssueType').value='all';}
 contractorOptions($('reportContractor'),[],sharedDirectory.contractors,'');
 $('reportTranslation').hidden=session.role!=='admin'||!!coldOfflineGrant;
 $('reportTranslation').open=false;
 $('reportTranslateStatus').textContent='';
 $('reportPanel').hidden=false;$('reportPanel').scrollTop=0;setReportBusy(false);
 const opened=reportCtx;reportLoad(!seed,seed).then(()=>{if(seed&&reportCtx===opened&&!$('reportPanel').hidden&&!$('warningToggle').disabled&&$('warningForm').hidden)$('warningToggle').click();});
}
$('reportToggle').onclick=()=>openReport('pdf');$('reportImageToggle').onclick=()=>openReport('png');
$('reportLayout').onchange=$('reportQuality').onchange=$('reportSort').onchange=$('reportStats').onchange=()=>{saveReportSettings();reportInvalidateOutput();};
$('reportAuthor').oninput=()=>{if(reportCtx)reportCtx.authorEdited=true;reportInvalidateOutput();};
$('reportClose').onclick=closeReport;$('reportLoad').onclick=()=>reportLoad(true);
$('reportScope').onchange=()=>{saveReportSettings();reportLoad(true);};
$('reportIssueType').onchange=$('reportFilter').onchange=$('reportContractor').onchange=()=>{saveReportSettings();reportInvalidateOutput();selectMatchingReport();displayReportRows();if(reportRows.filter(r=>reportMatches(r.pin)).length>30)reportStatus('Có hơn 30 ghim phù hợp. Xuất theo từng nhóm hoặc lọc thêm theo trang/trạng thái.');};
function selectMatchingReport(){let n=0;for(const r of reportRows){r.checked=!r.error&&reportMatches(r.pin)&&n<30;if(r.checked)n++;}}
$('reportSelect').onclick=()=>{reportInvalidateOutput();selectMatchingReport();displayReportRows();};$('reportNone').onclick=()=>{reportInvalidateOutput();for(const r of reportRows)r.checked=false;displayReportRows();};
async function exportReport(format){
 if(reportBusy||!reportCtx)return;rememberReportAuthor();
 const c=reportCtx,run=++reportRun,alive=()=>reportAlive(c,run)&&reportAccessValid(c),selected=reportRows.filter(r=>r.checked&&reportMatches(r.pin)&&!r.error),items=selected.map(r=>({pin:{...r.pin},translation:r.translation}));
 if(!items.length)return;
 const labelCounts=new Map();for(const r of reportRows){const key=r.pin.page+':'+r.pin.reportNo;labelCounts.set(key,(labelCounts.get(key)||0)+1);}
 if(items.some(r=>labelCounts.get(r.pin.page+':'+r.pin.reportNo)>1))return reportStatus('Có ghim trùng ký hiệu ngắn. Kiểm tra mã đầy đủ trong danh sách ghim trước khi xuất.');
 const warning=format==='warning',localCount=items.filter(r=>r.pin.pending).length;
 if(warning&&(localCount||!navigator.onLine||coldOfflineGrant))return reportStatus('Biên bản chính thức cần ghim đã đồng bộ và xác thực trực tuyến. Có thể xuất PDF hoặc ảnh báo cáo ngay.');
 if(warning&&!canApprove())return reportStatus(labels.role_approval_required);
 if(!warning&&$('reportSort').value==='contractor')items.sort((a,b)=>Mg.current(a.pin).contractor.localeCompare(Mg.current(b.pin).contractor,'vi')||a.pin.page-b.pin.page||String(a.pin.reportNo).localeCompare(String(b.pin.reportNo),undefined,{numeric:true}));
 let notice=null;
 if(warning){
  if(!$('warningConfirm').checked||items.length>15)return reportStatus('Chọn 1–15 ghim và xác nhận cùng nhà thầu, loại lỗi.');
  notice={type:$('warningType').value,contractor:$('warningContractor').value,contract:$('warningContract').value,engineer:$('warningEngineer').value,deadline:$('warningDeadline').value,basis:$('warningBasis').value,instruction:$('warningInstruction').value};
  try{Mg.checkNotice(items,notice);}catch(e){return reportStatus(e.message);}
 }
 releaseReportURL();setReportBusy(true);let mapCanvas=null,lastPage=0,task=null;
 try{
  reportStatus('Đang chuẩn bị báo cáo từ dữ liệu đã lưu…');await authorizeReport(c,run,warning);if(!alive())return;
  const m=warning?await import('/internal_warning.js?v=8400'):await import('/internal_report.js?v=10341');if(!alive())return;
  const details=new Map(selected.map(r=>[r.pin.id,r.entry]));
  const result=await (warning?m.buildNotice:m.buildReport)({notice,meta:{project:c.projectName,drawing:c.drawingName,at:c.at||new Date().toISOString(),localCount},items,format,layout:$('reportLayout').value,quality:$('reportQuality').value,author:$('reportAuthor').value,includeStats:$('reportStats').checked,issueType:$('reportIssueType').value,pinStyle,alive,progress:t=>{if(alive())reportStatus(t);},
   detail:async pin=>{
    if(warning){const r=await api('detail',{projectId:c.p,drawingId:c.d,pinId:pin.id});if(!alive())throw Error('Đã hủy báo cáo.');if(r.pin?.id!==pin.id||r.pin.version!==pin.version)throw Error('Ghim '+pin.reportNo+' đã thay đổi. Tải lại danh sách rồi xuất lại.');return r;}
    return resolveReportDetail(details.get(pin.id),{alive,
     loadMedia:async base=>{
      const memory=getMediaLRU(localMedia,localMediaKey(base,c.p,c.d))||{};
      if((!base.hasBefore||memory.before)&&(!base.hasAfter||memory.after)&&(!base.legacyImported||memory.legacy))return memory;
      let saved={};try{const cache=await photoCache();saved=await bootDeadline(cache.load({uid:c.u,projectId:c.p,drawingId:c.d,pinId:base.id,version:base.version}),'Kho ảnh phản hồi quá lâu.',3500)||{};}catch{}
      if(!alive())throw Error('Quyền xuất báo cáo đã thay đổi.');return {...saved,...memory};
     },
     loadDetail:async base=>{
      if(!alive())throw Error('Quyền xuất báo cáo đã thay đổi.');
      if(!navigator.onLine||coldOfflineGrant)throw Error('Ghim '+pin.reportNo+' chưa lưu đủ ảnh hoặc thông tin gốc trên máy. Kết nối mạng để tải phần còn thiếu; không cần gửi hàng chờ.');
      const r=await api('detail',{projectId:c.p,drawingId:c.d,pinId:base.id});if(!alive())throw Error('Đã hủy báo cáo.');
      if(r.pin?.id===base.id&&r.pin.version===base.version&&r.pin.page===base.page&&!r.pin.deleted){
       const media={...r.media,...(r.legacy?{legacy:r.legacy}:{})};rememberMedia(base,media,c.p,c.d);
       // Disposable exact-version detail cache only; never alter pending operations.
       if(offlineAllowed(c.p))try{const cache=await photoCache();if(alive())await bootDeadline(cache.save({uid:c.u,projectId:c.p,drawingId:c.d,pinId:base.id,version:base.version},media),'Lưu ảnh báo cáo quá thời gian.',3500);}catch{}
      }
      if(!alive())throw Error('Đã hủy báo cáo.');return r;
     }
    });
   },
   planFor:async n=>{
    if(!alive())throw Error('Đã hủy báo cáo.');if(n===lastPage&&mapCanvas)return mapCanvas;
    if(mapCanvas)mapCanvas.width=mapCanvas.height=1;mapCanvas=document.createElement('canvas');
    const pg=await c.doc.getPage(n);if(!alive())throw Error('Đã hủy báo cáo.');
    const b=pg.getViewport({scale:1}),v=pg.getViewport({scale:Math.min(($('reportQuality').value==='print'?1900:1300)/b.width,($('reportQuality').value==='print'?1300:850)/b.height)});
    mapCanvas.width=Math.ceil(v.width);mapCanvas.height=Math.ceil(v.height);task=pg.render({canvasContext:mapCanvas.getContext('2d'),viewport:v,background:'rgb(255,255,255)'});await task.promise;task=null;
    if(!alive())throw Error('Đã hủy báo cáo.');lastPage=n;return mapCanvas;
   }
  });
  if(!alive())return;if(warning||session.companyIdentity)await authorizeReport(c,run,true);if(!alive())return;
  reportURL=URL.createObjectURL(result.blob);
  const a=$('reportDownload');a.href=reportURL;a.download=warning?result.code+'.pdf':'SiteCam_'+new Date().toISOString().slice(0,10)+'_'+c.d.slice(0,8)+'.'+result.ext;a.textContent=`Lưu ${result.ext.toUpperCase()} · ${result.count} trang / 保存`;a.hidden=false;
  reportFile=new File([result.blob],a.download,{type:result.blob.type});
  $('reportShare').hidden=false;
  const view=$('reportOpen');view.href=reportURL;view.hidden=result.ext==='zip';view.textContent='Mở '+result.ext.toUpperCase();a.scrollIntoView({block:'nearest'});
  if(warning){$('warningMessage').value=result.message;$('warningShare').hidden=false;}
  reportStatus('Đã tạo '+(warning?'biên bản ':'báo cáo ')+result.count+' trang. Bấm Mở, Lưu hoặc Chia sẻ báo cáo.\n'+(localCount?'Có '+localCount+' ghim lưu trên máy, chưa đồng bộ. Hàng chờ được giữ nguyên.':'Báo cáo dùng dữ liệu đã lưu tại lúc tải danh sách.'));
 }catch(err){if(reportAlive(c,run))reportStatus(labels[err.message]||startupMessage(err)||err.message);}
 finally{task?.cancel();if(mapCanvas)mapCanvas.width=mapCanvas.height=1;if(reportAlive(c,run)){setReportBusy(false);reportCount();}}
}
$('reportShare').onclick=async()=>{
 const c=reportCtx,run=reportRun,file=reportFile,button=$('reportShare');
 const alive=()=>reportAlive(c,run)&&reportAccessValid(c)&&reportFile===file;
 if(!file||button.disabled||!alive())return;
 const payload={files:[file]};
 function download(){
  if(!alive())return;
  $('reportDownload').click();
  reportStatus('Đã yêu cầu tải '+file.name+'. Mở Feishu hoặc Zalo và đính kèm tệp đã lưu.');
 }
 button.disabled=true;
 try{
  if(typeof navigator.share!=='function'||typeof navigator.canShare!=='function'||!navigator.canShare(payload)){download();return;}
  await navigator.share(payload);
 }catch(err){if(err?.name!=='AbortError')download();}
 finally{if(reportFile===file)button.disabled=false;}
};
$('reportPDF').onclick=()=>exportReport('pdf');$('reportPNG').onclick=()=>exportReport('png');
$('warningToggle').onclick=()=>{if(reportBusy)return;$('warningForm').hidden=!$('warningForm').hidden;if(!$('warningForm').hidden){fillWarningSelection();$('warningForm').scrollIntoView({block:'start'});}reportCount();};
for(const k of ['warningType','warningContractor','warningContract','warningEngineer','warningDeadline','warningBasis','warningInstruction'])$(k).oninput=reportInvalidateOutput;
$('warningConfirm').onchange=()=>{releaseReportURL();reportCount();};$('warningPDF').onclick=()=>exportReport('warning');

// RC4: hand verified Firebase evidence to the original SiteWarning form.
$('warningClassic').onclick=async()=>{
 if(!canApprove())return reportStatus(labels.role_approval_required);
 if(reportBusy||!reportCtx)return;
 let shell;try{if(window.parent!==window)shell=window.parent.SiteCamClassicShell;}catch{}
 const c=reportCtx,run=++reportRun,alive=()=>reportAlive(c,run),items=reportRows.filter(r=>r.checked&&reportMatches(r.pin)).map(r=>({pin:{...r.pin},translation:r.translation}));
 if(items.some(r=>r.pin.pending)||!navigator.onLine||coldOfflineGrant)return reportStatus('Biên bản chính thức cần ghim đã đồng bộ và kết nối máy chủ. Có thể xuất PDF hoặc ảnh báo cáo ngay.');
 if(!$('warningConfirm').checked||!items.length||items.length>15)return reportStatus('Chọn 1–15 ghim và xác nhận cùng nhà thầu, loại lỗi.');
 const notice={type:$('warningType').value,contractor:$('warningContractor').value,contract:$('warningContract').value,engineer:$('warningEngineer').value,deadline:$('warningDeadline').value,basis:$('warningBasis').value,instruction:$('warningInstruction').value};
 setReportBusy(true);try{
  await api('projectAccess',{projectId:c.p});if(!alive())return;
  const m=await import('/internal_warning_draft.mjs?v=10225');
  const data=await m.prepareWarning({items,notice,meta:{project:c.projectName,drawing:c.drawingName,projectId:c.p,drawingId:c.d},alive,detail:pin=>api('detail',{projectId:c.p,drawingId:c.d,pinId:pin.id}),progress:t=>{if(alive())reportStatus(t)}});
  if(data.missing.length&&!confirm('Thiếu ảnh: '+data.missing.join('; ')+'. Tiếp tục lập bản nháp?'))return reportStatus('Đã hủy tạo bản nháp.');
  await api('projectAccess',{projectId:c.p});if(!alive())return;
  data.firebaseSource.owner=session.uid;
  const ok=shell?.requestWarningDraft?await shell.requestWarningDraft(window,data,alive):await openStandaloneWarning(data,alive);
  if(alive())reportStatus(ok?'Đã mở bản nháp SiteWarning. Chưa phát hành biên bản.':'Đã hủy tạo bản nháp.');
 }catch(e){if(alive())reportStatus(labels[e.message]||startupMessage(e)||e.message);}finally{if(alive()){setReportBusy(false);reportCount();}}
};
$('warningCopy').onclick=async()=>{const v=$('warningMessage').value;if(!v)return;try{await navigator.clipboard.writeText(v);reportStatus('Đã sao chép. Hãy đính kèm PDF và gửi thủ công.');}catch{$('warningMessage').focus();$('warningMessage').select();reportStatus('Chọn và sao chép nội dung trong ô.');}};


// V8.5 dashboard: on-demand server reads; existing Firestore Rules enforce scope.
let dashboardModule=null,dashboardUI=null,dashboardJump=null,dashboardOpenRun=0,dashboardEpoch=-1;
function closeDashboard(){dashboardOpenRun++;dashboardUI?.close();}
async function jumpToPin(target){const e=target.e;if(e!==epoch||!session||project!==target.projectId)return;if(!catalog.some(r=>r.id===target.drawingId))throw Error('Bản vẽ không còn khả dụng.');await api('projectAccess',{projectId:target.projectId});if(e!==epoch||project!==target.projectId)return;if(drawing!==target.drawingId||!pdf){$('drawings').value=target.drawingId;await openPdf();}if(e!==epoch||project!==target.projectId||drawing!==target.drawingId||!pdf)return;if(!Number.isInteger(target.page)||target.page<1||target.page>pdf.numPages)throw Error('Trang bản vẽ không hợp lệ.');if(page!==target.page)await showPage(target.page);if(e!==epoch||project!==target.projectId||drawing!==target.drawingId||page!==target.page)return;resetPinFilter();renderMarks();await detail({id:target.id});}
function dashboardNavigate(row){const target={...row,e:epoch};if(!session||!joinedRows.some(p=>p.id===row.projectId))return say('Không còn quyền công trình.');if(project===row.projectId){work(()=>jumpToPin(target))();return;}dashboardJump=target;$('projects').value=row.projectId;selectProject(row.projectId);}
$('dashToggle').onclick=work(async()=>{if(!session||!canLeaveEditor())return;const e=epoch,run=++dashboardOpenRun;dashboardModule=dashboardModule||await import('/internal_dashboard.js?v=10000');if(e!==epoch||run!==dashboardOpenRun||!session)return;dashboardEpoch=e;const root=$('dashPanel');if(!dashboardUI){const read=async(col,n)=>{const snap=await F.getDocsFromServer(F.query(col,F.limit(n)));return snap.docs.map(d=>({...d.data(),id:d.id}));};dashboardUI=dashboardModule.mountDashboard(root,{feishu:()=>session?.role==='admin'?{status:b=>api('feishuStatus',b),configure:b=>api('feishuConfigure',b),remove:b=>api('feishuRemove',b),preview:b=>api('feishuPreview',b),send:b=>api('feishuSend',b)}:null,alive:()=>!!session&&dashboardEpoch===epoch,access:p=>api('projectAccess',{projectId:p}),projects:async(scope,n)=>{if(scope.projectId){const grant=await api('projectAccess',{projectId:scope.projectId});return [{id:scope.projectId,name:grant.project.name}];}if(session.company)return (await api('companyCatalog')).items;if(session.role==='admin'){const rows=await read(F.collection(db,'sitecamV8Projects'),n);if(rows.length>=n)throw Error('Danh sách công trình vượt giới hạn. Chọn một công trình.');return rows.filter(r=>!r.archived);}const rows=await read(F.collection(db,'sitecamV8Devices',session.uid,'projects'),n);if(rows.length>=n)throw Error('Danh sách tham gia vượt giới hạn. Chọn một công trình.');return rows.filter(r=>r.active&&!r.blocked&&!r.archivedProject&&!deniedProjects.has(r.id)&&(!r.multiPersonId||joinedRows.some(x=>x.id===r.id&&x.multiPersonId===r.multiPersonId&&x.multiRevision===r.multiRevision))).map(r=>({id:r.id,name:r.projectName}));},drawings:async(p,d,n)=>{if(d){const snap=await F.getDocFromServer(F.doc(db,'sitecamV8Projects',p,'drawings',d));return snap.exists()&&snap.data().active?[{...snap.data(),id:snap.id}]:[];}const all=F.collection(db,'sitecamV8Projects',p,'drawings');return read(session.company?F.query(all,F.where('active','==',true)):all,n);},pins:async(p,d,n)=>read(F.collection(db,'sitecamV8Projects',p,'drawings',d,'pins'),n),navigate:dashboardNavigate});}closeReport();closeEditor();$('admin').open=false;dashboardUI.open({projectId:project,drawingId:drawing,projects:joinedRows,preferAll:!!session.company||session.role==='admin'});});

// Independent project feed, no polling and no PDF or photo downloads.
const notifications=mountNotifications($('notifyPanel'),{
 load:async(p,{signal}={})=>{const s=await readServer(F.getDocsFromServer(F.query(F.collection(db,'sitecamV8Projects',p,'notifications'),F.orderBy('at','desc'),F.limit(NOTICE_LIMIT))),signal);if(signal?.aborted)throw new DOMException('Đã dừng','AbortError');return s.docs.map(d=>({...d.data(),id:d.id}));},
 automatic:false,
 listen:(p,next,err)=>F.onSnapshot(F.query(F.collection(db,'sitecamV8Projects',p,'notifications'),F.orderBy('at','desc'),F.limit(NOTICE_LIMIT)),{includeMetadataChanges:true},s=>next(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata.fromCache),err),
 canToast:()=>!draft&&$('scCamera').hidden&&$('reportPanel').hidden&&$('dashPanel').hidden&&!$('admin').open,
 navigate:async row=>{if(!session||!joinedRows.some(p=>p.id===row.projectId))throw Error('Không còn quyền công trình.');const e=epoch;await api('projectAccess',{projectId:row.projectId});if(e!==epoch||!session)throw Error('Phiên đã thay đổi.');if(draft&&!confirm('Đóng bản nháp đang chỉnh sửa để mở ghim?'))throw Error('Đã hủy.');closeEditor();closeDashboard();closeReport();$('admin').open=false;if(project===row.projectId){await jumpToPin({...row,e});}else{dashboardNavigate(row);}}
});
function refreshPushUI(){if(session?.companyIdentity){$('pushStatus').textContent='Cấp công ty: xem thông báo trong ứng dụng; chưa bật FCM toàn công ty.';$('pushEnable').disabled=true;$('pushDisable').disabled=!Push.stored();$('pushScopeLabel').hidden=true;return;}const s=Push.stored(),valid=session&&s?.uid===session.uid&&s.expiresAt>Date.now()&&globalThis.Notification?.permission==='granted';$('pushStatus').textContent=!pushKey?'Máy chủ chưa bật FCM.':valid?'Đã đăng ký trên thiết bị · đến '+new Date(s.expiresAt).toLocaleDateString('vi-VN')+(session.role==='member'?' · '+s.projects.length+' công trình':' · Toàn bộ công trình quản trị'):'Chưa đăng ký hoặc đăng ký đã hết hạn.';const scopeLabel=$('pushScopeLabel');if(scopeLabel)scopeLabel.hidden=session?.role!=='member';$('pushEnable').disabled=pushBusy||!pushKey||!session;$('pushDisable').disabled=pushBusy||!session||!s;}
async function disablePushBeforeSwitch(){if(saveBusy)throw Error('Đang lưu bản nháp. Hãy thử lại sau.');if(pushBusy)throw Error('Đang thay đổi đăng ký thông báo.');if(Push.stored())await Push.disable({app:pushApp,api,uid:user?.uid});forgetOfflineUser(user?.uid);}
$('pushEnable').onclick=async()=>{if(!session||session.companyIdentity||pushBusy)return;const e=epoch,u=session.uid,ids=session.role==='member'&&$('pushScope')?.value==='current'?(project?[project]:[]):joinedRows.map(p=>p.id);if(session.role==='member'&&(!ids.length||ids.length>30))return $('pushStatus').textContent='Cần tham gia từ 1 đến 30 công trình.';pushBusy=true;refreshPushUI();try{await Push.enable({app:pushApp,api,uid:u,projects:ids,vapidKey:pushKey,alive:()=>epoch===e&&session?.uid===u});refreshPushUI();}catch(err){$('pushStatus').textContent=err.message==='project_forbidden'?'Có công trình không còn quyền. Chọn Chỉ công trình đang chọn hoặc nhập mã mới.':labels[err.message]||startupMessage(err)||err.message;}finally{pushBusy=false;$('pushEnable').disabled=!pushKey||!session||!!session.companyIdentity;$('pushDisable').disabled=!session||!Push.stored();}};
$('pushDisable').onclick=async()=>{if(!session||pushBusy)return;pushBusy=true;refreshPushUI();try{await Push.disable({app:pushApp,api,uid:session.uid});refreshPushUI();}catch(err){$('pushStatus').textContent=err.message;}finally{pushBusy=false;$('pushEnable').disabled=!pushKey||!session||!!session.companyIdentity;$('pushDisable').disabled=!session||!Push.stored();}};
$('notifyToggle').onclick=()=>{if(session){refreshPushUI();notifications.open();}};
// V8.7: isolated lazy migration UI. Cancel on project/account change.
let migrationUI=null,migrationRun=0;
function closeMigration(){migrationRun++;migrationUI?.close();migrationUI=null;}
$('migrationClose').onclick=closeMigration;
$('migrationOpen').onclick=work(async()=>{if(session?.role!=='admin')throw Error('Chỉ quản trị viên.');if(migrationUI){closeMigration();return;}const p=needProject(),e=epoch,r=++migrationRun,name=joinedRows.find(x=>x.id===p)?.name||p;const valid=()=>e===epoch&&r===migrationRun&&session?.role==='admin'&&p===project;const m=await import('/internal_migration.js?v=8700');if(!valid())return;migrationUI=m.mount({api,valid,projectId:p,projectName:name});});

let warningBridge;
async function openStandaloneWarning(data,alive){
 warningBridge??=import('/sitewarning_bridge.js?v=10313').catch(error=>{warningBridge=null;throw error;});
 await warningBridge;
 if(!alive())return false;
 window.SiteCamClassicShell={async syncWarning(frame,source,record){
  if(!window.SiteCamWarning?.owns(frame))throw Error('Không xác nhận được cửa sổ SiteWarning.');
  return window.SiteCamNoticeSync(source,record);
 }};
 return data?window.SiteCamWarning.openDraft(data,alive):window.SiteCamWarning.open();
}
for(const [id,view] of [['classicCameraLink','camera'],['classicWarningLink','warning']]){
 const link=$(id);if(!link)continue;link.onclick=e=>{if(window.parent!==window){try{if(window.parent.SiteCamClassicShell?.switchFromPlan(window,view)){e.preventDefault();return;}}catch{}}if(!canLeaveEditor()){e.preventDefault();return;}if(!navigator.onLine&&window.parent===window){e.preventDefault();say(view==='camera'?'Ngoại tuyến: chạm ghim để mở camera đóng dấu. Camera chính chưa được chuẩn bị trên thiết bị này.':'Ngoại tuyến: giữ nguyên mặt bằng và bản nháp. Lập biên bản từ màn hình chính cần kết nối mạng.');}};
 if(view==='warning')link.addEventListener('click',e=>{
  if(e.defaultPrevented||window.parent!==window||!navigator.onLine)return;
  e.preventDefault();const scope=epoch;
  void openStandaloneWarning(null,()=>scope===epoch).catch(error=>say(error.message));
 });
}
/* Startup is invoked only after the complete module evaluates. */

// RC6: authorized read/write bridge; no Firebase token leaves this frame.
window.SiteCamNoticeSync=async function(source,record){
 if(!session||!source||source.owner!==session.uid)throw Error('Cần đăng nhập đúng tài khoản SiteCam đã lập biên bản.');
 return api('warningRegister',{projectId:source.projectId,drawingId:source.drawingId,keys:source.keys,noticeId:record.noticeId,code:record.code,name:record.name,contractor:record.contractor,engineer:record.engineer,type:record.type,driveId:record.driveId||''});
};

function resetPinHistory(){historyRun++;historyCursor=null;const panel=$('pinHistoryPanel');if(panel){panel.hidden=true;panel.open=false;$('pinHistoryLoad').disabled=false;$('pinHistoryMore').disabled=false;$('pinHistoryEvents').replaceChildren();$('pinHistoryWarnings').replaceChildren();$('pinHistoryMore').hidden=true;}}
function historyText(parent,tag,value){const el=document.createElement(tag);el.textContent=value;el.style.whiteSpace='pre-wrap';el.style.overflowWrap='anywhere';parent.append(el);return el;}
async function loadPinHistory(more=false){
 if(!draft?.version)return;const d=draft,run=++historyRun,events=$('pinHistoryEvents'),warnings=$('pinHistoryWarnings');const btn=$('pinHistoryLoad'),next=$('pinHistoryMore');btn.disabled=next.disabled=true;
 if(!more){events.replaceChildren();warnings.replaceChildren();historyCursor=null;next.hidden=true;}
 try{const data=await api('pinHistory',{projectId:d.projectId,drawingId:d.drawingId,pinId:d.id,...(more&&historyCursor?{beforeVersion:historyCursor}:{})});if(run!==historyRun||d!==draft)return;
 warnings.replaceChildren();historyText(warnings,'strong','Biên bản liên quan');if(!data.warnings.length)historyText(warnings,'p','Chưa có biên bản đồng bộ.');
 for(const w of data.warnings){const row=document.createElement('div');row.style.cssText='border-bottom:1px solid #ccd5dc;padding:8px 0';warnings.append(row);historyText(row,'strong',w.code+' · '+w.contractor);historyText(row,'p',w.name+'\nKỹ sư: '+w.engineer+' · '+w.by+' · '+new Date(w.createdAt).toLocaleString('vi-VN')+' · Ghim v'+w.version);if(w.driveId){const a=document.createElement('a');a.href='https://drive.google.com/file/d/'+encodeURIComponent(w.driveId)+'/view';a.target='_blank';a.rel='noopener noreferrer';a.textContent='Mở PDF trên Drive (cần quyền truy cập)';row.append(a);}else historyText(row,'small','Đã ghi liên kết · PDF chưa có trên Drive.');}
 if(data.moreWarnings)historyText(warnings,'small','Hiển thị 50 biên bản gần nhất.');
 if(!more){historyText(events,'strong','Nhật ký xử lý lỗi');if(!data.events.length)historyText(events,'p','Chưa có nhật ký từ Firebase (có thể là ghim nhập cũ).');}
 const state=s=>({open:'Chưa xử lý',progress:'Đang xử lý',closed:'Đã xử lý'}[s]||s||'—');const mgText=m=>{const v=Mg.current({management:m});return [v.contractor,v.engineer,v.issueType,v.severity,v.repeats,v.repairDays,v.deadline,v.location].map((x,i)=>['Nhà thầu','Kỹ sư','Loại lỗi','Mức độ','Số lần','Số ngày','Hạn','Vị trí'][i]+': '+(x||'—')).join(' · ');};
 for(const e of data.events){const row=document.createElement('div');row.style.cssText='border-bottom:1px solid #ccd5dc;padding:8px 0';events.append(row);historyText(row,'strong','v'+e.version+' · '+e.by+' · '+new Date(e.at).toLocaleString('vi-VN'));const a=e.previous,b=e.next;if(!b)continue;historyText(row,'p',a&&a.deleted!==b.deleted?(b.deleted?'Xóa ghim':'Khôi phục ghim'):a?state(a.state)+' → '+state(b.state):'Tạo lỗi · '+state(b.state));if(!a||a.description!==b.description)historyText(row,'p',(a?'Trước: '+a.description+'\n':'')+'Nội dung: '+b.description);if(a&&JSON.stringify(a.management)!==JSON.stringify(b.management))historyText(row,'p','Thông tin quản lý đã thay đổi.\nTrước: '+mgText(a.management)+'\nSau: '+mgText(b.management));if(e.photoChanged?.before||e.photoChanged?.after)historyText(row,'small','Cập nhật ảnh: '+[e.photoChanged.before?'hiện trạng':'',e.photoChanged.after?'khắc phục':''].filter(Boolean).join(', '));else if(!e.photoChanged&&a&&(a.hasBefore!==b.hasBefore||a.hasAfter!==b.hasAfter))historyText(row,'small','Thay đổi tình trạng ảnh đính kèm.');}
 historyCursor=data.nextVersion;next.hidden=!data.moreEvents;
 }catch(e){if(run===historyRun&&d===draft)historyText(events,'p','Không tải được lịch sử: '+e.message);}finally{if(run===historyRun){btn.disabled=next.disabled=false;}}
}
$('pinHistoryLoad').onclick=()=>loadPinHistory();$('pinHistoryMore').onclick=()=>loadPinHistory(true);$('pinHistoryPanel').addEventListener('toggle',()=>{if($('pinHistoryPanel').open&&!$('pinHistoryEvents').children.length)loadPinHistory();});

let dueDay=Mg.dayVN();document.addEventListener("visibilitychange",()=>{if(!document.hidden&&dueDay!==Mg.dayVN()){dueDay=Mg.dayVN();renderMarks();refreshDueEditor();}});setInterval(()=>{if(!document.hidden&&dueDay!==Mg.dayVN()){dueDay=Mg.dayVN();renderMarks();refreshDueEditor();}},60000);

let startupStarted=false;
export function startSiteCam(){if(startupStarted)return;startupStarted=true;void ensureLatestOfflineShell();return boot();}
