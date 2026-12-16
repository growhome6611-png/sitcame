import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pinVisual,pinLifecycle} from '../internal_pin_style.mjs';

const require=createRequire(import.meta.url);
const directory=require('../internal_member_directory.cjs');
const {authorize}=require('../internal_multi_access.cjs');
const {digest}=require('../internal_code_vault.cjs');

test('colors follow the lifecycle and keep the original type for an untreated pin',()=>{
 const old='2000-01-01',future='2099-01-01';
 const mk=(state,deadline,hasAfter=false)=>({state,hasAfter,management:{issueType:'safety',deadline}});
 assert.equal(pinVisual(mk('open',future)).color,'#dc2626');
 assert.equal(pinVisual(mk('progress',future,true)).color,'#1762b5');
 assert.equal(pinVisual(mk('progress',old,true)).color,'#7331a1');
 assert.equal(pinVisual(mk('closed',old,true)).color,'#16834b');
 assert.equal(pinLifecycle({state:'open',localAfter:'data:image/jpeg;base64,AAAA'}),'improved');
 assert.equal(pinLifecycle({state:'open',deadline:'2026-12-17'},'2026-12-17'),'initial');
});

function fixture(){
 const records=new Map();
 const stamp='2026-12-17T06:00:00.000Z';
 const pr={id:'p1',generation:0,directoryVersion:1,directory:{engineers:['Tên ban đầu'],contractors:['Đội A']}};
 const root='sitecamV8Projects/p1';
 const doc=path=>({path,id:path.split('/').at(-1),collection:name=>col(path+'/'+name)});
 const col=path=>{
  const query=(start='',limit=Infinity)=>({
   startAfter:ref=>query(ref.id,limit),limit:n=>query(start,n),
   get:async()=>{
    const docs=[...records.keys()].filter(k=>k.startsWith(path+'/')&&k.slice(path.length+1).indexOf('/')<0)
     .sort().map(doc).filter(ref=>ref.id>start).slice(0,limit).map(snap);
    return {docs,size:docs.length};
   }
  });
  return {doc:id=>doc(path+'/'+id),orderBy:()=>query(),limit:n=>query('',n)};
 };
 const snap=ref=>({ref,id:ref.id,exists:records.has(ref.path),data:()=>structuredClone(records.get(ref.path))});
 const t={get:async ref=>ref.get?ref.get():snap(ref),
  set:(ref,value,{merge}={})=>records.set(ref.path,{...(merge?records.get(ref.path):{}),...value})};
 const db={collection:col},projectRef=doc(root);
 const key=digest(JSON.stringify(['p1','invite']));
 const fields={name:'Tên ban đầu',title:'Kỹ sư',category:'Kỹ thuật',updatedAt:stamp};
 const profile={...fields,id:'invite',enabled:true,permanent:true,generation:0,uids:['unit1'],role:'engineer',hash:'server-only',vault:'server-only'};
 const grants={
  unit1:{personalId:'invite',personalHash:'server-only',active:true,blocked:false},
  unit2:{multiPersonId:'person',multiInviteId:'invite',multiLinkKey:key,multiRevision:2,active:true,blocked:false},
  historical:{multiPersonId:'person',multiInviteId:'invite',multiLinkKey:key,multiRevision:1,active:false,blocked:true},
  unit3:{personalId:'different',active:true,blocked:false},
 };
 records.set(root,pr);
 records.set(root+'/personalInvites/invite',profile);
 records.set('sitecamV8PeopleLinks/'+key,{personId:'person',projectId:'p1',inviteId:'invite'});
 records.set('sitecamV8MultiCredentials/person',{id:'person',enabled:true,revision:2,uids:['unit2','historical','unit3']});
 const member=uid=>root+'/members/'+uid,mirror=uid=>'sitecamV8Devices/'+uid+'/projects/p1';
 for(const [uid,grant] of Object.entries(grants)){
  const row={...fields,uid,id:'p1',projectRole:'engineer',roleVersion:1,generation:0,...grant};
  records.set(member(uid),row);records.set(mirror(uid),row);
 }
 const save=b=>directory.save({t,db,pr:projectRef,project:pr,b,actor:'admin',at:'2026-12-17T07:01:00.000Z'});
 return {records,pr,projectRef,save,member,mirror,root,key,stamp};
}

test('project roster pages through every device without returning code material',async()=>{
 const f=fixture();
 for(let i=0;i<102;i++)f.records.set(f.member('device'+String(i).padStart(3,'0')),{uid:'x',name:'Member '+i,personalHash:'never-return',generation:0});
 const first=await directory.list(f.projectRef,f.pr,{kind:'member'},Date.now());
 const last=await directory.list(f.projectRef,f.pr,{kind:'member',cursor:first.next},Date.now());
 const profiles=await directory.list(f.projectRef,f.pr,{kind:'profile'},Date.now());
 assert.equal(first.items.length,100);
 assert.equal(last.items.length,6);
 assert.equal(last.next,null);
 assert.equal(new Set([...first.items,...last.items].map(x=>x.id)).size,106);
 assert.doesNotMatch(JSON.stringify([first,last,profiles]),/server-only|never-return|personalHash|vault/);
});

test('profile edit updates authoritative role and mirrors without reactivating old or unrelated grants',async()=>{
 const f=fixture();
 const [{id,revision}]=(await directory.list(f.projectRef,f.pr,{kind:'profile'},Date.now())).items;
 const payload={id,revision,kind:'profile',role:'supervisor',name:'Tên mới',title:'Chỉ huy trưởng',category:'Công trường'};
 await f.save(payload);
 const updated=f.records.get(f.root+'/personalInvites/invite');
 assert.equal(updated.hash,'server-only');
 assert.equal(updated.role,'supervisor');
 assert.deepEqual(f.records.get(f.root).directory.engineers,['Tên ban đầu','Tên mới']);
 for(const uid of ['unit1','unit2','historical']){
  const row=f.records.get(f.member(uid));
  assert.deepEqual(row,f.records.get(f.mirror(uid)));
  assert.equal(row.name,'Tên mới');
  assert.equal(row.projectRole,'supervisor');
  assert.equal(row.roleVersion,2);
  assert.equal(row.active,uid!=='historical');
 }
 assert.equal(f.records.get(f.member('unit3')).name,'Tên ban đầu');
 assert.equal(authorize({uid:'unit2',member:f.records.get(f.member('unit2')),project:f.pr,invite:updated,credential:f.records.get('sitecamV8MultiCredentials/person'),link:f.records.get('sitecamV8PeopleLinks/'+f.key)}).role,'supervisor');
 await assert.rejects(f.save(payload),/stale_member_profile/);
 const current=(await directory.list(f.projectRef,f.pr,{kind:'profile'},Date.now())).items[0];
 await assert.rejects(f.save({...payload,revision:current.revision,role:'admin'}),/invalid_account_type/);
 const target=(await directory.list(f.projectRef,f.pr,{kind:'member'},Date.now())).items.find(x=>x.id==='unit2');
 await assert.rejects(f.save({...payload,kind:'member',id:'unit2',revision:target.revision}),/personal_manage_code/);
});

test('a direct project account can be edited without granting a contractor extra permissions',async()=>{
 const f=fixture(),uid='legacy',at=f.stamp;
 const row={id:'p1',uid,name:'Thành viên',active:true,blocked:false,generation:0,joinedAt:at,updatedAt:at};
 f.records.set(f.member(uid),row);f.records.set(f.mirror(uid),row);
 const contractor={...row,uid:'vendor',contractorPortal:true,portalEnabled:true,contractorName:'Đội A',active:false,blocked:true};
 f.records.set(f.member('vendor'),contractor);f.records.set(f.mirror('vendor'),contractor);
 const rows=(await directory.list(f.projectRef,f.pr,{kind:'member'},Date.now())).items;
 await f.save({kind:'member',id:uid,revision:rows.find(v=>v.id===uid).revision,role:'support',name:'Tên sửa',title:'Hỗ trợ'});
 assert.equal(f.records.get(f.member(uid)).projectRole,'support');
 assert.deepEqual(f.records.get(f.member(uid)),f.records.get(f.mirror(uid)));
 await assert.rejects(f.save({kind:'member',id:'vendor',revision:rows.find(v=>v.id==='vendor').revision,role:'engineer',name:'Nhà thầu'}),/invalid_account_type/);
 assert.deepEqual(f.records.get(f.member('vendor')),contractor);
});
