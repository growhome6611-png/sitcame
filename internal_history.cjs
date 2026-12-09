'use strict';
const c=require('./internal_core.cjs'),mg=require('./internal_management.cjs');
function normalize(b){
 const noticeId=c.id(b.noticeId);if(!Array.isArray(b.keys)||b.keys.length<1||b.keys.length>15)c.fail('invalid_notice_keys');
 const keys=b.keys.map(k=>{if(!k||!Number.isSafeInteger(k.version)||k.version<1||!Number.isInteger(k.page)||k.page<1||k.page>10000)c.fail('invalid_notice_keys');return {id:c.id(k.id),version:k.version,page:k.page};}).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(keys.map(k=>k.id)).size!==keys.length)c.fail('invalid_notice_keys');
 const type=b.type;if(!['quality','safety','progress'].includes(type))c.fail('invalid_notice_type');
 const driveId=b.driveId||'';if(typeof driveId!=='string'||driveId&&!/^[A-Za-z0-9_-]{10,150}$/.test(driveId))c.fail('invalid_notice_drive');
 return {noticeId,keys,code:c.text(b.code,100,true),name:c.text(b.name,250,true),contractor:c.text(b.contractor,100,true),engineer:c.text(b.engineer,100,true),type,driveId};
}
async function register({b,dr,txn,uid,at}){
 const {driveId,...fixed}=normalize(b),ref=dr.collection('warnings').doc(fixed.noticeId);
 return txn(async(t,grant)=>{
  const [draw,existing]=await Promise.all([t.get(dr),t.get(ref)]);if(!draw.exists||draw.data().active!==true)c.fail('not_found',404);
  const old=existing.data();let next;
  if(old){if(old.uid!==uid||!require('node:util').isDeepStrictEqual(old.fixed,fixed))c.fail('notice_conflict',409);if(old.driveId&&driveId&&old.driveId!==driveId)c.fail('notice_conflict',409);if(old.driveId||!driveId)return {notice:old,duplicate:true};next={...old,driveId,updatedAt:at};}
  else{const snaps=await Promise.all(fixed.keys.map(k=>t.get(dr.collection('pins').doc(k.id))));for(const [i,s] of snaps.entries()){const p=s.data(),k=fixed.keys[i];if(!p||p.deleted||p.version!==k.version||p.page!==k.page)c.fail('stale_notice_pin',409);try{mg.checkNotice([{pin:p}],fixed)}catch{c.fail('notice_pin_mismatch',409)}}next={fixed,uid,by:grant.name,createdAt:at,updatedAt:at,driveId};}
  t.set(ref,next);for(const k of fixed.keys)t.set(dr.collection('pins').doc(k.id).collection('warnings').doc(fixed.noticeId),{noticeId:fixed.noticeId,code:fixed.code,name:fixed.name,contractor:fixed.contractor,engineer:fixed.engineer,type:fixed.type,by:next.by,createdAt:next.createdAt,updatedAt:next.updatedAt,driveId:next.driveId,version:k.version});return {notice:next};
 });
}
function eventView(e){const {previous:p,next:n}=e;return {version:e.version,at:e.at,by:e.name||'',previous:p?{state:p.state,deleted:!!p.deleted,description:p.description,management:p.management||null,hasBefore:!!p.hasBefore,hasAfter:!!p.hasAfter}:null,next:n?{state:n.state,deleted:!!n.deleted,description:n.description,management:n.management||null,hasBefore:!!n.hasBefore,hasAfter:!!n.hasAfter}:null,photoChanged:e.photoChanged||null};}
async function history(pin,b){const cursor=b.beforeVersion;if(cursor!==undefined&&(!Number.isSafeInteger(cursor)||cursor<1))c.fail('invalid_history_cursor');let q=pin.collection('events').orderBy('version','desc');if(cursor!==undefined)q=q.startAfter(cursor);const [e,w]=await Promise.all([q.limit(51).get(),pin.collection('warnings').orderBy('createdAt','desc').limit(51).get()]);const events=e.docs.slice(0,50).map(s=>eventView(s.data()));return {events,moreEvents:e.size>50,nextVersion:e.size>50?events.at(-1).version:null,warnings:w.docs.slice(0,50).map(s=>s.data()),moreWarnings:w.size>50};}
module.exports={normalize,register,eventView,history};
