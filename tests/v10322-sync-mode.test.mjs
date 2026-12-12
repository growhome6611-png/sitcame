import test from 'node:test';
import assert from 'node:assert/strict';
import {AUTO,MANUAL,createSyncPolicy,createSyncRunner,storageKey} from '../internal_sync_mode.mjs';

const storage=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};

test('manual is the default for both new users and existing users without explicit preference',()=>{
 const s=storage(),p=createSyncPolicy({storage:s});
 s.data.set('sitecam_v8_display_name','Existing member');
 for(const uid of ['new-user','existing-user']){assert.equal(p.mode(uid),MANUAL);assert.equal(p.allowsBackground(uid),false);}
 assert.equal(p.mode(''),MANUAL);assert.equal(p.allowsBackground(null),false);
});
test('only explicit auto enables background work and preferences are isolated by UID',()=>{
 const s=storage(),p=createSyncPolicy({storage:s});
 assert.equal(p.setMode('one',AUTO),AUTO);assert.equal(p.allowsBackground('one'),true);assert.equal(p.allowsBackground('two'),false);
 assert.equal(p.setMode('one',MANUAL),MANUAL);assert.equal(p.allowsBackground('one'),false);
 assert.notEqual(storageKey('one'),storageKey('two'));assert.equal(p.storageKey('one'),storageKey('one'));
});
test('malformed preferences never enable background transfer',()=>{
 const s=storage(),p=createSyncPolicy({storage:s});
 for(const value of ['AUTO','true','1','{"mode":"auto"}','',null]){s.data.set(storageKey('one'),value);assert.equal(p.mode('one'),MANUAL);}
 assert.throws(()=>p.setMode('one','automatic'),/sync_mode_invalid/);assert.throws(()=>p.setMode('',AUTO),/sync_identity_required/);
});
test('storage events are reflected by later policy reads',()=>{
 const s=storage(),p=createSyncPolicy({storage:s});
 s.setItem(storageKey('one'),AUTO);assert.equal(p.allowsBackground('one'),true);
 s.setItem(storageKey('one'),MANUAL);assert.equal(p.allowsBackground('one'),false);
});
test('unavailable or unconfirmed storage fails closed including a previously auto session',()=>{
 const s=storage(),p=createSyncPolicy({storage:s});p.setMode('one',AUTO);
 s.setItem=()=>{throw Error('quota');};
 assert.throws(()=>p.setMode('one',MANUAL),/sync_preference_unavailable/);assert.equal(p.mode('one'),MANUAL);
 assert.throws(()=>p.setMode('one',AUTO),/sync_preference_unavailable/);assert.equal(p.mode('one'),MANUAL);
 assert.equal(createSyncPolicy({storage:null}).mode('one'),MANUAL);
 const bad=createSyncPolicy({storage:{getItem:()=>{throw Error('denied');},setItem(){}}});
 assert.equal(bad.mode('one'),MANUAL);assert.throws(()=>bad.setMode('one',AUTO),/sync_preference_unavailable/);
 const silent=createSyncPolicy({storage:{getItem:()=>null,setItem(){}}});assert.throws(()=>silent.setMode('one',AUTO),/sync_preference_unavailable/);
});

test('a manual pass uploads before refreshing and reports progress without mutating summaries',async()=>{
 const calls=[],states=[],summary={sent:3,remaining:0};let now=10;
 const runner=createSyncRunner({clock:()=>now++,onState:s=>states.push(s),upload:async ctx=>{calls.push('upload');assert.equal(ctx.uid,'one');assert.equal(ctx.isCurrent(),true);ctx.progress({sent:2,total:3});return summary;},refresh:async ctx=>{calls.push('refresh');assert.equal(ctx.isCurrent(),true);return {projects:2};}});
 const result=await runner.run({uid:'one'});
 assert.deepEqual(calls,['upload','refresh']);assert.equal(result.status,'complete');assert.equal(result.upload.sent,3);assert.equal(result.refresh.projects,2);
 assert.equal(runner.busy(),false);assert.equal(runner.state().status,'complete');assert(states.some(s=>s.phase==='upload'&&s.progress?.sent===2));
 assert.notEqual(result.upload,summary);assert.deepEqual(summary,{sent:3,remaining:0});assert(Object.isFrozen(result));
});
test('repeated clicks for the same live UID share exactly one pass',async()=>{
 const wait=deferred();let uploads=0,refreshes=0;
 const runner=createSyncRunner({upload:async()=>{uploads++;await wait.promise;return {};},refresh:async()=>{refreshes++;return {};}});
 const first=runner.run({uid:'one'}),second=runner.run({uid:'one'});assert.equal(first,second);await Promise.resolve();
 assert.equal(uploads,1);wait.resolve();await first;assert.equal(refreshes,1);
});
test('conflicts and blocked items produce a partial result while receiving available updates',async()=>{
 let refreshed=0;const summary={sent:4,remaining:3,conflicts:1,blocked:2};
 const runner=createSyncRunner({upload:async()=>summary,refresh:async()=>{refreshed++;return {updated:2};}});
 const result=await runner.run({uid:'one'});assert.equal(result.status,'partial');assert.deepEqual(result.upload,summary);assert.equal(refreshed,1);
});
test('upload errors stop the pass without a refresh or automatic retry',async()=>{
 let uploads=0,refreshes=0;const err=Error('offline');
 const runner=createSyncRunner({upload:async()=>{uploads++;throw err;},refresh:async()=>{refreshes++;}});
 const result=await runner.run({uid:'one'});assert.equal(result.status,'failed');assert.equal(result.error,err);assert.equal(result.upload,null);assert.equal(uploads,1);assert.equal(refreshes,0);assert.equal(runner.busy(),false);
});
test('a refresh failure preserves the successful upload summary',async()=>{
 const runner=createSyncRunner({upload:async()=>({sent:2,remaining:0}),refresh:async()=>{throw Error('read failed');}});
 const result=await runner.run({uid:'one'});assert.equal(result.status,'partial');assert.equal(result.upload.sent,2);assert.equal(result.refresh,null);assert.match(result.error.message,/read failed/);
});
test('cancelling during upload aborts its signal and never starts refresh',async()=>{
 const wait=deferred();let context,refreshes=0;
 const runner=createSyncRunner({upload:async ctx=>{context=ctx;await wait.promise;return {sent:1};},refresh:async()=>{refreshes++;}});
 const job=runner.run({uid:'one'});await Promise.resolve();runner.cancel();assert.equal(context.signal.aborted,true);assert.equal(context.isCurrent(),false);
 wait.resolve();const result=await job;assert.equal(result.status,'cancelled');assert.equal(result.upload.sent,1);assert.equal(refreshes,0);
});
test('session invalidation between phases prevents refreshed data being applied',async()=>{
 let alive=true,refreshes=0;
 const runner=createSyncRunner({upload:async()=>{alive=false;return {sent:1};},refresh:async()=>{refreshes++;}});
 const result=await runner.run({uid:'one',alive:()=>alive});assert.equal(result.status,'cancelled');assert.equal(refreshes,0);
});
test('a different UID cancels the old pass and cannot receive its late progress or final state',async()=>{
 const waits=new Map([['one',deferred()],['two',deferred()]]),contexts=new Map(),states=[],refreshes=[];
 const runner=createSyncRunner({onState:s=>states.push(s),upload:async ctx=>{contexts.set(ctx.uid,ctx);await waits.get(ctx.uid).promise;return {sent:1};},refresh:async ctx=>{refreshes.push(ctx.uid);return {};}});
 const old=runner.run({uid:'one'});await Promise.resolve();const current=runner.run({uid:'two'});await Promise.resolve();
 assert.equal(contexts.get('one').signal.aborted,true);const index=states.length;contexts.get('one').progress({sent:99});
 waits.get('one').resolve();assert.equal((await old).status,'cancelled');assert.equal(states.length,index);assert.equal(runner.state().uid,'two');
 waits.get('two').resolve();assert.equal((await current).status,'complete');assert.deepEqual(refreshes,['two']);assert.equal(runner.state().uid,'two');
});
test('a renewed session of the same UID supersedes its invalid prior pass',async()=>{
 let oldAlive=true,count=0;const wait=deferred();
 const runner=createSyncRunner({upload:async()=>{if(++count===1)await wait.promise;return {};},refresh:async()=>({})});
 const old=runner.run({uid:'one',alive:()=>oldAlive});await Promise.resolve();oldAlive=false;
 const next=runner.run({uid:'one'});assert.notEqual(next,old);assert.equal((await next).status,'complete');wait.resolve();assert.equal((await old).status,'cancelled');assert.equal(runner.state().status,'complete');
});
test('a cancelled refresh cannot replace the state of a newer pass',async()=>{
 const wait=deferred();let refreshes=0;
 const runner=createSyncRunner({upload:async()=>({}),refresh:async()=>{if(++refreshes===1)await wait.promise;return {};}});
 const old=runner.run({uid:'one'});await Promise.resolve();await Promise.resolve();const next=runner.run({uid:'two'});
 assert.equal((await next).status,'complete');wait.resolve();assert.equal((await old).status,'cancelled');assert.equal(runner.state().uid,'two');assert.equal(runner.state().status,'complete');
});
test('render callback failures do not duplicate a transfer',async()=>{
 let count=0;const runner=createSyncRunner({onState:()=>{throw Error('UI');},upload:async()=>{count++;return {};},refresh:async()=>({})});
 assert.equal((await runner.run({uid:'one'})).status,'complete');assert.equal(count,1);
});
test('the final state callback observes an idle runner and can reenable the sync button',async()=>{
 let runner,finishedBusy;
 runner=createSyncRunner({onState:s=>{if(s.status==='complete')finishedBusy=runner.busy();},upload:async()=>({}),refresh:async()=>({})});
 await runner.run({uid:'one'});assert.equal(finishedBusy,false);
});
