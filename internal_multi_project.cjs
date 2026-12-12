'use strict';
// V10.3.21 foundation: validate explicitly linked staff profiles.
// No writes to project memberships, no authentication activation.
const c=require('./internal_core.cjs'),roles=require('./internal_roles.cjs');
const MAX_PROJECTS=30,MAX_DEVICES=3;
function plan({person,links,profiles,now=Date.now()}){
 if(!person||!person.id)c.fail('not_found',404);
 const personId=c.id(person.id);
 if(!Array.isArray(links)||!Array.isArray(profiles)||links.length>MAX_PROJECTS)c.fail('multi_project_limit',409);
 const seen=new Set(),eligible=[],excluded=[];
 for(const l of links){
  if(l.personId!==personId)c.fail('multi_project_link_mismatch',409);
  const projectId=c.id(l.projectId),inviteId=c.id(l.inviteId);
  if(seen.has(projectId))c.fail('multi_project_ambiguous',409);
  seen.add(projectId);
  const matches=profiles.filter(x=>x.projectId===projectId&&x.inviteId===inviteId);
  if(matches.length!==1){excluded.push({projectId,reason:'profile_missing_or_ambiguous'});continue;}
  const {project:p,invite:r}=matches[0];
  let reason='';
  if(!p||!r||p.archived===true||p.locked===true)reason='project_unavailable';
  else if(r.enabled!==true||r.generation!==(p.generation||0)||(r.permanent!==true&&(!Number.isFinite(r.expiresAt)||r.expiresAt<=now)))reason='profile_inactive';
  else if(!roles.assignable.includes(r.role))reason='unsupported_role';
  else if(r.id!==inviteId)reason='profile_mismatch';
  if(reason){excluded.push({projectId,reason});continue;}
  eligible.push({projectId,inviteId,name:r.name,role:r.role,title:r.title||'',generation:p.generation||0});
 }
 return {personId,eligible,excluded};
}
function reserveDevice(existing,uid){
 uid=c.id(uid);
 if(!Array.isArray(existing)||existing.some(x=>typeof x!=='string'))c.fail('multi_device_invalid',409);
 const devices=[...new Set(existing.map(c.id))];
 if(devices.length>MAX_DEVICES||(!devices.includes(uid)&&devices.length>=MAX_DEVICES))c.fail('personal_used',409);
 return devices.includes(uid)?devices:[...devices,uid];
}
module.exports={plan,reserveDevice,MAX_PROJECTS,MAX_DEVICES};
