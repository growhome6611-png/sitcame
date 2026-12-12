import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Exercise the production adapters without booting Firebase or the application UI.
// Both the reader and its deadline/cancellation wrapper come from internal.js.
const source=await readFile(new URL('../internal.js',import.meta.url),'utf8');
function section(first,last){
 const start=source.indexOf(first),end=source.indexOf(last,start);
 assert(start>=0&&end>start,'Production reader section must remain identifiable');
 return source.slice(start,end);
}
const adapterSource=section('function watchData(','async function refreshReaders(');
const deadlineSource=section('function bootDeadline(','async function boot(');
const createAdapters=new Function('F','syncAutomatic','dataReaders','setTimeout','clearTimeout',
 deadlineSource+'\n'+adapterSource+'\nreturn {watchData,readServer};');

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function clock(){
 let now=0,id=0;const timers=new Map();
 return {
  setTimeout(fn,ms){const token=++id;timers.set(token,{fn,at:now+ms});return token;},
  clearTimeout(token){timers.delete(token);},
  advance(ms){now+=ms;for(const [token,timer] of [...timers])if(timer.at<=now){timers.delete(token);timer.fn();}},
  get pending(){return timers.size;}
 };
}
function fixture({automatic=false}={}){
 const requests=[],listeners=[],dataReaders=new Set(),time=clock();
 let auto=automatic;
 const request=(kind,ref)=>{const pending=deferred();requests.push({kind,ref,...pending});return pending.promise;};
 const F={
  getDocFromServer:ref=>request('document',ref),getDocsFromServer:ref=>request('collection',ref),
  onSnapshot(ref,options,next,error){const entry={ref,options,next,error,stopped:0};listeners.push(entry);return()=>entry.stopped++;}
 };
 const adapters=createAdapters(F,()=>auto,dataReaders,time.setTimeout,time.clearTimeout);
 return {...adapters,requests,listeners,dataReaders,time,setAutomatic:value=>{auto=value;}};
}
function mount(f,options={}){
 const applied=[],errors=[],ref={path:'projects/example/drawings'};
 const stop=f.watchData(ref,snapshot=>applied.push(snapshot),error=>errors.push(error),{kind:'drawings',...options});
 return {applied,errors,ref,stop,reader:[...f.dataReaders].at(-1)};
}

test('manual readers make one initial server read, and can be rebuilt without an initial read',async()=>{
 const f=fixture(),m=mount(f);assert.equal(f.requests.length,1);assert.equal(f.listeners.length,0);
 assert.equal(f.requests[0].kind,'collection');assert.equal(f.requests[0].ref,m.ref);
 f.requests[0].resolve({value:'initial'});await tick();
 assert.deepEqual(m.applied,[{value:'initial'}]);assert.equal(f.time.pending,0);
 await tick();assert.equal(f.requests.length,1,'idle manual mode must not create more reads');m.stop();
 const restored=mount(f,{initial:false,document:true});assert.equal(f.requests.length,1);
 const refresh=restored.reader.read();assert.equal(f.requests[1].kind,'document');
 f.requests[1].resolve({value:'restored'});assert.deepEqual(await refresh,{updated:true});
 restored.stop();assert.equal(f.dataReaders.size,0);
});

test('a slow initial snapshot cannot overwrite the newer explicit refresh',async()=>{
 const f=fixture(),m=mount(f),refresh=m.reader.read();
 f.requests[1].resolve({value:'newer'});assert.deepEqual(await refresh,{updated:true});
 f.requests[0].resolve({value:'older'});await tick();
 assert.deepEqual(m.applied,[{value:'newer'}]);assert.deepEqual(m.errors,[]);assert.equal(f.time.pending,0);m.stop();
});

test('a stale initial error cannot revoke the scope after a successful refresh',async()=>{
 const f=fixture(),m=mount(f),refresh=m.reader.read();
 f.requests[1].resolve({value:'newer'});await refresh;
 f.requests[0].reject(Object.assign(Error('Old permission failure'),{code:'permission-denied'}));await tick();
 assert.deepEqual(m.applied,[{value:'newer'}]);assert.deepEqual(m.errors,[]);m.stop();
});

test('competing explicit reads return skipped for the superseded read and expose current errors',async()=>{
 const f=fixture(),m=mount(f,{initial:false}),older=m.reader.read(),newer=m.reader.read();
 const failure=Object.assign(Error('Current server failure'),{code:'unavailable'});
 const rejected=assert.rejects(newer,error=>error===failure);f.requests[1].reject(failure);await rejected;
 f.requests[0].resolve({value:'obsolete fallback'});assert.deepEqual(await older,{skipped:true});
 assert.deepEqual(m.applied,[]);assert.deepEqual(m.errors,[]);m.stop();
});

test('a security revocation snapshot wins over an older in-flight server read',async()=>{
 const f=fixture(),m=mount(f,{security:true});assert.equal(f.requests.length,0);assert.equal(f.listeners.length,1);
 const refresh=m.reader.read();
 const revoked={metadata:{fromCache:false},projects:[]};f.listeners[0].next(revoked);
 f.requests[0].resolve({metadata:{fromCache:false},projects:['formerly-authorized']});
 assert.deepEqual(await refresh,{skipped:true});assert.deepEqual(m.applied,[revoked]);assert.deepEqual(m.errors,[]);m.stop();
 assert.equal(f.listeners[0].stopped,1);
});

test('a newer security snapshot suppresses an older read error',async()=>{
 const f=fixture(),m=mount(f,{security:true}),refresh=m.reader.read();
 const latest={metadata:{fromCache:false},projects:['authorized']};f.listeners[0].next(latest);
 f.requests[0].reject(Object.assign(Error('Old access failure'),{code:'permission-denied'}));
 assert.deepEqual(await refresh,{skipped:true});assert.deepEqual(m.applied,[latest]);assert.deepEqual(m.errors,[]);m.stop();
});

test('a security listener error prevents older data from restoring revoked access',async()=>{
 const f=fixture(),m=mount(f,{security:true}),refresh=m.reader.read();
 const denied=Object.assign(Error('Revoked'),{code:'permission-denied'});f.listeners[0].error(denied);
 f.requests[0].resolve({value:'old authorized data'});
 assert.deepEqual(await refresh,{skipped:true});assert.deepEqual(m.applied,[]);assert.deepEqual(m.errors,[denied]);m.stop();
});

test('a cache-only listener event does not supersede a server-confirmed refresh',async()=>{
 const f=fixture(),m=mount(f,{security:true}),refresh=m.reader.read();
 const cached={metadata:{fromCache:true},value:'cached'},fresh={metadata:{fromCache:false},value:'confirmed'};
 f.listeners[0].next(cached);f.requests[0].resolve(fresh);
 assert.deepEqual(await refresh,{updated:true});assert.deepEqual(m.applied,[cached,fresh]);m.stop();
});

test('switching to manual detaches realtime and ignores its late callbacks without another read',async()=>{
 const f=fixture({automatic:true}),m=mount(f),listener=f.listeners[0];
 listener.next({metadata:{fromCache:false},value:'visible'});
 const inFlight=m.reader.read();f.setAutomatic(false);m.reader.restart(false);
 assert.equal(listener.stopped,1);assert.equal(f.requests.length,1);
 listener.next({metadata:{fromCache:false},value:'late realtime'});listener.error(Error('Late listener failure'));
 f.requests[0].resolve({value:'late explicit'});assert.deepEqual(await inFlight,{skipped:true});
 assert.deepEqual(m.applied,[{metadata:{fromCache:false},value:'visible'}]);assert.deepEqual(m.errors,[]);
 assert.equal(f.requests.length,1);m.stop();
});

test('teardown discards late reads and removes the reader from future refresh scopes',async()=>{
 const f=fixture(),m=mount(f,{initial:false}),inFlight=m.reader.read();m.stop();
 assert.equal(f.dataReaders.size,0);f.requests[0].resolve({value:'previous account'});
 assert.deepEqual(await inFlight,{skipped:true});assert.deepEqual(m.applied,[]);assert.deepEqual(m.errors,[]);
 assert.equal(f.time.pending,0);
});

test('readServer turns its bounded deadline into a transient TimeoutError',async()=>{
 const f=fixture(),pending=deferred();let settled=false;
 const read=f.readServer(pending.promise);read.then(()=>{settled=true;},()=>{settled=true;});
 const rejected=assert.rejects(read,error=>error.name==='TimeoutError'&&/Đọc dữ liệu quá thời gian/.test(error.message));
 f.time.advance(14999);await tick();assert.equal(settled,false);
 f.time.advance(1);await rejected;assert.equal(f.time.pending,0);
 pending.resolve({value:'late'});await tick();
});

test('readServer aborts promptly and removes its abort handler and deadline',async()=>{
 const f=fixture(),pending=deferred(),controller=new AbortController();
 let added=0,removed=0;const signal=controller.signal,add=signal.addEventListener.bind(signal),remove=signal.removeEventListener.bind(signal);
 signal.addEventListener=(...args)=>{if(args[0]==='abort')added++;return add(...args);};
 signal.removeEventListener=(...args)=>{if(args[0]==='abort')removed++;return remove(...args);};
 const read=f.readServer(pending.promise,signal),rejected=assert.rejects(read,{name:'AbortError'});
 controller.abort();await rejected;assert.equal(added,1);assert.equal(removed,1);assert.equal(f.time.pending,0);
 pending.resolve({value:'late'});await tick();
 const alreadyAborted=f.readServer(Promise.resolve({value:'unused'}),signal);await assert.rejects(alreadyAborted,{name:'AbortError'});
 assert.equal(f.time.pending,0);assert.equal(added,1);
});

test('aborting a content refresh returns skipped and cannot apply its late response',async()=>{
 const f=fixture(),m=mount(f,{initial:false}),controller=new AbortController();
 const refresh=m.reader.read(controller.signal);controller.abort();
 assert.deepEqual(await refresh,{skipped:true});f.requests[0].resolve({value:'late cancelled data'});await tick();
 assert.deepEqual(m.applied,[]);assert.deepEqual(m.errors,[]);assert.equal(f.time.pending,0);m.stop();
});
