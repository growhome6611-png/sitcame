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
    page.evaluate("""()=>{saveTest.start('p1',0);closeEditor();window.captureContext=null;openSharedPinCamera=c=>{captureContext=c;};quickPin={id:'p1',version:0,page:1,x:.5,y:.5,description:'',state:'open'};}""")
    page.evaluate("quickEdit('before')");assert page.evaluate('!!captureContext && document.getElementById("editor").hidden')
    page.evaluate("""async()=>{let c=document.createElement('canvas');c.width=96;c.height=96;c.getContext('2d').fillRect(0,0,96,96);const b=await new Promise(r=>c.toBlob(r,'image/jpeg'));captureContext.accept(b);}""")
    page.wait_for_function('!saveTest.busy() && !document.getElementById("editor").hidden && saveTest.state().pending===1',timeout=4000)
    rows=page.evaluate('saveTest.rows()');assert len(rows)==1 and rows[0]['photoOnly'] and not rows[0]['description'] and rows[0]['before'].startswith('data:image/jpeg;'),rows
    page.wait_for_timeout(300);assert page.evaluate('networkCalls.length')==1
    # Open note while photo creation is still awaiting server response.
    assert page.locator('#editor').is_visible();assert page.locator('#description').input_value()=='';assert page.locator('#classicSeverity').input_value()=='A';assert page.locator('#beforePreview').get_attribute('src').startswith('data:image/jpeg;')
    page.locator('[data-type=quality]').click();page.locator('#description').fill('Ghi chu sau khi chup');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && document.getElementById("editor").hidden && saveTest.state().pending===2',timeout=4000)
    rows=page.evaluate('saveTest.rows()');assert rows[1]['version']==1 and rows[1]['afterOperationId']==rows[0]['operationId'] and rows[1]['description']=='Ghi chu sau khi chup' and rows[1]['before']=='',rows
    assert page.evaluate('networkCalls.length')==1
    assert page.evaluate("(()=>{const p=Offline.visiblePins(marks,pendingRows,project,drawing,page)[0];return p.pending && !!p.localBefore && p.description==='Ghi chu sau khi chup'})()")
    assert page.evaluate("(()=>{renderMarks();const el=document.querySelector('[data-pin-id=p1]');return !!el && el.classList.contains('classic-mark') && !el.classList.contains('local-pending')})()")
    assert page.evaluate("async()=>{const q=await saveTest.rows();return Offline.parseBackup(Offline.backup('test-user',q),'test-user').length}")==2
    assert page.evaluate("async()=>{try{await Offline.remove('test-user',(await saveTest.rows())[0].operationId,true);return false}catch{return true}}")
    # Cancel a newly opened capture, with no draft left and no extra queued item.
    page.evaluate("quickPin={id:'p2',version:0,page:1,x:.4,y:.4,description:'',state:'open'};quickEdit('before');captureContext.cancel()")
    assert page.evaluate('!saveTest.state().draft && document.getElementById("editor").hidden');assert len(page.evaluate('saveTest.rows()'))==2
    # Failed auto-save reveals editor, retains photo, and can retry.
    page.evaluate("""()=>{quickPin={id:'p3',version:0,page:1,x:.4,y:.4,description:'',state:'open'};quickEdit('before');failStorage=true;}""")
    page.evaluate("""async()=>{let c=document.createElement('canvas');c.width=96;c.height=96;const b=await new Promise(r=>c.toBlob(r,'image/jpeg'));captureContext.accept(b);}""")
    page.wait_for_function('!saveTest.busy() && !document.getElementById("editor").hidden',timeout=4000);assert page.locator('#save').is_enabled();assert 'Không lưu được bộ nhớ nhanh' in page.locator('#saveFeedback').inner_text();assert page.locator('#beforePreview').get_attribute('src').startswith('data:image/jpeg;')
    page.evaluate('failStorage=false');page.locator('#save').click();page.wait_for_function('!saveTest.busy() && !document.getElementById("editor").hidden && saveTest.state().pending===3',timeout=4000)
    # Real flush ordering with delayed replies: creation first, then the note at version 1.
    page.evaluate("""()=>{let x=JSON.parse(networkCalls[0][1].body);networkReplies[0]({ok:true,status:200,text:async()=>JSON.stringify({pin:{id:x.pinId,version:1,description:'',hasBefore:true,page:1,x:x.x,y:x.y,state:'open',createdAt:'2026-12-09T00:00:00Z'}})});}""")
    page.wait_for_function('saveTest.state().pending===2 && networkCalls.length===2',timeout=4000)
    assert page.evaluate("JSON.parse(networkCalls[1][1].body).version")==1
    assert page.evaluate("JSON.parse(networkCalls[1][1].body).pinId")=='p1'
    assert page.evaluate("JSON.parse(networkCalls[1][1].body).description")=='Ghi chu sau khi chup'
    page.evaluate("""()=>{let x=JSON.parse(networkCalls[1][1].body);networkReplies[1]({ok:true,status:200,text:async()=>JSON.stringify({pin:{id:x.pinId,version:2,description:x.description,hasBefore:true,page:1,x:x.x,y:x.y,state:'open',createdAt:'2026-12-09T00:00:00Z'}})});}""")
    page.wait_for_function('networkCalls.length===3',timeout=4000)
    assert page.evaluate("JSON.parse(networkCalls[2][1].body).pinId")=='p3'
    page.evaluate("""()=>{let x=JSON.parse(networkCalls[2][1].body);networkReplies[2]({ok:true,status:200,text:async()=>JSON.stringify({pin:{id:x.pinId,version:1,description:'',hasBefore:true,page:1,x:x.x,y:x.y,state:'open',createdAt:'2026-12-09T00:00:00Z'}})});}""")
    page.wait_for_function('!flushing && saveTest.state().pending===0',timeout=4000)
    assert page.evaluate("(()=>{const p=marks.find(x=>x.id==='p1');return !!cachedMedia(p).before && p.description==='Ghi chu sau khi chup'})()")
    assert not errors,errors
    b.close()
print('PASS V9.0.2 auto-open note after durable photo, local note display, recovery and ordered dispatch, cached photo after acknowledgement')
