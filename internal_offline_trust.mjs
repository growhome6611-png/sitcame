// Deployment-pinned public verification key; never trust a key from localStorage.
 // Generated module contains public coordinates only.
 export {OFFLINE_TRUSTED_KEY} from './internal_offline_public_key.mjs';
 export function sameOfflineKey(a,b){
  const valid=k=>k?.kty==='EC'&&k.crv==='P-256'&&typeof k.x==='string'&&typeof k.y==='string'&&/^[A-Za-z0-9_-]{43}$/.test(k.x)&&/^[A-Za-z0-9_-]{43}$/.test(k.y)&&!('d' in k);
  return !!(valid(a)&&valid(b)&&a.x===b.x&&a.y===b.y);
 }
