from pathlib import Path
from playwright.sync_api import sync_playwright
from bs4 import BeautifulSoup
root=Path(__file__).resolve().parent
soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
# Actual editor markup and actual CSS, isolated from network auth.
html='<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><p id="notice"></p>'+str(soup.find(id='editor'))+'</body></html>'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':393,'height':780},is_mobile=True,has_touch=True)
    page.set_content(html)
    for f in ['company_portal.css','internal_mobile.css']:page.add_style_tag(path=str(root/f))
    page.add_script_tag(content=(root/'internal_classic_note.mjs').read_text().replace('export function','function'))
    assignment=(root/'internal_assignment.mjs').read_text()
    page.add_script_tag(content=assignment[assignment.index('export function deadlineFrom'):assignment.index('export function dueStatus')].replace('export function','function'))
    page.evaluate('''()=>{const byId=id=>document.getElementById(id);window.ui=createClassicNote({editor:byId('editor'),byId,dayVN:()=> '2026-12-09',deadlineFrom:deadlineFrom,refreshDue:()=>{},notice:byId('notice')});byId('editor').hidden=false;window.controls=Object.fromEntries(['description','mgContractor','mgRepeats','mgRepairDays','mgSeverity','state'].map(k=>[k,byId(k)]));ui.mount({version:0});}''')
    page.wait_for_selector('.classic-note-row')
    assert page.locator('.classic-note-row:visible').count()==5
    assert page.locator('.classic-note-type-buttons button').count()==2
    assert not page.locator('#state').is_visible()
    assert page.locator('#classicSeverity').input_value()=='A'
    assert page.locator('#mgRepairDays').input_value()=='1'
    assert page.locator('#mgDeadline').input_value()=='2026-12-10'
    page.locator('[data-type=quality]').click()
    assert page.locator('#mgIssueType').input_value()=='quality'
    page.locator('#description').fill('Loi van khuon\nDong 2')
    page.locator('#mgContractor').fill('To A')
    page.locator('#mgRepairDays').fill('3')
    assert page.locator('#mgDeadline').input_value()=='2026-12-12'
    page.locator('#classicSeverity').fill('d'); assert page.locator('#mgSeverity').input_value()=='critical'
    # Small visual viewport simulates keyboard reducing available area.
    page.screenshot(path='/mnt/data/rc83_note_full.png')
    page.set_viewport_size({'width':393,'height':310})
    page.wait_for_timeout(200)
    r=page.locator('#save').bounding_box();assert r and r['y']>=0 and r['y']+r['height']<=310,r
    assert page.locator('.classic-note-body').evaluate('(e)=>e.scrollHeight>e.clientHeight')
    page.screenshot(path='/mnt/data/rc83_note_keyboard.png')
    page.locator('.classic-note-details').click()
    assert page.locator('.classic-note-body').count()==0
    assert page.evaluate('Object.entries(controls).every(([k,v])=>document.getElementById(k)===v)')
    assert page.locator('#description').input_value()=='Loi van khuon\nDong 2'
    assert page.locator('#mgSeverity').input_value()=='critical'
    assert page.locator('#mgContractor').input_value()=='To A'
    page.evaluate("document.getElementById('mgDeadline').value='2027-01-03';ui.mount({version:2,createdAt:'2026-12-01T00:00:00Z'})")
    assert page.locator('#mgDeadline').input_value()=='2027-01-03'
    page.evaluate('ui.unmount();ui.unmount()')
    assert page.evaluate('Object.entries(controls).every(([k,v])=>document.getElementById(k)===v)')
    browser.close()
print('PASS classic form, real field identity, defaults, type, date, keyboard layout, detail and preserve old deadline')
