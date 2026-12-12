'use strict';
// Stable directory identities with explicit, revocable project links.
const crypto=require('node:crypto'),c=require('./internal_core.cjs'),roles=require('./internal_roles.cjs'),S=require('./internal_multi_store.cjs'),P=require('./internal_multi_project.cjs');
async function handle({b,db,projects,at,actor,liveRevocationReady=false}){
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
 if(b.op==='peopleLink'||b.op==='peopleUnlink'){
  const personId=c.id(b.personId),projectId=c.id(b.projectId),inviteId=c.id(b.inviteId),key=S.linkKey(projectId,inviteId);
  return db.runTransaction(async t=>{
   const pr=projects.doc(projectId),lr=links.doc(key);
   const [person,p,invite,old,credential]=await Promise.all([t.get(people.doc(personId)),t.get(pr),t.get(pr.collection('personalInvites').doc(inviteId)),t.get(lr),t.get(db.collection('sitecamV8MultiCredentials').doc(personId))]);
   if(!person.exists)c.fail('not_found',404);
   if(old.exists&&old.data().personId!==personId)c.fail('people_already_linked',409);
   const r=credential.data();
   if(r?.activated===true&&liveRevocationReady!==true)c.fail('multi_activation_pending',409);
   if(b.op==='peopleUnlink'){
    if(!old.exists)c.fail('not_found',404);
    const grants=await S.activeGrants({db,projects,t,personId,uids:r?.uids||[]});
    S.suspend(t,grants.filter(g=>g.projectId===projectId),personId,at,'project_unlinked');
    t.delete(lr);return {ok:true};
   }
   if(!p.exists||!invite.exists)c.fail('not_found',404);
   if(!roles.assignable.includes(invite.data().role))c.fail('unsupported_role',409);
   const related=await t.get(links.where('personId','==',personId).limit(P.MAX_PROJECTS+1));
   if(related.docs.some(x=>x.id!==key&&x.data().projectId===projectId))c.fail('multi_project_ambiguous',409);
   if(related.size-(old.exists?1:0)>=P.MAX_PROJECTS)c.fail('multi_project_limit',409);
   t.set(lr,{personId,projectId,inviteId,updatedAt:at,updatedBy:actor});return {ok:true};
  });
 }
 c.fail('unknown_action');
}
module.exports={handle};
