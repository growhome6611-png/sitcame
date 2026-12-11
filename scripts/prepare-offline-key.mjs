// Generate a public-only verification module from the deployment signing key.
import {createPrivateKey,createPublicKey} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export function deriveOfflinePublicKey(pem){
 if(!pem)return null;
 const key=createPrivateKey(pem);
 if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('Offline signing key must be P-256');
 const {kty,crv,x,y}=createPublicKey(key).export({format:'jwk'});
 return {kty,crv,x,y};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const key=deriveOfflinePublicKey(process.env.SITECAM_OFFLINE_SIGNING_PRIVATE_KEY);
 await writeFile('internal_offline_public_key.mjs','export const OFFLINE_TRUSTED_KEY='+JSON.stringify(key)+';\n');
 console.log(key?'Offline public verification key prepared.':'Offline cold recovery disabled: no signing key configured.');
}
