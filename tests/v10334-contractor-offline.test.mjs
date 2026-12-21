import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {IDBFactory} from 'fake-indexeddb';
import grantModule from '../internal_offline_grant.cjs';
import {verifyOfflineGrant,TTL} from '../internal_offline_verify.mjs';
import {createContractorStorage} from '../internal_contractor_storage.mjs';
import {prepareContractorProject,sendContractorPhotos} from '../internal_contractor_work.mjs';

const uid='device_nt',projectId='p',start=Date.parse('2026-12-21T06:00:00Z');
const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const privateKey=keys.privateKey.export({format:'pem',type:'pkcs8'});
const publicKey=keys.publicKey.export({format:'jwk'});
const profile={id:projectId,name:'Growin',contractor:'Toàn Tới',memberName:'Toàn Tới',fullDrawings:false,generation:0};
const drawing={id:'d',name:'A',viewPdf:false};
const photo='data:image/jpeg;base64,/9j/2Q==';
const pin={id:'a',page:1,version:1,state:'open',description:'Assigned issue',contractor:profile.contractor,hasBefore:true,hasAfter:false,x:.4,y:.5};
const sign=(values={})=>grantModule.issueOfflineGrant({uid,projectId,role:'contractor',generation:0,privateKey,now:start,contractor:profile,...values});
const verify=(token,opts={})=>verifyOfflineGrant(token,{publicKey,uid,projectId,contractor:true,now:start+30,...opts});
function fixture(user=uid){
 const indexedDB=new IDBFactory();
 let time=start+30;
 const clock=()=>time;
 const create=owner=>createContractorStorage({indexedDB,uid:owner,publicKey,clock});
 const store=create(user);
 return {store,clock,create,move:value=>{time=value;}};
}
const draft={projectId,drawingId:drawing.id,pinId:pin.id,contractor:profile.contractor,version:1,operationId:'op',after:photo};

test('contractor grants are distinct from engineer grants and isolated by project, device and time', async()=>{
 const token=sign(), info=await verify(token);
 assert.equal(info.contractor.contractor,profile.contractor);
 await assert.rejects(verify(token,{contractor:false}));
 await assert.rejects(verify(token,{uid:'other'}));
 await assert.rejects(verify(token,{projectId:'other'}));
 await assert.rejects(verify(token,{now:start+TTL}));
 await assert.rejects(verify(sign({contractor:null,role:'engineer'})));
});

test('only complete project snapshots are published and expired packs do not expose drawings',async()=>{
 const f=fixture(),stage=f.store.start(profile,[drawing]);
 await assert.rejects(f.store.publish(stage,sign()));
 await assert.rejects(f.store.saveDrawing(stage,drawing,null,[{...pin,contractor:'Another'}],{a:{before:photo}}));
 await assert.rejects(f.store.saveDrawing(stage,drawing,null,[pin],{}));
 await assert.rejects(f.store.saveDrawing(stage,{...drawing,viewPdf:true,size:8},new Uint8Array(8),[pin],{a:{before:photo}}));
 await f.store.saveDrawing(stage,drawing,null,[pin],{a:{before:photo}});
 const saved=await f.store.publish(stage,sign());
 assert.equal((await f.store.loadDrawing(saved,'d')).pins[0].id,'a');
 assert.equal((await f.create('other').list()).length,0);
 assert.equal(await f.create('other').loadDrawing(saved,'d'),null);
 f.move(start+TTL);
 assert.deepEqual(await f.store.list(),[]);
 assert.equal(await f.store.loadDrawing(saved,'d'),null);
});

test('failed preparation leaves the last verified snapshot intact and never loads PDFs for the restricted role',async()=>{
 const f=fixture();
 const inputs=[];
 let failDetail=false;
 const api=async(op)=>{
  inputs.push(op);
  if(op==='contractorDrawings')return {items:[drawing],preferredDrawingId:'d'};
  if(op==='contractorPins')return {items:[pin,{...pin,id:'other',contractor:'Another'}]};
  if(op==='contractorDetail'){
   if(failDetail)throw Error('Network error');
   return {pin,media:{before:photo}};
  }
  if(op==='contractorOfflineGrant')return sign();
  throw Error('Unexpected op '+op);
 };
 const args={profile,store:f.store,api,prepareShell:async()=>({ok:true}),alive:()=>true,progress:()=>{}};
 const prepared=await prepareContractorProject(args);
 assert.deepEqual((await f.store.loadDrawing(prepared,'d')).pins.map(p=>p.id),['a']);
 assert.equal(inputs.includes('contractorDrawingChunk'),false);
 f.move(f.clock()+1);failDetail=true;
 await assert.rejects(prepareContractorProject(args),/Network error/);
 assert.equal((await f.store.list())[0].revision,prepared.revision);
});

test('outbox survives package deletion, rejects duplicate drafts, and retains failed or conflicting submissions',async()=>{
 const f=fixture();
 await f.store.enqueue(draft);
 await assert.rejects(f.store.enqueue({...draft,operationId:'op2'}),/contractor_photo_pending/);
 const items=await f.store.pending();
 assert.deepEqual(await f.create('other').pending(),[]);
 await f.store.removeProject(projectId);
 assert.equal((await f.store.pending()).length,1);
 const run=api=>sendContractorPhotos({profile,items,api,store:f.store,alive:()=>true,progress:()=>{}});
 await assert.rejects(run(async()=>{throw Error('Network error');}),/Network error/);
 assert.equal((await f.store.pending())[0].operationId,'op');
 assert.deepEqual(await run(async()=>{throw Error('stale_version');}),{sent:0,blocked:1});
 assert.equal((await f.store.pending())[0].blocked,'stale_version');
 await f.store.enqueue({...draft,version:2,operationId:'replacement'},{replace:true});
 await f.store.finish(items[0]);
 const replacement=await f.store.pending();
 assert.equal(replacement[0].operationId,'replacement');
 const result=await sendContractorPhotos({profile,items:replacement,store:f.store,alive:()=>true,progress:()=>{},
  api:async(op,fields)=>{assert.equal(op,'contractorSubmit');assert.equal(fields.operationId,'replacement');return {pin:{...pin,version:3,hasAfter:true}};}});
 assert.deepEqual(result,{sent:1,blocked:0});
 assert.deepEqual(await f.store.pending(),[]);
});
