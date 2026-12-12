import test from 'node:test';
import assert from 'node:assert/strict';
import {readPdfChunks,readPdfChunkResponse,putMediaLRU,getMediaLRU,detailRegion,normalizeQuality,qualityProfile,nextQuality,retryPdfError,pdfWorkerCount,combinePdfSignals,sortDrawings,normalizeDrawingOrder} from '../internal_perf.mjs';

const source=Uint8Array.from({length:23},(_,i)=>i);
const chunk=(offset)=>({offset,data:Buffer.from(source.slice(offset,offset+4)).toString('base64')});
const options={size:source.length,chunkSize:4,alive:()=>true};
test('PDF chunks preserve all bytes, offsets and tail',async()=>{
  const progress=[];let active=0,max=0;
  const bytes=await readPdfChunks({...options,fetchChunk:async offset=>{
    active++;max=Math.max(max,active);
    await new Promise(r=>setTimeout(r,offset===0?20:1));
    active--;return chunk(offset);
  },progress:n=>progress.push(n)});
  assert.deepEqual(bytes,source);assert.equal(max,2);
  assert.equal(progress.at(-1),source.length);
  assert.ok(progress.every((n,i)=>i===0||n>progress[i-1]));
});
test('rolling worker proceeds before slow sibling',async()=>{
  let release,third=false,timedOut=false;
  const gate=new Promise(r=>release=r);
  const job=readPdfChunks({...options,fetchChunk:async offset=>{
    if(offset===0)await gate;
    if(offset===8){third=true;release();}
    return chunk(offset);
  }});
  const timer=setTimeout(()=>{timedOut=true;release();},100);
  try{await job;assert.equal(third,true);assert.equal(timedOut,false);}finally{clearTimeout(timer);}
});
test('reject wrong offset',async()=>{
  await assert.rejects(readPdfChunks({...options,fetchChunk:async o=>({...chunk(o),offset:o+1})}),/offset invalid/);
});
test('reject incomplete chunk',async()=>{
  await assert.rejects(readPdfChunks({...options,fetchChunk:async o=>({offset:o,data:''})}),/khong day du/);
});
test('reject project switch',async()=>{
  let alive=true;
  await assert.rejects(readPdfChunks({...options,alive:()=>alive,fetchChunk:async o=>{alive=false;return chunk(o);}}),/Da doi cong trinh/);
});
test('keep original failure and suppress subsequent progress',async()=>{
  let release;const gate=new Promise(r=>release=r);const progress=[];
  await assert.rejects(readPdfChunks({...options,fetchChunk:async o=>{
    if(o===0){setTimeout(release,0);throw Error('first failure');}
    await gate;return chunk(o);
  },progress:n=>progress.push(n)}),/first failure/);
  assert.deepEqual(progress,[]);
});
test('media cache evicts least recently used item',()=>{
  const m=new Map(),v={before:'abcd'},limits={maxEntries:2,maxBytes:100};
  putMediaLRU(m,'a',v,limits);putMediaLRU(m,'b',v,limits);
  assert.equal(getMediaLRU(m,'a'),v);putMediaLRU(m,'c',v,limits);
  assert.deepEqual([...m.keys()],['a','c']);
});
test('media cache rejects oversize and enforces byte budget',()=>{
  const m=new Map(),limits={maxEntries:10,maxBytes:10};
  putMediaLRU(m,'a',{before:'abcd'},limits);
  putMediaLRU(m,'b',{after:'abcd'},limits);
  putMediaLRU(m,'c',{before:'123456'},limits);
  assert.deepEqual([...m.keys()],['b']);
});

test('binary chunks and legacy chunks can be mixed without byte loss',async()=>{
  const bytes=await readPdfChunks({...options,fetchChunk:async offset=>offset%8===0?{offset,bytes:source.slice(offset,offset+4)}:chunk(offset)});
  assert.deepEqual(bytes,source);
});
test('binary short chunks and mismatched offsets fail closed',async()=>{
  await assert.rejects(readPdfChunks({...options,fetchChunk:async offset=>({offset,bytes:new Uint8Array(1)})}),/khong day du/);
  await assert.rejects(readPdfChunks({...options,fetchChunk:async offset=>({offset:offset+1,bytes:source.slice(offset,offset+4)})}),/offset invalid/);
});
test('binary response keeps offset and exact bytes',async()=>{
  const r=new Response(source,{headers:{'Content-Type':'application/octet-stream','X-SiteCam-PDF-Offset':'4'}});
  const row=await readPdfChunkResponse(r,()=>{throw Error('unexpected JSON')});
  assert.equal(row.offset,4);assert.deepEqual(row.bytes,source);
});
test('legacy JSON response and authorization error are not treated as binary',async()=>{
  const json=r=>r.json();
  assert.deepEqual(await readPdfChunkResponse(Response.json(chunk(0)),json),chunk(0));
  assert.deepEqual(await readPdfChunkResponse(Response.json({error:'member_required'},{status:403}),json),{error:'member_required'});
});
test('binary responses without valid offset are rejected',async()=>{
  for(const offset of [null,'-1','1.5','9007199254740992','01']){
    const headers={'Content-Type':'application/octet-stream'};
    if(offset!==null)headers['X-SiteCam-PDF-Offset']=offset;
    await assert.rejects(readPdfChunkResponse(new Response(source,{headers}),()=>{}),/offset invalid/);
  }
});

test('deep zoom clips visible region without changing page coordinates',()=>{
 const r=detailRegion({left:-100,top:-200,width:2000,height:3000},{left:0,top:0,width:400,height:600},2);
 assert.deepEqual(r,{x:100,y:200,w:400,h:600,width:800,height:1200,sx:2,sy:2});
});
test('deep zoom clips centered page edges',()=>{
 const r=detailRegion({left:20,top:30,width:100,height:200},{left:0,top:0,width:80,height:100},1);
 assert.equal(r.x,0);assert.equal(r.y,0);assert.equal(r.w,60);assert.equal(r.h,70);
});
test('deep zoom bounds raster size and rejects invisible or invalid inputs',()=>{
 const p={left:0,top:0,width:10000,height:10000};
 const r=detailRegion(p,p,3);
 assert.ok(r.width*r.height<=3000000);assert.ok(r.width<=2048&&r.height<=2048);
 assert.equal(detailRegion(p,{...p,left:10001},2),null);
 assert.equal(detailRegion({...p,width:NaN},p),null);
});

test('quality migration preserves legacy high detail preference and defaults balanced',()=>{
 assert.equal(normalizeQuality(null,'0'),'hd');assert.equal(normalizeQuality(null,'1'),'balanced');
 assert.equal(normalizeQuality('turbo','0'),'turbo');assert.equal(normalizeQuality('invalid'),'balanced');
 assert.equal(normalizeQuality('__proto__'),'balanced');
});
test('quality profiles enforce ordered display budgets and disable turbo detail',()=>{
 const t=qualityProfile('turbo'),b=qualityProfile('balanced'),h=qualityProfile('hd');
 assert.ok(t.maxPixels<b.maxPixels&&b.maxPixels<h.maxPixels);
 assert.equal(t.detailPixels,0);assert.equal(t.prefetch,false);assert.equal(b.prefetch,true);
 assert.ok(h.detailPixels>b.detailPixels);assert.ok(Object.isFrozen(h));
});
test('quality cycling is deterministic',()=>{
 assert.equal(nextQuality('turbo'),'balanced');assert.equal(nextQuality('balanced'),'hd');assert.equal(nextQuality('hd'),'turbo');
});

test('retry only failed PDF chunk and preserve progress and bytes',async()=>{
 const calls=new Map(),delays=[],progress=[];
 const result=await readPdfChunks({...options,retries:2,retryable:retryPdfError,wait:async ms=>{delays.push(ms);},progress:n=>progress.push(n),fetchChunk:async o=>{
  calls.set(o,(calls.get(o)||0)+1);if(o===4&&calls.get(o)===1)throw Error('drawing_drive_error');return chunk(o);
 }});
 assert.deepEqual(result,source);assert.equal(calls.get(4),2);assert.equal(calls.get(0),1);assert.deepEqual(delays,[500]);assert.equal(progress.at(-1),source.length);
});
test('permission and identity errors never retry',async()=>{
 for(const message of ['member_blocked','drawing_changed','not_found','HTTP 403','PDF offset invalid']){
  let count=0;await assert.rejects(readPdfChunks({...options,workers:1,retries:2,retryable:retryPdfError,fetchChunk:async()=>{count++;throw Error(message);}}));
  assert.equal(count,1);
 }
});
test('retry ceiling and cancellation during backoff',async()=>{
 let count=0;await assert.rejects(readPdfChunks({...options,workers:1,retries:2,retryable:retryPdfError,wait:async()=>{},fetchChunk:async()=>{count++;throw Error('HTTP 503');}}),/HTTP 503/);assert.equal(count,3);
 let alive=true;count=0;await assert.rejects(readPdfChunks({...options,alive:()=>alive,workers:1,retries:2,retryable:retryPdfError,wait:async()=>{alive=false;},fetchChunk:async()=>{count++;throw Error('HTTP 503');}}),/Da doi cong trinh/);assert.equal(count,1);
});
test('network and quality choose bounded worker count',async()=>{
 assert.equal(pdfWorkerCount(undefined,'balanced'),2);assert.equal(pdfWorkerCount({effectiveType:'3g'},'hd'),1);assert.equal(pdfWorkerCount({saveData:true},'balanced'),1);assert.equal(pdfWorkerCount({effectiveType:'4g'},'turbo'),1);
 let active=0,max=0;await readPdfChunks({...options,workers:1,fetchChunk:async o=>{active++;max=Math.max(max,active);await Promise.resolve();active--;return chunk(o);}});assert.equal(max,1);
});

test('external cancellation aborts active PDF requests and prevents further chunks',async()=>{
 const controller=new AbortController();let calls=0;
 const job=readPdfChunks({...options,signal:controller.signal,workers:1,fetchChunk:async(o,signal)=>{calls++;return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});});}});
 controller.abort();await assert.rejects(job,/Da doi cong trinh/);assert.equal(calls,1);
});
test('first fatal chunk aborts its active sibling and preserves original error',async()=>{
 let aborted=false;
 await assert.rejects(readPdfChunks({...options,fetchChunk:async(o,signal)=>{if(o===0){await Promise.resolve();throw Error('drawing_changed');}return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));}}),/drawing_changed/);
 assert.equal(aborted,true);
});
test('combined request signal responds to cancellation and timeout',()=>{
 for(const cancel of [0,1]){const pair=[new AbortController(),new AbortController()];const signal=combinePdfSignals(pair[0].signal,pair[1].signal);assert.equal(signal.aborted,false);pair[cancel].abort();assert.equal(signal.aborted,true);}
});

test('drawing sort natural order handles numeric suffixes and leaves original unchanged',()=>{const names=['A06_BV_4.pdf','A06_BV_10.pdf','A06_BV_2.pdf','A06_BV_1.pdf'];const rows=names.map((name,i)=>({name,id:String(i)}));assert.deepEqual(sortDrawings(rows).map(x=>x.name),[names[3],names[2],names[0],names[1]]);assert.deepEqual(sortDrawings(rows,'natural-desc').map(x=>x.name),[names[1],names[0],names[2],names[3]]);assert.deepEqual(rows.map(x=>x.name),names);assert.deepEqual(sortDrawings(rows,'original'),rows);});
test('drawing sort alphabetical options and invalid preference',()=>{const rows=['Z','A10','A2'].map(name=>({name,id:name}));assert.deepEqual(sortDrawings(rows,'name').map(x=>x.name),['A10','A2','Z']);assert.deepEqual(sortDrawings(rows,'name-desc').map(x=>x.name),['Z','A2','A10']);assert.equal(normalizeDrawingOrder('bad'),'natural');});
