"""Isolated dashboard UI with simulated permitted Firebase source, real XLSX download."""
import pathlib, tempfile, re, base64, json
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook
ROOT=pathlib.Path(__file__).resolve().parent
html=BeautifulSoup((ROOT/'internal.html').read_text(),'html.parser')
panel=str(html.find(id='dashPanel'))
fixture='''<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/internal_mobile.css"></head><body>'''+panel+'''<script type="module">
import {mountDashboard,vendorEvaluation,vendorOrdered,vendorKey,scanDashboard,engineerEvaluation,projectEvaluation,executiveOverview,execPeriod,periodReport,reportRange,reportExportRows} from '/internal_dashboard.js';
const day='2020-01-01';const base=(id,name,state,more={})=>({id,page:1,state,description:id,createdAt:'2019-12-31T10:00:00Z',createdBy:id.startsWith('a')?'Nguyễn A':'Trần B',hasBefore:true,hasAfter:state==='closed',management:{contractor:name,deadline:day,engineer:'Nguyễn Văn A',issueType:id.startsWith('a')?'quality':id.startsWith('z')?'safety':'progress',...more}});
const a=[base('a1','Tổ thép','closed'),base('a2','Tổ thép','closed'),base('a3','Tổ thép','closed'),base('a4','Tổ thép','open',{severity:'critical',repeats:2}),base('a5','TỔ THÉP','progress'),base('b1','Tổ thép 2','open',{deadline:''}),base('u1','','open'),{...base('deleted','Tổ thép','closed'),deleted:true}];
const b=Array.from({length:5},(_,i)=>base('z'+i,'Tổ thép','closed'));
const projects=[{id:'p1',name:'Inventech'},{id:'p2',name:'Winner'},{id:'p3',name:'Growin'},{id:'p4',name:'Ecotextile'}];window.allowed=true;
window.admin=true;window.sends=0;const source={feishu:()=>window.admin?{status:async()=>({ready:true,projectId:'p1',auto:false}),preview:async args=>({text:'SITECAM / Inventech · Quá hạn: 3',digest:'mock-digest',projectName:'Inventech'}),send:async args=>{if(args.projectId!=='p1'||args.digest!=='mock-digest'||args.confirm!==true)throw Error('bad args');window.sends++;return {state:'sent'}}}:null,alive:()=>true,projects:async scope=>projects.filter(p=>!scope.projectId||p.id===scope.projectId),access:async()=>{if(!window.allowed)throw Error('project_forbidden')},drawings:async p=>[{id:'d',name:'Mặt bằng',active:true}],pins:async p=>p==='p1'?a:p==='p4'?[]:b,navigate:r=>window.navigated=r.id};
const ui=mountDashboard(document.querySelector('#dashPanel'),source);ui.open({projects});window.ui=ui;window.check=async()=>{const snap=await scanDashboard(source,{});const e=vendorEvaluation(snap.rows,snap.at),t=e.items.find(x=>x.projectId==='p1'&&x.name==='Tổ thép');const q=projectEvaluation(snap,snap.rows);const by=id=>q.items.find(x=>x.key===id);if(snap.rows.length!==17||q.eligible!==2||by('p1').score!==null||by('p1').types.quality.total!==5||by('p2').score!==100||by('p3').rank!==1||by('p2').rank!==1||by('p4').score!==null||by('p4').rank!==null||projectEvaluation(snap,snap.rows,{partial:true}).eligible!==0)throw Error(JSON.stringify(q));let overflow=false;try{await scanDashboard(source,{},{limits:{projects:2,drawings:2,pins:20,perDrawing:7}})}catch(e){overflow=true}if(!overflow)throw Error('missing cap');return true};window.reportCheck=async()=>{const snap=await scanDashboard(source,{});const r=periodReport(snap,'2019-12-31','2019-12-31');if(r.total.newCount!==17||r.total.newClosed!==13||r.total.pending!==4||r.total.overdue!==3||r.total.oldPending!==0)throw Error(JSON.stringify(r));const recent=periodReport(snap,'2020-01-01','2020-01-31');if(recent.total.newCount!==0||recent.total.oldPending!==4||recent.total.pending!==4)throw Error('old backlog lost');const earlier=periodReport(snap,'2019-12-01','2019-12-30');if(earlier.total.afterPending!==4)throw Error('after period missing');if(reportRange('lastweek','2026-01-05').join()!=='2025-12-29,2026-01-04'||reportRange('lastmonth','2024-03-01').join()!=='2024-02-01,2024-02-29')throw Error('period');let fail=false;try{periodReport(snap,'2020-02-30','2020-03-01')}catch(e){fail=true}if(!fail)throw Error('invalid date');return true};window.ready=true;
</script></body></html>'''
cache={}
def module(name):
    name=name.split('?')[0].removeprefix('./').lstrip('/')
    if name in cache:return cache[name]
    src=(ROOT/name).read_text()
    src=re.sub(r"(from\s+)(['\"])([^'\"]+)\2",lambda m:m[1]+repr(module(m[3])),src)
    src=re.sub(r"(import\s*\()(?:'|\")([^'\"]+)(?:'|\")\)",lambda m:m[1]+repr(module(m[2]))+')',src)
    cache[name]='data:text/javascript;base64,'+base64.b64encode(src.encode()).decode()
    return cache[name]
with tempfile.TemporaryDirectory() as temp:
    root=pathlib.Path(temp)
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']); page=b.new_page(viewport={'width':390,'height':844},accept_downloads=True); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(fixture.split('<script type="module">')[0]+'</body></html>');page.add_style_tag(path=str(ROOT/'company_portal.css'));page.add_style_tag(path=str(ROOT/'internal_mobile.css'));page.add_script_tag(path=str(ROOT/'internal_zip_vendor.js'));src=fixture.split('<script type="module">')[1].split('</script>')[0].replace("'/internal_dashboard.js'",json.dumps(module('internal_dashboard.js')));page.evaluate('()=>import('+json.dumps('data:text/javascript;base64,'+base64.b64encode(src.encode()).decode())+')');page.wait_for_function('window.ready');assert page.evaluate('window.check()');assert page.evaluate('window.reportCheck()')
        page.select_option('#dashScope','p:p1');page.locator('#dashLoad').click();page.locator('#reportText').wait_for(state='visible');page.locator('#feishuPanel summary').click();page.locator('#feishuPreview').click();page.wait_for_function("document.getElementById('feishuText').value.includes('Inventech')");assert page.locator('#feishuSend').is_enabled();page.locator('#feishuPanel').evaluate("n=>n.scrollIntoView({block:'start'})");page.screenshot(path='/mnt/data/SiteCam_V970_Feishu_preview.png');page.locator('#feishuSend').click();page.wait_for_function("window.sends===1");assert 'xác nhận gửi' in page.locator('#feishuStatus').inner_text();assert page.locator('#feishuSend').is_disabled()
        page.select_option('#dashScope','p:p2');page.locator('#dashLoad').click();page.locator('#reportText').wait_for(state='visible');page.locator('#feishuPreview').click();page.wait_for_function("document.getElementById('feishuStatus').textContent.includes('chưa được cấu hình')");assert page.locator('#feishuSend').is_disabled()
        page.evaluate('window.admin=false');page.select_option('#dashScope','p:p1');page.locator('#dashLoad').click();page.locator('#reportText').wait_for(state='visible');assert not page.locator('#feishuPanel').is_visible();assert not errors,errors
        b.close()
print('PASS: Feishu admin UI preview, confirmation, wrong project, non-admin hidden')
