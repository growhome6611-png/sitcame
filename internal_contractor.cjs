'use strict';
// Restricted contractor portal: deliberately no normal membership or direct Firestore reads.
const c=require('./internal_core.cjs');
const mg=require('./internal_management.cjs');
const crypto=require('node:crypto');
const sharedMember=m=>!!m&&['multiPersonId','multiInviteId','multiRevision','multiLinkKey'].some(k=>Object.hasOwn(m,k));
function grantValid(p,m){return !!p&&p.archived!==true&&p.locked!==true&&!!m&&!sharedMember(m)&&m.contractorPortal===true&&m.portalEnabled===true&&m.active===false&&m.blocked===true&&m.generation===(p.generation||0)&&typeof m.contractorName==='string'&&m.contractorName.length>0&&Array.isArray(p.directory?.contractors)&&p.directory.contractors.includes(m.contractorName);}
function allowedPin(p,m){return !!p&&p.deleted!==true&&mg.current(p).contractor===m.contractorName;}
function compact(code){const s=String(code||''),m=/^(\d{1,9})-([A-Z0-9]{1,11})$/.exec(s);if(!m)return s;let h=2166136261;for(const a of m[2])h=Math.imul(h^a.charCodeAt(0),16777619)>>>0;const n=h%702;return m[1]+(n<26?String.fromCharCode(65+n):String.fromCharCode(65+Math.floor((n-26)/26),65+(n-26)%26));}
function view(p){
 const a=mg.current(p),position=[p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)?{x:p.x,y:p.y}:{};
 return {id:p.id,page:p.page,...position,code:p.pinCode?compact(p.pinCode):null,description:p.description,state:p.state,version:p.version,createdAt:p.createdAt,updatedAt:p.updatedAt||'',resolvedAt:p.resolvedAt||'',deadline:a.deadline,contractor:a.contractor,issueType:a.issueType,severity:a.severity,hasBefore:!!p.hasBefore,hasAfter:!!p.hasAfter};
}
const profile=(id,p,m)=>({id,name:p.name,contractor:m.contractorName,memberName:m.name,category:m.category||'',title:m.title||'',fullDrawings:m.fullDrawings===true,generation:p.generation||0});
async function handle({b,db,uid,isAdmin,anon,at,projects,mine,drive,cfg,messaging,now}){
 const admin=()=>{if(!isAdmin)c.fail('admin_required',403);};
 const member=()=>{if(!anon||isAdmin)c.fail('member_required',403);};
 if(b.op==='contractorProjects'){
  member();const s=await mine.where('contractorPortal','==',true).limit(51).get();if(s.size>50)c.fail('portal_limit',409);
  const items=[];for(const d of s.docs){const pr=projects.doc(d.id);const [p,m]=await Promise.all([pr.get(),pr.collection('members').doc(uid).get()]);if(grantValid(p.data(),m.data()))items.push(profile(d.id,p.data(),m.data()));}return {items};
 }
 const pr=projects.doc(c.id(b.projectId)), mr=pr.collection('members').doc(uid);
 async function access(t){member();const get=r=>t?t.get(r):r.get();const [ps,ms]=await Promise.all([get(pr),get(mr)]);if(!grantValid(ps.data(),ms.data()))c.fail('portal_forbidden',403);return ms.data();}
 if(b.op==='contractorOfflineGrant'){
  member();const [ps,ms]=await Promise.all([pr.get(),mr.get()]),p=ps.data(),m=ms.data();
  if(!grantValid(p,m))c.fail('portal_forbidden',403);
  const privateKey=process.env.SITECAM_OFFLINE_SIGNING_PRIVATE_KEY;
  if(!privateKey)c.fail('offline_signing_not_configured',503);
  const {issueOfflineGrant}=require('./internal_offline_grant.cjs');
  return issueOfflineGrant({uid,projectId:pr.id,role:'contractor',generation:p.generation||0,now:Date.now()-120000,privateKey,contractor:profile(pr.id,p,m)});
 }
 if(b.op==='contractorGrant'||b.op==='contractorRevoke'){
  admin();const target=c.id(b.uid),mref=pr.collection('members').doc(target),uref=db.collection('sitecamV8Devices').doc(target).collection('projects').doc(pr.id);
  return db.runTransaction(async t=>{const [ps,ms,us,cs,shared]=await Promise.all([t.get(pr),t.get(mref),t.get(uref),t.get(db.collection('sitecamV8CompanyDevices').doc(target)),t.get(db.collection('sitecamV8MultiDevices').doc(target))]),p=ps.data(),old=ms.data();if(cs.exists)c.fail('company_device_conflict',409);if(shared.exists)c.fail('multi_device_conflict',409);if(!p||p.archived===true)c.fail('not_found',404);
   if(old?.personalId||us.data()?.personalId||sharedMember(old)||sharedMember(us.data()))c.fail('personal_manage_code',409);
   if((old&&old.contractorPortal!==true)||(us.exists&&us.data().contractorPortal!==true))c.fail('portal_fresh_device_required',409);
   if(b.op==='contractorRevoke'){if(!old?.contractorPortal)c.fail('not_found',404);const patch={portalEnabled:false,active:false,blocked:true,updatedAt:at};t.set(mref,patch,{merge:true});t.set(uref,patch,{merge:true});return {ok:true};}
   const name=c.text(b.name,100,true),contractorName=c.text(b.contractor,100,true);if(!p.directory?.contractors?.includes(contractorName))c.fail('portal_invalid_contractor',400);if(p.locked===true)c.fail('project_forbidden',403);if(old?.contractorName&&old.contractorName!==contractorName)c.fail('portal_fresh_device_required',409);
   const rec={uid:target,id:pr.id,name,projectName:p.name,active:false,blocked:true,generation:p.generation||0,contractorPortal:true,portalEnabled:true,contractorName,joinedAt:old?.joinedAt||at,updatedAt:at};t.set(mref,rec);t.set(uref,rec);return {ok:true};
  });
 }
 if(b.op==='contractorDrawings'){
  const m=await access(),full=m.fullDrawings===true;
  const draws=await pr.collection('drawings').where('active','==',true).limit(101).get();
  if(draws.size>100)c.fail('portal_limit',409);
  const active=draws.docs.filter(d=>d.data().archived!==true).sort((a,b)=>String(a.data().name).localeCompare(String(b.data().name),'vi',{numeric:true})||a.id.localeCompare(b.id));
  const assigned=[];
  if(!full||b.preferAssigned===true){
   for(let i=0;i<active.length;i+=4){
    const matching=await Promise.all(active.slice(i,i+4).map(async d=>{
     const rows=await d.ref.collection('pins').where('management.contractor','==',m.contractorName).limit(201).get();
     if(!full&&rows.size>200)c.fail('portal_limit',409);
     return rows.docs.some(pin=>allowedPin(pin.data(),m))?d:null;
    }));
    assigned.push(...matching.filter(Boolean));
    if(full&&assigned.length)break;
   }
  }
  const end=await access();
  if(end.contractorName!==m.contractorName||(end.fullDrawings===true)!==full)c.fail('portal_forbidden',403);
  return {items:(full?active:assigned).map(d=>({id:d.id,name:d.data().name,...(full?{size:d.data().size,viewPdf:true}:{})})),preferredDrawingId:assigned[0]?.id||''};
 }
 const dr=pr.collection('drawings').doc(c.id(b.drawingId));
 async function drawing(t){const s=await (t?t.get(dr):dr.get());if(!s.exists||s.data().active!==true||s.data().archived===true)c.fail('not_found',404);return s.data();}
 if(b.op==='contractorDrawingChunk'){const m=await access();if(m.fullDrawings!==true)c.fail('portal_forbidden',403);await drawing();const d=require('./drawing_core_v7.cjs'),s=(await db.collection('sitecamV8DrawingFiles').doc(pr.id.length+'_'+pr.id+dr.id).get()).data();if(!s||s.projectId!==pr.id||s.drawingId!==dr.id)c.fail('not_found',404);const end=d.offset(s,b.offset);d.checkMeta(s,await drive.meta(s.fileId));const buf=await drive.bytes(s,b.offset,end);d.checkMeta(s,await drive.meta(s.fileId));if(buf.length!==end-b.offset+1)c.fail('drawing_range_error',503);const latest=await access();await drawing();if(latest.fullDrawings!==true||latest.contractorName!==m.contractorName)c.fail('portal_forbidden',403);return {data:buf.toString('base64'),offset:b.offset};}
 if(b.op==='contractorPins'){
  const m=await access();await drawing();const s=await dr.collection('pins').where('management.contractor','==',m.contractorName).limit(201).get();if(s.size>200)c.fail('portal_limit',409);const end=await access();await drawing();if(end.contractorName!==m.contractorName)c.fail('portal_forbidden',403);return {items:s.docs.map(x=>x.data()).filter(p=>allowedPin(p,m)).map(view)};
 }
 const pin=dr.collection('pins').doc(c.id(b.pinId)),media=dr.collection('media').doc(pin.id);
 if(b.op==='contractorDetail'){
  return db.runTransaction(async t=>{const m=await access(t);await drawing(t);const [p,s]=await Promise.all([t.get(pin),t.get(media)]);if(!allowedPin(p.data(),m))c.fail('not_found',404);return {pin:view(p.data()),media:{before:s.data()?.before||'',after:s.data()?.after||''}};});
 }
 if(b.op==='contractorSubmit'){
  const photo=c.photo(b.after);if(!photo)c.fail('invalid_photo');const operation=c.id(b.operationId),event=pin.collection('events').doc(operation),digest=crypto.createHash('sha256').update(photo).digest('hex');
  const result=await db.runTransaction(async t=>{const m=await access(t);const drawingInfo=await drawing(t);const [p,s,e]=await Promise.all([t.get(pin),t.get(media),t.get(event)]),old=p.data();if(!allowedPin(old,m))c.fail('not_found',404);
   if(e.exists){const v=e.data();if(v.by!==uid||v.action!=='contractorSubmit'||v.digest!==digest)c.fail('operation_used',409);return {pin:view(old),duplicate:true};}
   if(!['open','progress'].includes(old.state))c.fail('portal_closed',409);c.version(old,b.version);
   const next={...old,state:'progress',hasAfter:true,version:old.version+1,updatedAt:at,updatedBy:m.name,updatedById:uid};
   t.set(pin,next);t.set(media,{...(s.data()||{}),after:photo});t.set(event,{by:uid,name:m.name,at,version:next.version,previous:old,next,action:'contractorSubmit',digest,photoChanged:{before:false,after:true}});const notice=c.notification(next,old,{after:photo,uid,name:m.name,drawingId:dr.id,drawingName:drawingInfo.name});const eventId=crypto.createHash('sha256').update(JSON.stringify([dr.id,pin.id,next.version])).digest('hex');if(notice)t.set(pr.collection('notifications').doc(eventId),notice);return {pin:view(next),notice,eventId};
  });const {notice,eventId,...out}=result;if(notice&&cfg)await require('./internal_push.cjs').deliver(db,messaging,cfg,pr.id,notice,eventId,now);return out;
 }
 c.fail('unknown_action');
}
module.exports={handle,grantValid,allowedPin,view};
