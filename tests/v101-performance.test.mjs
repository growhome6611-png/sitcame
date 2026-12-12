import test from 'node:test';
import assert from 'node:assert/strict';
import {readPdfChunks,readPdfChunkResponse,putMediaLRU,getMediaLRU} from '../internal_perf.mjs';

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
