'use strict';
// Generated from internal_assignment.mjs; keep exports in sync.
// RC7: project-wide name directory; names are labels, not access grants.
const {fold,dayVN,current}=require('./internal_management.cjs');
const bad=()=>{throw Object.assign(Error('invalid_directory'),{status:400});};
function normalizeDirectory(v){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['contractors','engineers'].includes(k)))bad();const out={};for(const k of ['contractors','engineers']){if(!Array.isArray(v[k])||v[k].length>100)bad();const names=[],seen=new Set();for(const raw of v[k]){if(typeof raw!=='string'||raw.length>100||/[\x00-\x1f\x7f]/.test(raw)||!raw.trim())bad();const n=raw.trim(),key=fold(n);if(seen.has(key))bad();seen.add(key);names.push(n);}out[k]=names;}return out;}
function directoryOf(p){return {version:p?.directoryVersion||0,contractors:p?.directory?.contractors||[],engineers:p?.directory?.engineers||[]};}
function directoryUpdate(p,b,actor,at){const old=directoryOf(p);if(!Number.isSafeInteger(b.version)||b.version!==old.version)throw Object.assign(Error('stale_directory'),{status:409});return {directory:normalizeDirectory(b.directory),directoryVersion:old.version+1,directoryUpdatedBy:actor,directoryUpdatedAt:at};}
function deadlineFrom(day,days){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||!Number.isInteger(days)||days<1||days>365)throw Error('Nhập số ngày khắc phục từ 1 đến 365.');return new Date(Date.parse(day)+days*86400000).toISOString().slice(0,10);}
function dueStatus(p,day=dayVN()){if(!['open','progress'].includes(p.state))return {kind:'inactive',days:null,label:''};const d=current(p).deadline;if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)return {kind:'unset',days:null,label:'Chưa đặt hạn'};const days=Math.round((Date.parse(d)-Date.parse(day))/86400000);return days<0?{kind:'overdue',days,label:`Quá hạn ${-days} ngày`}:days===0?{kind:'today',days,label:'Đến hạn hôm nay'}:days<=3?{kind:'soon',days,label:`Còn ${days} ngày`}:{kind:'later',days,label:`Còn ${days} ngày`};}
function dueCounts(rows,day=dayVN()){const result={overdue:0,today:0,soon:0,unset:0,later:0,inactive:0,unassigned:0};for(const p of rows){const s=dueStatus(p,day);result[s.kind]++;if(s.kind!=='inactive'&&(!current(p).contractor||!current(p).engineer))result.unassigned++;}return result;}

module.exports={normalizeDirectory,directoryOf,directoryUpdate,deadlineFrom,dueStatus,dueCounts};
