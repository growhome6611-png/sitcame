import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the shipped queue-draining function, with only its I/O adapters
// replaced. The browser suite separately exercises the real manifest storage.
const source=readFileSync(new URL('../internal.js',import.meta.url),'utf8');
const begin=source.indexOf('async function flush('),end=source.indexOf('// RC8.5:',begin);
assert(begin>=0&&end>begin,'The production flush function must be available');
const flushSource=source.slice(begin,end);
const packageKey=(owner,projectId)=>JSON.stringify([owner,projectId]);
const item=(id='one',overrides={})=>({operationId:'op-'+id,projectId:'visible-project',drawingId:'drawing-a',pinId:'pin-'+id,page:1,version:1,description:'Local edit '+id,state:'open',...overrides});
const acknowledgement=row=>({pin:{id:row.pinId,page:row.page,version:row.version+1,description:row.description,state:row.state,deleted:row.action==='pinDelete'}});
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

function fixture({owner='owner-a',rows=[item()],project='visible-project',automatic=false,api,packages}={}){
 const events=[],messages=[],queues=new Map([[owner,structuredClone(rows)],['other-owner',[item('other-owner')]]]);
 const state={invalidationError:null,removeError:null,packages:new Map((packages||[[owner,project],['other-owner',project]]).map(([uid,p])=>[packageKey(uid,p),{verified:true,revision:0}]))};
 let context,f;
 const currentRows=uid=>queues.get(uid)||[];
 const bindings={
  console,setTimeout,clearTimeout,Date,navigator:{onLine:true},session:{uid:owner},epoch:1,
  queueOwner:()=>context.session?.uid||'',syncAutomatic:()=>automatic,coldOfflineGrant:null,
  flushing:false,retryTimer:0,retryDelay:5000,project,drawing:'drawing-a',page:1,marks:[],
  localMedia:new Map(),localMediaKey:(pin,p,d)=>JSON.stringify([owner,p,d,pin.id,pin.version]),
  rememberMedia:()=>{},retryOps:new Map(),retryKey:(uid,id)=>uid+':'+id,
  terminalQueueErrors:new Set(['stale_version','project_forbidden','member_blocked']),
  renderManualSync:()=>{},queueStatus:()=>{},scheduleLocalCompaction:()=>{},
  scheduleRetry:()=>{},deferOp:()=>{},labels:{},startupMessage:()=>'',say:text=>messages.push(text),
  bus:{postMessage:message=>events.push({type:'broadcast',message})},
  async api(action,row,signal){
   events.push({type:'api',action,operationId:row.operationId,projectId:row.projectId});
   assert(['save','pinDelete'].includes(action),'Flush must not introduce unrelated mutation APIs');
   const result=api?await api(action,row,signal,f):acknowledgement(row);
   events.push({type:'ack',operationId:row.operationId});
   return result;
  },
  invalidatePreparedProject(uid,p,reason){
   const event={type:'invalidate',owner:uid,projectId:p,reason,committed:false};events.push(event);
   if(state.invalidationError)throw state.invalidationError;
   const key=packageKey(uid,p),old=state.packages.get(key);
   if(old)state.packages.set(key,{...old,verified:false,revision:old.revision+1});
   event.committed=true;
   return !!old;
  },
  Offline:{
   list:currentRows,
   async tryLock(uid,fn){assert.equal(uid,owner);return {acquired:true,value:await fn()};},
   async remove(uid,id){
    const row=currentRows(uid).find(x=>x.operationId===id);
    events.push({type:'remove',owner:uid,operationId:id,projectId:row?.projectId,verifiedAtRemoval:state.packages.get(packageKey(uid,row?.projectId))?.verified});
    if(state.removeError)throw state.removeError;
    queues.set(uid,currentRows(uid).filter(x=>x.operationId!==id));
   },
   async mark(uid,id,reason){
    events.push({type:'mark',owner:uid,operationId:id,reason});
    queues.set(uid,currentRows(uid).map(x=>x.operationId===id?{...x,blocked:reason,conflict:reason==='stale_version'}:x));
   }
  }
 };
 Object.defineProperty(bindings,'pendingRows',{get:()=>currentRows(owner)});
 context=vm.createContext(bindings);
 vm.runInContext(flushSource,context,{filename:'internal.js:production-flush'});
 f={owner,events,messages,state,context,rows:(uid=owner)=>currentRows(uid),run:options=>context.flush({manual:true,...options}),calls:type=>events.filter(x=>x.type===type),package:(uid,p)=>state.packages.get(packageKey(uid,p))};
 return f;
}

test('a validated acknowledgement durably invalidates its package before removing the outgoing operation',async()=>{
 const f=fixture(),result=await f.run();
 assert.equal(result.sent,1);assert.equal(result.pending,0);assert.equal(result.failed,0);
 assert.deepEqual(f.events.filter(e=>['ack','invalidate','remove'].includes(e.type)).map(e=>e.type),['ack','invalidate','remove']);
 assert.deepEqual(f.calls('invalidate'),[{type:'invalidate',owner:'owner-a',projectId:'visible-project',reason:'write',committed:true}]);
 assert.equal(f.calls('remove')[0].verifiedAtRemoval,false);
 assert.equal(f.package('owner-a','visible-project').verified,false);
 assert.equal(f.package('other-owner','visible-project').verified,true);
 assert.deepEqual(f.calls('api').map(e=>e.action),['save']);
});

test('an acknowledgement for a nonvisible project invalidates only its captured owner and project',async()=>{
 const f=fixture({rows:[item('away',{projectId:'away-project',drawingId:'away-drawing',page:9})],packages:[['owner-a','visible-project'],['owner-a','away-project'],['other-owner','away-project']]});
 const otherBefore=structuredClone(f.rows('other-owner')),result=await f.run();
 assert.equal(result.sent,1);
 assert.equal(f.package('owner-a','away-project').verified,false);
 assert.equal(f.package('owner-a','visible-project').verified,true);
 assert.equal(f.package('other-owner','away-project').verified,true);
 assert.deepEqual(f.rows('other-owner'),otherBefore);
 assert.equal(f.calls('invalidate')[0].projectId,'away-project');
 assert.equal(f.calls('remove')[0].verifiedAtRemoval,false);
});

test('a project without a prepared package still clears an acknowledged operation without creating a package',async()=>{
 const f=fixture({rows:[item('new',{projectId:'unprepared-project'})]});
 const result=await f.run();
 assert.equal(result.sent,1);assert.equal(result.pending,0);
 assert.equal(f.calls('invalidate').length,1);assert.equal(f.calls('invalidate')[0].projectId,'unprepared-project');
 assert.equal(f.package('owner-a','unprepared-project'),undefined);
 assert.equal(f.package('owner-a','visible-project').verified,true);
});

test('failed invalidation storage keeps the acknowledged operation and stops the manual pass',async()=>{
 const f=fixture({rows:[item('first'),item('later')]}),before=structuredClone(f.rows());
 f.state.invalidationError=new DOMException('Device storage is full','QuotaExceededError');
 const result=await f.run();
 assert.equal(result.sent,0);assert.equal(result.failed,1);assert.equal(result.pending,2);
 assert.deepEqual(f.rows(),before);assert.equal(f.calls('api').length,1);assert.equal(f.calls('remove').length,0);
 assert.equal(f.calls('invalidate').length,1);assert.equal(f.calls('invalidate')[0].committed,false);
 assert.equal(f.package('owner-a','visible-project').verified,true);
});

test('retry after invalidation storage recovers reuses the operation and invalidates a duplicate acknowledgement',async()=>{
 let requests=0;
 const f=fixture({api:async(action,row)=>{requests++;return {...acknowledgement(row),duplicate:requests>1};}});
 f.state.invalidationError=Error('Cannot persist the freshness marker');
 const failed=await f.run();assert.equal(failed.pending,1);assert.equal(failed.sent,0);
 f.state.invalidationError=null;
 const retried=await f.run();
 assert.equal(retried.sent,1);assert.equal(retried.pending,0);assert.equal(retried.failed,0);
 assert.deepEqual(f.calls('api').map(e=>e.operationId),['op-one','op-one']);
 assert.equal(f.calls('invalidate').length,2);assert.equal(f.calls('remove').length,1);
 assert.equal(f.calls('remove')[0].verifiedAtRemoval,false);
});

test('a duplicate acknowledgement with a newer server version still invalidates the prepared project',async()=>{
 const f=fixture({api:async(action,row)=>({duplicate:true,pin:{...acknowledgement(row).pin,version:row.version+4}})});
 const result=await f.run();
 assert.equal(result.sent,1);assert.equal(result.pending,0);assert.equal(f.calls('invalidate').length,1);
 assert.equal(f.calls('remove')[0].verifiedAtRemoval,false);
});

test('an acknowledged delete invalidates the project before its tombstone operation leaves the queue',async()=>{
 const f=fixture({rows:[item('delete',{action:'pinDelete'})]});
 const result=await f.run();
 assert.equal(result.sent,1);assert.equal(f.calls('api')[0].action,'pinDelete');
 assert.equal(f.calls('invalidate').length,1);assert.equal(f.calls('remove')[0].verifiedAtRemoval,false);
});

test('each acknowledged dependency invalidates before its own removal and later projects remain separately scoped',async()=>{
 const first=item('chain'),second={...first,operationId:'op-chain-next',version:2,afterOperationId:first.operationId};
 const f=fixture({rows:[first,second,item('away',{projectId:'away-project'})],packages:[['owner-a','visible-project'],['owner-a','away-project']]});
 const result=await f.run();
 assert.equal(result.sent,3);assert.equal(result.pending,0);
 assert.deepEqual(f.calls('api').map(e=>e.operationId),['op-chain','op-chain-next','op-away']);
 assert.deepEqual(f.calls('invalidate').map(e=>e.projectId),['visible-project','visible-project','away-project']);
 assert(f.calls('remove').every(e=>e.verifiedAtRemoval===false));
});

test('a failed queue removal retains the stale marker and safely repeats invalidation on the same operation',async()=>{
 const f=fixture();f.state.removeError=Error('Outgoing journal unavailable');
 const first=await f.run();
 assert.equal(first.sent,0);assert.equal(first.pending,1);assert.equal(f.package('owner-a','visible-project').verified,false);
 f.state.removeError=null;
 const second=await f.run();
 assert.equal(second.sent,1);assert.equal(second.pending,0);
 assert.deepEqual(f.calls('api').map(e=>e.operationId),['op-one','op-one']);
 assert.equal(f.calls('invalidate').length,2);
});

test('network failure before an acknowledgement never invalidates or removes the outgoing operation',async()=>{
 const f=fixture({api:async()=>{throw new TypeError('Network unavailable');}}),before=structuredClone(f.rows());
 const result=await f.run();
 assert.equal(result.sent,0);assert.equal(result.failed,1);assert.equal(result.pending,1);
 assert.deepEqual(f.rows(),before);assert.equal(f.calls('invalidate').length,0);assert.equal(f.calls('remove').length,0);
});

test('terminal server rejection keeps the existing queue conflict behavior without invalidation or removal',async()=>{
 const f=fixture({api:async()=>{throw Error('stale_version');}});
 const result=await f.run();
 assert.equal(result.sent,0);assert.equal(result.pending,1);assert.equal(result.conflicts,1);
 assert.equal(f.rows()[0].blocked,'stale_version');assert.equal(f.calls('mark').length,1);
 assert.equal(f.calls('invalidate').length,0);assert.equal(f.calls('remove').length,0);
});

test('malformed or mismatched acknowledgements never invalidate or remove the outgoing operation',async t=>{
 const cases=[
  ['missing pin',()=>({})],
  ['wrong pin identity',row=>({pin:{...acknowledgement(row).pin,id:'another-pin'}})],
  ['unchanged version',row=>({pin:{...acknowledgement(row).pin,version:row.version}})],
  ['noninteger version',row=>({pin:{...acknowledgement(row).pin,version:2.5}})],
  ['missing version',row=>({pin:{id:row.pinId}})],
  ['unconfirmed delete',row=>({pin:{...acknowledgement(row).pin,deleted:false}}),{action:'pinDelete'}]
 ];
 for(const [name,response,overrides] of cases)await t.test(name,async()=>{
  const f=fixture({rows:[item('one',overrides)],api:async(action,row)=>response(row)}),before=structuredClone(f.rows());
  const result=await f.run();
  assert.equal(result.sent,0);assert.equal(result.pending,1);assert.equal(result.failed,1);
  assert.deepEqual(f.rows(),before);assert.equal(f.calls('invalidate').length,0);assert.equal(f.calls('remove').length,0);
 });
});

test('an identity change while the server request is pending prevents stale-scope invalidation and removal',async()=>{
 const wait=deferred();
 const f=fixture({api:async(action,row)=>{await wait.promise;return acknowledgement(row);}}),before=structuredClone(f.rows());
 const running=f.run();await Promise.resolve();assert.equal(f.calls('api').length,1);
 f.context.session={uid:'other-owner'};f.context.epoch++;wait.resolve();
 const result=await running;
 assert.equal(result.sent,0);assert.equal(result.cancelled,true);
 assert.deepEqual(f.rows(),before);assert.equal(f.calls('invalidate').length,0);assert.equal(f.calls('remove').length,0);
});

test('aborting an in-flight sync preserves its operation even if the server acknowledgement arrives later',async()=>{
 const wait=deferred(),controller=new AbortController();
 const f=fixture({api:async(action,row)=>{await wait.promise;return acknowledgement(row);}});
 const running=f.run({signal:controller.signal});await Promise.resolve();controller.abort();wait.resolve();
 const result=await running;
 assert.equal(result.sent,0);assert.equal(result.pending,1);assert.equal(result.cancelled,true);
 assert.equal(f.calls('invalidate').length,0);assert.equal(f.calls('remove').length,0);
});

test('manual mode never starts background uploads or invalidations',async()=>{
 const f=fixture(),result=await f.run({manual:false});
 assert.equal(result.skipped,true);assert.equal(result.pending,1);
 assert.equal(f.calls('api').length,0);assert.equal(f.calls('invalidate').length,0);assert.equal(f.calls('remove').length,0);
});

test('an explicitly enabled automatic upload also invalidates without adding any download API',async()=>{
 const f=fixture({automatic:true}),result=await f.run({manual:false});
 assert.equal(result.sent,1);assert.equal(result.pending,0);
 assert.deepEqual(f.calls('api').map(e=>e.action),['save']);
 assert.equal(f.calls('invalidate').length,1);assert.equal(f.calls('remove')[0].verifiedAtRemoval,false);
});
