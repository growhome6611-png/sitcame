"""Actual app DOM/module graph, simulated admin API and local journal; no live data."""
from pathlib import Path
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook
import re,base64,json,tempfile
root=Path(__file__).resolve().parent
cache={}
def module(path):
    path=path.split('?')[0].removeprefix('./').lstrip('/')
    if path in cache:return cache[path]
    src=(root/path).read_text()
    src=re.sub(r'(^import\s+.*?\s+from\s+)([\'\"])([^\'\"]+)\2',lambda m:m[1]+repr(module(m[3])),src,flags=re.M)
    if path=='internal.js':
        src=src.replace("import('/internal_roster_excel.mjs?v=91010r1')",'import('+repr(module('internal_roster_excel.mjs'))+')')
        src+='''\nwindow.stability={setup(){session={uid:'test-user',role:'admin',email:'test@example.invalid'};user={getIdToken:async()=> 'mock'};project='p';joinedRows=[{id:'p',name:'Winner'}];$('body').hidden=false;$('admin').hidden=false;$('admin').open=true;$('notice').textContent='';window.confirm=()=>true;window.fetch=async()=>new Response(JSON.stringify({error:'code_vault_not_configured'}),{status:503});},success(){window.fetch=async()=>new Response(JSON.stringify({projectName:'Winner',items:[{name:'Mau thu nghiem',role:'engineer',deviceCount:1,maxDevices:3,permanent:true,status:'active',code:'ST-TEST-NOT-REAL'}]}),{status:200});},health(){queueReady=true;pendingRows=[{operationId:'a',queuedAt:'2026-12-01T00:00:00Z'},{operationId:'b',afterOperationId:'a'},{operationId:'c',blocked:'member_blocked'},{operationId:'d',conflict:true}];updateQueueHealth();$('admin').open=false;$('queuePanel').open=true;},delay(){window.fetch=()=>new Promise(resolve=>{window.releaseExport=()=>resolve(new Response(JSON.stringify({projectName:'Winner',items:[]}),{status:200}));});}};'''
    cache[path]='data:text/javascript;base64,'+base64.b64encode(src.encode()).decode();return cache[path]
soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
for t in soup.select('script,link'):t.decompose()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=b.new_page(viewport={'width':390,'height':844},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(str(soup));page.add_style_tag(path=str(root/'company_portal.css'));page.add_style_tag(path=str(root/'internal_mobile.css'));page.add_script_tag(path=str(root/'internal_zip_vendor.js'));page.evaluate('()=>import('+json.dumps(module('internal.js'))+')');page.evaluate('stability.setup()')
    page.locator('#rosterExportProject').click();page.wait_for_function("document.querySelector('#rosterStatus').textContent.includes('Không thể xuất Excel')");assert 'SITECAM_CODE_VAULT_KEY' in page.locator('#rosterStatus').inner_text();assert page.locator('#rosterDownloadLink').is_hidden()
    page.evaluate('stability.success()')
    with page.expect_download() as d:page.locator('#rosterExportProject').click()
    download=d.value
    with tempfile.TemporaryDirectory() as t:
        f=Path(t)/'test.xlsx';download.save_as(str(f));ws=load_workbook(f)['Danh_sach'];assert ws['C2'].value=='Mau thu nghiem';assert any(c.value=='ST-TEST-NOT-REAL' for c in ws[2]);
    page.locator('#rosterDownloadLink').wait_for(state='visible');assert page.locator('#rosterDownloadLink').get_attribute('href').startswith('blob:');page.evaluate("document.querySelector('#admin').open=false");page.locator('#rosterDownloadLink').wait_for(state='hidden');assert page.locator('#rosterDownloadLink').get_attribute('href') is None
    page.evaluate("document.querySelector('#admin').open=true;stability.delay()")
    page.locator('#rosterExportProject').click();page.wait_for_function('!!window.releaseExport');page.evaluate("document.querySelector('#admin').open=false");page.wait_for_timeout(80);page.evaluate("document.querySelector('#admin').open=true;window.releaseExport()");page.wait_for_timeout(300);assert page.locator('#rosterDownloadLink').is_hidden()
    page.evaluate('stability.health()');assert 'Chờ gửi: 1' in page.locator('#queueHealth').text_content();assert 'Chờ bản trước: 1' in page.locator('#queueHealth').text_content();assert 'Xung đột: 1' in page.locator('#queueHealth').text_content();assert 'chưa đầy đủ' in page.locator('#queueHealth').text_content();assert not errors,errors
    b.close()
print('PASS: inline vault error, actual XLSX with fallback link, revoke link on close, reject late result after close/reopen, queue diagnostics')
