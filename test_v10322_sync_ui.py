"""Exercise real manual-sync UI and outbox against local synthetic server state.

Uses no live Firebase data. Install Python Playwright/Chromium or set CHROMIUM_PATH.
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import mimetypes
import os
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
# Preserve the real handheld layout scripts; omit only the production startup.
HTML = re.sub(r'<script\b[^>]*>.*?</script\s*>',
              lambda match: '' if "import('/internal.js" in match.group() else match.group(),
              (ROOT/'internal.html').read_text(), flags=re.S | re.I)
HOOK = r'''
window.syncUI={
 async setup(mode='manual'){
  stopMultiRefresh?.();stopProjects?.();stopDrawings?.();stopPins?.();stopProject?.();stopCompany?.();
  syncRunner.cancel();clearTimeout(retryTimer);clearTimeout(recoveryTimer);closeEditor();epoch++;
  session={uid:'sync_device_1',role:'member',multiProjectPilot:false};
  user={uid:session.uid,isAnonymous:true,getIdToken:async()=> 'test-token'};auth={currentUser:user};db={};
  project='p1';drawing='d1';page=1;pdf=null;desiredProject='';saveBusy=false;flushing=false;coldOfflineGrant=null;
  lastAccess={uid:session.uid,p:project,at:Date.now()};deniedProjects.clear();pendingRows=[];queueReady=true;marks=[];
  joinedRows=[{id:'p1',name:'Công trình thử nghiệm',projectRole:'engineer',memberName:'Kỹ sư thử nghiệm'}];
  window.serverDrawings=[{id:'d1',name:'Bản vẽ thử nghiệm',active:true,size:100}];catalog=[...window.serverDrawings];
  $('body').hidden=false;$('admin').hidden=true;$('admin').open=false;$('joinPanel').hidden=true;
  $('login').hidden=$('anonymous').hidden=true;$('logout').hidden=false;
  options($('projects'),joinedRows,project,'Chọn công trình');options($('drawings'),catalog,drawing,'Chọn bản vẽ');
  window.calls=[];window.trace=[];window.reads=[];window.listeners=0;window.stops=0;window.activeListeners=new Map();
  window.failSave='';window.failPin='';window.failReadPath='';window.holdSave=false;window.releaseSave=null;window.serverPins=new Map();
  window.holdReadPath='';window.releaseRead=null;
  const photo=document.createElement('canvas');photo.width=photo.height=2;photo.getContext('2d').fillRect(0,0,2,2);window.testJpeg=photo.toDataURL('image/jpeg',.8);
  const projectRecord={id:'p1',name:'Công trình thử nghiệm',generation:0,locked:false,directory:{engineers:['Kỹ sư thử nghiệm'],contractors:[]}};
  const snapshot=(path,data)=>({id:path.split('/').at(-1),ref:{path},exists:()=>data!==undefined,data:()=>data,metadata:{fromCache:false,hasPendingWrites:false}});
  const ref=(...parts)=>({path:parts.filter(x=>typeof x==='string').join('/')});
  const docsFor=r=>{
   const path=r.path||r.base?.path||String(r),pageFilter=r.filters?.find(x=>x.where?.[0]==='page')?.where[2],items=path==='sitecamV8Devices/sync_device_1/projects'?[{id:'p1',uid:session.uid,active:true,blocked:false,generation:0,projectName:projectRecord.name,projectRole:'engineer',name:'Kỹ sư thử nghiệm'}]
    :path==='sitecamV8Projects'?[projectRecord]
    :path.endsWith('/drawings')?window.serverDrawings
    :path.endsWith('/pins')?[...window.serverPins.values()].filter(x=>pageFilter===undefined||x.page===pageFilter)
    :[];
   const docs=items.map(v=>snapshot(path+'/'+v.id,v));
   return {docs,size:docs.length,empty:docs.length===0,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>docs.map(doc=>({type:'added',doc}))};
  };
  const oneDoc=r=>snapshot(r.path,r.path==='sitecamV8Projects/p1'?projectRecord:r.path==='sitecamV8Projects/p1/drawings/d1'?window.serverDrawings[0]:undefined);
  F={collection:(_, ...parts)=>ref(...parts),doc:(_, ...parts)=>ref(...parts),where:(...args)=>({where:args}),orderBy:(...args)=>({orderBy:args}),limit:n=>({limit:n}),query:(base,...filters)=>({...base,filters}),
   getDocFromServer:async r=>{window.trace.push('read:'+r.path);window.reads.push(r.path);return oneDoc(r);},
   getDocsFromServer:async r=>{window.trace.push('read:'+r.path);window.reads.push(r.path);if(window.failReadPath===r.path)throw Error('Không đọc được dữ liệu mới');const result=docsFor(r);if(window.holdReadPath===r.path){window.holdReadPath='';await new Promise(resolve=>window.releaseRead=resolve);}return result;},
   getDoc:async r=>{window.trace.push('read:'+r.path);window.reads.push(r.path);return oneDoc(r);},
   getDocs:async r=>{window.trace.push('read:'+r.path);window.reads.push(r.path);return docsFor(r);},
   onSnapshot:(r,opts,next)=>{const key=++window.listeners;window.activeListeners.set(key,r.path);let stopped=false;queueMicrotask(()=>{if(!stopped)next(r.path==='sitecamV8Projects/p1'?oneDoc(r):docsFor(r));});return ()=>{if(!stopped){stopped=true;window.stops++;window.activeListeners.delete(key);}};}
  };
  window.fetch=async(url,opts)=>{
   const q=JSON.parse(opts.body);window.calls.push(q);window.trace.push('api:'+q.op);
   let result,status=200;
   if(q.op==='save'||q.op==='pinDelete'){
    if(window.holdSave)await new Promise(resolve=>window.releaseSave=resolve);
    if(window.failSave&&(!window.failPin||q.pinId===window.failPin)){result={error:window.failSave};status=window.failSave==='stale_version'?409:503;}
    else {const prior=window.serverPins.get(q.pinId)||{},pin={...prior,id:q.pinId,version:q.version+1,description:q.description,state:q.state,page:q.page,x:q.x,y:q.y,createdAt:prior.createdAt||q.queuedAt,hasBefore:!!q.before||!!prior.hasBefore,hasAfter:!!q.after||!!prior.hasAfter,...(q.op==='pinDelete'?{deleted:true}:{})};window.serverPins.set(pin.id,pin);result={pin,push:'disabled'};}
   }else if(q.op==='projectAccess')result={name:'Kỹ sư thử nghiệm',projectRole:'engineer',project:projectRecord};
   else if(q.op==='multiRefresh')result={multi:false};
   else throw Error('Unexpected request '+q.op);
   return new Response(JSON.stringify(result),{status});
  };
  syncPolicy.setMode(session.uid,mode);
  await Offline.migrate(session.uid,queueKey());
  notifications.setAutomatic(mode==='auto');notifications.start(session.uid);watchProjects();
  // Register the real drawing/pin readers without starting an unrelated PDF download.
  draft={id:'registration_guard',projectId:project,drawingId:drawing};watchDrawings(true);
  await new Promise(resolve=>setTimeout(resolve,0));closeEditor();watchPins();
  await new Promise(resolve=>setTimeout(resolve,0));
  window.calls=[];window.trace=[];window.reads=[];
  queueStatus();renderManualSync();roleUI();
 },
 async seed(count=1){
  for(let i=1;i<=count;i++)Offline.add(session.uid,{projectId:'p1',drawingId:'d1',pinId:'queued_'+i,operationId:'operation_'+i,version:0,page:1,x:.2,y:.4,description:'Ghi chú '+i,state:'open',before:i===1?window.testJpeg:'',after:'',queuedAt:new Date().toISOString()});
  queueStatus();renderManualSync();
 },
 editNote(){edit({id:'local_note',page:1,x:.3,y:.5,description:'',state:'open',version:0});$('description').value='Ghi chú lưu trên thiết bị';$('mgIssueType').value='quality';},
 quickDeletion(){
  const pin={id:'delete_me',version:1,page:1,x:.5,y:.5,description:'Ghim cần xóa',state:'open',createdById:session.uid,createdAt:new Date().toISOString(),hasBefore:false,hasAfter:false};
  pdf={numPages:1,destroy:async()=>{}};baseSize={width:300,height:300};layoutPaper(1,null);
  window.serverPins.set(pin.id,pin);marks=[pin];markSignature='';renderMarks();
 },
 photoFirst(role='engineer',assigned=''){
  joinedRows[0].projectRole=role;
  if(role==='company')session={...session,companyIdentity:true,company:{name:'Quản lý công ty'}};
  sharedDirectory={contractors:[],engineers:['Kỹ sư thử nghiệm','Vũ Minh Anh']};
  marks=[{id:'historical_name',version:1,page:1,x:.2,y:.3,description:'Ghi chú cũ',state:'open',management:{engineer:'Tên cũ trên bản vẽ'}}];
  edit({id:'photo_first',version:0,page:1,x:.35,y:.5,description:'',state:'open',createdById:session.uid});
  $('mgEngineer').value=assigned;
  autoPhotoDraft=draft;
  const bytes=Uint8Array.from(atob(window.testJpeg.split(',')[1]),c=>c.charCodeAt(0));
  if(!choosePhoto('before',new Blob([bytes],{type:'image/jpeg'}),draft.id,false))throw Error('Fixture photo rejected');
 },
 async stubPdf(){
  const makePdf=()=>({numPages:2,destroy:async()=>{},getPage:async()=>({getViewport:({scale})=>({width:300*scale,height:300*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})})});
  window.openedPdfs=[];
  openPdf=async()=>{
   const selected=$('drawings').value;if(!catalog.some(x=>x.id===selected))throw Error('Test drawing missing from fresh catalog');
   window.openedPdfs.push(selected);window.trace.push('openPdf:'+selected);clearPdf();drawing=selected;pdf=makePdf();page=1;zoom=1;
   await showPage(1);
   localStorage.setItem('sitecam_v8_drawing_'+session.uid+':'+project,selected);
  };
  pdf=makePdf();page=1;zoom=1;stopPins?.();stopPins=null;await showPage(1);
  localStorage.setItem('sitecam_v8_drawing_'+session.uid+':'+project,drawing);
  await new Promise(resolve=>setTimeout(resolve,0));window.calls=[];window.trace=[];window.reads=[];
 },
 projectFailure(){projectError(Error('project_forbidden'));},
 view(){return {project,drawing,page,hasPdf:!!pdf,catalog:catalog.map(x=>({id:x.id,name:x.name})),marks:marks.map(x=>x.id),readerKinds:[...dataReaders].map(x=>x.kind),denied:deniedProjects.has(project)};},
 lastSuccess(){return lastManualSync?{...lastManualSync}:null;},
 background(){window.dispatchEvent(new Event('online'));document.dispatchEvent(new Event('visibilitychange'));void flush();},
 rows(){return Offline.list(session.uid);},
 rowsFor(owner){return Offline.list(owner);},
 mode(){return syncPolicy.mode(session.uid);},
 state(){return syncRunner.state();},
 contentListeners(){return [...window.activeListeners.values()].filter(path=>/\/(drawings|pins|notifications)$/.test(path));},
 autoPrepare(){return autoPrepareEnabled();},
 run(){return runManualSync();},
 leave(){epoch++;teardown();},
 stop(){syncRunner.cancel();notifications.reset();stopMultiRefresh?.();stopProjects?.();stopDrawings?.();stopPins?.();stopProject?.();stopCompany?.();clearTimeout(retryTimer);clearTimeout(recoveryTimer);clearTimeout(autoPrepareTimer);clearTimeout(projectAutoTimer);}
};
'''

def route_local(route):
    path=unquote(urlparse(route.request.url).path)
    if path=='/test.html':
        route.fulfill(body=HTML,content_type='text/html');return
    candidate=(ROOT/path.lstrip('/')).resolve()
    if not candidate.is_relative_to(ROOT) or not candidate.is_file():
        route.fulfill(status=404,body='Test resource unavailable');return
    mime='text/javascript' if candidate.suffix in ('.js','.mjs') else mimetypes.guess_type(str(candidate))[0] or 'application/octet-stream'
    body=candidate.read_bytes()
    if path=='/internal.js':body=candidate.read_text()+'\n'+HOOK
    route.fulfill(body=body,content_type=mime)


def fresh(browser,width):
    page=browser.new_page(viewport={'width':width,'height':850},is_mobile=width<500,has_touch=width<500)
    page.route('**/*',route_local)
    page.on('dialog',lambda dialog:dialog.accept())
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('https://sitecam.test/test.html')
    page.evaluate("()=>import('/internal.js')")
    page.evaluate('syncUI.setup()')
    return page,errors


def finished(page):
    page.wait_for_function("syncUI.state().status!=='running' && !document.getElementById('syncNow').disabled")

with sync_playwright() as pw:
    launch={'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):launch['executable_path']=os.environ['CHROMIUM_PATH']
    browser=pw.chromium.launch(**launch)
    for width in (320,390,1280):
        page,errors=fresh(browser,width)
        assert page.locator('#syncMode').input_value()=='manual'
        page.evaluate('syncUI.seed(1)')
        assert page.locator('#syncPending').inner_text()=='1'
        page.evaluate('syncUI.background()')
        page.wait_for_timeout(150)
        assert page.evaluate("calls.filter(x=>x.op==='save').length")==0
        assert page.evaluate('reads.length')==0
        assert page.evaluate('syncUI.contentListeners()')==[]
        assert not page.evaluate('syncUI.autoPrepare()')
        assert len(page.evaluate('syncUI.rows()'))==1

        # Real save handler must commit locally without a network request in manual mode.
        page.evaluate('syncUI.editNote()')
        page.locator('#save').click()
        page.wait_for_function('syncUI.rows().length===2')
        page.wait_for_timeout(100)
        assert page.evaluate("calls.filter(x=>x.op==='save').length")==0
        assert page.locator('#syncPending').inner_text()=='2'

        page.evaluate('window.holdSave=true')
        page.locator('#syncNow').click()
        page.wait_for_function('typeof window.releaseSave==="function"')
        assert page.locator('#syncNow').is_disabled()
        page.evaluate("document.getElementById('syncNow').click()")
        assert page.evaluate("calls.filter(x=>x.op==='save').length")==1
        page.evaluate('window.holdSave=false;window.releaseSave()')
        finished(page)
        assert len(page.evaluate('syncUI.rows()'))==0
        assert page.evaluate("calls.filter(x=>x.op==='save').length")==2
        assert page.evaluate('reads.length')>0
        trace=page.evaluate('trace')
        assert max(i for i,v in enumerate(trace) if v=='api:save') < min(i for i,v in enumerate(trace) if v.startswith('read:')),trace
        assert page.evaluate('syncUI.contentListeners()')==[]
        assert page.locator('#syncPending').is_hidden()
        assert page.locator('#syncLastTime').inner_text().startswith('Lần đồng bộ hoàn tất:')

        assert page.locator('#fieldDataDetails').is_hidden()
        page.locator('#fieldDataToggle').click()
        assert page.locator('#fieldDataDetails').is_visible()
        for selector in ('#syncControls','#syncNow','#manualSyncStatus','#syncLastTime'):
            box=page.locator(selector).bounding_box()
            assert box and box['x']>=-.1 and box['x']+box['width']<=width+.1,(width,selector,box)
        page.evaluate("document.getElementById('queuePanel').open=true")
        box=page.locator('#syncMode').bounding_box()
        assert box and box['x']>=0 and box['x']+box['width']<=width+.1
        assert not errors,errors
        page.evaluate('syncUI.stop()');page.close()

        page,errors=fresh(browser,width)
        last_success=page.locator('#syncLastTime').inner_text()
        page.evaluate("syncUI.seed(2);window.failSave='server_error'")
        page.locator('#syncNow').click();finished(page)
        assert len(page.evaluate('syncUI.rows()'))==2
        assert page.locator('#syncPending').inner_text()=='2'
        assert page.evaluate('syncUI.state().status') in ('partial','failed')
        assert page.locator('#syncLastTime').inner_text()==last_success
        saved_calls=page.evaluate("calls.filter(x=>x.op==='save').length")
        page.evaluate('syncUI.background()');page.wait_for_timeout(200)
        assert page.evaluate("calls.filter(x=>x.op==='save').length")==saved_calls
        assert not errors,errors
        page.evaluate('syncUI.stop()');page.close()

    # The actual quick-delete action creates a local tombstone without calling
    # the API, then the sync button sends and acknowledges pinDelete.
    page,errors=fresh(browser,390)
    page.evaluate('syncUI.quickDeletion()')
    page.locator('#marks .mark[data-pin-id="delete_me"]').click()
    assert page.locator('#quickDelete').is_visible()
    page.locator('#quickDelete').click()
    page.wait_for_function('syncUI.rows().length===1')
    deleted_row=page.evaluate('syncUI.rows()[0]')
    assert deleted_row['action']=='pinDelete' and deleted_row['pinId']=='delete_me'
    assert deleted_row['version']==1
    assert page.locator('#marks .mark[data-pin-id="delete_me"]').count()==0
    assert not page.evaluate('serverPins.get("delete_me").deleted')
    assert page.evaluate('calls.length')==0
    page.evaluate('syncUI.background()');page.wait_for_timeout(150)
    assert page.evaluate('calls.length')==0
    page.locator('#syncNow').click();finished(page)
    operations=page.evaluate("calls.filter(x=>x.op==='pinDelete')")
    assert len(operations)==1 and operations[0]['operationId']==deleted_row['operationId']
    assert page.evaluate('syncUI.rows().length')==0
    assert page.evaluate('serverPins.get("delete_me").deleted')
    assert page.locator('#marks .mark[data-pin-id="delete_me"]').count()==0
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # A content-scope teardown can recover through the explicit sync action.
    # The catalog is reread and its chosen PDF restores the actual pin reader;
    # ordinary subsequent syncs preserve the already open PDF.
    page,errors=fresh(browser,390)
    page.evaluate('syncUI.stubPdf()')
    page.locator('#syncNow').click();finished(page)
    assert page.evaluate('syncUI.state().status')=='complete'
    assert page.evaluate('openedPdfs')==[]
    page.evaluate('syncUI.projectFailure()')
    scope=page.evaluate('syncUI.view()')
    assert scope['denied'] and not scope['hasPdf'] and scope['catalog']==[]
    assert 'drawings' not in scope['readerKinds'] and 'pins' not in scope['readerKinds']
    page.evaluate("""()=>{
      serverDrawings=[{id:'d1',name:'Bản vẽ vừa cập nhật',active:true,size:100},{id:'d2',name:'Bản vẽ mới',active:true,size:110}];
      serverPins.set('recovered_pin',{id:'recovered_pin',version:1,page:1,x:.4,y:.5,description:'Dữ liệu nhận sau khôi phục',state:'open',createdAt:new Date().toISOString()});
      calls=[];trace=[];reads=[];
    }""")
    page.locator('#syncNow').click();finished(page)
    assert page.evaluate('syncUI.state().status')=='complete',page.evaluate('syncUI.state()')
    scope=page.evaluate('syncUI.view()')
    assert not scope['denied'] and scope['hasPdf']
    assert scope['catalog']==[{'id':'d1','name':'Bản vẽ vừa cập nhật'},{'id':'d2','name':'Bản vẽ mới'}]
    assert scope['marks']==['recovered_pin']
    assert scope['readerKinds'].count('drawings')==1 and scope['readerKinds'].count('pins')==1
    assert page.evaluate('openedPdfs')==['d1'],page.evaluate('openedPdfs')
    trace=page.evaluate('trace')
    assert trace.index('api:projectAccess') < trace.index('read:sitecamV8Projects/p1/drawings') < trace.index('openPdf:d1')
    assert 'read:sitecamV8Projects/p1/drawings/d1/pins' in trace
    page.locator('#syncNow').click();finished(page)
    assert page.evaluate('syncUI.state().status')=='complete'
    assert page.evaluate('openedPdfs')==['d1'],page.evaluate('openedPdfs')
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # A pin response for the prior page cannot overwrite the new page or stamp
    # completion after navigation changes the scope midway through a sync.
    page,errors=fresh(browser,390)
    page.evaluate('syncUI.stubPdf()')
    page.locator('#syncNow').click();finished(page)
    last_success=page.evaluate('syncUI.lastSuccess()')
    assert last_success is not None
    page.evaluate("""()=>{
      serverPins.set('old_page_pin',{id:'old_page_pin',version:1,page:1,x:.3,y:.5,description:'Trang trước',state:'open',createdAt:new Date().toISOString()});
      serverPins.set('new_page_pin',{id:'new_page_pin',version:1,page:2,x:.6,y:.5,description:'Trang sau',state:'open',createdAt:new Date().toISOString()});
      holdReadPath='sitecamV8Projects/p1/drawings/d1/pins';releaseRead=null;
    }""")
    page.locator('#syncNow').click()
    page.wait_for_function('typeof releaseRead==="function"')
    page.locator('#next').click()
    page.wait_for_function('syncUI.view().page===2 && syncUI.view().marks.includes("new_page_pin")')
    page.evaluate('releaseRead()');finished(page)
    state=page.evaluate('syncUI.state()')
    assert state['status']=='partial' and state['refresh']['scopeChanged'],state
    assert page.evaluate('syncUI.lastSuccess()')==last_success
    assert page.evaluate('syncUI.view().marks')==['new_page_pin']
    assert 'trang đang xem đã thay đổi' in page.locator('#manualSyncStatus').inner_text()
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # Camera output enters the real photo-only Save handler. Its reopened note
    # creates a dependent operation, which must wait for the photo acknowledgement.
    page,errors=fresh(browser,390)
    page.evaluate('syncUI.photoFirst()')
    assert page.locator('#mgEngineer').input_value()=='Kỹ sư thử nghiệm'
    page.locator('#save').click()
    page.wait_for_function('syncUI.rows().length===1 && !document.getElementById("save").disabled')
    photo_row=page.evaluate('syncUI.rows()[0]')
    assert photo_row['photoOnly'] and photo_row['version']==0 and photo_row['description']==''
    assert photo_row['management']['engineer']=='Kỹ sư thử nghiệm'
    assert page.locator('#mgEngineer').input_value()=='Kỹ sư thử nghiệm'
    assert photo_row['before'].startswith('data:image/jpeg;base64,')
    assert page.evaluate('async()=>{const image=new Image();image.src=syncUI.rows()[0].before;await image.decode();return image.naturalWidth===2&&image.naturalHeight===2;}')
    page.locator('#description').fill('Ghi chú bổ sung sau ảnh')
    page.locator('.classic-note-types button[data-type="quality"]').click()
    page.locator('#save').click()
    page.wait_for_function('syncUI.rows().length===2 && document.getElementById("editor").hidden')
    note_row=page.evaluate('syncUI.rows()[1]')
    assert note_row['pinId']==photo_row['pinId'] and note_row['version']==1
    assert note_row['afterOperationId']==photo_row['operationId']
    assert note_row['description']=='Ghi chú bổ sung sau ảnh' and not note_row['before']
    assert note_row['management']['engineer']=='Kỹ sư thử nghiệm'
    page.evaluate('syncUI.background()');page.wait_for_timeout(150)
    assert page.evaluate('calls.length')==0
    page.evaluate('window.holdSave=true')
    page.locator('#syncNow').click()
    page.wait_for_function('typeof window.releaseSave==="function"')
    assert page.evaluate("calls.filter(x=>x.op==='save').map(x=>x.operationId)")==[photo_row['operationId']]
    assert page.evaluate('syncUI.rows().length')==2
    page.evaluate('window.holdSave=false;window.releaseSave()');finished(page)
    operations=page.evaluate("calls.filter(x=>x.op==='save')")
    assert [x['operationId'] for x in operations]==[photo_row['operationId'],note_row['operationId']]
    assert [x['version'] for x in operations]==[0,1]
    assert page.evaluate('syncUI.rows().length')==0
    assert page.evaluate('serverPins.get("photo_first").hasBefore')
    assert page.evaluate('serverPins.get("photo_first").description')=='Ghi chú bổ sung sau ảnh'
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # Managers choose from the current project's assignment directory.
    for role,width in (('manager',320),('supervisor',390),('company',1280)):
        page,errors=fresh(browser,width)
        page.evaluate('role=>syncUI.photoFirst(role)',role)
        assert page.locator('#mgEngineer').input_value()==''
        page.locator('#save').click()
        page.wait_for_function('syncUI.rows().length===1 && !document.getElementById("save").disabled')
        assert not page.evaluate('syncUI.rows()[0].management?.engineer')
        choice=page.locator('#mgEngineerPick')
        assert choice.is_visible()
        assert choice.locator('option').all_text_contents()==['Chọn từ danh mục','Kỹ sư thử nghiệm','Vũ Minh Anh']
        boxes=page.evaluate("""()=>[...document.querySelectorAll('.classic-note-type-buttons button, #classicSeverity')]
            .map(el=>el.getBoundingClientRect().toJSON())""")
        assert len(boxes)==3 and all(box['height']>=36 for box in boxes),(width,boxes)
        assert all(abs(box['top']-boxes[2]['top'])<2 and box['right']<=boxes[2]['left'] for box in boxes[:2]),(width,boxes)
        if width==320:
            page.set_viewport_size({'width':320,'height':310})
            page.wait_for_function("() => {const r=document.getElementById('save').getBoundingClientRect();return r.height>0 && r.top>=0 && r.bottom<=310;}")
        choice.select_option(label='Vũ Minh Anh')
        assert page.locator('#mgEngineer').input_value()=='Vũ Minh Anh'
        page.locator('#description').fill('Kiểm tra hiện trường')
        page.locator('.classic-note-types button[data-type="safety"]').click()
        page.locator('#classicSeverity').fill('C')
        page.locator('#save').click()
        page.wait_for_function('syncUI.rows().length===2 && document.getElementById("editor").hidden')
        saved=page.evaluate('syncUI.rows()[1].management')
        assert (saved['engineer'],saved['issueType'],saved['severity'])==('Vũ Minh Anh','safety','high'),saved
        assert not errors,errors
        page.evaluate('syncUI.stop()');page.close()

    page,errors=fresh(browser,390)
    page.evaluate("syncUI.photoFirst('engineer','Kỹ sư đã chọn')")
    assert page.locator('#mgEngineer').input_value()=='Kỹ sư đã chọn'
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # A conflict does not prevent other queued work from uploading, and it is
    # never discarded or retried by connectivity events after manual sync ends.
    page,errors=fresh(browser,390)
    last_success=page.locator('#syncLastTime').inner_text()
    page.evaluate("syncUI.seed(7);window.failSave='stale_version';window.failPin='queued_1'")
    page.locator('#syncNow').click();finished(page)
    rows=page.evaluate('syncUI.rows()')
    assert len(rows)==1 and rows[0].get('conflict'),rows
    assert page.evaluate("calls.filter(x=>x.op==='save').length")==7
    assert page.evaluate('syncUI.state().status')=='partial'
    assert page.locator('#syncPending').inner_text()=='1'
    assert page.locator('#syncLastTime').inner_text()==last_success
    page.evaluate('syncUI.background()');page.wait_for_timeout(200)
    assert page.evaluate("calls.filter(x=>x.op==='save').length")==7
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # Upload completion alone cannot report a complete synchronization when the
    # following content refresh fails.
    page,errors=fresh(browser,390)
    last_success=page.locator('#syncLastTime').inner_text()
    page.evaluate("syncUI.seed(1);window.failReadPath='sitecamV8Projects/p1/drawings'")
    page.locator('#syncNow').click();finished(page)
    assert len(page.evaluate('syncUI.rows()'))==0
    assert page.evaluate('syncUI.state().status')=='partial'
    assert page.locator('#syncLastTime').inner_text()==last_success
    assert 'Chưa nhận' in page.locator('#manualSyncStatus').inner_text()
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # Automatic mode is an explicit choice; switching back detaches content
    # listeners and leaves future edits queued even after online/visibility events.
    page,errors=fresh(browser,390)
    page.evaluate('syncUI.seed(1)')
    assert not page.locator('#syncAuto').is_checked()
    page.locator('#syncAuto').check()
    page.wait_for_function('syncUI.rows().length===0')
    assert page.evaluate('syncUI.mode()')=='auto'
    assert page.locator('#syncMode').input_value()=='auto'
    assert page.evaluate('syncUI.contentListeners().length')>=3
    assert page.evaluate('syncUI.autoPrepare()')
    page.locator('#syncAuto').uncheck()
    assert page.locator('#syncMode').input_value()=='manual'
    assert page.evaluate('syncUI.contentListeners()')==[]
    assert not page.evaluate('syncUI.autoPrepare()')
    calls_before=page.evaluate("calls.filter(x=>x.op==='save').length")
    page.evaluate('syncUI.seed(2);syncUI.background()');page.wait_for_timeout(200)
    assert page.evaluate("calls.filter(x=>x.op==='save').length")==calls_before
    assert len(page.evaluate('syncUI.rows()'))==2
    assert not errors,errors
    page.evaluate('syncUI.stop()');page.close()

    # A late acknowledgement after leaving the session cannot consume the old
    # account's queued item or start refreshing the next session's content.
    page,errors=fresh(browser,390)
    page.evaluate('syncUI.seed(1);window.holdSave=true')
    page.locator('#syncNow').click()
    page.wait_for_function('typeof window.releaseSave==="function"')
    page.evaluate('syncUI.leave();window.holdSave=false;window.releaseSave()')
    page.wait_for_timeout(200)
    assert len(page.evaluate("syncUI.rowsFor('sync_device_1')"))==1
    assert page.evaluate('reads.length')==0
    assert not errors,errors
    page.close()

    print('PASS V10.3.22 manual sync UI at 320 / 390 / 1280 px: local save/delete, photo-first dependency, no background transfer, explicit upload then refresh, duplicate click guard, retained failures/conflicts, scope recovery, navigation race, opt-in automatic mode, session cancellation and responsive layout.')
    browser.close()
