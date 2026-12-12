'use strict';
// Staged credential lifecycle. Not exposed by API until authorization and revocation integration is ready.
const c=require('./internal_core.cjs'),V=require('./internal_code_vault.cjs'),K=require('./internal_code_policy.cjs');
const scope='multi-project';
const codePattern=/^ST-[A-F0-9]{32}$/;
function refs(db,personId){return {person:db.collection('sitecamV8People').doc(personId),credential:db.collection('sitecamV8MultiCredentials').doc(personId),codes:db.collection('sitecamV8MultiCodes')};}
function status(record){return {enabled:record?.enabled===true,deviceCount:Array.isArray(record?.uids)?record.uids.length:0,maxDevices:3,revision:record?.revision||0};}
async function manage({db,b,isAdmin,actor,at,now,liveRevocationReady=false}){
 if(isAdmin!==true)c.fail('admin_required',403);
 if(!['multiStatus','multiIssue','multiRevoke'].includes(b.op))c.fail('unknown_action');
 const id=c.id(b.personId),r=refs(db,id);
 if(b.op==='multiIssue')V.key();
 return db.runTransaction(async t=>{
  const [person,snap]=await Promise.all([t.get(r.person),t.get(r.credential)]);
  if(!person.exists)c.fail('not_found',404);
  const old=snap.data(),current=status(old);
  if(b.op==='multiStatus')return current;
  if(!Number.isSafeInteger(b.revision)||b.revision!==current.revision)c.fail('multi_stale_revision',409);
  // Revision invalidation is safe only when every live access path checks the credential.
  // Keep the guard enabled by default; never accept this switch from the request body.
  if((current.deviceCount!==0||old?.activated===true)&&liveRevocationReady!==true)c.fail('multi_activation_pending',409);
  if(b.op==='multiRevoke'){
   if(!current.enabled)c.fail('multi_not_active',409);
   if(old.hash)t.delete(r.codes.doc(old.hash));
   const next={id,enabled:false,hash:null,vault:null,uids:[],revision:current.revision+1,updatedAt:at,updatedBy:actor};
   t.set(r.credential,next);return status(next);
  }
  if(current.enabled&&b.replace!==true)c.fail('multi_exists',409);
  const issued=K.issue('ST',b,now),code=issued.code,hash=V.digest(code);
  const codeRef=r.codes.doc(hash);
  if((await t.get(codeRef)).exists)c.fail('multi_code_collision',409);
  // Prevent a generated code from colliding with an existing project credential.
  if((await t.get(db.collection('sitecamV8PersonalCodes').doc(hash))).exists)c.fail('multi_code_collision',409);
  const next={id,enabled:true,hash,vault:V.seal(code,scope,id,true),permanent:true,expiresAt:0,uids:[],revision:current.revision+1,updatedAt:at,updatedBy:actor,activated:false};
  if(old?.hash)t.delete(r.codes.doc(old.hash));
  t.set(r.credential,next);t.set(codeRef,{personId:id,revision:next.revision});
  return {...status(next),code};
 });
}
module.exports={manage,status,codePattern};
