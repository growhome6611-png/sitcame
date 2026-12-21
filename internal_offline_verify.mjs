// Verify only with a trusted, independently provisioned P-256 public key.
export const TTL=8*60*60*1000;
const roles=new Set(['legacy','engineer','supervisor','manager','support','admin']);
function decode(s,max){
  if(typeof s!=='string'||!s.length||s.length>max||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('offline_grant_invalid');
  const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/'));
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
export async function verifyOfflineGrant(grant,{publicKey,uid,projectId,drawingId=null,contractor=false,now=Date.now(),cryptoProvider=globalThis.crypto}={}){
  if(!publicKey||!cryptoProvider?.subtle||typeof uid!=='string'||!uid||typeof projectId!=='string'||!projectId||!Number.isSafeInteger(now))throw Error('offline_grant_invalid');
  const bytes=decode(grant?.payload,4096),sig=decode(grant?.signature,128);
  if(sig.length!==64)throw Error('offline_grant_invalid');
  const key=await cryptoProvider.subtle.importKey('jwk',publicKey,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await cryptoProvider.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,sig,new TextEncoder().encode(grant.payload)))throw Error('offline_grant_signature');
  let p;try{p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw Error('offline_grant_invalid');}
  if(!p||p.v!==1||p.aud!==(contractor?'sitecam-offline-contractor':'sitecam-offline')||p.uid!==uid||p.projectId!==projectId||!(contractor?p.role==='contractor':roles.has(p.role))||!Number.isSafeInteger(p.generation)||p.generation<0||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat<0||p.exp-p.iat!==TTL||now<p.iat||now>=p.exp)throw Error('offline_grant_invalid');
  const base={uid:p.uid,projectId:p.projectId,role:p.role,generation:p.generation,iat:p.iat,exp:p.exp};
  if(contractor){
   const v=p.contractor;
   if(p.drawing||drawingId!==null||!v||typeof v.fullDrawings!=='boolean'||
    ![v.name,v.contractor,v.memberName].every(x=>typeof x==='string'&&x.length>0&&x.length<=180))throw Error('offline_grant_invalid');
   return Object.freeze({...base,contractor:Object.freeze({id:p.projectId,name:v.name,contractor:v.contractor,memberName:v.memberName,
    title:typeof v.title==='string'?v.title.slice(0,100):'',category:typeof v.category==='string'?v.category.slice(0,100):'',fullDrawings:v.fullDrawings})});
  }
  const d=p.drawing;
  if(d!==undefined&&(!d||typeof d.id!=='string'||!d.id||d.id.length>150||typeof d.name!=='string'||!d.name||d.name.length>180||!Number.isSafeInteger(d.size)||d.size<5||d.size>24*1024*1024))throw Error('offline_drawing_invalid');
  if(drawingId!==null&&d?.id!==drawingId)throw Error('offline_drawing_invalid');
  return Object.freeze({...base,...(d?{drawing:Object.freeze({id:d.id,name:d.name,size:d.size})}:{})});
}
