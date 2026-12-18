'use strict';

const crypto=require('node:crypto');
const c=require('./internal_core.cjs');
const roles=require('./internal_roles.cjs');
const personal=require('./internal_personal_codes.cjs');
const company=require('./internal_company_roles.cjs');
const members=require('./internal_member_directory.cjs');
const assignment=require('./internal_assignment.cjs');
const V=require('./internal_code_vault.cjs');
const K=require('./internal_code_policy.cjs');
const {fold}=require('./internal_management.cjs');
const {collection:admins}=require('./internal_admin_identity.cjs');
const {hasSharedIdentity}=require('./internal_multi_access.cjs');

const companyRows=db=>db.collection('sitecamV8CompanyProfiles');
const profiles=pr=>pr.collection('personalInvites');
const links=db=>db.collection('sitecamV8PeopleLinks');
const memberRefs=(db,pr,id)=>[pr.collection('members').doc(id),db.collection('sitecamV8Devices').doc(id).collection('projects').doc(pr.id)];
const rev=r=>JSON.stringify([r.updatedAt||'',r.profileVersion||0]);
const projectRev=r=>JSON.stringify([r.updatedAt||'',roles.version(r),r.profileVersion||0]);
const text=(v,required=false)=>{
 const s=c.text(v??'',100,required);
 if(/[\x00-\x1f\x7f]/.test(s))c.fail('invalid_text');
 return s;
};
const uid=()=>crypto.randomBytes(16).toString('hex');
const nameKey=s=>fold(String(s??'')).replace(/\s+/g,' ');
const groupFor=role=>role==='contractor'?'contractor':'field';

function current(row,expected){
 if(!row||row.personnelArchived===true)c.fail('not_found',404);
 if(typeof expected!=='string'||expected!==rev(row))c.fail('stale_member_profile',409);
}
function ownerOnly(owner){if(owner!==true)c.fail('owner_required',403);}
function safeProject(row){if(!row||row.archived===true)c.fail('not_found',404);return row;}
function codeStatus(row,now,valid=true){
 if(row.enabled!==true)return 'none';
 if(!valid)return 'old_generation';
 return K.expired(row,now)?'expired':'active';
}
function summary(row,group,source,now,project=null){
 return {
  id:row.id,group,source,name:row.name||'',title:row.title||'',category:row.category||row.department||'',
  ...(source==='admin'?{email:row.email,owner:row.owner===true}:{}),
  ...(project?{projectId:project.id,projectName:project.name,role:row.role,contractor:row.contractor||'',fullDrawings:row.fullDrawings===true}:{}),
  revision:source==='project'?projectRev(row):rev(row),codeStatus:source==='admin'?'google':codeStatus(row,now,!project||row.generation===(project.generation||0)),
  devices:source==='project'?personal.deviceIds(row).length:Array.isArray(row.uids)?row.uids.length:0,
 };
}

async function overview({db,projects,ownerEmail,owner,multiProjectPilot,now}){
 const [as,cs,ps]=await Promise.all([admins(db).limit(101).get(),companyRows(db).limit(301).get(),projects.limit(301).get()]);
 if(as.size>100||cs.size>300||ps.size>300)c.fail('personal_limit',409);
 const adminRows=as.docs.map(d=>({...d.data(),id:d.id})).filter(r=>r.active===true&&r.email===r.id&&r.id!==ownerEmail);
 const root=as.docs.find(d=>d.id===ownerEmail)?.data();
 const admin={...root,owner:true,id:ownerEmail,email:ownerEmail,name:root?.name||'Quản trị chính',title:root?.title||'Quản trị hệ thống'};
 return {owner,multiProjectPilot,admin:[summary(admin,'admin','admin',now),...adminRows.map(r=>summary(r,'admin','admin',now))],
  company:cs.docs.map(d=>({...d.data(),id:d.id})).filter(r=>r.personnelArchived!==true).map(r=>summary(r,'company','company',now)),
  projects:ps.docs.filter(d=>d.data().archived!==true).map(d=>({id:d.id,name:d.data().name,locked:d.data().locked===true}))};
}
async function projectTree({db,projects,b,now}){
 const pr=projects.doc(c.id(b.projectId));
 const [p,ps,ls]=await Promise.all([pr.get(),profiles(pr).limit(301).get(),links(db).where('projectId','==',pr.id).limit(301).get()]);
 const project={...safeProject(p.data()),id:pr.id};
 if(ps.size>300||ls.size>300)c.fail('personal_limit',409);
 const connected=new Map(ls.docs.map(d=>[d.data().inviteId,d.data().personId]));
 const allProfiles=ps.docs.map(d=>({...d.data(),id:d.id}));
 const visibleProfiles=allProfiles.filter(r=>r.personnelArchived!==true);
 const result=visibleProfiles.map(r=>({...summary(r,groupFor(r.role),'project',now,project),...(connected.has(r.id)?{personId:connected.get(r.id)}:{})}));
 const matched=new Map(result.map(r=>[r.id,r]));
 let cursor=null,loaded=0;
 do{
  const page=await members.list(pr,project,{kind:'member',cursor},now);
  for(const m of page.items){
   if(++loaded>2000)c.fail('personal_limit',409);
   if(m.removed)continue;
   if(m.profileId&&matched.has(m.profileId)){const row=matched.get(m.profileId);row.linkedDevices=(row.linkedDevices||0)+1;continue;}
   if(m.profileId&&allProfiles.some(x=>x.id===m.profileId))continue;
   result.push({...m,group:groupFor(m.role),source:'member',projectId:pr.id,projectName:project.name,codeStatus:'legacy'});
  }
  cursor=page.next;
 }while(cursor);
 const directory=assignment.directoryOf(project);
 return {rows:result,directory:{engineers:directory.engineers,contractors:directory.contractors}};
}
function draftFor(group,b){
 const name=text(b.name,true),title=text(b.title),category=text(b.category);
 if(group==='company')return {name,title:text(b.title,true),department:category};
 if(!['field','contractor'].includes(group))c.fail('invalid_account_type');
 const role=group==='contractor'?'contractor':b.role;
 if(group==='field'&&!roles.assignable.includes(role))c.fail('invalid_project_role');
 if(group==='contractor'&&typeof b.fullDrawings!=='boolean')c.fail('invalid_personal_scope');
 return {name,title,category,role,contractor:group==='contractor'?text(b.contractor,true):'',
  fullDrawings:group==='contractor'&&b.fullDrawings===true};
}
function seedDirectory(proj,profile,actor,at){
 const existing=assignment.directoryOf(proj),vendor=profile.role==='contractor',kind=vendor?'contractors':'engineers',name=vendor?profile.contractor:profile.name;
 if(existing[kind].includes(name))return null;
 if(existing[kind].some(x=>nameKey(x)===nameKey(name)))c.fail('bulk_name_conflict',409);
 return assignment.directoryUpdate(proj,{version:existing.version,directory:{
  contractors:vendor?[...existing.contractors,name]:existing.contractors,
  engineers:vendor?existing.engineers:[...existing.engineers,name],
 }},actor,at);
}
async function createProfile(t,{db,projects,actor,at},group,projectId,v){
 if(group==='company'){
  const col=companyRows(db),s=await t.get(col.limit(301));
  if(s.size>=300)c.fail('personal_limit',409);
  if(s.docs.some(d=>d.data().personnelArchived!==true&&nameKey(d.data().name)===nameKey(v.name)))c.fail('member_name_exists',409);
  const id=uid(),row={...v,id,enabled:false,uids:[],updatedAt:at,updatedBy:actor};
  return {id,write:()=>t.create(col.doc(id),row)};
 }
 const pr=projects.doc(c.id(projectId)),col=profiles(pr);
 const [p,s]=await Promise.all([t.get(pr),t.get(col.limit(301))]),project=safeProject(p.data());
 if(s.size>=300)c.fail('personal_limit',409);
 if(s.docs.some(d=>d.data().personnelArchived!==true&&personal.slot(d.data())===personal.slot(v)))c.fail('member_name_exists',409);
 const directory=seedDirectory(project,v,actor,at),id=uid();
 const row={...v,id,enabled:false,uids:[],generation:project.generation||0,permanent:true,expiresAt:0,updatedAt:at,updatedBy:actor};
 return {id,write:()=>{if(directory)t.set(pr,directory,{merge:true});t.create(col.doc(id),row);}};
}
async function saveAdmin(ctx){
 const {b,db,owner,ownerEmail,actor,at}=ctx;
 ownerOnly(owner);
 const email=c.email(b.email),id=b.id?c.email(b.id):email;
 if(id!==email)c.fail('admin_email_immutable',409);
 const ref=admins(db).doc(id),name=text(b.name,true),title=text(b.title,true);
 return db.runTransaction(async t=>{
  const row=(await t.get(ref)).data();
  if(b.id){if(row)current(row,b.revision);else if(id!==ownerEmail||b.revision!==rev({}))c.fail('stale_member_profile',409);}
  else{
   if(id===ownerEmail||row?.active===true)c.fail('member_name_exists',409);
   const snap=await t.get(admins(db).limit(101));if(!row&&snap.size>=100)c.fail('personal_limit',409);
  }
  t.set(ref,{email,active:true,name,title,updatedAt:at,updatedBy:actor,profileVersion:(row?.profileVersion||0)+1},{merge:true});
  return {id};
 });
}
async function updateCompany(t,{b,db,actor,at},v){
 const id=c.id(b.id),col=companyRows(db),ref=col.doc(id);
 const [snap,all]=await Promise.all([t.get(ref),t.get(col.limit(301))]),old=snap.data();
 current(old,b.revision);
 if(all.size>300)c.fail('personal_limit',409);
 if(all.docs.some(d=>d.id!==id&&d.data().personnelArchived!==true&&nameKey(d.data().name)===nameKey(v.name)))c.fail('member_name_exists',409);
 const devices=await Promise.all(deviceRefs(db,old).map(ref=>t.get(ref)));
 const fields={...v,updatedAt:at,updatedBy:actor,profileVersion:(old.profileVersion||0)+1};
 for(const d of devices)if(d.data()?.profileId===id)t.set(d.ref,fields,{merge:true});
 t.set(ref,fields,{merge:true});
 return {id};
}
function deviceRefs(db,row){
 const uids=row.uids||[];
 if(!Array.isArray(uids)||uids.length>3)c.fail('personal_used',409);
 return uids.map(id=>company.grants(db).doc(c.id(id)));
}
async function save(ctx){
 const {b,db,projects,actor,at}=ctx;
 if(b.group==='admin')return saveAdmin(ctx);
 if(!['field','contractor','company'].includes(b.group))c.fail('invalid_account_type');
 if(b.id&&b.source==='member'){
  return db.runTransaction(async t=>{
   const pr=projects.doc(c.id(b.projectId)),project=safeProject((await t.get(pr)).data());
   return members.save({t,db,pr,project,b:{...b,kind:'member'},actor,at});
  });
 }
 const v=draftFor(b.group,b);
 return db.runTransaction(async t=>{
  if(!b.id){const added=await createProfile(t,ctx,b.group,b.projectId,v);added.write();return {id:added.id};}
  if(b.group==='company')return updateCompany(t,ctx,v);
  const pr=projects.doc(c.id(b.projectId)),project=safeProject((await t.get(pr)).data());
  // The member directory validates the revision and the permitted role transition.
  return members.save({t,db,pr,project,b:{...b,...v,kind:'profile'},actor,at});
 });
}

async function directMember(t,db,pr,b){
 const id=c.id(b.id),pair=await Promise.all(memberRefs(db,pr,id).map(ref=>t.get(ref)));
 const [old,mirror]=pair.map(d=>d.data());
 if([old,mirror].some(r=>!r||r.uid!==id||r.id!==pr.id||r.personnelArchived===true))c.fail('role_invalid_member',409);
 if([old,mirror].some(r=>r.personalId||r.personalHash||hasSharedIdentity(r)))c.fail('personal_manage_code',409);
 const vendor=old.contractorPortal===true,role=vendor?'contractor':roles.of(old);
 if(groupFor(role)!==b.group||(mirror.contractorPortal===true)!==vendor)c.fail('invalid_account_type',409);
 if(projectRev(old)!==b.revision)c.fail('stale_member_profile',409);
 return {id,old,mirror,pair,role};
}

async function issueDirectMember({b,db,projects,actor,at,now}){
 const pr=projects.doc(c.id(b.projectId)),col=profiles(pr);
 return db.runTransaction(async t=>{
  const project={...safeProject((await t.get(pr)).data()),id:pr.id};
  if(project.locked===true)c.fail('project_forbidden',403);
  const {id,old,mirror,pair,role}=await directMember(t,db,pr,b);
  if(role==='legacy')c.fail('legacy_role_required',409);
  const [existing,companyGrant,multiDevice]=await Promise.all([
   t.get(col.limit(301)),t.get(company.grants(db).doc(id)),t.get(db.collection('sitecamV8MultiDevices').doc(id)),
  ]);
  if(companyGrant.exists||multiDevice.exists)c.fail('personal_manage_code',409);
  if(existing.size>=300)c.fail('personal_limit',409);
  const vendor=role==='contractor';
  const fields=draftFor(b.group,{name:old.name,title:old.title,category:old.category,role,contractor:old.contractorName,fullDrawings:old.fullDrawings===true});
  const records=existing.docs.map(d=>d.data()).filter(row=>row.personnelArchived!==true);
  if(records.some(row=>personal.deviceIds(row).includes(id)))c.fail('personal_manage_code',409);
  if(records.some(row=>personal.slot(row)===personal.slot(fields)))c.fail('member_name_exists',409);
  const directory=seedDirectory(project,fields,actor,at);
  const info=personal.profile({...project,...directory},fields);

  // Existing device access is carried forward only when both records already grant it.
  const generation=project.generation||0;
  const live=r=>r.generation===generation&&(vendor
   ?r.active===false&&r.blocked===true&&r.portalEnabled===true&&r.contractorName===fields.contractor
   :r.active===true&&r.blocked!==true);
  const kept=live(old);
  if(kept&&(!live(mirror)||(vendor?(mirror.fullDrawings===true)!==fields.fullDrawings:roles.of(mirror)!==role)))c.fail('role_invalid_member',409);
  const nextId=uid(),issued=K.issue(vendor?'NT':'ST',{},now),hash=V.digest(issued.code);
  const row={...info,id:nextId,enabled:true,alias:issued.alias,permanent:issued.permanent,expiresAt:issued.expiresAt,
   hash,vault:V.seal(issued.code,'project:'+pr.id,nextId,true),uids:kept?[id]:[],generation,updatedAt:at,updatedBy:actor};
  if(directory)t.set(pr,directory,{merge:true});
  t.create(col.doc(nextId),row);
  t.create(db.collection('sitecamV8PersonalCodes').doc(hash),{projectId:pr.id,inviteId:nextId});
  // Use the original Firebase UID and leave all grant flags, roles and pin history intact.
  for(const doc of pair)t.set(doc.ref,{personalId:nextId,personalHash:hash,updatedAt:at,profileUpdatedBy:actor},{merge:true});
  return {code:issued.code,kept,row:summary(row,b.group,'project',now,project)};
 });
}

async function revokeProfile(t,{db,projects,actor,at},b){
 const id=c.id(b.id);
 if(b.group==='company'){
  const ref=companyRows(db).doc(id),old=(await t.get(ref)).data();
  current(old,b.revision);
  const devices=await Promise.all(deviceRefs(db,old).map(ref=>t.get(ref)));
  return {old,write:()=>{
   if(old.hash)t.delete(db.collection('sitecamV8CompanyCodes').doc(c.id(old.hash)));
   for(const d of devices)if(d.data()?.profileId===id)t.set(d.ref,{active:false,updatedAt:at},{merge:true});
   t.set(ref,{enabled:false,vault:null,personnelArchived:true,updatedAt:at,updatedBy:actor},{merge:true});
  }};
 }
 const pr=projects.doc(c.id(b.projectId)),project=safeProject((await t.get(pr)).data());
 const memberPatch={active:false,blocked:true,portalEnabled:false,personnelArchived:true,updatedAt:at,updatedBy:actor};
 if(b.source==='member'){
  const {old,pair}=await directMember(t,db,pr,b);
  return {old,write:()=>{for(const d of pair)t.set(d.ref,memberPatch,{merge:true});}};
 }
 const ref=profiles(pr).doc(id),key=V.digest(JSON.stringify([pr.id,id])),link=links(db).doc(key);
 const [snap,binding]=await Promise.all([t.get(ref),t.get(link)]),old=snap.data(),linked=binding.data();
 if(!old||old.personnelArchived===true||projectRev(old)!==b.revision)c.fail('stale_member_profile',409);
 if(groupFor(old.role)!==b.group)c.fail('invalid_account_type',409);
 const personalIds=personal.deviceIds(old);
 if(personalIds.length>3)c.fail('personal_used',409);
 let linkedIds=[];
 if(linked){
  if(linked.projectId!==pr.id||linked.inviteId!==id)c.fail('multi_project_link_mismatch',409);
  const credential=(await t.get(db.collection('sitecamV8MultiCredentials').doc(c.id(linked.personId)))).data();
  linkedIds=credential?.uids||[];
  if(!Array.isArray(linkedIds)||linkedIds.length>3)c.fail('multi_device_invalid',409);
 }
 const pairs=await Promise.all([...new Set([...personalIds,...linkedIds])].map(u=>Promise.all(memberRefs(db,pr,c.id(u)).map(ref=>t.get(ref)))));
 return {old,project,write:()=>{
  if(old.hash)t.delete(db.collection('sitecamV8PersonalCodes').doc(c.id(old.hash)));
  if(binding.exists)t.delete(link);
  for(const pair of pairs){
   for(const d of pair){const x=d.data();if(x&&(x.personalId===id||linked&&x.multiInviteId===id&&x.multiLinkKey===key&&x.multiPersonId===linked.personId))t.set(d.ref,memberPatch,{merge:true});}
  }
  t.set(ref,{enabled:false,vault:null,personnelArchived:true,updatedAt:at,updatedBy:actor},{merge:true});
 }};
}
async function remove(ctx){
 const {b,db,owner,ownerEmail,at,actor}=ctx;
 if(b.group==='admin'){
  ownerOnly(owner);
  const email=c.email(b.id);if(email===ownerEmail)c.fail('owner_protected',409);
  return db.runTransaction(async t=>{
   const ref=admins(db).doc(email),old=(await t.get(ref)).data();
   current(old,b.revision);
   if(old.active!==true)c.fail('not_found',404);
   t.set(ref,{active:false,updatedAt:at,updatedBy:actor},{merge:true});return {ok:true};
  });
 }
 if(!['company','field','contractor'].includes(b.group))c.fail('invalid_account_type');
 return db.runTransaction(async t=>{const plan=await revokeProfile(t,ctx,b);plan.write();return {ok:true};});
}
async function move(ctx){
 const {b,db}=ctx,dest=b.destination;
 const groups=['company','field','contractor'];
 if(!dest||!groups.includes(b.group)||!groups.includes(dest.group)||dest.group===b.group)c.fail('invalid_account_type',409);
 const fields=draftFor(dest.group,dest);
 return db.runTransaction(async t=>{
  const from=await revokeProfile(t,ctx,b);
  const to=await createProfile(t,ctx,dest.group,dest.projectId,fields);
  from.write();to.write();return {id:to.id,group:dest.group};
 });
}
async function code(ctx){
 const {b,db,projects,at,now}=ctx;
 if(!['issue','rotate','revoke','view'].includes(b.action))c.fail('invalid_member');
 const id=c.id(b.id);
 if(b.group==='company'){
  const op={issue:'companyIssue',rotate:'companyIssue',revoke:'companyRevoke',view:'companyExport'}[b.action];
  const r=await company.admin({b:{op,profileId:id,replace:b.action==='rotate',revision:b.revision},db,isAdmin:true,at,now});
  return b.action==='view'?(r.items[0]||{}):r;
 }
 if(!['field','contractor'].includes(b.group))c.fail('personal_manage_code',409);
 if(b.source==='member'&&b.action==='issue'&&b.scope===undefined)return issueDirectMember(ctx);
 if(b.source!=='project')c.fail('personal_manage_code',409);
 const pr=projects.doc(c.id(b.projectId)),old=(await profiles(pr).doc(id).get()).data();
 if(!old||old.personnelArchived===true||groupFor(old.role)!==b.group)c.fail('not_found',404);
 if(b.scope==='shared'){
  if(!ctx.multiProjectPilot||b.action!=='view'||b.group!=='field')c.fail('multi_pilot_disabled',403);
  const binding=(await links(db).doc(V.digest(JSON.stringify([pr.id,id]))).get()).data();
  if(!binding||binding.projectId!==pr.id||binding.inviteId!==id)c.fail('not_found',404);
  const credential=(await db.collection('sitecamV8MultiCredentials').doc(c.id(binding.personId)).get()).data();
  return credential?V.exportRow(credential,'multi-project',now):{status:'revoked',code:''};
 }
 const op={issue:'personalIssue',rotate:'personalIssue',revoke:'personalRevoke',view:'personalExport'}[b.action];
 const r=await personal.adminHandle({b:{op,inviteId:id,replace:b.action==='rotate',revision:b.revision},db,pr,isAdmin:true,at,now,actor:ctx.actor});
 return b.action==='view'?(r.items[0]||{}):r;
}
async function handle(ctx){
 switch(ctx.b.op){
  case 'personnelOverview':return overview(ctx);
  case 'personnelProject':return projectTree(ctx);
  case 'personnelSave':return save(ctx);
  case 'personnelCode':return code(ctx);
  case 'personnelRemove':return remove(ctx);
  case 'personnelMove':return move(ctx);
  default:c.fail('unknown_action');
 }
}
module.exports={handle};
