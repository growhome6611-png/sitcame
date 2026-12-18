import {groupLabels,roleLabels,statusLabels,fold,makePersonnelExcel,readPersonnelExcel,previewPersonnelRows} from './internal_personnel_excel.mjs?v=10335';

const groups=Object.keys(groupLabels);
const projectGroup=g=>g==='field'||g==='contractor';
const el=(tag,text,cls)=>{
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 if(cls)node.className=cls;
 return node;
};
function btn(label,fn,cls){
 const n=el('button',label,cls);n.type='button';n.onclick=fn;return n;
}
function option(label,value){return new Option(label,value);}
function input(label,control){
 const n=el('label',label);n.append(control);return n;
}
const errors={
 stale_member_profile:'Hồ sơ vừa được thay đổi. Tải lại cây trước khi chỉnh sửa.',
 member_name_exists:'Đã có hồ sơ trùng tên trong nhóm hoặc công trình này.',
 owner_required:'Chỉ quản trị chính được thêm hoặc thu hồi quản trị viên.',
 owner_protected:'Không thể thu hồi tài khoản quản trị chính.',
 admin_email_immutable:'Email Google gắn với danh tính đăng nhập. Hãy thêm email mới rồi thu hồi email cũ.',
 personal_exists:'Hồ sơ đã có mã. Hãy chọn Đổi mã nếu cần.',
 personal_not_active:'Hồ sơ không có mã đang hoạt động.',
 code_vault_not_configured:'Kho lưu mã chưa được cấu hình.',
 personal_manage_code:'Thiết bị đã gắn với một hồ sơ mã. Tải lại cây và mở hồ sơ có mã.',
 legacy_role_required:'Chọn quyền hiện trường và bấm Lưu hồ sơ trước khi cấp mã riêng.',
 role_invalid_member:'Quyền trên hồ sơ và thiết bị chưa khớp. Tải lại danh sách để kiểm tra.',
 project_forbidden:'Công trình đang khóa hoặc quyền đã thay đổi.',
 personal_limit:'Danh sách đã đạt giới hạn lưu trữ.',
 invalid_account_type:'Hãy kiểm tra cấp, vai trò và loại tài khoản.',
 bulk_name_conflict:'Tên hoặc đơn vị trùng danh mục. Hãy dùng đúng tên hiện có.',
 not_found:'Hồ sơ đã không còn hoạt động.',
};

export function mountPersonnelTree({root,request,isCurrent,selectedProject,describeError}){
 const by=id=>root.querySelector('#'+id);
 const branches=by('personnelBranches'),search=by('personnelSearch'),status=by('personnelStatus');
 const dialog=by('personnelDialog'),body=by('personnelDialogBody'),title=by('personnelDialogTitle'),download=by('personnelDownload');
 let data=null,treeRun=0,modalRun=0,downloadUrl='',refreshing=false;
 const openGroups=new Set(),openProjects=new Set(),projectData=new Map(),pending=new Map();
 const say=message=>{status.textContent=message;};
 const explain=e=>errors[e.message]||describeError?.(e)||e.message||'Không thể thực hiện thao tác.';
 const modalAlive=run=>isCurrent()&&dialog.open&&modalRun===run;
 const valid=(data,stamp)=>treeRun===stamp&&isCurrent()&&data!==null;
 const revokeDownload=()=>{if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl='';download.hidden=true;download.removeAttribute('href');};
 const operation=(run,onError,fn)=>async(event)=>{
  const button=event?.currentTarget;
  if(!modalAlive(run)||button?.disabled)return;
  if(button)button.disabled=true;
  try{await fn();}catch(err){if(modalAlive(run))onError.textContent=explain(err);}
  finally{if(button&&button.isConnected)button.disabled=false;}
 };
 function close(){
  modalRun++;body.replaceChildren();title.textContent='';
  if(dialog.open)dialog.close();
 }
 by('personnelDialogClose').onclick=close;
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',()=>{if(!dialog.open){modalRun++;body.replaceChildren();}});
 function clear(){
  clearTimeout(searchTimer);++treeRun;refreshing=false;data=null;projectData.clear();pending.clear();openGroups.clear();openProjects.clear();
  close();revokeDownload();branches.replaceChildren();say('');search.value='';
 }
 function openModal(heading){
  modalRun++;const run=modalRun;
  title.textContent=heading;body.replaceChildren();
  if(!dialog.open)dialog.showModal();
  return run;
 }
 async function readProject(id){
  if(projectData.has(id))return projectData.get(id);
  if(pending.has(id))return pending.get(id);
  const stamp=treeRun;
  const load=request('personnelProject',{projectId:id}).then(r=>{
   if(!valid(data,stamp))return null;
   projectData.set(id,r);return r;
  }).finally(()=>{if(pending.get(id)===load)pending.delete(id);});
  pending.set(id,load);return load;
 }
 async function load({keep=false}={}){
  if(refreshing||!isCurrent())return;
  const stamp=++treeRun;refreshing=true;pending.clear();
  if(!keep)projectData.clear();
  say('Đang tải cây nhân sự…');
  try{
   const next=await request('personnelOverview');
   if(!isCurrent()||stamp!==treeRun)return;
   data=next;
   if(!Array.isArray(data.projects)||!Array.isArray(data.admin)||!Array.isArray(data.company))throw Error('Không nhận được danh sách hợp lệ.');
   data.projects.sort((a,b)=>a.name.localeCompare(b.name,'vi'));
   say(data.projects.length+' công trình · '+data.company.length+' quản lý công ty');
   render();
  }catch(error){if(isCurrent()&&stamp===treeRun)say(explain(error));}
  finally{if(stamp===treeRun)refreshing=false;}
 }
 by('personnelRefresh').onclick=()=>{void load();};
 const query=()=>fold(search.value);
 const matches=(row,q)=>!q||fold([row.name,row.title,row.projectName,row.contractor,row.email,row.category].join(' ')).includes(q);
 function memberRow(row){
  const label=el('span',row.name,'personnel-name'),detail=el('small',[row.title,row.contractor].filter(Boolean).join(' · '));
  const codeLabel=row.owner?'Quản trị chính':row.source==='member'?row.status:row.codeStatus==='active'?(row.devices?'Có mã · '+row.devices+'/3 thiết bị':'Có mã · chưa dùng'):statusLabels[row.codeStatus];
  const button=btn('',()=>edit(row.group,row),'personnel-person');
  button.append(label,detail,el('span',codeLabel||'','personnel-badge'),el('span','›','personnel-chevron'));
  return button;
 }
 function projectBranch(group,p,q){
  const cache=projectData.get(p.id),key=group+'/'+p.id;
  const d=el('details',undefined,'personnel-project'),title=el('summary',p.name),area=el('div',undefined,'personnel-project-body');
  const count=cache?.rows.filter(r=>r.group===group).length;
  if(count!==undefined)title.append(el('span',String(count),'personnel-count'));
  d.append(title,area);
  d.open=openProjects.has(key)||(!!q&&!!cache);
  const populate=async()=>{
   if(!d.open)return;
   area.replaceChildren(el('small','Đang tải hồ sơ…'));
   let r;
   try{r=await readProject(p.id);}catch(error){if(d.isConnected&&d.open)area.replaceChildren(el('p',explain(error)),btn('Thử lại',()=>{void populate();}));return;}
   if(!r||!d.isConnected||!d.open)return;
   const rows=r.rows.filter(x=>x.group===group&&matches(x,q)).sort((a,b)=>a.name.localeCompare(b.name,'vi'));
   if(!title.querySelector('.personnel-count'))title.append(el('span',String(r.rows.filter(x=>x.group===group).length),'personnel-count'));
   area.replaceChildren(btn('+ Thêm thành viên',()=>edit(group,null,p.id),'personnel-add'));
   if(!rows.length)area.append(el('p',q?'Không có hồ sơ khớp.':'Chưa có hồ sơ trong nhóm.','muted'));
   for(const row of rows)area.append(memberRow(row));
   if(!q&&group==='contractor'){
    const assigned=new Set(r.rows.filter(x=>x.group==='contractor').map(x=>fold(x.contractor)));
    const unassigned=r.directory.contractors.filter(x=>!assigned.has(fold(x)));
    if(unassigned.length){
     const noCode=el('details',undefined,'personnel-unassigned');
     noCode.append(el('summary','Đơn vị chưa có người liên hệ · '+unassigned.length));
     for(const contractor of unassigned)noCode.append(btn(contractor+' · Thêm người',()=>edit(group,null,p.id,contractor),'personnel-add'));
     area.append(noCode);
    }
   }
  };
  // Summary activation records user intent; detached nodes cannot erase the next view's state.
  d.addEventListener('toggle',()=>{
   if(!d.isConnected)return;
   if(d.open){openProjects.add(key);void populate();}
   else openProjects.delete(key);
  });
  if(d.open)queueMicrotask(()=>{if(d.isConnected&&!area.firstChild)void populate();});
  return d;
 }
 function render(){
  if(!data)return;
  const q=query();
  branches.replaceChildren();
  for(const [index,group] of groups.entries()){
   const items=data[group]||[],isProject=projectGroup(group);
   const d=el('details',undefined,'personnel-branch');d.dataset.group=group;
   const summary=el('summary'),count=isProject?data.projects.length+' công trình':String(items.length);
   summary.append(el('span',String(index+1),'personnel-number'),el('strong',groupLabels[group]),el('span',count,'personnel-count'));
   const children=el('div',undefined,'personnel-children');d.append(summary,children);
   d.open=openGroups.has(group)||!!q;
   function fill(){
    if(!d.open)return;
    const canAdd=group!=='admin'||data.owner;
    children.replaceChildren();
    if(canAdd)children.append(btn('+ Thêm thành viên',()=>edit(group,null,selectedProject()),'personnel-add'));
    if(isProject){
     if(!data.projects.length)children.append(el('p','Chưa có công trình.','muted'));
     for(const p of data.projects){
      const cached=projectData.get(p.id);
      if(q&&cached&&!fold(p.name).includes(q)&&!cached.rows.some(row=>row.group===group&&matches(row,q)))continue;
      children.append(projectBranch(group,p,q));
     }
    }else{
     const shown=items.filter(row=>matches(row,q)).sort((a,b)=>Number(!!b.owner)-Number(!!a.owner)||a.name.localeCompare(b.name,'vi'));
     for(const row of shown)children.append(memberRow(row));
     if(!shown.length)children.append(el('p',q?'Không có hồ sơ khớp.':'Chưa có thành viên.','muted'));
    }
   }
   d.addEventListener('toggle',()=>{
    if(!d.isConnected)return;
    if(d.open){openGroups.add(group);if(!children.firstChild)fill();}
    else openGroups.delete(group);
   });
   branches.append(d);
   if(d.open)fill();
  }
 }
 async function searchAll(q){
  if(!data||!q)return;
  const stamp=treeRun,projects=[...data.projects];let failed=0;
  const limit=4;
  for(let i=0;i<projects.length&&valid(data,stamp)&&query()===q;i+=limit){
   const results=await Promise.allSettled(projects.slice(i,i+limit).map(p=>readProject(p.id)));
   failed+=results.filter(r=>r.status==='rejected').length;
  }
  if(valid(data,stamp)&&query()===q){
   say(failed?'Đã tìm trong danh sách tải được. '+failed+' công trình chưa tải được.':'Đã tìm trong '+projects.length+' công trình và danh sách toàn công ty.');
   render();
  }
 }
 let searchTimer=0;
 search.oninput=()=>{
  clearTimeout(searchTimer);render();
  const q=query();if(!q)return;
  searchTimer=setTimeout(()=>{if(isCurrent())void searchAll(q);},240);
 };

 async function refreshAfter(group,...ids){
  for(const id of ids)if(id){projectData.delete(id);openGroups.add(group);openProjects.add(group+'/'+id);}
  await load({keep:true});
 }
 function controls(group,row,projectId,contractor=''){
  const form=el('form',undefined,'personnel-form');
  const name=el('input'),job=el('input'),category=el('input'),email=el('input'),unit=el('input'),pdf=el('input'),role=el('select'),project=el('select');
  for(const x of [name,job,category,unit])x.maxLength=100;
  name.required=true;job.required=group==='admin'||group==='company';email.type='email';email.maxLength=254;email.required=group==='admin';
  unit.required=group==='contractor';pdf.type='checkbox';
  name.value=row?.name||'';job.value=row?.title||'';category.value=row?.category||'';email.value=row?.email||'';
  unit.value=row?.contractor||contractor;pdf.checked=row?.fullDrawings===true;
  form.append(input('Họ và tên',name),input('Chức vụ',job));
  if(group==='admin'){email.readOnly=!!row;form.append(input('Email Google',email));}
  else form.append(input('Phòng ban / nhóm',category));
  if(projectGroup(group)){
   project.append(option('Chọn công trình',''),...data.projects.map(p=>option(p.name,p.id)));
   project.value=row?.projectId||projectId||'';project.required=true;project.disabled=!!row;form.append(input('Công trình',project));
   if(group==='field'){
    const allowed=Object.entries(roleLabels).filter(([r])=>r!=='legacy'||row?.role==='legacy');
    role.append(...allowed.map(([key,value])=>option(value,key)));role.value=row?.role||'engineer';
    form.append(input('Quyền hiện trường',role));
   }else {
    const unitLabel=input('Đơn vị thầu phụ',unit);form.append(unitLabel,input('Cho xem toàn bộ PDF của công trình',pdf));
    if(row?.source==='member'){unit.readOnly=true;pdf.disabled=true;}
   }
  }
  const save=el('button','Lưu hồ sơ','personnel-primary');save.type='submit';form.append(save);
  return {form,save,payload:()=>({
   group,...(row?{id:row.id,source:row.source,revision:row.revision}:{}),
   name:name.value.trim(),title:job.value.trim(),category:category.value.trim(),
   ...(group==='admin'?{email:email.value.trim()}:{}),
   ...(projectGroup(group)?{projectId:project.value,role:group==='field'?role.value:'contractor',contractor:group==='contractor'?unit.value.trim():'',fullDrawings:group==='contractor'&&pdf.checked}:{}),
  })};
 }
 function displayCode(slot,value,group,run){
  slot.replaceChildren();
  if(!value?.code){slot.textContent=value?.status==='not_saved'?'Mã cũ chưa có bản có thể xem lại. Chọn Đổi mã để tạo mã mới có thể sao chép.':'Không có mã đang lưu. Có thể cấp hoặc đổi mã trong hồ sơ.';return;}
  const code=el('input'),link=el('input');code.value=value.code;link.value=location.origin+(group==='contractor'?'/contractor.html':'/internal.html')+'#join='+encodeURIComponent(value.code);
  code.readOnly=link.readOnly=true;
  code.autocomplete=link.autocomplete='off';
  const copy=value=>async()=>{if(!modalAlive(run))return;try{await navigator.clipboard.writeText(value);}catch{const el=value===code.value?code:link;el.select();document.execCommand('copy');}};
  slot.append(input('Mã đăng nhập',code),btn('Sao chép mã',copy(code.value)),input('Liên kết đăng nhập',link),btn('Sao chép liên kết',copy(link.value)));
 }
 function edit(group,row=null,projectId='',contractor='',issued=null){
  if(!data||!isCurrent())return;
  if(group==='admin'&&!data.owner&&!row)return;
  const run=openModal(row?row.name:'Thêm '+groupLabels[group].toLowerCase());
  const feedback=el('p','','personnel-feedback');feedback.setAttribute('role','status');
  const {form,save,payload}=controls(group,row,projectId,contractor);
  const adminLocked=group==='admin'&&!data.owner;
  if(adminLocked)for(const control of form.elements)control.disabled=true;
  let saving=false;
  form.onsubmit=async event=>{
   event.preventDefault();if(!modalAlive(run)||saving||adminLocked)return;
   const submitted=payload();saving=true;save.disabled=true;
   try{
    if(group==='admin'&&!row&&!confirm('Cấp quyền quản trị cho email Google '+submitted.email+'?'))return;
    if(row&&group==='contractor'&&submitted.contractor!==row.contractor&&!confirm('Đổi phạm vi nhà thầu sang '+submitted.contractor+'? Quyền xem lỗi của tài khoản sẽ thay đổi.'))return;
    if(row&&group==='contractor'&&!row.fullDrawings&&submitted.fullDrawings&&!confirm('Cho nhà thầu xem toàn bộ bản vẽ của công trình?'))return;
    if(row&&group==='field'&&row.role!==submitted.role&&!confirm('Đổi quyền hiện trường của '+row.name+' thành '+roleLabels[submitted.role]+'?'))return;
    await request('personnelSave',submitted);
    if(!modalAlive(run))return;
    close();await refreshAfter(group,submitted.projectId);say('Đã lưu hồ sơ '+submitted.name+'.');
   }catch(error){if(modalAlive(run))feedback.textContent=explain(error);}
   finally{saving=false;if(save.isConnected&&!adminLocked)save.disabled=false;}
  };
  body.append(form);
  if(group==='admin')body.append(el('p',row?.owner?'Tài khoản quản trị chính. Đăng nhập bằng Google, không cấp mã riêng.':adminLocked?'Chỉ quản trị chính có quyền thay đổi danh sách quản trị.':'Đăng nhập bằng email Google đã xác minh. Nhóm Quản trị không sử dụng mã riêng.','muted'));
  if(!row){body.append(feedback);return;}
  const actions=el('div',undefined,'personnel-actions'),output=el('div',undefined,'personnel-code');
  const direct=row.source==='member'&&row.direct===true;
  const hasProfile=row.source==='company'||row.source==='project';
  if(hasProfile||direct){
   let status=direct?'none':row.codeStatus,busy=false;
   const action=(kind,ask=false)=>operation(run,feedback,async()=>{
    if(busy)return;
    if(direct){
     const submitted=payload();
     if(['name','title','category','role'].some(k=>submitted[k]!==row[k])||row.role==='legacy'){
      feedback.textContent='Lưu thông tin và quyền hiện trường trước khi cấp mã riêng.';return;
     }
     const scope=group==='contractor'&&row.fullDrawings?' Mã cho phép xem toàn bộ bản vẽ của công trình.':'';
     if(!confirm('Cấp mã riêng cho '+row.name+' và gắn vào hồ sơ thiết bị hiện có?'+scope))return;
    }
    if(!direct&&kind==='issue'&&group==='contractor'&&row.fullDrawings&&!confirm('Mã này cho phép xem toàn bộ bản vẽ của công trình. Tiếp tục cấp mã?'))return;
    if(ask&&!confirm((kind==='revoke'?'Thu hồi mã và quyền của ':'Đổi mã và ngắt quyền của thiết bị dùng mã cũ của ')+row.name+'? Hãy đồng bộ hết dữ liệu trước.'))return;
    busy=true;feedback.textContent='Đang xử lý…';
    try{
     const result=await request('personnelCode',{group,source:row.source,id:row.id,projectId:row.projectId,revision:row.revision,action:kind});
     if(!modalAlive(run))return;
     if(direct&&result.row?.source==='project'){
      edit(group,result.row,'','',result);
      await refreshAfter(group,row.projectId);
      return;
     }
     if(kind==='revoke'){status='none';output.replaceChildren();feedback.textContent='Đã thu hồi mã.';}
     else {displayCode(output,result,group,run);feedback.textContent=kind==='view'?'':'Đã tạo mã mới.';if(kind!=='view')status='active';}
     if(kind==='view')return;
     updateCodeButtons();await refreshAfter(group,row.projectId);
     if(modalAlive(run)){
      const fresh=row.source==='company'?data.company:(await readProject(row.projectId))?.rows;
      const updated=fresh?.find(x=>x.id===row.id&&x.source===row.source);
      if(updated)Object.assign(row,updated);
     }
    }finally{busy=false;}
   });
   const issue=btn('',null,'personnel-primary'),view=btn('Xem / sao chép mã',action('view')),revoke=btn('Thu hồi mã',action('revoke',true));
   function updateCodeButtons(){
    const issued=status!=='none';issue.textContent=issued?'Đổi mã':'Cấp mã';issue.onclick=action(issued?'rotate':'issue',issued);
    view.hidden=status!=='active';revoke.hidden=!issued;
   }
   updateCodeButtons();actions.append(issue,view,revoke);
   if(direct)body.append(el('p','Cấp mã riêng ngay trên hồ sơ này để có thể xem, đổi và thu hồi mã. Thiết bị đang có quyền được giữ trong hồ sơ.','muted'));
   if(row.personId){
    body.append(el('p','Các nút mã ở trên quản lý mã riêng của công trình này.','muted'));
    if(data.multiProjectPilot)body.append(makeSharedControls(row,run));
    else body.append(el('p','Mã nhiều công trình chưa bật trong môi trường này.','muted'));
   }
  }else if(row.source==='member')body.append(el('p','Hãy mở hồ sơ mã đã liên kết để quản lý mã của thiết bị này.','muted'));
  if((hasProfile||direct)&&group!=='admin')actions.append(btn('Chuyển nhóm',()=>move(row)));
  if(!row.owner&&!adminLocked)actions.append(btn(group==='admin'?'Thu hồi quyền':'Bỏ thành viên',operation(run,feedback,async()=>{
   if(!confirm('Bỏ '+row.name+' khỏi danh sách đang hoạt động và thu hồi quyền liên quan? Lịch sử công việc vẫn được giữ.'))return;
   await request('personnelRemove',{group,source:row.source,id:row.id,projectId:row.projectId,revision:row.revision});
   if(!modalAlive(run))return;close();await refreshAfter(group,row.projectId);say('Đã bỏ thành viên '+row.name+'.');
  }),'personnel-danger'));
  body.append(actions,output,feedback);
  if(issued){
   displayCode(output,issued,group,run);
   feedback.textContent=issued.kept?'Đã cấp mã riêng và giữ quyền của thiết bị hiện tại.':'Đã cấp mã riêng. Thành viên nhập mã mới để kích hoạt thiết bị.';
  }
 }
 function makeSharedControls(row,run){
  const section=el('details',undefined,'personnel-unassigned'),area=el('div',undefined,'personnel-code');
  const status=el('p'),sharedActions=el('div',undefined,'personnel-actions'),output=el('div',undefined,'personnel-code');
  const load=btn('Tải trạng thái mã chung',operation(run,status,async()=>reload()));
  section.append(el('summary','Mã nhiều công trình'),area);area.append(load,status,sharedActions,output);
  let state=null,busy=false;
  const reload=async()=>{
   const result=await request('multiStatus',{personId:row.personId});
   if(!modalAlive(run))return;
   state=result;
   status.textContent=result.projectWarning?'Cần kiểm tra liên kết hồ sơ.':(result.projects?.filter(p=>p.eligible).length||0)+' công trình được liên kết · '+result.deviceCount+'/'+result.maxDevices+' thiết bị.';
   sharedActions.replaceChildren();
   sharedActions.append(btn(result.enabled?'Đổi mã chung':'Cấp mã chung',change('multiIssue',result.enabled,!result.enabled&&!!result.projectWarning)));
   if(result.enabled){
    sharedActions.append(btn('Xem mã chung',operation(run,status,async()=>{
     const code=await request('personnelCode',{group:'field',source:'project',scope:'shared',projectId:row.projectId,id:row.id,action:'view'});
     if(modalAlive(run))displayCode(output,code,'field',run);
    })));
    sharedActions.append(btn('Thu hồi mã chung',change('multiRevoke',true),'personnel-danger'));
   }
  };
  const change=(op,confirmChange,invalid=false)=>operation(run,status,async()=>{
   if(busy||!state||invalid)return;
   if(confirmChange&&!confirm('Thao tác sẽ ngắt quyền của mã chung trên tất cả công trình đang liên kết. Hãy đồng bộ trước khi tiếp tục.'))return;
   busy=true;output.replaceChildren();
   try{
    const result=await request(op,{personId:row.personId,revision:state.revision,...(op==='multiIssue'?{replace:state.enabled}:{})});
    if(!modalAlive(run))return;
    await reload();if(modalAlive(run)&&result.code)displayCode(output,result,'field',run);
   }finally{busy=false;}
  });
  return section;
 }
 function move(row){
  const run=openModal('Chuyển nhóm · '+row.name);
  const to=el('select'),holder=el('div'),feedback=el('p','','personnel-feedback');
  feedback.setAttribute('role','status');
  to.append(...groups.filter(x=>x!==row.group&&x!=='admin').map(x=>option(groupLabels[x],x)));
  const revoke=row.source==='member'?'quyền thiết bị ở công trình cũ':'mã cũ';
  body.append(el('p','Khi chuyển nhóm, '+revoke+' bị thu hồi. Hồ sơ mới cần được cấp mã sau khi chuyển.'),input('Nhóm mới',to),holder,feedback);
  const show=()=>{
   const view=controls(to.value,null,row.projectId||selectedProject());
   const [name,job,category]=view.form.querySelectorAll('input:not([type=checkbox])');name.value=row.name;job.value=row.title;category.value=row.category||'';
   view.save.textContent='Xác nhận chuyển nhóm';holder.replaceChildren(view.form);
   view.form.onsubmit=async event=>{
    event.preventDefault();if(!modalAlive(run)||view.save.disabled||!confirm('Chuyển '+row.name+' sang '+groupLabels[to.value]+' và thu hồi '+revoke+'?'))return;
    view.save.disabled=to.disabled=true;
    try{
     const destination=view.payload();
     await request('personnelMove',{group:row.group,source:row.source,id:row.id,projectId:row.projectId,revision:row.revision,destination});
     if(!modalAlive(run))return;
     close();openGroups.add(destination.group);await refreshAfter(destination.group,row.projectId,destination.projectId);
     say('Đã chuyển '+row.name+' sang '+groupLabels[destination.group]+'. Bấm vào hồ sơ mới để cấp mã.');
    }catch(error){if(modalAlive(run))feedback.textContent=explain(error);}
    finally{view.save.disabled=to.disabled=false;}
   };
  };
  to.onchange=show;show();
 }

 async function allRows(alive){
  const records=[...data.admin,...data.company],projects=data.projects;
  for(let i=0;i<projects.length;i+=4){
   if(!alive())return null;
   const result=await Promise.all(projects.slice(i,i+4).map(p=>readProject(p.id)));
   if(!alive()||result.some(v=>!v))return null;
   for(const item of result)records.push(...item.rows);
  }
  return records;
 }
 function saveDownload(blob,name){
  revokeDownload();downloadUrl=URL.createObjectURL(blob);download.download=name;download.href=downloadUrl;
  download.hidden=false;download.textContent='Tải '+name;download.click();
 }
 by('personnelExport').onclick=async()=>{
  const n=by('personnelExport'),stamp=treeRun;if(!data||n.disabled)return;n.disabled=true;
  const alive=()=>valid(data,stamp);
  try{
   say('Đang tổng hợp hồ sơ các công trình…');
   const records=await allRows(alive);if(!records||!alive())return;
   const blob=await makePersonnelExcel(records);if(!alive())return;
   saveDownload(blob,'SiteCam_Danh_sach_nhan_su.xlsx');say('Đã xuất '+records.length+' hồ sơ, không kèm mã đăng nhập.');
  }catch(err){if(alive())say(explain(err));}finally{n.disabled=false;}
 };
 by('personnelImport').onclick=()=>{
  if(!data)return;
  const run=openModal('Nhập dữ liệu từ Excel'),file=el('input'),preview=el('div'),feedback=el('p','','personnel-feedback');
  file.type='file';file.accept='.xlsx';feedback.setAttribute('role','status');
  let checkRun=0,rows=[],busy=false;
  const apply=btn('Nhập hồ sơ mới',null,'personnel-primary');apply.disabled=true;
  const template=btn('Tải mẫu Excel',operation(run,feedback,async()=>{
   const blob=await makePersonnelExcel([]);if(modalAlive(run))saveDownload(blob,'SiteCam_Mau_nhan_su.xlsx');
  }));
  file.onchange=async()=>{
   if(!modalAlive(run)||busy)return;
   const token=++checkRun,alive=()=>modalAlive(run)&&token===checkRun;
   rows=[];preview.replaceChildren();apply.disabled=true;
   if(!file.files[0])return;
   feedback.textContent='Đang kiểm tra tệp và đối chiếu danh mục…';
   try{
    const raw=await readPersonnelExcel(file.files[0]);if(!alive())return;
    const records=await allRows(alive);if(!records||!alive())return;
    rows=previewPersonnelRows(raw,{overview:data,existing:records});
    for(const row of rows)preview.append(el('p',[row.line+'. '+row.name,groupLabels[row.group],row.project,row.skip?'Bỏ qua · '+row.skip:'Thêm hồ sơ'].filter(Boolean).join(' · ')));
    const count=rows.filter(r=>!r.skip).length;apply.disabled=count===0;
    feedback.textContent=count+' hồ sơ mới · '+(rows.length-count)+' bỏ qua. Chưa cấp mã đăng nhập.';
   }catch(err){if(alive())feedback.textContent=explain(err);}
  };
  apply.onclick=operation(run,feedback,async()=>{
   const action=rows.filter(r=>!r.skip);if(!action.length||busy)return;
   if(!confirm('Thêm '+action.length+' hồ sơ?'+(action.some(r=>r.group==='admin')?' Tệp có quyền quản trị Google. Kiểm tra đúng email trước khi tiếp tục.':'')))return;
   busy=true;file.disabled=true;let count=0;const failures=[];
   try{
    for(const row of action){
     if(!modalAlive(run))break;
     try{await request('personnelSave',row.data);count++;if(row.data.projectId)projectData.delete(row.data.projectId);}
     catch(err){failures.push('Dòng '+row.line+': '+explain(err));}
     if(modalAlive(run))feedback.textContent='Đã thêm '+count+'/'+action.length+' hồ sơ.';
    }
    if(modalAlive(run)){
     rows=[];file.value='';preview.replaceChildren(...failures.map(t=>el('p',t)));
     feedback.textContent='Đã thêm '+count+' · '+failures.length+' chưa nhập. Chưa cấp mã đăng nhập.';
     await load({keep:true});
    }
   }finally{busy=false;file.disabled=false;}
  });
  body.append(el('p','Dùng mẫu có bốn cấp. Tệp tối đa 100 dòng. Hồ sơ đã có sẽ được giữ nguyên; mã đăng nhập cấp riêng sau khi nhập.'),template,input('Chọn tệp .xlsx',file),feedback,preview,apply);
 };
 return {load,clear};
}
