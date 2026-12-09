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
const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});
let counter=0;if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> 'test-operation-'+(++counter)});
let networkCalls=[];window.fetch=(...args)=>{networkCalls.push(args);return new Promise(()=>{})};
class MockDatabase {constructor(){this.data=new Map();this.objectStoreNames={contains:()=>true}}close(){}transaction(store,mode){const db=this;let pending,owner,aborted=false;const tx={error:null,abort(){aborted=true;clearTimeout(pending);queueMicrotask(()=>tx.onabort?.())},objectStore(){return {get(k){owner=k;const req={};pending=setTimeout(()=>{if(aborted)return;req.result=structuredClone(db.data.get(k));req.onsuccess?.();if(!aborted)pending=setTimeout(()=>{if(!aborted){if(mode==='readwrite'&&tx.next!==undefined)db.data.set(owner,structuredClone(tx.next));tx.oncomplete?.()}},0)},0);return req;},put(rows){tx.next=rows}}}};return tx;}}
const database=new MockDatabase();Object.defineProperty(window,'indexedDB',{value:{open(){const req={result:database};setTimeout(()=>req.onsuccess?.(),0);return req}}});Object.defineProperty(window,'IDBDatabase',{value:MockDatabase});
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
    page.evaluate("saveTest.start('p1',1)");page.locator('#description').fill('New note');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && document.getElementById("editor").hidden',timeout=3000)
    rows=page.evaluate('saveTest.rows()');assert len(rows)==1 and rows[0]['description']=='New note',rows
    page.wait_for_timeout(300);assert page.evaluate('networkCalls.length')==1
    # Another note can be saved while first API request is still pending.
    page.evaluate("saveTest.start('p2',0)");page.locator('[data-type=quality]').click();page.locator('#description').fill('Second note');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && document.getElementById("editor").hidden',timeout=3000);assert len(page.evaluate('saveTest.rows()'))==2
    # Simulated error reading store while attempting a save. No false success.
    page.evaluate("()=>{saveTest.start('p3',0); window.originalTxn=IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction=function(){throw Error('simulated storage failure')};}")
    page.locator('[data-type=safety]').click();page.locator('#description').fill('Keep this note');page.locator('#save').click();page.wait_for_function('!saveTest.busy()');assert page.locator('#editor').is_visible();assert page.locator('#save').is_enabled();assert page.locator('#description').input_value()=='Keep this note';assert 'simulated storage failure' in page.locator('#saveFeedback').inner_text()
    op=page.evaluate('saveTest.attempt()');page.evaluate('()=>{IDBDatabase.prototype.transaction=window.originalTxn;}');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && document.getElementById("editor").hidden',timeout=3000);rows=page.evaluate('saveTest.rows()');assert len(rows)==3;assert next(r for r in rows if r['pinId']=='p3')['operationId']==op
    # Rendering failure after commit must not keep the editor locked.
    page.evaluate("saveTest.renderBlocked();saveTest.start('p4',0)");page.locator('[data-type=quality]').click();page.locator('#description').fill('Render failure');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && document.getElementById("editor").hidden',timeout=3000);assert len(page.evaluate('saveTest.rows()'))==4
    # Real timeout test: prevent the transaction from completing via a dummy store request.
    page.evaluate("""()=>{saveTest.start('p5',0); window.realTxn=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){return {objectStore:()=>({get:()=>({})}),abort(){this.onabort?.();}};};}""")
    page.locator('[data-type=safety]').click();page.locator('#description').fill('Timeout note');page.locator('#save').click();page.wait_for_function('!saveTest.busy()',timeout=12000);assert page.locator('#editor').is_visible();assert page.locator('#save').is_enabled();assert 'quá lâu' in page.locator('#saveFeedback').inner_text();assert page.locator('#description').input_value()=='Timeout note';page.evaluate('()=>{IDBDatabase.prototype.transaction=window.realTxn;}');assert len(page.evaluate('saveTest.rows()'))==4
    assert not errors,errors
    b.close()
print('PASS RC8.5 actual editor: local commit closes before API, second save, storage failure, same operation retry, render failure, timeout unlock')
