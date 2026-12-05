/* SiteCam live drawing sync. Shared pin files are authoritative; ZIP is a handover snapshot. */
(()=>{'use strict';
const c=window.SiteCamLiveContext,d=window.SiteCamLiveDrive;if(!c||!d)return;
const $=id=>document.getElementById(id),hash=async v=>FieldHandover.hash(typeof v==='string'?new TextEncoder().encode(v):v);
const deviceKey='sitecam_live_device_v1';let device=localStorage.getItem(deviceKey);if(!device){device=crypto.randomUUID();localStorage.setItem(deviceKey,device)}
const deleteKey='sitecam_live_deletes_v1';
function queueDelete(p){try{const plan=c.active(),site=c.app.state.projects?.[c.project()],folder=window.fieldDrive?.parseFolder?.(site?.drawingFolderUrl||site?.folderUrl||'');if(!plan||c.planType(plan)!=='pdf'||!folder?.id)return true;const q=load(deleteKey);q[plan.id+'|'+key(p)]={planId:plan.id,folderId:folder.id,key:key(p)};localStorage.setItem(deleteKey,JSON.stringify(q));return true}catch(e){alert('Không thể lưu yêu cầu xóa: '+e.message);return false}}
let busy=false,lastRun=0,scheduleTimer=null,manualQueued=null;
function status(text,state='',scope='currentProject'){const el=$('liveSyncState'),b=$(scope==='activePlan'?'quickSync':'quickProjectSync');if(el){el.textContent=text;el.title=text}if(b){b.dataset.state=state;b.title=(scope==='activePlan'?'Đồng bộ bản vẽ hiện tại':'Đồng bộ toàn công trình')+' · '+text;b.setAttribute('aria-label',b.title)}}
function key(p){return p.handoverOriginId||p.id}
function signature(p,plan){if(!p)return '';const clean=FieldHandover.cleanPin(p,plan);delete clean.id;delete clean.planId;if(!clean.afterAt)delete clean.afterAt;return JSON.stringify([clean,p.photoName||'',p.afterName||'',p.photoAt||''])}
function current(plan,target){return c.pins().filter(p=>p.planId===plan.id&&p.project===target)}
function load(k){try{return JSON.parse(localStorage.getItem(k)||'{}')}catch{return {}}}
async function packPin(p,plan){const z=new JSZip(),data={version:1,key:key(p),pin:FieldHandover.cleanPin(p,plan),photos:{}};for(const kind of ['before','after']){const name=kind==='before'?p.photoName:p.afterName;if(!name)continue;const r=await c.get('photos',p.photoStorageIds?.[kind]||p.id+(kind==='after'?':after':''));if(!r?.blob)throw Error('Thiếu ảnh '+name);data.photos[kind]={name,mime:r.blob.type||'image/jpeg'};z.file(kind,r.blob instanceof Blob?await r.blob.arrayBuffer():r.blob)}z.file('pin.json',JSON.stringify(data));return new Blob([await z.generateAsync({type:'uint8array',compression:'DEFLATE'})],{type:'application/zip'})}
async function readPin(file,plan){const z=await JSZip.loadAsync(await (await d.download(file.id)).arrayBuffer());const data=JSON.parse(await z.file('pin.json').async('string'));if(data.version!==1||typeof data.key!=='string'||data.key.length>250)throw Error('Gói ghim không hợp lệ');if(data.deleted===true)return data;data.pin=FieldHandover.cleanPin(data.pin,plan);for(const kind of ['before','after']){const m=data.photos?.[kind];if(m){if(typeof m.name!=='string'||!/^image\//.test(m.mime)||!z.file(kind))throw Error('Ảnh không hợp lệ');m.blob=new Blob([await z.file(kind).async('uint8array')],{type:m.mime})}}return data}
// Immutable PDF content IDs; original files remain untouched. The catalog is scoped to a shared folder.
const planHashes=new Map();
async function planHash(plan){if(planHashes.has(plan.id))return planHashes.get(plan.id);const r=await c.get('plans',plan.id);if(!r?.bytes)throw Error('Thiếu PDF '+plan.name);const h=await hash(r.bytes);planHashes.set(plan.id,h);return h;}
function folderFor(site){for(const link of [site?.drawingFolderUrl,site?.folderUrl]){if(!link)continue;try{const f=window.fieldDrive?.parseFolder?.(link);if(f?.id)return f}catch{}}return null}
const DIR={pdf:'01. Bản vẽ',live:'02. Dữ liệu đồng bộ',backup:'03. Sao lưu',report:'04. Báo cáo'};
async function locations(root,records=null,only=null){const map={};for(const [kind,name] of Object.entries(DIR)){if(only&&!only.includes(kind)){map[kind]=[];continue;}map[kind]=records?records.filter(f=>f.name===name&&f.mimeType==='application/vnd.google-apps.folder').sort((a,b)=>a.id.localeCompare(b.id)):await d.folderChildren(root,name);}return map;}
async function destination(root,dirs,kind){if(!dirs[kind].length){const dir=await d.ensureChild(root,DIR[kind]);dirs[kind].push(dir);}return dirs[kind][0];}
// Initialize the full folder layout before any migration. Cache only successful initialization.
const layouts=new Map(),moveRetry=new Map();
async function ensureLayout(root,records,valid){
 const dirs=await locations(root,records),errors=[];
 for(const kind of Object.keys(DIR)){if(!valid())break;try{await destination(root,dirs,kind);}catch(e){errors.push(DIR[kind]+': '+e.message);}}
 if(valid()&&Object.values(dirs).every(a=>a.length))layouts.set(root.id,{at:Date.now(),dirs});
 return {dirs,errors};
}
function legacyKind(f){
 const n=f.name||'',mime=f.mimeType||'';
 if(!f.id||mime==='application/vnd.google-apps.folder'||mime==='application/vnd.google-apps.shortcut')return null;
 const zip=/\.zip$/i.test(n)&&/^(application\/(zip|x-zip-compressed|octet-stream)|)$/i.test(mime);
 const pdf=/\.pdf$/i.test(n)&&mime==='application/pdf';
 if(zip&&/^SC_live_[a-f0-9]{64}_[a-f0-9]{64}_[a-f0-9-]+\.zip$/.test(n))return 'live';
 if(zip&&(/^SC_Ban_giao_[a-f0-9]{64}_(?:[a-f0-9-]+_LATEST|V691_[a-f0-9-]+)\.zip$/.test(n)||/^SiteCam_Ban_giao_.+_LATEST\.zip$/i.test(n)))return 'backup';
 if((pdf||zip)&&/^(?:Bao_cao_|Danh_muc_loi_|SiteCam_Bao_cao_)/i.test(n))return 'report';
 if(pdf)return 'pdf';
 return null;
}
async function migrateLegacy(root,dirs,records,valid,manual){
 const candidates=records.filter(f=>legacyKind(f)&&f.parents?.length===1&&f.parents[0]===root.id);
 if(!candidates.length)return {attempted:false,pending:false,errors:[],awaiting:false};
 const storage='sitecam_migration_v692_'+root.id;
 let approved=localStorage.getItem(storage)==='yes';
 if(!approved&&manual&&valid()&&Object.values(dirs).every(a=>a.length)){
  approved=confirm('Sắp xếp file cũ vào 4 thư mục SiteCam? Chỉ đồng ý khi tất cả thiết bị đã cập nhật ít nhất V6.9.1. File được di chuyển, không sao chép hoặc xóa; các máy cũ hơn có thể không thấy dữ liệu.');
  if(approved)localStorage.setItem(storage,'yes');
 }
 if(!approved)return {attempted:false,pending:false,errors:[],awaiting:true};
 if(!Object.values(dirs).every(a=>a.length))return {attempted:false,pending:true,errors:[],awaiting:false};
 const errors=[];let attempted=false,count=0,moved=0;
 // Bounded batches; retry failures with a delay so permission errors do not block every sync.
 for(const f of candidates){if(!valid()||count>=12)break;const retryKey=root.id+'|'+f.id;const retry=moveRetry.get(retryKey);if(retry&&Date.now()-retry.at<300000){errors.push(retry.message);continue;}
  count++;attempted=true;try{await d.moveManaged(f,root,dirs[legacyKind(f)][0]);moveRetry.delete(retryKey);moved++;}catch(e){const message='Chưa di chuyển '+f.name+': '+e.message;moveRetry.set(retryKey,{at:Date.now(),message});errors.push(message);}}
 return {attempted,pending:moved<candidates.length,errors,awaiting:false};
}
async function recordsIn(root,dirs,kind,prefix='',rootRecords=null){const rows=rootRecords?rootRecords.filter(f=>f.name.startsWith(prefix)):await d.list(root,prefix);for(const sub of dirs[kind])rows.push(...await d.list(sub,prefix));return [...new Map(rows.map(f=>[f.id,f])).values()];}
async function putManaged(root,dirs,kind,name,blob,existing,props){return d.put(existing?root:await destination(root,dirs,kind),name,blob,existing,props);}
async function catalog(target,site,folder,valid,records,dirs){const local=new Map(),remote=new Set(),warnings=[],cacheKey='sitecam_catalog_v685_'+folder.id,cache=load(cacheKey);let changed=false;
 for(const plan of c.registry().filter(p=>p.project===target&&c.planType(p)==='pdf')){if(!valid())return;const h=await planHash(plan);if(!local.has(h))local.set(h,plan);else if(current(plan,target).length||current(local.get(h),target).length)warnings.push('Bản vẽ trùng nội dung, cần kiểm tra: '+plan.name)}
 for(const f of records.filter(x=>legacyKind(x)==='pdf'||(!x.mimeType&&/\.pdf$/i.test(x.name)&&!/^(Bao_cao_|Danh_muc_loi_|SiteCam_Bao_cao_)/i.test(x.name)))){if(!valid())return;const managed=f.name.match(/^SC_plan_([a-f0-9]{64})_(.+)\.pdf$/),known=managed?.[1]||(cache[f.id]?.stamp===f.modifiedTime?cache[f.id].hash:'');if(known&&local.has(known)){remote.add(known);continue;}if(Number(f.size)>120*1024*1024)throw Error('PDF quá 120 MB: '+f.name);const blob=await d.download(f.id);if(blob.size>120*1024*1024)throw Error('PDF quá 120 MB: '+f.name);const bytes=await blob.arrayBuffer(),h=await hash(bytes);if(managed&&h!==managed[1])throw Error('Sai mã kiểm tra PDF: '+f.name);remote.add(h);if(!valid())return;if(!local.has(h)){let name=f.name;if(managed){try{name=decodeURIComponent(managed[2])+'.pdf'}catch{}}const meta=await c.registerPdf(bytes,name,target,h);if(!valid())return;const registry=[...c.registry(),meta],active=Array.from({length:(c.app.state.projects||[]).length},(_,i)=>c.app.state.planActive?.[i]||null);if(!active[target])active[target]=meta.id;c.persistChecked({...c.app.state,planRegistry:registry,planActive:active});local.set(h,meta);planHashes.set(meta.id,h);changed=true;}cache[f.id]={stamp:f.modifiedTime,hash:h};localStorage.setItem(cacheKey,JSON.stringify(cache));}
 for(const [h,p] of local){if(!valid())return;if(remote.has(h))continue;const r=await c.get('plans',p.id);if(!valid())return;const name='SC_plan_'+h+'_'+encodeURIComponent(String(p.name||'Drawing').replace(/\.pdf$/i,'').slice(0,100))+'.pdf';await putManaged(folder,dirs,'pdf',name,new Blob([r.bytes],{type:'application/pdf'}));remote.add(h);}
 if(changed&&valid()&&target===c.project())c.refreshPlans();return {plans:[...local.values()],warnings};}
async function syncPlan(plan,target,site,folder,manual,valid,records,dirs,archiveBudget){const active=()=>valid()&&c.registry().some(p=>p.id===plan.id&&p.project===target);const cachedHash=await planHash(plan),prefix='SC_live_'+cachedHash+'_',store='sitecam_live_v1_'+folder.id+'_'+cachedHash,ledger=load(store);ledger.pins=ledger.pins||{};const save=()=>localStorage.setItem(store,JSON.stringify(ledger));
 const initial=new Map(current(plan,target).map(p=>[key(p),signature(p,plan)]));const localHashes=new Set();for(const k of initial.keys())localHashes.add(await hash(k));const files=records.filter(f=>f.name.startsWith(prefix));const groups=new Map();for(const f of files){const m=f.name.slice(prefix.length).match(/^([a-f0-9]{64})_([a-f0-9-]+)\.zip$/);if(!m)continue;const old=groups.get(m[1]);if(!old||f.modifiedTime>old.modifiedTime||(f.modifiedTime===old.modifiedTime&&f.id>old.id))groups.set(m[1],f)}
 let changed=false,deferred=false,conflict=false;const blocked=new Set();
 const pending=load(deleteKey);for(const [qid,item] of Object.entries(pending)){if(item.planId!==plan.id||item.folderId!==folder.id)continue;if(!active())return;const h=await hash(item.key),name=prefix+h+'_'+device+'.zip',z=new JSZip();z.file('pin.json',JSON.stringify({version:1,key:item.key,deleted:true}));const blob=new Blob([await z.generateAsync({type:'uint8array'})],{type:'application/zip'});const uploaded=await putManaged(folder,dirs,'live',name,blob,files.find(f=>f.name===name)?.id);ledger.pins[h]={sig:'',stamp:uploaded.modifiedTime,id:uploaded.id,deleted:true};save();groups.set(h,uploaded);const latest=load(deleteKey);delete latest[qid];localStorage.setItem(deleteKey,JSON.stringify(latest));changed=true;}
 for(const p of current(plan,target)){if(!active())return;const k=key(p),sig=signature(p,plan),h=await hash(k),entry=ledger.pins[h];if(entry?.deleted){c.persistChecked({...c.app.state,planPins:c.pins().filter(x=>x.id!==p.id)});c.render();continue;}if(entry?.sig===sig&&groups.has(h))continue;const remote=groups.get(h);if(remote&&(!entry||remote.modifiedTime>entry.stamp||(remote.modifiedTime===entry.stamp&&remote.id>entry.id))){if(!manual){blocked.add(h);conflict=true;deferred=true;continue;}if(!confirm('Ghim '+p.code+' có thay đổi từ thiết bị khác. OK: gửi bản trên máy thay thế bản Drive. Cancel: chọn phương án khác.')){if(confirm('Nhận bản Drive và bỏ thay đổi chưa đồng bộ của ghim '+p.code+' trên máy?'))continue;blocked.add(h);conflict=true;deferred=true;continue;}}if(!p.handoverOriginId){p.handoverOriginId=k;c.app.persist()}const name=prefix+h+'_'+device+'.zip',existing=files.find(f=>f.name===name);const blob=await packPin(p,plan);if(!active())return;if(signature(p,plan)!==sig){deferred=true;continue;}const uploaded=await putManaged(folder,dirs,'live',name,blob,existing?.id);ledger.pins[h]={sig,stamp:uploaded.modifiedTime,id:uploaded.id};ledger.archivePending=true;save();groups.set(h,uploaded);changed=true}
 for(const [h,f] of groups){if(!active())return;if(blocked.has(h))continue;const old=ledger.pins[h];if(old&&(old.stamp>f.modifiedTime||(old.stamp===f.modifiedTime&&old.id>f.id)))continue;if(old&&old.stamp===f.modifiedTime&&old.id===f.id&&(old.deleted||localHashes.has(h)))continue;const data=await readPin(f,plan);if(await hash(data.key)!==h)throw Error('Sai mã ghim');if(!active())return;const local=current(plan,target).find(p=>key(p)===data.key);if(local&&(signature(local,plan)!==initial.get(data.key)||c.isEditing(local.id))){deferred=true;continue;}
 if(data.deleted){if(local)c.persistChecked({...c.app.state,planPins:c.pins().filter(p=>p.id!==local.id)});ledger.pins[h]={sig:'',stamp:f.modifiedTime,id:f.id,deleted:true};save();changed=true;c.render();continue;}
 const pin={...data.pin,...(!Object.hasOwn(data.pin,'issueType')&&local?.issueType?{issueType:local.issueType}:{}),id:local?.id||'live-'+crypto.randomUUID(),planId:plan.id,project:target,handoverOriginId:data.key,photoName:'',afterName:''};pin.photoStorageIds={};for(const kind of ['before','after']){const m=data.photos?.[kind];if(m){const recordId='live-photo-'+crypto.randomUUID();await c.put('photos',{id:recordId,blob:m.blob,fileName:m.name},true);pin.photoStorageIds[kind]=recordId;pin[kind==='before'?'photoName':'afterName']=m.name}}
 if(!active())return;if(local&&(signature(local,plan)!==initial.get(data.key)||c.isEditing(local.id))){deferred=true;continue;}c.persistChecked({...c.app.state,planPins:[...c.pins().filter(p=>p.id!==pin.id),pin]});ledger.pins[h]={sig:signature(pin,plan),stamp:f.modifiedTime,id:f.id};ledger.archivePending=true;save();changed=true;c.render();}
 // Backups are separate from live data. Only after a complete, conflict-free sync.
 if(archiveBudget?.remaining&&!deferred&&!conflict&&active()){try{if(await maintainBackup({plan,target,site,folder,dirs,active,cachedHash,ledger,groups,save,archiveBudget})===false)deferred=true;}catch(e){console.warn('SiteCam backup',e);backupChecks.set(folder.id+'_'+cachedHash,{at:Date.now(),error:true});deferred=true;}}
 return {conflict,deferred};}
// Immutable, verified archives shared by all devices, not one latest file per device.
const backupChecks=new Map();
const DAY=86400000,backupName=(f,h)=>new RegExp('^SC_Ban_giao_'+h+'_(?:[a-f0-9-]+_LATEST|V691_[a-f0-9-]+)\\.zip$').test(f.name||'');
const newest=(a,b)=>String(b.modifiedTime||'').localeCompare(String(a.modifiedTime||''))||b.id.localeCompare(a.id);
function verifiedBackup(f,h){return f.appProperties?.scVerified==='1'&&f.appProperties?.scPlan===h&&/^[a-f0-9]{64}$/.test(f.appProperties?.scSnapshot||'')&&Number(f.size)>0&&f.name.startsWith('SC_Ban_giao_'+h+'_V691_');}
async function maintainBackup({plan,target,site,folder,dirs,active,cachedHash:h,ledger,groups,save,archiveBudget}){
 const rows=current(plan,target),keys=new Set(rows.map(key)),localHashes=new Set();
 // Every local pin must correspond to the most recent observed live file, and vice versa.
 for(const p of rows){const ph=await hash(key(p));localHashes.add(ph);const e=ledger.pins[ph],g=groups.get(ph);if(!g||!e||e.deleted||e.sig!==signature(p,plan)||e.stamp!==g.modifiedTime||e.id!==g.id)return;}
 for(const [ph,g] of groups){const e=ledger.pins[ph];if(!e||e.stamp!==g.modifiedTime||e.id!==g.id||(!e.deleted&&!localHashes.has(ph)))return;}
 if(!rows.length&&!groups.size)return;
 const snapshot=await hash(JSON.stringify([...groups].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,v])=>[k,v.id,v.modifiedTime,!!ledger.pins[k]?.deleted])));
 const checkKey=folder.id+'_'+h,check=backupChecks.get(checkKey);if(check&&(check.error||check.snapshot===snapshot)&&Date.now()-check.at<300000)return check.error?false:undefined;
 const prefix='SC_Ban_giao_'+h+'_';let files=archiveBudget.records.filter(f=>backupName(f,h)).sort(newest);
 // Recover an upload interrupted after Drive accepted the bytes, rather than creating another copy.
 for(const f of files.filter(f=>f.appProperties?.scVerified==='0'&&f.appProperties?.scPlan===h&&f.appProperties?.scSnapshot===snapshot&&/^[a-f0-9]{64}$/.test(f.appProperties?.scDigest||''))){if(!archiveBudget.remaining||!active())return;archiveBudget.remaining--;const b=await d.download(f.id);if(await hash(await b.arrayBuffer())!==f.appProperties.scDigest)throw Error('Bản sao lưu chưa xác minh có nội dung khác');const pack=await FieldHandover.inspect(b,JSZip);if(pack.manifest.plans.length!==1||pack.manifest.files.find(x=>x.path===pack.manifest.plans[0].file)?.sha256!==h)throw Error('Bản sao lưu chưa xác minh không đúng bản vẽ');await d.markVerified(f.id,{...f.appProperties,scVerified:'1'});files=(await recordsIn(folder,dirs,'backup',prefix)).filter(x=>backupName(x,h)).sort(newest);break;}
 const verified=files.filter(f=>verifiedBackup(f,h)),same=verified.some(f=>f.appProperties.scSnapshot===snapshot),last=verified[0];
 const due=!same&&(!last||Date.now()-Date.parse(last.modifiedTime)>=DAY);
 if(!archiveBudget.remaining){backupChecks.delete(checkKey);return;}
 if(!due&&files.length<=3){backupChecks.set(checkKey,{snapshot,at:Date.now()});return;}
 // Limit heavy backup/cleanup work to one drawing per full sync pass.
 archiveBudget.remaining--;
 if(due){
  const before=JSON.stringify(rows.map(p=>[key(p),signature(p,plan)]));
  const ps=rows.map(p=>({...p,handoverOriginId:key(p),photoStorageIds:{...p.photoStorageIds}}));
  const out=await FieldHandover.build({projectName:site.name,plans:[{...plan,handoverOriginId:'live-plan-'+h}],pins:ps,read:c.get},JSZip);
  if(!active()||before!==JSON.stringify(current(plan,target).map(p=>[key(p),signature(p,plan)])))return;
  // Full validation of ZIP manifest and every embedded PDF/image checksum before upload.
  await FieldHandover.inspect(out.blob,JSZip);const digest=await hash(await out.blob.arrayBuffer());
  const name=prefix+'V691_'+crypto.randomUUID()+'.zip',uploaded=await putManaged(folder,dirs,'backup',name,out.blob,null,{scPlan:h,scSnapshot:snapshot,scVerified:'0',scDigest:digest});
  const received=await d.download(uploaded.id);if(received.size!==out.blob.size||await hash(await received.arrayBuffer())!==digest)throw Error('Bản sao lưu tải lên chưa xác minh được');
  const marked=await d.markVerified(uploaded.id,{scPlan:h,scSnapshot:snapshot,scVerified:'1',scDigest:digest});
  ledger.backupAt=Date.now();ledger.archivePending=false;ledger.archived=true;save();
  if(!active())return;
  files=(await recordsIn(folder,dirs,'backup',prefix)).filter(f=>backupName(f,h)).sort(newest);if(!files.some(f=>f.id===marked.id&&verifiedBackup(f,h)))return;
 }
 // Keep the newest three verified/compatible copies. Unknown or incomplete legacy files are never deleted.
 // A legacy archive may contain a pin that never entered live sync: preserve it until accounted for.
 if(files.length<=3){backupChecks.set(checkKey,{snapshot,at:Date.now()});return;}
 const parents=[folder.id,...dirs.backup.map(x=>x.id)];const keep=[],eligible=[];
 if(!files.some(f=>verifiedBackup(f,h)))return;
 for(const f of files){if(!active())return;
  if(verifiedBackup(f,h)){eligible.push(f);continue;}
  if(f.name.includes('_V691_'))continue; // upload was not verified; do not delete automatically
  try{const pack=await FieldHandover.inspect(await d.download(f.id),JSZip),m=pack.manifest;if(m.plans.length!==1||m.files.find(x=>x.path===m.plans[0].file)?.sha256!==h)continue;let safe=true;for(const pin of m.pins){const k=pin.originId;if(!k||(!keys.has(k)&&!ledger.pins[await hash(k)]?.deleted)){safe=false;break;}}if(safe)eligible.push(f);}catch(e){console.warn('Giữ bản sao lưu cũ chưa xác minh',f.name,e);}
 }
 eligible.sort(newest);keep.push(...eligible.slice(0,3));if(!keep.some(f=>verifiedBackup(f,h))){const one=eligible.find(f=>verifiedBackup(f,h));if(!one)return;keep[keep.length-1]=one;}
 if(keep.length<3){backupChecks.set(checkKey,{snapshot,at:Date.now()});return;}
 let failed=false;for(const f of eligible){if(keep.some(k=>k.id===f.id)||!active())continue;try{if(!await d.trashBackup(f,parents,h))failed=true;}catch(e){failed=true;console.warn('Không có quyền dọn bản sao lưu',f.name,e);}}
 if(failed)throw Error('Chưa dọn hết bản sao lưu cũ (kiểm tra quyền Drive)');backupChecks.set(checkKey,{snapshot,at:Date.now()});
}
// Project directory is private to the signed-in Drive account. Shared project contents still use the project folder.
let lastDirectory=0;const root={id:'root'};
async function syncDirectory(){if(Date.now()-lastDirectory<60000)return;const name='SC_projects_'+device+'.json',files=await d.list(root,'SC_projects_'),projects=c.app.state.projects||[],known=new Set(projects.map(p=>folderFor(p)?.id).filter(Boolean)),rows=[];let changed=false;
 for(const f of files){if(!/^SC_projects_[a-f0-9-]+\.json$/.test(f.name)||f.name===name||Number(f.size)>1000000)continue;const data=JSON.parse(await (await d.download(f.id)).text());if(data.version!==1||!Array.isArray(data.projects))continue;for(const p of data.projects.slice(0,500)){if(typeof p.name!=='string'||typeof p.folderUrl!=='string'||typeof p.drawingFolderUrl!=='string')continue;const folder=folderFor(p);if(!folder?.id||known.has(folder.id))continue;rows.push({name:p.name.slice(0,180),folderUrl:p.folderUrl,drawingFolderUrl:p.drawingFolderUrl});known.add(folder.id);}}
 if(rows.length){const active=Array.from({length:projects.length+rows.length},(_,i)=>c.app.state.planActive?.[i]||null);c.persistChecked({...c.app.state,projects:[...projects,...rows],planActive:active});c.refreshProjects?.();changed=true;}
 const list=(c.app.state.projects||[]).filter(p=>folderFor(p)?.id).map(p=>({name:String(p.name||''),folderUrl:String(p.folderUrl||''),drawingFolderUrl:String(p.drawingFolderUrl||'')}));const text=JSON.stringify({version:1,projects:list}),own=files.find(f=>f.name===name);if(!own||await (await d.download(own.id)).text()!==text)await d.put(root,name,new Blob([text],{type:'application/json'}),own?.id);lastDirectory=Date.now();}
// Fast drawing sync: do not run the full PDF catalog or directory scan.
async function ensureActivePdf(plan,folder,valid,dirs){const h=await planHash(plan),prefix='SC_plan_'+h+'_',managed=await recordsIn(folder,dirs,'pdf',prefix);if(!valid())return false;if(managed.length)return true;const cache=load('sitecam_catalog_v685_'+folder.id);const records=await recordsIn(folder,dirs,'pdf','');if(!valid())return false;for(const f of records){if(cache[f.id]?.stamp===f.modifiedTime&&cache[f.id]?.hash===h)return true;if(f.name!==plan.name||!(f.mimeType==='application/pdf'||/\.pdf$/i.test(f.name)))continue;if(Number(f.size)>120*1024*1024)continue;const blob=await d.download(f.id);if(!valid())return false;if(await hash(await blob.arrayBuffer())===h){cache[f.id]={stamp:f.modifiedTime,hash:h};localStorage.setItem('sitecam_catalog_v685_'+folder.id,JSON.stringify(cache));return true;}}const r=await c.get('plans',plan.id);if(!valid())return false;await putManaged(folder,dirs,'pdf',prefix+encodeURIComponent(String(plan.name||'Drawing').replace(/\.pdf$/i,'').slice(0,100))+'.pdf',new Blob([r.bytes],{type:'application/pdf'}));return true;}
async function run(manual=false,scope='currentProject',request=null){if(document.hidden)return;const target=request?.target??c.project(),site=request?.site??c.app.state.projects?.[target],plan=request?.plan??c.active();const show=(msg,state)=>status(msg,state,scope);if(busy){if(manual){manualQueued={manual,scope,target,site,plan};show('Đang chờ lượt đồng bộ','pending');}return;}if(!d.ready()){show(navigator.onLine?'Chưa kết nối Drive':'Đang chờ mạng',navigator.onLine?'error':'pending');if(manual&&navigator.onLine)window.fieldDrive?.open?.();return;}const folder=folderFor(site);if(!folder?.id){show('Công trình chưa có link Drive','error');return;}if(scope==='activePlan'&&(!plan||plan.project!==target||c.planType(plan)!=='pdf')){show('Hãy mở bản vẽ PDF trước','error');return;}busy=true;show('Đang đồng bộ…','working');const valid=()=>!document.hidden&&c.app.state.projects?.[target]===site&&folderFor(site)?.id===folder.id;try{let errors=[],conflict=false,deferred=false,awaitingMigration=false;let ordered=[],records=[],dirs;const archiveBudget={remaining:1,records:[]};
 if(scope==='activePlan'){const cached=layouts.get(folder.id);if(!cached||Date.now()-cached.at>300000){const init=await ensureLayout(folder,await d.list(folder,''),valid);dirs=init.dirs;errors.push(...init.errors);}else dirs=cached.dirs;if(!await ensureActivePdf(plan,folder,valid,dirs)){show('Còn dữ liệu chờ đồng bộ','pending');return;}records=await recordsIn(folder,dirs,'live','SC_live_'+await planHash(plan)+'_');ordered=[plan];}
 else{try{await syncDirectory()}catch(e){errors.push('Danh sách công trình: '+e.message)}let rootRecords=await d.list(folder,'');const init=await ensureLayout(folder,rootRecords,valid);dirs=init.dirs;errors.push(...init.errors);const migration=await migrateLegacy(folder,dirs,rootRecords,valid,manual);errors.push(...migration.errors);deferred||=migration.pending;awaitingMigration=migration.awaiting;if(migration.attempted)rootRecords=await d.list(folder,'');const pdfRecords=await recordsIn(folder,dirs,'pdf','',rootRecords);records=await recordsIn(folder,dirs,'live','SC_live_',rootRecords);try{archiveBudget.records=await recordsIn(folder,dirs,'backup','SC_Ban_giao_',rootRecords);}catch(e){archiveBudget.remaining=0;errors.push('Sao lưu: '+e.message);}const cat=await catalog(target,site,folder,valid,pdfRecords,dirs);if(!cat||!valid()){show('Còn dữ liệu chờ đồng bộ','pending');return;}errors.push(...cat.warnings);ordered=cat.plans.sort((a,b)=>Number(b.id===c.active()?.id)-Number(a.id===c.active()?.id));}
 for(const [i,p] of ordered.entries()){if(!valid()){deferred=true;break;}const visible=p.id===c.active()?.id&&target===c.project();if(scope!=='activePlan'){show('Đang đồng bộ '+(i+1)+'/'+ordered.length+' bản vẽ','working');if(visible)status('Đang đồng bộ…','working','activePlan');}try{const r=await syncPlan(p,target,site,folder,manual,valid,records,dirs,scope==='activePlan'?null:archiveBudget);if(!r){deferred=true;if(visible)status('Còn dữ liệu chờ đồng bộ','pending','activePlan');continue;}conflict||=r.conflict;deferred||=r.deferred;if(visible&&scope!=='activePlan')status(r.conflict?'Xung đột dữ liệu':r.deferred?'Còn dữ liệu chờ đồng bộ':'Đã đồng bộ',r.conflict?'error':r.deferred?'pending':'ok','activePlan');}catch(e){errors.push(p.name+': '+e.message);if(visible)status(e.message,'error','activePlan');}}
 show(errors.length?errors.join(' | '):conflict?'Xung đột: bấm đồng bộ':deferred?'Còn dữ liệu chờ đồng bộ':awaitingMigration?'Đã đồng bộ · Bấm đồng bộ toàn công trình để sắp xếp file cũ':'Đã đồng bộ',errors.length||conflict?'error':deferred?'pending':'ok');lastRun=Date.now();}catch(e){show(String(e?.message||e),navigator.onLine?'error':'pending');console.warn('SiteCam live sync',e)}finally{busy=false;if(manualQueued){const next=manualQueued;manualQueued=null;setTimeout(()=>run(next.manual,next.scope,next),0)}}}
function schedule(){clearTimeout(scheduleTimer);scheduleTimer=setTimeout(()=>run(false,'currentProject'),900)}
const originalPersist=c.app.persist;c.app.persist=function(...args){const result=originalPersist.apply(this,args);schedule();return result};
async function saveReport(blob,name,site){const root=folderFor(site);if(!root?.id||!d.ready())return false;const folder=await d.ensureChild(root,DIR.report);await d.put(folder,name,blob);return true;}
window.SiteCamLive={run,queueDelete,schedule,saveReport};setInterval(()=>run(false,'currentProject'),10000);window.addEventListener('online',()=>run(false,'currentProject'));window.addEventListener('sitecam-drive-auth',()=>run(false,'currentProject'));document.addEventListener('visibilitychange',()=>{if(!document.hidden)run(false,'currentProject')});setTimeout(()=>run(false,'currentProject'),1500);
})();
