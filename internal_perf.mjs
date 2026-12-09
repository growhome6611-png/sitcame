// Bounded parallel PDF reads. Preserve offsets, byte counts and access checks at caller.
export async function readPdfChunks({size,fetchChunk,alive,progress=()=>{},chunkSize=2*1024*1024}) {
  if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(chunkSize)||chunkSize<=0)throw Error('PDF size invalid');
  const result=new Uint8Array(size); let completed=0;
  const check=()=>{if(!alive())throw Error('Da doi cong trinh.');};
  for(let start=0;start<size;start+=2*chunkSize){
    check();
    const offsets=[start,start+chunkSize].filter(offset=>offset<size);
    const batch=await Promise.allSettled(offsets.map(async offset=>{
      check(); const data=await fetchChunk(offset);check();
      if(data.offset!==offset||typeof data.data!=='string')throw Error('PDF offset invalid');
      const raw=atob(data.data),length=Math.min(chunkSize,size-offset);
      if(raw.length!==length)throw Error('PDF khong day du');
      for(let i=0;i<length;i++)result[offset+i]=raw.charCodeAt(i);
      completed+=length;progress(completed,size);
    }));
    const fail=batch.find(r=>r.status==='rejected');if(fail)throw fail.reason;
  }
  check();return result;
}
// Count base64 string lengths conservatively (2 bytes per UTF-16 code unit).
export function putMediaLRU(map,key,value,{maxEntries=24,maxBytes=24*1024*1024}={}){
  const bytes=v=>2*((v.before?.length||0)+(v.after?.length||0));
  map.delete(key);if(bytes(value)>maxBytes)return;
  map.set(key,value);let total=0;for(const v of map.values())total+=bytes(v);
  while(map.size>maxEntries||total>maxBytes){const oldest=map.keys().next().value;total-=bytes(map.get(oldest));map.delete(oldest);}
}
export function getMediaLRU(map,key){const value=map.get(key);if(value){map.delete(key);map.set(key,value);}return value;}
