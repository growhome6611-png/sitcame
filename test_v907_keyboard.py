from pathlib import Path
from playwright.sync_api import sync_playwright
from bs4 import BeautifulSoup
root=Path(__file__).resolve().parent
editor=str(BeautifulSoup((root/'internal.html').read_text(),'html.parser').find(id='editor'))
css=''.join((root/f).read_text() for f in ['company_portal.css','internal_mobile.css'])
module=(root/'internal_classic_note.mjs').read_text().replace('export function','function')
child='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><p id="notice"></p>'+editor+'<script>'+module+'''\nconst byId=id=>document.getElementById(id);window.ui=createClassicNote({editor:byId('editor'),byId,dayVN:()=> '2026-12-09',deadlineFrom:()=> '2026-12-10',refreshDue:()=>{},notice:byId('notice')});byId('editor').hidden=false;ui.mount({version:0});</script>'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=b.new_page(viewport={'width':393,'height':780},is_mobile=True,has_touch=True)
 page.set_content('<meta name="viewport" content="width=device-width,initial-scale=1"><button id="openPlan">Plan</button><div id="stage"></div><div id="internalPlanShell" hidden></div>');page.evaluate('''()=>{window.SiteCamClassicCamera={canSwitch:()=>true};window.testVV=new EventTarget();Object.assign(testVV,{height:780,offsetTop:0});Object.defineProperty(window,'visualViewport',{value:testVV});}''');page.add_script_tag(path=str(root/'internal_classic_shell.js'));page.locator('#openPlan').click();page.locator('#internalPlanShell iframe').evaluate('(el,html)=>{el.removeAttribute("src");el.srcdoc=html}',child);frame=page.frame_locator('#internalPlanShell iframe');frame.locator('#description').fill('Test keyboard');page.evaluate('testVV.height=320;testVV.dispatchEvent(new Event("resize"))');page.wait_for_timeout(250)
 assert page.locator('#internalPlanShell').bounding_box()['height']==320
 for field in ['description','mgContractor','mgRepeats','mgRepairDays','classicSeverity']:
  frame.locator('#'+field).focus();page.wait_for_timeout(80);r=frame.locator('#'+field).bounding_box();assert r['y']>=0 and r['y']+r['height']<=320,(field,r)
  r=frame.locator('#save').bounding_box();assert r['y']>=0 and r['y']+r['height']<=320,r
 page.screenshot(path='/mnt/data/SiteCam_V907_keyboard_test.png');page.evaluate('testVV.height=780;testVV.dispatchEvent(new Event("resize"))');page.wait_for_timeout(150);assert page.locator('#internalPlanShell').bounding_box()['height']==780;assert frame.locator('#description').input_value()=='Test keyboard';b.close()
print('PASS embedded plan visual viewport, all five input fields, save button, restored height and retained draft')
