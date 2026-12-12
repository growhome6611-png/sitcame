'use strict';
// Administrative directory only. Never grants access, rotates codes or merges device identities.
const crypto=require('node:crypto'),c=require('./internal_core.cjs');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
async function handle({b,db,projects,at,actor}){
 const people=db.collection('sitecamV8People'),links=db.collection('sitecamV8PeopleLinks');
 if(b.op==='peopleList'){
  const [ps,ls]=await Promise.all([people.limit(1001).get(),links.limit(3001).get()]);
  if(ps.size>1000||ls.size>3000)c.fail('people_limit',409);
  return {items:ps.docs.map(x=>({id:x.id,name:x.data().name,unit:x.data().unit,updatedAt:x.data().updatedAt})),links:ls.docs.map(x=>{const v=x.data();return {personId:v.personId,projectId:v.projectId,inviteId:v.inviteId};})};
 }
 if(b.op==='peopleSave'){
  const name=c.text(b.name,100,true),unit=c.text(b.unit,100,true),id=b.personId?c.id(b.personId):'person_'+crypto.randomBytes(16).toString('hex');
  return db.runTransaction(async t=>{const r=people.doc(id),old=await t.get(r);if(b.personId&&!old.exists)c.fail('not_found',404);t.set(r,{id,name,unit,updatedAt:at,updatedBy:actor,...(!old.exists?{createdAt:at}:{})},{merge:true});return {id};});
 }
 if(b.op==='peopleLink'){
  const personId=c.id(b.personId),projectId=c.id(b.projectId),inviteId=c.id(b.inviteId),key=digest(JSON.stringify([projectId,inviteId]));
  return db.runTransaction(async t=>{const pr=projects.doc(projectId),lr=links.doc(key);const [person,p,invite,old]=await Promise.all([t.get(people.doc(personId)),t.get(pr),t.get(pr.collection('personalInvites').doc(inviteId)),t.get(lr)]);
   if(!person.exists||!p.exists||!invite.exists)c.fail('not_found',404);
   if(old.exists&&old.data().personId!==personId)c.fail('people_already_linked',409);
   t.set(lr,{personId,projectId,inviteId,updatedAt:at,updatedBy:actor});return {ok:true};});
 }
 c.fail('unknown_action');
}
module.exports={handle};
