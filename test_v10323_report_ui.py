"""Real report-panel handlers, local outbox/IndexedDB and actual PDF/image output.

Synthetic authorized sessions only. All requests are routed to checkout assets.
Requires Python Playwright/PyMuPDF; set CHROMIUM_PATH for a local browser binary.
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import ast
import mimetypes
import os
import re
import tempfile

import fitz
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent
HTML=re.sub(r'<script\b[^>]*>.*?</script\s*>',lambda m:'' if "import('/internal.js" in m.group() else m.group(),(ROOT/'internal.html').read_text(),flags=re.S|re.I)
# Reuse only the literal local fixture. Importing the older test would run its suite.
source=ast.parse((ROOT/'test_v10322_sync_ui.py').read_text())
SYNC_HOOK=next(ast.literal_eval(n.value) for n in source.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='HOOK' for t in n.targets))
HOOK=SYNC_HOOK+r'''
const reportTestFillText=CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText=function(...args){if(window.reportTexts)window.reportTexts.push(String(args[0]));return reportTestFillText.apply(this,args);};
window.reportUI={
 async setup({owner='report_user_a',name='Nguyễn Minh An',online=false,company=false,coldName=false}={}){
  await syncUI.setup('manual');syncUI.stop();closeReport();epoch++;
  session={uid:owner,role:'member',multiProjectPilot:false,...(company?{companyIdentity:true,company:{name,title:'Phó phòng'}}:{})};
  user={uid:owner,isAnonymous:true,getIdToken:async()=> 'fixture-token'};auth={currentUser:user};
  joinedRows=[{id:'p1',name:'Dự án thử nghiệm',projectRole:'manager',...(coldName?{}:{memberName:name})}];
  project='p1';drawing='d1';page=1;loadEpoch++;renderBusy=false;coldOfflineGrant=null;lastAccess={uid:owner,p:project,at:Date.now()};deniedProjects.clear();
  catalog=[{id:'d1',name:'Mặt bằng A',active:true}];marks=[];pendingRows=[];verifiedPages.clear();verifiedPages.add(JSON.stringify([project,drawing,1]));clearOfflinePinPages();localMedia.clear();
  sharedDirectory={contractors:['Tổ A','Tổ B'],engineers:[name]};
  pdf={numPages:70,destroy:async()=>{},getPage:async n=>{
   window.planPages.push(n);if(window.holdPlan){window.planStarted=true;await new Promise(resolve=>window.releasePlan=resolve);window.holdPlan=false;}
   return {getViewport:({scale})=>({width:600*scale,height:420*scale}),render:({canvasContext:g,viewport:v})=>{g.fillStyle='#fff';g.fillRect(0,0,v.width,v.height);g.strokeStyle='#333';g.strokeRect(20,20,v.width-40,v.height-40);return {promise:Promise.resolve(),cancel(){}};}};
  }};
  options($('projects'),joinedRows,project,'Chọn công trình');options($('drawings'),catalog,drawing,'Chọn bản vẽ');
  await Offline.migrate(owner,queueKey());queueReady=true;syncPolicy.setMode(owner,'manual');
  Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>window.fixtureOnline});window.fixtureOnline=online;
  window.apiCalls=[];window.reads=[];window.planPages=[];window.reportTexts=[];window.remoteLegacyDetail=null;window.allowAccess=false;window.denyAccessAt=0;window.accessCalls=0;window.holdPlan=false;window.planStarted=false;window.releasePlan=null;
  F.getDocsFromServer=F.getDocs=F.getDocFromServer=F.getDoc=async r=>{window.reads.push(r.path);throw TypeError('Fixture network unavailable');};
  window.fetch=async(url,opts={})=>{
   const q=opts.body?JSON.parse(opts.body):{op:String(url)};window.apiCalls.push(q);
   if(q.op==='detail'&&window.remoteLegacyDetail&&q.pinId===window.remoteLegacyDetail.pin.id)return new Response(JSON.stringify(window.remoteLegacyDetail),{status:200});
   if(q.op==='projectAccess'&&window.allowAccess){window.accessCalls++;return new Response(JSON.stringify(window.denyAccessAt===window.accessCalls?{error:'project_forbidden'}:{project:{id:'p1',name:'Dự án thử nghiệm'}}),{status:window.denyAccessAt===window.accessCalls?403:200});}
   throw TypeError('Fixture network unavailable');
  };
  const image=document.createElement('canvas');image.width=90;image.height=120;const g=image.getContext('2d');g.fillStyle='#c72532';g.fillRect(0,0,45,120);g.fillStyle='#2356c7';g.fillRect(45,0,45,120);window.reportJpeg=image.toDataURL('image/jpeg',.85);
  $('body').hidden=false;$('stage').hidden=false;$('reportPanel').hidden=true;roleUI();
 },
 seedChain(){
  const base={projectId:project,drawingId:drawing,pinId:'local_photo',page:1,x:.3,y:.5,state:'open',createdById:session.uid,queuedAt:'2026-12-12T10:00:00Z',description:'',before:window.reportJpeg,after:'',photoOnly:true};
  Offline.add(session.uid,{...base,operationId:'photo_parent',version:0});
  Offline.add(session.uid,{...base,operationId:'note_child',afterOperationId:'photo_parent',version:1,queuedAt:'2026-12-12T10:01:00Z',photoOnly:false,before:'',description:'Ghi chú mới sau chụp',state:'progress',management:{issueType:'safety',severity:'high',contractor:'Tổ A',engineer:'Kỹ sư A',deadline:'2026-12-14'}});
  pendingRows=Offline.list(session.uid);queueStatus();
 },
 async seedExisting(){
  const base={version:3,page:1,x:.2,y:.4,state:'open',description:'Nội dung cũ',hasBefore:true,hasAfter:false,management:{issueType:'quality',severity:'medium',contractor:'Tổ B'}};
  const deleted={...base,id:'deleted_pin',createdAt:'2026-12-12T08:00:00Z'},edited={...base,id:'existing_pin',createdAt:'2026-12-12T09:00:00Z'};
  marks=[deleted,edited];const cache=await pinCache();
  await cache.save({uid:session.uid,projectId:project,drawingId:drawing,page:1,rows:marks,at:Date.now()});
  await cache.save({uid:session.uid,projectId:project,drawingId:drawing,page:61,rows:[{...base,id:'far_page_pin',page:61,version:1,description:'Dữ liệu trang 61',hasBefore:false,createdAt:'2026-12-12T09:00:00Z'}],at:Date.now()});
  await cache.save({uid:'another_user',projectId:project,drawingId:drawing,page:2,rows:[{...base,id:'private_other_user',page:2,version:1,description:'Không được lộ'}],at:Date.now()});
  const photos=await photoCache();await photos.save({uid:session.uid,projectId:project,drawingId:drawing,pinId:edited.id,version:3},{before:window.reportJpeg});
  const op=p=>({projectId:project,drawingId:drawing,pinId:p.id,version:p.version,page:p.page,x:p.x,y:p.y,state:p.state,queuedAt:'2026-12-12T10:30:00Z',description:p.description,before:'',after:''});
  Offline.add(session.uid,{...op(deleted),operationId:'delete_operation',action:'pinDelete'});
  Offline.add(session.uid,{...op(edited),operationId:'edit_operation',description:'Nội dung mới chưa gửi',state:'progress',management:{...base.management,contractor:'Tổ A'}});
  pendingRows=Offline.list(session.uid);
 },
 async seedLegacy({photos=true}={}){
  const pin={id:'legacy_pin',version:4,page:1,x:.45,y:.5,state:'open',description:'Ghi nhận từ dữ liệu nhập cũ',hasBefore:photos,hasAfter:false,legacyImported:true,createdAt:'2026-12-11T09:00:00Z'};
  const legacy={contractor:'Nhà thầu nhập cũ',deadline:'2026-12-31',engineer:'Kỹ sư nhập cũ',severity:'high',foundAt:'2026-12-11',repairDays:20,repeats:1};
  marks=[pin];const cache=await pinCache();await cache.save({uid:session.uid,projectId:project,drawingId:drawing,page:1,rows:[pin],at:Date.now()});
  const media=photos?{before:window.reportJpeg}:{};
  if(photos){const saved=await photoCache();await saved.save({uid:session.uid,projectId:project,drawingId:drawing,pinId:pin.id,version:pin.version},media);}
  window.remoteLegacyDetail={pin,media,legacy};
 },
 async holdListing(){
  const cache=await pinCache(),original=cache.loadDrawing;window.listStarted=false;
  cache.loadDrawing=async(...args)=>{const records=await original.apply(cache,args);window.listStarted=true;await new Promise(resolve=>window.releaseList=()=>{cache.loadDrawing=original;resolve();});return records;};
 },
 async queueBytes(){
  const prefix='sitecam_v9_fast_outbox:'+encodeURIComponent(session.uid)+':',archive='sitecam_v10322_outbox_archive:'+encodeURIComponent(session.uid),fast=[];
  for(let n=0;n<localStorage.length;n++){const key=localStorage.key(n);if(key.startsWith(prefix)||key===archive||key.startsWith(archive+':'))fast.push([key,localStorage.getItem(key)]);}
  fast.sort((a,b)=>a[0].localeCompare(b[0]));
  const stored=await new Promise((resolve,reject)=>{const r=indexedDB.open('sitecam_v8_outbox',1);r.onsuccess=()=>{const db=r.result,t=db.transaction('outbox','readonly'),q=t.objectStore('outbox').get(session.uid);q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);t.oncomplete=()=>db.close();};r.onerror=()=>reject(r.error);});
  return JSON.stringify({fast,stored,rows:Offline.list(session.uid)});
 },
 rows(){return reportRows.map(r=>({id:r.pin.id,description:r.pin.description,version:r.pin.version,reportNo:r.pin.reportNo,page:r.pin.page,pending:r.pin.pending,error:r.error,checked:r.checked}));},
 busy(){return reportBusy;},open(){openReport('pdf');},close(){closeReport();},
 revoke(){projectError(Error('project_forbidden'));},expire(){lastAccess.at=Date.now()-9*3600000;},
 online(v){window.fixtureOnline=v;},stop(){syncUI.stop();},
 setName(name){joinedRows[0].memberName=name;roleUI();}
};
'''


def route_local(route):
    parsed=urlparse(route.request.url)
    assert parsed.netloc=='sitecam.test' and route.request.method=='GET',route.request.url
    path=unquote(parsed.path)
    if path=='/test.html':route.fulfill(body=HTML,content_type='text/html');return
    candidate=(ROOT/path.lstrip('/')).resolve()
    if not candidate.is_relative_to(ROOT) or not candidate.is_file():route.fulfill(status=404,body='Unavailable test asset');return
    mime='text/javascript' if candidate.suffix in ('.js','.mjs') else mimetypes.guess_type(str(candidate))[0] or 'application/octet-stream'
    content=candidate.read_text()+'\n'+HOOK if path=='/internal.js' else candidate.read_bytes()
    route.fulfill(body=content,content_type=mime)


def fresh(browser,width=390,setup=None):
    page=browser.new_page(viewport={'width':width,'height':850},is_mobile=width<500,has_touch=width<500,accept_downloads=True)
    page.route('**/*',route_local);page.on('dialog',lambda d:d.accept())
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('https://sitecam.test/test.html');page.evaluate("()=>import('/internal.js')")
    page.evaluate('opts=>reportUI.setup(opts)',setup or {})
    return page,errors


def loaded(page):
    page.wait_for_function('!reportUI.busy()')


def open_report(page):
    page.evaluate('reportUI.open()');loaded(page)


def export_report(page,fmt='PDF'):
    page.locator('#report'+fmt).click();loaded(page)
    assert page.locator('#reportPanel #reportDownload').is_visible(),page.locator('#reportPanel #reportStatus').inner_text()


def no_network(page):
    assert page.evaluate('apiCalls')==[],page.evaluate('apiCalls')
    assert page.evaluate('reads')==[],page.evaluate('reads')


def finish(page,errors):
    assert not errors,errors
    page.evaluate('reportUI.stop()');page.close()


with tempfile.TemporaryDirectory(prefix='sitecam-report-ui-') as temp,sync_playwright() as pw:
    launch={'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):launch['executable_path']=os.environ['CHROMIUM_PATH']
    browser=pw.chromium.launch(**launch)
    # Unsynced photo+dependent note work without a server, at phone and desktop widths.
    for width in (320,390,1280):
        page,errors=fresh(browser,width)
        page.evaluate('reportUI.seedChain()');before=page.evaluate('reportUI.queueBytes()')
        open_report(page)
        assert page.locator('#reportAuthor').input_value()=='Nguyễn Minh An'
        rows=page.evaluate('reportUI.rows()')
        assert len(rows)==1 and rows[0]['description']=='Ghi chú mới sau chụp' and rows[0]['checked'],rows
        assert page.locator('#warningToggle').is_disabled()
        assert not page.locator('#reportPDF').is_disabled()
        page.select_option('#reportLayout','landscape');export_report(page)
        with page.expect_download() as downloaded:page.locator('#reportPanel #reportDownload').click()
        path=Path(temp)/f'report_{width}.pdf';downloaded.value.save_as(path)
        with fitz.open(path) as pdf:
            assert len(pdf)==1 and pdf.metadata['author']=='Nguyễn Minh An'
            assert 'chưa đồng bộ' in pdf.metadata['subject']
        if width==320:
            page.evaluate("""()=>{
              window.sharedReport=null;
              Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files.length===1});
              Object.defineProperty(navigator,'share',{configurable:true,value:async({files:[file]})=>{
                window.sharedReport={name:file.name,type:file.type,header:await file.slice(0,4).text()};
              }});
            }""")
            page.locator('#reportShare').click();page.wait_for_function('window.sharedReport!==null')
            info=page.evaluate('sharedReport')
            assert info['name']==downloaded.value.suggested_filename and info['type']=='application/pdf' and info['header']=='%PDF',info
            page.evaluate("Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false})")
            with page.expect_download() as fallback:page.locator('#reportShare').click()
            assert fallback.value.suggested_filename==info['name']
        assert page.evaluate('reportUI.queueBytes()')==before
        no_network(page)
        assert page.locator('#reportPanel').evaluate('n=>n.scrollWidth<=n.clientWidth+1')
        finish(page,errors)

    # All presentation choices survive close/reopen and an actual page reload.
    page,errors=fresh(browser,setup={'online':True});page.evaluate('reportUI.seedChain()');before=page.evaluate('reportUI.queueBytes()');open_report(page)
    page.select_option('#reportLayout','landscape');page.select_option('#reportQuality','print')
    page.select_option('#reportSort','contractor');page.select_option('#reportScope','page');loaded(page)
    page.select_option('#reportIssueType','safety');page.select_option('#reportFilter','progress');page.select_option('#reportContractor',label='Tổ A');page.locator('#reportStats').uncheck()
    saved={key:page.locator('#'+key).input_value() for key in ('reportLayout','reportQuality','reportSort','reportScope','reportIssueType','reportFilter','reportContractor')}
    page.locator('#reportAuthor').fill('Tên nhập riêng một lần');page.locator('#reportClose').click();open_report(page)
    assert page.locator('#reportAuthor').input_value()=='Nguyễn Minh An'
    assert all(page.locator('#'+key).input_value()==value for key,value in saved.items())
    assert not page.locator('#reportStats').is_checked()
    page.reload();page.evaluate("()=>import('/internal.js')");page.evaluate("reportUI.setup({online:true,coldName:true})");open_report(page)
    assert page.locator('#reportAuthor').input_value()=='Nguyễn Minh An'
    assert all(page.locator('#'+key).input_value()==value for key,value in saved.items())
    assert not page.locator('#reportStats').is_checked()
    export_report(page,'PNG')
    assert page.evaluate('reportUI.queueBytes()')==before;no_network(page)
    page.evaluate("reportUI.setup({owner:'report_user_b',name:'Trần Minh Bình',online:true})");open_report(page)
    assert page.locator('#reportAuthor').input_value()=='Trần Minh Bình'
    assert page.locator('#reportLayout').input_value()=='classic' and page.locator('#reportQuality').input_value()=='fast'
    assert page.locator('#reportContractor').input_value()=='' and page.evaluate('reportUI.rows()')==[]
    page.evaluate("reportUI.setName('Trần Minh Bình mới')");assert page.locator('#reportAuthor').input_value()=='Trần Minh Bình mới'
    finish(page,errors)

    # Cached confirmed photos are inherited by pending edits; page 61 is not dropped.
    page,errors=fresh(browser);page.evaluate('reportUI.seedExisting()');before=page.evaluate('reportUI.queueBytes()');open_report(page)
    rows=page.evaluate('reportUI.rows()');assert {r['id'] for r in rows}=={'existing_pin','far_page_pin'},rows
    edited=next(r for r in rows if r['id']=='existing_pin');assert edited['description']=='Nội dung mới chưa gửi' and edited['reportNo']=='2' and edited['checked'] and not edited['error'],edited
    assert any(r['page']==61 for r in rows)
    page.select_option('#reportLayout','landscape');export_report(page)
    assert set(page.evaluate('planPages'))=={1,61}
    assert page.evaluate('reportUI.queueBytes()')==before;no_network(page);finish(page,errors)

    # The registered name may arrive while the report is reading IndexedDB.
    page,errors=fresh(browser);page.evaluate('reportUI.seedChain()');page.evaluate('reportUI.holdListing()')
    page.evaluate('reportUI.open()');page.wait_for_function('window.listStarted')
    page.evaluate("reportUI.setName('Nguyễn Minh An cập nhật')");page.evaluate('window.releaseList()');loaded(page)
    assert page.locator('#reportAuthor').input_value()=='Nguyễn Minh An cập nhật'
    page.select_option('#reportLayout','landscape');export_report(page,'PNG')
    page.evaluate("reportUI.setName('Nguyễn Minh An tên mới')")
    assert page.locator('#reportAuthor').input_value()=='Nguyễn Minh An tên mới'
    assert page.locator('#reportPanel #reportDownload').is_hidden() and not page.locator('#reportPanel #reportDownload').get_attribute('href')
    assert page.locator('#reportShare').is_hidden()
    no_network(page);finish(page,errors)

    # Imported fields live in detail metadata. Existing JPEGs must not skip that
    # read; exact-version metadata is then usable on a fresh offline page load.
    for photos in (True,False):
        page,errors=fresh(browser,setup={'online':True});page.evaluate('opts=>reportUI.seedLegacy(opts)',{'photos':photos})
        before=page.evaluate('reportUI.queueBytes()');open_report(page);page.select_option('#reportLayout','landscape');export_report(page)
        assert [q['op'] for q in page.evaluate('apiCalls')]==['detail'],page.evaluate('apiCalls')
        printed=page.evaluate("reportTexts.join(' ')")
        assert 'Nhà thầu nhập cũ' in printed and '31/12/2026' in printed,printed
        assert page.evaluate('reportUI.queueBytes()')==before
        page.reload();page.evaluate("()=>import('/internal.js')");page.evaluate('reportUI.setup({online:false})');open_report(page);export_report(page)
        printed=page.evaluate("reportTexts.join(' ')")
        assert 'Nhà thầu nhập cũ' in printed and '31/12/2026' in printed,printed
        assert page.evaluate('reportUI.queueBytes()')==before
        no_network(page);finish(page,errors)

    # Revocation and close cancel a report while a real plan render is pending.
    for action in ('revoke','close','expire'):
        page,errors=fresh(browser);page.evaluate('reportUI.seedChain()');before=page.evaluate('reportUI.queueBytes()');open_report(page)
        page.select_option('#reportLayout','landscape');page.evaluate('window.holdPlan=true');page.locator('#reportPDF').click();page.wait_for_function('window.planStarted')
        page.evaluate('action=>reportUI[action]()',action);page.evaluate('window.releasePlan()');page.wait_for_timeout(120)
        assert page.locator('#reportPanel #reportDownload').is_hidden() and not page.locator('#reportPanel #reportDownload').get_attribute('href')
        assert page.evaluate('reportUI.queueBytes()')==before;no_network(page);finish(page,errors)

    # Company identities retain online validation; a cached lastAccess is insufficient.
    page,errors=fresh(browser,setup={'company':True,'online':False});page.evaluate('reportUI.seedChain()');open_report(page)
    assert page.locator('#reportPDF').is_disabled() and 'Kết nối mạng' in page.locator('#reportPanel #reportStatus').inner_text();no_network(page)
    page.evaluate('reportUI.online(true);window.allowAccess=true');page.locator('#reportLoad').click();loaded(page)
    assert page.locator('#reportAuthor').input_value()=='Nguyễn Minh An' and page.evaluate('accessCalls')==1
    page.select_option('#reportLayout','landscape');page.evaluate('window.denyAccessAt=3');page.locator('#reportPDF').click()
    page.wait_for_function('accessCalls >= 3 && !reportUI.busy()')
    assert page.locator('#reportPanel #reportDownload').is_hidden() and not page.locator('#reportPanel #reportDownload').get_attribute('href')
    assert page.evaluate('accessCalls')==3 and all(q['op']=='projectAccess' for q in page.evaluate('apiCalls'))
    finish(page,errors);browser.close()
print('PASS: real local report UI/PDF/images, pending photo+note chains, network-free manual export, queue byte preservation, reload settings/account names, identity isolation, confirmed-photo inheritance, page 61, tombstones, cancellation/revocation/expiry, company online validation, pending official-notice guard, phone/desktop widths, late account names, imported detail metadata cached for offline.')
