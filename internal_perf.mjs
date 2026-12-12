// Bounded parallel PDF reads. Preserve offsets, byte counts and access checks at caller.
export async function readPdfChunks({size,fetchChunk,alive,progress=()=>{},chunkSize=2*1024*1024,workers=2,retries=0,retryable=()=>false,wait=ms=>new Promise(r=>setTimeout(r,ms)),onRetry=()=>{},signal}) {
  if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(chunkSize)||chunkSize<=0)throw Error('PDF size invalid');
  const result=new Uint8Array(size); let completed=0;
  const controller=new AbortController();
  const abort=()=>controller.abort();
  const check=()=>{if(signal?.aborted||!alive())throw Error('Da doi cong trinh.');};
  check();signal?.addEventListener('abort',abort,{once:true});
  // Two rolling workers: a fast chunk no longer waits for its slower sibling.
  let next=0, failure=null;
  async function worker(){
    while(!failure && next<size){
      try{
        check();
        const offset=next;next+=chunkSize;
        let data;for(let attempt=0;;attempt++){
          check();if(failure)return;
          try{data=await fetchChunk(offset,controller.signal);break;}catch(err){
            check();if(failure)return;
            if(attempt>=retries||!retryable(err))throw err;
            onRetry(offset,attempt+1);await wait(Math.min(4000,500*2**attempt));
          }
        }
        check();if(failure)return;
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
      }catch(err){if(!failure){failure={err};abort();}}
    }
  }
  try{await Promise.all(Array.from({length:workers===1?1:2},()=>worker()));}finally{signal?.removeEventListener('abort',abort);}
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

// Viewport-only raster geometry, independent of PDF page rotation and pin coordinates.
export function detailRegion(paper,view,dpr=1,maxPixels=3000000){
  if(![paper.left,paper.top,paper.width,paper.height,view.left,view.top,view.width,view.height,dpr,maxPixels].every(Number.isFinite)||paper.width<=0||paper.height<=0||view.width<=0||view.height<=0||dpr<=0||maxPixels<4)return null;
  const x=Math.max(0,view.left-paper.left),y=Math.max(0,view.top-paper.top);
  const w=Math.min(paper.width,view.left+view.width-paper.left)-x,h=Math.min(paper.height,view.top+view.height-paper.top)-y;
  if(w<=0||h<=0)return null;
  const ratio=Math.min(dpr,2,Math.sqrt(maxPixels/(w*h)),2048/w,2048/h);
  const width=Math.max(1,Math.floor(w*ratio)),height=Math.max(1,Math.floor(h*ratio));
  if(width*height>maxPixels)return null;
  return {x,y,w,h,width,height,sx:width/w,sy:height/h};
}

// Display-only settings: never apply these limits to exported reports.
const QUALITY=Object.freeze({
 turbo:Object.freeze({label:'Turbo',baseZoom:1.5,dpr:1,maxPixels:1800000,maxSide:2048,detailPixels:0,detailDelay:0,prefetch:false}),
 balanced:Object.freeze({label:'Balanced',baseZoom:3,dpr:2,maxPixels:6000000,maxSide:4096,detailPixels:3000000,detailDelay:220,prefetch:true}),
 hd:Object.freeze({label:'HD',baseZoom:3,dpr:2,maxPixels:10000000,maxSide:4096,detailPixels:4000000,detailDelay:160,prefetch:false})
});
export function normalizeQuality(value,legacy){return Object.hasOwn(QUALITY,value)?value:legacy==='0'?'hd':'balanced';}
export function qualityProfile(value){return QUALITY[normalizeQuality(value)];}
export function nextQuality(value){return {turbo:'balanced',balanced:'hd',hd:'turbo'}[normalizeQuality(value)];}

// Only transient transport/service failures are retried. Never retry permission or integrity errors.
export function retryPdfError(err){
 return ['TimeoutError','NetworkError'].includes(err?.name)||err instanceof TypeError||
 ['drawing_drive_error','HTTP 429','HTTP 502','HTTP 503','HTTP 504','server_error'].includes(err?.message);
}
export function pdfWorkerCount(connection,quality){
 return quality==='turbo'||connection?.saveData===true||['slow-2g','2g','3g'].includes(connection?.effectiveType)?1:2;
}

// Native composition when available; fallback covers older mobile browsers.
export function combinePdfSignals(signal,timeout){
 if(!signal)return timeout;
 if(typeof AbortSignal.any==='function')return AbortSignal.any([signal,timeout]);
 const c=new AbortController();
 const stop=()=>{c.abort();signal.removeEventListener('abort',stop);timeout.removeEventListener('abort',stop);};
 if(signal.aborted||timeout.aborted)stop();else{signal.addEventListener('abort',stop,{once:true});timeout.addEventListener('abort',stop,{once:true});}
 return c.signal;
}

// Natural name order (BV_2 before BV_10), with stable tie-breaking.
const drawingNatural=new Intl.Collator('vi',{numeric:true,sensitivity:'base'});
const drawingAlpha=new Intl.Collator('vi',{numeric:false,sensitivity:'base'});
export function normalizeDrawingOrder(value){return ['natural','natural-desc','name','name-desc','original'].includes(value)?value:'natural';}
export function sortDrawings(rows,order='natural'){
 order=normalizeDrawingOrder(order);if(order==='original')return [...rows];
 const collator=order.startsWith('natural')?drawingNatural:drawingAlpha,dir=order.endsWith('-desc')?-1:1;
 return [...rows].sort((a,b)=>dir*(collator.compare(String(a.name||''),String(b.name||''))||drawingAlpha.compare(String(a.name||''),String(b.name||''))||String(a.id).localeCompare(String(b.id))));
}
