'use strict';
const c=require('./internal_core.cjs');
const assignable=['engineer','supervisor','manager','support'];
// Absence is a pre-9.1.1 grant. Unknown explicit values fail closed for writes.
function of(m){return m?.projectRole===undefined?'legacy':assignable.includes(m.projectRole)?m.projectRole:'support';}
function version(m){return Number.isSafeInteger(m?.roleVersion)&&m.roleVersion>=0?m.roleVersion:0;}
function assignment(old,b,actor,at){if(!old||old.contractorPortal===true)c.fail('role_invalid_member',409);if(!assignable.includes(b.projectRole))c.fail('invalid_project_role');if(!Number.isSafeInteger(b.roleVersion)||b.roleVersion!==version(old))c.fail('stale_project_role',409);return {projectRole:b.projectRole,roleVersion:version(old)+1,roleUpdatedBy:actor,roleUpdatedAt:at};}
function check(role,action,old,body={},actor){
 if(action==='approveImprovement'){
  if(!['admin','company','legacy','manager','supervisor','engineer'].includes(role))c.fail('role_read_only',403);
  return;
 }
 // CT is a server-derived role, never an assignable project role.
 if(role==='company'){
  if(action==='delete')return; // lifecycle() still requires the authenticated creator.
  if(action!=='save')c.fail('role_read_only',403);
  if(old?.state==='closed'||body.state==='closed')c.fail('role_approval_required',403);
  if(old&&(!actor||old.createdById!==actor))c.fail('role_company_own_only',403);
  return;
 }
 if(role==='admin'||role==='legacy'||role==='supervisor'||role==='manager')return;
 if(role!=='engineer')c.fail('role_read_only',403);
 if(action==='save'&&(old?.state==='closed'||body.state==='closed'))c.fail('role_approval_required',403);
 if(action==='restore'||action==='warning')c.fail('role_approval_required',403);
}
module.exports={assignable,of,version,assignment,check};
