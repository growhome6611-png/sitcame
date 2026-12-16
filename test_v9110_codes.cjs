'use strict';
const assert=require('node:assert/strict'),{makeHandler}=require('./api/internal.js');
const pr='sitecamV8Projects/p',dr=pr+'/drawings/d',pin=dr+'/pins/a';
const data=new Map([[pr,{id:'p',name:'Winner',generation:0,locked:false,directory:{engineers:['Nguyen A','Tran B'],contractors:['Team A','Team B']}}],[dr,{id:'d',active:true,name:'Drawing',size:5}],[pin,{id:'a',page:1,description:'A issue',state:'open',version:1,management:{contractor:'Team A'}}],[dr+'/pins/b',{id:'b',page:1,description:'B issue',state:'open',version:1,management:{contractor:'Team B'}}],['sitecamV8DrawingFiles/1_pd',{projectId:'p',drawingId:'d',fileId:'testfile',size:5,driveVersion:'1',md5:'a'.repeat(32)}]]);
const snap=p=>({exists:data.has(p),id:p.split('/').at(-1),ref:ref(p),data:()=>structuredClone(data.get(p))});
function ref(path){return {path,id:path.split('/').at(-1),collection:n=>col(path+'/'+n),get:async()=>snap(path)}}
function col(path,filters=[],lim=Infinity){return {doc:id=>ref(path+'/'+id),orderBy:()=>col(path,filters,lim),limit:n=>col(path,filters,n),where:(k,op,v)=>col(path,[...filters,[k,v]],lim),get:async()=>{let docs=[...data.keys()].filter(k=>k.startsWith(path+'/')&&!k.slice(path.length+1).includes('/')).map(snap).filter(s=>filters.every(([k,v])=>k.split('.').reduce((o,a)=>o?.[a],s.data())===v)).slice(0,lim);return {docs,size:docs.length};}};}
const db={collection:col,runTransaction:async fn=>{const writes=[];let writing=false;const result=await fn({get:r=>{assert(!writing,'read after write');return r.get();},set:(r,v,o)=>{writing=true;writes.push([r.path,structuredClone(v),o]);},delete:r=>{writing=true;writes.push([r.path,null]);}});for(const [k,v,o] of writes){if(v===null)data.delete(k);else data.set(k,o?.merge?{...data.get(k),...v}:v);}return result;}};
let who='admin';const cfg={admin:'admin@example.com',origin:'https://test.example.com',web:{}};const h=makeHandler(()=>cfg,()=>({db,drive:{meta:async()=>({mimeType:'application/pdf',capabilities:{canDownload:true},size:5,version:'1',md5Checksum:'a'.repeat(32)}),bytes:async()=>Buffer.from('%PDF-')},auth:{verifyIdToken:async()=>who==='admin'?{uid:who,email:cfg.admin,email_verified:true,firebase:{sign_in_provider:'google.com'}}:{uid:who,firebase:{sign_in_provider:'anonymous'}}}}));
async function call(op,body={}){let status,result;const res={setHeader(){},status(n){status=n;return this},json(v){result=v;return v}};await h({method:'POST',headers:{origin:cfg.origin,authorization:'Bearer '+'x'.repeat(25)},body:{op,projectId:'p',drawingId:'d',...body}},res);return {status,result};}

(async()=>{
 const key='12'.repeat(32);delete process.env.SITECAM_CODE_VAULT_KEY;
 assert.equal((await call('personalIssue',{role:'engineer',name:'Nguyen A',days:0})).result.error,'code_vault_not_configured');
 assert.equal((await call('companyProfileSave',{name:'CEO',title:'CEO',department:'PCT'})).status,200);
 let ctId=(await call('companyList')).result.items[0].id;
 assert.equal((await call('companyIssue',{profileId:ctId,days:0})).result.error,'code_vault_not_configured');
 process.env.SITECAM_CODE_VAULT_KEY=key;
 const rows=[{role:'manager',name:'Director',title:'Director',category:'Site',contractor:'',fullDrawings:false},{role:'contractor',name:'Rep',contractor:'Team A',title:'Lead',category:'Steel',fullDrawings:true}];
 assert.equal((await call('personalBulkImport',{rows:[{...rows[0],alias:'DHPCT01'}],days:0})).result.error,'automatic_code_only');
 assert.equal((await call('companyIssue',{profileId:ctId,days:7})).status,400);
 assert.equal((await call('companyIssue',{profileId:ctId,alias:'DHPCT01',days:0})).result.error,'automatic_code_only');
 let a=await call('personalBulkImport',{rows});assert.equal(a.status,200);
 let list=(await call('personalExport')).result.items;const st=list.find(x=>x.role==='manager'),nt=list.find(x=>x.role==='contractor');assert(st.permanent&&nt.permanent);assert.match(st.code,/^ST-[A-F0-9]{32}$/);assert.match(nt.code,/^NT-[A-F0-9]{32}$/);assert.equal(st.status,'active');
 let ce=await call('companyIssue',{profileId:ctId});assert.equal(ce.status,200);const ct=ce.result.profile;ct.code=ce.result.code;assert.match(ct.code,/^CT-[A-F0-9]{32}$/);assert(ct.permanent);
 assert.equal((await call('personalExport',{inviteId:st.id})).result.items.length,1);assert.equal((await call('personalExport',{inviteId:st.id})).result.items[0].code,st.code);
 assert.equal((await call('companyExport',{profileId:ct.id})).result.items[0].code,ct.code);
 assert(!JSON.stringify([...data]).includes(st.code));assert(!JSON.stringify([...data]).includes(ct.code));
 for(const op of ['personalExport','companyExport','personalIssue','companyIssue']){who='visitor';assert.equal((await call(op,{inviteId:st.id,profileId:ct.id})).status,403);}
 for(let i=1;i<=3;i++){who='dev'+i;assert.equal((await call('join',{code:ct.code})).status,200);}
 who='dev4';assert.equal((await call('join',{code:ct.code})).result.error,'personal_used');
 who='staff';assert.equal((await call('join',{code:st.code})).status,200);who='vendor';assert.equal((await call('join',{code:nt.code})).status,200);
 who='admin';a=await call('personalBulkImport',{rows});assert.equal(a.result.skipped.length,2);assert.equal((await call('personalExport',{inviteId:st.id})).result.items[0].code,st.code);
 assert.equal((await call('companyBulkImport',{rows:[{name:'Other CEO',title:'CEO'}],days:0})).status,200);
 assert.equal((await call('companyBulkImport',{rows:[{name:'Other CEO',title:'Changed'}],days:0})).result.skipped.length,1);
 // Simulate a previously-issued finite lifetime credential: conversion preserves code and devices.
 const record=data.get(pr+'/personalInvites/'+st.id);record.permanent=false;record.expiresAt=0;
 assert.equal((await call('personalExport',{inviteId:st.id})).result.items[0].status,'expired');
 assert.equal((await call('personalPermanent',{inviteId:st.id})).status,200);let converted=(await call('personalExport',{inviteId:st.id})).result.items[0];assert.equal(converted.code,st.code);assert(converted.permanent);assert.equal(converted.deviceCount,1);
 let rotation=await call('companyIssue',{profileId:ct.id,days:0,replace:true});assert.equal(rotation.status,200);assert.notEqual(rotation.result.code,ct.code);for(let i=1;i<=3;i++)assert.equal(data.get('sitecamV8CompanyDevices/dev'+i).active,false);who='newdev';assert.equal((await call('join',{code:ct.code})).status,403);assert.equal((await call('join',{code:rotation.result.code})).status,200);
 who='admin';assert.equal((await call('personalRevoke',{inviteId:st.id})).status,200);assert.equal((await call('personalExport',{inviteId:st.id})).result.items[0].code,'');assert.equal(data.get(pr+'/members/staff').active,false);assert.equal((await call('personalBulkImport',{rows})).result.skipped.length,2);
 assert.equal((await call('personalIssue',{role:'manager',name:'Director',days:0})).status,200);

 const directory=await call('memberDirectory',{kind:'profile'});
 assert.equal(directory.status,200);
 assert(!JSON.stringify(directory.result).includes('vault'));
 const profile=directory.result.items.find(x=>x.id===st.id);
 const patch={kind:'profile',id:profile.id,revision:profile.revision,name:'Director Renamed',title:'Lead',category:'Site',role:'supervisor'};
 who='visitor';
 assert.equal((await call('memberDirectory',{kind:'profile'})).status,403);
 assert.equal((await call('memberProfileSave',patch)).status,403);
 who='admin';const beforeEdit=(await call('personalExport',{inviteId:st.id})).result.items[0];
 assert.equal((await call('memberProfileSave',patch)).status,200);
 const afterEdit=(await call('personalExport',{inviteId:st.id})).result.items[0];
 assert.equal(afterEdit.name,patch.name);assert.equal(afterEdit.role,patch.role);assert.equal(afterEdit.code,beforeEdit.code);
 assert.equal((await call('personalIssue',{name:patch.name,role:patch.role})).result.error,'personal_exists');
 who='newstaff';assert.equal((await call('join',{code:afterEdit.code})).result.memberName,patch.name);
 who='admin';const newOriginalName=await call('personalIssue',{name:'Director',role:'manager'});
 assert.equal(newOriginalName.status,200);assert.notEqual(newOriginalName.result.profile.id,st.id);
 assert.equal(data.get(pr+'/drawings/d/pins/a').description,'A issue');
 const policy=require('./internal_code_policy.cjs');assert(!policy.expired({permanent:true,expiresAt:0},Date.now()+3650*86400000));assert(policy.fullPattern.test('CT-DHPCT01-'+'A'.repeat(32)));
 console.log('PASS automatic permanent issuance, required encrypted vault, admin scoped export, repeat import, 3 devices, legacy expiry conversion, revoke/reissue and preserved pins');
})().catch(e=>{console.error(e);process.exitCode=1});
