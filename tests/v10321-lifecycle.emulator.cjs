'use strict';
const crypto=require('node:crypto');
const assert=require('node:assert/strict'),{test,after}=require('node:test');
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {makeHandler}=require('../api/internal.js');
const V=require('../internal_code_vault.cjs'),S=require('../internal_multi_store.cjs');
const projectId='demo-sitecam-v10321-lifecycle';
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Run only against the local Firestore emulator');
Object.assign(process.env,{VERCEL_ENV:'preview',SITECAM_MULTI_ADMIN_PILOT:'1',SITECAM_MULTI_RULES_VERSION:'10.3.21',SITECAM_MULTI_PILOT_PROJECT_ID:projectId,SITECAM_MULTI_PRODUCTION_PROJECT_ID:'sitecam-production-sentinel',SITECAM_CODE_VAULT_KEY:'12'.repeat(32)});
const app=initializeApp({projectId},'multi-lifecycle'),db=getFirestore(app);
after(()=>deleteApp(app));
const cfg={web:{projectId},admin:'admin@example.test',origin:'https://pilot.example.test'};
const handler=makeHandler(()=>cfg,()=>({db,auth:{verifyIdToken:async token=>token.startsWith('admin_')?{uid:'admin',email:cfg.admin,email_verified:true,firebase:{sign_in_provider:'google.com'}}:{uid:token,firebase:{sign_in_provider:'anonymous'}}},drive:{},messaging:{sendEachForMulticast:async()=>{throw Error('Unexpected real messaging call');}}}));
const device=s=>'device_'+s.padEnd(24,'_');
const admin='admin_'+''.padEnd(24,'_');
async function call(uid,op,body={}){
 let status,bodyOut;const res={setHeader(){},status(v){status=v;return this;},json(v){bodyOut=v;return v;}};
 await handler({method:'POST',headers:{origin:cfg.origin,authorization:'Bearer '+uid},body:{...body,op}},res);
 return {status,body:bodyOut};
}
async function ok(uid,op,body){const r=await call(uid,op,body);assert.equal(r.status,200,JSON.stringify(r));return r.body;}
async function denied(uid,op,body,error){const r=await call(uid,op,body);assert.notEqual(r.status,200,JSON.stringify(r));if(error)assert.equal(r.body.error,error);return r;}
const get=async path=>(await db.doc(path).get()).data();
const memberPath=(p,u)=>`sitecamV8Projects/${p}/members/${u}`;
const mirrorPath=(p,u)=>`sitecamV8Devices/${u}/projects/${p}`;
async function fixture(prefix,n=2){
 const personId='person_'+prefix;
 await db.doc('sitecamV8People/'+personId).set({id:personId,name:'Nguyen A',unit:'Dong Hui'});
 const projects=[];const batch=db.batch();
 for(let i=1;i<=n;i++){
  const id=prefix+'_project'+i,inviteId='staff_'+i;
  projects.push({id,inviteId,role:i===2?'support':'engineer'});
  batch.set(db.doc('sitecamV8Projects/'+id),{id,name:'Project '+i,generation:0,locked:false,directory:{engineers:['Nguyen A','Tran B'],contractors:['Team A']}});
  batch.set(db.doc(`sitecamV8Projects/${id}/personalInvites/${inviteId}`),{id:inviteId,name:'Nguyen A',role:projects.at(-1).role,title:'Title '+i,enabled:true,generation:0,permanent:true,expiresAt:0,hash:'independent_legacy_'+id,uids:[]});
 }
 await batch.commit();
 for(const p of projects)await ok(admin,'peopleLink',{personId,projectId:p.id,inviteId:p.inviteId});
 const issued=await ok(admin,'multiIssue',{personId,revision:0});
 return {personId,projects,code:issued.code,revision:issued.revision};
}

test('shared code lifecycle is atomic across projects, devices, rotation and revocation',async t=>{
 const f=await fixture('life'),u1=device('life1'),p1=f.projects[0].id,p2=f.projects[1].id;
 const credPath='sitecamV8MultiCredentials/'+f.personId;
 await t.test('status protects the code and preflight creates no grants',async()=>{
  const before=await get(credPath),status=await ok(admin,'multiStatus',{personId:f.personId});
  assert.equal(status.projects.length,2);assert.equal(status.deviceCount,0);
  assert(!JSON.stringify(status).includes(f.code));assert(!('hash' in status));assert(!('vault' in status));
  assert(!JSON.stringify(before).includes(f.code));assert.equal(V.open(before,'multi-project'),f.code);
  const inspected=await ok(u1,'multiPreflight',{code:f.code});assert.equal(inspected.eligibleCount,2);
  assert.equal((await get(credPath)).uids.length,0);assert.equal(await get(memberPath(p1,u1)),undefined);
  assert.equal(await get('sitecamV8MultiDevices/'+u1),undefined);
 });
 await t.test('one join grants each server-defined role and repeat join is idempotent',async()=>{
  const r=await ok(u1,'join',{code:f.code,name:'Forged',projectRole:'manager'});
  assert.equal(r.multi,true);assert.equal(r.projects.length,2);assert.equal(r.deviceCount,1);
  assert.equal((await ok(u1,'projectAccess',{projectId:p1})).projectRole,'engineer');
  assert.equal((await ok(u1,'projectAccess',{projectId:p2})).projectRole,'support');
  const before=await get(memberPath(p1,u1));await ok(u1,'join',{code:f.code});await ok(u1,'multiRefresh');
  assert.deepEqual(await get(memberPath(p1,u1)),before);assert.equal((await get(credPath)).uids.length,1);
  await denied(u1,'multiIssue',{personId:f.personId,revision:1},'admin_required');
 });
 let joined;
 await t.test('concurrent joins cannot exceed three devices globally',async()=>{
  const other=['life2','life3','life4'].map(device);
  const rs=await Promise.all(other.map(uid=>call(uid,'join',{code:f.code})));
  assert.equal(rs.filter(x=>x.status===200).length,2);assert.equal(rs.filter(x=>x.body.error==='personal_used').length,1);
  joined=(await get(credPath)).uids;assert.equal(joined.length,3);
  for(const uid of joined){assert.equal((await get(memberPath(p1,uid))).multiPersonId,f.personId);assert.equal((await get(memberPath(p2,uid))).multiPersonId,f.personId);}
  const rejected=other.find((_,i)=>rs[i].status!==200);assert.equal(await get(memberPath(p1,rejected)),undefined);assert.equal(await get('sitecamV8MultiDevices/'+rejected),undefined);
 });
 await t.test('unlink removes only that project and relink reuses the same code',async()=>{
  const hash=(await get(credPath)).hash;
  await ok(admin,'peopleUnlink',{personId:f.personId,projectId:p1,inviteId:f.projects[0].inviteId});
  for(const uid of joined){await denied(uid,'projectAccess',{projectId:p1});await ok(uid,'projectAccess',{projectId:p2});assert.equal((await get(mirrorPath(p1,uid))).active,false);}
  await ok(admin,'peopleLink',{personId:f.personId,projectId:p1,inviteId:f.projects[0].inviteId});
  await ok(u1,'multiRefresh');await ok(u1,'projectAccess',{projectId:p1});assert.equal((await get(credPath)).hash,hash);
 });
 await t.test('refresh reconciles role changes without rotating the code',async()=>{
  const before=await get(memberPath(p1,u1));
  await db.doc(`sitecamV8Projects/${p1}/personalInvites/${f.projects[0].inviteId}`).update({role:'supervisor',title:'QA lead'});
  await denied(u1,'projectAccess',{projectId:p1});const r=await ok(u1,'multiRefresh');
  assert.equal(r.projects.find(p=>p.projectId===p1).projectRole,'supervisor');assert.equal((await get(memberPath(p1,u1))).roleVersion,before.roleVersion+1);
  assert.equal((await ok(u1,'projectAccess',{projectId:p1})).title,'QA lead');
 });
 await t.test('revoke one device preserves other devices and blocks that device from reusing the same code',async()=>{
  const removed=joined.find(u=>u!==u1),rev=(await get(credPath)).revision;
  const r=await ok(admin,'multiDeviceRevoke',{personId:f.personId,revision:rev,uid:removed});assert.equal(r.deviceCount,2);assert.equal(r.revision,rev);
  await denied(removed,'projectAccess',{projectId:p2});await denied(removed,'join',{code:f.code},'member_blocked');
  assert.equal((await ok(removed,'multiRefresh')).revoked,true);await ok(u1,'projectAccess',{projectId:p1});
  const replacement=device('life5');await ok(replacement,'join',{code:f.code});assert.equal((await get(credPath)).uids.length,3);
 });
 await t.test('rotation invalidates the old code and sessions, then the new code re-enrolls an existing device',async()=>{
  const old=await get(credPath),r=await ok(admin,'multiIssue',{personId:f.personId,revision:old.revision,replace:true});
  assert.equal(r.revision,old.revision+1);assert.notEqual(r.code,f.code);assert.equal(r.deviceCount,0);
  for(const uid of old.uids){await denied(uid,'projectAccess',{projectId:p2});assert.equal((await get(mirrorPath(p2,uid))).active,false);}
  await denied(device('oldcode'),'join',{code:f.code},'invalid_code');assert.equal((await ok(u1,'multiRefresh')).revoked,true);
  await ok(u1,'join',{code:r.code});await ok(u1,'projectAccess',{projectId:p1});f.code=r.code;f.revision=r.revision;
  await denied(admin,'multiRevoke',{personId:f.personId,revision:old.revision},'multi_stale_revision');
 });
 await t.test('full revocation denies every current grant but retains project content and history',async()=>{
  const path=`sitecamV8Projects/${p1}/drawings/d/pins/history`;
  const history={description:'Existing history',createdById:u1,version:4};await db.doc(path).set(history);
  await ok(admin,'multiRevoke',{personId:f.personId,revision:f.revision});
  await denied(u1,'projectAccess',{projectId:p1});await denied(u1,'projectAccess',{projectId:p2});
  await denied(device('revoked'),'join',{code:f.code},'invalid_code');assert.deepEqual(await get(path),history);
  assert.equal((await get(credPath)).enabled,false);assert.equal((await get('sitecamV8MultiDevices/'+u1)).active,false);
 });
});

test('an existing independent membership is preserved and never silently converted',async()=>{
 const f=await fixture('legacy'),uid=device('legacy1'),p1=f.projects[0].id,p2=f.projects[1].id;
 const legacy={id:p1,uid,name:'Old member',projectName:'Old project',active:true,blocked:false,generation:0,projectRole:'manager',personalId:'older_profile',personalHash:'older_hash',joinedAt:'2020-01-01'};
 await db.doc(memberPath(p1,uid)).set(legacy);await db.doc(mirrorPath(p1,uid)).set(legacy);
 const r=await ok(uid,'join',{code:f.code});assert.equal(r.projects.length,1);assert.equal(r.projects[0].projectId,p2);assert.equal(r.excluded[0].reason,'existing_membership');
 assert.deepEqual(await get(memberPath(p1,uid)),legacy);await ok(admin,'multiRevoke',{personId:f.personId,revision:f.revision});
 assert.deepEqual(await get(memberPath(p1,uid)),legacy);assert.equal((await ok(uid,'projectAccess',{projectId:p1})).projectRole,'manager');await denied(uid,'projectAccess',{projectId:p2});
});

test('identity collisions and failed enrollment never leave partial devices or grants',async()=>{
 const a=await fixture('ida'),b=await fixture('idb'),uid=device('identity1');await ok(uid,'join',{code:a.code});
 await denied(uid,'join',{code:b.code},'multi_identity_conflict');assert.equal((await get('sitecamV8MultiCredentials/'+b.personId)).uids.length,0);
 const occupied=device('occupied');
 for(const p of b.projects){const rec={id:p.id,uid:occupied,active:true,blocked:false,generation:0};await db.doc(memberPath(p.id,occupied)).set(rec);await db.doc(mirrorPath(p.id,occupied)).set(rec);}
 await denied(occupied,'join',{code:b.code},'multi_no_eligible_projects');assert.equal(await get('sitecamV8MultiDevices/'+occupied),undefined);assert.equal((await get('sitecamV8MultiCredentials/'+b.personId)).uids.length,0);
});

test('new assignments and project lock transitions reconcile without another login code',async()=>{
 const f=await fixture('assign',1),uid=device('assign1');await ok(uid,'join',{code:f.code});
 const p='assign_project2';await db.doc('sitecamV8Projects/'+p).set({id:p,name:'New site',generation:0});await db.doc(`sitecamV8Projects/${p}/personalInvites/invite`).set({id:'invite',name:'Nguyen A',role:'manager',title:'Site lead',enabled:true,permanent:true,generation:0});
 await ok(admin,'peopleLink',{personId:f.personId,projectId:p,inviteId:'invite'});let r=await ok(uid,'multiRefresh');assert.equal(r.projects.length,2);assert.equal((await ok(uid,'projectAccess',{projectId:p})).projectRole,'manager');
 await db.doc('sitecamV8Projects/'+p).update({locked:true});r=await ok(uid,'multiRefresh');assert.equal(r.projects.length,1);assert.equal((await get(mirrorPath(p,uid))).active,false);
 await db.doc('sitecamV8Projects/'+p).update({locked:false});await ok(uid,'multiRefresh');await ok(uid,'projectAccess',{projectId:p});assert.equal((await get('sitecamV8MultiCredentials/'+f.personId)).hash,V.digest(f.code));
});

test('ambiguity, stale state and the project cap fail before writes',async()=>{
 const f=await fixture('ambig',1),p=f.projects[0].id;await db.doc(`sitecamV8Projects/${p}/personalInvites/second`).set({id:'second',role:'engineer',enabled:true,permanent:true,generation:0});
 await denied(admin,'peopleLink',{personId:f.personId,projectId:p,inviteId:'second'},'multi_project_ambiguous');
 await db.doc('sitecamV8PeopleLinks/'+S.linkKey(p,'second')).set({personId:f.personId,projectId:p,inviteId:'second'});
 const uid=device('ambiguous');await denied(uid,'join',{code:f.code},'multi_project_ambiguous');assert.equal(await get(memberPath(p,uid)),undefined);assert.equal((await get('sitecamV8MultiCredentials/'+f.personId)).uids.length,0);
 const cap=await fixture('cap',30);const extra='cap_project31';await db.doc('sitecamV8Projects/'+extra).set({name:'31',generation:0});await db.doc(`sitecamV8Projects/${extra}/personalInvites/x`).set({id:'x',role:'engineer'});
 await denied(admin,'peopleLink',{personId:cap.personId,projectId:extra,inviteId:'x'},'multi_project_limit');const r=await ok(device('cap'),'join',{code:cap.code});assert.equal(r.projects.length,30);assert.equal(r.deviceCount,1);
});

test('server gates cannot be overridden by the request and failed join attempts are rate limited',async()=>{
 const f=await fixture('gates',1),uid=device('gates');
 for(const [key,value] of [['VERCEL_ENV','production'],['SITECAM_MULTI_PILOT_PROJECT_ID','different'],['SITECAM_MULTI_RULES_VERSION','old'],['SITECAM_MULTI_PRODUCTION_PROJECT_ID',projectId]]){
  const old=process.env[key];process.env[key]=value;
  try{assert.equal((await ok(uid,'session')).multiProjectPilot,false);await denied(uid,'join',{code:f.code,multiProjectPilot:true,liveRevocationReady:true},'multi_pilot_disabled');await denied(admin,'multiRevoke',{personId:f.personId,revision:1,liveRevocationReady:true},'multi_pilot_disabled');}
  finally{if(old===undefined)delete process.env[key];else process.env[key]=old;}
 }
 const attacker=device('ratelimit');for(let i=0;i<10;i++)await denied(attacker,'multiPreflight',{code:'ST-'+'0'.repeat(32)},'invalid_code');await denied(attacker,'multiPreflight',{code:f.code},'join_rate');assert.equal((await get('sitecamV8JoinRate/'+attacker)).count,10);
});

test('per-project roles are enforced on writes and stale retries cannot bypass revocation',async()=>{
 const f=await fixture('writes'),uid=device('writes');await ok(uid,'join',{code:f.code});
 for(const p of f.projects)await db.doc(`sitecamV8Projects/${p.id}/drawings/d`).set({id:'d',name:'Drawing',active:true});
 const body={drawingId:'d',pinId:'issue',operationId:'create_1',description:'Test observation',state:'open',version:0,page:1,x:0.5,y:0.5};
 await denied(uid,'save',{...body,projectId:f.projects[1].id},'role_read_only');
 const p=f.projects[0].id;assert.equal((await ok(uid,'save',{...body,projectId:p})).pin.version,1);
 await denied(uid,'save',{...body,projectId:p,operationId:'close_1',version:1,state:'closed'},'role_approval_required');
 await db.doc(`sitecamV8Projects/${p}/personalInvites/${f.projects[0].inviteId}`).update({role:'manager'});await ok(uid,'multiRefresh');
 assert.equal((await ok(uid,'save',{...body,projectId:p,operationId:'close_1',version:1,state:'closed'})).pin.state,'closed');
 await ok(admin,'multiRevoke',{personId:f.personId,revision:1});
 await denied(uid,'save',{...body,projectId:p},'project_forbidden');
 await denied(uid,'detail',{projectId:p,drawingId:'d',pinId:'issue'},'project_forbidden');
 await denied(uid,'offlineGrant',{projectId:p,drawingId:'d'},'project_forbidden');
 assert.equal((await get(`sitecamV8Projects/${p}/drawings/d/pins/issue`)).version,2);
});

test('photo review and deletion require current project access, saved evidence and ownership',async()=>{
 const projectId='field_review',drawingId='d',pinId='issue';
 const author=device('field_author'),engineer=device('field_reviewer'),support=device('field_support');
 const vendor=device('field_vendor'),company=device('field_company');
 const drawing=`sitecamV8Projects/${projectId}/drawings/${drawingId}`;
 const batch=db.batch();
 batch.set(db.doc(`sitecamV8Projects/${projectId}`),{id:projectId,name:'Field',generation:0});
 batch.set(db.doc(drawing),{id:drawingId,name:'Drawing',active:true});
 for(const [id,projectRole] of [[author,'engineer'],[engineer,'engineer'],[support,'support']]){
  batch.set(db.doc(memberPath(projectId,id)),{uid:id,name:projectRole,projectRole,active:true,blocked:false,generation:0});
 }
 batch.set(db.doc(memberPath(projectId,vendor)),{uid:vendor,contractorPortal:true,active:false,blocked:true});
 batch.set(db.doc(`sitecamV8CompanyDevices/${company}`),{name:'Company manager',scope:'company',active:true});
 await batch.commit();
 const photo='data:image/jpeg;base64,/9j/2Q==';
 const scope={projectId,drawingId,pinId};
 const pin={...scope,version:0,operationId:'field_create',description:'Inspect joint',state:'open',page:1,x:.3,y:.4,before:photo};
 await ok(author,'save',pin);
 const approve={...scope,version:1,operationId:'field_approve',approveImprovement:true};
 await denied(engineer,'save',{...approve,after:photo},'pin_improvement_required');
 await ok(author,'save',{...pin,version:1,operationId:'field_improve',state:'progress',after:photo});
 await denied(engineer,'save',approve,'stale_version');
 approve.version=2;
 await denied(vendor,'save',approve,'project_forbidden');
 await denied(support,'save',approve,'role_read_only');
 await denied(engineer,'pinDelete',{...scope,version:2,operationId:'field_delete',createdById:engineer},'pin_delete_forbidden');
 const accepted=await ok(engineer,'save',{...approve,description:'Unrelated edit',before:'invalid-image'});
 assert.equal(accepted.pin.state,'closed');
 assert.equal(accepted.pin.description,pin.description);
 assert.equal(accepted.pin.createdById,author);
 assert.equal(accepted.pin.updatedById,engineer);
 assert.deepEqual(await get(`${drawing}/media/${pinId}`),{before:photo,after:photo});
 assert.equal((await get(`${drawing}/pins/${pinId}/events/field_approve`)).action,'pinApprove');
 assert.equal((await ok(engineer,'save',approve)).duplicate,true);
 await denied(engineer,'save',{...approve,version:3,operationId:'field_again'},'pin_already_approved');
 await denied(company,'pinDelete',{...scope,version:3,operationId:'field_company_delete'},'pin_delete_forbidden');
 assert.equal((await ok(author,'pinDelete',{...scope,version:3,operationId:'field_delete'})).pin.deleted,true);
 await ok(author,'save',{...pin,pinId:'second',after:photo});
 assert.equal((await ok(company,'save',{...approve,pinId:'second',version:1})).pin.state,'closed');
 assert.equal((await ok(admin,'pinDelete',{...scope,pinId:'second',version:2,operationId:'field_admin_delete'})).pin.deleted,true);
 await ok(company,'save',{...pin,pinId:'company_pin'});
 assert.equal((await ok(company,'pinDelete',{...scope,pinId:'company_pin',version:1,operationId:'field_own_delete'})).pin.deleted,true);
});

test('an old project code member can receive a personal code in place',async()=>{
 const projectId='legacy_member_codes',legacy=device('legacy_member'),other=device('legacy_peer');
 const code='SC-'+crypto.randomBytes(16).toString('hex').toUpperCase(),hash=V.digest(code);
 const setup=db.batch();
 setup.set(db.doc('sitecamV8Projects/'+projectId),{id:projectId,name:'Legacy project',generation:0});
 setup.set(db.doc('sitecamV8CodeSettings/'+projectId),{hash});
 setup.set(db.doc('sitecamV8Codes/'+hash),{projectId,expiresAt:0});
 await setup.commit();
 await ok(legacy,'join',{code,name:'Legacy engineer'});
 const {rows:[old]}=await ok(admin,'personnelProject',{projectId});
 const request={action:'issue',id:old.id,source:'member',group:'field',projectId,revision:old.revision};
 await denied(legacy,'personnelCode',request,'admin_required');
 const issued=await ok(admin,'personnelCode',request);
 assert.equal(issued.kept,true);
 assert.equal((await ok(legacy,'projectAccess',{projectId})).projectRole,'engineer');
 await ok(legacy,'join',{code:issued.code});
 await ok(other,'join',{code,name:'Legacy colleague'});
 await denied(legacy,'join',{code,name:'Legacy engineer'},'member_blocked');
 const ref={id:issued.row.id,source:'project',group:'field',projectId,revision:issued.row.revision};
 assert.equal((await ok(admin,'personnelCode',{...ref,action:'view'})).code,issued.code);
 await ok(admin,'personnelCode',{...ref,action:'revoke'});
 await denied(legacy,'projectAccess',{projectId},'project_forbidden');
 assert.equal((await ok(other,'projectAccess',{projectId})).projectRole,'engineer');
});

test('broken duplicate directory links cannot prevent device or full credential revocation',async()=>{
 const f=await fixture('emergency'),a=device('emergencyA'),b=device('emergencyB');await ok(a,'join',{code:f.code});await ok(b,'join',{code:f.code});
 const p=f.projects[0].id;await db.doc('sitecamV8PeopleLinks/'+S.linkKey(p,'duplicate')).set({personId:f.personId,projectId:p,inviteId:'duplicate'});
 assert.equal((await ok(admin,'multiStatus',{personId:f.personId})).projectWarning,'multi_project_ambiguous');
 await ok(admin,'multiDeviceRevoke',{personId:f.personId,revision:1,uid:a});await denied(a,'projectAccess',{projectId:p});await ok(b,'projectAccess',{projectId:p});
 await ok(admin,'multiRevoke',{personId:f.personId,revision:1});await denied(b,'projectAccess',{projectId:p});assert.equal((await get('sitecamV8MultiCredentials/'+f.personId)).enabled,false);
});

test('refresh racing with unlink or full revoke cannot restore removed grants',async()=>{
 const f=await fixture('race'),uid=device('race');await ok(uid,'join',{code:f.code});const p=f.projects[0];
 await Promise.all([ok(uid,'multiRefresh'),ok(admin,'peopleUnlink',{personId:f.personId,projectId:p.id,inviteId:p.inviteId})]);
 await denied(uid,'projectAccess',{projectId:p.id});assert.equal((await get(mirrorPath(p.id,uid))).active,false);
 await Promise.all([ok(uid,'multiRefresh'),ok(admin,'multiRevoke',{personId:f.personId,revision:1})]);
 for(const x of f.projects){await denied(uid,'projectAccess',{projectId:x.id});assert.equal((await get(mirrorPath(x.id,uid))).active,false);}
 assert.equal((await get('sitecamV8MultiDevices/'+uid)).active,false);
});

test('legacy administrative member operations cannot overwrite an orphan shared mirror',async()=>{
 const f=await fixture('mirror',1),p=f.projects[0].id,uid=device('mirror');const legacy={id:p,uid,name:'Legacy',active:true,blocked:false,generation:0,projectRole:'engineer',roleVersion:0};
 await db.doc(memberPath(p,uid)).set(legacy);await db.doc(mirrorPath(p,uid)).set({...legacy,multiRevision:1});
 await denied(admin,'memberSave',{projectId:p,uid,active:false},'personal_manage_code');
 await denied(admin,'memberRoleSave',{projectId:p,uid,projectRole:'manager',roleVersion:0},'personal_manage_code');
 assert.deepEqual(await get(memberPath(p,uid)),legacy);
});
