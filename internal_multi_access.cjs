'use strict';
// Shared-code access policy, staged for server and Firestore integration.
// Existing project memberships remain independent of shared-code memberships.
const c=require('./internal_core.cjs'),roles=require('./internal_roles.cjs');
function authorize({uid,member,project,credential,link,invite,now=Date.now()}){
 c.id(uid);
 if(!project||project.locked===true||project.archived===true||!member||member.uid!==uid||member.active!==true||member.blocked!==false||member.contractorPortal===true||member.generation!==(project.generation||0))c.fail('project_forbidden',403);
 if(!member.multiPersonId)return {role:roles.of(member),legacy:true};
 const id=c.id(member.multiPersonId);
 if(!credential||credential.id!==id||credential.enabled!==true||!Array.isArray(credential.uids)||credential.uids.length>3||!credential.uids.includes(uid)||credential.revision!==member.multiRevision)c.fail('project_forbidden',403);
 if(!link||link.personId!==id||link.projectId!==member.id||link.inviteId!==member.multiInviteId)c.fail('project_forbidden',403);
 if(!invite||invite.id!==link.inviteId||invite.enabled!==true||invite.generation!==(project.generation||0)||(!invite.permanent&&(!Number.isFinite(invite.expiresAt)||invite.expiresAt<=now))||!roles.assignable.includes(invite.role)||invite.role!==member.projectRole)c.fail('project_forbidden',403);
 return {role:invite.role,legacy:false};
}
module.exports={authorize};
