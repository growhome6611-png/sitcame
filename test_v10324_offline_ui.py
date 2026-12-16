"""Real offline preparation/readiness UI against synthetic signed grants and local IDB.

No production requests, sign-in or user data. Uses Python Playwright only.
Set CHROMIUM_PATH when using an existing Chromium binary.
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import ast
import mimetypes
import os
import re

from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
HTML=re.sub(r'<script\b[^>]*>.*?</script\s*>',lambda m:'' if "import('/internal.js" in m.group() else m.group(),(ROOT/'internal.html').read_text(),flags=re.S|re.I)
source=ast.parse((ROOT/'test_v10322_sync_ui.py').read_text())
SYNC_HOOK=next(ast.literal_eval(n.value) for n in source.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='HOOK' for t in n.targets))
RELEASE=re.search(r"result\.release!==['\"]([^'\"]+)",(ROOT/'internal_push_client.js').read_text()).group(1)
HOOK=SYNC_HOOK+r'''
window.offlineUI={
 async setup({owner='offline_user',pages=2,online=true}={}){
  await syncUI.setup('manual');syncUI.stop();stopPins=null;closeReport();epoch++;
  clearTimeout(autoPrepareTimer);clearTimeout(projectAutoTimer);autoPrepareTimer=projectAutoTimer=0;
  session={uid:owner,role:'member',multiProjectPilot:false};user={uid:owner,isAnonymous:true,getIdToken:async()=> 'offline-fixture-token'};auth={currentUser:user};
  project='p1';drawing='d1';page=1;loadEpoch++;renderBusy=false;coldOfflineGrant=null;lastAccess={uid:owner,p:project,at:Date.now()};deniedProjects.clear();
  joinedRows=[{id:'p1',name:'Công trình ngoại tuyến',projectRole:'manager',memberName:'Kỹ sư ngoại tuyến'}];
  window.fixtureOnline=online;Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>window.fixtureOnline});
  const drawBytes=async count=>{const doc=await PDFLib.PDFDocument.create();for(let i=0;i<count;i++)doc.addPage([400,300]);return new Uint8Array(await doc.save());};
  window.pdfBytes={d1:await drawBytes(pages),d2:await drawBytes(2)};
  catalog=[{id:'d1',name:'Mặt bằng đã lưu',active:true,size:pdfBytes.d1.length},{id:'d2',name:'Mặt bằng thứ hai',active:true,size:pdfBytes.d2.length}];
  window.fixtureDoc={numPages:pages,destroy:async()=>{},getPage:async n=>({getViewport:({scale})=>({width:400*scale,height:300*scale}),render:({canvasContext:g,viewport:v})=>{g.fillStyle='#fff';g.fillRect(0,0,v.width,v.height);return {promise:Promise.resolve(),cancel(){}};}})};
  pdf=window.fixtureDoc;marks=[];pendingRows=[];verifiedPages.clear();verifiedPages.add(JSON.stringify([project,drawing,1]));clearOfflinePinPages();localMedia.clear();
  options($('projects'),joinedRows,project,'Chọn công trình');options($('drawings'),catalog,drawing,'Chọn bản vẽ');
  await Offline.migrate(owner,queueKey());queueReady=true;syncPolicy.setMode(owner,'manual');
  window.apiCalls=[];window.serverReads=[];window.serverPages=new Map();window.detailRows=new Map();window.shellChecks=0;window.shellPrepares=0;window.shellReady=true;window.shellFail=false;window.rejectNetwork=false;
  window.holdGrant=false;window.releaseGrant=null;window.holdCache=false;window.cacheStarted=false;window.releaseCache=null;
  window.holdPinPage=null;window.pinReadStarted=false;window.releasePins=null;
  const active={postMessage(data,ports){
   if(data.type==='SITECAM_PREPARE_SHELL'){window.shellPrepares++;if(!window.shellFail)window.shellReady=true;}else window.shellChecks++;
   ports[0].postMessage({ok:window.shellReady&&!window.shellFail,version:'v102-stage2',release:window.fixtureShellRelease,count:45});
  }};
  const registration={scope:location.origin+'/internal.html',active,async update(){}};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{getRegistration:async()=>registration,register:async()=>registration}});
  grantPublicKey=window.fixturePublicKey;grantStore=null;
  F.documentId=()=> '__name__';F.startAfter=(...value)=>({startAfter:value});
  F.getDocsFromServer=async ref=>{
   window.serverReads.push(ref.path);if(window.rejectNetwork)throw TypeError('Offline test: network unavailable');
   if(ref.path==='sitecamV8Projects/p1/drawings'){const docs=catalog.map(p=>({id:p.id,data:()=>structuredClone(p)}));return {docs,size:docs.length,empty:docs.length===0,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>docs.map(doc=>({type:'added',doc}))};}
   const match=/\/drawings\/([^/]+)\/pins$/.exec(ref.path);if(!match)throw Error('Unexpected collection '+ref.path);
   const n=ref.filters?.find(x=>x.where?.[0]==='page')?.where[2];
   if(window.holdPinPage===n){window.holdPinPage=null;window.pinReadStarted=true;await new Promise(resolve=>window.releasePins=resolve);}
   const rows=window.serverPages.get(match[1]+':'+n)||[];const docs=rows.map(p=>({id:p.id,data:()=>structuredClone(p)}));return {docs,size:rows.length,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>docs.map(doc=>({type:'added',doc}))};
  };
  F.getDocFromServer=F.getDoc=F.getDocs=async()=>{throw Error('Unexpected data reader');};
  window.fetch=async(url,opts={})=>{
   const q=opts.body?JSON.parse(opts.body):{op:String(url)};window.apiCalls.push(q);
   if(window.rejectNetwork)throw TypeError('Offline test: network unavailable');
   if(q.op==='projectAccess')return new Response(JSON.stringify({project:{id:project,name:'Công trình ngoại tuyến',generation:0},name:'Kỹ sư ngoại tuyến',projectRole:'manager'}),{status:200});
   if(q.op==='offlineGrant'){
    if(window.holdGrant)await new Promise(resolve=>window.releaseGrant=resolve);
    return new Response(JSON.stringify(await offlineUI.signedGrant(q.drawingId)),{status:200});
   }
   if(q.op==='drawingChunk'){
    const bytes=window.pdfBytes[q.drawingId],offset=q.offset||0;
    return new Response(bytes.slice(offset,Math.min(bytes.length,offset+512*1024)),{status:200,headers:{'Content-Type':'application/octet-stream','X-SiteCam-Pdf-Offset':String(offset)}});
   }
   if(q.op==='detail'&&window.detailRows.has(q.pinId))return new Response(JSON.stringify(window.detailRows.get(q.pinId)),{status:200});
   throw Error('Unexpected API operation '+q.op);
  };
  const image=document.createElement('canvas');image.width=image.height=3;image.getContext('2d').fillRect(0,0,3,3);window.offlineJpeg=image.toDataURL('image/jpeg',.8);
  $('body').hidden=false;$('stage').hidden=false;resetOfflineLibrary();roleUI();
 },
 async signedGrant(id=drawing,{expired=false,owner=session.uid}={}){
  const r=catalog.find(x=>x.id===id),iat=Date.now()-(expired?9*3600000:1000);
  const p={v:1,aud:'sitecam-offline',uid:owner,projectId:project,role:'manager',generation:0,iat,exp:iat+8*3600000,drawing:{id:r.id,name:r.name,size:r.size}};
  const b64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const payload=b64(new TextEncoder().encode(JSON.stringify(p)));
  const signature=b64(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},window.fixtureKeys.privateKey,new TextEncoder().encode(payload))));
  return {payload,signature};
 },
 async seedGrant({expired=false,owner=session.uid}={}){
  const grant=await this.signedGrant(drawing,{expired,owner});
  localStorage.setItem('sitecam:offline-grant:v1:'+JSON.stringify([owner,project,drawing]),JSON.stringify(grant));
  localStorage.setItem('sitecam:offline-resume:v1',JSON.stringify({uid:owner,projectId:project,drawingId:drawing}));
 },
 async seedReady({pinPages=pdf.numPages,photos=0,withLegacy=false,legacyStored=true,pdfStored=true,grant=true,photoRemainingMs=null}={}){
  if(pdfStored)await cachePut(session.uid+':'+project+':'+drawing+':'+catalog[0].size,window.pdfBytes[drawing]);
  const pins=await pinCache(),media=await photoCache();window.testPins=[];
  for(let i=0;i<photos;i++)window.testPins.push({id:'pin_'+i,version:1,page:1,x:.2,y:.4,state:'open',description:'Lỗi '+i,hasBefore:true,hasAfter:false,createdAt:'2026-12-12T09:00:00Z',...(withLegacy?{legacyImported:true}:{})});
  if(withLegacy&&!photos)window.testPins.push({id:'legacy_only',version:1,page:1,x:.3,y:.4,state:'open',description:'Lỗi nhập cũ',hasBefore:false,hasAfter:false,legacyImported:true,createdAt:'2026-12-12T09:00:00Z'});
  for(let n=1;n<=Math.min(pinPages,30);n++)await pins.save({uid:session.uid,projectId:project,drawingId:drawing,page:n,rows:n===1?window.testPins:[],at:Date.now()});
  marks=window.testPins;
  for(const pin of window.testPins){
   const legacy={contractor:'Nhà thầu cũ',foundAt:'2026-12-11',deadline:'2026-12-20',repeats:1,repairDays:9};
   const body={...(pin.hasBefore?{before:window.offlineJpeg}:{}),...(withLegacy&&legacyStored?{legacy}:{})};
   if(Object.keys(body).length)await media.save({uid:session.uid,projectId:project,drawingId:drawing,pinId:pin.id,version:1},body,photoRemainingMs===null?Date.now():Date.now()-8*3600000+photoRemainingMs);
   window.detailRows.set(pin.id,{pin,media:pin.hasBefore?{before:window.offlineJpeg}:{},...(withLegacy?{legacy}:{})});
  }
  window.serverPages.set('d1:1',window.testPins);for(let n=2;n<=pdf.numPages;n++)window.serverPages.set('d1:'+n,[]);
  if(grant)await this.seedGrant();
 },
 async seedSecondDrawing(){
  const row=catalog.find(x=>x.id==='d2'),pins=await pinCache();
  await cachePut(session.uid+':'+project+':d2:'+row.size,window.pdfBytes.d2);
  for(let n=1;n<=2;n++){await pins.save({uid:session.uid,projectId:project,drawingId:'d2',page:n,rows:[],at:Date.now()});window.serverPages.set('d2:'+n,[]);}
  localStorage.setItem('sitecam:offline-grant:v1:'+JSON.stringify([session.uid,project,'d2']),JSON.stringify(await this.signedGrant('d2')));
 },
 seedQueue(){Offline.add(session.uid,{projectId:project,drawingId:drawing,pinId:'local_work',operationId:'local_work_op',version:0,page:1,x:.25,y:.5,description:'Công việc chưa đồng bộ',state:'open',before:window.offlineJpeg,after:'',queuedAt:new Date().toISOString()});queueStatus();},
 async queueBytes(){
  const owner=session.uid,prefix='sitecam_v9_fast_outbox:'+encodeURIComponent(owner)+':',archive='sitecam_v10322_outbox_archive:'+encodeURIComponent(owner),fast=[];
  for(let n=0;n<localStorage.length;n++){const k=localStorage.key(n);if(k.startsWith(prefix)||k===archive||k.startsWith(archive+':'))fast.push([k,localStorage.getItem(k)]);}fast.sort((a,b)=>a[0].localeCompare(b[0]));
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('sitecam_v8_outbox',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const rows=await new Promise((resolve,reject)=>{const t=db.transaction('outbox','readonly'),r=t.objectStore('outbox').get(owner);r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});db.close();return JSON.stringify({fast,rows,items:Offline.list(owner)});
 },
 async holdRead(){const cache=await pinCache(),original=cache.loadDrawing;cache.loadDrawing=async(...a)=>{const value=await original.apply(cache,a);window.cacheStarted=true;await new Promise(resolve=>window.releaseCache=()=>{cache.loadDrawing=original;resolve();});return value;};},
 async breakCache(){const cache=await pinCache();cache.loadDrawing=async()=>{throw Error('Fixture cache unavailable');};},
 async media(id='legacy_only'){return (await photoCache()).load({uid:session.uid,projectId:project,drawingId:drawing,pinId:id,version:1});},
 async storedPins(n=1){return (await pinCache()).load({uid:session.uid,projectId:project,drawingId:drawing,page:n});},
 markCurrentStale(){marks=marks.map(x=>({...x,version:x.version+1}));marksCache=false;marksConfirmedAt=Date.now();verifiedPages.add(JSON.stringify([project,drawing,page]));},
 async newerCacheThanCurrent(){
  marksCache=false;marksConfirmedAt=Date.now()-2000;verifiedPages.add(JSON.stringify([project,drawing,page]));
  const rows=marks.map(x=>({...x,version:x.version+1}));
  await (await pinCache()).save({uid:session.uid,projectId:project,drawingId:drawing,page,rows,at:Date.now()});
  for(const pin of rows)await (await photoCache()).save({uid:session.uid,projectId:project,drawingId:drawing,pinId:pin.id,version:pin.version},{before:window.offlineJpeg});
 },
 resetCalls(){window.apiCalls=[];window.serverReads=[];window.shellChecks=window.shellPrepares=0;},
 check(){return checkOfflineReadiness();},prepare(){return prepareOfflineCurrent(false);},batch(){return prepareProjectPdfs();},
 schedule(){scheduleOfflineReadiness(0);},show(n=1){return showPage(n);},
 async openSecond(){$('drawings').value='d2';await openPdf();},
 scopeChange(){readinessRun++;project='p2';drawing='other';loadEpoch++;resetOfflineLibrary();},
 accountChange(){epoch++;session={uid:'different_user',role:'member'};user={uid:'different_user'};lastAccess={uid:session.uid,p:project,at:Date.now()};resetOfflineLibrary();},
 expireAccess(){lastAccess.at=Date.now()-9*3600000;},
 state(){return {state:$('offlineProgress').dataset.state,ready:$('offlineProgress').dataset.ready,headline:$('offlineProgressText').textContent,detail:$('offlineProgressDetail').textContent,advanced:$('offlineReadinessStatus').textContent,percent:$('offlineProgressPercent').textContent};},
 busy(){return offlineAutoBusy||offlineMutation||$('offlineProgress').dataset.state==='loading';},
 stop(){syncUI.stop();clearTimeout(autoPrepareTimer);clearTimeout(projectAutoTimer);}
};
'''


def route_local(route):
    parsed=urlparse(route.request.url)
    assert parsed.netloc=='sitecam.test' and route.request.method=='GET',route.request.url
    path=unquote(parsed.path)
    if path=='/test.html':route.fulfill(body=HTML,content_type='text/html');return
    if path=='/internal_offline_public_key.mjs':
        route.fulfill(body='export const OFFLINE_TRUSTED_KEY=globalThis.fixturePublicKey;',content_type='text/javascript');return
    candidate=(ROOT/path.lstrip('/')).resolve()
    if not candidate.is_relative_to(ROOT) or not candidate.is_file():route.fulfill(status=404,body='Fixture resource missing');return
    mime='text/javascript' if candidate.suffix in ('.js','.mjs') else mimetypes.guess_type(str(candidate))[0] or 'application/octet-stream'
    content=candidate.read_text()+'\n'+HOOK if path=='/internal.js' else candidate.read_bytes()
    route.fulfill(body=content,content_type=mime)


def fresh(browser,width=390,setup=None):
    page=browser.new_page(viewport={'width':width,'height':900},is_mobile=width<500,has_touch=width<500)
    page.route('**/*',route_local);page.on('dialog',lambda d:d.accept())
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('https://sitecam.test/test.html')
    page.evaluate("""async release=>{window.fixtureShellRelease=release;window.fixtureKeys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);window.fixturePublicKey=await crypto.subtle.exportKey('jwk',window.fixtureKeys.publicKey);} """,RELEASE)
    page.add_script_tag(url='/sitecam-pdf-lib.js?v=6232')
    page.evaluate("()=>import('/internal.js')")
    page.evaluate('opts=>offlineUI.setup(opts)',setup or {})
    return page,errors


def check(page):
    # V10.3.25 gives the quick button a project scope. Keep these V10.3.24
    # regressions attached to the explicit current-drawing detail control.
    page.locator('#offlineReadiness').evaluate('(button)=>button.click()')
    page.wait_for_function("document.getElementById('offlineProgress').dataset.state!=='loading'")
    return page.evaluate('offlineUI.state()')


def no_network(page):
    assert page.evaluate('apiCalls')==[],page.evaluate('apiCalls')
    assert page.evaluate('serverReads')==[],page.evaluate('serverReads')
    assert page.evaluate('shellPrepares')==0


def no_uploads(page):
    assert all(x['op'] in ('projectAccess','offlineGrant','drawingChunk','detail') for x in page.evaluate('apiCalls'))


def finish(page,errors):
    assert not errors,errors
    page.evaluate('offlineUI.stop()');page.close()


with sync_playwright() as pw:
    launch={'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):launch['executable_path']=os.environ['CHROMIUM_PATH']
    browser=pw.chromium.launch(**launch)
    for width in (320,390,1280):
        page,errors=fresh(browser,width)
        page.evaluate('offlineUI.seedReady()');page.evaluate('offlineUI.seedQueue()');before=page.evaluate('offlineUI.queueBytes()')
        page.evaluate('offlineUI.resetCalls();window.rejectNetwork=true')
        state=check(page)
        assert state['state']=='ready' and state['ready']=='true',state
        assert '2/2' in state['headline']+state['detail']+state['advanced'],state
        assert state['percent']=='100%',state
        no_network(page);assert page.evaluate('offlineUI.queueBytes()')==before
        # A visible/resume event may verify cached data, never restart bulk transfer.
        page.evaluate("window.dispatchEvent(new Event('online'));document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(450);no_network(page)
        page.locator('#fieldDataToggle').click()
        for selector in ('#offlineProgress','#offlineQuickPrepare','#offlineQuickCheck','#offlineProgressDetail'):
            box=page.locator(selector).bounding_box();assert box and box['x']>=-.5 and box['x']+box['width']<=width+.5,(width,selector,box)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        finish(page,errors)

    # Partial page/media counts and legacy metadata cannot be reported as complete.
    for options in ({'pinPages':1},{'photos':25},{'withLegacy':True,'legacyStored':False}):
        page,errors=fresh(browser)
        page.evaluate('options=>offlineUI.seedReady(options)',options)
        page.evaluate('offlineUI.resetCalls();window.rejectNetwork=true')
        state=check(page);assert state['state']=='partial' and state['ready']=='false' and state['percent']!='100%',(options,state)
        no_network(page);finish(page,errors)

    for issue in ('pdf','shell','grant','expired','cache'):
        page,errors=fresh(browser)
        page.evaluate('opts=>offlineUI.seedReady(opts)',{'pdfStored':issue!='pdf','grant':issue!='grant'})
        if issue=='shell':page.evaluate('window.shellReady=false')
        if issue=='expired':page.evaluate('offlineUI.seedGrant({expired:true})')
        if issue=='cache':page.evaluate('offlineUI.breakCache()')
        before=page.evaluate("JSON.stringify([...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).filter(k=>k.startsWith('sitecam:offline-grant:')).sort().map(k=>[k,localStorage.getItem(k)]))")
        page.evaluate('offlineUI.resetCalls();window.rejectNetwork=true')
        state=check(page);assert state['ready']=='false' and state['state']!='ready',(issue,state)
        if issue=='expired':assert state['state']=='expired',state
        if issue=='cache':assert state['state']=='unknown',state
        after=page.evaluate("JSON.stringify([...Array(localStorage.length)].map((_,i)=>localStorage.key(i)).filter(k=>k.startsWith('sitecam:offline-grant:')).sort().map(k=>[k,localStorage.getItem(k)]))")
        assert after==before,'A readiness check changed stored grants'
        no_network(page);finish(page,errors)

    # A confirmed cache can be complete but older than the server version already seen.
    # Checking that fact must not fetch, rewrite stored pins or touch queued edits.
    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady({photos:1});offlineUI.seedQueue();offlineUI.markCurrentStale();offlineUI.resetCalls();window.rejectNetwork=true;}')
    before=page.evaluate('offlineUI.queueBytes()');stored_before=page.evaluate('offlineUI.storedPins()')
    assert stored_before[0]['version']==1,stored_before
    state=check(page)
    assert state['state']=='partial' and state['ready']=='false' and state['percent']!='100%',state
    assert 'Ghim trang này' in state['advanced'] and 'mới' in state['advanced'],state
    assert page.evaluate('offlineUI.storedPins()')==stored_before
    assert page.evaluate('offlineUI.queueBytes()')==before;no_network(page);finish(page,errors)

    # Explicit preparation may have saved a newer snapshot than the still-visible
    # marks. An older live confirmation cannot invalidate that newer cached data.
    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady({photos:1});await offlineUI.newerCacheThanCurrent();offlineUI.seedQueue();offlineUI.resetCalls();window.rejectNetwork=true;}')
    before=page.evaluate('offlineUI.queueBytes()')
    assert page.evaluate('offlineUI.storedPins()')[0]['version']==2
    state=check(page);assert state['state']=='ready' and state['ready']=='true' and state['percent']=='100%',state
    assert page.evaluate('offlineUI.queueBytes()')==before;no_network(page);finish(page,errors)

    # A one-shot expiry check must retract a ready banner when cached media ages
    # out. No timer-driven API request or periodic polling is needed.
    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady({photos:1,photoRemainingMs:1800});offlineUI.seedQueue();offlineUI.resetCalls();window.rejectNetwork=true;}')
    before=page.evaluate('offlineUI.queueBytes()')
    state=check(page);assert state['state']=='ready',state
    page.wait_for_function("offlineUI.state().state==='partial'",timeout=5000)
    state=page.evaluate('offlineUI.state()');assert state['ready']=='false' and '0/1' in state['advanced'],state
    assert page.evaluate('shellChecks')==2
    page.wait_for_timeout(200);assert page.evaluate('shellChecks')==2
    assert page.evaluate('offlineUI.queueBytes()')==before;no_network(page);finish(page,errors)

    # Explicit current-drawing preparation works in manual mode and reuses its PDF.
    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady({photos:1});offlineUI.seedQueue();}');before=page.evaluate('offlineUI.queueBytes()')
    page.evaluate('offlineUI.resetCalls()')
    page.locator('#offlineAutoPrepare').evaluate('(button)=>button.click()');page.wait_for_function('!offlineUI.busy()')
    state=page.evaluate('offlineUI.state()');assert state['ready']=='true',state
    calls=page.evaluate('apiCalls');assert any(x['op']=='offlineGrant' for x in calls),calls
    assert not any(x['op']=='drawingChunk' for x in calls),calls
    assert not any(x.get('drawingId')=='d2' for x in calls),calls
    assert 'đang chuẩn bị toàn công trình' not in state['headline']+state['detail']+page.locator('#offlineAutoStatus').inner_text()
    assert page.evaluate('offlineUI.queueBytes()')==before;no_uploads(page);finish(page,errors)

    # Explicit project preparation downloads a missing PDF and preserves source metadata.
    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady({withLegacy:true,legacyStored:false});offlineUI.seedQueue();}');before=page.evaluate('offlineUI.queueBytes()')
    page.evaluate('offlineUI.resetCalls()');page.evaluate('offlineUI.batch()')
    calls=page.evaluate('apiCalls');assert any(x['op']=='drawingChunk' and x['drawingId']=='d2' for x in calls),calls
    assert not any(x['op']=='drawingChunk' and x['drawingId']=='d1' for x in calls),calls
    media=page.evaluate('offlineUI.media()');assert media and media['legacy']['contractor']=='Nhà thầu cũ',media
    state=page.evaluate('offlineUI.state()');assert state['ready']=='true',state
    assert page.evaluate('offlineUI.queueBytes()')==before;no_uploads(page);finish(page,errors)

    # Current-drawing preparation cancels on a page change. V10.3.25 project
    # preparation continues across drawing changes within the same project.
    for mode in ('current','project'):
        page,errors=fresh(browser)
        page.evaluate('async()=>{await offlineUI.seedReady();await offlineUI.seedSecondDrawing();offlineUI.seedQueue();offlineUI.resetCalls();window.holdGrant=true;}')
        before=page.evaluate('offlineUI.queueBytes()')
        page.evaluate('mode=>{void (mode==="current"?offlineUI.prepare():offlineUI.batch());}',mode)
        page.wait_for_function("typeof window.releaseGrant==='function'")
        if mode=='current':page.evaluate('offlineUI.show(2)')
        else:page.evaluate('offlineUI.openSecond()')
        # The new view is already open. Let the old request finish in the old scope.
        page.evaluate('window.holdGrant=false;window.releaseGrant()')
        if mode=='current':
            expected='Mặt bằng đã lưu · trang 2'
            page.wait_for_function("scope=>!offlineUI.busy()&&offlineUI.state().advanced.includes(scope)",arg=expected)
            state=page.evaluate('offlineUI.state()');assert expected in state['detail']+state['advanced'],(mode,state)
        else:
            page.wait_for_function('!offlineUI.busy()')
            state=page.evaluate('offlineUI.state()')
            assert page.locator('#drawings').input_value()=='d2'
            assert any(x['op']=='offlineGrant' and x['drawingId']=='d2' for x in page.evaluate('apiCalls')),page.evaluate('apiCalls')
            assert state['ready']=='true',state
        assert 'đã dừng chuẩn bị' not in state['headline'] and 'chuẩn bị chưa hoàn tất' not in state['headline'],(mode,state)
        if mode=='current':assert state['state']=='ready',state
        assert page.evaluate('offlineUI.queueBytes()')==before;no_uploads(page);finish(page,errors)

    # A pending pin response belongs to the page where preparation was started.
    # After navigation it must not continue caching old-page/new-version rows.
    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady({photos:1});offlineUI.seedQueue();offlineUI.resetCalls();window.serverPages.set("d1:1",window.testPins.map(x=>({...x,version:2})));window.holdPinPage=1;}')
    before=page.evaluate('offlineUI.queueBytes()');stored_before=page.evaluate('offlineUI.storedPins()')
    page.evaluate('void offlineUI.prepare()');page.wait_for_function('window.pinReadStarted')
    page.evaluate('offlineUI.show(2)');page.evaluate('window.releasePins()')
    page.wait_for_function("!offlineUI.busy()&&offlineUI.state().advanced.includes('trang 2')")
    state=page.evaluate('offlineUI.state()');assert state['state']=='ready',state
    assert page.evaluate('offlineUI.storedPins()')==stored_before,'Preparation persisted an old-view response after navigation'
    assert not any(x['op']=='detail' for x in page.evaluate('apiCalls'))
    assert page.evaluate('offlineUI.queueBytes()')==before;no_uploads(page);finish(page,errors)

    for change in ('scopeChange','accountChange'):
        page,errors=fresh(browser)
        page.evaluate('async()=>{await offlineUI.seedReady();await offlineUI.holdRead();}')
        page.evaluate('void offlineUI.check()');page.wait_for_function('window.cacheStarted')
        page.evaluate('name=>offlineUI[name]()',change);expected=page.evaluate('offlineUI.state()')
        page.evaluate('window.releaseCache()');page.wait_for_timeout(100)
        assert page.evaluate('offlineUI.state()')==expected,change
        finish(page,errors)

    page,errors=fresh(browser)
    page.evaluate('async()=>{await offlineUI.seedReady();offlineUI.resetCalls();await offlineUI.show(1);}')
    page.wait_for_function("document.getElementById('offlineProgress').dataset.state==='ready'")
    assert page.evaluate('apiCalls')==[]
    assert page.evaluate('serverReads')==['sitecamV8Projects/p1/drawings/d1/pins']
    assert page.evaluate('shellPrepares')==0
    page.evaluate("offlineUI.resetCalls();offlineUI.schedule();offlineUI.schedule();offlineUI.schedule();document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(450)
    no_network(page);assert page.evaluate('shellChecks')<=1
    finish(page,errors)
    browser.close()
print('PASS V10.3.24 offline readiness/preparation UI: local-only checks, cached-PDF reuse, explicit project downloads, manual no uploads, legacy metadata, scoped cancellation, truthful partial/expired states and responsive 320/390/1280 px.')
