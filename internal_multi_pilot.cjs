'use strict';
// Server-owned deployment capability. Request fields can never enable the pilot.
function enabled(cfg,env=process.env){
 return env.VERCEL_ENV==='preview'&&env.SITECAM_MULTI_ADMIN_PILOT==='1'
  &&env.SITECAM_MULTI_RULES_VERSION==='10.3.21'
  &&typeof env.SITECAM_MULTI_PILOT_PROJECT_ID==='string'&&env.SITECAM_MULTI_PILOT_PROJECT_ID.length>0
  &&typeof env.SITECAM_MULTI_PRODUCTION_PROJECT_ID==='string'&&env.SITECAM_MULTI_PRODUCTION_PROJECT_ID.length>0
  &&cfg?.web?.projectId===env.SITECAM_MULTI_PILOT_PROJECT_ID
  &&cfg.web.projectId!==env.SITECAM_MULTI_PRODUCTION_PROJECT_ID;
}
module.exports={enabled};
