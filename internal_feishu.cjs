'use strict';
const crypto=require('node:crypto'),R=require('./internal_feishu_registry.cjs');
const fail=(msg,status=400)=>{throw Object.assign(Error(msg),{status});};
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
function config(env=process.env){
 const id=String(env.SITECAM_FEISHU_PROJECT_ID||'').trim(), url=String(env.SITECAM_FEISHU_WEBHOOK||'').trim(), secret=String(env.SITECAM_FEISHU_SIGN_SECRET||'').trim();
 const ready=/^[A-Za-z0-9_-]{1,100}$/.test(id)&&/^https:\/\/open\.(?:feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\/[A-Za-z0-9-]{20,100}$/.test(url)&&secret.length>=8&&secret.length<=512;
 return {ready,id,url,secret,auto:env.SITECAM_FEISHU_AUTO==='1'&&env.VERCEL_ENV==='production'};
}
function status(env=process.env){const c=config(env);return {ready:c.ready,projectId:c.ready?c.id:'',auto:c.ready&&c.auto};}
function body(text,c,now=Date.now()){
 const timestamp=String(Math.floor(now/1000)),sign=crypto.createHmac('sha256',timestamp+'\n'+c.secret).update('').digest('base64');
 const out={timestamp,sign,msg_type:'text',content:{text:'SITECAM | '+text}};
 if(Buffer.byteLength(JSON.stringify(out))>19000)fail('Báo cáo vượt giới hạn tin nhắn Feishu.');return out;
}
async function deliver(text,c,fetcher=fetch,now=Date.now()){
 let r,j;try{r=await fetcher(c.url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body(text,c,now)),signal:AbortSignal.timeout(8000)});j=await r.json();}catch{fail('Feishu chưa xác nhận gửi. Kiểm tra nhóm trước khi gửi lại.',502);}
 if(!r.ok||!((j?.code===0)||(j?.code===undefined&&j?.StatusCode===0)))fail('Feishu từ chối hoặc chưa xác nhận tin nhắn. Kiểm tra webhook, chữ ký và từ khóa.',502);
}
async function snapshot(db,c,stopAt=Date.now()+18000){
 const D=await import('./internal_dashboard.js'),pr=db.collection('sitecamV8Projects').doc(c.id);
 const access=async()=>{if(Date.now()>stopAt)fail('Quá thời gian đọc báo cáo Feishu.',503);const p=(await pr.get()).data();if(!p||p.archived===true||p.locked===true)fail('Công trình Feishu không hoạt động hoặc đang khóa.',403);return p;};
 const read=async(q,n)=>{const s=await q.limit(n).get();return s.docs.map(d=>({...d.data(),id:d.id}));};
 const p=await access();const s=await D.scanDashboard({projects:async()=>[{id:c.id,name:p.name}],access,drawings:async(_,d,n)=>read(pr.collection('drawings').where('active','==',true),n),pins:async(_,d,n)=>read(pr.collection('drawings').doc(d).collection('pins'),n)},{projectId:c.id},{alive:()=>Date.now()<stopAt,limits:{projects:1,drawings:100,pins:2000,perDrawing:500}});
 return {D,s,access};
}
// Named reminders are an explicit per-group opt-in. Use the same scoped snapshot
// as the report; no new data access or Feishu recipient lookup.
function namedReminderText(D,s){
 const day=D.localDay(s.at),rows=s.rows.filter(r=>!r.deleted&&['open','progress'].includes(r.state));
 const safe=v=>Array.from(String(v||'').normalize('NFC').replace(/[\p{Cc}\p{Cf}<>@]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,90).join('');
 const flags=r=>({overdue:D.execRisk(r,'overdue',day),today:D.execRisk(r,'today',day),serious:D.execRisk(r,'serious',day)});
 const priority=rows.filter(r=>Object.values(flags(r)).some(Boolean));
 const lines=['四、责任人整改提醒 / NHẮC VIỆC THEO NGƯỜI PHỤ TRÁCH',`当前优先问题 / Lỗi ưu tiên hiện tại (không đếm trùng): ${priority.length}`, '按当前分工及状态统计 / Theo phân công và trạng thái hiện tại, mọi ngày tạo.'];
 for(const [field,title] of [['engineer','工程师 / Kỹ sư'],['contractor','分包 / Nhà thầu']]){
  const map=new Map();let unassigned=0;
  for(const r of priority){const m=r.management||{},raw=String(m[field]||'').normalize('NFC').trim();if(!raw||!safe(raw)){unassigned++;continue;}const k=raw.toLocaleLowerCase('vi');if(!map.has(k))map.set(k,{name:safe(raw),total:0,overdue:0,today:0,serious:0});const g=map.get(k),f=flags(r);g.total++;for(const a of ['overdue','today','serious'])if(f[a])g[a]++;}
  const sorted=[...map.values()].sort((a,b)=>b.serious-a.serious||b.overdue-a.overdue||b.today-a.today||b.total-a.total||a.name.localeCompare(b.name,'vi'));
  lines.push('',title+` (${sorted.length})`);
  for(const [i,g] of sorted.slice(0,10).entries())lines.push(`${i+1}. ${g.name}: 优先 / Ưu tiên ${g.total} · 逾期 / Quá hạn ${g.overdue} · 今日到期 / Hôm nay ${g.today} · 严重 / Nghiêm trọng ${g.serious}`);
  if(sorted.length>10)lines.push(`其余 / Còn ${sorted.length-10} đối tượng (${sorted.slice(10).reduce((n,g)=>n+g.total,0)} lỗi trong nhóm này); xem SiteCam.`);
  lines.push(`未分工 / Chưa phân công ${field==='engineer'?'kỹ sư':'nhà thầu'}: ${unassigned}`);
 }
 lines.push('请负责人核对并更新整改证据 / Đề nghị người phụ trách kiểm tra, đôn đốc và cập nhật bằng chứng khắc phục trên SiteCam.','同一问题可在两个责任组及多个指标中出现 / Một lỗi có thể xuất hiện ở cả hai nhóm trách nhiệm và nhiều chỉ tiêu. Không cộng các nhóm thành tổng.');
 return lines.join('\n');
}
function prepare(D,s,mode,from,to,named=false){
 if(!['today','yesterday','week','lastweek','month','lastmonth','custom'].includes(mode))fail('Kỳ báo cáo không hợp lệ.');
 const r=D.periodReport(s,from,to),reminder=named?namedReminderText(D,s):'';const text=D.reportMessage(r,mode)+(reminder?'\n\n'+reminder:'');
 const digest=hash(JSON.stringify([mode,r.from,r.to,r.items,r.total,r.drawings,r.scopeText,reminder]));return {text,digest,r};
}
async function once(db,c,key,text,{fetcher=fetch,now=Date.now(),access=async()=>{}}={}){
 // Reserve BEFORE network I/O: a timeout/crash must not cause duplicate posts.
 const ref=db.collection('sitecamFeishuDelivery').doc(hash(c.id+'|'+key));
 const reserved=await db.runTransaction(async t=>{if((await t.get(ref)).exists)return false;t.set(ref,{projectId:c.id,key,state:'reserved',at:new Date(now).toISOString()});return true;});
 if(!reserved)return {state:'duplicate'};
 try{await access();await deliver(text,c,fetcher,now);await ref.set({state:'sent',finishedAt:new Date().toISOString()},{merge:true});return {state:'sent'};}
 catch(e){try{await ref.set({state:'unconfirmed',finishedAt:new Date().toISOString()},{merge:true});}catch{}throw e;}
}
async function manual({b,db,env=process.env,fetcher=fetch,now=Date.now()}){
 if(b.op==='feishuStatus'&&!b.projectId)return status(env); // legacy client compatibility
 if(b.op==='feishuStatus')return R.status(db,b.projectId,env);
 if(['feishuConfigure','feishuRemove'].includes(b.op))return R.update(db,b,env);
 const c=await R.get(db,b.projectId,env);if(!c.ready)fail('Công trình này chưa được cấu hình nhóm Feishu.',503);
 const {D,s,access}=await snapshot(db,c);const p=prepare(D,s,b.mode,b.from,b.to,c.namedReminders===true),digest=hash(p.digest+'|'+c.revision);
 if(b.op==='feishuPreview')return {text:p.text,digest,projectName:s.projects[0].name,label:c.label||''};
 if(b.op!=='feishuSend'||b.confirm!==true||b.digest!==digest)fail('Số liệu hoặc nhóm nhận đã thay đổi. Hãy xem lại báo cáo.',409);
 const checked=async()=>{await access();const fresh=await R.get(db,c.id,env);if(!fresh.ready||fresh.revision!==c.revision)fail('Cấu hình nhóm đã thay đổi.',409);};
 return once(db,c,'manual|'+D.localDay(now)+'|'+p.r.from+'|'+p.r.to,p.text,{fetcher,now,access:checked});
}
async function scheduled(db,{env=process.env,now=Date.now(),stopAt=Date.now()+18000,fetcher=fetch}={}){
 const ids=await R.automatic(db,env);if(!ids.length)return {state:'disabled'};const results=[];
 // Rotate the first project daily, so a busy project cannot always starve the others.
 const offset=Math.floor((now+7*3600000)/86400000)%ids.length;
 for(const id of ids.slice(offset).concat(ids.slice(0,offset))){
  if(Date.now()+9500>=stopAt){results.push({projectId:id,state:'skipped_budget'});continue;}
  try{const c=await R.get(db,id,env);if(!c.ready||!c.auto){results.push({projectId:id,state:'disabled'});continue;}
   const {D,s,access}=await snapshot(db,c,Math.min(stopAt-8500,Date.now()+15000));const day=D.localDay(now);const modes=['yesterday'];if(new Date(day+'T00:00:00Z').getUTCDay()===1)modes.push('lastweek');if(day.endsWith('-01'))modes.push('lastmonth');
   const text=modes.map(mode=>{const [from,to]=D.reportRange(mode,day);return prepare(D,s,mode,from,to).text;}).join('\n\n----------------\n\n')+(c.namedReminders?'\n\n'+namedReminderText(D,s):'');
   if(Date.now()+8500>=stopAt){results.push({projectId:id,state:'skipped_budget'});continue;}
   const checked=async()=>{await access();const fresh=await R.get(db,id,env);if(!fresh.ready||!fresh.auto||fresh.revision!==c.revision)fail('Cấu hình nhóm đã thay đổi.',409);};
   results.push({projectId:id,...await once(db,c,'auto|'+day,text,{fetcher,now,access:checked})});
  }catch{results.push({projectId:id,state:'unconfirmed_or_failed'});}
 }
 return {state:results.length===1?results[0].state:'multi',results};
}
module.exports={config,status,body,deliver,snapshot,prepare,namedReminderText,once,manual,scheduled};
