const crypto=require('node:crypto');
const scope='https://www.googleapis.com/auth/drive';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const {GOOGLE_CLIENT_ID:id,GOOGLE_CLIENT_SECRET:secret,SITECAM_SESSION_SECRET:key,SITECAM_BASE_URL:base}=process.env;
 const reply=(n,x)=>res.status(n).json(x);
 if(!id||!secret||!key||key.length<32||!base||!/^https:\/\/[^/]+$/.test(base))return reply(503,{error:'oauth_not_configured'});
 const redirect=base+'/api/drive-auth?action=callback';
 const k=crypto.createHash('sha256').update(key).digest();
 const seal=x=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',k,iv);return Buffer.concat([iv,c.update(JSON.stringify(x)),c.final(),c.getAuthTag()]).toString('base64url')};
 const open=x=>{try{const b=Buffer.from(x||'','base64url'),d=crypto.createDecipheriv('aes-256-gcm',k,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return JSON.parse(Buffer.concat([d.update(b.subarray(12,-16)),d.final()]))}catch{return null}};
 const cookies=Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')));
 const cookie=(name,value,age)=>`${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
 const session=()=>{const s=open(cookies.sc_drive);return s?.kind==='session'&&s.exp>Date.now()?s:null};
 const action=req.query.action;
 const exchange=async p=>{const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:id,client_secret:secret,...p})});return {ok:r.ok,data:await r.json()}};
 try{
 if(action==='start'&&req.method==='GET'){
 const state=crypto.randomBytes(32).toString('base64url'),verifier=crypto.randomBytes(32).toString('base64url');
 res.setHeader('Set-Cookie',cookie('sc_state',seal({kind:'state',state,verifier,exp:Date.now()+600000}),600));
 const q=new URLSearchParams({client_id:id,redirect_uri:redirect,response_type:'code',scope,access_type:'offline',prompt:'consent',state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
 return res.redirect(302,'https://accounts.google.com/o/oauth2/v2/auth?'+q);
 }
 if(action==='callback'&&req.method==='GET'){
 const s=open(cookies.sc_state);res.setHeader('Set-Cookie',cookie('sc_state','',0));
 if(!s||s.kind!=='state'||s.exp<Date.now()||s.state!==req.query.state||!req.query.code)return res.redirect(302,base+'/?drive_auth=failed');
 const r=await exchange({code:req.query.code,code_verifier:s.verifier,redirect_uri:redirect,grant_type:'authorization_code'});
 if(!r.ok||!r.data.refresh_token||!String(r.data.scope||'').split(' ').includes(scope))return res.redirect(302,base+'/?drive_auth=failed');
 const age=180*86400;res.setHeader('Set-Cookie',[cookie('sc_state','',0),cookie('sc_drive',seal({kind:'session',refresh:r.data.refresh_token,exp:Date.now()+age*1000}),age)]);
 return res.redirect(302,base+'/?drive_auth=ok');
 }
 if(req.method!=='POST'||req.headers.origin!==base)return reply(403,{error:'forbidden'});
 const s=session();
 if(action==='logout'){
 res.setHeader('Set-Cookie',cookie('sc_drive','',0));
 if(s)try{await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token:s.refresh})})}catch{}
 return reply(200,{ok:true});
 }
 if(action==='token'){
 if(!s)return reply(401,{error:'login_required'});
 const r=await exchange({refresh_token:s.refresh,grant_type:'refresh_token'});
 if(!r.ok){if(r.data.error==='invalid_grant'){res.setHeader('Set-Cookie',cookie('sc_drive','',0));return reply(401,{error:'login_required'})}return reply(502,{error:'google_unavailable'})}
 const age=180*86400;res.setHeader('Set-Cookie',cookie('sc_drive',seal({kind:'session',refresh:r.data.refresh_token||s.refresh,exp:Date.now()+age*1000}),age));
 return reply(200,{access_token:r.data.access_token,expires_in:r.data.expires_in});
 }
 return reply(404,{error:'not_found'});
 }catch{return reply(502,{error:'google_unavailable'})}
};
