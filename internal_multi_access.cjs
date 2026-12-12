'use strict';
const c=require('./internal_core.cjs'),roles=require('./internal_roles.cjs'),V=require('./internal_code_vault.cjs');
const hasSharedIdentity=m=>!!m&&['multiPersonId','multiInviteId','multiRevision','multiLinkKey'].some(k=>Object.prototype.hasOwnProperty.call(m,k));
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
function authorize({uid,member,project,credential,link,invite,now=Date.now()}){
 const deny=()=>c.fail('project_forbidden',403);
 if(!validId(uid)||!project||project.locked===true||project.archived===true||!member||member.uid!==uid||member.active!==true||member.blocked!==false||member.contractorPortal===true||member.generation!==(project.generation||0))deny();
 if(!hasSharedIdentity(member))return {role:roles.of(member),legacy:true};
 const id=member.multiPersonId;
 if(!validId(id)||!validId(member.id)||!validId(member.multiInviteId)||!Number.isSafeInteger(member.multiRevision)||member.multiRevision<1)deny();
 if(!credential||credential.id!==id||credential.enabled!==true||!Number.isSafeInteger(credential.revision)||credential.revision!==member.multiRevision||!Array.isArray(credential.uids)||credential.uids.length<1||credential.uids.length>3||credential.uids.some(x=>!validId(x))||new Set(credential.uids).size!==credential.uids.length||!credential.uids.includes(uid))deny();
 if(!link||link.personId!==id||link.projectId!==member.id||link.inviteId!==member.multiInviteId)deny();
 if(!invite||invite.id!==link.inviteId||invite.enabled!==true||invite.generation!==(project.generation||0)||(invite.permanent!==true&&(!Number.isFinite(invite.expiresAt)||invite.expiresAt<=now))||!roles.assignable.includes(invite.role)||invite.role!==member.projectRole)deny();
 return {role:invite.role,legacy:false};
}
async function authorizeMember({db,projectId,uid,member,project,now=Date.now(),get=r=>r.get()}){
 if(!hasSharedIdentity(member))return authorize({uid,member,project,now});
 if(!validId(projectId)||!validId(member.multiPersonId)||!validId(member.multiInviteId)||member.id!==projectId)c.fail('project_forbidden',403);
 const linkKey=V.digest(JSON.stringify([projectId,member.multiInviteId]));
 if(member.multiLinkKey!==linkKey)c.fail('project_forbidden',403);
 const [credential,link,invite]=await Promise.all([
  get(db.collection('sitecamV8MultiCredentials').doc(member.multiPersonId)),
  get(db.collection('sitecamV8PeopleLinks').doc(linkKey)),
  get(db.collection('sitecamV8Projects').doc(projectId).collection('personalInvites').doc(member.multiInviteId))
 ]);
 return authorize({uid,member,project,credential:credential.data(),link:link.data(),invite:invite.data(),now});
}
module.exports={authorize,authorizeMember,hasSharedIdentity};
