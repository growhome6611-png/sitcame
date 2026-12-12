// Presentation only. A summary never grants access, downloads data or changes
// queued operations. The caller must verify the exact account/drawing scope.
import {verifyOfflineGrant} from './internal_offline_verify.mjs';
const bool=value=>value===true?true:value===false?false:null;
const count=(value,max=10000)=>Number.isSafeInteger(value)&&value>=0&&value<=max?value:null;
const timestamp=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const label=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,180):'';
const readyText=value=>value===true?'Đã lưu đủ':value===false?'Chưa lưu đủ':'Chưa kiểm tra được';

/**
 * Scope: the selected drawing's PDF/pin pages, and media on its current page.
 * Media counts include legacy report metadata when a pin requires it.
 * `grantMinutes: 0` with a verified valid grant means less than one minute;
 * expiry must come from grantState or grantExpiresAt, not rounded minutes.
 * A known newer current-page snapshot prevents complete readiness without
 * preventing reopening the older saved drawing/page. No network read is implied.
 * `percent` is 100 only for a fully verified scope; partial states use counts.
 */
export function summarizeOfflineReadiness(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))input={};
 const checkedAt=timestamp(input.checkedAt),scopeLabel=label(input.scopeLabel);
 const pdfReady=bool(input.pdfReady),shellReady=bool(input.shellReady),currentPageReady=bool(input.currentPageReady);
 const currentPageStale=input.currentPageStale===undefined?false:bool(input.currentPageStale);
 const resumeReady=input.resumeReady===undefined?true:bool(input.resumeReady);
 const totalPages=count(input.totalPages),rawPinPages=count(input.pinPages),mediaTotal=count(input.mediaTotal),rawMediaReady=count(input.mediaReady);
 const pinPages=totalPages!==null&&totalPages>0&&rawPinPages!==null&&rawPinPages<=totalPages?rawPinPages:null;
 const mediaReady=mediaTotal!==null&&rawMediaReady!==null&&rawMediaReady<=mediaTotal?rawMediaReady:null;
 const pinCountsValid=pinPages!==null,mediaCountsValid=mediaReady!==null;
 const pending=count(input.pending),minutes=count(input.grantMinutes,24*60),expiresAt=timestamp(input.grantExpiresAt);
 const grantStates=['valid','missing','expired','unknown'];
 const explicitGrant=input.grantState===undefined?null:grantStates.includes(input.grantState)?input.grantState:'unknown';
 let grantState=explicitGrant||(input.grantValid===true?'valid':input.grantValid===false?'missing':'unknown');
 if(grantState==='valid'&&input.grantValid!==true)grantState='unknown';
 if(explicitGrant==='missing'&&input.grantValid===true)grantState='unknown';
 if(input.grantError===true)grantState='unknown';
 const invalidExpiry=input.grantExpiresAt!==undefined&&input.grantExpiresAt!==null&&expiresAt===null;
 if(grantState==='valid'&&(invalidExpiry||(expiresAt!==null&&checkedAt===null)))grantState='unknown';
 if((grantState==='valid'||explicitGrant==='expired')&&expiresAt!==null&&checkedAt!==null&&expiresAt<=checkedAt)grantState='expired';
 if(explicitGrant==='expired'&&!input.grantError)grantState='expired';
 const grantValid=grantState==='valid';
 const errors={pdf:input.pdfError===true,shell:input.shellError===true,grant:input.grantError===true,pins:input.pinError===true,media:input.photoError===true};
 const unknown=Object.values(errors).some(Boolean)||pdfReady===null||shellReady===null||currentPageReady===null||currentPageStale===null||resumeReady===null||grantState==='unknown'||!pinCountsValid||!mediaCountsValid;
 const restartReady=pdfReady===true&&shellReady===true&&grantValid&&currentPageReady===true&&resumeReady===true&&!errors.pdf&&!errors.shell&&!errors.grant&&!errors.pins;
 const ready=restartReady&&!unknown&&!currentPageStale&&pinPages===totalPages&&mediaReady===mediaTotal;
 const hasData=pdfReady===true||shellReady===true||currentPageReady===true||(pinPages!==null&&pinPages>0)||(mediaReady!==null&&mediaReady>0);
 const state=grantState==='expired'?'expired':ready?'ready':unknown?'unknown':hasData?'partial':'missing';
 const untouched=[input.pdfReady,input.shellReady,input.currentPageReady,input.grantValid,input.grantState,input.totalPages,input.pinPages,input.mediaReady,input.mediaTotal].every(x=>x===undefined)&&!Object.values(errors).some(Boolean);
 const headline={
  ready:'Ngoại tuyến: đủ bản vẽ, ghim và ảnh trang này',
  partial:'Ngoại tuyến: đã lưu một phần',
  missing:'Ngoại tuyến: chưa lưu đủ để mở lại',
  expired:'Ngoại tuyến: quyền mở lại đã hết hạn',
  unknown:untouched?'Ngoại tuyến: chưa kiểm tra':'Ngoại tuyến: chưa kiểm tra đầy đủ'
 }[state];
 let grantText=grantState==='valid'?'Đã xác minh':grantState==='expired'?'Đã hết hạn · cần chuẩn bị lại khi có mạng':grantState==='missing'?'Chưa có quyền mở lại ngoại tuyến':'Chưa kiểm tra được';
 if(grantState==='valid'&&minutes!==null)grantText+=' · còn '+(minutes===0?'dưới 1':minutes)+' phút';
 const pinText=pinCountsValid?pinPages+'/'+totalPages+' trang của bản vẽ này':'Chưa xác định số trang đã lưu';
 const mediaText=currentPageReady!==true?'Chưa xác định vì chưa xác nhận ghim trang này':mediaCountsValid?(mediaTotal===0?'0/0 ghim · trang này không cần ảnh/thông tin nguồn':mediaReady+'/'+mediaTotal+' ghim đủ ảnh và thông tin nguồn'):'Chưa xác định số ghim đủ ảnh/thông tin nguồn';
 const lines=[
  ...(scopeLabel?['Bản vẽ: '+scopeLabel]:[]),
  'PDF: '+(errors.pdf?'Chưa kiểm tra được':readyText(pdfReady)),
  'Chương trình: '+(errors.shell?'Chưa kiểm tra được':readyText(shellReady)),
  'Quyền mở lại: '+grantText,
  'Bản vẽ mở lại: '+(resumeReady===true?'Đã ghi nhớ bản vẽ này':resumeReady===false?'Chưa ghi nhớ bản vẽ để mở lại':'Chưa kiểm tra được bản vẽ đã ghi nhớ'),
  'Ghim đã lưu: '+pinText+(errors.pins?' · kiểm tra chưa hoàn tất':''),
  'Trang đang xem: '+(currentPageReady===true?'Đã có dữ liệu ghim, kể cả trang không có ghim':currentPageReady===false?'Chưa có dữ liệu ghim đã lưu':'Chưa kiểm tra được'),
  ...(currentPageStale===true?['Ghim trang này: đã có bản mới; cần chuẩn bị lại dữ liệu trên máy']:[]),
  'Ảnh/thông tin trang đang xem: '+mediaText+(errors.media?' · kiểm tra chưa hoàn tất':''),
  'Hàng chờ gửi lên hệ thống: '+(pending===null?'Chưa kiểm tra được':pending+' cập nhật'),
  ready?'Đã kiểm tra đủ dữ liệu nêu trên. Ảnh của các trang khác cần kiểm tra riêng.':restartReady?'Có thể mở lại bản vẽ; một phần dữ liệu còn thiếu hoặc chưa kiểm tra.':'Chưa xác nhận đủ điều kiện mở lại ngoại tuyến.'
 ];
 const detail=[scopeLabel,pinText,currentPageReady===true&&mediaCountsValid?'Ảnh/thông tin trang này: '+mediaReady+'/'+mediaTotal+' ghim':'Ảnh trang này: chưa xác nhận'].filter(Boolean).join(' · ');
 return Object.freeze({state,ready,restartReady,resumeReady,currentPageStale,headline,detail,lines:Object.freeze(lines),checkedAt,scopeLabel,grantState,grantMinutes:minutes,grantExpiresAt:expiresAt,pending,percent:ready?100:null,counts:Object.freeze({pinPages,totalPages:totalPages>0?totalPages:null,mediaReady,mediaTotal}),errors:Object.freeze(errors)});
}

/**
 * Inspect one saved drawing grant without deleting even an expired or damaged
 * record. Historical verification is solely for the expiry label: an expired
 * result never exposes an authorizing `grant` object.
 */
export async function inspectStoredOfflineGrant({storage,publicKey,uid,projectId,drawingId,now=Date.now(),cryptoProvider=globalThis.crypto}={}){
 const result=(state,grant=null,expiresAt=null)=>Object.freeze({state,grant,expiresAt});
 const validScope=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max;
 if(!validScope(uid,256)||!validScope(projectId,256)||!validScope(drawingId,150)||timestamp(now)===null)return result('unknown');
 const key='sitecam:offline-grant:v1:'+JSON.stringify([uid,projectId,drawingId]);
 try{
  const raw=storage?.getItem(key);
  if(raw===null)return result('missing');
  if(typeof raw!=='string'||raw.length>4500)return result('unknown');
  const envelope=JSON.parse(raw);
  if(!envelope||typeof envelope!=='object'||Array.isArray(envelope))return result('unknown');
  const options={publicKey,uid,projectId,drawingId,now,cryptoProvider};
  try{
   const grant=await verifyOfflineGrant(envelope,options);
   if(storage.getItem(key)!==raw)return result('unknown');
   return result('valid',grant,grant.exp);
  }catch{}
  // Inspect only the bounded issue time before verifying the full signature
  // and scope again. No other unverified payload field affects the result.
  const payload=envelope.payload;
  if(typeof payload!=='string'||!payload||payload.length>4096||!/^[A-Za-z0-9_-]+$/.test(payload)||payload.length%4===1)return result('unknown');
  const bytes=Uint8Array.from(atob(payload.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const issued=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))?.iat;
  if(timestamp(issued)===null||issued>now)return result('unknown');
  const historical=await verifyOfflineGrant(envelope,{...options,now:issued});
  if(storage.getItem(key)!==raw||historical.exp>now)return result('unknown');
  return result('expired',null,historical.exp);
 }catch{return result('unknown');}
}
