"""Browser tests with actual ES module graph, mock API and Firebase; no live services."""
from pathlib import Path
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
import re,base64
root=Path(__file__).resolve().parent

def data_url(source):
    return 'data:text/javascript;base64,'+base64.b64encode(source.encode()).decode()

def graph(mock_firebase=False):
    cache={}
    def module(path):
        path=path.split('?')[0].removeprefix('./').lstrip('/')
        if path in cache:return cache[path]
        source=(root/path).read_text()
        source=re.sub(r'(^import\s+.*?\s+from\s+)([\'\"])([^\'\"]+)\2',lambda m:m[1]+repr(module(m[3])),source,flags=re.M)
        if path=='internal.js' and mock_firebase:
            for filename,stub in [('firebase-app.js','export function initializeApp(){return {}}'),('firebase-auth.js','export const browserLocalPersistence={};export function getAuth(){return {currentUser:null}};export async function setPersistence(){};export function onAuthStateChanged(auth,cb){queueMicrotask(()=>cb(null))}'),('firebase-firestore.js','export function getFirestore(){return {}}')]:
                source=source.replace("import(base+'"+filename+"')",'import('+repr(data_url(stub))+')')
        cache[path]=data_url(source)
        return cache[path]
    return module('internal.js')

soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
loader=soup.find_all('script')[-1].text
for t in soup.select('script,link'):t.decompose()
html=str(soup)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    def run(url,fetch,expected,retry,short_timer=False):
        page=b.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(html);page.evaluate("()=>{"+fetch+";}")
        js=loader.replace("'/internal.js?v=90011'",repr(url))
        if short_timer:js=js.replace('15000','50')
        page.add_script_tag(content=js)
        page.wait_for_function('(text)=>document.getElementById("notice").textContent.includes(text)',arg=expected,timeout=6000)
        assert page.locator('#bootRetry').is_visible()==retry
        assert not errors,errors
        print('PASS',expected)
        page.close()
    run(graph(), 'window.fetch=async()=>new Response(JSON.stringify({configured:false}),{status:200})','Chưa cấu hình',True)
    run(graph(), 'window.fetch=async()=>new Response("A server error",{status:500})','HTTP 500',True)
    run(graph(True), 'window.fetch=async()=>new Response(JSON.stringify({configured:true,config:{},release:"9.0.11"}),{status:200})','Chọn Thành viên',False)
    run(data_url('throw Error("simulated module failure")'), 'window.fetch=async()=>{throw Error("not used")}', 'Không tải hoặc khởi tạo',True)
    run(data_url('await new Promise(()=>{});export function startSiteCam(){}'), 'window.fetch=async()=>{throw Error("not used")}', 'quá thời gian',True,True)
    b.close()
