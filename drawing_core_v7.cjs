'use strict';
const core=require('./company_core_v7.cjs');
const MAX=24*1024*1024, CHUNK=2*1024*1024;
function allowed(p,u,d){if(!d||d.active===false||!core.projectVisible(p,u))return false;const r=core.role(p,u);return ['owner','crew'].includes(r)?d.contractorIds.includes(core.member(p,u).contractorId):core.areaScope(p,u,d.areaId);}
function publicDrawing(d){return {id:d.id,name:d.name,areaId:d.areaId,size:d.size,active:d.active!==false};}
function view(p,u){return (p.drawings||[]).filter(d=>allowed(p,u,d)).map(publicDrawing);}
function adminView(p,u){return u.orgRole==='admin'?(p.drawings||[]).map(d=>({...publicDrawing(d),contractorIds:d.contractorIds})):[];}
function find(p,u,id){const d=(p.drawings||[]).find(d=>d.id===id);if(!allowed(p,u,d))core.fail('drawing_forbidden',403);return d;}
function validate(p,b,meta){if(!core.validId(b.id)||!p.areas.some(a=>a.id===b.areaId)||!Array.isArray(b.contractorIds)||b.contractorIds.length>100||!b.contractorIds.every(id=>p.contractors.some(c=>c.id===id)))core.fail('invalid_drawing');if(typeof b.fileId!=='string'||!/^[A-Za-z0-9_-]{10,150}$/.test(b.fileId))core.fail('invalid_drawing');if(!meta||meta.mimeType!=='application/pdf'||meta.trashed||meta.capabilities?.canDownload!==true||!Number.isSafeInteger(Number(meta.size))||Number(meta.size)<5||Number(meta.size)>MAX||typeof meta.version!=='string'||!meta.version||!/^([a-f0-9]{32})$/i.test(meta.md5Checksum||''))core.fail('drawing_invalid_file');return {id:b.id,name:core.text(b.name,180,true),areaId:b.areaId,contractorIds:[...new Set(b.contractorIds)],fileId:b.fileId,size:Number(meta.size),driveVersion:meta.version,md5:meta.md5Checksum,active:true};}
function checkMeta(d,m){if(m.mimeType!=='application/pdf'||m.trashed||!m.capabilities?.canDownload||Number(m.size)!==d.size||m.version!==d.driveVersion||m.md5Checksum!==d.md5)core.fail('drawing_changed',409);}
function link(p,u,i,b){const id=b.location?.drawingId;if(!id)return i;const d=find(p,u,id);if(d.areaId!==i.areaId||!Number.isFinite(i.location.x)||!Number.isFinite(i.location.y)||!Number.isInteger(i.location.page))core.fail('invalid_drawing_location');if(i.contractorId&&!d.contractorIds.includes(i.contractorId))core.fail('drawing_contractor_required');return {...i,location:{...i.location,drawing:d.name,drawingId:d.id},drawingPage:d.id+':'+i.location.page};}
function offset(d,x){if(!Number.isSafeInteger(x)||x<0||x>=d.size||x%CHUNK!==0)core.fail('invalid_range');return Math.min(d.size-1,x+CHUNK-1);}
module.exports={MAX,CHUNK,allowed,view,adminView,find,publicDrawing,validate,checkMeta,link,offset};
