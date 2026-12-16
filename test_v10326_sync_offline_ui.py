"""Manual synchronization refreshes prepared projects without false readiness.

Uses the real application controls, signed test grants, generated PDFs and IDB.
All server responses are synthetic; no production data, sign-in or requests.
Set CHROMIUM_PATH to use a preinstalled Chromium executable.
"""
from pathlib import Path
import ast

# Reuse V10.3.25's fixture definitions without executing its separate suite.
# Its router serves only local files under https://sitecam.test.
_fixture_path = Path(__file__).with_name('test_v10325_project_offline_ui.py')
_fixture_nodes = []
for _node in ast.parse(_fixture_path.read_text()).body:
    if isinstance(_node, ast.With):
        break
    _fixture_nodes.append(_node)
exec(compile(ast.Module(body=_fixture_nodes, type_ignores=[]), str(_fixture_path), 'exec'), globals())

HOOK += r'''
window.syncOfflineUI={
 async install(){
  for(const item of Offline.list(session.uid))await Offline.remove(session.uid,item.operationId);
  queueStatus();window.syncFailPin='';window.syncFailCode='';window.projectObservers=new Set();
  window.holdInitialAccess=false;window.initialAccessHeld=false;window.releaseInitialAccess=null;
  const previous=window.fetch;
  window.fetch=async(url,opts={})=>{
   const q=opts.body?JSON.parse(opts.body):{};
   if(q.op==='projectAccess'&&window.holdInitialAccess){
    window.holdInitialAccess=false;window.apiCalls.push(q);
    if(window.rejectNetwork)throw TypeError('Offline fixture');
    const snapshot=structuredClone(window.projectAccessRecord);window.initialAccessHeld=true;
    await new Promise(resolve=>window.releaseInitialAccess=resolve);
    return new Response(JSON.stringify({project:snapshot,name:'Kỹ sư ngoại tuyến',projectRole:'manager'}),{status:200});
   }
   if(!['save','pinDelete'].includes(q.op))return previous(url,opts);
   if(window.rejectNetwork)throw TypeError('Offline fixture');
   window.apiCalls.push(q);
   if(q.pinId===window.syncFailPin)return new Response(JSON.stringify({error:window.syncFailCode}),{status:window.syncFailCode==='stale_version'?409:503});
   const key=q.drawingId+':'+q.page,rows=q.projectId==='p1'?(window.serverPages.get(key)||[]):[];
   const prior=rows.find(x=>x.id===q.pinId)||{};
   const pin={...prior,id:q.pinId,version:q.version+1,page:q.page,x:q.x,y:q.y,description:q.description,state:q.state,createdById:prior.createdById||session.uid,createdAt:prior.createdAt||q.queuedAt,hasBefore:!!q.before||!!prior.hasBefore,hasAfter:!!q.after||!!prior.hasAfter,...(q.op==='pinDelete'?{deleted:true}:{})};
   if(q.projectId==='p1'){
    window.serverPages.set(key,rows.filter(x=>x.id!==pin.id).concat(pin));
    const body=window.detailRows.get(pin.id)||{};
    window.detailRows.set(pin.id,{...body,pin,media:{...body.media,...(q.before?{before:q.before}:{}),...(q.after?{after:q.after}:{})}});
   }
   return new Response(JSON.stringify({pin,push:'disabled'}),{status:200});
  };
  const originalSnapshot=F.onSnapshot;
  F.onSnapshot=(ref,opts,next,error)=>{
   if(ref.path!=='sitecamV8Projects/p1')return originalSnapshot(ref,opts,next,error);
   const listener=()=>next({id:'p1',exists:()=>true,data:()=>structuredClone(window.projectAccessRecord),metadata:{fromCache:false,hasPendingWrites:false}});
   window.projectObservers.add(listener);queueMicrotask(()=>{if(window.projectObservers.has(listener))listener();});
   return ()=>window.projectObservers.delete(listener);
  };
  // Register real catalog/access/page readers. Opening the cached first PDF
  // exercises the ordinary UI entry path before any project is prepared.
  watchDrawings(true,{initial:true,autoOpen:false});
  await new Promise(resolve=>setTimeout(resolve,0));
  $('drawings').value='d1';await openPdf();
  await new Promise(resolve=>setTimeout(resolve,0));
  offlineUI.resetCalls();
 },
 async queue({both=true,projectId='p1'}={}){
  await Offline.addDurable(session.uid,{projectId,drawingId:'d2',pinId:'new_other_drawing',operationId:'new_other_drawing_op',version:0,page:2,x:.5,y:.5,description:'Ghi chú mới ở bản vẽ khác',state:'open',before:window.offlineJpeg,after:'',queuedAt:new Date().toISOString()});
  if(both)await Offline.addDurable(session.uid,{projectId,drawingId:'d2',pinId:'d2_p002_000',operationId:'update_other_drawing_op',version:1,page:2,x:.2,y:.3,description:'Nội dung đã cập nhật sau chuẩn bị',state:'progress',before:'',after:'',queuedAt:new Date().toISOString()});
  queueStatus();renderManualSync();
 },
 async cache(id='d2',n=2){return (await pinCache()).load({uid:session.uid,projectId:project,drawingId:id,page:n});},
 current(){return {drawing,page,marks:marks.map(x=>({id:x.id,version:x.version,description:x.description})),visible:Offline.allPins(marks,pendingRows,project,drawing,page),rows:pendingRows.length,readers:[...dataReaders].map(x=>x.kind),directory:sharedDirectory};},
 state(){return {sync:syncRunner.state(),message:$('manualSyncStatus').textContent,...projectUI.state()};},
 manifest(p=project){return readProjectPackage(session.uid,p);},
 async freshness(p=project){const {createProjectFreshness}=await import('/internal_offline_freshness.mjs?v=10333');return createProjectFreshness().read({uid:session.uid,projectId:p});},
 holdRefresh(){window.holdPinDrawing='d2';window.holdPinNumber=1;window.heldProjectRead=false;},
 release(){window.releaseProjectRead?.();},
 async observe(kind){
  if(kind==='pin'){
   const pin=window.serverPages.get('d1:1')[0];pin.version++;pin.description='Nội dung mới từ thiết bị khác';
   window.detailRows.get(pin.id).pin=structuredClone(pin);watchPins();
   for(const reader of [...dataReaders].filter(r=>r.kind==='pins'))await reader.read();
  }else if(kind==='catalog'){
   window.serverDrawings.push({id:'d3',name:'Bản vẽ vừa bổ sung',active:true,size:window.pdfBytes.d2.length});
   for(const reader of [...dataReaders].filter(r=>r.kind==='drawings'))await reader.read();
  }else if(kind==='directory'){
   window.projectAccessRecord.directoryVersion++;
   window.projectAccessRecord.directory.contractors.push('Nhà thầu vừa bổ sung');
   for(const listener of window.projectObservers)await listener();
  }
 },
 copyOtherProject(){const old=readProjectPackage(session.uid,project),other={...old,projectId:'p2',name:'Công trình khác'};localStorage.setItem('sitecam:offline-project:v1:'+JSON.stringify([session.uid,'p2']),JSON.stringify(other));},
 replacePreparationOwner(){const pack=readProjectPackage(session.uid,project),token='another-instance-fallback';localStorage.setItem('sitecam:offline-project:v1:'+JSON.stringify([session.uid,project]),JSON.stringify({...pack,verified:false,preparationToken:token}));return token;},
 async queueOther(){await Offline.addDurable(session.uid,{projectId:'p2',drawingId:'d2',pinId:'other_project_pin',operationId:'other_project_op',version:0,page:2,x:.5,y:.5,description:'Ghi chú ở công trình khác',state:'open',before:'',after:'',queuedAt:new Date().toISOString()});queueStatus();},
 async coldRestore(){syncUI.stop();return projectUI.coldRestore();}
};
'''

_base_fresh = fresh


def fresh(browser, width=390):
    page, errors = _base_fresh(browser, width, {'pages':2, 'legacy':False})
    page.evaluate('syncOfflineUI.install()')
    page.wait_for_function("syncOfflineUI.current().drawing==='d1' && syncOfflineUI.current().marks.length===1")
    return page, errors


def synchronize(page):
    page.locator('#syncNow').click()
    page.wait_for_function("!['idle','running'].includes(syncUI.state().status) && !projectUI.busy()")
    return page.evaluate('syncOfflineUI.state()')


def cold_restore(page):
    assert page.evaluate('syncOfflineUI.coldRestore()') is True
    page.wait_for_function('projectUI.coldState().catalog.length>=2')
    return check(page)


def cold_other_page(page):
    page.evaluate("projectUI.coldSwitch('d2',2)")
    page.wait_for_function("projectUI.coldState().drawing==='d2' && projectUI.coldState().page===2 && projectUI.coldState().pins.includes('d2_p002_000')")
    return page.evaluate('syncOfflineUI.current()')


def sent_ops(page):
    return page.evaluate("apiCalls.filter(x=>x.op==='save'||x.op==='pinDelete')")


with sync_playwright() as pw:
    launch = {'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):
        launch['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = pw.chromium.launch(**launch)

    # Acknowledgements for an unviewed drawing are reflected in the durable
    # package, including new photos, before sync claims full completion.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate('async()=>{await syncOfflineUI.queue();offlineUI.resetCalls();}')
    state = synchronize(page)
    assert state['sync']['status']=='complete', state
    assert state['sync']['upload']['sent']==2, state
    assert page.evaluate('syncUI.rows()')==[]
    assert check(page)['ready']=='true'
    pins = page.evaluate('syncOfflineUI.cache()')
    assert {x['id'] for x in pins}=={'new_other_drawing','d2_p002_000'}, pins
    assert next(x for x in pins if x['id']=='d2_p002_000')['version']==2, pins
    assert not page.evaluate("apiCalls.some(x=>x.op==='drawingChunk')")
    details = page.evaluate("apiCalls.filter(x=>x.op==='detail').map(x=>x.pinId)")
    assert set(details)=={'new_other_drawing','d2_p002_000'}, details
    calls = page.evaluate('apiCalls.length')
    page.evaluate("syncUI.background();document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(350)
    assert page.evaluate('apiCalls.length')==calls
    assert cold_restore(page)['ready']=='true'
    cold = cold_other_page(page)
    assert {x['id'] for x in cold['marks']}=={'new_other_drawing','d2_p002_000'}, cold
    assert next(x for x in cold['marks'] if x['id']=='d2_p002_000')['description']=='Nội dung đã cập nhật sau chuẩn bị', cold
    assert page.evaluate("projectUI.showStoredPhoto('new_other_drawing')")['before'] is True
    finish(page, errors)
    print('PASS acknowledged cross-drawing edits and photos survive cold offline restore', flush=True)

    # Stop after upload, while the package is being refreshed. An old complete
    # package must not become green after navigation or a cold reopen.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate('async()=>{await syncOfflineUI.queue();syncOfflineUI.holdRefresh();offlineUI.resetCalls();}')
    page.locator('#syncNow').click()
    page.wait_for_function('window.heldProjectRead')
    assert page.evaluate('syncUI.rows()')==[]
    page.locator('#offlineQuickStop').click()
    page.evaluate('syncOfflineUI.release()')
    page.wait_for_function("syncUI.state().status!=='running' && !projectUI.busy()")
    state = page.evaluate('syncOfflineUI.state()')
    assert state['sync']['status']=='partial', state
    assert state['sync']['upload']['sent']==2, state
    assert check(page)['ready']!='true'
    page.evaluate("projectUI.open('d2')")
    assert check(page)['ready']!='true'
    assert cold_restore(page)['ready']!='true'
    assert page.evaluate('syncUI.rows()')==[]
    finish(page, errors)
    print('PASS interrupted refresh preserves sent count and persistent partial readiness', flush=True)

    # Failed media refresh retains completed work and remains retryable with a
    # single explicit sync. No uploaded operation is submitted again.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate("async()=>{await syncOfflineUI.queue({both:false});window.failDetailId='new_other_drawing';offlineUI.resetCalls();}")
    state = synchronize(page)
    assert state['sync']['status']=='partial', state
    assert state['sync']['upload']['sent']==1, state
    assert check(page)['ready']!='true'
    assert page.evaluate('syncUI.rows()')==[]
    assert len(sent_ops(page))==1
    page.evaluate("window.failDetailId='';offlineUI.resetCalls()")
    state = synchronize(page)
    assert state['sync']['status']=='complete', state
    assert state['sync']['upload']['sent']==0, state
    assert sent_ops(page)==[]
    assert check(page)['ready']=='true'
    finish(page, errors)
    print('PASS failed package refresh retries without resending acknowledged operations', flush=True)

    # A project without an explicitly prepared package keeps normal, small
    # current-page synchronization; sync does not silently download its PDFs.
    page, errors = fresh(browser)
    assert page.evaluate('syncOfflineUI.manifest()') is None
    page.evaluate('async()=>{await syncOfflineUI.queue({both:false});offlineUI.resetCalls();}')
    state = synchronize(page)
    assert state['sync']['status']=='complete', state
    assert page.evaluate('syncOfflineUI.manifest()') is None
    assert not page.evaluate("apiCalls.some(x=>['drawingChunk','detail','offlineGrant'].includes(x.op))"), page.evaluate('apiCalls')
    assert not page.evaluate("serverQueries.some(x=>x.path.includes('/d2/'))")
    assert page.evaluate('shellPrepares')==0
    finish(page, errors)
    print('PASS sync without a prepared project avoids unsolicited bulk downloads', flush=True)

    # Conflicting work remains in the real outbox and is visible on a cold
    # offline page even after another operation uploaded and refreshed.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate("async()=>{await syncOfflineUI.queue();window.syncFailPin='d2_p002_000';window.syncFailCode='stale_version';offlineUI.resetCalls();}")
    state = synchronize(page)
    assert state['sync']['status']=='partial', state
    assert state['sync']['upload']['sent']==1, state
    queued = page.evaluate('syncUI.rows()')
    assert len(queued)==1 and queued[0]['conflict'], queued
    before = page.evaluate('offlineUI.queueBytes()')
    page.evaluate('offlineUI.resetCalls()')
    assert prepare(page)['ready']=='true'
    assert sent_ops(page)==[]
    assert page.evaluate('offlineUI.queueBytes()')==before
    cold_restore(page)
    cold = cold_other_page(page)
    pending = next(x for x in cold['visible'] if x['id']=='d2_p002_000')
    assert pending['pending'] and pending['conflict'], pending
    assert pending['description']=='Nội dung đã cập nhật sau chuẩn bị', pending
    assert 'Nội dung đã cập nhật sau chuẩn bị' in page.locator('#pins').inner_text()
    assert page.evaluate('offlineUI.queueBytes()')==before
    finish(page, errors)
    print('PASS conflicts remain visible offline and preparation never sends pending work', flush=True)

    # The refresh scope is the selected project, not the currently visible PDF.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate('async()=>{await syncOfflineUI.queue();syncOfflineUI.holdRefresh();}')
    page.locator('#syncNow').click()
    page.wait_for_function('window.heldProjectRead')
    page.evaluate("projectUI.open('d2')")
    page.evaluate('async()=>{await offlineUI.show(2);syncOfflineUI.release();}')
    page.wait_for_function("syncUI.state().status!=='running' && !projectUI.busy()")
    state = page.evaluate('syncOfflineUI.state()')
    assert state['sync']['status']=='complete', state
    assert check(page)['ready']=='true'
    assert page.evaluate('syncOfflineUI.current().drawing')=='d2'
    assert page.evaluate('syncOfflineUI.current().page')==2
    finish(page, errors)
    print('PASS same-project drawing and page navigation allows refresh to finish', flush=True)

    # A genuinely newer observation after that page was already processed must
    # still invalidate the package. Navigation cannot hide this later change.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate('async()=>{await syncOfflineUI.queue();syncOfflineUI.holdRefresh();}')
    page.locator('#syncNow').click()
    page.wait_for_function('window.heldProjectRead')
    page.evaluate("syncOfflineUI.observe('pin')")
    page.evaluate("projectUI.open('d2')")
    page.evaluate('syncOfflineUI.release()')
    page.wait_for_function("syncUI.state().status!=='running' && !projectUI.busy()")
    state = page.evaluate('syncOfflineUI.state()')
    assert state['sync']['status']=='partial', state
    assert state['sync']['upload']['sent']==2, state
    assert check(page)['ready']!='true'
    assert cold_restore(page)['ready']!='true'
    finish(page, errors)
    print('PASS a newer observation during refresh remains dirty after navigation and reopen', flush=True)

    for kind in ('project','account'):
        page, errors = fresh(browser)
        assert prepare(page)['ready']=='true'
        page.evaluate('async()=>{await syncOfflineUI.queue();syncOfflineUI.holdRefresh();}')
        page.locator('#syncNow').click()
        page.wait_for_function('window.heldProjectRead')
        page.evaluate('kind=>projectUI.scopeChange(kind)',kind)
        page.evaluate('syncOfflineUI.release()')
        page.wait_for_function("syncUI.state().status!=='running'")
        state = page.evaluate('syncOfflineUI.state()')
        assert state['sync']['status'] in ('partial','cancelled'), state
        assert state['sync']['upload']['sent']==2, state
        assert state['ready']!='true', state
        assert 'sẵn sàng toàn công trình' not in state['headline'], state
        finish(page, errors)
    print('PASS project/account changes cancel old-scope refresh without a success banner', flush=True)

    # Upload may drain other projects too, but only the selected prepared
    # project is downloaded. The other project's freshness marker stays dirty.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate('syncOfflineUI.copyOtherProject()')
    assert page.evaluate("syncOfflineUI.manifest('p2')") is not None
    page.evaluate('async()=>{await syncOfflineUI.queueOther();offlineUI.resetCalls();}')
    state = synchronize(page)
    assert state['sync']['status']=='complete', state
    assert state['sync']['upload']['sent']==1, state
    assert check(page)['ready']=='true'
    marker = page.evaluate("syncOfflineUI.freshness('p2')")
    pack = page.evaluate("syncOfflineUI.manifest('p2')")
    assert marker['known'] and marker['token'] != pack.get('freshnessToken',''), (marker,pack)
    assert not page.evaluate("apiCalls.some(x=>x.projectId==='p2' && !['save','pinDelete'].includes(x.op))")
    assert page.evaluate('syncUI.rows()')==[]
    finish(page, errors)
    print('PASS uploaded nonselected projects stay dirty without a bulk download', flush=True)

    # A newly observed server version invalidates readiness persistently. Moving
    # away from that page and closing the app must not conceal the known change.
    for kind in ('pin','catalog','directory'):
        page, errors = fresh(browser)
        assert prepare(page)['ready']=='true'
        page.evaluate('kind=>syncOfflineUI.observe(kind)',kind)
        assert check(page)['ready']!='true', (kind,page.evaluate('syncOfflineUI.state()'))
        page.evaluate("projectUI.open('d2')")
        assert check(page)['ready']!='true', (kind,page.evaluate('syncOfflineUI.state()'))
        assert cold_restore(page)['ready']!='true', (kind,page.evaluate('syncOfflineUI.state()'))
        finish(page, errors)
    print('PASS observed pin/catalog/directory changes remain stale across cold reopen', flush=True)

    # On a first preparation there may not yet be a manifest to invalidate.
    # A security listener can observe a directory change while the original
    # projectAccess response is still in flight; final verification must catch it.
    page, errors = fresh(browser)
    assert page.evaluate('syncOfflineUI.manifest()') is None
    page.evaluate('window.holdInitialAccess=true')
    page.locator('#offlineQuickPrepare').click()
    page.wait_for_function('window.initialAccessHeld')
    assert page.evaluate('syncOfflineUI.manifest()') is None
    page.evaluate("syncOfflineUI.observe('directory')")
    page.evaluate('window.releaseInitialAccess()')
    page.wait_for_function('!projectUI.busy()')
    assert check(page)['ready']!='true', page.evaluate('syncOfflineUI.state()')
    assert page.evaluate('syncUI.rows()')==[]
    finish(page, errors)
    print('PASS a directory change during first preparation cannot publish old data as ready', flush=True)

    # Another tab may fail to write a freshness marker and invalidate through
    # the manifest instead. The running holder cannot overwrite that fallback.
    page, errors = fresh(browser)
    assert prepare(page)['ready']=='true'
    page.evaluate('async()=>{await syncOfflineUI.queue({both:false});syncOfflineUI.holdRefresh();}')
    page.locator('#syncNow').click()
    page.wait_for_function('window.heldProjectRead')
    token = page.evaluate('syncOfflineUI.replacePreparationOwner()')
    page.evaluate('syncOfflineUI.release()')
    page.wait_for_function("syncUI.state().status!=='running' && !projectUI.busy()")
    state = page.evaluate('syncOfflineUI.state()')
    assert state['sync']['status']=='partial', state
    assert state['sync']['upload']['sent']==1, state
    pack = page.evaluate('syncOfflineUI.manifest()')
    assert pack['preparationToken']==token and pack['verified'] is False, pack
    assert check(page)['ready']!='true'
    assert cold_restore(page)['ready']!='true'
    assert page.evaluate('syncOfflineUI.manifest().preparationToken')==token
    finish(page, errors)
    print('PASS competing fallback invalidation cannot be overwritten as ready', flush=True)

    browser.close()
    print('PASS V10.3.26 manual sync and prepared-project offline workflow.')
