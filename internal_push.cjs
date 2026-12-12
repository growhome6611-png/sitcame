'use strict';
const crypto=require('node:crypto'),c=require('./internal_core.cjs');
const contractor=require('./internal_contractor.cjs');
const TTL=30*86400000, MAX=3, LIMIT=300;
const validToken=x=>typeof x==='string'&&/^[A-Za-z0-9_:\-.]{20,4096}$/.test(x);
const tokenId=x=>crypto.createHash('sha256').update(x).digest('hex');
const enabled=cfg=>typeof cfg.vapidKey==='string'&&/^[A-Za-z0-9_-]{87}$/.test(cfg.vapidKey);
const eligible=(m,p)=>!!m&&!!p&&m.active===true&&m.blocked===false&&m.contractorPortal!==true&&p.locked!==true&&p.archived!==true&&m.generation===(p.generation||0);
const sharedMember=m=>!!m&&['multiPersonId','multiInviteId','multiRevision','multiLinkKey'].some(k=>Object.hasOwn(m,k));
// Membership mirrors can lag revocation. Resolve the live shared credential before
// registering or sending; legacy memberships keep their existing eligibility policy.
async function authorized(db,projectId,uid,member,project,now=Date.now(),get){
 if(!eligible(member,project))return false;
 if(!sharedMember(member))return true;
 if(!db)return false;
 try{await require('./internal_multi_access.cjs').authorizeMember({db,projectId,uid,member,project,now,get});return true;}
 catch(e){if(e.status===400||e.status===403)return false;throw e;}
}
async function register(db,identity,b,now=Date.now()){
 if(!validToken(b.token))c.fail('invalid_push_token');
 const col=db.collection('sitecamV8PushDevices'),ref=col.doc(tokenId(b.token)),projects=db.collection('sitecamV8Projects');
 const portal=b.portal===true;if(portal&&identity.admin)c.fail('member_required',403);
 const ids=identity.admin?[]:Array.isArray(b.projects)?[...new Set(b.projects.map(c.id))]:[];
 if(ids.length>30||(!identity.admin&&!ids.length))c.fail('push_projects_required');
 return db.runTransaction(async t=>{
  const own=await t.get(col.where('uid','==',identity.uid).limit(MAX+1));
  if(own.size>MAX)c.fail('push_device_limit',409);
  await t.get(ref);
  if(!identity.admin){for(const p of ids){const pr=projects.doc(p);const [ps,ms]=await Promise.all([t.get(pr),t.get(pr.collection('members').doc(identity.uid))]);if(!ps.exists||!(portal?contractor.grantValid(ps.data(),ms.data()):await authorized(db,p,identity.uid,ms.data(),ps.data(),now,r=>t.get(r))))c.fail('project_forbidden',403);}}
  const others=own.docs.filter(d=>d.id!==ref.id).sort((a,b)=>(b.data().updatedAt||0)-(a.data().updatedAt||0));
  for(const d of others.slice(MAX-1))t.delete(d.ref||col.doc(d.id));
  // Same browser registration can move to a newly authenticated account; old owner cannot delete it.
  t.set(ref,{uid:identity.uid,admin:identity.admin,portal,token:b.token,projects:ids,expiresAt:now+TTL,updatedAt:now});
  return {registered:true,expiresAt:now+TTL,projects:ids};
 });
}
async function unregister(db,uid,token){if(!validToken(token))c.fail('invalid_push_token');const ref=db.collection('sitecamV8PushDevices').doc(tokenId(token));await db.runTransaction(async t=>{const s=await t.get(ref);if(s.data()?.uid===uid)t.delete(ref);});return {registered:false};}
async function deliver(db,messaging,cfg,projectId,n,eventId,now=Date.now()){
 if(!enabled(cfg)||!n)return {state:'disabled'};
 try{
  const pr=db.collection('sitecamV8Projects').doc(projectId),col=db.collection('sitecamV8PushDevices');
  const [ps,root,subs]=await Promise.all([pr.get(),db.collection('sitecamV8Control').doc('root').get(),col.where('projects','array-contains',projectId).limit(LIMIT+1).get()]);
  if(!ps.exists)return {state:'no_project'};
  // Fail closed if pilot cap exceeded; no silent partial recipient list.
  if(subs.size>LIMIT)return {state:'limit'};
  const p=ps.data();if(p.archived===true||p.locked===true)return {state:'disabled'};const admin=root.data(),adminSubs=admin?.email===cfg.admin&&admin.uid?await col.where('uid','==',admin.uid).limit(MAX+1).get():null;
  const candidates=[...subs.docs,...(adminSubs?.docs||[])].map(s=>s.data()).filter(v=>v.uid!==n.actorUid&&v.expiresAt>now&&validToken(v.token));
  const members=[...new Set(candidates.filter(v=>!v.admin).map(v=>v.uid))];
  const grants=new Map();if(p.locked!==true&&members.length){for(let i=0;i<members.length;i+=50){const batch=members.slice(i,i+50);const docs=await db.getAll(...batch.map(u=>pr.collection('members').doc(u)));docs.forEach((s,j)=>grants.set(batch[j],s.data()));}}
  const validMembers=new Set();for(let i=0;i<members.length;i+=8){await Promise.all(members.slice(i,i+8).map(async uid=>{if(await authorized(db,projectId,uid,grants.get(uid),p,now))validMembers.add(uid);}));}
  const tokens=[...new Set(candidates.filter(v=>v.portal!==true&&(v.admin?admin?.email===cfg.admin&&v.uid===admin.uid:validMembers.has(v.uid))).map(v=>v.token))];
  // Contractors must match the current issue assignment, not an untrusted request or stale notification.
  let portalTokens=[];
  if(candidates.some(v=>v.portal===true)){
   const dr=pr.collection('drawings').doc(n.drawingId),[ds,pi]=await Promise.all([dr.get(),dr.collection('pins').doc(n.pinId).get()]);
   const pin=pi.data();if(ds.data()?.active===true&&ds.data()?.archived!==true&&pin&&pin.version===n.version){
    portalTokens=[...new Set(candidates.filter(v=>v.portal===true&&!v.admin&&contractor.grantValid(p,grants.get(v.uid))&&contractor.allowedPin(pin,grants.get(v.uid))).map(v=>v.token))];
   }
  }
  if(!tokens.length&&!portalTokens.length)return {state:'no_devices'};
  const send=async(list,audience)=>list.length?messaging.sendEachForMulticast({tokens:list,data:{sitecam:'v8',p:projectId,d:n.drawingId,pin:n.pinId,page:String(n.page),eventId,...(audience?{audience}: {})},webpush:{headers:{TTL:'300'}}}):{successCount:0,failureCount:0};
  const results=await Promise.allSettled([send(tokens,''),send(portalTokens,'contractor')]);
  const accepted=results.reduce((a,r)=>a+(r.status==='fulfilled'?r.value.successCount:0),0),failed=results.reduce((a,r,i)=>a+(r.status==='fulfilled'?r.value.failureCount:(i?portalTokens:tokens).length),0);
  return {state:failed?'partial':'accepted',accepted,failed};
 }catch{return {state:'failed'};}
}
module.exports={enabled,register,unregister,deliver,eligible,validToken,authorized,sharedMember};
