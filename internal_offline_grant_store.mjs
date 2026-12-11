import {verifyOfflineGrant} from './internal_offline_verify.mjs';
// Only signed grant envelopes are persisted, never authentication tokens or signing keys.
// The caller must supply an independently trusted public key and authenticated identity.
export function createOfflineGrantStore({storage,publicKey,clock=()=>Date.now(),cryptoProvider=globalThis.crypto}){
  const prefix='sitecam:offline-grant:v1:';
  let revision=0;
  function key(uid,projectId,drawingId=null){
    if(typeof uid!=='string'||!uid||uid.length>256||typeof projectId!=='string'||!projectId||projectId.length>256)throw Error('offline_grant_invalid');
    if(drawingId!==null&&(typeof drawingId!=='string'||!drawingId||drawingId.length>150))throw Error('offline_drawing_invalid');
    return prefix+JSON.stringify(drawingId===null?[uid,projectId]:[uid,projectId,drawingId]);
  }
  const verify=(grant,uid,projectId,drawingId)=>verifyOfflineGrant(grant,{publicKey,uid,projectId,drawingId,now:clock(),cryptoProvider});
  return {
    async save(grant,uid,projectId,drawingId=null){
      const k=key(uid,projectId,drawingId),run=revision,envelope={payload:grant?.payload,signature:grant?.signature},result=await verify(envelope,uid,projectId,drawingId);
      // Recheck the clock and envelope before committing after async signature verification.
      const now=clock();if(run!==revision||!Number.isSafeInteger(now)||now<result.iat||now>=result.exp)throw Error('offline_grant_invalid');
      storage.setItem(k,JSON.stringify(envelope));
      return result;
    },
    async load(uid,projectId,drawingId=null){
      const k=key(uid,projectId,drawingId),raw=storage.getItem(k);if(raw===null)return null;
      try{
        if(typeof raw!=='string'||raw.length>4500)throw Error('offline_grant_invalid');
        const result=await verify(JSON.parse(raw),uid,projectId,drawingId);
        const now=clock();
        if(storage.getItem(k)!==raw||!Number.isSafeInteger(now)||now<result.iat||now>=result.exp)return null;
        return result;
      }catch(_){if(storage.getItem(k)===raw)storage.removeItem(k);return null;}
    },
    async listDrawings(uid,projectId){
      key(uid,projectId);const run=revision,ids=[];
      for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;try{const a=JSON.parse(k.slice(prefix.length));if(Array.isArray(a)&&a.length===3&&a[0]===uid&&a[1]===projectId&&typeof a[2]==='string'&&a[2]&&a[2].length<=150)ids.push(a[2]);}catch{}}
      const rows=[];for(const id of ids){if(run!==revision)return [];const g=await this.load(uid,projectId,id);if(g?.drawing)rows.push(g);}
      return run===revision?rows:[];
    },
    remove(uid,projectId){revision++;key(uid,projectId);const keys=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;try{const a=JSON.parse(k.slice(prefix.length));if(Array.isArray(a)&&a[0]===uid&&a[1]===projectId)keys.push(k);}catch{}}for(const k of keys)storage.removeItem(k);},
    clearUser(uid){
      revision++;
      if(typeof uid!=='string'||!uid)throw Error('offline_grant_invalid');
      const keys=[];
      for(let i=0;i<storage.length;i++){
        const k=storage.key(i);if(!k?.startsWith(prefix))continue;
        try{const scope=JSON.parse(k.slice(prefix.length));if(Array.isArray(scope)&&(scope.length===2||scope.length===3)&&scope[0]===uid)keys.push(k);}catch(_){}
      }
      for(const k of keys)storage.removeItem(k);
    }
  };
}
