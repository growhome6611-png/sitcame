'use strict';
// Dedicated production cron route; uses same authorization and configuration.
const handler=require('./internal.js');
module.exports=(req,res)=>{req.query={...req.query,reminders:'daily'};return handler(req,res);};
