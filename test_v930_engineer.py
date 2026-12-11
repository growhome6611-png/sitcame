"""Isolated dashboard UI with simulated permitted Firebase source, real XLSX download."""
import pathlib, tempfile, re, base64, json
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
from openpyxl import load_workbook
ROOT=pathlib.Path(__file__).resolve().parent
html=BeautifulSoup((ROOT/'internal.html').read_text(),'html.parser')
panel=str(html.find(id='dashPanel'))
fixture='''<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/internal_mobile.css"></head><body>'''+panel+'''<script type="module">
import {mountDashboard,vendorEvaluation,vendorOrdered,vendorKey,scanDashboard,engineerEvaluation} from '/internal_dashboard.js';
const day='2020-01-01';const base=(id,name,state,more={})=>({id,page:1,state,description:id,createdAt:'2019-12-31T10:00:00Z',createdBy:id.startsWith('a')?'Nguyễn A':'Trần B',hasBefore:true,hasAfter:state==='closed',management:{contractor:name,deadline:day,engineer:'Nguyễn Văn A',...more}});
const a=[base('a1','Tổ thép','closed'),base('a2','Tổ thép','closed'),base('a3','Tổ thép','closed'),base('a4','Tổ thép','open',{severity:'critical',repeats:2}),base('a5','TỔ THÉP','progress'),base('b1','Tổ thép 2','open',{deadline:''}),base('u1','','open'),{...base('deleted','Tổ thép','closed'),deleted:true}];
const b=Array.from({length:5},(_,i)=>base('z'+i,'Tổ thép','closed'));
const projects=[{id:'p1',name:'Inventech'},{id:'p2',name:'Winner'}];window.allowed=true;
const source={alive:()=>true,projects:async scope=>projects.filter(p=>!scope.projectId||p.id===scope.projectId),access:async()=>{if(!window.allowed)throw Error('project_forbidden')},drawings:async p=>[{id:'d',name:'Mặt bằng',active:true}],pins:async p=>p==='p1'?a:b,navigate:r=>window.navigated=r.id};
const ui=mountDashboard(document.querySelector('#dashPanel'),source);ui.open({projects});window.ui=ui;window.check=async()=>{const snap=await scanDashboard(source,{});const e=vendorEvaluation(snap.rows,snap.at),t=e.items.find(x=>x.projectId==='p1'&&x.name==='Tổ thép');if(snap.rows.length!==12||e.unassigned!==1||e.items.length!==3||t.score!==60||t.serious!==1||t.repeated!==1||t.due.overdue!==2)throw Error(JSON.stringify(e));let overflow=false;try{await scanDashboard(source,{},{limits:{projects:2,drawings:2,pins:20,perDrawing:7}})}catch(e){overflow=true}if(!overflow)throw Error('missing cap');return true};window.ready=true;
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
        page.set_content(fixture.split('<script type="module">')[0]+'</body></html>');page.add_style_tag(path=str(ROOT/'company_portal.css'));page.add_style_tag(path=str(ROOT/'internal_mobile.css'));page.add_script_tag(path=str(ROOT/'internal_zip_vendor.js'));src=fixture.split('<script type="module">')[1].split('</script>')[0].replace("'/internal_dashboard.js'",json.dumps(module('internal_dashboard.js')));page.evaluate('()=>import('+json.dumps('data:text/javascript;base64,'+base64.b64encode(src.encode()).decode())+')');page.wait_for_function('window.ready');assert page.evaluate('window.check()')
        page.locator('#dashLoad').click();page.locator('.vendorCard').first.wait_for();assert page.locator('.vendorCard').count()==3
        assert '60/100' in page.locator('.vendorCard').first.inner_text()
        page.locator('.vendorCard').first.get_by_role('button').click();assert page.locator('#dashRows .dashIssue').count()==5;assert 'Inventech' in page.locator('#vendorFocus').inner_text();page.locator('#vendorClear').click()
        page.select_option('#vendorSort','score');assert 'Winner' in page.locator('.vendorCard').first.inner_text();page.select_option('#vendorView','overdue');assert page.locator('.vendorCard').count()==1
        page.select_option('#vendorView','all');page.locator('#vendorExport').click();page.locator('#vendorDownload').wait_for(state='visible');
        with page.expect_download() as d:page.locator('#vendorDownload').click()
        dest=root/'out.xlsx';d.value.save_as(dest);ws=load_workbook(dest).active;assert ws.max_row==4 and ws.max_column==22;assert ws['A2'].value=='Winner' and ws['P2'].value==100 and ws['C2'].data_type=='n'
        page.evaluate('window.allowed=false');page.locator('#vendorExport').click();page.wait_for_function("document.getElementById('vendorExportStatus').textContent.includes('project_forbidden')");assert not page.locator('#vendorDownload').is_visible();page.evaluate('window.allowed=true')
        page.select_option('#engineerMode','assigned');assert page.locator('.engineerCard').count()==2
        # p1 has 7 assigned, 3 closed, one unset deadline; p2 has 5 closed.
        assert 'Có lỗi tồn chưa đặt hạn' in page.locator('.engineerCard').first.inner_text()
        page.locator('.engineerCard').first.get_by_role('button').click();assert page.locator('#dashRows .dashIssue').count()==7
        page.select_option('#engineerMode','creator');assert page.locator('.engineerCard').count()==3
        assert page.locator('.engineerCard').filter(has_text='Không chấm điểm người tạo').count()==3
        page.locator('.engineerCard').filter(has_text='Nguyễn A').get_by_role('button').click();assert page.locator('#dashRows .dashIssue').count()==5
        page.locator('#vendorClear').click();page.locator('#engineerExport').click();page.locator('#engineerDownload').wait_for(state='visible')
        with page.expect_download() as d:page.locator('#engineerDownload').click()
        dest=root/'engineer.xlsx';d.value.save_as(dest);ws=load_workbook(dest).active;assert ws.max_row==4 and ws.max_column==24;assert ws['D2'].data_type=='n' and ws['R2'].value in (None,'') and ws['C2'].value=='Người tạo ghi nhận'
        page.evaluate('window.allowed=false');page.locator('#engineerExport').click();page.wait_for_function("document.getElementById('engineerExportStatus').textContent.includes('project_forbidden')");assert not page.locator('#engineerDownload').is_visible();page.evaluate('window.allowed=true')
        page.select_option('#engineerMode','assigned');page.locator('#engineerEval').evaluate("n=>n.scrollIntoView({block:'start'})");page.locator('#dashPanel').evaluate('n=>n.scrollTop-=65');page.screenshot(path='/mnt/data/SiteCam_V930_ky_su_preview.png');assert not errors,errors
        page.select_option('#vendorSort','risk');page.locator('#vendorEval').evaluate("n=>n.scrollIntoView({block:'start'})");page.locator('#dashPanel').evaluate('n=>n.scrollTop-=70');assert not errors,errors
        for w in (320,390,768):
            page.set_viewport_size({'width':w,'height':844});assert page.locator('#dashPanel').evaluate('(n)=>n.scrollWidth<=n.clientWidth+1')
        b.close()
print('PASS: contractor regression; assigned engineer / creator independent; 7 assigned vs 5 created; 24-column XLSX; denied export; width 320/390/768.')
