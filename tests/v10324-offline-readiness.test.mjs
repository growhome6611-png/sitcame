import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,webcrypto} from 'node:crypto';
import signer from '../internal_offline_grant.cjs';
import {summarizeOfflineReadiness,inspectStoredOfflineGrant} from '../internal_offline_readiness.mjs';

const now=Date.parse('2026-12-12T12:00:00Z');
const complete={pdfReady:true,shellReady:true,grantValid:true,grantMinutes:90,grantExpiresAt:now+90*60000,currentPageReady:true,pinPages:10,totalPages:10,mediaReady:4,mediaTotal:4,pinError:false,photoError:false,pending:11,scopeLabel:'B03_BV.pdf · Trang 1',checkedAt:now};
const summary=(change={})=>summarizeOfflineReadiness({...complete,...change});

test('a checked complete drawing and current page are ready without implying all project photographs',()=>{
 const r=summary();assert.equal(r.state,'ready');assert.equal(r.ready,true);assert.equal(r.restartReady,true);assert.equal(r.percent,100);
 assert.match(r.headline,/ảnh trang này/);assert.match(r.detail,/10\/10 trang của bản vẽ này/);assert.match(r.detail,/trang này: 4\/4/);
 assert(r.lines.some(x=>/Ảnh của các trang khác cần kiểm tra riêng/.test(x)));
 assert(!r.headline.includes('công trình'));assert.equal(r.scopeLabel,complete.scopeLabel);
});

test('an explicitly confirmed empty page needs no images and can be ready',()=>{
 const r=summary({mediaReady:0,mediaTotal:0});assert.equal(r.state,'ready');assert.equal(r.percent,100);
 assert(r.lines.some(x=>x.includes('0/0 ghim · trang này không cần ảnh/thông tin nguồn')));
});

test('no current-page cache cannot be mistaken for an empty ready page',()=>{
 const r=summary({currentPageReady:false,mediaReady:0,mediaTotal:0,pinPages:9});
 assert.equal(r.state,'partial');assert.equal(r.restartReady,false);assert.equal(r.ready,false);assert.equal(r.percent,null);
 assert(r.lines.some(x=>x.includes('Chưa xác định vì chưa xác nhận ghim trang này')));
});

test('a 30-page cache in a 70-page drawing stays partial even though it can reopen',()=>{
 const r=summary({pinPages:30,totalPages:70});assert.equal(r.state,'partial');assert.equal(r.restartReady,true);assert.equal(r.ready,false);assert.equal(r.percent,null);
 assert.match(r.detail,/30\/70 trang của bản vẽ này/);assert(r.lines.at(-1).startsWith('Có thể mở lại bản vẽ;'));
});

test('already-known newer current-page pins prevent green readiness while the cached drawing can reopen',()=>{
 const r=summary({currentPageStale:true});assert.equal(r.state,'partial');assert.equal(r.ready,false);assert.equal(r.restartReady,true);assert.equal(r.percent,null);assert.equal(r.currentPageStale,true);
 assert(r.lines.includes('Ghim trang này: đã có bản mới; cần chuẩn bị lại dữ liệu trên máy'));
 assert.deepEqual(r.counts,{pinPages:10,totalPages:10,mediaReady:4,mediaTotal:4});
});

test('without known newer current-page pins the existing cache summary is unaffected',()=>{
 const normal=summary();assert.equal(normal.state,'ready');assert.equal(normal.currentPageStale,false);
 assert.deepEqual(normal,summary({currentPageStale:false}));
 assert.deepEqual(normal,summary({currentPageStale:undefined}));
 assert(!normal.lines.some(x=>x.includes('đã có bản mới')));
 for(const value of ['false',1,null]){const invalid=summary({currentPageStale:value});assert.equal(invalid.state,'unknown');assert.equal(invalid.ready,false);assert.equal(invalid.percent,null);}
});

test('the 24-image cache bound never disguises missing current-page images or metadata',()=>{
 const r=summary({mediaReady:24,mediaTotal:47});assert.equal(r.state,'partial');assert.equal(r.restartReady,true);assert.equal(r.percent,null);
 assert.match(r.detail,/24\/47 ghim/);
 const metadataMissing=summary({mediaReady:3,mediaTotal:4});assert.equal(metadataMissing.ready,false);assert.equal(metadataMissing.state,'partial');
});

test('PDF, application, and current-page data are individually required for reopening',()=>{
 for(const field of ['pdfReady','shellReady','currentPageReady']){
  const r=summary({[field]:false});assert.equal(r.restartReady,false,field);assert.equal(r.ready,false,field);assert.equal(r.state,'partial',field);assert.equal(r.percent,null);
 }
});

test('no saved components produce missing rather than ready or a fabricated progress percentage',()=>{
 const r=summary({pdfReady:false,shellReady:false,currentPageReady:false,grantValid:false,grantExpiresAt:undefined,grantMinutes:undefined,pinPages:0,mediaReady:0});
 assert.equal(r.state,'missing');assert.equal(r.restartReady,false);assert.equal(r.percent,null);assert.equal(r.grantState,'missing');
});

test('missing and explicitly expired offline permission are distinct',()=>{
 const missing=summary({grantValid:false,grantExpiresAt:undefined,grantMinutes:undefined});assert.equal(missing.state,'partial');assert.equal(missing.grantState,'missing');assert.equal(missing.restartReady,false);
 assert(missing.lines.some(x=>/Chưa có quyền mở lại ngoại tuyến/.test(x)));
 const expired=summary({grantState:'expired',grantValid:false,grantExpiresAt:now-1,grantMinutes:0});assert.equal(expired.state,'expired');assert.equal(expired.ready,false);assert.equal(expired.restartReady,false);assert.equal(expired.percent,null);
 assert.match(expired.headline,/hết hạn/);
});

test('the expiry timestamp takes precedence over a stale valid flag',()=>{
 for(const exp of [now-1,now]){const r=summary({grantExpiresAt:exp});assert.equal(r.state,'expired');assert.equal(r.restartReady,false);assert.equal(r.percent,null);}
});

test('rounded zero minutes does not expire a still-valid grant',()=>{
 const r=summary({grantMinutes:0,grantExpiresAt:now+20000});assert.equal(r.state,'ready');assert.equal(r.grantState,'valid');assert(r.lines.some(x=>x.includes('còn dưới 1 phút')));
});

test('unknown or contradictory grant states never confer readiness',()=>{
 for(const change of [{grantState:'nonsense'},{grantState:'missing'},{grantState:'valid',grantValid:false},{grantValid:undefined},{grantError:true},{grantExpiresAt:'tomorrow'},{checkedAt:undefined}]){
  const r=summary(change);assert.equal(r.state,'unknown',JSON.stringify(change));assert.equal(r.restartReady,false);assert.equal(r.ready,false);assert.equal(r.percent,null);
 }
});

test('read failures remain unknown even if counters from earlier checks look complete',()=>{
 for(const field of ['pdfError','shellError','grantError','pinError','photoError']){
  const r=summary({[field]:true});assert.equal(r.state,'unknown',field);assert.equal(r.ready,false);assert.equal(r.percent,null);
  if(field!=='photoError')assert.equal(r.restartReady,false,field);
 }
});

test('unmeasured readiness is not converted from truthy values',()=>{
 for(const field of ['pdfReady','shellReady','currentPageReady'])for(const value of ['yes',1,{},null]){
  const r=summary({[field]:value});assert.equal(r.state,'unknown');assert.equal(r.ready,false);assert.equal(r.restartReady,false);
 }
});

test('invalid or impossible counts never inflate readiness',()=>{
 for(const change of [{totalPages:0},{totalPages:-1},{totalPages:'10'},{totalPages:NaN},{totalPages:Infinity},{totalPages:10001},{pinPages:11},{pinPages:-1},{pinPages:10.1},{pinPages:'10'},{mediaReady:5},{mediaReady:-1},{mediaReady:'4'},{mediaTotal:-1},{mediaTotal:4.5},{mediaTotal:undefined}]){
  const r=summary(change);assert.equal(r.state,'unknown',JSON.stringify(change));assert.equal(r.ready,false);assert.equal(r.percent,null);
 }
});

test('outgoing queue count is displayed separately and does not change download readiness',()=>{
 for(const pending of [0,11,100]){
  const r=summary({pending});assert.equal(r.state,'ready');assert.equal(r.pending,pending);assert(r.lines.includes('Hàng chờ gửi lên hệ thống: '+pending+' cập nhật'));
  assert.equal(r.counts.mediaTotal,4);assert.equal(r.counts.pinPages,10);
 }
 for(const pending of [undefined,-1,'11',Infinity]){const r=summary({pending});assert.equal(r.pending,null);assert.equal(r.ready,true);assert(r.lines.includes('Hàng chờ gửi lên hệ thống: Chưa kiểm tra được'));}
});

test('an untouched panel is explicitly unchecked rather than missing',()=>{
 for(const input of [undefined,null,[],false,'ready',{}]){
  const r=summarizeOfflineReadiness(input);assert.equal(r.state,'unknown');assert.equal(r.headline,'Ngoại tuyến: chưa kiểm tra');assert.equal(r.ready,false);assert.equal(r.percent,null);
 }
});

test('scope labels are text, bounded and cleaned without sharing mutable source values',()=>{
 const data={...complete,scopeLabel:' B03\n\t_BV.pdf\u0000 '+ 'x'.repeat(300)};const before=structuredClone(data);const r=summarizeOfflineReadiness(data);
 assert.deepEqual(data,before);assert(r.scopeLabel.length<=180);assert(!/[\n\t\u0000]/.test(r.scopeLabel));assert.equal(r.checkedAt,now);
 assert(Object.isFrozen(r));assert(Object.isFrozen(r.lines));assert(Object.isFrozen(r.counts));assert(Object.isFrozen(r.errors));
 assert.throws(()=>r.counts.pinPages=99,TypeError);
});

test('repeated local checks produce the same truthful summary without retaining any hidden state',()=>{
 assert.deepEqual(summary(),summary());
 const partial=summary({mediaReady:0});assert.equal(partial.state,'partial');assert.equal(summary().state,'ready');
});

test('a missing current-drawing resume pointer prevents a misleading ready state',()=>{
 const r=summary({resumeReady:false});assert.equal(r.state,'partial');assert.equal(r.resumeReady,false);assert.equal(r.restartReady,false);assert.equal(r.ready,false);assert.equal(r.percent,null);
 assert(r.lines.some(x=>x.includes('Chưa ghi nhớ bản vẽ để mở lại')));
 assert.equal(summary().resumeReady,true);assert.equal(summary({resumeReady:true}).restartReady,true);
 const invalid=summary({resumeReady:'true'});assert.equal(invalid.state,'unknown');assert.equal(invalid.restartReady,false);
});

const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const privateKey=pair.privateKey.export({type:'pkcs8',format:'pem'}),publicKey=pair.publicKey.export({format:'jwk'});
const scope={uid:'test-user',projectId:'test-project',drawingId:'drawing-a'};
const storedKey='sitecam:offline-grant:v1:'+JSON.stringify([scope.uid,scope.projectId,scope.drawingId]);
const grant=(change={})=>signer.issueOfflineGrant({uid:scope.uid,projectId:scope.projectId,role:'engineer',generation:1,drawing:{id:scope.drawingId,name:'B03_BV.pdf',size:1000},now,privateKey,...change});
function grantFixture(envelope=grant()){
 const records=new Map([[storedKey,JSON.stringify(envelope)],['sitecam_v9_fast_outbox:unrelated','unsent-photo'],['unrelated-setting','keep']]),reads=[];
 const storage={getItem(key){reads.push(key);return records.get(key)??null;},setItem(){throw Error('read-only inspection wrote storage');},removeItem(){throw Error('read-only inspection removed storage');}};
 const inspect=change=>inspectStoredOfflineGrant({storage,publicKey,...scope,now,cryptoProvider:webcrypto,...change});
 return {records,reads,storage,inspect};
}

test('stored-grant inspection verifies the exact drawing key and never changes storage',async()=>{
 const f=grantFixture(),before=[...f.records];const r=await f.inspect();
 assert.equal(r.state,'valid');assert.equal(r.grant.uid,scope.uid);assert.equal(r.grant.drawing.id,scope.drawingId);assert.equal(r.expiresAt,now+signer.TTL);
 assert.deepEqual([...f.records],before);assert(f.reads.every(key=>key===storedKey));assert(Object.isFrozen(r));assert(Object.isFrozen(r.grant));
});

test('an authentic expired grant reports only expiry and never returns authority',async()=>{
 const f=grantFixture(),before=[...f.records];
 for(const time of [now+signer.TTL,now+signer.TTL+1]){
  const r=await f.inspect({now:time});assert.deepEqual(r,{state:'expired',grant:null,expiresAt:now+signer.TTL});
 }
 assert.deepEqual([...f.records],before);
});

test('last valid millisecond remains valid while future-dated grants stay unknown',async()=>{
 const f=grantFixture();assert.equal((await f.inspect({now:now+signer.TTL-1})).state,'valid');
 assert.deepEqual(await f.inspect({now:now-1}),{state:'unknown',grant:null,expiresAt:null});
});

test('missing exact-scope grants do not fall back to another drawing, project or user',async()=>{
 const f=grantFixture();for(const change of [{uid:'other'},{projectId:'other'},{drawingId:'other'}])assert.deepEqual(await f.inspect(change),{state:'missing',grant:null,expiresAt:null});
 assert.equal(f.records.size,3);
});

test('wrong-scope signed envelopes cannot be mislabeled valid or expired',async()=>{
 for(const change of [{uid:'other'},{projectId:'other'},{drawing:{id:'other',name:'Other',size:1000}},{drawing:null}]){
  const f=grantFixture(grant(change));
  for(const time of [now,now+signer.TTL])assert.deepEqual(await f.inspect({now:time}),{state:'unknown',grant:null,expiresAt:null});
 }
});

test('tampered payloads and signatures never obtain even an authentic-expiry label',async()=>{
 const original=grant(),payload=JSON.parse(Buffer.from(original.payload,'base64url').toString('utf8'));
 const variants=[{...original,payload:Buffer.from(JSON.stringify({...payload,role:'admin'})).toString('base64url')},{...original,signature:'A'.repeat(86)},{payload:original.payload},{...original,payload:'not_base64url!'}];
 for(const envelope of variants){const f=grantFixture(envelope);for(const time of [now,now+signer.TTL])assert.equal((await f.inspect({now:time})).state,'unknown');}
});

test('unknown or unavailable trusted keys do not authenticate expiry metadata',async()=>{
 const other=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),f=grantFixture();
 for(const change of [{publicKey:null},{publicKey:other},{cryptoProvider:{}}])assert.deepEqual(await f.inspect({now:now+signer.TTL,...change}),{state:'unknown',grant:null,expiresAt:null});
});

test('corrupt, oversized and inaccessible grant storage remains untouched and unknown',async()=>{
 for(const value of ['{','[]','null','{}','x'.repeat(4501),JSON.stringify({payload:'x'.repeat(4097),signature:'x'})]){
  const f=grantFixture();f.records.set(storedKey,value);assert.equal((await f.inspect()).state,'unknown');assert.equal(f.records.get(storedKey),value);
 }
 const f=grantFixture();assert.equal((await f.inspect({storage:{getItem(){throw Error('blocked');}}})).state,'unknown');
 assert.equal((await f.inspect({storage:null})).state,'unknown');
});

test('invalid scope or time fails before reading any grant record',async()=>{
 const f=grantFixture();for(const change of [{uid:''},{projectId:''},{drawingId:''},{uid:'x'.repeat(257)},{drawingId:'x'.repeat(151)},{now:NaN},{now:Infinity},{now:-1},{now:'today'}])assert.equal((await f.inspect(change)).state,'unknown');
 assert.deepEqual(f.reads,[]);
});

test('a grant replaced or removed during asynchronous verification is not accepted',async()=>{
 for(const remove of [false,true]){
  const f=grantFixture();const cryptoProvider={subtle:{importKey:(...args)=>webcrypto.subtle.importKey(...args),verify:async(...args)=>{const valid=await webcrypto.subtle.verify(...args);remove?f.records.delete(storedKey):f.records.set(storedKey,JSON.stringify(grant({generation:2})));return valid;}}};
  assert.deepEqual(await f.inspect({cryptoProvider}),{state:'unknown',grant:null,expiresAt:null});
 }
});
