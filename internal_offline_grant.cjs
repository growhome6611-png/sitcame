'use strict';
const crypto=require('node:crypto');
const TTL=8*60*60*1000;
const roles=new Set(['legacy','engineer','supervisor','manager','support','admin']);
function issueOfflineGrant({uid,projectId,role,generation,now=Date.now(),privateKey,drawing=null,contractor=null}){
  if(!privateKey)throw Error('offline_signing_not_configured');
  const key=crypto.createPrivateKey(privateKey);
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('offline_signing_invalid_key');
  if(typeof uid!=='string'||!uid||typeof projectId!=='string'||!projectId||!(roles.has(role)||role==='contractor'&&contractor)||!Number.isSafeInteger(generation)||generation<0||!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-TTL)throw Error('offline_grant_invalid');
  if(contractor&&(role!=='contractor'||drawing||typeof contractor.fullDrawings!=='boolean'||
   ![contractor.name,contractor.contractor,contractor.memberName].every(x=>typeof x==='string'&&x.length>0&&x.length<=180)))throw Error('offline_grant_invalid');
  if(drawing!==null&&(!drawing||typeof drawing.id!=='string'||!drawing.id||drawing.id.length>150||typeof drawing.name!=='string'||!drawing.name||drawing.name.length>180||!Number.isSafeInteger(drawing.size)||drawing.size<5||drawing.size>24*1024*1024))throw Error('offline_drawing_invalid');
  const scope={};
  if(contractor)scope.contractor=contractor;
  if(drawing)scope.drawing={id:drawing.id,name:drawing.name,size:drawing.size};
  const payload=Buffer.from(JSON.stringify({v:1,aud:contractor?'sitecam-offline-contractor':'sitecam-offline',uid,projectId,role,generation,iat:now,exp:now+TTL,...scope})).toString('base64url');
  const signature=crypto.sign('sha256',Buffer.from(payload),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  return {payload,signature};
}
module.exports={issueOfflineGrant,TTL};
