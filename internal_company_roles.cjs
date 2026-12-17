'use strict';
const crypto=require('node:crypto'),c=require('./internal_core.cjs'),M=require('./internal_management.cjs');
const V=require('./internal_code_vault.cjs'),K=require('./internal_code_policy.cjs');
const codePattern=/^CT-(?:[A-Z][A-Z0-9]{5,39}-)?[A-F0-9]{32}$/;
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const maxDevices=3;
const grants=db=>db.collection('sitecamV8CompanyDevices');
const profiles=db=>db.collection('sitecamV8CompanyProfiles');
const codes=db=>db.collection('sitecamV8CompanyCodes');
const active=r=>r?.active===true&&r.scope==='company';
function identity(r){return {name:r.name,title:r.title,department:r.department};}
function visible(r){return {id:r.id,...identity(r),enabled:r.enabled===true,deviceCount:(r.uids||[]).length,maxDevices,alias:r.alias||'',permanent:r.permanent===true,expiresAt:r.expiresAt||0};}
function normalize(b){const v={name:c.text(b.name,100,true),title:c.text(b.title,100,true),department:c.text(b.department||'',100)};if(Object.values(v).some(s=>/[\x00-\x1f\x7f]/.test(s)))c.fail('invalid_text');return v;}
async function admin({b,db,isAdmin,at,now}){
 if(!isAdmin)c.fail('admin_required',403);
 if(b.op==='companyList'){const s=await profiles(db).limit(301).get();if(s.size>300)c.fail('personal_limit',409);return {items:s.docs.map(x=>x.data()).filter(x=>x.personnelArchived!==true).map(visible)};}
 if(b.op==='companyExport'){V.key();const s=b.profileId==null?await profiles(db).limit(301).get():{docs:[await profiles(db).doc(c.id(b.profileId)).get()],size:1};if(b.revision!==undefined&&s.docs.some(d=>d.exists&&b.revision!==JSON.stringify([d.data().updatedAt||'',d.data().profileVersion||0])))c.fail('stale_member_profile',409);if(s.size>300)c.fail('personal_limit',409);return {items:s.docs.filter(x=>x.exists&&x.data().personnelArchived!==true).map(x=>{const r=x.data();return {...visible(r),...V.exportRow(r,'company',now)};})};}
 if(b.op==='companyBulkImport'){V.key();if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>100||b.days!=null&&b.days!==0)c.fail('invalid_bulk_rows');const entries=b.rows.map(row=>{if(!row||typeof row!=='object'||Array.isArray(row))c.fail('invalid_bulk_rows');const v=normalize(row);return {v,id:hash(M.fold(v.name)),alias:K.aliasOf(row.alias)};});if(entries.some(x=>x.alias))c.fail('automatic_code_only');if(new Set(entries.map(x=>x.id)).size!==entries.length)c.fail('bulk_duplicate',409);return db.runTransaction(async t=>{const all=await t.get(profiles(db).limit(301)),prior=new Map(all.docs.map(x=>[x.id,x.data()]));for(const entry of entries){const match=[...prior].find(([,row])=>row.personnelArchived!==true&&M.fold(row.name)===M.fold(entry.v.name));if(match)entry.id=match[0];else if(prior.has(entry.id))entry.id=crypto.randomBytes(16).toString('hex');}if(all.size+entries.filter(x=>!prior.has(x.id)).length>300)c.fail('personal_limit',409);const reserve=await K.reserve(t,db,entries.filter(x=>!prior.has(x.id)).map(x=>({alias:x.alias,owner:'company:'+x.id})));reserve();const added=[],skipped=[];for(const {v,id,alias} of entries){if(prior.has(id)){skipped.push({name:v.name});continue;}const issued=K.issue('CT',{alias,days:b.days},now),code=issued.code,digest=hash(code),r={id,...v,alias:issued.alias,permanent:issued.permanent,enabled:true,uids:[],hash:digest,vault:V.seal(code,'company',id,true),expiresAt:issued.expiresAt,updatedAt:at};t.set(profiles(db).doc(id),r);t.set(codes(db).doc(digest),{profileId:id});added.push({name:v.name});}return {added,skipped};});}
 if(b.op==='companyPermanent'){return db.runTransaction(async t=>{const r=profiles(db).doc(c.id(b.profileId)),old=(await t.get(r)).data();if(!old?.enabled)c.fail('personal_not_active',409);t.set(r,{permanent:true,expiresAt:0,updatedAt:at},{merge:true});return {ok:true};});}
 if(!['companyProfileSave','companyIssue','companyRevoke'].includes(b.op))c.fail('unknown_action');
 const draft=b.op==='companyProfileSave',v=draft?normalize(b):null,id=draft?hash(M.fold(v.name)):c.id(b.profileId),ref=profiles(db).doc(id);

 return db.runTransaction(async t=>{
  const old=(await t.get(ref)).data();
  if(draft){if(old?.enabled)c.fail('personal_exists',409);const r={id,...v,enabled:false,uids:[],updatedAt:at};t.set(ref,r);return {profile:visible(r)};}
  if(!old||old.personnelArchived===true)c.fail('not_found',404);
  if(b.revision!==undefined&&b.revision!==JSON.stringify([old.updatedAt||'',old.profileVersion||0]))c.fail('stale_member_profile',409);
  const issuing=b.op==='companyIssue';
  if(issuing&&old.enabled&&b.replace!==true)c.fail('personal_exists',409);
  if(issuing&&b.days!=null&&b.days!==0)c.fail('invalid_expiry');
  const issued=issuing?K.issue('CT',b,now):null,code=issued?.code,digest=code?hash(code):null;if(issued)V.key();const reserve=await K.reserve(t,db,issuing?[{alias:issued.alias,owner:'company:'+id}]:[]);const rs=(old.uids||[]).map(u=>grants(db).doc(c.id(u))),ds=await Promise.all(rs.map(r=>t.get(r)));
  reserve();if(old.hash)t.delete(codes(db).doc(old.hash));
  for(let i=0;i<rs.length;i++)if(ds[i].data()?.profileId===id)t.set(rs[i],{active:false,updatedAt:at},{merge:true});
  if(!issuing){t.set(ref,{enabled:false,vault:null,updatedAt:at},{merge:true});return {ok:true};}
  const next={id,...identity(old),alias:issued.alias,permanent:issued.permanent,enabled:true,uids:[],hash:digest,vault:V.seal(code,'company',id,true),expiresAt:issued.expiresAt,updatedAt:at};t.set(ref,next);t.set(codes(db).doc(digest),{profileId:id});return {code,vaultSaved:!!next.vault,profile:visible(next)};
 });
}
async function redeem({db,uid,code,at,now}){
 if(!codePattern.test(code))c.fail('invalid_code',403);
 const digest=hash(code),grant=grants(db).doc(uid),mine=db.collection('sitecamV8Devices').doc(uid).collection('projects');
 return db.runTransaction(async t=>{
  const entry=(await t.get(codes(db).doc(digest))).data();if(!entry)c.fail('invalid_code',403);
  const ref=profiles(db).doc(c.id(entry.profileId)),[ps,gs,ms,shared]=await Promise.all([t.get(ref),t.get(grant),t.get(mine.limit(1)),t.get(db.collection('sitecamV8MultiDevices').doc(uid))]),p=ps.data(),old=gs.data();
  if(!p||p.personnelArchived===true||!p.enabled||p.hash!==digest||K.expired(p,now))c.fail('invalid_code',403);
  if(shared.exists)c.fail('multi_device_conflict',409);
  // Separate identities: no existing project/contractor grant can accidentally give write access.
  if(ms.size||old?.active&&old.profileId!==p.id)c.fail('company_device_conflict',409);
  const uids=[...new Set(p.uids||[])];if(!uids.includes(uid)&&uids.length>=maxDevices)c.fail('personal_used',409);
  if(uids.includes(uid)){if(!active(old)||old.profileId!==p.id||old.codeHash!==digest)c.fail('member_blocked',403);return {company:identity(old),memberName:old.name,name:'Toàn công ty'};}
  const g={uid,scope:'company',profileId:p.id,codeHash:digest,...identity(p),active:true,updatedAt:at};t.set(grant,g);t.set(ref,{uids:[...uids,uid],updatedAt:at},{merge:true});return {company:identity(g),memberName:g.name,name:'Toàn công ty'};
 });
}
module.exports={codePattern,active,identity,grants,admin,redeem};
