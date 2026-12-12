'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {enabled}=require('../internal_multi_pilot.cjs');
const cfg={web:{projectId:'sitecam-pilot'}};
const ready={VERCEL_ENV:'preview',SITECAM_MULTI_ADMIN_PILOT:'1',SITECAM_MULTI_RULES_VERSION:'10.3.21',SITECAM_MULTI_PILOT_PROJECT_ID:'sitecam-pilot',SITECAM_MULTI_PRODUCTION_PROJECT_ID:'sitecam-production'};
test('pilot requires explicit preview opt-in, current rules and isolated project IDs',()=>assert.equal(enabled(cfg,ready),true));
for(const key of Object.keys(ready))test('missing or empty '+key+' disables pilot',()=>{const env={...ready};delete env[key];assert.equal(enabled(cfg,env),false);env[key]='';assert.equal(enabled(cfg,env),false);});
test('production, mismatched pilot and reused production project cannot activate',()=>{
 for(const override of [{VERCEL_ENV:'production'},{SITECAM_MULTI_PILOT_PROJECT_ID:'different'},{SITECAM_MULTI_PRODUCTION_PROJECT_ID:'sitecam-pilot'},{SITECAM_MULTI_RULES_VERSION:'10.3.20'}])assert.equal(enabled(cfg,{...ready,...override}),false);
 assert.equal(enabled(undefined,ready),false);
});
