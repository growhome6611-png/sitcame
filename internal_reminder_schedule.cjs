'use strict';
const R=require('./internal_reminders.cjs');
const C=require('./internal_core.cjs');
const M=require('./internal_management.cjs');
function settings(env=process.env){
 const production=env.VERCEL_ENV==='production',enabled=env.SITECAM_REMINDER_ENABLED==='1',secretReady=typeof env.CRON_SECRET==='string'&&env.CRON_SECRET.length>=32;
 const projectId=String(env.SITECAM_REMINDER_PROJECT_ID||'').trim(),projectReady=/^[A-Za-z0-9_-]{1,100}$/.test(projectId);
 return {production,enabled,secretReady,projectReady,projectId,ready:production&&enabled&&secretReady&&projectReady};
}
function status(projectId,env=process.env){const s=settings(env);return {production:s.production,enabled:s.enabled,secretReady:s.secretReady,projectReady:s.projectReady,selected:s.projectReady&&s.projectId===projectId,ready:s.ready&&s.projectId===projectId,schedule:'0 0 * * *',timezone:'Asia/Ho_Chi_Minh'};}
async function dispatch(req,getConfig,getDeps,env=process.env,now=Date.now()){
 if(req.method!=='GET')C.fail('method_forbidden',405);
 const s=settings(env);
 if(!s.production||!R.authorized(env.CRON_SECRET,req.headers?.authorization))C.fail('reminder_forbidden',403);
 if(!s.enabled)return {state:'disabled',day:M.dayVN(now)};
 if(!s.projectReady)C.fail('reminder_project_not_configured',503);
 const cfg=getConfig();if(!cfg)C.fail('not_configured',503);
 const {db,messaging}=getDeps(cfg);
 // Never trust a project ID supplied by a URL or request body.
 return R.run(db,messaging,cfg,s.projectId,now,{stopAt:Date.now()+45000});
}
module.exports={settings,status,dispatch};
