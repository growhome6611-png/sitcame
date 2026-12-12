// Bounded, project-scoped feed. Manual mode reads only on an explicit refresh.
export const LIMIT=20, MAX_PROJECTS=20;
const states={open:'Chưa xử lý',progress:'Đang xử lý',closed:'Đã xử lý'};
const kinds={new:'Lỗi mới / 新问题',state:'Đổi trạng thái / 状态更新',photo:'Cập nhật ảnh / 照片更新',edit:'Sửa nội dung / 内容更新'};
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
export function normalize(raw,projectId){if(!raw||!validId(raw.id)||!validId(projectId)||!validId(raw.drawingId)||!validId(raw.pinId)||!validId(raw.actorUid)||!Number.isInteger(raw.page)||raw.page<1||raw.page>10000||!Object.hasOwn(kinds,raw.kind)||!Object.hasOwn(states,raw.state)||!Number.isFinite(Date.parse(raw.at)))return null;return {id:raw.id,projectId,drawingId:raw.drawingId,pinId:raw.pinId,page:raw.page,kind:raw.kind,state:raw.state,actorUid:raw.actorUid,actorName:String(raw.actorName||'').slice(0,100),drawingName:String(raw.drawingName||'').slice(0,180),summary:String(raw.summary||'').slice(0,160),at:raw.at};}
function abortable(promise,signal){
 if(signal.aborted)return Promise.reject(new DOMException('Aborted','AbortError'));
 return new Promise((resolve,reject)=>{
  const abort=()=>finish(reject,new DOMException('Aborted','AbortError'));
  const finish=(done,value)=>{signal.removeEventListener('abort',abort);done(value);};
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve(promise).then(value=>finish(resolve,value),error=>finish(reject,error));
 });
}
export function mountNotifications(root,{listen,load,navigate,storage,canToast=()=>true,automatic:initialAutomatic=true}){
 const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text||'';if(cls)n.className=cls;return n;};
 const streams=new Map();let identity='',projects=[],selected='',seen=new Set(),enabled=true,unreadOnly=false,toastTimer,toastProject='',shown=0,automatic=initialAutomatic!==false,activeRefresh=null;
 const key=()=>`sitecam_v8_notifications_${identity}`,keyOf=r=>r.projectId+':'+r.id;
 function store(){if(!identity)return;try{(storage||globalThis.localStorage).setItem(key(),JSON.stringify({seen:[...seen].slice(-1000),enabled}));}catch{}}
 function read(){seen=new Set();enabled=true;try{const d=JSON.parse((storage||globalThis.localStorage).getItem(key())||'{}');if(Array.isArray(d.seen))seen=new Set(d.seen.filter(x=>typeof x==='string'&&x.length<=202).slice(-1000));enabled=d.enabled!==false;}catch{}}
 function rows(){return [...streams.values()].flatMap(s=>s.rows).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||keyOf(b).localeCompare(keyOf(a)));}
 function unread(r){return r.actorUid!==identity&&!seen.has(keyOf(r));}
 function mark(r){const k=keyOf(r);seen.delete(k);seen.add(k);if(seen.size>1000)seen.delete(seen.values().next().value);}
 function clearToast(){clearTimeout(toastTimer);$('notifyToast').hidden=true;$('notifyToast').textContent='';toastProject='';}
 function toast(r,n){if(!root.hidden||!canToast()||document.visibilityState!=='visible')return;clearToast();toastProject=r.projectId;$('notifyToast').textContent=n>1?`${n} cập nhật mới · Xem thông báo`:`${kinds[r.kind].split(' / ')[0]} · ${projects.find(p=>p.id===r.projectId)?.name||'Công trình'} · Xem`; $('notifyToast').hidden=false;toastTimer=setTimeout(clearToast,4500);}
 function render(){
  const all=rows(),n=all.filter(unread).length,values=[...streams.values()],errors=values.filter(s=>s.error).length,pending=values.filter(s=>s.loading).length;
  $('notifyBadge').hidden=!n;$('notifyBadge').textContent=n>99?'99+':String(n);$('notifyToggle').setAttribute('aria-label',`Thông báo (${n} chưa đọc)`);$('notifyEnabled').checked=enabled;
  const lastRead=Math.max(0,...values.map(s=>s.updatedAt||0));
  const mode=automatic?'Theo dõi trực tiếp':'Đồng bộ thủ công';
  $('notifyStatus').textContent=!enabled?'Đã tắt nhận thông báo trên thiết bị.':`${mode} · ${shown}/${projects.length} công trình · ${n} chưa đọc.`+
   (pending?' Đang đọc thông báo…':!automatic?(lastRead?' Lần đọc gần nhất: '+new Date(lastRead).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+'. Bấm Đồng bộ hoặc Tải lại để nhận mới.':' Chưa tải danh sách. Mở thông báo hoặc bấm Đồng bộ để đọc dữ liệu.'):'')+
   (errors?` ${errors} công trình chưa nhận được dữ liệu (mất quyền hoặc lỗi kết nối).`:'');
  $('notifyRetry').disabled=!!activeRefresh;
  if(root.hidden)return;
  const box=$('notifyRows');box.replaceChildren();const list=all.filter(r=>!unreadOnly||unread(r));if(!list.length)box.append(el('p','Chưa có thông báo phù hợp.'));
  for(const r of list){
   const item=el('article','','notifyRow'+(unread(r)?' unread':''));item.append(el('strong',kinds[r.kind]),el('small',`${projects.find(p=>p.id===r.projectId)?.name||r.projectId} · ${r.drawingName} · Trang ${r.page}`),el('div',r.summary),el('small',`${states[r.state]} · ${r.actorName} · ${new Date(r.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}`));
   const b=el('button','Mở ghim / 打开问题');b.onclick=async()=>{if(!streams.get(r.projectId)?.rows.some(x=>x.id===r.id))return;b.disabled=true;const owner=identity;try{await navigate({...r,id:r.pinId});if(owner!==identity||!streams.has(r.projectId))return;mark(r);store();close();render();}catch(e){if(owner!==identity)return;$('notifyStatus').textContent='Không mở được ghim: '+(e.message||e);b.disabled=false;}};item.append(b);box.append(item);
  }
 }
 function stop(s){s.version++;s.stop?.();s.stop=null;s.listening=false;s.loading=false;}
 function cancelRefresh(){const old=activeRefresh;if(!old)return;activeRefresh=null;old.cancelled=true;old.controller.abort();}
 function remove(id){const s=streams.get(id);if(!s)return;streams.delete(id);stop(s);if(toastProject===id)clearToast();}
 function receive(p,s,items,announce=true){
  const next=items.map(r=>normalize(r,p)).filter(Boolean),fresh=next.filter(r=>!s.known.has(r.id)&&unread(r));
  if(announce&&s.initialized&&fresh.length)toast(fresh[0],fresh.length);
  for(const r of next){s.known.add(r.id);if(s.known.size>500)s.known.delete(s.known.values().next().value);}
  s.initialized=true;s.ready=true;s.loading=false;s.error=false;s.rows=next;s.updatedAt=Date.now();
 }
 function attach(p,s){
  if(!automatic||s.listening||s.error||activeRefresh)return;
  const owner=identity,token=++s.version;const current=()=>automatic&&identity===owner&&streams.get(p.id)===s&&token===s.version;
  s.listening=true;s.loading=true;
  try{
   const unlisten=listen(p.id,(items,fromCache)=>{if(!current())return;if(fromCache){s.ready=false;s.loading=true;s.rows=[];if(toastProject===p.id)clearToast();render();return;}receive(p.id,s,items);render();},()=>{if(!current())return;stop(s);s.error=true;s.ready=false;s.rows=[];if(toastProject===p.id)clearToast();render();});
   if(current()&&s.listening)s.stop=unlisten;else unlisten?.();
  }catch{stop(s);s.error=true;s.ready=false;s.rows=[];}
 }
 function sync(list,current,force=false){
  projects=[...new Map(list.filter(p=>validId(p.id)).map(p=>[p.id,p])).values()];selected=current;
  if(!identity)return;
  const ordered=[...projects].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected));const targets=enabled?ordered.slice(0,MAX_PROJECTS):[];shown=targets.length;
  for(const [id,s] of streams)if(!targets.some(p=>p.id===id)||force&&automatic&&s.error)remove(id);
  for(const p of targets){
   let s=streams.get(p.id);
   if(!s){s={version:0,ready:false,loading:false,listening:false,initialized:false,rows:[],error:false,known:new Set(),updatedAt:0,stop:null};streams.set(p.id,s);}
   attach(p,s);
  }
  render();
 }
 function setAutomatic(value){
  const next=value===true;if(next===automatic)return;
  cancelRefresh();automatic=next;for(const s of streams.values())stop(s);clearToast();
  sync(projects,selected,automatic);
 }
 function refresh({signal}={}){
  if(activeRefresh)return activeRefresh.promise;
  if(!identity||!enabled)return Promise.resolve({updated:0,failed:0,skipped:0,cancelled:false,partial:false});
  if(signal?.aborted)return Promise.resolve({updated:0,failed:0,skipped:shown,cancelled:true,partial:true});
  if(typeof load!=='function'){sync(projects,selected,true);return Promise.resolve({updated:0,failed:0,skipped:shown,cancelled:false,partial:shown>0});}
  const owner=identity,controller=new AbortController(),run={controller,cancelled:false,promise:null};
  const abort=()=>{run.cancelled=true;controller.abort();};signal?.addEventListener('abort',abort,{once:true});
  const targets=[...streams].map(([id,s])=>{stop(s);s.loading=true;return {id,s,version:s.version};});
  const captured=new Set(targets.map(t=>t.s));
  let cursor=0;const result={updated:0,failed:0,skipped:0,cancelled:false,partial:false};activeRefresh=run;render();
  run.promise=(async()=>{
   async function worker(){
    while(cursor<targets.length){
     const target=targets[cursor++],{id,s,version}=target;
     const current=()=>identity===owner&&activeRefresh===run&&!controller.signal.aborted&&streams.get(id)===s&&s.version===version;
     if(!current()){result.skipped++;continue;}
     try{
      const items=await abortable(load(id,{signal:controller.signal}),controller.signal);
      if(!current()){result.skipped++;continue;}
      if(!Array.isArray(items))throw Error('notification_data_invalid');
      receive(id,s,items,automatic);result.updated++;
     }catch(e){
      if(!current()||e?.name==='AbortError'){result.skipped++;continue;}
      s.error=true;s.ready=false;s.loading=false;s.rows=[];if(toastProject===id)clearToast();result.failed++;
     }
    }
   }
   try{await Promise.all(Array.from({length:Math.min(4,targets.length)},worker));}
   finally{
    signal?.removeEventListener('abort',abort);result.cancelled=run.cancelled||controller.signal.aborted||identity!==owner;
    // A changed scope can add projects after the bounded target list was captured.
    // Keep manual mode idle, and report that these projects still need a later read.
    result.partial=result.cancelled||result.failed>0||result.skipped>0||[...streams.values()].some(s=>!captured.has(s)&&!s.initialized);
    if(activeRefresh===run){activeRefresh=null;for(const {s,version} of targets)if(s.version===version)s.loading=false;sync(projects,selected);}
   }
   return result;
  })();
  return run.promise;
 }
 function invalidate(id){const s=streams.get(id);if(!s)return;stop(s);s.error=true;s.ready=false;s.rows=[];if(toastProject===id)clearToast();render();}
 function close(){root.hidden=true;$('notifyRows').replaceChildren();clearToast();}
 function open(){root.hidden=false;clearToast();render();if(!automatic&&[...streams.values()].some(s=>!s.initialized&&!s.error))void refresh();}
 function reset(){cancelRefresh();for(const id of [...streams.keys()])remove(id);close();identity='';projects=[];selected='';seen.clear();shown=0;enabled=true;unreadOnly=false;$('notifyUnread').checked=false;render();}
 function start(uid){if(identity===uid)return;reset();identity=uid;read();render();}
 $('notifyClose').onclick=close;$('notifyToast').onclick=open;$('notifyReadAll').onclick=()=>{rows().forEach(mark);store();render();};$('notifyUnread').onchange=e=>{unreadOnly=e.target.checked;render();};$('notifyEnabled').onchange=e=>{enabled=e.target.checked;store();sync(projects,selected);};$('notifyRetry').onclick=()=>refresh();
 return {start,sync,setAutomatic,refresh,reset,open,close,invalidate};
}
