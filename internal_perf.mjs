// Bounded parallel PDF reads. Preserve offsets, byte counts and access checks at caller.
export async function readPdfChunks({size,fetchChunk,alive,progress=()=>{},chunkSize=2*1024*1024}) {
  if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(chunkSize)||chunkSize<=0)throw Error('PDF size invalid');
  const result=new Uint8Array(size); let completed=0;
  const check=()=>{if(!alive())throw Error('Da doi cong trinh.');};
  // Two rolling workers: a fast chunk no longer waits for its slower sibling.
  let next=0, failure=null;
  async function worker(){
    while(!failure && next<size){
      try{
        check();
        const offset=next;next+=chunkSize;
        const data=await fetchChunk(offset);check();if(failure)return;
        if(data.offset!==offset)throw Error('PDF offset invalid');
        const length=Math.min(chunkSize,size-offset);
        if(data.bytes instanceof Uint8Array){
          if(data.bytes.length!==length)throw Error('PDF khong day du');
          result.set(data.bytes,offset);
        }else{
          if(typeof data.data!=='string')throw Error('PDF offset invalid');
          const raw=atob(data.data);
          if(raw.length!==length)throw Error('PDF khong day du');
          for(let i=0;i<length;i++)result[offset+i]=raw.charCodeAt(i);
        }
        completed+=length;progress(completed,size);
      }catch(err){if(!failure)failure={err};}
    }
  }
  await Promise.all([worker(),worker()]);
  if(failure)throw failure.err;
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

// The same authorized POST endpoint can respond with binary bytes or legacy JSON.
export async function readPdfChunkResponse(response,readJson){
  const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!response.ok||type!=='application/octet-stream')return readJson(response);
  const offset=response.headers.get('x-sitecam-pdf-offset');
  if(offset===null||! /^(0|[1-9][0-9]*)$/.test(offset)||!Number.isSafeInteger(Number(offset)))throw Error('PDF offset invalid');
  return {offset:Number(offset),bytes:new Uint8Array(await response.arrayBuffer())};
}
