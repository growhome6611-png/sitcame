'use strict';
// Generated from internal_management.mjs; keep exports in sync.
// RC5: issue management data, shared by server and browser. No access-control meaning.
const fields=['contractor','engineer','issueType','severity','repeats','repairDays','deadline','location'];
const types={quality:'Chất lượng / 质量',safety:'An toàn / 安全',progress:'Tiến độ / 进度',unclassified:'Chưa phân loại / 未分类'};
const levels={low:'Nhẹ / 轻微',medium:'Trung bình / 一般',high:'Nghiêm trọng / 严重',critical:'Đặc biệt nghiêm trọng / 重大'};
const empty=()=>({contractor:'',engineer:'',issueType:'unclassified',severity:'',repeats:null,repairDays:null,deadline:'',location:''});
function normalize(v){
 const bad=()=>{throw Object.assign(Error('invalid_management'),{status:400});};
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!fields.includes(k)))bad();
 const o=empty();for(const k of ['contractor','engineer','location','deadline']){if(v[k]===undefined)continue;if(typeof v[k]!=='string'||v[k].length>(k==='location'?200:k==='deadline'?10:100))bad();o[k]=v[k].trim();}
 if(v.issueType!==undefined){if(typeof v.issueType!=='string'||!Object.hasOwn(types,v.issueType))bad();o.issueType=v.issueType;}
 if(v.severity!==undefined){if(typeof v.severity!=='string'||(v.severity!==''&&!Object.hasOwn(levels,v.severity)))bad();o.severity=v.severity;}
 for(const k of ['repeats','repairDays']){if(v[k]===undefined||v[k]===null)continue;if(!Number.isInteger(v[k])||v[k]<1||v[k]>(k==='repeats'?999:365))bad();o[k]=v[k];}
 if(o.deadline){if(!/^\d{4}-\d{2}-\d{2}$/.test(o.deadline)||!Number.isFinite(Date.parse(o.deadline))||new Date(o.deadline).toISOString().slice(0,10)!==o.deadline)bad();}
 return o;
}
function current(p){return {...empty(),...(p?.management||{})};}
function dayVN(now=Date.now()){return new Date(+now+7*3600000).toISOString().slice(0,10);}
function overdue(p,day=dayVN()){const m=current(p);return p.state!=='closed'&&!!m.deadline&&m.deadline<day;}
function fold(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim();}
function matches(p,{contractor='',engineer='',type='',severity='',due=false}={}){const m=current(p);return (!contractor||fold(m.contractor).includes(fold(contractor)))&&(!engineer||fold(m.engineer).includes(fold(engineer)))&&(!type||m.issueType===type)&&(!severity||m.severity===severity)&&(!due||overdue(p));}
function summary(p){const m=current(p);return [m.contractor,m.engineer,m.issueType!=='unclassified'?types[m.issueType]:'',m.severity?levels[m.severity]:'',m.deadline?'Hạn: '+m.deadline:'',overdue(p)?'Quá hạn / 逾期':''].filter(Boolean).join(' · ');}
function checkNotice(items,n){for(const {pin} of items){const m=current(pin);if(m.contractor&&fold(m.contractor)!==fold(n.contractor))throw Error('Nhà thầu trên ghim không khớp biên bản. Chọn lại ghim hoặc nhà thầu.');if(m.issueType!=='unclassified'&&m.issueType!==n.type)throw Error('Loại lỗi trên ghim không khớp biên bản.');}}

module.exports={fields,types,levels,empty,normalize,current,dayVN,overdue,fold,matches,summary,checkNotice};
