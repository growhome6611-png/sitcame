'use strict';
const crypto=require('node:crypto');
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
function prepare(D,s,mode,from,to){
 if(!['today','yesterday','week','lastweek','month','lastmonth','custom'].includes(mode))fail('Kỳ báo cáo không hợp lệ.');
 const r=D.periodReport(s,from,to);const text=D.reportMessage(r,mode);
 const digest=hash(JSON.stringify([mode,r.from,r.to,r.items,r.total,r.drawings,r.scopeText]));return {text,digest,r};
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
 if(b.op==='feishuStatus')return status(env);
 const c=config(env);if(!c.ready)fail('Feishu chưa cấu hình trên Vercel.',503);if(b.projectId!==c.id)fail('Chỉ được gửi vào nhóm công trình đã cấu hình.',403);
 const {D,s,access}=await snapshot(db,c);const p=prepare(D,s,b.mode,b.from,b.to);
 if(b.op==='feishuPreview')return {text:p.text,digest:p.digest,projectName:s.projects[0].name};
 if(b.op!=='feishuSend'||b.confirm!==true||b.digest!==p.digest)fail('Số liệu đã thay đổi hoặc chưa xác nhận. Hãy xem lại báo cáo.',409);
 return once(db,c,'manual|'+D.localDay(now)+'|'+p.r.from+'|'+p.r.to,p.text,{fetcher,now,access});
}
async function scheduled(db,{env=process.env,now=Date.now(),stopAt=Date.now()+18000,fetcher=fetch}={}){
 const c=config(env);if(!c.auto)return {state:'disabled'};if(!c.ready)return {state:'not_configured'};if(Date.now()+9000>=stopAt)return {state:'skipped_budget'};
 const {D,s,access}=await snapshot(db,c,stopAt-8500);const day=D.localDay(now);const modes=['yesterday'];if(new Date(day+'T00:00:00Z').getUTCDay()===1)modes.push('lastweek');if(day.endsWith('-01'))modes.push('lastmonth');
 const text=modes.map(mode=>{const [from,to]=D.reportRange(mode,day);return prepare(D,s,mode,from,to).text;}).join('\n\n----------------\n\n');
 if(Date.now()+8500>=stopAt)return {state:'skipped_budget'};
 return once(db,c,'auto|'+day,text,{fetcher,now,access});
}
module.exports={config,status,body,deliver,snapshot,prepare,once,manual,scheduled};
