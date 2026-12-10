'use strict';
const crypto=require('node:crypto'),c=require('./internal_core.cjs');
const policy=require('./internal_code_policy.cjs');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
function key(required=true){const s=process.env.SITECAM_CODE_VAULT_KEY||'';if(!s&&!required)return null;if(!/^[a-fA-F0-9]{64}$/.test(s))c.fail('code_vault_not_configured',503);return Buffer.from(s,'hex');}
const aad=(scope,id,hash)=>Buffer.from(JSON.stringify(['sitecam-code-v1',scope,id,hash]));
function seal(code,scope,id,required=false){const k=key(required);if(!k)return null;const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',k,iv);cipher.setAAD(aad(scope,id,digest(code)));const data=Buffer.concat([cipher.update(code,'utf8'),cipher.final()]);return {v:1,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:data.toString('hex')};}
function open(r,scope){const k=key();if(!r?.vault||r.vault.v!==1)return null;try{const v=r.vault,d=crypto.createDecipheriv('aes-256-gcm',k,Buffer.from(v.iv,'hex'));d.setAAD(aad(scope,r.id,r.hash));d.setAuthTag(Buffer.from(v.tag,'hex'));const code=Buffer.concat([d.update(Buffer.from(v.data,'hex')),d.final()]).toString('utf8');return policy.fullPattern.test(code)&&digest(code)===r.hash?code:null;}catch{return null;}}
function exportRow(r,scope,now,valid=true){const enabled=r.enabled===true,status=!enabled?'revoked':!valid?'old_generation':policy.expired(r,now)?'expired':'active';const code=status==='active'?open(r,scope):null;return {status:status==='active'&&!code?'not_saved':status,code:code||''};}
module.exports={key,seal,open,digest,exportRow};
