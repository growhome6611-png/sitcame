import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,webcrypto} from 'node:crypto';
import signer from '../internal_offline_grant.cjs';
import {verifyOfflineGrant,TTL} from '../internal_offline_verify.mjs';
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const key=privateKey.export({type:'pkcs8',format:'pem'});
const now=1700000000000;
const input={uid:'member1',projectId:'project1',role:'engineer',generation:2,now,privateKey:key};
const options={uid:input.uid,projectId:input.projectId,now,publicKey:publicKey.export({format:'jwk'}),cryptoProvider:webcrypto};
const issue=()=>signer.issueOfflineGrant(input);
test('valid grant',async()=>{const r=await verifyOfflineGrant(issue(),options);assert.equal(r.role,'engineer');assert.equal(r.exp,now+TTL);assert.equal(r.generation,2);});
test('expired grant at boundary',async()=>assert.rejects(verifyOfflineGrant(issue(),{...options,now:now+TTL})));
test('last valid millisecond',async()=>assert.equal((await verifyOfflineGrant(issue(),{...options,now:now+TTL-1})).uid,input.uid));
test('future issue time',async()=>assert.rejects(verifyOfflineGrant(issue(),{...options,now:now-1})));
test('wrong account',async()=>assert.rejects(verifyOfflineGrant(issue(),{...options,uid:'another'})));
test('wrong project',async()=>assert.rejects(verifyOfflineGrant(issue(),{...options,projectId:'another'})));
test('tampered role',async()=>{const g=issue(),p=JSON.parse(Buffer.from(g.payload,'base64url'));p.role='manager';g.payload=Buffer.from(JSON.stringify(p)).toString('base64url');await assert.rejects(verifyOfflineGrant(g,options));});
test('untrusted signing key',async()=>{const other=generateKeyPairSync('ec',{namedCurve:'prime256v1'});await assert.rejects(verifyOfflineGrant(issue(),{...options,publicKey:other.publicKey.export({format:'jwk'})}));});
// V10.3.14 intentionally supports signed admin recovery; account, project,
// drawing and lifetime restrictions still apply to these grants.
test('signed admin grant remains bound to its account, project, drawing and expiry',async()=>{
  const drawing={id:'drawing1',name:'Approved PDF',size:100};
  const g=signer.issueOfflineGrant({...input,uid:'admin1',role:'admin',drawing});
  const scope={...options,uid:'admin1',drawingId:drawing.id};
  const verified=await verifyOfflineGrant(g,scope);
  assert.equal(verified.role,'admin');assert.equal(verified.uid,'admin1');
  assert.equal(verified.projectId,input.projectId);assert.deepEqual(verified.drawing,drawing);
  assert.equal(verified.generation,input.generation);assert.equal(verified.exp,now+TTL);
  await assert.rejects(verifyOfflineGrant(g,{...scope,uid:'member1'}),/offline_grant_invalid/);
  await assert.rejects(verifyOfflineGrant(g,{...scope,projectId:'another'}),/offline_grant_invalid/);
  await assert.rejects(verifyOfflineGrant(g,{...scope,drawingId:'another'}),/offline_drawing_invalid/);
  await assert.rejects(verifyOfflineGrant(g,{...scope,now:now+TTL}),/offline_grant_invalid/);
});
const unsupportedRoles=['company','contractor','owner','ADMIN','',null];
test('issuer rejects company, contractor and unknown offline roles',()=>{
  for(const role of unsupportedRoles)assert.throws(()=>signer.issueOfflineGrant({...input,role}),/offline_grant_invalid/);
});
test('verifier rejects unsupported roles even with a valid trusted signature',async()=>{
  const original=JSON.parse(Buffer.from(issue().payload,'base64url'));
  for(const role of unsupportedRoles){
    const payload=Buffer.from(JSON.stringify({...original,role})).toString('base64url');
    const signature=sign('sha256',Buffer.from(payload),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
    await assert.rejects(verifyOfflineGrant({payload,signature},options),/offline_grant_invalid/);
  }
});
test('missing and malformed signature',async()=>{for(const signature of ['', 'abc', '***'])await assert.rejects(verifyOfflineGrant({...issue(),signature},options));});

test('backdated issuance accepts a slow device without extending signed TTL',async()=>{const g=signer.issueOfflineGrant({...input,now:now-120000});const r=await verifyOfflineGrant(g,{...options,now:now-119999});assert.equal(r.exp,now-120000+TTL);await assert.rejects(verifyOfflineGrant(g,{...options,now:now-120001}));await assert.rejects(verifyOfflineGrant(g,{...options,now:r.exp}));});
