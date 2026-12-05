const assert=require('node:assert/strict');
const core=require('./flutter_bridge_core.js');
const {Reader,hash,FORMAT,FOLDER,noteDraft,editPin,applyPinEdit}=core;
const enc=v=>new TextEncoder().encode(JSON.stringify(v));
const unit='11111111-1111-4111-8111-111111111111',photo='22222222-2222-4222-8222-222222222222';
const root={id:'rootfolder',key:'rkey'},sub='flutterfolder',now='2026-12-05T04:00:00.000Z';
async function fixture(){
 const bytes=new Map(),files=[];let posts=0,lists=0,afterPost=null,beforeList=null,deny=false,loseResponse=false;const pdf=enc('PDF'),image=Uint8Array.of(255,216,255,217);
 async function store(name,b,sha,id){const f={id:id||'f'+(files.length+1),name,parents:[sub],size:String(b.length),sha256Checksum:sha||await hash(b)};files.push(f);bytes.set(f.id,b);return f;}
 const da={sha:await hash(pdf),size:pdf.length},pa={sha:await hash(image),size:image.length};await store('SCF_blob_'+da.sha,pdf,da.sha,'pdf');await store('SCF_blob_'+pa.sha,image,pa.sha,'photo');
 const base={id:'pin1',code:'1',x:.2,y:.8,page:0,note:'Old',contractor:'A',team:'A',repeats:1,repairDays:1,quickSeverityCode:'B',severity:'medium',foundAt:'2026-12-05T10:00:00.000',deadline:'2026-12-06',resolved:false,unknown:{keep:true}};
 const content={unit,drawing:{id:unit,pdf:true,pages:1,name:'Plan.pdf',pins:[base,{...base,id:'pin2',code:'2'}]},photos:[{id:photo,pinId:'pin1',kind:'before'}],assets:{drawing:da,['photo:'+photo]:pa}};
 async function rev(c,parents=[]){const b=enc({format:FORMAT,parents,content:c}),h=await hash(b);await store(`SCF_rev_${unit}_${h}.json`,b,h);return h;}
 const h0=await rev(content);
 const fetcher=async(url,opt={})=>{const u=new URL(url);assert.equal(u.origin,'https://www.googleapis.com');assert.match(opt.headers['X-Goog-Drive-Resource-Keys'],/rootfolder\/rkey/);if(opt.method){assert.equal(opt.method,'POST');assert.equal(u.pathname,'/upload/drive/v3/files');assert.equal(u.searchParams.get('uploadType'),'multipart');posts++;if(deny)throw Error('Drive HTTP 403');const boundary=opt.headers['Content-Type'].split('boundary=')[1],raw=await opt.body.text(),parts=raw.split('--'+boundary);assert.equal(parts.length,4);const meta=JSON.parse(parts[1].split('\r\n\r\n')[1].trim());const media=parts[2].split('\r\n\r\n')[1].trim(),b=new TextEncoder().encode(media),h=await hash(b);assert.deepEqual(meta.parents,[sub]);assert.equal(meta.name,`SCF_rev_${unit}_${h}.json`);assert.equal(meta.appProperties.scfFormat,FORMAT);const f=await store(meta.name,b,h);if(afterPost)await afterPost();if(loseResponse)throw Error('network');return Response.json(f);}
 if(u.pathname.endsWith('/files')){const q=u.searchParams.get('q');if(q.includes("'rootfolder'"))return Response.json({files:[{name:FOLDER,id:sub,mimeType:'application/vnd.google-apps.folder',resourceKey:'skey'}]});lists++;if(beforeList)await beforeList(lists);return Response.json({files});}
 const id=u.pathname.split('/').pop();assert.ok(bytes.has(id));return new Response(bytes.get(id));};
 const reader=new Reader(fetcher,root);await reader.refresh();return {reader,base,content,h0,rev,files,get posts(){return posts;},set afterPost(v){afterPost=v;},set beforeList(v){beforeList=v;},set deny(v){deny=v;},set loseResponse(v){loseResponse=v;}};
}
(async()=>{
 let f=await fixture(),draft={...noteDraft(f.base),note:'Mới',contractor:'B',repeats:3,repairDays:4,code:'D',resolved:true},target=editPin(f.base,draft,now);assert.equal(target.deadline,'2026-12-09');assert.equal(target.team,'B');assert.equal(target.severity,'critical');assert.equal(target.resolvedAt,now);assert.deepEqual(target.unknown,{keep:true});assert.equal(target.x,f.base.x);
 assert.throws(()=>editPin(f.base,{...draft,repeats:31},now));assert.throws(()=>editPin(f.base,{...draft,repairDays:0},now));assert.throws(()=>editPin(f.base,{...draft,note:'x'.repeat(501)},now));assert.throws(()=>editPin({...f.base,foundAt:'bad'},draft,now));assert.equal(editPin({...f.base,foundAt:'2024-02-28T00:00:00'}, {...draft,repairDays:2},now).deadline,'2024-03-01');assert.deepEqual(editPin(f.base,noteDraft(f.base),now),f.base);assert.throws(()=>applyPinEdit(f.content,f.base,{...target,x:.5}),/Khong duoc/);
 // Independent phone edit and new photo are retained by rebasing the Web edit.
 let c=structuredClone(f.content);c.drawing.pins[1].note='Phone edit';const photo2='33333333-3333-4333-8333-333333333333';c.photos.push({id:photo2,pinId:'pin1',kind:'after'});c.assets['photo:'+photo2]=c.assets['photo:'+photo];await f.rev(c,[f.h0]);let result=await f.reader.savePin(unit,f.base,target,sub);assert.equal(result.state,'saved');assert.equal(f.posts,1);let h=await f.reader.head((await f.reader.refresh()).get(unit));assert.deepEqual(h.content.photos,c.photos);assert.deepEqual(h.content.assets,c.assets);assert.equal(h.content.drawing.pins[1].note,'Phone edit');assert.deepEqual(h.content.drawing.pins[0],target);assert.equal((await f.reader.savePin(unit,f.base,target,sub)).state,'unchanged');assert.equal(f.posts,1);
 // Same pin conflict and removed pin produce zero mutations.
 f=await fixture();c=structuredClone(f.content);c.drawing.pins[0].note='Other';await f.rev(c,[f.h0]);await assert.rejects(f.reader.savePin(unit,f.base,target,sub),/Xung dot/);assert.equal(f.posts,0);
 f=await fixture();c=structuredClone(f.content);c.drawing.pins.shift();await f.rev(c,[f.h0]);await assert.rejects(f.reader.savePin(unit,f.base,target,sub),/da bi xoa/);assert.equal(f.posts,0);
 // Verify missing assets; refuse before any upload.
 f=await fixture();f.files.splice(f.files.findIndex(x=>x.id==='pdf'),1);await assert.rejects(f.reader.savePin(unit,f.base,target,sub),/Thieu file/);assert.equal(f.posts,0);
 // Concurrent change during preflight: no stale upload.
 f=await fixture();f.beforeList=async n=>{if(n===3){const x=structuredClone(f.content);x.drawing.pins[1].note='Late edit';await f.rev(x,[f.h0]);}};await assert.rejects(f.reader.savePin(unit,f.base,target,sub),/vua thay doi/);assert.equal(f.posts,0);
 // Concurrent branch after preflight: both revisions survive.
 f=await fixture();f.afterPost=async()=>{const x=structuredClone(f.content);x.drawing.pins[1].note='Concurrent';await f.rev(x,[f.h0]);};result=await f.reader.savePin(unit,f.base,target,sub);assert.equal(result.state,'conflict');assert.equal(f.posts,1);assert.equal((await f.reader.refresh()).get(unit).length,3);
 // Lost HTTP response: retry recognizes already-saved target, no duplicate POST.
 f=await fixture();f.loseResponse=true;await assert.rejects(f.reader.savePin(unit,f.base,target,sub),/Chua xac nhan/);f.loseResponse=false;assert.equal((await f.reader.savePin(unit,f.base,target,sub)).state,'unchanged');assert.equal(f.posts,1);
 f=await fixture();f.deny=true;await assert.rejects(f.reader.savePin(unit,f.base,target,sub),/403/);assert.equal((await f.reader.refresh()).get(unit).length,1);
 console.log('PASS: pin validation, dates, unchanged, phone photo preservation, independent edit, same-pin conflict, deleted pin, missing asset, preflight race, concurrent branch, lost response retry, denied access, POST-only revision.');
})().catch(e=>{console.error(e);process.exitCode=1});
