"""Common SiteCam entry, scoped contractor PDF pins and legacy sessions."""
import base64
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlparse

import fitz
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


def visit(browser, path='/', *, full=True, legacy=False, empty=False):
    page = browser.new_page(viewport={'width': 390, 'height': 850}, is_mobile=True,
                            has_touch=True, service_workers='block')
    if legacy:
        page.add_init_script("localStorage.setItem('sitecam-contractor','existing-contractor-device')")
    calls = []
    errors = []
    assert path.startswith('/')
    target_drawing = {'id': 'assigned-plan', 'name': 'Bản vẽ được giao',
                      **({'viewPdf': True, 'size': len(pdf)} if full else {})}
    issue = dict(pin)

    def route(request):
        url = urlparse(request.request.url)
        if url.path == '/api/internal':
            if request.request.method == 'GET':
                request.fulfill(json={'configured': True, 'config': {'projectId': 'demo-sitecam'}, 'vapidKey': ''})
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
                payload = {'items': [{'id': 'growin', 'name': 'Growin', 'contractor': 'Toàn Tới',
                                      'title': 'Đội trưởng', 'fullDrawings': full}]}
            elif op == 'contractorDrawings':
                assert body['projectId'] == 'growin'
                rows = ([{'id': 'empty-plan', 'name': 'Bản vẽ A', 'viewPdf': True, 'size': len(pdf)}]
                        if full else [])
                payload = {'items': [] if empty else [*rows, target_drawing],
                           'preferredDrawingId': 'assigned-plan' if body.get('preferAssigned') else ''}
            elif op == 'contractorPins':
                assert body['drawingId'] == 'assigned-plan'
                payload = {'items': [issue]}
            elif op == 'contractorDrawingChunk':
                assert full and body['drawingId'] == 'assigned-plan' and body['offset'] == 0
                payload = {'offset': 0, 'data': encoded_pdf}
            elif op == 'contractorDetail':
                assert body['pinId'] == 'assigned'
                payload = {'pin': issue, 'media': {'before': 'data:image/jpeg;base64,/9j/2Q=='}}
            elif op == 'contractorSubmit':
                assert body['pinId'] == 'assigned' and body['after'].startswith('data:image/jpeg;base64,')
                issue.update(state='progress', hasAfter=True, version=2, deadline='')
                payload = {'pin': issue}
            else:
                raise AssertionError(f'Unexpected SiteCam API operation: {op}')
            request.fulfill(json=payload)
            return
        for name, source in [('firebase-app.js', APP), ('firebase-auth.js', AUTH), ('firebase-firestore.js', FIRESTORE)]:
            if url.path.endswith('/' + name):
                request.fulfill(content_type='text/javascript', body=source)
                return
        if url.netloc != 'sitecam.test':
            request.abort()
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
        assert body['op'].startswith('contractor') or body['op'] == 'join'


with sync_playwright() as pw:
    launch = {'args': ['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):
        launch['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = pw.chromium.launch(**launch)

    page, calls, errors = visit(browser)
    expect(page.locator('#joinPanel')).to_be_visible()
    page.locator('#joinCode').fill(CODE)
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
    marker.click()
    expect(page.locator('[data-field=description]')).to_have_text(pin['description'])
    image = page.evaluate("""()=>{
     const c=document.createElement('canvas');c.width=c.height=64;
     const g=c.getContext('2d');g.fillStyle='red';g.fillRect(0,0,64,64);
     return c.toDataURL('image/jpeg').split(',')[1];
    }""")
    page.locator('[data-field=photo]').set_input_files(
        {'name': 'anh.jpg', 'mimeType': 'image/jpeg', 'buffer': base64.b64decode(image)})
    page.locator('[data-field=submit]').click()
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
    expect(page.locator('#joinPanel')).to_be_visible()
    page.locator('#joinCode').fill(STAFF_CODE)
    page.locator('#joinCode').press('Enter')
    expect(page.locator('#notice')).to_contain_text('Đã tham gia Công trình hiện trường')
    expect(page.locator('#contractorWorkspace')).to_be_hidden()
    assert [(auth, body['op']) for auth, body in calls] == [('Bearer member-test-device', 'session'), ('Bearer member-test-device', 'join')]
    assert not errors, errors
    browser.close()

print('PASS common contractor entry, automatic assigned drawing, PDF markers, photo submission, legacy UID, restricted permissions and empty assignment')
