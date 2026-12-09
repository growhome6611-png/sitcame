from pathlib import Path
from playwright.sync_api import sync_playwright
from bs4 import BeautifulSoup
root=Path(__file__).resolve().parent
# Real app module except startup: inject a local test session, not live Firebase.
source=(root/'internal.js').read_text().replace('export function startSiteCam','function startSiteCam').replace('\nboot();','\n/* startup disabled in local test */')
source+='''\nwindow.saveTest={start(id='p1',version=1){session={uid:'test-user',role:'member'};user={getIdToken:()=>Promise.resolve('test-token')};project='project';drawing='drawing';page=1;pdf={numPages:1};lastAccess={uid:session.uid,p:project,at:Date.now()};$('body').hidden=false;edit({id,version,x:.5,y:.5,page:1,state:'open',description:version?'old note':'',createdAt:'2026-12-09T00:00:00Z'});classicNote.mount(draft);},rows:()=>Offline.list('test-user'),busy:()=>saveBusy,renderBlocked(){renderQueue=()=>{throw Error('simulated render failure')};},state:()=>({pending:pendingRows.length,draft:!!draft}),addPhoto(blob){selectedPhotos.before=blob},flush:()=>flush(),attempt:()=>saveAttempt?.item?.operationId};'''
import re
# Isolated Chromium DOM test with a deterministic in-memory IndexedDB adapter.
# Actual browser navigation is disabled in this test environment.
mock=r"""
const mem=new Map();let failStorage=false;Object.defineProperty(window,'localStorage',{value:{get length(){return mem.size},key:i=>[...mem.keys()][i]??null,getItem:k=>mem.get(k)??null,setItem:(k,v)=>{if(failStorage)throw Error('storage unavailable');mem.set(k,String(v))},removeItem:k=>mem.delete(k)}});
let counter=0;if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> 'test-operation-'+(++counter)});
let networkCalls=[],networkReplies=[];window.fetch=(...args)=>{networkCalls.push(args);return new Promise(resolve=>networkReplies.push(resolve))};
class MockDatabase {constructor(){this.data=new Map();this.objectStoreNames={contains:()=>true}}close(){}transaction(store,mode){const db=this;let pending,owner,aborted=false;const tx={error:null,abort(){aborted=true;clearTimeout(pending);queueMicrotask(()=>tx.onabort?.())},objectStore(){return {get(k){owner=k;const req={};pending=setTimeout(()=>{if(aborted)return;req.result=structuredClone(db.data.get(k));req.onsuccess?.();if(!aborted)pending=setTimeout(()=>{if(!aborted){if(mode==='readwrite'&&tx.next!==undefined)db.data.set(owner,structuredClone(tx.next));tx.oncomplete?.()}},0)},0);return req;},put(rows){tx.next=rows}}}};return tx;}}
const database=new MockDatabase();Object.defineProperty(window,'indexedDB',{value:{open(){const req={result:database};return req}}});Object.defineProperty(window,'IDBDatabase',{value:MockDatabase});
Object.defineProperty(navigator,'locks',{value:null});
"""
modules=[('Mg','internal_management.mjs',''),('Assignment','internal_assignment.mjs','const {fold,dayVN,current}=window.Mg;'),('Offline','internal_offline.js','const {normalize}=window.Mg;'),('PinStyle','internal_pin_style.mjs','const {current,dayVN}=window.Mg;'),('Classic','internal_classic_note.mjs',''),('ApiResponse','internal_api_response.mjs',''),('Push','internal_push_client.js',''),('Notifications','internal_notifications.js',''),('Bridge','company_bridge.js','')]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);ctx=b.new_context(viewport={'width':393,'height':780},is_mobile=True,has_touch=True)
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
    for script in soup.find_all('script'):script.decompose()
    for link in soup.find_all('link'):link.decompose()
    page.set_content(str(soup));page.add_script_tag(content=mock)
    for name,file,imports in modules:
        src=(root/file).read_text();names=re.findall(r'export (?:async )?(?:function|const|let) (\w+)',src);src=re.sub(r'^import .*?;\s*$', '',src,flags=re.M);src=re.sub(r'\bexport (?=(?:async )?function|const |let )','',src)
        page.add_script_tag(content='(()=>{'+imports+src+';window.'+name+'={'+','.join(names)+'};})();')
    for f in ['company_portal.css','internal_mobile.css']:page.add_style_tag(path=str(root/f))
    source=re.sub(r'^import .*?;\s*$', '',source,flags=re.M)
    source='const {normalizeStyle,drawPin}=PinStyle,{createClassicNote}=Classic,{readApiResponse,startupMessage}=ApiResponse,{mountNotifications,LIMIT:NOTICE_LIMIT}=Notifications,{thumbnail}=Bridge;'+source
    page.add_script_tag(content=source);page.wait_for_function('!!window.saveTest',timeout=5000)
    page.evaluate("""()=>{saveTest.start('p1',1);closeEditor();marks=[
      {id:'a',version:1,page:1,x:.3,y:.3,createdAt:'2026-12-01',description:'A',state:'open',createdById:'test-user',management:{contractor:'Tổ A'}},
      {id:'aa',version:1,page:1,x:.6,y:.6,createdAt:'2026-12-02',description:'AA',state:'open',management:{contractor:'Tổ AA'}},
      {id:'empty',version:1,page:1,x:.5,y:.5,createdAt:'2026-12-03',description:'Blank',state:'open'},
      {id:'deleted',version:1,page:1,x:.1,y:.1,createdAt:'2026-12-03',description:'deleted',state:'open',deleted:true,management:{contractor:'Tổ A'}}];
      pendingRows=[{pinId:'local',projectId:'project',drawingId:'drawing',page:1,x:.2,y:.2,description:'local',state:'open',management:{contractor:'Tổ A'},queuedAt:'2026-12-04',operationId:'localop',version:0}];renderMarks();}""")
    assert page.locator('#quickClose').count()==0
    assert page.locator('#contractorFilterToggle').is_visible()
    page.locator('#contractorFilterToggle').click()
    assert page.locator('#mapContractor').is_visible()
    page.locator('#mapContractor').select_option(label='Tổ A')
    assert sorted(page.locator('#marks .mark').evaluate_all('(els)=>els.map(x=>x.dataset.pinId)'))==['a','local']
    assert page.locator('#count').inner_text().startswith('2/4')
    page.locator('#mapContractor').select_option('unassigned')
    assert page.locator('#marks .mark').evaluate_all('(els)=>els.map(x=>x.dataset.pinId)')==['empty']
    page.locator('#clearPinFilter').click()
    assert page.locator('#marks .mark').count()==4
    page.evaluate("""()=>{quickPin=marks[0];$('quickPin').hidden=false;document.querySelector('#page').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));}""")
    assert page.locator('#quickPin').is_hidden()
    # Report uses only confirmed rows, exact matches, combined filters and 30 limit.
    page.evaluate("""()=>{reportRows=marks.filter(p=>!p.deleted).map((pin,i)=>({pin:{...pin,reportNo:i+1},checked:false,translation:''}));contractorOptions($('reportContractor'),reportRows.map(r=>r.pin));$('reportPanel').hidden=false;displayReportRows();}""")
    page.locator('#reportContractor').select_option(label='Tổ A')
    assert page.locator('#reportRows .reportRow').count()==1
    assert page.evaluate('reportRows.filter(r=>r.checked).map(r=>r.pin.id)')==['a']
    page.locator('#reportContractor').select_option(label='Tổ AA')
    assert page.evaluate('reportRows.filter(r=>r.checked).map(r=>r.pin.id)')==['aa']
    page.locator('#reportFilter').select_option('closed')
    assert page.locator('#reportPDF').is_disabled()
    page.locator('#reportFilter').select_option('all')
    assert page.evaluate('reportRows.filter(r=>r.checked).map(r=>r.pin.id)')==['aa']
    page.evaluate("""()=>{reportRows=Array.from({length:35},(_,i)=>({pin:{...marks[0],id:'t'+i,reportNo:i+1},checked:false,translation:''}));contractorOptions($('reportContractor'),reportRows.map(r=>r.pin));}""")
    page.locator('#reportContractor').select_option(label='Tổ A')
    assert page.evaluate('reportRows.filter(r=>r.checked).length')==30
    assert not errors,errors
    b.close()
print('PASS V9.0.5: exact contractor filtering incl local pending, reset, close by outside tap, report selection and limit')
