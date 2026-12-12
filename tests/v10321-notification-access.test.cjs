'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const Push=require('../internal_push.cjs');
const Reminders=require('../internal_reminders.cjs');
const Personal=require('../internal_personal_codes.cjs');
const Company=require('../internal_company_roles.cjs');
const Contractor=require('../internal_contractor.cjs');
const now=Date.parse('2026-12-12T01:00:00Z');
const at=new Date(now).toISOString();
const projectPath='sitecamV8Projects/p';
const linkKey=crypto.createHash('sha256').update(JSON.stringify(['p','invite'])).digest('hex');
const cfg={vapidKey:'v'.repeat(87),admin:'admin@example.test'};
const token=uid=>uid+'-'.repeat(25);
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');

// Transactional test store: staged writes commit only after the callback succeeds,
// and a read after a write fails like Firestore. No real accounts or push tokens.
function store(entries=[]){
 const data=new Map(entries.map(([k,v])=>[k,structuredClone(v)]));
 let onRead=()=>{};
 const snap=path=>({id:path.split('/').at(-1),ref:ref(path),exists:data.has(path),data:()=>structuredClone(data.get(path))});
 function ref(path){return {path,id:path.split('/').at(-1),firestore:db,collection:name=>col(path+'/'+name),get:async()=>{onRead(path);return snap(path);},set:async(value,options)=>data.set(path,options?.merge?{...data.get(path),...structuredClone(value)}:structuredClone(value))};}
 function col(path,filters=[],limit=Infinity){return {path,doc:id=>ref(path+'/'+id),where:(field,op,value)=>col(path,[...filters,[field,op,value]],limit),limit:n=>col(path,filters,n),get:async()=>{onRead(path,filters);const docs=[...data.keys()].filter(key=>key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/')).map(snap).filter(s=>filters.every(([field,op,value])=>{const v=field.split('.').reduce((a,k)=>a?.[k],s.data());return op==='array-contains'?v?.includes(value):v===value;})).slice(0,limit);return {docs,size:docs.length};}};}
 const db={collection:col,getAll:async(...refs)=>Promise.all(refs.map(r=>r.get())),runTransaction:async fn=>{const writes=[];let writing=false;const out=await fn({get:r=>{assert.equal(writing,false,'transaction read after write');return r.get();},set:(r,v,o)=>{writing=true;writes.push([r,structuredClone(v),o]);},delete:r=>{writing=true;writes.push([r,null]);}});for(const [r,v,o] of writes){if(v===null)data.delete(r.path);else await r.set(v,o);}return out;}};
 return {db,data,onRead:fn=>{onRead=fn;}};
}
function fixture(){
 const f=store([
  [projectPath,{id:'p',name:'Project P',generation:0,locked:false,directoryVersion:1,directory:{engineers:['Engineer'],contractors:['Vendor']}}],
  [projectPath+'/drawings/d',{id:'d',active:true,name:'Drawing'}],
  [projectPath+'/drawings/d/pins/pin',{id:'pin',page:1,version:1,state:'open',management:{engineer:'Engineer',contractor:'Vendor',deadline:'2026-12-12'}}],
  [projectPath+'/personalInvites/invite',{id:'invite',name:'Engineer',role:'engineer',generation:0,enabled:true,permanent:true}],
  ['sitecamV8People/person',{id:'person',name:'Engineer',unit:'Works'}],
  ['sitecamV8PeopleLinks/'+linkKey,{personId:'person',projectId:'p',inviteId:'invite'}],
  ['sitecamV8MultiCredentials/person',{id:'person',enabled:true,revision:1,uids:['u1','u2','u3']}],
  [projectPath+'/reminderSettings/current',{version:1,enabled:true,contractorEnabled:false,directoryVersion:1,bindings:[{name:'Engineer',uid:'u1',generation:0}]}]
 ]);
 for(const uid of ['u1','u2','u3']){
  const m={id:'p',uid,name:'Engineer',projectName:'Project P',projectRole:'engineer',active:true,blocked:false,generation:0,multiPersonId:'person',multiInviteId:'invite',multiLinkKey:linkKey,multiRevision:1};
  f.data.set(projectPath+'/members/'+uid,m);
  f.data.set('sitecamV8Devices/'+uid+'/projects/p',structuredClone(m));
  f.data.set('sitecamV8MultiDevices/'+uid,{uid,personId:'person',revision:1,active:true});
 }
 const sends=[];
 const messaging={sendEachForMulticast:async message=>{sends.push(message);return {successCount:message.tokens.length,failureCount:0};}};
 return {...f,sends,messaging};
}
const notification={actorUid:'someoneElse',drawingId:'d',pinId:'pin',page:1,version:1};
const register=(f,uid='u1')=>Push.register(f.db,{uid,admin:false},{token:token(uid),projects:['p']},now);
const deliver=f=>Push.deliver(f.db,f.messaging,cfg,'p',notification,'event',now);

test('live shared access allows registration and sends a project notification',async()=>{
 const f=fixture();await register(f);assert.equal((await deliver(f)).accepted,1);assert.deepEqual(f.sends[0].tokens,[token('u1')]);
});
for(const [name,change] of [
 ['credential revoked',f=>f.data.get('sitecamV8MultiCredentials/person').enabled=false],
 ['credential rotated',f=>f.data.get('sitecamV8MultiCredentials/person').revision=2],
 ['device removed',f=>f.data.get('sitecamV8MultiCredentials/person').uids=['u2','u3']],
 ['project link removed',f=>f.data.delete('sitecamV8PeopleLinks/'+linkKey)],
 ['project profile disabled',f=>f.data.get(projectPath+'/personalInvites/invite').enabled=false],
 ['project role changed',f=>f.data.get(projectPath+'/personalInvites/invite').role='manager'],
 ['temporary profile expired',f=>Object.assign(f.data.get(projectPath+'/personalInvites/invite'),{permanent:false,expiresAt:now-1})],
 ['invalid permanent flag',f=>Object.assign(f.data.get(projectPath+'/personalInvites/invite'),{permanent:'yes',expiresAt:now-1})],
 ['empty identity marker',f=>f.data.get(projectPath+'/members/u1').multiPersonId=''],
 ['orphan shared markers',f=>delete f.data.get(projectPath+'/members/u1').multiPersonId],
 ['forged link key',f=>f.data.get(projectPath+'/members/u1').multiLinkKey='wrong'],
 ['project locked',f=>f.data.get(projectPath).locked=true]
])test('push fails closed after '+name+' even when the mirror stays active',async()=>{
 const f=fixture();await register(f);change(f);
 await assert.rejects(register(f),e=>e.status===403);
 const result=await deliver(f);assert.equal(f.sends.length,0);assert(['no_devices','disabled'].includes(result.state),result.state);
});

test('legacy project notification behavior is unchanged',async()=>{
 const f=fixture();const m=f.data.get(projectPath+'/members/u1');for(const k of ['multiPersonId','multiInviteId','multiLinkKey','multiRevision'])delete m[k];
 f.data.delete('sitecamV8MultiDevices/u1');f.data.delete('sitecamV8MultiCredentials/person');
 await register(f);assert.equal((await deliver(f)).accepted,1);
});

test('daily reminders fan out to all current shared devices of the bound project profile',async()=>{
 const f=fixture();for(const uid of ['u1','u2','u3'])await register(f,uid);
 const preview=await Reminders.preview(f.db,cfg,'p','2026-12-12',now);
 assert.deepEqual(preview.recipients.map(x=>x.uid).sort(),['u1','u2','u3']);
 assert.equal((await Reminders.run(f.db,f.messaging,cfg,'p',now)).accepted,3);
 assert.deepEqual(f.sends.flatMap(s=>s.tokens).sort(),['u1','u2','u3'].map(token));
 f.sends.length=0;f.data.get('sitecamV8MultiCredentials/person').enabled=false;
 assert.equal((await Reminders.preview(f.db,cfg,'p','2026-12-12',now)).recipients.length,0);
 assert.equal((await Reminders.run(f.db,f.messaging,cfg,'p',now+86400000)).accepted,0);
 assert.equal(f.sends.length,0);
});

test('daily reminder claim rechecks revocation after recipient scanning',async()=>{
 const f=fixture();await register(f);
 f.onRead((path,filters)=>{if(path==='sitecamV8PushDevices'&&filters?.some(([key])=>key==='uid'))f.data.get('sitecamV8MultiCredentials/person').enabled=false;});
 const result=await Reminders.run(f.db,f.messaging,cfg,'p',now);
 assert.equal(result.accepted,0);assert.equal(f.sends.length,0);
 assert.equal([...f.data.keys()].some(k=>k.includes('/reminderDeliveries/')),false);
});

test('revoked shared devices cannot be selected as daily reminder anchors',async()=>{
 const f=fixture();f.data.get('sitecamV8MultiCredentials/person').enabled=false;
 const pr=f.db.collection('sitecamV8Projects').doc('p');
 assert.equal((await Reminders.listSettings(pr,f.data.get(projectPath),f.db,now)).members.length,0);
 const txn=fn=>f.db.runTransaction(t=>fn(t,{proj:f.data.get(projectPath)}));
 await assert.rejects(Reminders.saveSettings(pr,txn,{enabled:true,version:1,directoryVersion:1,bindings:[{name:'Engineer',uid:'u1'}]},at,'admin',f.db,now),/invalid_reminder_binding/);
});

function legacyPersonal(f){
 const code='ST-'+'A'.repeat(32),hash=digest(code);
 f.data.set('sitecamV8PersonalCodes/'+hash,{projectId:'p',inviteId:'legacy'});
 f.data.set(projectPath+'/personalInvites/legacy',{id:'legacy',name:'Engineer',role:'engineer',enabled:true,permanent:true,hash,generation:0,uids:[]});
 return code;
}
test('legacy personal codes cannot overwrite a shared identity even after its binding is inactive',async()=>{
 for(const active of [true,false]){const f=fixture(),code=legacyPersonal(f);f.data.get('sitecamV8MultiDevices/u1').active=active;const before=structuredClone([...f.data]);
  await assert.rejects(Personal.redeem({db:f.db,projects:f.db.collection('sitecamV8Projects'),uid:'u1',code,at,now}),/multi_device_conflict/);
  assert.deepEqual([...f.data],before);
 }
});
for(const location of ['member','mirror'])test('legacy personal codes reject a '+location+' with any shared marker',async()=>{
 const f=fixture(),code=legacyPersonal(f);f.data.delete('sitecamV8MultiDevices/u1');f.data.delete(projectPath+'/members/u1');f.data.delete('sitecamV8Devices/u1/projects/p');
 f.data.set(location==='member'?projectPath+'/members/u1':'sitecamV8Devices/u1/projects/p',{active:true,blocked:false,multiPersonId:''});
 await assert.rejects(Personal.redeem({db:f.db,projects:f.db.collection('sitecamV8Projects'),uid:'u1',code,at,now}),/personal_device_conflict/);
});
test('legacy personal redemption still works on an unbound device',async()=>{
 const f=fixture(),code=legacyPersonal(f);
 const result=await Personal.redeem({db:f.db,projects:f.db.collection('sitecamV8Projects'),uid:'legacyDevice',code,at,now});
 assert.equal(result.projectRole,'engineer');assert.equal(f.data.get(projectPath+'/members/legacyDevice').personalId,'legacy');
});
test('company code cannot convert a shared device even when its project mirrors are absent',async()=>{
 const f=fixture(),code='CT-'+'B'.repeat(32),hash=digest(code);
 f.data.set('sitecamV8CompanyCodes/'+hash,{profileId:'company'});f.data.set('sitecamV8CompanyProfiles/company',{id:'company',name:'Boss',title:'Director',enabled:true,permanent:true,hash,uids:[]});
 f.data.delete('sitecamV8Devices/u1/projects/p');f.data.get('sitecamV8MultiDevices/u1').active=false;
 await assert.rejects(Company.redeem({db:f.db,uid:'u1',code,at,now}),/multi_device_conflict/);
 assert.equal(f.data.has('sitecamV8CompanyDevices/u1'),false);
});
test('manual contractor grant cannot replace a shared device identity',async()=>{
 const f=fixture();f.data.delete(projectPath+'/members/u1');f.data.delete('sitecamV8Devices/u1/projects/p');
 await assert.rejects(Contractor.handle({b:{op:'contractorGrant',projectId:'p',uid:'u1',name:'Someone',contractor:'Vendor'},db:f.db,uid:'admin',isAdmin:true,anon:false,at,now,projects:f.db.collection('sitecamV8Projects')}),/multi_device_conflict/);
});
test('a malformed shared/contractor hybrid never authorizes contractor access',()=>{
 const f=fixture(),m={contractorPortal:true,portalEnabled:true,active:false,blocked:true,generation:0,contractorName:'Vendor'};
 assert.equal(Contractor.grantValid(f.data.get(projectPath),m),true);
 for(const marker of ['multiPersonId','multiInviteId','multiRevision','multiLinkKey'])assert.equal(Contractor.grantValid(f.data.get(projectPath),{...m,[marker]:null}),false);
});
