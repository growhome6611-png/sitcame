"""Common entry, scoped PDF pins, prepared projects and contractor outbox."""
import base64
from io import BytesIO
import json
import mimetypes
import os
import subprocess
from pathlib import Path
from urllib.parse import urlparse

import fitz
from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent
HOST = 'https://sitecam.test'
CODE = 'NT-' + 'A' * 32
STAFF_CODE = 'ST-' + 'B' * 32
APP = """
export const getApps=()=>Object.values(globalThis.testFirebaseApps??={});
export const initializeApp=(config,name)=>(globalThis.testFirebaseApps??={})[name]={name};
"""
AUTH = """
export const browserLocalPersistence={};
export const getAuth=app=>{
 const saved=localStorage.getItem(app.name),auth={name:app.name};
 auth.currentUser=saved?user(saved):null;
 auth.authStateReady=async()=>{};
 return auth;
};
const user=uid=>({uid,isAnonymous:true,getIdToken:async()=>uid});
export async function setPersistence(){}
export function onAuthStateChanged(auth,fn){auth.changed=fn;queueMicrotask(()=>fn(auth.currentUser));}
export async function signInAnonymously(auth){
 const uid=auth.name==='sitecam-contractor'?'existing-contractor-device':'member-test-device';
 auth.currentUser=user(uid);localStorage.setItem(auth.name,uid);
 auth.changed?.(auth.currentUser);
}
export async function signOut(auth){auth.currentUser=null;localStorage.removeItem(auth.name);auth.changed?.(null);}
"""
FIRESTORE = """
export const getFirestore=()=>({});
export const collection=(...path)=>path;
export const doc=(...path)=>path;
export const getDocsFromServer=async()=>({docs:[],metadata:{fromCache:false}});
export function onSnapshot(ref,options,fn){queueMicrotask(()=>fn({docs:[],metadata:{fromCache:false}}));return ()=>{};}
"""
pin = {'id': 'assigned', 'page': 2, 'x': .37, 'y': .61, 'code': '12A', 'version': 1,
       'state': 'open', 'description': 'Sửa lớp sơn tại trục B', 'contractor': 'Toàn Tới',
       'deadline': '2000-12-10', 'issueType': 'quality', 'hasBefore': True, 'hasAfter': False}
with fitz.open() as doc:
    for _ in range(2):
        sheet = doc.new_page(width=550, height=375)
        sheet.draw_rect(fitz.Rect(40, 40, 510, 335), color=(0, 0, 0))
    pdf = doc.tobytes()
encoded_pdf = base64.b64encode(pdf).decode()
buffer = BytesIO()
Image.new('RGB',(64,64),'#db3219').save(buffer,format='JPEG')
photo = 'data:image/jpeg;base64,'+base64.b64encode(buffer.getvalue()).decode()
fixture_keys = json.loads(subprocess.check_output(['node','-e',r'''
const {generateKeyPairSync}=require('node:crypto');
const {issueOfflineGrant}=require('./internal_offline_grant.cjs');
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const key=privateKey.export({format:'pem',type:'pkcs8'});
const grant=fullDrawings=>issueOfflineGrant({uid:'existing-contractor-device',projectId:'growin',role:'contractor',generation:0,
 privateKey:key,now:Date.now()-10000,contractor:{name:'Growin',contractor:'Toàn Tới',memberName:'Toàn Tới',title:'Đội trưởng',fullDrawings}});
console.log(JSON.stringify({publicKey:publicKey.export({format:'jwk'}),full:grant(true),restricted:grant(false)}));
'''],cwd=ROOT))


def visit(browser, path='/', *, full=True, legacy=False, empty=False, compact=False, permission=None):
    page = browser.new_page(viewport={'width': 320 if compact else 390, 'height': 640 if compact else 850}, is_mobile=True,
                            has_touch=True, service_workers='block',accept_downloads=True)
    page.add_init_script('''
      window.setTestOffline=(offline)=>{
        sessionStorage.setItem('test-offline',offline?'1':'0');
        window.dispatchEvent(new Event(offline?'offline':'online'));
      };
      Object.defineProperty(navigator,'onLine',{get:()=>sessionStorage.getItem('test-offline')!=='1'});
      const reg={scope:location.origin+'/internal.html',update:async()=>{},active:{
        postMessage(msg,ports){ports[0].postMessage({ok:true,version:'v102-stage2',release:'v102-stage70'});}
      }};
      Object.defineProperty(navigator,'serviceWorker',{value:{register:async(url,options)=>({...reg,scope:location.origin+options.scope}),getRegistration:async()=>({...reg,scope:location.origin+'/contractor.html',pushManager:{getSubscription:async()=>null}})}});
    ''')
    if permission is not None:
        page.add_init_script('''
          window.testPermissionCalls=0;
          let permission=PERMISSION;
          Object.defineProperty(window,'Notification',{value:{get permission(){return permission;},requestPermission:async()=>{window.testPermissionCalls++;permission='granted';return permission;}}});
          if(!window.PushManager)window.PushManager=class {};
        '''.replace('PERMISSION',json.dumps(permission)))
    if legacy:
        page.add_init_script("localStorage.setItem('sitecam-contractor','existing-contractor-device')")
    calls = []
    errors = []
    assert path.startswith('/')
    target_drawing = {'id': 'assigned-plan', 'name': 'Bản vẽ được giao',
                      **({'viewPdf': True, 'size': len(pdf)} if full else {})}
    issue = dict(pin)
    extra = ([dict(pin,id='extra-'+str(i),code=str(i+20),description='Sửa lỗi bổ sung '+str(i),page=1) for i in range(20)]+
             [dict(pin,id='closed',code='41',state='closed',hasAfter=True),dict(pin,id='improved',code='42',state='progress',hasAfter=True),
              dict(pin,id='foreign',code='43',contractor='Nhà thầu khác')]) if compact else []

    profile = {'id':'growin','name':'Growin','contractor':'Toàn Tới','memberName':'Toàn Tới','title':'Đội trưởng','fullDrawings':full,'generation':0}
    after = ''

    def route(request):
        nonlocal after
        url = urlparse(request.request.url)
        if url.path == '/api/internal':
            if request.request.method == 'GET':
                request.fulfill(json={'configured': True, 'config': {'projectId': 'demo-sitecam','apiKey':'fixture','appId':'fixture'}, 'vapidKey': 'test-key' if permission is not None else ''})
                return
            body = request.request.post_data_json
            calls.append((request.request.headers.get('authorization'), body))
            op = body['op']
            if op == 'session':
                payload = {'role': 'member', 'uid': 'member-test-device', 'multiProjectPilot': False}
            elif op == 'join':
                assert body['code'] in (CODE, STAFF_CODE)
                payload = ({'projectId': 'growin', 'projectRole': 'contractor', 'memberName': 'Đội trưởng'}
                           if body['code'] == CODE else {'projectId': 'field', 'name': 'Công trình hiện trường', 'projectRole': 'engineer'})
            elif op == 'contractorProjects':
                payload = {'items':[profile]}
            elif op == 'contractorOfflineGrant':
                assert body['projectId']=='growin'
                payload = fixture_keys['full' if full else 'restricted']
            elif op == 'contractorDrawings':
                assert body['projectId'] == 'growin'
                rows = ([{'id': 'empty-plan', 'name': 'Bản vẽ A', 'viewPdf': True, 'size': len(pdf)}]
                        if full else [])
                payload = {'items': [] if empty else [*rows, target_drawing],
                           'preferredDrawingId': 'assigned-plan' if body.get('preferAssigned') else ''}
            elif op == 'contractorPins':
                assert body['drawingId'] in ('empty-plan','assigned-plan')
                payload = {'items':[issue,*extra] if body['drawingId']=='assigned-plan' else []}
            elif op == 'contractorDrawingChunk':
                assert full and body['drawingId'] in ('empty-plan','assigned-plan') and body['offset'] == 0
                payload = {'offset': 0, 'data': encoded_pdf}
            elif op == 'contractorDetail':
                assert body['pinId'] == 'assigned'
                payload = {'pin': issue, 'media': {'before':photo,'after':after}}
            elif op == 'pushRegister':
                assert body['portal'] is True and body['projects']==['growin']
                payload = {'projects':['growin'],'expiresAt':9999999999999}
            elif op == 'pushUnregister':
                payload = {}
            elif op == 'contractorSubmit':
                assert body['pinId'] == 'assigned' and body['after'].startswith('data:image/jpeg;base64,')
                after = body['after']
                issue.update(state='progress', hasAfter=True, version=2, deadline='')
                payload = {'pin': issue}
            else:
                raise AssertionError(f'Unexpected SiteCam API operation: {op}')
            request.fulfill(json=payload)
            return
        for name, source in [('firebase-app.js', APP), ('firebase-auth.js', AUTH), ('firebase-firestore.js', FIRESTORE), ('firebase-messaging.js', 'export const isSupported=async()=>true,getMessaging=app=>app,getToken=async()=>"test-token",onMessage=()=>()=>{},deleteToken=async()=>true;')]:
            if url.path.endswith('/' + name):
                request.fulfill(content_type='text/javascript', body=source)
                return
        if url.netloc != 'sitecam.test':
            request.abort()
            return
        if url.path == '/internal_offline_public_key.mjs':
            request.fulfill(content_type='text/javascript',body='export const OFFLINE_TRUSTED_KEY='+json.dumps(fixture_keys['publicKey'])+';')
            return
        file = ROOT / (url.path.lstrip('/') or 'index.html')
        if not file.is_file():
            request.fulfill(status=404, body='Asset unavailable')
            return
        mime = 'text/javascript' if file.suffix in ('.js', '.mjs') else mimetypes.guess_type(file.name)[0]
        request.fulfill(content_type=mime, body=file.read_bytes())

    page.route('**/*', route)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda prompt: prompt.accept())
    page.goto(HOST + path, wait_until='domcontentloaded')
    return page, calls, errors


def check_project(page, calls):
    expect(page.locator('#contractorWorkspace')).to_be_visible()
    expect(page.locator('#contractorWho')).to_contain_text('Toàn Tới')
    expect(page.locator('[data-field=project]')).to_have_value('growin')
    assert urlparse(page.url).path == '/internal.html'
    for auth, body in calls:
        assert auth == 'Bearer existing-contractor-device', (auth, body['op'])
        assert body['op'].startswith('contractor') or body['op'] in ('join','pushRegister','pushUnregister')


with sync_playwright() as pw:
    launch = {'args': ['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):
        launch['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = pw.chromium.launch(**launch)

    page, calls, errors = visit(browser)
    expect(page.locator('#notice')).to_contain_text('Chọn Thành viên')
    expect(page.locator('#joinPanel')).to_be_visible()
    page.locator('#joinCode').fill(CODE)
    if page.locator('#joinCode').input_value()!=CODE:
        # Headless Chromium builds without text-input support: exercise the same Enter handler.
        page.locator('#joinCode').evaluate("(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}",CODE)
    page.locator('#joinCode').press('Enter')
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    check_project(page, calls)
    expect(page.locator('[data-field=drawing]')).to_have_value('assigned-plan')
    expect(page.locator('#joinPanel')).to_be_hidden()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    marker = page.locator('.contractor-mark')
    expect(marker).to_have_count(1)
    assert marker.evaluate("el=>el.style.left") == '37%'
    expect(marker).to_have_attribute('data-lifecycle', 'overdue')
    scroll = page.locator('[data-field=scroll]')
    box = scroll.bounding_box()
    x,y = box['x']+box['width']/2,box['y']+box['height']/2
    cdp = page.context.new_cdp_session(page)
    def touch(kind,points):
        cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':px,'y':py,'id':i} for i,(px,py) in enumerate(points)]})
    touch('touchStart',[(x-25,y),(x+25,y)])
    touch('touchMove',[(x-65,y),(x+65,y)])
    touch('touchEnd',[])
    page.wait_for_function('document.querySelector(".contractor-scroll").scrollWidth>innerWidth*1.5')
    left=scroll.evaluate('el=>el.scrollLeft')
    touch('touchStart',[(x,y)])
    touch('touchMove',[(x-65,y)])
    touch('touchEnd',[])
    assert scroll.evaluate('el=>el.scrollLeft')>left
    page.locator('[data-field=prepare]').click()
    expect(page.locator('#notice')).to_contain_text('Đã lưu 2 bản vẽ',timeout=20000)
    before_network=len(calls)
    page.evaluate('setTestOffline(true)')
    expect(page.locator('#notice')).to_contain_text('Chạm ghim')
    expect(page.locator('[data-field=offlineStatus]')).to_contain_text('Ngoại tuyến')
    marker.click()
    expect(page.locator('[data-field=description]')).to_have_text(pin['description'])
    page.locator('[data-field=photo]').set_input_files(
        {'name': 'anh.jpg', 'mimeType': 'image/jpeg', 'buffer': buffer.getvalue()})
    page.locator('[data-field=submit]').click()
    expect(page.locator('#notice')).to_contain_text('chờ đồng bộ')
    expect(marker).to_have_attribute('data-pending', 'true')
    expect(page.locator('[data-field=waiting]')).to_have_text('1')
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    expect(marker).to_have_attribute('data-pending', 'true')
    assert len(calls)==before_network
    page.locator('[data-field=reportOpen]').click()
    with page.expect_download() as downloaded:
        page.locator('[data-field=exportPdf]').click()
    with fitz.open(downloaded.value.path()) as report:
        assert report.page_count
        assert 'chưa đồng bộ' in report.metadata['subject']
    assert len(calls)==before_network
    page.locator('[data-field=reportClose]').click()
    page.evaluate('setTestOffline(false)')
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    assert not any(body['op']=='contractorSubmit' for _,body in calls)
    page.locator('[data-field=refresh]').click()
    expect(page.locator('#notice')).to_contain_text('Chờ kỹ sư nghiệm thu')
    expect(marker).to_have_attribute('data-lifecycle', 'improved')
    assert sum(body['op']=='join' for _, body in calls) == 1
    calls.clear()
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    check_project(page, calls)
    assert all(body['op']!='join' for _, body in calls)
    assert not errors, errors
    page.close()

    page, calls, errors = visit(browser, '/contractor.html?p=growin&d=assigned-plan&pin=assigned&page=2', legacy=True)
    expect(page.locator('[data-field=description]')).to_have_text(pin['description'])
    check_project(page, calls)
    assert all(body['op']!='join' for _, body in calls)
    assert not errors, errors
    page.close()

    page, calls, errors = visit(browser, '/contractor.html#join='+CODE, full=False)
    expect(page.locator('[data-field=rows]')).to_contain_text(pin['description'])
    check_project(page, calls)
    expect(page.locator('[data-field=pdf]')).to_be_hidden()
    expect(page.locator('#notice')).to_contain_text('quyền xem PDF')
    page.locator('[data-field=prepare]').click()
    expect(page.locator('#notice')).to_contain_text('Đã lưu 1 bản vẽ')
    before_network=len(calls)
    page.evaluate('setTestOffline(true)')
    expect(page.locator('[data-field=offlineStatus]')).to_contain_text('Ngoại tuyến')
    page.locator('[data-field=rows] button').first.click()
    expect(page.locator('[data-field=description]')).to_have_text(pin['description'])
    expect(page.locator('[data-field=before]')).to_be_visible()
    page.locator('[data-field=close]').click()
    page.locator('[data-field=reportOpen]').click()
    with page.expect_download() as downloaded:
        page.locator('[data-field=exportImages]').click()
    assert downloaded.value.suggested_filename.endswith('.png')
    assert len(calls)==before_network
    assert not any(body['op']=='contractorDrawingChunk' for _, body in calls)
    assert not errors, errors
    page.close()

    page, calls, errors = visit(browser, '/internal.html#join='+CODE, full=False, empty=True)
    expect(page.locator('#notice')).to_contain_text('Chưa có bản vẽ chứa lỗi được giao cho Toàn Tới')
    check_project(page, calls)
    assert not any(body['op'] in ('contractorPins','contractorDrawingChunk') for _, body in calls)
    assert not errors, errors
    page.close()

    page, calls, errors = visit(browser)
    expect(page.locator('#notice')).to_contain_text('Chọn Thành viên')
    expect(page.locator('#joinPanel')).to_be_visible()
    page.locator('#joinCode').fill(STAFF_CODE)
    if page.locator('#joinCode').input_value()!=STAFF_CODE:
        page.locator('#joinCode').evaluate("(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}",STAFF_CODE)
    page.locator('#joinCode').press('Enter')
    expect(page.locator('#notice')).to_contain_text('Đã tham gia Công trình hiện trường')
    expect(page.locator('#contractorWorkspace')).to_be_hidden()
    assert [(auth, body['op']) for auth, body in calls] == [('Bearer member-test-device', 'session'), ('Bearer member-test-device', 'join')]
    assert not errors, errors
    # Narrow mobile: compact row, distinct badge and bell, pull-up details, scroll.
    page,calls,errors = visit(browser,'/internal.html#join='+CODE,compact=True,permission='granted')
    expect(page.locator('[data-field=page]')).to_have_text('1/2')
    expect(page.locator('[data-field=issueBadge]')).to_have_text('21')
    assert page.locator('[data-field=zoomIn],[data-field=zoomOut]').count()==0
    assert page.locator('.contractor-auto').inner_text().strip()==''
    layout=page.locator('.contractor-controls').evaluate('''el=>Array.from(el.children).map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.right,r.height]})''')
    assert len(layout)==10 and len(set(round(r[1],1) for r in layout))==1,layout
    assert all(r[0]>=0 and r[2]<=321 and r[3]>=36 for r in layout),layout
    page.locator('[data-field=next]').click()
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    page.locator('[data-field=prev]').click()
    expect(page.locator('[data-field=page]')).to_have_text('1/2')
    page.locator('[data-field=next]').click()
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    summary=page.locator('[data-field=count]')
    details=page.locator('#contractorIssues')
    expect(summary).to_be_visible()
    cdp=page.context.new_cdp_session(page)
    r=summary.bounding_box()
    def swipe(x,y,distance):
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        for i in range(1,7):
            cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y+distance*i/6}]})
            page.wait_for_timeout(20)
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    swipe(r['x']+40,r['y']+r['height']/2,-80)
    expect(details).to_have_attribute('open','')
    rows=page.locator('[data-field=rows] button')
    expect(rows).to_have_count(23)
    assert details.evaluate('el=>el.scrollHeight>el.clientHeight')
    r=details.bounding_box()
    swipe(r['x']+80,r['y']+r['height']-25,-min(130,r['height']-75))
    page.wait_for_function('document.querySelector("#contractorIssues").scrollTop>0')
    page.locator('[data-field=issuesToggle]').click()
    expect(rows).to_have_count(21)
    page.locator('[data-field=notify]').click()
    expect(page.locator('[data-field=pushStatus]')).to_have_text('Thông báo trên thiết bị đang bật.')
    assert page.evaluate('testPermissionCalls')==0
    assert sum(b['op']=='pushRegister' for _,b in calls)==1
    page.locator('[data-field=pushOff]').click()
    expect(page.locator('[data-field=pushStatus]')).to_have_text('Thông báo trên thiết bị đã tắt.')
    assert any(b['op']=='pushUnregister' for _,b in calls)
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    page.locator('[data-field=notify]').click()
    expect(page.locator('[data-field=pushStatus]')).to_have_text('Thông báo trên thiết bị đã tắt.')
    assert sum(b['op']=='pushRegister' for _,b in calls)==1
    assert not errors,errors
    page.close()

    page,calls,errors = visit(browser,'/internal.html#join='+CODE,permission='default')
    expect(page.locator('[data-field=page]')).to_have_text('2/2')
    assert page.evaluate('testPermissionCalls')==0
    page.locator('[data-field=notify]').click()
    page.locator('[data-field=pushOn]').click()
    expect(page.locator('[data-field=pushStatus]')).to_have_text('Thông báo trên thiết bị đang bật.')
    assert page.evaluate('testPermissionCalls')==1
    assert sum(b['op']=='pushRegister' for _,b in calls)==1
    assert not errors, errors
    page.close()
    browser.close()

print('PASS shared entry, pinch/pan, project preload, cold offline draft and PDF report, manual upload, legacy UID and restricted permissions')
