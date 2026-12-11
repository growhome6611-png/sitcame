'use strict';
const crypto=require('node:crypto');
const TTL=8*60*60*1000;
const roles=new Set(['legacy','engineer','supervisor','manager','support']);
function issueOfflineGrant({uid,projectId,role,generation,now=Date.now(),privateKey}){
  if(!privateKey)throw Error('offline_signing_not_configured');
  const key=crypto.createPrivateKey(privateKey);
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('offline_signing_invalid_key');
  if(typeof uid!=='string'||!uid||typeof projectId!=='string'||!projectId||!roles.has(role)||!Number.isSafeInteger(generation)||generation<0||!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-TTL)throw Error('offline_grant_invalid');
  const payload=Buffer.from(JSON.stringify({v:1,aud:'sitecam-offline',uid,projectId,role,generation,iat:now,exp:now+TTL})).toString('base64url');
  const signature=crypto.sign('sha256',Buffer.from(payload),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  return {payload,signature};
}
module.exports={issueOfflineGrant,TTL};
