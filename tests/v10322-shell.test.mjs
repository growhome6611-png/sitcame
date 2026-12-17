import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const root=new URL('../',import.meta.url);
const [workerSource,clientSource,appSource]=await Promise.all(['internal-shell-sw.js','internal_push_client.js','internal.js'].map(path=>readFile(new URL(path,root),'utf8')));
const client=await import('data:text/javascript;base64,'+Buffer.from(clientSource).toString('base64'));
const origin='https://sitecam.test';

function workerFixture(){
 const listeners=new Map(),stores=new Map(),requested=[];
 const caches={
  async keys(){return [...stores.keys()];},
  async open(name){
   if(!stores.has(name))stores.set(name,new Map());
   const records=stores.get(name);
   return {async match(path){return records.get(path)?.clone();},async put(path,response){records.set(path,response.clone());},async delete(path){return records.delete(path);}};
  }
 };
 const self={location:{origin},addEventListener:(kind,fn)=>listeners.set(kind,fn)};
 vm.runInNewContext(workerSource,{self,caches,Response,URL,fetch:async path=>{
  requested.push(path);
  return new Response('public test asset',{headers:{'content-type':/\.(?:m?js)(?:\?|$)/.test(path)?'text/javascript':'text/plain'}});
 }});
 const active={postMessage(data,ports){listeners.get('message')({data,ports,waitUntil:p=>void p.catch(error=>{ports[0].postMessage({ok:false,error:error.message});})});}};
 const registration={scope:origin+'/internal.html',active,async update(){}};
 return {registration,requested,stores};
}

async function withBrowser(registration,fn){
 const names=['isSecureContext','navigator','location'],old=names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]);
 Object.defineProperty(globalThis,'isSecureContext',{configurable:true,value:true});
 Object.defineProperty(globalThis,'location',{configurable:true,value:{origin}});
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true,serviceWorker:{register:async()=>registration,getRegistration:async()=>registration}}});
 try{return await fn();}finally{for(const [name,descriptor] of old){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
}

test('the current client accepts the actual worker preparation and subsequent check',async()=>{
 const {registration,requested,stores}=workerFixture();
 await withBrowser(registration,async()=>{
  const first=await client.shellStatus(true);
  assert.equal(first.ok,true);
  assert.equal(first.release,'v102-stage63');
  assert.ok(stores.get('sitecamInternalShell-'+first.release)?.has('/__sitecam_internal_shell_ready_'+first.release.replaceAll('-','_')+'__'),'prepared releases must be discoverable by later offline fallback');
  assert.equal(first.count,requested.length);
  assert.ok(first.count>30);
  const count=requested.length;
  const next=await client.shellStatus(false);
  assert.equal(next.ok,true);
  assert.equal(next.release,first.release);
  assert.equal(requested.length,count,'a readiness check must not redownload assets');
 });
});

test('the prepared shell contains the exact app imports for sync and local report modules',async()=>{
 const {registration,requested}=workerFixture();
 await withBrowser(registration,()=>client.shellStatus(true));
 for(const name of ['internal_push_client.js','internal_sync_mode.mjs','internal_offline.js','internal_notifications.js','internal_report_preferences.mjs','internal_report_snapshot.mjs','internal_report.js','internal_offline_pin_cache.mjs','internal_offline_photo_cache.mjs','internal_offline_readiness.mjs','internal_offline_project.mjs','internal_offline_freshness.mjs']){
  const path=appSource.match(new RegExp("['\"](/"+name.replaceAll('.','\\.')+"\\?v=\\d+)['\"]"))?.[1];
  assert.ok(path,'missing app import: '+name);
  assert.ok(requested.includes(path),'shell omitted the exact app import '+path);
 }
});

test('the client still refuses an older complete offline shell',async()=>{
 const registration={scope:origin+'/internal.html',active:{postMessage(data,ports){ports[0].postMessage({ok:true,version:'v102-stage2',release:'v102-stage56',count:40});}}};
 await withBrowser(registration,async()=>{
  const result=await client.shellStatus(false);
  assert.equal(result.ok,false);
  assert.match(result.error,/chưa cập nhật/);
 });
});
