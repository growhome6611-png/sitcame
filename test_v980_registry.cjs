'use strict';
const assert=require('node:assert/strict'),F=require('./internal_feishu.cjs'),crypto=require('node:crypto');
const R=require('./internal_feishu_registry.cjs');
const env={SITECAM_CODE_VAULT_KEY:'ab'.repeat(32),SITECAM_FEISHU_PROJECT_ID:'p1',SITECAM_FEISHU_WEBHOOK:'https://open.feishu.cn/open-apis/bot/v2/hook/12345678-1234-1234-1234-123456789abc',SITECAM_FEISHU_SIGN_SECRET:'test-secret-only',SITECAM_FEISHU_AUTO:'1',VERCEL_ENV:'production'};
const store=new Map(),pin=(state,createdAt,deadline)=>({state,createdAt,management:{deadline,contractor:'Test',engineer:'Test',severity:'high',issueType:'quality'}});
store.set('sitecamV8Projects/p1',{name:'Inventech'});store.set('sitecamV8Projects/p2',{name:'Winner'});store.set('sitecamV8Projects/p1/drawings/d',{active:true,name:'Plan'});store.set('sitecamV8Projects/p1/drawings/inactive',{active:false});store.set('sitecamV8Projects/p1/drawings/d/pins/a',pin('open','2020-01-01','2020-01-02'));store.set('sitecamV8Projects/p1/drawings/d/pins/b',{...pin('open','2020-01-01','2020-01-02'),deleted:true});store.set('sitecamV8Projects/p2/drawings/d/pins/secret',pin('open','2020-01-01','2020-01-02'));
function doc(path){return {id:path.split('/').pop(),collection:n=>col(path+'/'+n),get:async()=>({exists:store.has(path),data:()=>store.get(path)}),set:async(v,o)=>store.set(path,o?.merge?{...store.get(path),...v}:v)};}
function col(path,filter=null,limit=Infinity){return {doc:n=>doc(path+'/'+n),where:(k,op,v)=>col(path,[k,v],limit),limit:n=>col(path,filter,n),get:async()=>({docs:[...store].filter(([k,v])=>k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1&&(!filter||v[filter[0]]===filter[1])).slice(0,limit).map(([k,v])=>({id:k.split('/').pop(),data:()=>v}))})};}
const db={collection:col,runTransaction:async fn=>fn({get:r=>r.get(),set:(r,v)=>r.set(v)})};let sent=[];const fetcher=async(url,o)=>{assert(R.urlOK(url));assert.equal(o.redirect,'error');sent.push({url,body:JSON.parse(o.body)});return {ok:true,json:async()=>({code:0})};};
(async()=>{
const url2='https://open.feishu.cn/open-apis/bot/v2/hook/22345678-1234-1234-1234-123456789abc';
const url3='https://open.larksuite.com/open-apis/bot/v2/hook/32345678-1234-1234-1234-123456789abc';
store.set('sitecamV8Projects/p2/drawings/d',{name:'Plan 2',active:true});
const mk=(id,url,revision='',auto=false)=>({op:'feishuConfigure',projectId:id,label:'Group '+id,url,secret:'new-secret-'+id,auto,revision,confirm:true});
const a=await R.status(db,'p1',env);assert(a.ready&&a.source==='legacy');
const b=await R.update(db,mk('p2',url2),env);assert(b.ready&&b.source==='registry'&&!b.auto);assert(!JSON.stringify(b).includes('new-secret'));assert(!JSON.stringify([...store]).includes(url2));assert(!JSON.stringify([...store]).includes('new-secret-p2'));
await assert.rejects(R.update(db,mk('p1',url2,a.revision),env),/đã được dùng/);
await assert.rejects(R.update(db,mk('p2','https://evil.test',b.revision),env));
await assert.rejects(R.update(db,mk('p2',url3,'stale'),env),/đã thay đổi/);
await assert.rejects(R.update(db,mk('p2',url3,b.revision,true),{...env,VERCEL_ENV:'preview'}),/Production/);
const args={projectId:'p2',mode:'custom',from:'2020-01-01',to:'2020-01-01'};
const pre=await F.manual({b:{...args,op:'feishuPreview'},db,env});assert(pre.text.includes('Winner')&&!pre.text.includes('Inventech'));
const c=await R.update(db,mk('p2',url3,b.revision,true),env);assert(c.auto);await assert.rejects(F.manual({b:{...args,op:'feishuSend',confirm:true,digest:pre.digest},db,env,fetcher}),/thay đổi/);
const pre2=await F.manual({b:{...args,op:'feishuPreview'},db,env});assert.equal((await F.manual({b:{...args,op:'feishuSend',confirm:true,digest:pre2.digest},db,env,fetcher})).state,'sent');assert.equal(sent[0].url,url3);
assert.deepEqual((await R.automatic(db,env)).sort(),['p1','p2']);assert.deepEqual(await R.automatic(db,{...env,SITECAM_FEISHU_PAUSE:'1'}),[]);
const now=Date.now();const auto=await F.scheduled(db,{env,fetcher,now,stopAt:Date.now()+40000});assert.equal(auto.state,'multi');assert.equal(auto.results.filter(x=>x.state==='sent').length,2);assert(sent.some(x=>x.url===env.SITECAM_FEISHU_WEBHOOK));assert(sent.some(x=>x.url===url3));
await R.update(db,{op:'feishuRemove',projectId:'p1',revision:a.revision,confirm:true},env);assert(!(await R.status(db,'p1',env)).ready);assert.deepEqual(await R.automatic(db,env),['p2']); // tombstone blocks env fallback
await assert.rejects(R.get(db,'p2',{...env,SITECAM_CODE_VAULT_KEY:'cd'.repeat(32)}));
await R.update(db,{op:'feishuRemove',projectId:'p2',revision:c.revision,confirm:true},env);assert(!(await R.status(db,'p2',env)).ready);
assert.equal((await F.scheduled(db,{env,fetcher})).state,'disabled');console.log('PASS multi-project registry, encrypted storage, duplicate webhook, stale revision, destination-bound preview, two-project cron, tombstone, wrong key, preview restriction');
})().catch(e=>{console.error(e);process.exitCode=1;});
