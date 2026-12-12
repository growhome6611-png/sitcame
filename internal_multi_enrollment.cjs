'use strict';
// Transactional enrollment candidate. Keep activation disconnected from public API until rules and revocation are verified.
const c=require('./internal_core.cjs');
const V=require('./internal_code_vault.cjs');
const C=require('./internal_multi_credentials.cjs');
const P=require('./internal_multi_project.cjs');
async function enroll({db,projects,uid,code,now=Date.now(),activate=false}){
 uid=c.id(uid);
 if(typeof code!=='string'||!C.codePattern.test(code))c.fail('invalid_code',403);
 const hash=V.digest(code);
 return db.runTransaction(async t=>{
  const index=(await t.get(db.collection('sitecamV8MultiCodes').doc(hash))).data();
  if(!index)c.fail('invalid_code',403);
  const personId=c.id(index.personId);
  const [person,credential,company,legacy]=await Promise.all([
   t.get(db.collection('sitecamV8People').doc(personId)),
   t.get(db.collection('sitecamV8MultiCredentials').doc(personId)),
   t.get(db.collection('sitecamV8CompanyDevices').doc(uid)),
   t.get(db.collection('sitecamV8PersonalCodes').doc(hash))
  ]);
  const r=credential.data();
  if(!person.exists||!r||r.id!==personId||r.enabled!==true||r.hash!==hash||r.revision!==index.revision||legacy.exists)c.fail('invalid_code',403);
  if(company.exists)c.fail('company_device_conflict',409);
  const devices=P.reserveDevice(r.uids,uid);
  const linked=await t.get(db.collection('sitecamV8PeopleLinks').where('personId','==',personId).limit(P.MAX_PROJECTS+1));
  const links=linked.docs.map(x=>x.data());
  if(links.length>P.MAX_PROJECTS)c.fail('multi_project_limit',409);
  const profiles=await Promise.all(links.map(async l=>{
   const projectId=c.id(l.projectId),inviteId=c.id(l.inviteId),pr=projects.doc(projectId);
   const [p,i,m,d]=await Promise.all([t.get(pr),t.get(pr.collection('personalInvites').doc(inviteId)),t.get(pr.collection('members').doc(uid)),t.get(db.collection('sitecamV8Devices').doc(uid).collection('projects').doc(projectId))]);
   return {projectId,inviteId,project:p.data(),invite:i.data(),member:m.data(),device:d.data(),memberRef:m.ref,deviceRef:d.ref,occupied:m.exists||d.exists};
  }));
  const result=P.plan({person:{...person.data(),id:personId},links,profiles,now});
  // Do not overwrite any existing legacy membership in this first rollout.
  const eligible=result.eligible.filter(x=>{const p=profiles.find(p=>p.projectId===x.projectId);const own=v=>v&&v.multiPersonId===personId&&v.multiInviteId===x.inviteId&&Number.isSafeInteger(v.multiRevision)&&v.multiRevision<=r.revision&&v.uid===uid&&v.active===true&&v.blocked===false;return !p.occupied||(own(p.member)&&own(p.device));});
  const excluded=[...result.excluded,...result.eligible.filter(x=>!eligible.includes(x)).map(x=>({projectId:x.projectId,reason:'existing_membership'}))];
  if(!eligible.length)c.fail('multi_no_eligible_projects',403);
  if(activate===true){
   const at=new Date(now).toISOString();
   for(const x of eligible){
    const p=profiles.find(y=>y.projectId===x.projectId);
    const rec={id:x.projectId,uid,name:x.name,projectName:p.project.name,projectRole:x.role,title:x.title,category:p.invite.category||'',generation:x.generation,active:true,blocked:false,multiPersonId:personId,multiInviteId:x.inviteId,multiLinkKey:V.digest(JSON.stringify([x.projectId,x.inviteId])),multiRevision:r.revision,joinedAt:p.member?.joinedAt||at,updatedAt:at,roleVersion:p.member?.roleVersion||0};
    t.set(p.memberRef,rec);t.set(p.deviceRef,rec);
   }
   t.set(credential.ref,{uids:devices,activated:true,updatedAt:at},{merge:true});
  }
  return {personId,revision:r.revision,eligible,excluded,deviceCount:devices.length};
 });
}
const inspect=args=>enroll({...args,activate:false});
const redeem=args=>enroll({...args,activate:true});
module.exports={inspect,redeem};
