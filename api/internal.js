'use strict';
const crypto=require('node:crypto'), roles=require('../internal_roles.cjs'),company=require('../internal_company_roles.cjs');
const RELEASE='10.3.21';
const multiAccess=require('../internal_multi_access.cjs');
function loadModules(){return {reminders:require('../internal_reminders.cjs'),hist:require('../internal_history.cjs'),assignment:require('../internal_assignment.cjs'),push:require('../internal_push.cjs'),c:require('../internal_core.cjs'),d:require('../drawing_core_v7.cjs'),mig:require('../internal_migration_core.cjs')};}
function offlinePublicKey(){try{const pem=process.env.SITECAM_OFFLINE_SIGNING_PRIVATE_KEY;if(!pem)return null;const key=crypto.createPrivateKey(pem);if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')return null;const {kty,crv,x,y}=crypto.createPublicKey(key).export({format:'jwk'});return {kty,crv,x,y};}catch{return null;}}
function config(){const e=process.env;if(!e.SITECAM_V8_WEB_CONFIG||!e.SITECAM_V8_SERVICE_ACCOUNT||!e.SITECAM_V8_ORIGIN||!e.SITECAM_V8_ADMIN)return null;const web=JSON.parse(e.SITECAM_V8_WEB_CONFIG),service=JSON.parse(e.SITECAM_V8_SERVICE_ACCOUNT);if(!web.apiKey||!web.authDomain||!web.appId||web.projectId!==service.project_id||!/^https:\/\/[^/]+$/.test(e.SITECAM_V8_ORIGIN))throw Error('configuration_invalid');if(e.SITECAM_V7_WEB_CONFIG&&JSON.parse(e.SITECAM_V7_WEB_CONFIG).projectId===web.projectId)throw Error('use_separate_pilot');return {web:Object.fromEntries(['apiKey','authDomain','projectId','appId','messagingSenderId'].filter(k=>typeof web[k]==='string').map(k=>[k,web[k]])),service,vapidKey:e.SITECAM_V8_VAPID_KEY||'',origin:e.SITECAM_V8_ORIGIN,admin:require('../internal_core.cjs').email(e.SITECAM_V8_ADMIN)};}
function deps(cfg){const a=require('firebase-admin/app');const app=a.getApps().find(x=>x.name==='sitecam-v8-'+cfg.web.projectId)||a.initializeApp({credential:a.cert(cfg.service)},'sitecam-v8-'+cfg.web.projectId);return {auth:require('firebase-admin/auth').getAuth(app),db:require('firebase-admin/firestore').getFirestore(app),drive:require('../drawing_drive_v7.cjs'),messaging:require('firebase-admin/messaging').getMessaging(app)};}
function makeHandler(getConfig=config,getDeps=deps){return async(req,res)=>{res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');const reply=(n,v)=>res.status(n).json(v);try{let modules;try{modules=loadModules();}catch(e){console.error('SiteCam module initialization:',e?.code||e?.name||'unknown');return reply(503,{error:'server_module_error',release:RELEASE});}const {reminders,hist,assignment,push,c,d,mig}=modules;if(req.query?.reminders==='daily'){const stopAt=Date.now()+55000;const result=await require('../internal_reminder_schedule.cjs').dispatch(req,getConfig,getDeps);let feishu={state:'disabled'};try{const f=require('../internal_feishu.cjs');if(process.env.VERCEL_ENV==='production'){const cfg=getConfig();if(cfg)feishu=await f.scheduled(getDeps(cfg).db,{stopAt});}}catch{feishu={state:'unconfirmed_or_failed'};}return reply(result.state==='incomplete'?503:200,{...result,feishu});}const cfg=getConfig();if(req.query?.reminders==='1'){
 if(req.method!=='GET')c.fail('method_forbidden',405);
 if(process.env.VERCEL_ENV!=='preview'||!reminders.authorized(process.env.SITECAM_RC8_REMINDER_SECRET,req.headers.authorization))c.fail('reminder_forbidden',403);
 if(!cfg)c.fail('not_configured',503);const {db,messaging}=getDeps(cfg);return reply(200,await reminders.run(db,messaging,cfg,c.id(req.query.projectId)));
 }if(req.method==='GET'){if(req.query?.pushWorker==='1'){res.setHeader('Content-Type','application/javascript; charset=utf-8');return res.status(200).send('self.SITECAM_V8_CONFIG='+JSON.stringify(cfg&&push.enabled(cfg)?cfg.web:null).replace(/</g,'\\u003c')+';');}return reply(200,{release:RELEASE,configured:!!cfg,...(cfg?{config:cfg.web,vapidKey:push.enabled(cfg)?cfg.vapidKey:'',offlinePublicKey:offlinePublicKey()}:{})});}if(!cfg)c.fail('not_configured',503);if(req.method!=='POST'||req.headers.origin!==cfg.origin)c.fail('origin_forbidden',403);let b=req.body;if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object'||JSON.stringify(b).length>(b.op==='migrationPin'?200000:160000))c.fail('invalid_body');const token=String(req.headers.authorization||'');if(!/^Bearer [A-Za-z0-9._-]{20,10000}$/.test(token))c.fail('login_required',401);const {auth,db,drive,messaging}=getDeps(cfg);let claims;try{claims=await auth.verifyIdToken(token.slice(7),true)}catch{c.fail('invalid_login',401)}const adminIdentity=await require('../internal_admin_identity.cjs').resolve(db,claims,cfg.admin);
const isAdmin=adminIdentity.allowed,owner=adminIdentity.owner;
const anon=claims.firebase?.sign_in_provider==='anonymous';
if(!isAdmin&&!anon)c.fail('member_required',403);
const uid=c.id(claims.uid),actor=isAdmin?adminIdentity.email:uid,role=isAdmin?'admin':'member';
const root=db.collection('sitecamV8Control').doc('root');
const mine=db.collection('sitecamV8Devices').doc(uid).collection('projects');
const projects=db.collection('sitecamV8Projects'),codes=db.collection('sitecamV8Codes'),secrets=db.collection('sitecamV8CodeSettings');
const at=new Date().toISOString(),now=Date.now();
const multiProjectPilot=require('../internal_multi_pilot.cjs').enabled(cfg);
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const requireAdmin=()=>{if(!isAdmin)c.fail('admin_required',403);};
if(b.op==='translationStatus'||b.op==='translationSaveKey'){
 requireAdmin();
 return reply(200,await require('../internal_translation.cjs').settings({b,db,actor,at}));
}
if(b.op==='translationBatch')requireAdmin();
if(['feishuStatus','feishuPreview','feishuSend','feishuConfigure','feishuRemove'].includes(b.op)){requireAdmin();return reply(200,await require('../internal_feishu.cjs').manual({b,db}));}
const companyRecord=isAdmin?null:(await company.grants(db).doc(uid).get()).data();
const companyActive=company.active(companyRecord);
if(b.op==='companyCatalog'){if(!companyActive)c.fail('project_forbidden',403);const rows=await projects.limit(301).get();if(rows.size>300)c.fail('catalog_limit',409);if(!company.active((await company.grants(db).doc(uid).get()).data()))c.fail('project_forbidden',403);return reply(200,{items:rows.docs.filter(r=>r.data().archived!==true&&r.data().locked!==true).map(r=>({id:r.id,name:r.data().name}))});}
if(typeof b.op==='string'&&b.op.startsWith('company'))return reply(200,await company.admin({b,db,isAdmin,at,now}));
// Company identities use a limited set of project operations. Ownership and approval are checked in the transaction.
if(companyRecord&&!['session','join','pushUnregister','projectAccess','drawingChunk','detail','pinHistory','save','pinDelete'].includes(b.op))c.fail('role_read_only',403);
if(b.op==='session'){
 if(owner)await db.runTransaction(async t=>{const s=await t.get(root);if(s.data()?.uid!==uid||s.data()?.email!==cfg.admin)t.set(root,{uid,email:cfg.admin});});
 return reply(200,{uid,role,multiProjectPilot,email:isAdmin?actor:'',...(isAdmin?{adminOwner:owner}:{}),...(companyRecord?{companyIdentity:true,company:companyActive?company.identity(companyRecord):null}:{})});
}
if(b.op==='pushRegister'){if(!push.enabled(cfg))c.fail('push_not_configured',503);return reply(200,await push.register(db,{uid,admin:isAdmin},b,now));}
if(b.op==='pushUnregister')return reply(200,await push.unregister(db,uid,b.token));
if(typeof b.op==='string'&&b.op.startsWith('contractor'))return reply(200,await require('../internal_contractor.cjs').handle({b,db,uid,isAdmin,anon,at,projects,mine,drive,cfg,messaging,now}));
// The pilot is enabled only for an explicitly configured Preview Firebase project.
if(['multiStatus','multiIssue','multiRevoke','multiDeviceRevoke'].includes(b.op)){
 requireAdmin();
 if(b.op!=='multiStatus'&&!multiProjectPilot)c.fail('multi_pilot_disabled',403);
 return reply(200,await require('../internal_multi_credentials.cjs').manage({b,db,isAdmin,actor,at,now,liveRevocationReady:multiProjectPilot}));
}
if(b.op==='multiRefresh'){
 if(!anon)c.fail('anonymous_required',403);
 if(!multiProjectPilot)c.fail('multi_pilot_disabled',403);
 return reply(200,await require('../internal_multi_enrollment.cjs').refresh({db,projects,uid,now}));
}
if(['peopleList','peopleSave','peopleLink','peopleUnlink'].includes(b.op)){
 requireAdmin();
 if(b.op==='peopleUnlink'&&!multiProjectPilot)c.fail('multi_pilot_disabled',403);
 return reply(200,await require('../internal_people.cjs').handle({b,db,projects,at,actor,now,liveRevocationReady:multiProjectPilot}));
}
if(typeof b.op==='string'&&b.op.startsWith('personnel')){
 requireAdmin();
 return reply(200,await require('../internal_personnel.cjs').handle({b,db,projects,owner,ownerEmail:cfg.admin,actor,at,now,multiProjectPilot}));
}
if(b.op==='catalogProjects'){requireAdmin();const rows=await projects.limit(301).get();if(rows.size>300)c.fail('catalog_limit',409);return reply(200,{items:rows.docs.map(r=>{const x=r.data();return {id:r.id,name:x.name,archived:x.archived===true};})});}
if(b.op==='join'||b.op==='multiPreflight'){
 if(!anon)c.fail('anonymous_required',403);
 // Failed attempts must commit before the code is checked. Limit per Firebase UID.
 const rate=db.collection('sitecamV8JoinRate').doc(uid);
 const permitted=await db.runTransaction(async t=>{const old=(await t.get(rate)).data()||{};const fresh=now-(old.start||0)>=600000;const count=fresh?0:old.count||0;if(count>=10)return false;t.set(rate,{start:fresh?now:old.start,count:count+1});return true;});
 if(!permitted)c.fail('join_rate',429);
 if(b.op==='multiPreflight'){
  if(!multiProjectPilot)c.fail('multi_pilot_disabled',403);
  if(companyRecord)c.fail('company_device_conflict',409);
  const code=String(b.code||'').trim().toUpperCase();
  const result=await require('../internal_multi_enrollment.cjs').inspect({db,projects,uid,code,now});
  return reply(200,{eligibleCount:result.eligible.length,excludedCount:result.excluded.length,deviceCount:result.deviceCount,maxDevices:3});
 }
 const code=String(b.code||'').trim().toUpperCase();if(company.codePattern.test(code))return reply(200,await company.redeem({db,uid,code,at,now}));if(companyRecord)c.fail('company_device_conflict',409);const personal=require('../internal_personal_codes.cjs');
 if(require('../internal_multi_credentials.cjs').codePattern.test(code)&&(await db.collection('sitecamV8MultiCodes').doc(hash(code)).get()).exists){
  if(!multiProjectPilot)c.fail('multi_pilot_disabled',403);
  return reply(200,await require('../internal_multi_enrollment.cjs').redeem({db,projects,uid,code,now}));
 }
 if(personal.codePattern.test(code))return reply(200,await personal.redeem({db,projects,uid,code,at,now}));if(!/^SC-[A-F0-9]{32}$/.test(code))c.fail('invalid_code',403);const name=c.text(b.name,100,true);
 const result=await db.runTransaction(async t=>{
  if((await t.get(company.grants(db).doc(uid))).exists)c.fail('company_device_conflict',409);
  if((await t.get(db.collection('sitecamV8MultiDevices').doc(uid))).exists)c.fail('multi_device_conflict',409);
  const ref=codes.doc(hash(code)),entry=(await t.get(ref)).data();if(!entry||entry.expiresAt&&entry.expiresAt<=now)c.fail('invalid_code',403);
  const pr=projects.doc(c.id(entry.projectId)),mr=pr.collection('members').doc(uid),ur=mine.doc(pr.id);
  const [ps,ms,ss,ds]=await Promise.all([t.get(pr),t.get(mr),t.get(secrets.doc(pr.id)),t.get(ur)]);const proj=ps.data(),old=ms.data();
  if(!proj||proj.archived===true||proj.locked===true||proj.personalOnly===true||ss.data()?.hash!==ref.id)c.fail('invalid_code',403);
  if(old?.blocked===true||old?.contractorPortal===true||old?.personalId||multiAccess.hasSharedIdentity(old)||multiAccess.hasSharedIdentity(ds.data()))c.fail('member_blocked',403);
  const rec={...old,uid,id:pr.id,name:old?.profileVersion>0?old.name:name,projectName:proj.name,active:true,blocked:false,generation:proj.generation||0,joinedAt:old?.joinedAt||at,updatedAt:at,...(!old?{projectRole:'engineer',roleVersion:0}:{})};
  t.set(mr,rec);t.set(ur,rec);return {projectId:pr.id,name:proj.name};
 });return reply(200,result);
}
const pr=projects.doc(c.id(b.projectId)),mr=pr.collection('members').doc(uid);
if(typeof b.op==='string'&&b.op.startsWith('personal'))return reply(200,await require('../internal_personal_codes.cjs').adminHandle({b,db,pr,isAdmin,at,now,actor}));
async function access(t=null){const get=r=>t?t.get(r):r.get();const ps=await get(pr),proj=ps.data();if(!proj||proj.archived===true)c.fail('not_found',404);if(isAdmin)return {proj,name:actor,projectRole:'admin'};if(companyRecord){const g=(await get(company.grants(db).doc(uid))).data();if(proj.locked===true||!company.active(g))c.fail('project_forbidden',403);return {proj,name:g.name,projectRole:'company',title:g.title};}const m=(await get(mr)).data();if(proj.locked===true||!m||m.contractorPortal===true||m.active!==true||m.blocked===true||m.generation!==(proj.generation||0))c.fail('project_forbidden',403);if(multiAccess.hasSharedIdentity(m)){
 const grant=await multiAccess.authorizeMember({db,projectId:pr.id,uid,member:m,project:proj,now:Date.now(),get});
 return {proj,name:m.name,projectRole:grant.role,title:m.title||''};
 }return {proj,name:m.name,projectRole:roles.of(m),title:m.title||''};}
async function txn(fn){return db.runTransaction(async t=>{const a=await access(t);return fn(t,a);});}
if(b.op==='projectCreate'){requireAdmin();await db.runTransaction(async t=>{if((await t.get(pr)).exists)c.fail('id_used',409);t.set(pr,{id:pr.id,name:c.text(b.name,180,true),locked:false,generation:0,createdAt:at,createdBy:actor});});return reply(200,{ok:true});}
if(['projectRename','projectArchive','projectRestore'].includes(b.op)){
 requireAdmin();const name=b.op==='projectRename'?c.text(b.name,180,true):null;
 await db.runTransaction(async t=>{const ps=await t.get(pr),old=ps.data();if(!old)c.fail('not_found',404);
  if(b.op==='projectArchive'&&old.archived===true||b.op==='projectRestore'&&old.archived!==true)c.fail('catalog_state_changed',409);
  if(b.op==='projectRename'&&old.archived===true)c.fail('catalog_state_changed',409);
  const members=await t.get(pr.collection('members').limit(201));if(members.size>200)c.fail('catalog_limit',409);
  const refs=members.docs.map(m=>db.collection('sitecamV8Devices').doc(m.id).collection('projects').doc(pr.id));
  const devices=await Promise.all(refs.map(r=>t.get(r)));
  const patch=b.op==='projectRename'?{name}:b.op==='projectArchive'?{archived:true,locked:true,lockedBeforeArchive:old.locked===true,archivedAt:at,archivedBy:actor}:{archived:false,locked:old.lockedBeforeArchive===true,restoredAt:at,restoredBy:actor};
  t.set(pr,{...patch,catalogUpdatedAt:at,catalogUpdatedBy:actor},{merge:true});
  for(let i=0;i<members.docs.length;i++){const m=members.docs[i];const d=devices[i];const v=b.op==='projectRename'?{projectName:name}:{archivedProject:b.op==='projectArchive'};t.set(m.ref,v,{merge:true});if(d.exists)t.set(refs[i],v,{merge:true});}
 });return reply(200,{ok:true});
}
if(b.op==='catalogDrawings'){requireAdmin();await access();const rows=await pr.collection('drawings').limit(501).get();if(rows.size>500)c.fail('catalog_limit',409);return reply(200,{items:rows.docs.map(r=>{const x=r.data();return {id:r.id,name:x.name,active:x.active===true,archived:x.archived===true};}).filter(x=>x.active||x.archived)});}
if(b.op==='codeRotate'||b.op==='codeDelete'||b.op==='projectLock'){
 requireAdmin();const sr=secrets.doc(pr.id),newCode='SC-'+crypto.randomBytes(16).toString('hex').toUpperCase();
 const result=await txn(async(t,{proj})=>{
  const old=(await t.get(sr)).data(),gen=proj.generation||0;
  if(b.op==='projectLock'){if(typeof b.locked!=='boolean')c.fail('invalid_lock');t.set(pr,{...proj,locked:b.locked});return {ok:true};}
  if(b.op==='codeRotate'&&proj.personalOnly===true)c.fail('personal_only',409);if(typeof b.reset!=='boolean')c.fail('invalid_reset');
  let expiresAt=0;if(b.op==='codeRotate'){if(![0,1,7,30,90].includes(b.days))c.fail('invalid_expiry');expiresAt=b.days?now+b.days*86400000:0;}
  if(old?.hash)t.delete(codes.doc(old.hash));
  if(b.op==='codeRotate'){const h=hash(newCode);t.set(codes.doc(h),{projectId:pr.id,expiresAt});t.set(sr,{hash:h,expiresAt,updatedAt:at});}else t.delete(sr);
  if(b.reset)t.set(pr,{...proj,generation:gen+1});
  return b.op==='codeRotate'?{code:newCode,expiresAt}:{ok:true};
 });return reply(200,result);
}
if(b.op==='codeInfo'){requireAdmin();await access();const s=(await secrets.doc(pr.id).get()).data();return reply(200,{active:!!s&&(!s.expiresAt||s.expiresAt>now),expiresAt:s?.expiresAt||0});}
if(b.op==='memberDirectory'){
 requireAdmin();const {proj}=await access();
 return reply(200,await require('../internal_member_directory.cjs').list(pr,proj,b,now));
}
if(b.op==='memberProfileSave'){
 requireAdmin();
 const result=await txn((t,{proj})=>require('../internal_member_directory.cjs').save({t,db,pr,project:proj,b,at,actor}));
 return reply(200,result);
}
if(b.op==='members'){requireAdmin();const {proj}=await access();const s=await pr.collection('members').limit(301).get();return reply(200,{members:s.docs.slice(0,300).map(x=>({...x.data(),valid:x.data().active===true&&x.data().generation===(proj.generation||0)&&proj.locked!==true})),limited:s.size>300});}
if(b.op==='memberSave'){requireAdmin();const target=c.id(b.uid);if(typeof b.active!=='boolean')c.fail('invalid_member');await txn(async(t,{proj})=>{const m=pr.collection('members').doc(target),u=db.collection('sitecamV8Devices').doc(target).collection('projects').doc(pr.id),[ms,us]=await Promise.all([t.get(m),t.get(u)]),old=ms.data();if(!old)c.fail('not_found',404);if(old.personalId||multiAccess.hasSharedIdentity(old)||multiAccess.hasSharedIdentity(us.data()))c.fail('personal_manage_code',409);if(old.contractorPortal===true)c.fail('portal_use_grant',409);const rec={...old,active:b.active,blocked:!b.active,personnelArchived:b.active?false:old.personnelArchived===true,generation:b.active?(proj.generation||0):old.generation,updatedAt:at};t.set(m,rec);t.set(u,rec);});return reply(200,{ok:true});}
if(b.op==='memberRoleSave'){requireAdmin();const target=c.id(b.uid);const result=await txn(async(t)=>{const m=pr.collection('members').doc(target),u=db.collection('sitecamV8Devices').doc(target).collection('projects').doc(pr.id);const [ms,us]=await Promise.all([t.get(m),t.get(u)]);const old=ms.data();if(!old||!us.exists||us.data().contractorPortal===true)c.fail('role_invalid_member',409);if(old.personalId||multiAccess.hasSharedIdentity(old)||multiAccess.hasSharedIdentity(us.data()))c.fail('personal_manage_code',409);const patch=roles.assignment(old,b,actor,at);t.set(m,patch,{merge:true});t.set(u,patch,{merge:true});return patch;});return reply(200,result);}
if(b.op==='reminderSettings'){requireAdmin();const {proj}=await access();return reply(200,await reminders.listSettings(pr,proj,db,now));}
if(b.op==='reminderSave'){requireAdmin();return reply(200,await reminders.saveSettings(pr,txn,b,at,actor,db,now));}
if(b.op==='reminderPreview'){requireAdmin();await access();const result=await reminders.preview(db,cfg,pr.id,require('../internal_management.cjs').dayVN(now),now);return reply(200,{...result,scheduler:require('../internal_reminder_schedule.cjs').status(pr.id),projectId:pr.id});}
if(b.op==='directorySave'){requireAdmin();const result=await txn(async(t,{proj})=>{const patch=assignment.directoryUpdate(proj,b,actor,at);t.set(pr,patch,{merge:true});return assignment.directoryOf({...proj,...patch});});return reply(200,result);}
if(b.op==='projectAccess'){const a=await access();return reply(200,{name:a.name,project:a.proj,projectRole:a.projectRole,title:a.title||''});}
if(b.op==='offlineGrant'){
 if(companyRecord||(isAdmin&&!owner)||(!isAdmin&&!anon))c.fail('role_read_only',403);
 const a=await access();
 const key=process.env.SITECAM_OFFLINE_SIGNING_PRIVATE_KEY;
 if(!key)c.fail('offline_signing_not_configured',503);
 const {issueOfflineGrant}=require('../internal_offline_grant.cjs');
 let drawing=null;
 if(b.drawingId!==undefined){const dr=pr.collection('drawings').doc(c.id(b.drawingId));const snap=await dr.get(),row=snap.data();if(!snap.exists||row.active!==true||row.archived===true)c.fail('not_found',404);drawing={id:dr.id,name:row.name,size:row.size};}
 const current=await access();
 if(current.projectRole!==a.projectRole||(current.proj.generation||0)!==(a.proj.generation||0))c.fail('stale_project_role',409);
 // Backdate the signed validity window by two minutes for slow device clocks.
 // Keep the signed eight-hour interval; never extend the server expiry.
 const grant=issueOfflineGrant({uid,projectId:pr.id,role:current.projectRole,generation:current.proj.generation||0,privateKey:key,now:Date.now()-120000,drawing});
 return reply(200,grant);
}
const a=await access();
if(b.op==='folderList'){requireAdmin();if(!/^[A-Za-z0-9_-]{10,150}$/.test(b.folderId||''))c.fail('invalid_folder');const list=await drive.listFolder(b.folderId);const registered=await db.collection('sitecamV8DrawingFiles').where('projectId','==',pr.id).get();const old=registered.docs.map(x=>x.data());const rows=list.files.map(f=>{const name=String(f.name||'PDF').slice(0,180),drawingId='drive_'+hash(JSON.stringify([f.id,f.version,f.md5Checksum])).slice(0,48);let status='new';try{c.drawingRecord({drawingId,name,fileId:f.id},f);}catch{status='invalid';}if(status!=='invalid'){const same=old.filter(x=>x.fileId===f.id);if(same.some(x=>x.driveVersion===f.version&&x.md5===f.md5Checksum))status='existing';else if(same.length)status='revision';}return {name,fileId:f.id,drawingId,status,version:f.version||'',md5:f.md5Checksum||''};});return reply(200,{files:rows,truncated:list.truncated});}
if(b.op==='migrationDrawing'){
 requireAdmin();const md5=mig.md5(b.md5);if(!Number.isSafeInteger(b.size)||b.size<5||b.size>d.MAX)c.fail('drawing_invalid_file');if(!/^[A-Za-z0-9_-]{10,150}$/.test(b.fileId||''))c.fail('invalid_drawing');const meta=await drive.meta(b.fileId),drawingId='drive_'+hash(JSON.stringify([b.fileId,meta.version,meta.md5Checksum])).slice(0,48),rec=c.drawingRecord({drawingId,name:b.name,fileId:b.fileId},meta);if(rec.md5!==md5||rec.size!==b.size)c.fail('migration_pdf_mismatch',409);const files=db.collection('sitecamV8DrawingFiles');const result=await txn(async(t)=>{const matches=(await t.get(files.where('projectId','==',pr.id))).docs.map(x=>x.data()).filter(x=>x.md5===md5&&x.size===b.size);if(matches.length){if(matches.length!==1||matches[0].fileId!==rec.fileId||matches[0].driveVersion!==rec.driveVersion)c.fail('migration_drawing_ambiguous',409);const existing=pr.collection('drawings').doc(c.id(matches[0].drawingId));const ex=await t.get(existing);if(!ex.exists||ex.data().active!==true)c.fail('migration_drawing_ambiguous',409);return {drawingId:existing.id,reused:true};}const ref=pr.collection('drawings').doc(drawingId),sec=files.doc(pr.id.length+'_'+pr.id+drawingId);const [r,s]=await Promise.all([t.get(ref),t.get(sec)]);if(r.exists||s.exists)c.fail('id_used',409);t.set(ref,{id:drawingId,name:rec.name,size:rec.size,active:true,createdAt:at});t.set(sec,{...rec,projectId:pr.id,drawingId});return {drawingId,reused:false};});return reply(200,result);
}
const dr=pr.collection('drawings').doc(c.id(b.drawingId));const secret=db.collection('sitecamV8DrawingFiles').doc(pr.id.length+'_'+pr.id+dr.id);
if(['drawingRename','drawingArchive','drawingRestore'].includes(b.op)){
 requireAdmin();const name=b.op==='drawingRename'?c.text(b.name,180,true):null;
 await txn(async t=>{const [ds,ss]=await Promise.all([t.get(dr),t.get(secret)]);const old=ds.data(),file=ss.data();if(!old||!file||file.projectId!==pr.id||file.drawingId!==dr.id)c.fail('not_found',404);
  if(b.op==='drawingRestore'?(old.archived!==true||old.active===true):old.active!==true)c.fail('catalog_state_changed',409);
  const patch=b.op==='drawingRename'?{name}:b.op==='drawingArchive'?{active:false,archived:true,archivedAt:at,archivedBy:actor}:{active:true,archived:false,restoredAt:at,restoredBy:actor};
  t.set(dr,{...patch,catalogUpdatedAt:at,catalogUpdatedBy:actor},{merge:true});if(name!==null)t.set(secret,{name},{merge:true});
 });return reply(200,{ok:true});
}
if(b.op==='drawingRegister'){requireAdmin();if(!/^[a-zA-Z0-9_-]{10,150}$/.test(b.fileId||''))c.fail('invalid_drawing');const rec=c.drawingRecord(b,await drive.meta(b.fileId));if(b.expectedVersion!==undefined&&(rec.driveVersion!==b.expectedVersion||rec.md5!==b.expectedMd5))c.fail('drawing_changed',409);await txn(async t=>{const [p,r,s]=await Promise.all([t.get(pr),t.get(dr),t.get(secret)]);if(!p.exists)c.fail('not_found',404);if(r.exists||s.exists)c.fail('id_used',409);t.set(dr,{id:dr.id,name:rec.name,size:rec.size,active:true,createdAt:at});t.set(secret,{...rec,projectId:pr.id,drawingId:dr.id});});return reply(200,{ok:true});}
const ds=await dr.get();if(!ds.exists||ds.data().active!==true)c.fail('not_found',404);
if(b.op==='translationBatch')return reply(200,await require('../internal_translation.cjs').translate({b,db,dr,txn,at}));
if(b.op==='drawingChunk'){const s=(await secret.get()).data();if(!s||s.projectId!==pr.id||s.drawingId!==dr.id)c.fail('not_found',404);const end=d.offset(s,b.offset);d.checkMeta(s,await drive.meta(s.fileId));const buf=await drive.bytes(s,b.offset,end);d.checkMeta(s,await drive.meta(s.fileId));if(buf.length!==end-b.offset+1)c.fail('drawing_range_error',503);await access();if(b.binary===true){res.setHeader('Content-Type','application/octet-stream');res.setHeader('X-SiteCam-PDF-Offset',String(b.offset));return res.status(200).send(buf);}return reply(200,{data:buf.toString('base64'),offset:b.offset});}
if(b.op==='migrationPin'){
 requireAdmin();const v=mig.normalize(b),ref=dr.collection('pins').doc(v.pinId),pic=dr.collection('media').doc(v.pinId),ledger=pr.collection('migrationPins').doc(v.pinId);const result=await txn(async t=>{const [draw,sec,p,l]=await Promise.all([t.get(dr),t.get(secret),t.get(ref),t.get(ledger)]);if(!draw.exists||draw.data().active!==true||sec.data()?.md5!==v.source.pdfMd5||sec.data()?.projectId!==pr.id||sec.data()?.drawingId!==dr.id)c.fail('migration_pdf_mismatch',409);if(l.exists){const x=l.data();if(x.drawingId!==dr.id||x.signature!==v.signature||!p.exists)c.fail('migration_conflict',409);return {status:'existing',pinId:v.pinId};}if(p.exists)c.fail('migration_conflict',409);const next={...v.next,createdAt:mig.importedDate(v.source.foundAt,at),updatedAt:at,updatedBy:actor,createdById:actor,updatedById:actor,hasBefore:!!v.before,hasAfter:!!v.after,legacyImported:true,legacyCode:v.source.code.slice(0,100)};t.set(ref,next);if(v.before||v.after)t.set(pic,{...(v.before?{before:v.before}:{}),...(v.after?{after:v.after}:{})});t.set(ledger,{drawingId:dr.id,signature:v.signature,source:v.source,importedAt:at,importedBy:actor});return {status:'created',pinId:v.pinId};});return reply(200,result);
}
if(b.op==='warningRegister')return reply(200,await hist.register({b,dr,txn:fn=>txn((t,g)=>{roles.check(g.projectRole,'warning');return fn(t,g);}),uid,at}));
const pin=dr.collection('pins').doc(c.id(b.pinId)),media=dr.collection('media').doc(pin.id);if(b.op==='detail'){const [p,m]=await Promise.all([pin.get(),media.get()]);if(!p.exists||p.data().deleted===true)c.fail('not_found',404);const legacy=p.data().legacyImported?(await pr.collection('migrationPins').doc(pin.id).get()).data():null;await access();return reply(200,{pin:p.data(),media:m.data()||{},...(legacy?.drawingId===dr.id?{legacy:legacy.source}:{})});}
if(b.op==='pinHistory'){if(!(await pin.get()).exists)c.fail('not_found',404);const result=await hist.history(pin,b);await access();return reply(200,result);}
if(b.op==='pinDelete'||b.op==='pinRestore'){const event=pin.collection('events').doc(c.id(b.operationId));const result=await txn(async(t,grant)=>{const [draw,p,ev]=await Promise.all([t.get(dr),t.get(pin),t.get(event)]);if(!draw.exists||draw.data().active!==true)c.fail('not_found',404);if(ev.exists){if(ev.data().by!==actor||ev.data().action!==b.op)c.fail('operation_used',409);return {pin:p.data(),duplicate:true};}const old=p.data();roles.check(grant.projectRole,b.op==='pinRestore'?'restore':'delete',old,b);const next=c.lifecycle(old,b,actor,isAdmin,grant.name,at);t.set(pin,next);t.set(event,{by:actor,name:grant.name,at,version:next.version,previous:old,next,action:b.op,photoChanged:{before:false,after:false}});return {pin:next};});return reply(200,result);}
if(b.op==='save'){
 const event=pin.collection('events').doc(c.id(b.operationId));
 const approving=b.approveImprovement===true,action=approving?'pinApprove':null;
 const before=approving?'':c.photo(b.before),after=approving?'':c.photo(b.after);
 const result=await txn(async(t,grant)=>{
  const [draw,p,m,ev]=await Promise.all([t.get(dr),t.get(pin),t.get(media),t.get(event)]);
  if(!draw.exists||draw.data().active!==true)c.fail('not_found',404);
  if(ev.exists){
   if(ev.data().by!==actor||(ev.data().action||null)!==action)c.fail('operation_used',409);
   return {duplicate:true,pin:p.data()};
  }
  const old=p.data(),pics=m.data()||{};
  roles.check(grant.projectRole,approving?'approveImprovement':'save',old,b,actor);
  if(!approving)c.version(old,b.version);
  const next=approving?c.approveImprovement(old,b.version,pics.after,actor,grant.name,at):c.pin(b,old,grant.name,at);
  if(old?.translations&&old.description===next.description)next.translations=old.translations;
  if(!old&&next.pinCode){
   const codeRef=dr.collection('pinCodes').doc(String(next.page)+'_'+next.pinCode),used=await t.get(codeRef);
   if(used.exists&&used.data().pinId!==pin.id)c.fail('pin_code_conflict',409);
   t.set(codeRef,{pinId:pin.id});
  }
  if(before)pics.before=before;
  if(after)pics.after=after;
  if(!approving){next.updatedById=actor;next.createdById=old?.createdById||actor;}
  next.hasBefore=!!pics.before;
  next.hasAfter=!!pics.after;
  t.set(pin,next);
  if(before||after)t.set(media,pics);
  t.set(event,{by:actor,name:grant.name,at,version:next.version,previous:old||null,next,...(action?{action}:{}),photoChanged:{before:!!before,after:!!after}});
  const notification=c.notification(next,old,{before,after,uid,name:grant.name,drawingId:dr.id,drawingName:draw.data().name});
  let eventId='';
  if(notification){
   eventId=hash(JSON.stringify([dr.id,pin.id,next.version]));
   t.set(pr.collection('notifications').doc(eventId),notification);
  }
  return {pin:next,notification,eventId};
 });
 const {notification,eventId,...saved}=result;
 const delivery=notification?await push.deliver(db,messaging,cfg,pr.id,notification,eventId):{state:'skipped'};
 return reply(200,{...saved,push:delivery.state});
}
c.fail('unknown_action');}catch(e){if(!e.status)console.error('SiteCam internal request:',e?.code||e?.name||'unknown');return reply(e.status||500,{error:e.status?e.message:'server_error',release:RELEASE});}};}
module.exports=makeHandler();module.exports.makeHandler=makeHandler;
