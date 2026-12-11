// Deployment-pinned public verification key; never trust a key from localStorage.
 // Replace null with the PUBLIC P-256 JWK derived from the server signing key.
 // Private signing material belongs only in the server environment.
 export const OFFLINE_TRUSTED_KEY=null;
 export function sameOfflineKey(a,b){
  const valid=k=>k?.kty==='EC'&&k.crv==='P-256'&&typeof k.x==='string'&&typeof k.y==='string'&&/^[A-Za-z0-9_-]{43}$/.test(k.x)&&/^[A-Za-z0-9_-]{43}$/.test(k.y)&&!('d' in k);
  return !!(valid(a)&&valid(b)&&a.x===b.x&&a.y===b.y);
 }
