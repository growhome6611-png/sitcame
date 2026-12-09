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
Object.defineProperty(navigator,'locks',{configurable:true,value:null});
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
    page.evaluate("""()=>{let busy=true;window.releaseOther=()=>{busy=false};Object.defineProperty(navigator,'locks',{configurable:true,value:{async request(name,options,fn){if(!options.ifAvailable)throw Error('expected nonblocking lock');return fn(busy?null:{name});}}});saveTest.start('p1',1);}""")
    page.locator('#description').fill('First note');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && !flushing && saveTest.rows().length===1',timeout=3000)
    assert page.evaluate('networkCalls.length')==0
    assert 'cửa sổ SiteCam' in page.locator('#notice').inner_text()
    page.evaluate("saveTest.start('p2',1)");page.locator('#description').fill('Second note');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && !flushing && saveTest.rows().length===2',timeout=3000)
    page.evaluate("releaseOther();void flush()");page.wait_for_function('networkCalls.length===1',timeout=3000)
    first=page.evaluate('JSON.parse(networkCalls[0][1].body).operationId')
    page.evaluate("networkReplies[0]({ok:false,status:503,text:async()=>JSON.stringify({error:'server_error'})})")
    page.wait_for_function('networkCalls.length===2',timeout=3000)
    assert page.evaluate('JSON.parse(networkCalls[1][1].body).pinId')=='p2'
    page.evaluate("""()=>{let x=JSON.parse(networkCalls[1][1].body);networkReplies[1]({ok:true,status:200,text:async()=>JSON.stringify({pin:{id:x.pinId,version:2,description:x.description,page:1,x:x.x,y:x.y,state:'open'}})});}""")
    page.wait_for_function('!flushing && saveTest.rows().length===1',timeout=3000)
    assert page.evaluate('saveTest.rows()[0].operationId')==first
    page.evaluate("retryOps.clear();void flush()");page.wait_for_function('networkCalls.length===3',timeout=3000)
    assert page.evaluate('JSON.parse(networkCalls[2][1].body).operationId')==first
    page.evaluate("""()=>{let x=JSON.parse(networkCalls[2][1].body);networkReplies[2]({ok:true,status:200,text:async()=>JSON.stringify({duplicate:true,pin:{id:x.pinId,version:2,description:x.description,page:1,x:x.x,y:x.y,state:'open'}})});}""")
    page.wait_for_function('!flushing && saveTest.rows().length===0',timeout=3000)
    assert not errors,errors
    b.close()
print('PASS V9.0.1: busy lock, local saves, independent item after 503, retry same operation ID, duplicate acknowledgement')
