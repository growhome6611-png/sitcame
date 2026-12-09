from pathlib import Path
from playwright.sync_api import sync_playwright
from bs4 import BeautifulSoup
root=Path(__file__).resolve().parent
# Real app module except startup: inject a local test session, not live Firebase.
source=(root/'internal.js').read_text().replace('export function startSiteCam','function startSiteCam').replace('\nboot();','\n/* startup disabled in local test */')
source+='''\nwindow.saveTest={surface(){session={uid:"test-user",role:"member"};project="project";drawing="drawing";page=1;$("body").hidden=false;$("viewer").hidden=false;clearTimeout(resizeTimer);pdf={numPages:5};baseSize={width:1000,height:700};lastRaster={};smoothView=true;zoom=1;layoutPaper(1);},zoom:()=>zoom,quick:()=>quickPin,start(id='p1',version=1){session={uid:'test-user',role:'member'};user={getIdToken:()=>Promise.resolve('test-token')};project='project';drawing='drawing';page=1;pdf={numPages:1};lastAccess={uid:session.uid,p:project,at:Date.now()};$('body').hidden=false;edit({id,version,x:.5,y:.5,page:1,state:'open',description:version?'old note':'',createdAt:'2026-12-09T00:00:00Z'});classicNote.mount(draft);},rows:()=>Offline.list('test-user'),busy:()=>saveBusy,renderBlocked(){renderQueue=()=>{throw Error('simulated render failure')};},state:()=>({pending:pendingRows.length,draft:!!draft}),addPhoto(blob){selectedPhotos.before=blob},flush:()=>flush(),attempt:()=>saveAttempt?.item?.operationId};'''
import re
# Isolated Chromium DOM test with a deterministic in-memory IndexedDB adapter.
# Actual browser navigation is disabled in this test environment.
mock=r"""

const mem=new Map();let failStorage=false;Object.defineProperty(window,'localStorage',{value:{get length(){return mem.size},key:i=>[...mem.keys()][i]??null,getItem:k=>mem.get(k)??null,setItem:(k,v)=>{if(failStorage)throw new DOMException('quota','QuotaExceededError');mem.set(k,String(v))},removeItem:k=>mem.delete(k)}});
let counter=0;if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> 'test-operation-'+(++counter)});
let networkCalls=[];window.fetch=(...args)=>{networkCalls.push(args);return new Promise(()=>{})};
class MockDatabase {constructor(){this.data=new Map();this.objectStoreNames={contains:()=>true}}close(){}transaction(store,mode){const db=this;let pending,owner,aborted=false;const tx={error:null,abort(){aborted=true;clearTimeout(pending);queueMicrotask(()=>tx.onabort?.())},objectStore(){return {get(k){owner=k;const req={};pending=setTimeout(()=>{if(aborted)return;req.result=structuredClone(db.data.get(k));req.onsuccess?.();if(!aborted)pending=setTimeout(()=>{if(!aborted){if(mode==='readwrite'&&tx.next!==undefined)db.data.set(owner,structuredClone(tx.next));tx.oncomplete?.()}},0)},0);return req;},put(rows){tx.next=rows}}}};return tx;}}
const database=new MockDatabase();Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(){const req={result:database};setTimeout(()=>req.onsuccess?.(),0);return req}}});Object.defineProperty(window,'IDBDatabase',{value:MockDatabase});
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
    # Test actual CSS on a mobile touch context and real pointer gestures through CDP.
    page.evaluate("saveTest.surface()")
    for id in ['minus','plus','newPin','fit']: assert not page.locator('#'+id).is_visible(),id
    for id in ['prev','page','next','smoothView','pinStyleToggle','full']: assert page.locator('#'+id).is_visible(),id
    cdp=ctx.new_cdp_session(page)
    r=page.locator('#canvas').bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2
    def touch(kind,points):
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':a,'y':b,'id':i} for i,a,b in points]})
    touch('touchStart',[(0,x-25,y),(1,x+25,y)])
    touch('touchMove',[(0,x-60,y),(1,x+60,y)])
    touch('touchEnd',[])
    assert page.evaluate('saveTest.zoom()')>1.5, page.evaluate('saveTest.zoom()')
    assert page.evaluate('saveTest.quick()') is None
    page.evaluate('saveTest.surface()')
    r=page.locator('#canvas').bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2
    touch('touchStart',[(0,x,y)]);page.wait_for_timeout(650);touch('touchEnd',[])
    assert page.locator('#quickPin').is_visible()
    assert page.evaluate('saveTest.quick().version')==0
    assert page.locator('#quickBefore').is_visible() and page.locator('#quickNote').is_visible()
    assert page.locator('#quickClose').count()==0
    page.locator('#page').dispatch_event('pointerdown')
    assert not page.locator('#quickPin').is_visible()
    page.screenshot(path='/mnt/data/rc88_toolbar_preview.png')
    page.set_viewport_size({'width':780,'height':393})
    for id in ['minus','plus','newPin','fit']: assert not page.locator('#'+id).is_visible(),id
    assert not errors,errors
    desk=b.new_page(viewport={'width':1024,'height':800});desk.set_content(str(soup))
    for f in ['company_portal.css','internal_mobile.css']:desk.add_style_tag(path=str(root/f))
    desk.evaluate("document.getElementById('body').hidden=false;document.getElementById('viewer').hidden=false")
    for id in ['minus','plus','newPin','fit','prev','page','next']:assert desk.locator('#'+id).is_visible(),id
    b.close()
print('PASS RC8.8: touch portrait and landscape toolbar, actual pinch and hold, desktop control visibility')
