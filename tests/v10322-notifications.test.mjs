import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../internal_notifications.js',import.meta.url),'utf8');
const {mountNotifications,MAX_PROJECTS}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.hidden=false;this.checked=false;this.disabled=false;this.children=[];this.attributes={};this.value='';this._text='';}
 set textContent(v){this._text=String(v);this.children=[];}
 get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x.textContent).join('');}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this._text='';this.children=nodes;}
 setAttribute(key,value){this.attributes[key]=String(value);}
}
const row=(id='event1',summary='New issue')=>({id,drawingId:'drawing1',pinId:'pin1',actorUid:'other_member',page:1,kind:'new',state:'open',at:'2026-12-12T08:00:00Z',actorName:'Engineer',drawingName:'Plan',summary});
const projects=[{id:'p1',name:'Project one'},{id:'p2',name:'Project two'}];
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(options={}){
 const ids=new Map(),storage=new Map(),listeners=[],loads=[];
 const el=id=>{if(!ids.has(id))ids.set(id,new Element());return ids.get(id);};
 globalThis.document={getElementById:el,createElement:tag=>new Element(tag),visibilityState:'visible'};
 const root=new Element();root.hidden=true;
 const feed=mountNotifications(root,{
  automatic:options.automatic??false,
  storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  canToast:()=>false,navigate:async()=>{},
  listen:(id,next,error)=>{const l={id,next,error,stopped:0};listeners.push(l);return ()=>l.stopped++;},
  load:(id,ctx)=>{loads.push({id,signal:ctx.signal});return options.load?options.load(id,ctx):Promise.resolve([row('event_'+id,'Issue '+id)]);}
 });
 feed.start('member1');feed.sync(projects,'p1');
 return {feed,root,el,listeners,loads};
}

test('manual scope changes create no listeners or background reads',()=>{
 const f=fixture();f.feed.sync(projects,'p2');f.feed.sync(projects,'p2',true);
 assert.equal(f.listeners.length,0);assert.equal(f.loads.length,0);
 assert.match(f.el('notifyStatus').textContent,/Đồng bộ thủ công/);
 assert.doesNotMatch(f.el('notifyStatus').textContent,/Đang đọc/);
 f.feed.reset();
});

test('explicit refresh reads each target once and remains idle after completion',async()=>{
 const f=fixture();const r=await f.feed.refresh();
 assert.deepEqual(r,{updated:2,failed:0,skipped:0,cancelled:false,partial:false});
 assert.equal(f.loads.length,2);assert.equal(f.listeners.length,0);
 f.feed.open();f.feed.close();f.feed.open();await tick();
 assert.equal(f.loads.length,2,'opening an initialized feed must not silently refresh');
 assert.match(f.el('notifyRows').textContent,/Issue p1/);
 assert.match(f.el('notifyStatus').textContent,/Lần đọc gần nhất/);
 f.feed.reset();
});

test('first explicit open loads once, while repeated clicks share the in-flight read',async()=>{
 const pending=deferred();const f=fixture({load:()=>pending.promise});
 f.feed.open();const p=f.feed.refresh(),same=f.feed.refresh();
 assert.equal(p,same);assert.equal(f.loads.length,2);assert.equal(f.el('notifyRetry').disabled,true);
 pending.resolve([row()]);await p;
 assert.equal(f.el('notifyRetry').disabled,false);assert.equal(f.listeners.length,0);
 f.feed.reset();
});

test('switching realtime off detaches listeners, preserves feed and ignores old callbacks',async()=>{
 const f=fixture({automatic:true});assert.equal(f.listeners.length,2);
 f.listeners[0].next([row('old','Visible existing issue')],false);f.listeners[1].next([],false);f.feed.open();
 f.feed.setAutomatic(false);
 assert(f.listeners.every(l=>l.stopped===1));assert.match(f.el('notifyRows').textContent,/Visible existing issue/);
 f.listeners[0].next([row('late','Late obsolete issue')],false);
 assert.doesNotMatch(f.el('notifyRows').textContent,/Late obsolete issue/);
 f.feed.sync(projects,'p2');await tick();assert.equal(f.loads.length,0);assert.equal(f.listeners.length,2);
 f.feed.setAutomatic(true);assert.equal(f.listeners.length,4);f.feed.sync(projects,'p1');assert.equal(f.listeners.length,4);
 f.feed.reset();
});

test('manual reads are bounded to twenty projects and four concurrent requests',async()=>{
 let inFlight=0,maximum=0;const f=fixture({load:async id=>{inFlight++;maximum=Math.max(maximum,inFlight);await tick();inFlight--;return [row('event_'+id)];}});
 const many=Array.from({length:25},(_,i)=>({id:'project'+i,name:'Project '+i}));f.feed.sync(many,'project24');
 const result=await f.feed.refresh();assert.equal(result.updated,MAX_PROJECTS);assert.equal(f.loads.length,MAX_PROJECTS);
 assert.equal(f.loads[0].id,'project24');assert.equal(maximum,4);assert.equal(f.listeners.length,0);
 f.feed.reset();
});

test('one failed project does not discard a successful project or begin retry polling',async()=>{
 const f=fixture({load:async id=>{if(id==='p2')throw Object.assign(Error('Denied'),{code:'permission-denied'});return [row('ok','Kept project result')];}});
 const result=await f.feed.refresh();assert.deepEqual(result,{updated:1,failed:1,skipped:0,cancelled:false,partial:true});
 f.feed.open();await tick();assert.equal(f.loads.length,2);assert.match(f.el('notifyRows').textContent,/Kept project result/);assert.match(f.el('notifyStatus').textContent,/1 công trình chưa nhận/);
 f.feed.reset();
});

test('an abort settles promptly and late responses cannot update the feed',async()=>{
 const pending=deferred(),controller=new AbortController(),f=fixture({load:()=>pending.promise});
 const run=f.feed.refresh({signal:controller.signal});controller.abort();
 const result=await run;assert.equal(result.cancelled,true);assert.equal(result.updated,0);assert.equal(result.skipped,2);assert.equal(f.el('notifyRetry').disabled,false);
 pending.resolve([row('late','Forbidden late result')]);await tick();
 assert.equal(f.el('notifyBadge').hidden,true);assert.doesNotMatch(f.el('notifyRows').textContent,/Forbidden late result/);
 f.feed.reset();
});

test('identity reset cancels pending work and clears the old feed',async()=>{
 const pending=deferred(),f=fixture({load:()=>pending.promise});
 const run=f.feed.refresh();f.feed.start('different_member');f.feed.sync([{id:'other',name:'Other project'}],'other');
 assert.equal((await run).cancelled,true);pending.resolve([row('late','Previous person data')]);await tick();
 assert.equal(f.el('notifyBadge').hidden,true);assert.doesNotMatch(f.el('notifyRows').textContent,/Previous person data/);
 assert.equal(f.listeners.length,0);assert.equal(f.loads.length,2);
 f.feed.reset();
});

test('scope removal and revoke discard their in-flight snapshots',async()=>{
 const pending=deferred(),f=fixture({load:()=>pending.promise});const run=f.feed.refresh();
 f.feed.sync([projects[1]],'p2');f.feed.invalidate('p2');pending.resolve([row('late','Revoked result')]);
 const result=await run;assert.equal(result.updated,0);assert.equal(result.skipped,2);assert.equal(result.partial,true);
 f.feed.open();await tick();assert.doesNotMatch(f.el('notifyRows').textContent,/Revoked result/);assert.equal(f.loads.length,2);
 f.feed.reset();
});

test('projects added during a refresh leave a partial result without starting background reads',async()=>{
 const pending=deferred(),f=fixture({load:()=>pending.promise});const run=f.feed.refresh();
 f.feed.sync([...projects,{id:'p3',name:'New project'}],'p3');
 assert.equal(f.loads.length,2);pending.resolve([row()]);
 const result=await run;assert.deepEqual(result,{updated:2,failed:0,skipped:0,cancelled:false,partial:true});
 await tick();assert.equal(f.loads.length,2);assert.equal(f.listeners.length,0);
 const retry=await f.feed.refresh();assert.deepEqual(retry,{updated:3,failed:0,skipped:0,cancelled:false,partial:false});
 assert.equal(f.loads.length,5);f.feed.reset();
});

test('a project added then removed during a refresh does not leave the current scope partial',async()=>{
 const pending=deferred(),f=fixture({load:()=>pending.promise});const run=f.feed.refresh();
 f.feed.sync([...projects,{id:'p3',name:'Temporary project'}],'p3');f.feed.sync(projects,'p1');
 pending.resolve([row()]);const result=await run;
 assert.equal(result.partial,false);assert.equal(result.updated,2);assert.equal(f.loads.length,2);f.feed.reset();
});

test('mode change cancels a read, then automatic listeners continue without stale response overwrite',async()=>{
 const pending=deferred(),f=fixture({load:()=>pending.promise});const run=f.feed.refresh();f.feed.setAutomatic(true);
 assert.equal((await run).cancelled,true);assert.equal(f.listeners.length,2);
 f.listeners[0].next([row('fresh','Current live issue')],false);f.listeners[1].next([],false);
 pending.resolve([row('stale','Old one-shot issue')]);await tick();f.feed.open();
 assert.match(f.el('notifyRows').textContent,/Current live issue/);assert.doesNotMatch(f.el('notifyRows').textContent,/Old one-shot issue/);
 f.feed.reset();
});

test('disabled notifications stop all listeners and discard their rows',async()=>{
 const f=fixture({automatic:true});f.listeners[0].next([row('old','Old issue')],false);f.feed.open();
 f.el('notifyEnabled').onchange({target:{checked:false}});
 assert(f.listeners.every(x=>x.stopped===1));assert.equal(f.el('notifyBadge').hidden,true);assert.match(f.el('notifyStatus').textContent,/Đã tắt/);
 assert.equal((await f.feed.refresh()).updated,0);assert.equal(f.loads.length,0);
 f.feed.reset();
});
