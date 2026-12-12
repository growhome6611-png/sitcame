import {createOfflineGrantStore} from './internal_offline_grant_store.mjs';
import {OFFLINE_TRUSTED_KEY,sameOfflineKey} from './internal_offline_trust.mjs';
// No Firebase token, role override, or authentication material is stored here.
// A remembered selection is merely a hint; only signed claims authorize recovery.
export const RESUME_KEY='sitecam:offline-resume:v1';
export function createOfflineResume({storage,publicKey=OFFLINE_TRUSTED_KEY,clock=()=>Date.now(),cryptoProvider=globalThis.crypto}={}){
 const valid=s=>s&&[s.uid,s.projectId,s.drawingId].every(x=>typeof x==='string'&&x.length>0&&x.length<=150);
 const store=createOfflineGrantStore({storage,publicKey,clock,cryptoProvider});
 return {
  async remember(grant,scope,serverKey){
   if(!valid(scope)||!sameOfflineKey(publicKey,serverKey))throw Error('offline_key_not_trusted');
   const result=await store.save(grant,scope.uid,scope.projectId,scope.drawingId);
   storage.setItem(RESUME_KEY,JSON.stringify({uid:scope.uid,projectId:scope.projectId,drawingId:scope.drawingId}));
   return result;
  },
  async restore(authenticatedUid,readPdf){
   if(!publicKey||typeof authenticatedUid!=='string'||!authenticatedUid)return null;
   const raw=storage.getItem(RESUME_KEY);let s;try{s=JSON.parse(raw);}catch{return null;}
   if(!valid(s)||s.uid!==authenticatedUid)return null;
   const g=await store.load(s.uid,s.projectId,s.drawingId);
   if(!g?.drawing||storage.getItem(RESUME_KEY)!==raw)return null;
   const bytes=await readPdf(g.uid,g.projectId,g.drawing);
   if(!(bytes instanceof Uint8Array)||bytes.length!==g.drawing.size||storage.getItem(RESUME_KEY)!==raw||clock()<g.iat||clock()>=g.exp)return null;
   // Recheck revocation/removal after the asynchronous PDF read.
   const confirmed=await store.load(s.uid,s.projectId,s.drawingId);
   if(!confirmed||confirmed.iat!==g.iat||confirmed.exp!==g.exp||confirmed.role!==g.role||confirmed.generation!==g.generation||confirmed.drawing?.size!==g.drawing.size||storage.getItem(RESUME_KEY)!==raw)return null;
   return {grant:confirmed,bytes};
  },
  clear(uid,projectId=null){
   let s;try{s=JSON.parse(storage.getItem(RESUME_KEY));}catch{}
   if(s?.uid===uid&&(projectId===null||s.projectId===projectId))storage.removeItem(RESUME_KEY);
   if(projectId===null)store.clearUser(uid);else store.remove(uid,projectId);
  }
 };
}
