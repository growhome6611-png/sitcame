'use strict';

const c=require('./internal_core.cjs');
const roles=require('./internal_roles.cjs');
const personal=require('./internal_personal_codes.cjs');
const assignment=require('./internal_assignment.cjs');
const {fold}=require('./internal_management.cjs');
const {digest}=require('./internal_code_vault.cjs');
const {expired}=require('./internal_code_policy.cjs');
const {hasSharedIdentity}=require('./internal_multi_access.cjs');

const PAGE=100;
const EDITABLE_ROLES=new Set([...roles.assignable,'legacy','contractor']);
const revision=r=>JSON.stringify([r.updatedAt||'',roles.version(r),r.profileVersion||0]);
function safeText(value,required=false){
 const result=c.text(value,100,required);
 if(/[\x00-\x1f\x7f]/.test(result))c.fail('invalid_text');
 return result;
}

function accountStatus(row,kind,project,now){
 const current=row.generation===(project.generation||0)&&project.locked!==true;
 if(kind==='profile'){
  if(row.enabled!==true)return 'Đã thu hồi mã';
  if(!current)return 'Chưa có quyền hiện tại';
  if(expired(row,now))return 'Mã đã hết hạn';
  return personal.deviceIds(row).length?'Mã đang hoạt động':'Chưa dùng mã riêng trên thiết bị';
 }
 if(row.contractorPortal===true)return current&&row.portalEnabled===true?'Đã cấp quyền nhà thầu':'Đã thu hồi hoặc hết quyền';
 if(row.blocked===true)return 'Đã khóa';
 return current&&row.active===true?'Hoạt động':'Chưa có quyền hiện tại';
}

function entry(doc,kind,project,now){
 const row=doc.data();
 return {
  id:doc.id,kind,name:row.name||'',title:row.title||'',category:row.category||'',
  role:kind==='profile'?row.role:row.contractorPortal===true?'contractor':roles.of(row),
  contractor:kind==='profile'?row.contractor||'':row.contractorName||'',
  fullDrawings:row.fullDrawings===true,
  status:accountStatus(row,kind,project,now),
  profileId:kind==='member'?row.multiInviteId||row.personalId||'':'',
  shared:kind==='member'&&hasSharedIdentity(row),
  ...(kind==='member'?{direct:!row.personalId&&!row.personalHash&&!hasSharedIdentity(row)}:{}),
  blocked:row.blocked===true,removed:row.personnelArchived===true,updatedAt:row.updatedAt||'',joinedAt:row.joinedAt||row.redeemedAt||'',
  revision:revision(row),
 };
}

async function list(pr,project,{kind,cursor},now){
 if(!['member','profile'].includes(kind))c.fail('invalid_member');
 const collection=pr.collection(kind==='member'?'members':'personalInvites');
 let query=collection.orderBy('__name__');
 if(cursor!=null)query=query.startAfter(collection.doc(c.id(cursor)));
 const snap=await query.limit(PAGE+1).get(),docs=snap.docs.slice(0,PAGE);
 return {items:docs.map(doc=>entry(doc,kind,project,now)),next:snap.size>PAGE?docs.at(-1).id:null};
}

function changes(old,b,role,actor,at){
 const name=safeText(b.name,true),title=safeText(b.title||''),category=safeText(b.category||'');
 if(typeof b.revision!=='string'||b.revision!==revision(old))c.fail('stale_member_profile',409);
 if(!EDITABLE_ROLES.has(b.role)||b.role==='legacy'&&role!=='legacy'||(role==='contractor')!==(b.role==='contractor'))c.fail('invalid_account_type',409);
 return {
  name,title,category,updatedAt:at,profileUpdatedBy:actor,
  profileVersion:(Number.isSafeInteger(old.profileVersion)?old.profileVersion:0)+1,
 };
}

function grantPatch(row,patch,role,actor,at){
 const change=role!=='contractor'&&role!=='legacy'&&roles.of(row)!==role;
 return {...patch,...(change?{projectRole:role,roleVersion:roles.version(row)+1,roleUpdatedBy:actor,roleUpdatedAt:at}:{})};
}

function memberRefs(db,pr,id){
 return [pr.collection('members').doc(id),db.collection('sitecamV8Devices').doc(id).collection('projects').doc(pr.id)];
}

async function save({t,db,pr,project,b,at,actor}){
 const id=c.id(b.id);
 if(b.kind==='member'){
  const [member,mirror]=memberRefs(db,pr,id);
  const [ms,ds]=await Promise.all([t.get(member),t.get(mirror)]);
  const old=ms.data(),other=ds.data();
  if(!old||old.personnelArchived===true||old.uid!==id||!other||other.uid!==id||other.id!==pr.id)c.fail('role_invalid_member',409);
  if([old,other].some(r=>r.personalId||hasSharedIdentity(r)))c.fail('personal_manage_code',409);
  if((old.contractorPortal===true)!==(other.contractorPortal===true))c.fail('role_invalid_member',409);
  const patch=changes(old,b,old.contractorPortal===true?'contractor':roles.of(old),actor,at);
  const update=grantPatch(old,patch,b.role,actor,at);
  t.set(member,update,{merge:true});t.set(mirror,update,{merge:true});
  return {ok:true};
 }
 if(b.kind!=='profile')c.fail('invalid_member');
 const invites=pr.collection('personalInvites'),ir=invites.doc(id);
 const linkKey=digest(JSON.stringify([pr.id,id])),linkRef=db.collection('sitecamV8PeopleLinks').doc(linkKey);
 const [is,ls,roster]=await Promise.all([t.get(ir),t.get(linkRef),t.get(invites.limit(301))]);
 const old=is.data(),link=ls.data();
 if(!old||old.personnelArchived===true||old.id!==id||!EDITABLE_ROLES.has(old.role)||old.role==='legacy')c.fail('role_invalid_member',409);
 if(roster.size>300)c.fail('personal_limit',409);
 const patch=changes(old,b,old.role,actor,at);
 const contractorChange=old.role==='contractor'&&b.contractor!==undefined;
 if(contractorChange){
  patch.contractor=safeText(b.contractor,true);
  if(typeof b.fullDrawings!=='boolean')c.fail('invalid_personal_scope');
  patch.fullDrawings=b.fullDrawings;
 }
 if(roster.docs.some(d=>d.id!==id&&d.data().personnelArchived!==true&&personal.slot(d.data())===personal.slot({...old,...patch})))c.fail('member_name_exists',409);
 let credential=null;
 if(link){
  if(link.projectId!==pr.id||link.inviteId!==id||b.role==='contractor')c.fail('multi_project_link_mismatch',409);
  credential=(await t.get(db.collection('sitecamV8MultiCredentials').doc(c.id(link.personId)))).data();
 }
 const personalIds=personal.deviceIds(old).map(c.id),sharedIds=credential?.uids||[];
 if(personalIds.length>personal.MAX_DEVICES||!Array.isArray(sharedIds)||sharedIds.length>personal.MAX_DEVICES)c.fail('personal_used',409);
 const ids=[...new Set([...personalIds,...sharedIds.map(c.id)])];
 const pairs=await Promise.all(ids.map(async uid=>({uid,docs:await Promise.all(memberRefs(db,pr,uid).map(r=>t.get(r)))})));
 const directory=assignment.directoryOf(project);
 let directoryPatch=null;
 if(b.role!=='contractor'&&!directory.engineers.includes(patch.name)){
  const match=directory.engineers.findIndex(n=>fold(n)===fold(patch.name));
  if(match===-1)directory.engineers.push(patch.name);
  else directory.engineers[match]=patch.name;
  directoryPatch=assignment.directoryUpdate(project,{version:directory.version,directory:{engineers:directory.engineers,contractors:directory.contractors}},actor,at);
 }
 if(contractorChange&&!directory.contractors.includes(patch.contractor)){
  if(directory.contractors.some(n=>fold(n)===fold(patch.contractor)))c.fail('bulk_name_conflict',409);
  directoryPatch=assignment.directoryUpdate(project,{version:directory.version,directory:{engineers:directory.engineers,contractors:[...directory.contractors,patch.contractor]}},actor,at);
 }
 // Update only grants that still refer to this exact profile. Never revive revoked access.
 for(const {uid,docs} of pairs){
  const matches=doc=>{
   const row=doc.data();
   if(!row||row.uid!==uid||row.id!==pr.id)return false;
   if(hasSharedIdentity(row))return !!link&&row.multiPersonId===link.personId&&row.multiInviteId===id&&row.multiLinkKey===linkKey;
   return row.personalId===id;
  };
  if(!docs.every(matches))continue;
  const row=docs[0].data();
  if((row.contractorPortal===true)!==(b.role==='contractor'))c.fail('invalid_account_type',409);
  const update=grantPatch(row,contractorChange?{...patch,contractorName:patch.contractor}:patch,b.role,actor,at);
  for(const doc of docs)t.set(doc.ref,update,{merge:true});
 }
 if(directoryPatch)t.set(pr,directoryPatch,{merge:true});
 t.set(ir,{...patch,role:b.role},{merge:true});
 return {ok:true};
}

module.exports={list,save};
