'use strict';
const c=require('./internal_core.cjs'),V=require('./internal_code_vault.cjs'),C=require('./internal_multi_credentials.cjs'),P=require('./internal_multi_project.cjs'),S=require('./internal_multi_store.cjs'),roles=require('./internal_roles.cjs');
function own(v,personId,uid,revision){
 return !!v&&v.multiPersonId===personId&&v.uid===uid&&Number.isSafeInteger(v.multiRevision)&&v.multiRevision>=1&&v.multiRevision<=revision&&v.contractorPortal!==true&&((v.active===true&&v.blocked===false)||v.multiSuspended===true);
}
function reply(personId,r,eligible,excluded,profiles,deviceCount){
 const projects=eligible.map(x=>({projectId:x.projectId,name:profiles.find(p=>p.projectId===x.projectId).project.name,memberName:x.name,projectRole:x.role,title:x.title}));
 return {multi:true,personId,revision:r.revision,projects,eligible,excluded,excludedCount:excluded.length,deviceCount,maxDevices:P.MAX_DEVICES,...(projects[0]||{})};
}
async function enroll({db,projects,uid,code,now=Date.now(),activate=false,refresh=false}){
 uid=c.id(uid);
 if(!refresh&&(typeof code!=='string'||!C.codePattern.test(code)))c.fail('invalid_code',403);
 const hash=refresh?null:V.digest(code),at=new Date(now).toISOString();
 return db.runTransaction(async t=>{
  const binding=await t.get(S.bindingRef(db,uid));
  const bound=binding.data();
  let index;
  if(refresh){if(!bound)return {multi:false};index={personId:c.id(bound.personId),revision:bound.revision};}
  else {index=(await t.get(db.collection('sitecamV8MultiCodes').doc(hash))).data();if(!index)c.fail('invalid_code',403);}
  const personId=c.id(index.personId);
  const [person,credential,company,legacy]=await Promise.all([
   t.get(db.collection('sitecamV8People').doc(personId)),
   t.get(db.collection('sitecamV8MultiCredentials').doc(personId)),
   t.get(db.collection('sitecamV8CompanyDevices').doc(uid)),
   refresh?Promise.resolve(null):t.get(db.collection('sitecamV8PersonalCodes').doc(hash))
  ]);
  const r=credential.data();
  if(company.exists)c.fail('company_device_conflict',409);
  if(bound&&bound.personId!==personId)c.fail('multi_identity_conflict',409);
  const invalid=!person.exists||!r||r.id!==personId||r.enabled!==true||r.revision!==index.revision||(!refresh&&(r.hash!==hash||legacy.exists));
  if(refresh&&(invalid||bound.active!==true||!Array.isArray(r?.uids)||!r.uids.includes(uid))){
   const grants=await S.activeGrants({db,projects,t,personId,uids:[uid]});
   S.suspend(t,grants,personId,at,'credential_revoked');
   if(bound.active===true)t.set(binding.ref,{active:false,reason:'credential_revoked',updatedAt:at},{merge:true});
   return {multi:true,revoked:true,personId,projects:[],excludedCount:0};
  }
  if(invalid)c.fail('invalid_code',403);
  C.status(r);
  if(Array.isArray(r.blockedUids)&&r.blockedUids.includes(uid))c.fail('member_blocked',403);
  const devices=P.reserveDevice(r.uids,uid);
  const [{links,profiles},oldGrants]=await Promise.all([
   S.linkedProfiles({db,projects,t,personId}),
   S.activeGrants({db,projects,t,personId,uids:[uid]})
  ]);
  await Promise.all(profiles.map(async p=>{
   const [m,d]=await Promise.all([t.get(p.projectRef.collection('members').doc(uid)),t.get(db.collection('sitecamV8Devices').doc(uid).collection('projects').doc(p.projectId))]);
   Object.assign(p,{member:m.data(),device:d.data(),memberRef:m.ref,deviceRef:d.ref,occupied:m.exists||d.exists});
  }));
  const result=P.plan({person:{...person.data(),id:personId},links,profiles,now});
  // Existing personal/SC access remains independent. Never replace legacy or another person's records.
  const eligible=result.eligible.filter(x=>{const p=profiles.find(p=>p.projectId===x.projectId);return !p.occupied||(own(p.member,personId,uid,r.revision)&&own(p.device,personId,uid,r.revision));});
  const excluded=[...result.excluded,...result.eligible.filter(x=>!eligible.includes(x)).map(x=>({projectId:x.projectId,reason:'existing_membership'}))];
  if(!refresh&&!eligible.length)c.fail('multi_no_eligible_projects',403);
  if(activate){
   S.suspend(t,oldGrants.filter(g=>!eligible.some(x=>x.projectId===g.projectId)),personId,at,'project_unavailable');
   for(const x of eligible){
    const p=profiles.find(y=>y.projectId===x.projectId);
    const fields={id:x.projectId,uid,name:x.name,projectName:p.project.name,projectRole:x.role,title:x.title,category:p.invite.category||'',generation:x.generation,active:true,blocked:false,multiPersonId:personId,multiInviteId:x.inviteId,multiLinkKey:S.linkKey(x.projectId,x.inviteId),multiRevision:r.revision,multiSuspended:false,multiSuspendedReason:''};
    const changed=v=>!v||Object.keys(fields).some(k=>v[k]!==fields[k]);
    if(changed(p.member)||changed(p.device)){
     const rec={...fields,joinedAt:p.member?.joinedAt||at,updatedAt:at,roleVersion:roles.version(p.member)+(p.member&&p.member.projectRole!==x.role?1:0)};
     t.set(p.memberRef,rec);t.set(p.deviceRef,rec);
    }
   }
   if(!r.uids.includes(uid)||r.activated!==true)t.set(credential.ref,{uids:devices,activated:true,updatedAt:at},{merge:true});
   if(!bound||bound.active!==true||bound.revision!==r.revision)t.set(binding.ref,{personId,revision:r.revision,active:true,updatedAt:at});
  }
  return reply(personId,r,eligible,excluded,profiles,devices.length);
 });
}
const inspect=args=>enroll({...args,activate:false});
const redeem=args=>enroll({...args,activate:true});
const refresh=args=>enroll({...args,refresh:true,activate:true});
module.exports={inspect,redeem,refresh};
