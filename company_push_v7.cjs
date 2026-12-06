'use strict';
const crypto=require('node:crypto'),core=require('./company_core_v7.cjs');
const DAY=86400000,MAX=3;
const validToken=x=>typeof x==='string'&&/^[A-Za-z0-9_:\-.]{20,4096}$/.test(x);
const tokenId=t=>crypto.createHash('sha256').update(t).digest('hex');
const enabled=cfg=>typeof cfg.vapidKey==='string'&&/^[A-Za-z0-9_-]{80,100}$/.test(cfg.vapidKey);
const events={create:'new',assign:'new',submit:'review',approve:'approved',final:'closed',reject:'reject',reopen:'reopen'};
function recipients(p,i,action,actor,env=process.env){
 const all=new Set(core.recipients(p,i)),out=new Set();
 const company=()=>{for(const e of ['SITECAM_V7_ADMINS','SITECAM_V7_DEPARTMENT'].flatMap(k=>String(env[k]||'').split(',').map(core.email)))if(core.isEmail(e))out.add(e);};
 if(action==='submit'){for(const m of p.members)if(m.active&&['manager','foreman',i.type].includes(m.role)&&core.visible(p,{email:m.email},i))out.add(m.email);}
 else if(action==='approve'&&i.state==='siteApproved'){company();}
 else if(events[action]){for(const e of all)out.add(e);if(i.source==='company'&&['final','reject','reopen'].includes(action))company();const e=i.createdBy?.email;if(e&&['approve','final','reject','reopen'].includes(action))out.add(e);}
 return [...out].filter(e=>e!==actor&&core.visible(p,{email:e,orgRole:core.orgRole(e,env)},i)).slice(0,320);
}
async function register(db,u,token,now=Date.now()){
 if(!validToken(token))core.fail('invalid_push_token');const col=db.collection('sitecamV7PushDevices'),id=tokenId(token),ref=col.doc(id);
 await db.runTransaction(async t=>{const old=await t.get(ref),snap=await t.get(col.where('email','==',u.email).limit(MAX+1));const own=snap.docs.filter(d=>d.id!==id).sort((a,b)=>(b.data().updatedAt||0)-(a.data().updatedAt||0));for(const d of own.slice(MAX-1))t.delete(d.ref||col.doc(d.id));for(const d of own.slice(0,MAX-1))if(d.data().expiresAt<=now)t.delete(d.ref||col.doc(d.id));t.set(ref,{email:u.email,token,updatedAt:now,expiresAt:now+30*DAY});});return {registered:true,expiresAt:now+30*DAY};
}
async function unregister(db,u,token){if(!validToken(token))core.fail('invalid_push_token');const r=db.collection('sitecamV7PushDevices').doc(tokenId(token));await db.runTransaction(async t=>{const d=await t.get(r);if(d.exists&&d.data().email===u.email)t.delete(r);});return {registered:false};}
async function deliver(db,messaging,cfg,p,i,action,actor,now=Date.now()){
 if(!enabled(cfg)||!events[action])return {state:'disabled',accepted:0,failed:0};
 let accepted=0,failed=0;try{if(!messaging)throw Error('no messaging');const emails=recipients(p,i,action,actor),col=db.collection('sitecamV7PushDevices'),tokens=new Map();for(let n=0;n<emails.length;n+=30){const snap=await col.where('email','in',emails.slice(n,n+30)).limit(90).get();for(const d of snap.docs){const v=d.data();if(v.expiresAt>now&&emails.includes(v.email)&&validToken(v.token))tokens.set(v.token,{id:d.id,email:v.email,updatedAt:v.updatedAt});}}
 if(!tokens.size)return {state:'no_devices',accepted:0,failed:0};const list=[...tokens.keys()];for(let n=0;n<list.length;n+=100){const batch=list.slice(n,n+100),r=await messaging.sendEachForMulticast({tokens:batch,data:{sitecam:'v7',projectId:p.id,issueId:i.id,event:events[action],eventId:i.id+'-'+i.version},webpush:{headers:{TTL:'86400',Urgency:'normal'}}});accepted+=r.successCount;failed+=r.failureCount;await Promise.allSettled(r.responses.map(async (x,k)=>{if(x.success||x.error?.code!=='messaging/registration-token-not-registered')return;const old=tokens.get(batch[k]),ref=col.doc(old.id);await db.runTransaction(async t=>{const s=await t.get(ref);if(s.exists&&s.data().email===old.email&&s.data().updatedAt===old.updatedAt)t.delete(ref);});}));}return {state:failed?'partial':'sent',accepted,failed};
 }catch{return {state:'failed',accepted,failed};}
}
module.exports={enabled,validToken,tokenId,recipients,register,unregister,deliver};
