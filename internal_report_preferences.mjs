// Report presentation preferences only. These values never grant data access.
export const REPORT_DEFAULTS=Object.freeze({layout:'classic',quality:'fast',issueType:'all',sort:'pin',includeStats:true,scope:'drawing',state:'all',contractor:''});
const choices=Object.freeze({layout:['classic','modern','landscape','contractor'],quality:['fast','print'],issueType:['all','safety','quality'],sort:['pin','contractor'],scope:['page','drawing'],state:['all','open','progress','closed']});
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const scope=value=>typeof value==='string'&&value.length>0&&value.length<=256&&!/[\u0000-\u001f\u007f]/.test(value)?value:'';
const key=(kind,uid,projectId='')=>'sitecam_v10323_report_'+kind+':'+JSON.stringify([uid,projectId]);
const storageDefault=()=>{try{return globalThis.localStorage;}catch{return null;}};

function contractor(value){
 if(typeof value!=='string'||value.length>205||/[\u0000-\u001f\u007f]/.test(value))return '';
 return value===''||value==='unassigned'||/^name:\S/.test(value)?value:'';
}
function preferences(value={}){
 const out={...REPORT_DEFAULTS};
 if(!record(value))return out;
 for(const [field,allowed] of Object.entries(choices))if(allowed.includes(value[field]))out[field]=value[field];
 if(typeof value.includeStats==='boolean')out.includeStats=value.includeStats;
 out.contractor=contractor(value.contractor);
 return out;
}
function authorName(value,uid){
 if(typeof value!=='string'||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))return '';
 const name=value.replace(/\s+/g,' ').trim();
 if(!name||name.length>100||name===uid||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name))return '';
 return name;
}

/**
 * `contractorValues`, when supplied to load(), is the list of current option values
 * (for example ['', 'name:nhà thầu a', 'unassigned']). Unknown saved filters reset
 * to all contractors. Author edits are intentionally not persisted with settings.
 */
export function createReportPreferences({storage=storageDefault()}={}){
 // Retain choices for this open app if storage is full/disabled, without claiming
 // that they will survive a reload. save()/rememberName() return durability status.
 const volatile=new Map();
 function read(kind,uid,projectId=''){
  const k=key(kind,uid,projectId);
  let raw;
  try{raw=volatile.has(k)?volatile.get(k):storage?.getItem(k);}catch{return null;}
  if(typeof raw!=='string'||raw.length>4096)return null;
  try{const data=JSON.parse(raw);return record(data)&&data.v===1&&data.uid===uid&&data.projectId===projectId?data:null;}catch{return null;}
 }
 function write(kind,uid,projectId,data){
  const k=key(kind,uid,projectId),raw=JSON.stringify({v:1,uid,projectId,...data});
  volatile.set(k,raw);
  try{
   if(!storage?.setItem||!storage?.getItem)return false;
   // roleUI may resolve the same registered name repeatedly while rendering.
   // Compare against durable storage, not the volatile fallback: a failed write
   // must remain retryable and must never be reported as persisted.
   if(storage.getItem(k)===raw){volatile.delete(k);return true;}
   storage.setItem(k,raw);
   if(storage.getItem(k)!==raw)return false;
   volatile.delete(k);return true;
  }catch{return false;}
 }
 function load({uid,projectId='',contractorValues}={}){
  uid=scope(uid);projectId=scope(projectId);
  if(!uid)return {...REPORT_DEFAULTS};
  const global=read('prefs',uid),local=projectId?read('project',uid,projectId):null;
  const values=preferences({...global?.values,contractor:local?.contractor||''});
  if(Array.isArray(contractorValues)&&!contractorValues.includes(values.contractor))values.contractor='';
  return values;
 }
 function save({uid,projectId=''}={},values={}){
  uid=scope(uid);projectId=scope(projectId);
  if(!uid||!record(values))return false;
  const next=preferences({...load({uid,projectId}),...values});
  const {contractor:filter,...global}=next;
  const globalSaved=write('prefs',uid,'',{values:global});
  const projectSaved=!projectId||!own(values,'contractor')||write('project',uid,projectId,{contractor:filter});
  return globalSaved&&projectSaved;
 }
 function rememberName({uid,projectId='',name}={}){
  if(projectId!==''&&!scope(projectId))return false;
  uid=scope(uid);projectId=scope(projectId);
  if(!uid)return false;
  const valid=authorName(name,uid);
  if(!valid)return false;
  return write('name',uid,projectId,{name:valid});
 }
 function cachedName(uid,projectId=''){
  return authorName(read('name',uid,projectId)?.name,uid);
 }
 function resolveAuthor({session,user,joinedRows=[],projectId='',remember=true}={}){
  const uid=scope(session?.uid),p=scope(projectId);
  if(!uid)return '';
  const company=authorName(session.companyIdentity?session.company?.name:'',uid);
  // A missing/inactive company record must not recover a previous company name.
  if(session.companyIdentity===true&&!company)return '';
  const row=session.role!=='admin'&&p&&Array.isArray(joinedRows)?joinedRows.find(row=>row?.id===p):null;
  const hasMember=record(row)&&own(row,'memberName');
  const member=authorName(hasMember?row.memberName:'',uid);
  const profile=authorName(user?.uid===uid?user.displayName:'',uid);
  if(remember){
   if(company||profile)rememberName({uid,name:company||profile});
   if(member)rememberName({uid,projectId:p,name:member});
   else if(hasMember)write('name',uid,p,{name:''});
  }
  // A current registered name wins over all stored values. The per-project
  // fallback is used only for that project, including a cold offline restore.
  return company||member||profile||(!hasMember&&p?cachedName(uid,p):'')||cachedName(uid);
 }
 return Object.freeze({load,save,rememberName,resolveAuthor});
}
