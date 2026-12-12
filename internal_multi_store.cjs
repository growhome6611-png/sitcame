'use strict';
const c=require('./internal_core.cjs'),V=require('./internal_code_vault.cjs'),P=require('./internal_multi_project.cjs');
const linkKey=(projectId,inviteId)=>V.digest(JSON.stringify([projectId,inviteId]));
const bindingRef=(db,uid)=>db.collection('sitecamV8MultiDevices').doc(c.id(uid));
async function linkedProfiles({db,projects,t,personId}){
 const snap=await t.get(db.collection('sitecamV8PeopleLinks').where('personId','==',personId).limit(P.MAX_PROJECTS+1));
 if(snap.size>P.MAX_PROJECTS)c.fail('multi_project_limit',409);
 const links=snap.docs.map(s=>{
  const l=s.data();c.id(l.projectId);c.id(l.inviteId);
  if(s.id!==linkKey(l.projectId,l.inviteId))c.fail('multi_project_link_mismatch',409);
  return l;
 });
 const profiles=await Promise.all(links.map(async l=>{
  const pr=projects.doc(l.projectId);
  const [p,i]=await Promise.all([t.get(pr),t.get(pr.collection('personalInvites').doc(l.inviteId))]);
  return {projectId:l.projectId,inviteId:l.inviteId,project:p.data(),invite:i.data(),projectRef:pr};
 }));
 return {links,profiles};
}
// Read every affected record before the caller stages transaction writes.
async function activeGrants({db,projects,t,personId,uids}){
 const groups=await Promise.all(uids.map(async uid=>{
  const rows=await t.get(db.collection('sitecamV8Devices').doc(uid).collection('projects').where('active','==',true).limit(301));
  if(rows.size>300)c.fail('catalog_limit',409);
  const owned=rows.docs.filter(s=>s.data().multiPersonId===personId&&s.data().uid===uid);
  if(owned.length>P.MAX_PROJECTS)c.fail('multi_project_limit',409);
  return Promise.all(owned.map(async d=>{
   const m=await t.get(projects.doc(c.id(d.id)).collection('members').doc(uid));
   return {uid,projectId:d.id,mirrorRef:d.ref,mirror:d.data(),memberRef:m.ref,member:m.data()};
  }));
 }));
 return groups.flat();
}
function suspend(t,grants,personId,at,reason){
 const patch={active:false,blocked:true,multiSuspended:true,multiSuspendedReason:reason,updatedAt:at};
 for(const g of grants){
  if(g.member?.multiPersonId===personId&&g.member.uid===g.uid)t.set(g.memberRef,patch,{merge:true});
  if(g.mirror?.multiPersonId===personId&&g.mirror.uid===g.uid)t.set(g.mirrorRef,patch,{merge:true});
 }
}
function projectStatus(person,links,profiles,now){
 const result=P.plan({person,links,profiles,now});
 return profiles.map(p=>{
  const eligible=result.eligible.find(x=>x.projectId===p.projectId);
  return {projectId:p.projectId,inviteId:p.inviteId,name:p.project?.name||p.projectId,role:p.invite?.role||'',title:p.invite?.title||'',eligible:!!eligible,reason:eligible?'':result.excluded.find(x=>x.projectId===p.projectId)?.reason||'profile_inactive'};
 });
}
module.exports={linkKey,bindingRef,linkedProfiles,activeGrants,suspend,projectStatus};
