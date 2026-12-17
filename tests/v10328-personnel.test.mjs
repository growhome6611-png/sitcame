import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {rowsFor,previewPersonnelRows} from '../internal_personnel_excel.mjs';
const require=createRequire(import.meta.url);
const {handle}=require('../internal_personnel.cjs');
const {resolve}=require('../internal_admin_identity.cjs');
const {makeHandler}=require('../api/internal.js');
const personal=require('../internal_personal_codes.cjs');
const company=require('../internal_company_roles.cjs');
const vault=require('../internal_code_vault.cjs');

function fixture(){
 const p='sitecamV8Projects/p1',data=new Map([[p,{id:'p1',name:'Công trình A',generation:0,locked:false,directory:{engineers:[],contractors:['Đội B']}}]]);
 let now=Date.parse('2026-12-17T04:00:00Z');
 function doc(path){return {id:path.split('/').at(-1),path,collection:name=>col(path+'/'+name),get:async()=>snap(path)};}
 function snap(path){return {id:path.split('/').at(-1),ref:doc(path),exists:data.has(path),data:()=>structuredClone(data.get(path))};}
 function col(path,filters=[],cap=Infinity,after=''){
  return {doc:id=>doc(path+'/'+id),limit:n=>col(path,filters,n,after),
   where:(key,op,value)=>col(path,[...filters,[key,value]],cap,after),
   orderBy:()=>col(path,filters,cap,after),startAfter:r=>col(path,filters,cap,r.id),
   get:async()=>{
    const docs=[...data.keys()].filter(k=>k.startsWith(path+'/')&&!k.slice(path.length+1).includes('/')).sort().map(snap)
     .filter(d=>d.id>after&&filters.every(([k,v])=>d.data()?.[k]===v)).slice(0,cap);
    return {docs,size:docs.length,empty:docs.length===0};
   }};
 }
 const db={collection:col,runTransaction:async fn=>{
  const writes=[];
  const r=await fn({
   get:ref=>{assert.equal(writes.length,0,'Firestore does not allow reads after writes');return ref.get();},
   set:(ref,v,{merge}={})=>writes.push(()=>data.set(ref.path,merge?{...data.get(ref.path),...structuredClone(v)}:structuredClone(v))),
   create:(ref,v)=>{assert(!data.has(ref.path));writes.push(()=>data.set(ref.path,structuredClone(v)));},
   delete:ref=>writes.push(()=>data.delete(ref.path)),
  });
  writes.forEach(commit=>commit());return r;
 }};
 const projects=col('sitecamV8Projects'),ownerEmail='owner@example.test';
 const call=(op,b={},context={})=>{now+=1000;return handle({b:{op,...b},db,projects,owner:true,ownerEmail,actor:ownerEmail,at:new Date(now).toISOString(),now,...context});};
 return {call,data,db,projects,p,ownerEmail,now:()=>now};
}
const info={group:'field',name:'Nguyễn Hà',title:'Kỹ sư',category:'QC',role:'engineer',projectId:'p1'};
const projectRows=f=>f.call('personnelProject',{projectId:'p1'}).then(r=>r.rows);
const signature=row=>({id:row.id,source:row.source,group:row.group,projectId:row.projectId,revision:row.revision});
const claims=(email,verified=true,provider='google.com')=>({email,email_verified:verified,uid:'googleUser',firebase:{sign_in_provider:provider}});

test('administrator branch uses verified Google identities and protects the root administrator',async()=>{
 const f=fixture();
 const overview=await f.call('personnelOverview');
 assert.equal(overview.admin.length,1);
 assert.equal(overview.admin[0].owner,true);
 await assert.rejects(f.call('personnelSave',{group:'admin',name:'Admin',title:'Manager',email:'delegate@example.test'},{owner:false}),/owner_required/);
 await f.call('personnelSave',{group:'admin',name:'Admin',title:'Manager',email:'Delegate@example.test'});
 const login=await resolve(f.db,claims('Delegate@example.test'),f.ownerEmail);
 assert.deepEqual(login,{email:'delegate@example.test',owner:false,allowed:true});
 assert.equal((await resolve(f.db,claims('Delegate@example.test',false),f.ownerEmail)).allowed,false);
 assert.equal((await resolve(f.db,claims('Delegate@example.test',true,'password'),f.ownerEmail)).allowed,false);
 await assert.rejects(f.call('personnelRemove',{group:'admin',id:f.ownerEmail}),/owner_protected/);
 const row=(await f.call('personnelOverview')).admin.find(r=>!r.owner);
 await f.call('personnelRemove',signature(row));
 assert.equal((await resolve(f.db,claims('Delegate@example.test'),f.ownerEmail)).allowed,false);
 assert.equal((await f.call('personnelOverview')).admin.length,1);
});

test('verified delegated administrator can list profiles but cannot manage administrators or create offline grants',async()=>{
 const f=fixture();
 let who='owner';
 const cfg={web:{projectId:'fixture'},admin:f.ownerEmail,origin:'https://sitecam.example.test'};
 const handler=makeHandler(()=>cfg,()=>({db:f.db,auth:{verifyIdToken:async()=>{
  if(who==='owner')return {...claims(f.ownerEmail),uid:'owner'};
  if(who==='delegated')return claims('delegate@example.test');
  if(who==='unverified')return claims('delegate@example.test',false);
  return {uid:'anonymous',firebase:{sign_in_provider:'anonymous'}};
 }}}));
 const req=(op,b={})=>new Promise(resolve=>handler({
  method:'POST',headers:{origin:cfg.origin,authorization:'Bearer '+'x'.repeat(24)},body:{op,...b}
 },{setHeader(){},status(status){this.code=status;return this;},json(body){resolve({status:this.code,body});}}));
 assert.equal((await req('session')).body.adminOwner,true);
 const b={group:'admin',email:'delegate@example.test',name:'Quản trị viên',title:'Điều hành'};
 assert.equal((await req('personnelSave',b)).status,200);
 who='delegated';
 const session=await req('session');
 assert.equal(session.body.role,'admin');
 assert.equal(session.body.adminOwner,false);
 assert.equal(f.data.get('sitecamV8Control/root').uid,'owner');
 assert.equal((await req('personnelOverview')).status,200);
 assert.equal((await req('personnelSave',{...b,email:'another@example.test'})).body.error,'owner_required');
 assert.equal((await req('offlineGrant',{projectId:'p1'})).body.error,'role_read_only');
 who='unverified';assert.equal((await req('personnelOverview')).status,403);
 who='member';assert.equal((await req('personnelOverview')).body.error,'admin_required');
});

test('project profile creation is manual, activation preserves privacy, role edit updates devices, and removal keeps history',async()=>{
 process.env.SITECAM_CODE_VAULT_KEY='18'.repeat(32);
 const f=fixture();
 const {id}=await f.call('personnelSave',info);
 let [row]=await projectRows(f);
 assert.equal(row.id,id);assert.equal(row.codeStatus,'none');
 assert.deepEqual(f.data.get(f.p).directory.engineers,[info.name]);
 const {code}=await f.call('personnelCode',{...signature(row),action:'issue'});
 assert.match(code,/^ST-[A-F0-9]{32}$/);
 assert(!JSON.stringify(f.data.get(f.p+'/personalInvites/'+id)).includes(code));
 await personal.redeem({db:f.db,projects:f.projects,uid:'oldDevice',code,at:new Date(f.now()+500).toISOString(),now:f.now()+500});
 [row]=await projectRows(f);
 assert.equal(row.linkedDevices,1);
 assert(!JSON.stringify(row).includes(code));
 assert.equal((await f.call('personnelCode',{...signature(row),action:'view'})).code,code);
 await f.call('personnelSave',{...signature(row),...info,name:'Hà Nguyễn',role:'supervisor',title:'Chỉ huy trưởng'});
 const device=f.data.get(f.p+'/members/oldDevice');
 assert.equal(device.name,'Hà Nguyễn');assert.equal(device.projectRole,'supervisor');
 await assert.rejects(f.call('personnelSave',{...signature(row),...info}),/stale_member_profile/);
 [row]=await projectRows(f);
 const rotated=await f.call('personnelCode',{...signature(row),action:'rotate'});
 assert.notEqual(rotated.code,code);
 assert(!f.data.has('sitecamV8PersonalCodes/'+vault.digest(code)));
 assert.equal(f.data.get(f.p+'/members/oldDevice').active,false);
 await personal.redeem({db:f.db,projects:f.projects,uid:'newDevice',code:rotated.code,at:new Date(f.now()+500).toISOString(),now:f.now()+500});
 [row]=await projectRows(f);
 await f.call('personnelRemove',signature(row));
 assert.equal((await projectRows(f)).length,0);
 assert.equal(f.data.get(f.p+'/members/newDevice').personnelArchived,true);
 assert(!f.data.has('sitecamV8PersonalCodes/'+vault.digest(rotated.code)));
});

test('move to another group retires only the old scoped credential and adds a draft',async()=>{
 const f=fixture();
 const input={group:'company',name:'Phạm A',title:'Quản lý',category:'Kỹ thuật'};
 const {id}=await f.call('personnelSave',input);
 let [row]=(await f.call('personnelOverview')).company;
 const {code}=await f.call('personnelCode',{...signature(row),action:'issue'});
 await company.redeem({db:f.db,uid:'companyDevice',code,at:new Date(f.now()+500).toISOString(),now:f.now()+500});
 [row]=(await f.call('personnelOverview')).company;
 const destination={...info,group:'contractor',name:input.name,contractor:'Đội B',fullDrawings:false};
 const move=await f.call('personnelMove',{...signature(row),destination});
 assert.equal(move.group,'contractor');assert.notEqual(move.id,id);
 assert.equal((await f.call('personnelOverview')).company.length,0);
 assert.equal(f.data.get('sitecamV8CompanyDevices/companyDevice').active,false);
 assert.equal(f.data.has('sitecamV8CompanyCodes/'+vault.digest(code)),false);
 const [target]=await projectRows(f);
 assert.equal(target.id,move.id);assert.equal(target.codeStatus,'none');
 const contractorCode=await f.call('personnelCode',{...signature(target),action:'issue'});
 assert.match(contractorCode.code,/^NT-/);
});

test('Excel includes four human-facing groups, excludes credentials and skips exported identities on reimport',()=>{
 const data=[{id:'x',group:'admin',name:'Root',title:'Quản trị',email:'root@example.test',code:'DO NOT EXPORT'},
  {id:'1',group:'company',name:'Lan',title:'Quản lý'},
  {id:'2',group:'field',name:'Mai',role:'supervisor',projectName:'A'},
  {id:'3',group:'contractor',name:'Bình',contractor:'Đội A',projectName:'A',fullDrawings:true}];
 const values=rowsFor(data);
 assert.equal(values[0][0],'Quản trị');assert.equal(values[1][0],'Quản lý công ty');
 assert.equal(values[2][0],'Quản lý hiện trường');assert.equal(values[3][0],'Thầu phụ');
 assert(!JSON.stringify(values).includes('DO NOT EXPORT'));
 const overview={owner:true,projects:[{id:'p',name:'A'}]};
 assert(previewPersonnelRows(values.map((values,i)=>({line:i+2,values})),{overview,existing:[]}).every(x=>x.skip));
 const newContractor=[...values[3]];newContractor[9]='';
 const [row]=previewPersonnelRows([{line:2,values:newContractor}],{overview,existing:[]});
 assert.equal(row.data.projectId,'p');assert.equal(row.data.fullDrawings,true);
 assert.throws(()=>previewPersonnelRows([{line:2,values:[...values[0].slice(0,9),'','']}],{overview:{...overview,owner:false},existing:[]}),/chủ hệ thống/);
});
