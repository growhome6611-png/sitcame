"""Offline browser integration: actual web editor/report renderer with fake local data; no live Drive."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import mimetypes
root=Path(__file__).parent
html=(root/'index.html').read_text()
marker='window.fieldPlan={close:closePlan'
assert html.count(marker)==1
hook='''window.__issueTest={openPinNoteEditor,closePinNoteEditor,reportSortedItems,reportReviewPins,openReportConfirm,reportRows,drawReportPage,reportWrap,issueType,issueTypeColor,pinVisual,paintPin,matchesIssueScope,RL,reportLayout,reportDetailLines,reportDate,reportDetailValue,setOptions(v){reportOptions=v},setFixture(rows){const id=project();app.state.planRegistry=[{id:'drawing-test',project:id,name:'Test drawing',pages:1}];app.state.planPins=rows.map((p,i)=>({id:'pin'+i,project:id,planId:'drawing-test',page:1,x:.5,y:.5,code:String(i+1),note:'Test',contractor:'Team A',repeats:1,repairDays:1,severity:'medium',foundAt:'2026-12-01',deadline:'2026-12-02',status:'open',...p}));app.state.planActive={[id]:'drawing-test'};currentPlan=app.state.planRegistry[0];app.state.lang='vi';},getPins:pins,descSize:REPORT_DESC_SIZE,line:REPORT_DESC_LINE};'''
html=html.replace(marker,hook+marker)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':390,'height':844},service_workers='block');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  from urllib.parse import urlparse
  u=urlparse(r.request.url)
  if u.netloc!='localhost:8765':return r.abort()
  if u.path in ('/','/index.html'):return r.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
  f=root/u.path.lstrip('/')
  if f.is_file():return r.fulfill(status=200,body=f.read_bytes(),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
  return r.fulfill(status=404,body='not found')
 import re
 def inline_script(m):
  name=m.group(1).split('?')[0];f=root/name
  if f.is_file():return '<script>'+f.read_text().replace('</script','<\\/script')+'</script>'
  return ''
 html=re.sub(r'<script[^>]*src="([^"]+)"[^>]*>\s*</script>',inline_script,html)
 mock="""<script>if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> '11111111-1111-4111-8111-111111111111'});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>null,setItem(){},removeItem(){}}});</script>"""
 html=html.replace('<head>','<head>'+mock,1)
 page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');print('init errors',errors);page.wait_for_function('window.__issueTest',timeout=5000)
 page.evaluate('''()=>{const t=__issueTest;t.setFixture([{note:'Chưa sơn bả'},{issueType:'safety',note:'Thiếu lan can'},{issueType:'quality',status:'closed',note:'Tường nứt'},{issueType:'safety',status:'closed',contractor:'Team B'}]);window.fieldCloud={pinChanged:p=>window.lastChanged=structuredClone(p)};t.openPinNoteEditor(t.getPins()[0]);}''')
 page.locator('.pin-note-type-buttons button[data-type=quality]').click();page.locator('.pin-note-editor .save').click();assert page.evaluate("__issueTest.getPins()[0].issueType")=='quality';assert page.evaluate('lastChanged.issueType')=='quality';assert page.evaluate("JSON.parse(localStorage.getItem('dh_stamp_v2')).planPins[0].issueType")=='quality'
 page.evaluate('__issueTest.openPinNoteEditor(__issueTest.getPins()[0])');assert page.locator('.pin-note-type-buttons button[data-type=quality]').get_attribute('aria-pressed')=='true';page.locator('.pin-note-type-buttons button[data-type=safety]').click();page.locator('.pin-note-editor .cancel').click();assert page.evaluate('__issueTest.getPins()[0].issueType')=='quality'
 assert page.evaluate("__issueTest.issueTypeColor({issueType:'safety',status:'closed'})")=='#dc2626';assert page.evaluate("__issueTest.issueTypeColor({issueType:'quality',status:'open'})")=='#c45b08';assert page.evaluate('__issueTest.issueType({})')=='unclassified'
 page.evaluate("__issueTest.openReportConfirm('pdf')");page.locator('#rcIssueType').select_option('safety');assert '(2)' in page.locator('#rcPins').inner_text();page.locator('#rcStatus').select_option('open');assert '(1)' in page.locator('#rcPins').inner_text();page.locator('#rcStatus').select_option('all');page.locator('#rcContractor').select_option('Team A');assert '(1)' in page.locator('#rcPins').inner_text()
 page.evaluate("__issueTest.setOptions({primary:'vi',secondary:'zh',planId:'drawing-test',issueType:'safety',contractor:'Team A',status:'all',author:'Test'})");assert page.evaluate('__issueTest.reportSortedItems().map(x=>x.code)')==['2'];assert '施工安全问题整改台账' in page.evaluate('__issueTest.RL().title');assert page.evaluate('__issueTest.descSize')==112
 # Verify long reports paginate, do not lose wrapped lines, and render without overflow.
 result=page.evaluate('''()=>{const t=__issueTest,c=document.createElement('canvas');c.width=1684;c.height=2380;const ctx=c.getContext('2d'),pin={...t.getPins()[1],note:'Lỗi an toàn cần sửa ngay. '.repeat(100)};const rows=t.reportRows(ctx,[pin]);ctx.font="400 112px 'Noto Sans', 'DejaVu Sans', 'Noto Sans CJK SC', sans-serif";const expected=t.reportWrap(ctx,pin.note,352,100000);const actual=rows.flatMap(r=>r.description.split('\\n'));let textCalls=[];const orig=ctx.fillText.bind(ctx);ctx.fillText=(str,x,y,w)=>{if(ctx.font.includes('112px')&&x>=868&&x<1234)textCalls.push([str,x,y,w]);orig(str,x,y,w)};for(let i=0;i<rows.length;i++)t.drawReportPage(ctx,[rows[i]],'Test',i,rows.length,[{}]);return {pages:rows.length,complete:JSON.stringify(expected)===JSON.stringify(actual),rendered:JSON.stringify(textCalls.map(x=>x[0]))===JSON.stringify(actual),bounds:textCalls.every(x=>x[1]>=868&&x[1]+x[3]<=1234&&x[2]+136<2145)}}''')
 assert result['pages']>1 and result['complete'] and result['rendered'] and result['bounds'],result
 # Verify compact report dates and actual detail drawing bounds (all seven cells).
 assert page.evaluate("__issueTest.reportDate('2026-12-02T10:00:00Z')")=='02/12'
 assert page.evaluate("__issueTest.reportDate('')")=='—'
 result2=page.evaluate(r'''()=>{const t=__issueTest,c=document.createElement('canvas');c.width=1684;c.height=2380;const ctx=c.getContext('2d'),p={...t.getPins()[0],contractor:'ĐỨC THỊNH 68',engineer:'Nguyễn Văn Đàm',foundAt:'2026-12-02',resolvedAt:'2026-12-05',repeats:1};let calls=[];const orig=ctx.fillText.bind(ctx);ctx.fillText=(str,x,y,w)=>{const m=ctx.getTransform();if(x===0&&m.e>=1248){const sz=Number(ctx.font.match(/(\d+)px/)[1]);calls.push({str,size:sz,x:m.e,y:m.f+y*m.d,bottom:m.f+(y+sz*1.18)*m.d,w:w*m.a});}orig(str,x,y,w)};t.drawReportPage(ctx,t.reportRows(ctx,[p]),'Growin',1,2,[{}]);const cellH=(2240-220-26)/7;return {calls,bounds:calls.every(r=>{const i=Math.floor((r.y-234)/cellH);return i>=0&&i<7&&r.bottom<=234+(i+1)*cellH-12&&r.x+r.w<=1634}),date:calls.some(r=>r.str==='02/12'),done:calls.some(r=>r.str==='05/12'),repeat:calls.some(r=>r.str==='1'&&r.size===136)};}''')
 assert result2['bounds'] and result2['date'] and result2['done'] and result2['repeat'],result2
 print('PASS detail layout',result2)
 # Verify compatibility of the old and new package snapshots.
 assert page.evaluate('''()=>{const p={id:'p',planId:'d',page:1,x:.5,y:.5};const clean=FieldHandover.cleanPin({...p,issueType:'quality'},{pages:1});const old=HandoverMerge.canonical(p),next=HandoverMerge.canonical(clean);return clean.issueType==='quality'&&!('issueType' in old)&&HandoverMerge.validateBase(old,{id:'d',pages:1}).page===1&&HandoverMerge.validateBase(next,{id:'d',pages:1}).issueType==='quality'}''')
 print('PASS browser:',result,'editor save/cancel/persistence, filters, type title, colors, legacy and new handover snapshots.')
 assert not errors,errors
 print('Browser page errors:',errors)
 browser.close()
