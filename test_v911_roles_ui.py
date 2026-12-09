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
        src+='''\nwindow.roleTest={setup(role,state='open'){session={uid:'test-device',role:'member'};project='p';drawing='d';joinedRows=[{id:'p',name:'Winner',projectRole:role}];$('body').hidden=false;edit({id:'a',version:1,x:.3,y:.4,page:1,state,description:'Loi thu nghiem',createdAt:'2026-12-09T00:00:00Z',updatedAt:'2026-12-09T00:00:00Z'});},change(role){joinedRows[0].projectRole=role;roleUI()},allowed(){return canChangePin(draft)},approve(){return canApprove()},setText(s){$('description').value=s},async trySave(){await $('save').onclick()}};'''
    cache[path]='data:text/javascript;base64,'+base64.b64encode(src.encode()).decode();return cache[path]
soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
for t in soup.select('script,link'):t.decompose()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=browser.new_page(viewport={'width':390,'height':780},is_mobile=True,has_touch=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(str(soup));page.add_style_tag(path=str(root/'company_portal.css'));page.add_style_tag(path=str(root/'internal_mobile.css'))
    page.evaluate('()=>import('+json.dumps(module('internal.js'))+')')
    page.evaluate("roleTest.setup('engineer')")
    assert page.locator('#save').is_enabled() and page.locator('#state option[value=closed]').evaluate('(el)=>el.disabled')
    page.evaluate("roleTest.setText('Ban nhap chua gui');roleTest.change('manager')")
    assert page.locator('#save').is_disabled() and page.locator('#description').is_disabled()
    assert page.locator('#description').input_value()=='Ban nhap chua gui'
    page.evaluate('()=>roleTest.trySave()');assert 'Không có quyền' in page.locator('#notice').inner_text()
    page.evaluate("roleTest.change('supervisor')");assert page.locator('#save').is_enabled() and not page.locator('#state option[value=closed]').evaluate('(el)=>el.disabled')
    page.evaluate("roleTest.setup('engineer','closed')");assert page.locator('#save').is_disabled()
    page.evaluate("roleTest.setup('manager')");assert page.locator('#newPin').is_disabled();assert 'chỉ xem' in page.locator('#projectRoleStatus').inner_text()
    assert not errors,errors
    browser.close()
print('PASS mobile roles: engineer close disabled, manager read-only, draft retained on downgrade, supervisor approval, closed pin read-only')
