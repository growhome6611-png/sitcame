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
 const D=await import('./internal_dashboard.js');const day=D.localDay(Date.now()),prior='2020-01-02';
 const p=(id,engineer,contractor,state='open',deadline=prior,severity='high')=>({id,state,createdAt:'2020-01-01',description:'PRIVATE DESCRIPTION',management:{engineer,contractor,deadline,severity,issueType:'quality'}});
 const rows=[p('a','Nguyễn A','Tổ thép'),p('b','NGUYỄN A','Tổ thép','progress',day,'low'),p('c','','Tổ thép','open','','critical'),p('d','Trần B','','open','2099-01-01','critical'),p('e','Không nhắc','Tổ khác','closed'),p('f','Không nhắc','Tổ khác','open','2099-01-01','low'),{...p('g','Đã xóa','Đã xóa'),deleted:true},p('h','Tên\n<at user_id="all">@all</at>','Tổ gỗ')];
 const s={rows,at:Date.now()};const text=F.namedReminderText(D,s);
 assert(text.includes('không đếm trùng): 5'));assert(text.includes('Nguyễn A: 优先 / Ưu tiên 2 · 逾期 / Quá hạn 1 · 今日到期 / Hôm nay 1 · 严重 / Nghiêm trọng 1'));
 assert(text.includes('Chưa phân công kỹ sư: 1'));assert(text.includes('Chưa phân công nhà thầu: 1'));assert(!/PRIVATE DESCRIPTION|Không nhắc|Đã xóa|<at|@all/.test(text));
 const many={at:s.at,rows:Array.from({length:25},(_,i)=>p('m'+i,'Kỹ sư '+i+'界'.repeat(80),'Tổ '+i+'界'.repeat(80)))};const bounded=F.namedReminderText(D,many);assert.equal((bounded.match(/Còn 15 đối tượng/g)||[]).length,2);assert(Buffer.byteLength(bounded)<10000);
 const empty=F.namedReminderText(D,{at:s.at,rows:[]});assert(empty.includes('không đếm trùng): 0'));
 // Store actual mock project rows; legacy defaults to counts only.
 for(const r of rows)store.set('sitecamV8Projects/p1/drawings/d/pins/'+r.id,r);const args={projectId:'p1',mode:'custom',from:'2020-01-01',to:'2020-01-01'};
 const old=await R.status(db,'p1',env);assert.equal(old.namedReminders,false);const pre=await F.manual({b:{op:'feishuPreview',...args},db,env});assert(!pre.text.includes('NHẮC VIỆC THEO'));
 const settings={op:'feishuConfigure',projectId:'p1',label:'Test group',url:env.SITECAM_FEISHU_WEBHOOK,secret:env.SITECAM_FEISHU_SIGN_SECRET,auto:true,namedReminders:true,revision:old.revision,confirm:true};
 await assert.rejects(R.update(db,{...settings,namedReminders:'true'},env));const c=await R.update(db,settings,env);assert(c.namedReminders);
 await assert.rejects(F.manual({b:{op:'feishuSend',...args,digest:pre.digest,confirm:true},db,env,fetcher}));
 const fresh=await F.manual({b:{op:'feishuPreview',...args},db,env});assert(fresh.text.includes('NHẮC VIỆC THEO')&&fresh.text.includes('Nguyễn A'));assert(!fresh.text.includes('Winner')&&!fresh.text.includes('PRIVATE DESCRIPTION'));
 // A reassignment must invalidate preview even when headline totals unchanged.
 const path='sitecamV8Projects/p1/drawings/d/pins/a';const before=store.get(path);store.set(path,{...before,management:{...before.management,engineer:'New owner'}});await assert.rejects(F.manual({b:{op:'feishuSend',...args,digest:fresh.digest,confirm:true},db,env,fetcher}),/thay đổi/);
 const newPreview=await F.manual({b:{op:'feishuPreview',...args},db,env});assert(newPreview.text.includes('New owner'));assert.equal((await F.manual({b:{op:'feishuSend',...args,digest:newPreview.digest,confirm:true},db,env,fetcher})).state,'sent');assert.equal((await F.manual({b:{op:'feishuSend',...args,digest:newPreview.digest,confirm:true},db,env,fetcher})).state,'duplicate');
 const now=Date.parse('2026-06-01T00:00:00Z'); // Monday and first day of month
 const auto=await F.scheduled(db,{env,fetcher,now,stopAt:Date.now()+30000});assert.equal(auto.state,'sent');assert.equal((sent.at(-1).body.content.text.match(/NHẮC VIỆC THEO/g)||[]).length,1);assert(sent.at(-1).body.content.text.includes('BÁO CÁO TUẦN')&&sent.at(-1).body.content.text.includes('BÁO CÁO THÁNG'));
 assert.equal((await F.scheduled(db,{env,fetcher,now,stopAt:Date.now()+30000})).state,'duplicate');await R.update(db,{...settings,revision:c.revision,namedReminders:false},env);const off=await F.manual({b:{op:'feishuPreview',...args},db,env});assert(!off.text.includes('NHẮC VIỆC THEO'));console.log('PASS opt-in/default, unique priority, group counts, omitted groups, sanitization, scope, stale reassignment, combined cron, dedup, opt-out');
})().catch(e=>{console.error(e);process.exitCode=1;});
