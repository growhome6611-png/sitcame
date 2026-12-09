"""Exercise real SiteCam UI module graph, injected member session, no live Firebase."""
from pathlib import Path
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
import re,base64,json
root=Path(__file__).resolve().parent
cache={}
def module(path):
    path=path.split('?')[0].removeprefix('./').lstrip('/')
    if path in cache:return cache[path]
    src=(root/path).read_text()
    src=re.sub(r'(^import\s+.*?\s+from\s+)([\'\"])([^\'\"]+)\2',lambda m:m[1]+repr(module(m[3])),src,flags=re.M)
    if path=='internal.js':
        src+='''\nwindow.personalTest={setup(){session={uid:'admin',role:'admin'};project='p';$('body').hidden=false;$('admin').hidden=false;$('admin').open=true;renderPersonal({directory:{engineers:['Nguyen A','Tran B'],contractors:['Team A']},items:[],generation:0,personalOnly:false},'p');},kind(){return $('personalRole').value},name(){return $('personalName').value}};'''
    cache[path]='data:text/javascript;base64,'+base64.b64encode(src.encode()).decode();return cache[path]
soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
for t in soup.select('script,link'):t.decompose()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=browser.new_page(viewport={'width':390,'height':780},is_mobile=True,has_touch=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(str(soup));page.add_style_tag(path=str(root/'company_portal.css'));page.add_style_tag(path=str(root/'internal_mobile.css'))
    page.evaluate('()=>import('+json.dumps(module('internal.js'))+')')
    page.evaluate("personalTest.setup()")
    assert page.locator('#personalRows').get_by_text('Chưa cấp mã',exact=False).count()==3
    page.locator('#personalRows button').last.click()
    assert page.locator('#personalRole').input_value()=='contractor'
    assert page.locator('#personalName').input_value()=='Team A'
    assert page.locator('#personalPdf').is_checked()
    page.locator('#personalRole').select_option('supervisor')
    assert not page.locator('#personalPdfLabel').is_visible()
    page.locator('#personalName').select_option('Nguyen A')
    page.locator('#joinPanel').evaluate('(e)=>e.hidden=false')
    page.locator('#joinCode').fill('ST-'+'A'*32)
    assert not page.locator('#legacyJoinName').is_visible()
    page.locator('#joinCode').fill('SC-'+'A'*32)
    assert page.locator('#legacyJoinName').is_visible()
    assert not errors,errors
    browser.close()
print('PASS mobile UI: unissued roster, staff/vendor selection, personal code needs no name, legacy name remains')
