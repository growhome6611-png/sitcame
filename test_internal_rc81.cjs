'use strict';
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
(async()=>{
 const {readApiResponse,startupMessage}=await import('./internal_api_response.mjs');
 const r=(status,body)=>({status,ok:status>=200&&status<300,text:async()=>body});
 for(const [status,body] of [[500,'A server error has occurred'],[502,'<html>bad gateway</html>'],[404,'not found'],[403,'Access denied'],[200,'<html>login</html>'],[200,'null'],[200,'[]']])await assert.rejects(readApiResponse(r(status,body)),new RegExp('api_http_'+status));
 assert.equal((await readApiResponse(r(200,'{"configured":true}'))).configured,true);
 await assert.rejects(readApiResponse(r(503,'{"error":"server_module_error"}')),/server_module_error/);
 await assert.rejects(readApiResponse(r(500,'{"error":"<unsafe response>"}')),/api_http_500/);
 assert.match(startupMessage(Error('api_http_500')),/HTTP 500/);
 const cjs=require('./internal_management.cjs'),esm=await import('./internal_management.mjs');
 const a=require('./internal_assignment.cjs'),ae=await import('./internal_assignment.mjs');
 assert.deepEqual(Object.keys(cjs).sort(),Object.keys(esm).sort());assert.deepEqual(Object.keys(a).sort(),Object.keys(ae).sort());
 for(const p of [{state:'open',management:{deadline:'2026-12-09',engineer:'An'}},{state:'closed'},{state:'progress',management:{deadline:'2026-12-01'}}]){assert.deepEqual(cjs.current(p),esm.current(p));assert.deepEqual(a.dueStatus(p,'2026-12-09'),ae.dueStatus(p,'2026-12-09'));}
 const cold=spawnSync(process.execPath,['--no-experimental-require-module','-e',`const a=require('./api/internal.js');let status; a.makeHandler(()=>null)({method:'GET',query:{},headers:{}},{setHeader(){},status(n){status=n;return this},json(body){if(status!==200||body.configured!==false||body.release!==require('./package.json').version)process.exitCode=1;}}).catch(()=>process.exitCode=1)`],{encoding:'utf8'});assert.equal(cold.status,0,cold.stderr);
 console.log('PASS RC8.1: cold start without require(ESM), response error handling, server/browser parity and version');
})().catch(e=>{console.error(e);process.exitCode=1});
