// Recovery scratchpad, deliberately separate from the upload queue.
const prefix='sitecam:editor-scratch:v1:';
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=256;
export function createEditorScratch({storage,clock=()=>Date.now()}){
 function key(s){if(!s||![s.uid,s.projectId,s.drawingId,s.pinId].every(validId))throw Error('scratch_scope_invalid');return prefix+JSON.stringify([s.uid,s.projectId,s.drawingId,s.pinId]);}
 function validate(v){return v&&typeof v.description==='string'&&v.description.length<=16000&&['open','progress','closed'].includes(v.state)&&Number.isSafeInteger(v.version)&&v.version>=0&&Number.isSafeInteger(v.page)&&v.page>0&&Number.isFinite(v.x)&&v.x>=0&&v.x<=1&&Number.isFinite(v.y)&&v.y>=0&&v.y<=1;}
 return {
  save(scope,value){const k=key(scope);if(!validate(value))throw Error('scratch_invalid');const row={description:value.description,state:value.state,version:value.version,page:value.page,x:value.x,y:value.y,at:clock()};if(!Number.isSafeInteger(row.at)||row.at<0)throw Error('scratch_invalid');storage.setItem(k,JSON.stringify(row));return row;},
  load(scope){const raw=storage.getItem(key(scope));if(!raw||raw.length>100000)return null;try{const row=JSON.parse(raw);return validate(row)&&Number.isSafeInteger(row.at)&&row.at>=0?row:null;}catch{return null;}},
  remove(scope){storage.removeItem(key(scope));},
  list(uid,projectId,drawingId){if(![uid,projectId,drawingId].every(validId))throw Error('scratch_scope_invalid');const rows=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;try{const a=JSON.parse(k.slice(prefix.length));if(a.length!==4||a[0]!==uid||a[1]!==projectId||a[2]!==drawingId||!validId(a[3]))continue;const scope={uid,projectId,drawingId,pinId:a[3]},value=this.load(scope);if(value)rows.push({scope,value});}catch{}}return rows.sort((a,b)=>b.value.at-a.value.at);}
 };
}
