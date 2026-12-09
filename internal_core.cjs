'use strict';
const drawing=require('./drawing_core_v7.cjs');
function fail(code,status=400){throw Object.assign(Error(code),{status});}
function id(v){if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(v))fail('invalid_id');return v;}
function email(v){v=String(v||'').trim().toLowerCase();if(v.length>254||!/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(v))fail('invalid_email');return v;}
function text(v,max,required=false){if(typeof v!=='string'||v.length>max||required&&!v.trim())fail('invalid_text');return v.trim();}
function photo(v){if(v===undefined||v==='')return '';if(typeof v!=='string'||v.length>64000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))fail('invalid_photo');const b=Buffer.from(v.split(',')[1],'base64');if(b.length<4||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)fail('invalid_photo');return v;}
function pin(b,old,u,at){const out={id:id(b.pinId),description:text(b.description,2000,true),state:b.state,version:(old?.version||0)+1,createdBy:old?.createdBy||u,createdAt:old?.createdAt||at,updatedBy:u,updatedAt:at};if(!['open','progress','closed'].includes(out.state))fail('invalid_state');if(old){Object.assign(out,{x:old.x,y:old.y,page:old.page});if(old.legacyImported===true){out.legacyImported=true;out.legacyCode=old.legacyCode||'';}}else{if(!Number.isInteger(b.page)||b.page<1||b.page>10000||![b.x,b.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1))fail('invalid_location');Object.assign(out,{x:b.x,y:b.y,page:b.page});}return out;}
function version(old,v){if((old?.version||0)!==v)fail('stale_version',409);}
function drawingRecord(b,m){const d=drawing.validate({areas:[{id:'shared'}],contractors:[]},{id:id(b.drawingId),name:text(b.name,180,true),areaId:'shared',contractorIds:[],fileId:b.fileId},m);return d;}
function role(m){if(!m||m.active!==true||!['admin','member'].includes(m.role))fail('member_required',403);return m.role;}
function admin(m){if(role(m)!=='admin')fail('admin_required',403);}
// Minimal project feed; written in the same transaction as the pin and audit event.
function notification(next,old,ctx){const kind=!old?'new':next.state!==old.state?'state':ctx.before||ctx.after?'photo':next.description!==old.description?'edit':null;if(!kind)return null;return {kind,pinId:next.id,drawingId:id(ctx.drawingId),drawingName:String(ctx.drawingName||'').slice(0,180),page:next.page,state:next.state,actorUid:id(ctx.uid),actorName:String(ctx.name||'').slice(0,100),summary:next.description.slice(0,160),at:next.updatedAt,version:next.version};}
module.exports={notification,fail,id,email,text,photo,pin,version,drawingRecord,role,admin};
