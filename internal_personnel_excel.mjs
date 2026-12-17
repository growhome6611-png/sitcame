import {readSheet,workbook} from './internal_roster_excel.mjs?v=10335';
export const groupLabels={admin:'Quản trị',company:'Quản lý công ty',field:'Quản lý hiện trường',contractor:'Thầu phụ'};
export const roleLabels={manager:'Giám đốc hạng mục',supervisor:'Chỉ huy trưởng',engineer:'Kỹ sư',support:'Nhân sự hỗ trợ',legacy:'Thành viên cũ'};
export const statusLabels={active:'Có mã',none:'Chưa cấp hoặc đã thu hồi',expired:'Mã hết hạn',old_generation:'Cần cấp lại',google:'Đăng nhập Google',legacy:'Thiết bị đã đăng ký'};
export const headers=['Cấp','Họ tên','Chức vụ','Công trình','Email Google','Nhà thầu','Phòng ban / Nhóm','Vai trò hiện trường','Xem toàn bộ PDF','Mã hồ sơ','Tình trạng'];
export const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim();
const keyOf=(v,project='')=>JSON.stringify([v.group,project,v.group==='contractor'?fold(v.contractor):'',v.group==='admin'?fold(v.email):fold(v.name)]);
const findKey=(choices,value)=>Object.keys(choices).find(k=>fold(k)===fold(value)||fold(choices[k])===fold(value));

export function rowsFor(records){
 return records.map(x=>[groupLabels[x.group],x.name||'',x.title||'',x.projectName||'',x.email||'',x.contractor||'',x.category||'',
  x.group==='field'?roleLabels[x.role]||'': '',x.group==='contractor'?(x.fullDrawings?'Có':'Không'):'',x.id||'',
  statusLabels[x.codeStatus]||'']);
}

export function makePersonnelExcel(records){return workbook(headers,rowsFor(records));}
export const readPersonnelExcel=file=>readSheet(file,{headers,columns:headers.length,maxRows:100});
export function previewPersonnelRows(rows,{overview,existing}){
 if(!rows.length)throw Error('Tệp chưa có hồ sơ nào.');
 const used=new Set(),occupied=new Set(existing.map(x=>keyOf(x,x.projectId||'')));
 return rows.map(({line,values:v})=>{
  const [label='',name='',title='',project='',email='',contractor='',category='',position='',pdf='',id='']=v;
  const fail=m=>{throw Error('Dòng '+line+': '+m);};
  const group=findKey(groupLabels,label);
  if(!group||!name)fail('Cần cấp và họ tên.');
  if(id)return {line,group,name,skip:'Dòng xuất từ hồ sơ đang có. Để thêm người mới, xóa Mã hồ sơ và điền thông tin mới.'};
  if([name,title,category,contractor].some(v=>v.length>100||/[\x00-\x1f\x7f]/.test(v)))fail('Thông tin vượt giới hạn 100 ký tự.');
  let projectId='',role='';
  if(group==='field'||group==='contractor'){
   const matches=overview.projects.filter(p=>fold(p.name)===fold(project));
   if(matches.length!==1)fail('Công trình không khớp duy nhất.');
   projectId=matches[0].id;
  }else if(project)fail('Nhóm này dùng ở phạm vi toàn hệ thống. Để trống Công trình.');
  if(group==='field'){
   role=findKey(roleLabels,position)||'';
   if(!role||role==='legacy')fail('Chọn một vai trò hiện trường hợp lệ.');
  }else if(position)fail('Chỉ quản lý hiện trường dùng cột Vai trò hiện trường.');
  if(group==='admin'&&(!overview.owner||!/^\S+@\S+\.\S+$/.test(email)||!title))fail('Quản trị cần chủ hệ thống, email Google và chức vụ.');
  if(group==='company'&&!title)fail('Điền chức vụ quản lý công ty.');
  if(group!=='admin'&&email)fail('Email Google chỉ dùng cho nhóm Quản trị.');
  if((group==='contractor')!==!!contractor)fail('Tên nhà thầu chỉ dùng và bắt buộc ở nhóm Thầu phụ.');
  const pdfValue=fold(pdf);
  if(group==='contractor'?!['','co','khong','1','0','true','false','yes','no'].includes(pdfValue):!!pdf)fail('Xem toàn bộ PDF chỉ dành cho nhóm Thầu phụ.');
  const data={group,name,title,projectId,email,contractor,category,role,fullDrawings:['co','1','true','yes'].includes(pdfValue)};
  const key=keyOf(data,projectId);
  if(used.has(key))fail('Hồ sơ bị lặp trong tệp.');
  used.add(key);
  return {line,group,name,project,data,...(occupied.has(key)?{skip:'Hồ sơ đã có, giữ nguyên.'}:{})};
 });
}
