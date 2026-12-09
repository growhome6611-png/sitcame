from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,json,re
root=Path(__file__).resolve().parent
def module(source): return 'data:text/javascript;base64,'+base64.b64encode(source.encode()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':780},is_mobile=True,has_touch=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    html=(root/'contractor.html').read_text();html=re.sub(r'<script[^>]*>.*?</script>','',html);html=re.sub(r'<link[^>]*>','',html);page.set_content(html);page.add_style_tag(content=(root/'contractor.css').read_text())
    page.evaluate('''()=>{window.seen=[];const pin={id:'a',page:1,code:'12A',description:'Loi cua nha thau A',state:'open',version:1,contractor:'A',deadline:'2026-12-10'};window.fetch=async(url,opts={})=>{if(opts.method!=='POST')return {ok:true,json:async()=>({configured:true,config:{}})};const b=JSON.parse(opts.body);seen.push(b);const data={contractorProjects:{items:[{id:'p',name:'Winner',contractor:'A'}]},contractorDrawings:{items:[{id:'d',name:'Drawing A'}]},contractorPins:{items:[pin]},contractorDetail:{pin,media:{}},contractorSubmit:{pin}}[b.op];if(b.op==='contractorSubmit'){pin.state='progress';pin.version=2;}return {ok:true,json:async()=>data};};if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> 'test-operation'}); }''')
    js=(root/'contractor.js').read_text().replace("'./contractor_push_client.js?v=91004'",json.dumps(module('export function stored(){return null} export function parseLink(){return null} export async function resume(){} export async function enable(){} export async function disable(){}'))).replace("import(base+'firebase-app.js')",'import('+json.dumps(module('export function initializeApp(){return {}}'))+')').replace("import(base+'firebase-auth.js')",'import('+json.dumps(module("export const browserLocalPersistence={};export function getAuth(){return {currentUser:{uid:'testUID',isAnonymous:true,getIdToken:async()=> 'token'},authStateReady:async()=>{}}};export async function setPersistence(){};export async function signInAnonymously(){}"))+')')
    page.evaluate('()=>import('+json.dumps(module(js))+')')
    page.get_by_text('Loi cua nha thau A').wait_for(timeout=5000);assert page.locator('#uid').input_value()=='testUID'
    page.get_by_role('button',name='Xem lỗi / 查看').click();page.locator('#detail').wait_for();assert '12A' in page.locator('#title').inner_text()
    image=page.evaluate("()=>{let c=document.createElement('canvas');c.width=c.height=64;let x=c.getContext('2d');x.fillStyle='red';x.fillRect(0,0,64,64);return c.toDataURL('image/jpeg').split(',')[1]}")
    page.locator('#photo').set_input_files({'name':'test.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(image)})
    page.on('dialog',lambda d:d.accept());page.locator('#submit').click();page.get_by_text('Đã gửi ảnh. Chờ kỹ sư nghiệm thu.').wait_for(timeout=5000)
    assert any(x['op']=='contractorSubmit' and x['pinId']=='a' and x['after'].startswith('data:image/jpeg;base64,') for x in page.evaluate('seen'))
    assert not errors,errors
    page.screenshot(path='/mnt/data/SiteCam_V914_contractor_preview.png',full_page=True)
    browser.close();print('PASS mobile portal: UID, project, drawing, own issue, photo compression, correction submit')
