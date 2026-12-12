'use strict';
const c=require('./internal_core.cjs'),V=require('./internal_code_vault.cjs'),K=require('./internal_code_policy.cjs'),S=require('./internal_multi_store.cjs'),P=require('./internal_multi_project.cjs');
const scope='multi-project',codePattern=/^ST-[A-F0-9]{32}$/;
function refs(db,personId){return {person:db.collection('sitecamV8People').doc(personId),credential:db.collection('sitecamV8MultiCredentials').doc(personId),codes:db.collection('sitecamV8MultiCodes')};}
function status(record){
 const uids=record?record.uids:[];
 if(!Array.isArray(uids)||uids.length>P.MAX_DEVICES||uids.some(x=>typeof x!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(x))||new Set(uids).size!==uids.length)c.fail('multi_device_invalid',409);
 if(record&&(!Number.isSafeInteger(record.revision)||record.revision<1))c.fail('multi_stale_revision',409);
 return {enabled:record?.enabled===true,deviceCount:uids.length,maxDevices:P.MAX_DEVICES,revision:record?.revision||0,devices:uids.map(uid=>({uid}))};
}
async function manage({db,b,isAdmin,actor,at,now=Date.now(),liveRevocationReady=false}){
 if(isAdmin!==true)c.fail('admin_required',403);
 if(!['multiStatus','multiIssue','multiRevoke','multiDeviceRevoke'].includes(b.op))c.fail('unknown_action');
 const id=c.id(b.personId),r=refs(db,id),projects=db.collection('sitecamV8Projects');
 if(b.op==='multiIssue')V.key();
 return db.runTransaction(async t=>{
  const [person,snap]=await Promise.all([t.get(r.person),t.get(r.credential)]);
  if(!person.exists)c.fail('not_found',404);
  const old=snap.data(),current=status(old);
  let projectRows=[],projectWarning='';
  try{
   const {links,profiles}=await S.linkedProfiles({db,projects,t,personId:id});
   projectRows=S.projectStatus({...person.data(),id},links,profiles,now);
  }catch(e){
   // A broken directory must not prevent emergency credential/device revocation.
   if(!['multi_project_limit','multi_project_link_mismatch','multi_project_ambiguous','invalid_id'].includes(e.message))throw e;
   projectWarning=e.message;
  }
  const response=record=>({...status(record),projects:projectRows,...(projectWarning?{projectWarning}:{})});
  if(b.op==='multiStatus')return response(old);
  if(!Number.isSafeInteger(b.revision)||b.revision!==current.revision)c.fail('multi_stale_revision',409);
  if(b.op!=='multiDeviceRevoke'&&current.revision>=Number.MAX_SAFE_INTEGER)c.fail('multi_stale_revision',409);
  if((current.deviceCount!==0||old?.activated===true)&&liveRevocationReady!==true)c.fail('multi_activation_pending',409);
  if(b.op!=='multiIssue'&&!current.enabled)c.fail('multi_not_active',409);
  if(b.op==='multiIssue'&&current.enabled&&b.replace!==true)c.fail('multi_exists',409);
  const affected=b.op==='multiDeviceRevoke'?[c.id(b.uid)]:old?.uids||[];
  if(b.op==='multiDeviceRevoke'&&!old.uids.includes(affected[0]))c.fail('multi_device_not_found',409);
  const [grants,bindings]=await Promise.all([
   S.activeGrants({db,projects,t,personId:id,uids:affected}),
   Promise.all(affected.map(uid=>t.get(S.bindingRef(db,uid))))
  ]);
  let next,code,codeRef;
  if(b.op==='multiIssue'){
   code=K.issue('ST',b,now).code;const hash=V.digest(code);codeRef=r.codes.doc(hash);
   const [collision,legacy]=await Promise.all([t.get(codeRef),t.get(db.collection('sitecamV8PersonalCodes').doc(hash))]);
   if(collision.exists||legacy.exists)c.fail('multi_code_collision',409);
   next={id,enabled:true,hash,vault:V.seal(code,scope,id,true),permanent:true,expiresAt:0,uids:[],blockedUids:[],revision:current.revision+1,updatedAt:at,updatedBy:actor,activated:false};
  }else if(b.op==='multiDeviceRevoke'){
   const blocked=[...new Set([...(old.blockedUids||[]),affected[0]])];
   if(blocked.length>100)c.fail('multi_device_rotation_required',409);
   next={...old,uids:old.uids.filter(uid=>uid!==affected[0]),blockedUids:blocked,updatedAt:at,updatedBy:actor};
  }else next={id,enabled:false,hash:null,vault:null,uids:[],blockedUids:[],revision:current.revision+1,updatedAt:at,updatedBy:actor,activated:false};
  const reason=b.op==='multiIssue'?'credential_rotated':b.op==='multiDeviceRevoke'?'device_revoked':'credential_revoked';
  S.suspend(t,grants,id,at,reason);
  for(const s of bindings){if(s.data()?.personId===id)t.set(s.ref,{active:false,updatedAt:at,reason},{merge:true});}
  if(b.op!=='multiDeviceRevoke'&&old?.hash)t.delete(r.codes.doc(old.hash));
  t.set(r.credential,next);
  if(codeRef)t.set(codeRef,{personId:id,revision:next.revision});
  return {...response(next),...(code?{code}:{})};
 });
}
module.exports={manage,status,codePattern};
