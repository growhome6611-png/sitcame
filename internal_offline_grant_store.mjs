import {verifyOfflineGrant} from './internal_offline_verify.mjs';
// Only signed grant envelopes are persisted, never authentication tokens or signing keys.
// The caller must supply an independently trusted public key and authenticated identity.
export function createOfflineGrantStore({storage,publicKey,clock=()=>Date.now(),cryptoProvider=globalThis.crypto}){
  const prefix='sitecam:offline-grant:v1:';
  let revision=0;
  function key(uid,projectId){
    if(typeof uid!=='string'||!uid||uid.length>256||typeof projectId!=='string'||!projectId||projectId.length>256)throw Error('offline_grant_invalid');
    return prefix+JSON.stringify([uid,projectId]);
  }
  const verify=(grant,uid,projectId)=>verifyOfflineGrant(grant,{publicKey,uid,projectId,now:clock(),cryptoProvider});
  return {
    async save(grant,uid,projectId){
      const k=key(uid,projectId),run=revision,envelope={payload:grant?.payload,signature:grant?.signature},result=await verify(envelope,uid,projectId);
      // Recheck the clock and envelope before committing after async signature verification.
      const now=clock();if(run!==revision||!Number.isSafeInteger(now)||now<result.iat||now>=result.exp)throw Error('offline_grant_invalid');
      storage.setItem(k,JSON.stringify(envelope));
      return result;
    },
    async load(uid,projectId){
      const k=key(uid,projectId),raw=storage.getItem(k);if(raw===null)return null;
      try{
        if(typeof raw!=='string'||raw.length>4500)throw Error('offline_grant_invalid');
        const result=await verify(JSON.parse(raw),uid,projectId);
        const now=clock();
        if(storage.getItem(k)!==raw||!Number.isSafeInteger(now)||now<result.iat||now>=result.exp)return null;
        return result;
      }catch(_){if(storage.getItem(k)===raw)storage.removeItem(k);return null;}
    },
    remove(uid,projectId){revision++;storage.removeItem(key(uid,projectId));},
    clearUser(uid){
      revision++;
      if(typeof uid!=='string'||!uid)throw Error('offline_grant_invalid');
      const keys=[];
      for(let i=0;i<storage.length;i++){
        const k=storage.key(i);if(!k?.startsWith(prefix))continue;
        try{const scope=JSON.parse(k.slice(prefix.length));if(Array.isArray(scope)&&scope.length===2&&scope[0]===uid)keys.push(k);}catch(_){}
      }
      for(const k of keys)storage.removeItem(k);
    }
  };
}
