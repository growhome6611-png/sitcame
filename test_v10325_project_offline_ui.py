"""Whole-project offline preparation through the real application controls.

Real IndexedDB, generated PDFs and signed grants; synthetic server data only.
Uses Python Playwright. Set CHROMIUM_PATH to use a preinstalled Chromium.
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import ast
import mimetypes
import os
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
HTML = re.sub(r'<script\b[^>]*>.*?</script\s*>', lambda m: '' if "import('/internal.js" in m.group() else m.group(), (ROOT/'internal.html').read_text(), flags=re.S|re.I)


def assignment(filename, name):
    source = ast.parse((ROOT/filename).read_text())
    return next(n.value for n in source.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in n.targets))


SYNC_HOOK = ast.literal_eval(assignment('test_v10322_sync_ui.py', 'HOOK'))
OFFLINE_HOOK = ast.literal_eval(assignment('test_v10324_offline_ui.py', 'HOOK').right)
RELEASE = re.search(r"result\.release!==['\"]([^'\"]+)", (ROOT/'internal_push_client.js').read_text()).group(1)
HOOK = SYNC_HOOK + OFFLINE_HOOK + r'''
window.projectUI={
 async setup({pages=17,pinsPerPage=1,legacy=true,owner='project_user'}={}){
  await offlineUI.setup({pages,owner});
  const makePdf=async count=>{const doc=await PDFLib.PDFDocument.create();for(let i=0;i<count;i++)doc.addPage([400,300]);return new Uint8Array(await doc.save());};
  window.pdfBytes.d2=await makePdf(pages);
  catalog=catalog.map(x=>({...x,size:window.pdfBytes[x.id].length}));window.serverDrawings=structuredClone(catalog);window.projectPages=pages;
  window.projectAccessRecord={id:'p1',name:'Công trình thử toàn bộ',generation:0,locked:false,directoryVersion:3,directory:{contractors:['Nhà thầu A','Nhà thầu B'],engineers:['Kỹ sư hiện trường']}};
  joinedRows=[{id:'p1',name:projectAccessRecord.name,projectRole:'manager',memberName:'Kỹ sư ngoại tuyến'}];
  options($('projects'),joinedRows,project,'Chọn công trình');options($('drawings'),catalog,drawing,'Chọn bản vẽ');
  window.expectedPins=[];window.serverQueries=[];window.quotaWrites=0;window.quotaRestore=null;window.failDetailId='';window.removeDetailDuringFetch='';
  window.holdPinDrawing='';window.holdPinNumber=0;window.heldProjectRead=false;window.releaseProjectRead=null;
  window.serverPages.clear();window.detailRows.clear();
  for(const r of catalog)for(let n=1;n<=pages;n++){
   const rows=[];
   for(let i=0;i<pinsPerPage;i++){
    const id=r.id+'_p'+String(n).padStart(3,'0')+'_'+String(i).padStart(3,'0');
    const pin={id,page:n,version:1,x:.2,y:.3,description:'Lỗi '+r.id+' trang '+n+' số '+i,state:'open',hasBefore:true,hasAfter:i%3===0,createdAt:'2026-12-12T09:00:00Z',management:{contractor:'Nhà thầu A',engineer:'Kỹ sư hiện trường',issueType:'quality',severity:'B'}};
    if(legacy&&r.id==='d2'&&n===pages&&i===pinsPerPage-1)pin.legacyImported=true;
    const media={before:window.offlineJpeg,...(pin.hasAfter?{after:window.offlineJpeg}:{})};
    const source={contractor:'Nhà thầu nguồn',foundAt:'2026-12-11',deadline:'2026-12-20',repeats:1,repairDays:9};
    rows.push(pin);window.expectedPins.push({...pin,drawingId:r.id});window.detailRows.set(id,{pin,media,...(pin.legacyImported?{legacy:source}:{})});
   }
   window.serverPages.set(r.id+':'+n,rows);
  }
  const doc=(path,value)=>({id:path.split('/').at(-1),ref:{path},exists:()=>value!==undefined,data:()=>structuredClone(value),metadata:{fromCache:false,hasPendingWrites:false}});
  F.documentId=()=> '__name__';F.startAfter=(...value)=>({startAfter:value});
  F.getDocFromServer=async ref=>{serverReads.push(ref.path);if(window.rejectNetwork)throw TypeError('Offline fixture');return doc(ref.path,projectAccessRecord);};
  F.getDocsFromServer=async ref=>{
   serverReads.push(ref.path);if(window.rejectNetwork)throw TypeError('Offline fixture');
   const n=ref.filters?.find(x=>x.where?.[0]==='page')?.where[2],cursor=ref.filters?.find(x=>x.startAfter)?.startAfter?.[0],after=typeof cursor==='string'?cursor:cursor?.id;
   const limit=ref.filters?.find(x=>x.limit!==undefined)?.limit;
   window.serverQueries.push({path:ref.path,page:n,after,limit});
   let rows;
   if(ref.path==='sitecamV8Projects/p1/drawings')rows=window.serverDrawings;
   else{
    const m=/\/drawings\/([^/]+)\/pins$/.exec(ref.path);if(!m)throw Error('Unexpected collection '+ref.path);
    if(window.holdPinDrawing===m[1]&&window.holdPinNumber===n){window.holdPinDrawing='';window.heldProjectRead=true;await new Promise(resolve=>window.releaseProjectRead=resolve);}
    rows=n===undefined?[...window.serverPages.entries()].filter(([key])=>key.startsWith(m[1]+':')).flatMap(([,value])=>value):window.serverPages.get(m[1]+':'+n)||[];
   }
   rows=rows.map(x=>structuredClone(x)).sort((a,b)=>a.id.localeCompare(b.id));if(after)rows=rows.filter(x=>x.id.localeCompare(after)>0);if(limit!==undefined)rows=rows.slice(0,limit);
   const docs=rows.map(x=>doc(ref.path+'/'+x.id,x));return {docs,size:docs.length,empty:docs.length===0,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>docs.map(doc=>({type:'added',doc}))};
  };
  const originalFetch=window.fetch;
  window.fetch=async(url,opts={})=>{
   const q=opts.body?JSON.parse(opts.body):{};
   if(q.op==='projectAccess'){window.apiCalls.push(q);if(window.rejectNetwork)throw TypeError('Offline fixture');return new Response(JSON.stringify({project:projectAccessRecord,name:'Kỹ sư ngoại tuyến',projectRole:'manager'}),{status:200});}
   if(q.op==='detail'&&q.pinId===window.failDetailId){window.apiCalls.push(q);return new Response(JSON.stringify({error:'server_error'}),{status:503});}
   if(q.op==='detail'&&q.pinId===window.removeDetailDuringFetch){window.apiCalls.push(q);const value=structuredClone(window.detailRows.get(q.pinId));value.pin.version++;return new Response(JSON.stringify(value),{status:200});}
   return originalFetch(url,opts);
  };
  marks=[];marksCache=true;marksConfirmedAt=0;clearOfflinePinPages();verifiedPages.clear();
  await cachePut(session.uid+':'+project+':d1:'+catalog[0].size,window.pdfBytes.d1);
  offlineUI.seedQueue();window.originalOwner=session.uid;window.originalProject=project;
  offlineUI.resetCalls();roleUI();
 },
 async inventory(){
  const pins=await pinCache(),photos=await photoCache(),rows=[];let pdfs=0,pages=0,photoReady=0,grants=0;
  const u=window.originalOwner,p=window.originalProject;
  for(const drawingRow of window.serverDrawings){
   const bytes=await cacheGet(u+':'+p+':'+drawingRow.id+':'+drawingRow.size);if(bytes instanceof Uint8Array&&bytes.length===drawingRow.size)pdfs++;
   const stored=await pins.loadDrawing({uid:u,projectId:p,drawingId:drawingRow.id});pages+=stored.length;rows.push(...stored.flatMap(x=>x.rows.map(pin=>({...pin,drawingId:drawingRow.id}))));
   const grant=await (await offlineGrantStore()).load(u,p,drawingRow.id);if(grant)grants++;
  }
  let legacy=null;
  for(const pin of window.expectedPins){
   const media=await photos.load({uid:u,projectId:p,drawingId:pin.drawingId,pinId:pin.id,version:pin.version});
   if(media&&(!pin.hasBefore||!!media.before)&&(!pin.hasAfter||!!media.after)&&(!pin.legacyImported||!!normalizeReportLegacy(media.legacy)))photoReady++;
   if(pin.legacyImported)legacy=media?.legacy;
  }
  return {pdfs,pages,pins:rows.length,photos:photoReady,grants,legacy};
 },
 expandCatalog(total=205){
  for(let n=3;n<=total;n++){
   const id='d'+String(n).padStart(3,'0');window.pdfBytes[id]=window.pdfBytes.d2;
   catalog.push({id,name:'Bản vẽ '+n,active:true,size:window.pdfBytes[id].length});window.serverPages.set(id+':1',[]);
  }
  window.serverDrawings=structuredClone(catalog);options($('drawings'),catalog,drawing,'Chọn bản vẽ');
  // This case targets catalog pagination, not 204 duplicate PDF worker boots.
  // The main multi-drawing case above exercises the real PDF.js parser.
  pdfLibPromise=Promise.resolve({GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({numPages:1,destroy:async()=>{}}),destroy:async()=>{}})});
 },
 async quotaAfter(count){
  const cache=await photoCache(),save=cache.savePrepared;
  cache.savePrepared=async(...args)=>{if(++window.quotaWrites>count)throw new DOMException('Fixture storage full','QuotaExceededError');return save.apply(cache,args);};
  window.quotaRestore=()=>{cache.savePrepared=save;};
 },
 async churnTransient(){
  const pins=await pinCache(),photos=await photoCache();
  for(let n=1;n<=35;n++){
   await pins.save({uid:session.uid,projectId:project,drawingId:'incidental',page:n,rows:[],at:Date.now()});
   await photos.save({uid:session.uid,projectId:project,drawingId:'incidental',pinId:'transient_'+n,version:1},{before:window.offlineJpeg});
  }
 },
 state(){return {...offlineUI.state(),batch:$('offlineBatchStatus').textContent,notice:$('notice').textContent};},
 busy(){return offlineMutation||offlineAutoBusy||readinessBusy||$('offlineProgress').dataset.state==='loading';},
 async open(id){$('drawings').value=id;await openPdf();},
 async quotaReset(){window.quotaRestore?.();},
 async coldRestore(){
  const authenticated=user;
  window.fixtureOnline=false;window.rejectNetwork=true;
  epoch++;clearPdf();clearOfflinePinPages();localMedia.clear();verifiedPages.clear();
  coldOfflineGrant=null;session=null;lastAccess=null;project=drawing='';catalog=[];joinedRows=[];sharedDirectory=Assignment.directoryOf(null);
  return restoreColdOffline(authenticated,epoch);
 },
 coldState(){return {drawing,page,catalog:catalog.map(r=>r.id),name:joinedRows.find(r=>r.id===project)?.name,directory:sharedDirectory,pins:marks.map(r=>r.id),cold:!!coldOfflineGrant};},
 async coldSwitch(id,n){$('drawings').value=id;await switchColdDrawing(id);await showPage(n);},
 async showStoredPhoto(id){
  const pin=marks.find(r=>r.id===id);if(!pin)throw Error('Fixture pin missing');
  await detail(pin);
  const saved=cachedMedia(pin);
  return {before:!$('beforePreview').hidden&&$('beforePreview').src.startsWith('data:image/jpeg'),after:!$('afterPreview').hidden&&$('afterPreview').src.startsWith('data:image/jpeg'),legacy:saved.legacy};
 },
 holdFinalGrant(){
  const verify=crypto.subtle.verify.bind(crypto.subtle);window.finalVerifyStarted=false;window.releaseFinalVerify=null;window.holdFinalVerify=true;
  crypto.subtle.verify=async(...args)=>{
   const valid=await verify(...args);
   if(window.holdFinalVerify&&projectPreparation?.progress?.stage==='complete'){
    window.holdFinalVerify=false;window.finalVerifyStarted=true;
    await new Promise(resolve=>window.releaseFinalVerify=()=>{crypto.subtle.verify=verify;resolve();});
   }
   return valid;
  };
 },
 revokeDuringFinal(kind){
  const oldUid=window.originalOwner,p=window.originalProject;
  if(kind==='revoked')projectError(Error('project_forbidden'));
  else{epoch++;session={uid:'different_user',role:'member'};user={uid:'different_user'};forgetOfflineGrant(oldUid,p);resetOfflineLibrary();}
  const hint=JSON.stringify({uid:'new_owner',projectId:'new_project',drawingId:'new_drawing'});
  localStorage.setItem('sitecam:offline-resume:v1',hint);return hint;
 },
 oldGrants(){return window.serverDrawings.map(r=>localStorage.getItem('sitecam:offline-grant:v1:'+JSON.stringify([window.originalOwner,window.originalProject,r.id])));},
 async queueBytesForOriginal(){const current=session;try{session={...session,uid:window.originalOwner};return await offlineUI.queueBytes();}finally{session=current;}},
 scopeChange(kind){if(kind==='project'){project='p2';drawing='other';loadEpoch++;resetOfflineLibrary();}else if(kind==='account'){epoch++;session={uid:'different_user',role:'member'};user={uid:'different_user'};resetOfflineLibrary();}else projectError(Error('project_forbidden'));},
 stop(){offlineBatchCancel=true;offlineUI.stop();cancelOfflineReadiness();}
};
'''


def route_local(route):
    parsed = urlparse(route.request.url)
    assert parsed.netloc == 'sitecam.test' and route.request.method == 'GET', route.request.url
    path = unquote(parsed.path)
    if path == '/test.html':
        route.fulfill(body=HTML, content_type='text/html');return
    if path == '/internal_offline_public_key.mjs':
        route.fulfill(body='export const OFFLINE_TRUSTED_KEY=globalThis.fixturePublicKey;', content_type='text/javascript');return
    candidate = (ROOT/path.lstrip('/')).resolve()
    if not candidate.is_relative_to(ROOT) or not candidate.is_file():
        route.fulfill(status=404, body='Fixture resource missing');return
    mime = 'text/javascript' if candidate.suffix in ('.js', '.mjs') else mimetypes.guess_type(str(candidate))[0] or 'application/octet-stream'
    content = candidate.read_text()+'\n'+HOOK if path == '/internal.js' else candidate.read_bytes()
    route.fulfill(body=content, content_type=mime)


def fresh(browser, width=390, setup=None):
    page = browser.new_page(viewport={'width':width,'height':900}, is_mobile=width<500, has_touch=width<500)
    page.set_default_timeout(20000)
    page.route('**/*', route_local);page.on('dialog', lambda d:d.accept())
    errors=[];page.on('pageerror', lambda e:errors.append(str(e)))
    page.goto('https://sitecam.test/test.html')
    page.evaluate("""async release=>{window.fixtureShellRelease=release;window.fixtureKeys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);window.fixturePublicKey=await crypto.subtle.exportKey('jwk',window.fixtureKeys.publicKey);} """, RELEASE)
    page.add_script_tag(url='/sitecam-pdf-lib.js?v=6232')
    page.evaluate("()=>import('/internal.js')")
    page.evaluate('opts=>projectUI.setup(opts)', setup or {})
    return page, errors


def prepare(page):
    page.locator('#offlineQuickPrepare').click()
    page.wait_for_function('!projectUI.busy()')
    return page.evaluate('projectUI.state()')


def check(page):
    page.locator('#offlineQuickCheck').click()
    page.wait_for_function("document.getElementById('offlineQuickCheck').getAttribute('aria-busy')!=='true'&&document.getElementById('offlineProgress').dataset.state!=='loading'")
    return page.evaluate('projectUI.state()')


def no_uploads(page):
    assert all(x['op'] in ('projectAccess','offlineGrant','drawingChunk','detail') for x in page.evaluate('apiCalls')), page.evaluate('apiCalls')


def no_network(page):
    assert page.evaluate('apiCalls') == [], page.evaluate('apiCalls')
    assert page.evaluate('serverReads') == [], page.evaluate('serverReads')
    assert page.evaluate('shellPrepares') == 0


def finish(page, errors):
    assert not errors, errors
    page.evaluate('projectUI.stop()');page.close()


with sync_playwright() as pw:
    launch={'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):launch['executable_path']=os.environ['CHROMIUM_PATH']
    browser=pw.chromium.launch(**launch)

    # One actual quick button prepares two PDFs, 34 pages and 34 image records.
    # The second drawing and later pages were never opened before this action.
    page, errors=fresh(browser)
    queued=page.evaluate('offlineUI.queueBytes()')
    state=prepare(page);inventory=page.evaluate('projectUI.inventory()')
    assert state['ready']=='true' and state['percent']=='100%',state
    assert {k:inventory[k] for k in ('pdfs','pages','pins','photos','grants')}=={'pdfs':2,'pages':34,'pins':34,'photos':34,'grants':2},inventory
    assert inventory['legacy']['contractor']=='Nhà thầu nguồn',inventory
    assert any(x['op']=='drawingChunk' and x['drawingId']=='d2' for x in page.evaluate('apiCalls'))
    assert not any(x['op']=='drawingChunk' and x['drawingId']=='d1' for x in page.evaluate('apiCalls'))
    assert 'Công trình thử toàn bộ' in state['headline']+state['detail']+state['advanced']+state['batch'],state
    assert page.evaluate('offlineUI.queueBytes()')==queued;no_uploads(page)
    # Ordinary cache churn cannot evict the explicitly prepared package.
    page.evaluate('projectUI.churnTransient()');assert page.evaluate('projectUI.inventory()')==inventory
    page.evaluate('offlineUI.resetCalls()');state=prepare(page)
    assert state['ready']=='true',state
    assert not any(x['op'] in ('drawingChunk','detail') for x in page.evaluate('apiCalls')),page.evaluate('apiCalls')
    assert page.evaluate('offlineUI.queueBytes()')==queued;no_uploads(page)
    page.evaluate('offlineUI.resetCalls();window.rejectNetwork=true')
    state=check(page);assert state['ready']=='true',state
    no_network(page);assert page.evaluate('offlineUI.queueBytes()')==queued
    page.evaluate("window.dispatchEvent(new Event('online'));document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(450);no_network(page)
    # Real cold restore rebuilds the authorized catalog/name/directory; another
    # drawing and its last page are then opened solely from saved records.
    page.evaluate('offlineUI.resetCalls()')
    assert page.evaluate('projectUI.coldRestore()') is True
    page.wait_for_function('projectUI.coldState().catalog.length===2')
    cold=page.evaluate('projectUI.coldState()')
    assert cold['cold'] and cold['name']=='Công trình thử toàn bộ',cold
    assert cold['directory']['contractors']==['Nhà thầu A','Nhà thầu B'] and cold['directory']['engineers']==['Kỹ sư hiện trường'],cold
    page.evaluate("projectUI.coldSwitch('d2',17)")
    page.wait_for_function("projectUI.coldState().pins.includes('d2_p017_000')")
    photo=page.evaluate("projectUI.showStoredPhoto('d2_p017_000')")
    assert photo['before'] and photo['after'] and photo['legacy']['contractor']=='Nhà thầu nguồn',photo
    no_network(page);assert page.evaluate('offlineUI.queueBytes()')==queued
    finish(page,errors)
    print('PASS one-click project, 34 pages/photos, metadata, protection, reuse, read-only checks and cold offline drawing/photo access',flush=True)

    # A page with more than 200 pins must traverse cursors instead of silently
    # treating a first query batch as a complete page.
    page,errors=fresh(browser,setup={'pages':1,'pinsPerPage':205,'legacy':False})
    queued=page.evaluate('offlineUI.queueBytes()');state=prepare(page)
    inventory=page.evaluate('projectUI.inventory()')
    assert state['ready']=='true' and inventory['pins']==410 and inventory['photos']==410,(state,inventory)
    assert any(x.get('after') for x in page.evaluate('serverQueries')),page.evaluate('serverQueries')
    page.evaluate('offlineUI.resetCalls()');assert page.evaluate('projectUI.coldRestore()') is True
    page.wait_for_function('projectUI.coldState().catalog.length===2&&projectUI.coldState().pins.length===205')
    page.evaluate("projectUI.coldSwitch('d2',1)")
    page.wait_for_function("projectUI.coldState().drawing==='d2'&&projectUI.coldState().pins.length===205")
    photo=page.evaluate("projectUI.showStoredPhoto('d2_p001_204')")
    assert photo['before'] and photo['after'],photo
    no_network(page)
    assert page.evaluate('offlineUI.queueBytes()')==queued;no_uploads(page);finish(page,errors)
    print('PASS paginated pages beyond 200 pins and cold offline rendering/photos',flush=True)

    page,errors=fresh(browser,setup={'pages':1,'pinsPerPage':0,'legacy':False})
    page.evaluate('projectUI.expandCatalog(205)')
    queued=page.evaluate('offlineUI.queueBytes()');state=prepare(page)
    inventory=page.evaluate('projectUI.inventory()')
    assert state['ready']=='true' and inventory['pdfs']==205 and inventory['pages']==205 and inventory['grants']==205,(state,inventory)
    assert any(x['path'].endswith('/drawings') and x.get('after') for x in page.evaluate('serverQueries')),page.evaluate('serverQueries')
    assert page.evaluate('offlineUI.queueBytes()')==queued;no_uploads(page);finish(page,errors)
    print('PASS paginated catalog beyond 200 drawings',flush=True)

    # The active project remains the preparation scope while the user changes
    # page or drawing; opening the new drawing is a real app action.
    for move in ('page','drawing'):
        page,errors=fresh(browser,setup={'pages':2})
        queued=page.evaluate('offlineUI.queueBytes()')
        page.evaluate("window.holdPinDrawing='d1';window.holdPinNumber=1;void offlineUI.batch()")
        page.wait_for_function('window.heldProjectRead')
        if move=='page':page.evaluate('offlineUI.show(2)')
        else:page.evaluate("projectUI.open('d2')")
        page.evaluate('window.releaseProjectRead()');page.wait_for_function('!projectUI.busy()')
        state=page.evaluate('projectUI.state()');inventory=page.evaluate('projectUI.inventory()')
        assert state['ready']=='true' and inventory['pages']==4 and inventory['photos']==4,(move,state,inventory)
        assert page.evaluate('offlineUI.queueBytes()')==queued;no_uploads(page);finish(page,errors)
    print('PASS same-project page and drawing navigation',flush=True)

    # Project/account changes and revocation cannot display an old completion.
    for change in ('project','account','revoked'):
        page,errors=fresh(browser,setup={'pages':2})
        queued=page.evaluate('offlineUI.queueBytes()')
        page.evaluate("window.holdPinDrawing='d1';window.holdPinNumber=1;void offlineUI.batch()")
        page.wait_for_function('window.heldProjectRead')
        page.evaluate('kind=>projectUI.scopeChange(kind)',change)
        state_before=page.evaluate('projectUI.state()')
        page.evaluate('window.releaseProjectRead()');page.wait_for_function('!projectUI.busy()');page.wait_for_timeout(100)
        state=page.evaluate('projectUI.state()')
        assert state['ready']!='true' and 'sẵn sàng toàn công trình' not in state['headline'] and state['batch']==state_before['batch'],(change,state_before,state)
        inventory=page.evaluate('projectUI.inventory()');assert inventory['pages']==0 and inventory['photos']==0,(change,inventory)
        assert page.evaluate('projectUI.queueBytesForOriginal()')==queued;no_uploads(page);finish(page,errors)
    print('PASS cancellation scopes and preserved queued work',flush=True)

    # Hold the real final signed-grant verification after all data is prepared.
    # Revocation/account replacement must not resurrect grants or overwrite a
    # newer account's remembered drawing when that verification finally returns.
    for change in ('revoked','account'):
        page,errors=fresh(browser,setup={'pages':1,'pinsPerPage':0})
        queued=page.evaluate('offlineUI.queueBytes()')
        page.evaluate('projectUI.holdFinalGrant();void offlineUI.batch()')
        page.wait_for_function('window.finalVerifyStarted')
        hint=page.evaluate('kind=>projectUI.revokeDuringFinal(kind)',change)
        assert page.evaluate('projectUI.oldGrants()')==[None,None]
        page.evaluate('window.releaseFinalVerify()');page.wait_for_function('!projectUI.busy()')
        assert page.evaluate('projectUI.oldGrants()')==[None,None],change
        assert page.evaluate("localStorage.getItem('sitecam:offline-resume:v1')")==hint,change
        assert page.evaluate('projectUI.queueBytesForOriginal()')==queued
        no_uploads(page);finish(page,errors)
    print('PASS final-grant revocation and account replacement race',flush=True)

    # Simulated storage exhaustion keeps already saved records. After capacity
    # is restored a second click reuses completed PDFs/photos and fills gaps.
    page,errors=fresh(browser,setup={'pages':5})
    queued=page.evaluate('offlineUI.queueBytes()');page.evaluate('projectUI.quotaAfter(5)')
    state=prepare(page);partial=page.evaluate('projectUI.inventory()')
    assert state['ready']=='false' and state['percent']!='100%',state
    assert 0<partial['photos']<10,partial
    assert page.evaluate('offlineUI.queueBytes()')==queued
    page.evaluate('projectUI.quotaReset();offlineUI.resetCalls()');state=prepare(page)
    inventory=page.evaluate('projectUI.inventory()')
    assert state['ready']=='true' and inventory['pages']==10 and inventory['photos']==10,(state,inventory)
    assert not any(x['op']=='drawingChunk' for x in page.evaluate('apiCalls')),page.evaluate('apiCalls')
    assert sum(x['op']=='detail' for x in page.evaluate('apiCalls'))==10-partial['photos'],page.evaluate('apiCalls')
    assert page.evaluate('offlineUI.queueBytes()')==queued;no_uploads(page);finish(page,errors)
    print('PASS quota interruption and resumable missing data',flush=True)

    # A detail version that changed after its pin snapshot is not a complete
    # package until the next preparation can obtain a matching pair.
    page,errors=fresh(browser,setup={'pages':1})
    page.evaluate('window.removeDetailDuringFetch=window.expectedPins.at(-1).id')
    state=prepare(page);assert state['ready']=='false' and state['percent']!='100%',state
    inventory=page.evaluate('projectUI.inventory()');assert inventory['photos']<2,inventory
    no_uploads(page);finish(page,errors)

    for width in (320,390,1280):
        page,errors=fresh(browser,width,setup={'pages':1,'pinsPerPage':0})
        state=prepare(page);assert state['ready']=='true',state
        page.locator('#fieldDataToggle').click()
        for selector in ('#offlineProgress','#offlineQuickPrepare','#offlineQuickCheck','#offlineProgressDetail'):
            box=page.locator(selector).bounding_box();assert box and box['x']>=-.5 and box['x']+box['width']<=width+.5,(width,selector,box)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        finish(page,errors)
    browser.close()
print('PASS V10.3.25 whole-project preparation UI: full scope, protected caches, pagination, resumed downloads, no queue uploads, scoped navigation and 320/390/1280 px.')
