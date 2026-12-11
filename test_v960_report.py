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
const source={alive:()=>true,projects:async scope=>projects.filter(p=>!scope.projectId||p.id===scope.projectId),access:async()=>{if(!window.allowed)throw Error('project_forbidden')},drawings:async p=>[{id:'d',name:'Mặt bằng',active:true}],pins:async p=>p==='p1'?a:p==='p4'?[]:b,navigate:r=>window.navigated=r.id};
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
        page.locator('#dashLoad').click();page.locator('.projectCard').first.wait_for();assert page.locator('.projectCard').count()==4
        assert 'Mới: 0' in page.locator('#reportText').input_value()
        assert 'Tổng tồn: 4' in page.locator('#reportText').input_value()
        page.select_option('#reportMode','custom')
        page.locator('#reportFrom').fill('2019-12-31');page.locator('#reportTo').fill('2019-12-31')
        assert 'Mới: 17' in page.locator('#reportText').input_value()
        page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.copied=t}}})")
        page.locator('#reportCopy').click();page.wait_for_function("window.copied?.includes('Mới: 17')")
        page.locator('#reportExport').click();page.locator('#reportDownload').wait_for(state='visible')
        with page.expect_download() as d:page.locator('#reportDownload').click()
        dest=root/'period.xlsx';d.value.save_as(dest);ws=load_workbook(dest).active;assert ws.max_row==6 and ws.max_column==26;assert ws['B6'].value==17 and ws['L6'].value==4 and ws['P6'].value==3 and ws['B6'].data_type=='n'
        page.evaluate('window.allowed=false');page.locator('#reportExport').click();page.wait_for_function("document.getElementById('reportStatus').textContent.includes('project_forbidden')");assert not page.locator('#reportDownload').is_visible();assert page.locator('#reportText').input_value()=='';page.evaluate('window.allowed=true')
        page.select_option('#reportMode','week');assert 'Tổng tồn: 4' in page.locator('#reportText').input_value()
        page.locator('#periodReport').evaluate("n=>n.scrollIntoView({block:'start'})");page.locator('#dashPanel').evaluate('n=>n.scrollTop-=55');page.screenshot(path='/mnt/data/SiteCam_V960_bao_cao_preview.png')
        assert page.locator('#execMetrics .execMetric').count()==4
        assert page.locator('#execRisks .execRisk').count()==7
        assert page.locator('#execRisks button').filter(has_text='Tất cả lỗi ưu tiên').inner_text().endswith('4')
        assert page.locator('#execRisks button').filter(has_text='Đang quá hạn').inner_text().endswith('3')
        page.locator('#execRisks button').filter(has_text='Tất cả lỗi ưu tiên').click();assert page.locator('#dashRows .dashIssue').count()==4
        page.locator('#vendorClear').click()
        page.locator('#execTargets .execTargetGroup').first.get_by_role('button').filter(has_text='Inventech').click();assert page.locator('#dashRows .dashIssue').count()==4;page.locator('#vendorClear').click()
        page.locator('#execExport').click();page.locator('#execDownload').wait_for(state='visible')
        with page.expect_download() as d:page.locator('#execDownload').click()
        dest=root/'priority.xlsx';d.value.save_as(dest);ws=load_workbook(dest).active;assert ws.max_row==5 and ws.max_column==18;assert ws['C2'].data_type=='n';assert len(set(r[3] for r in list(ws.values)[1:]))==4
        page.evaluate('window.allowed=false');page.locator('#execExport').click();page.wait_for_function("document.getElementById('execExportStatus').textContent.includes('project_forbidden')");assert not page.locator('#execDownload').is_visible();page.evaluate('window.allowed=true')
        page.locator('[data-period=today]').click();assert page.locator('#execRisks button').filter(has_text='Tất cả lỗi ưu tiên').inner_text().endswith('0');page.locator('[data-period=all]').click();assert page.locator('#execRisks button').filter(has_text='Tất cả lỗi ưu tiên').inner_text().endswith('4')
        page.locator('#executiveOverview').evaluate("n=>n.scrollIntoView({block:'start'})");page.locator('#dashPanel').evaluate('n=>n.scrollTop-=55');pass
        assert page.locator('.projectCard').filter(has_text='Hạng 1').count()==2
        assert 'Chưa có lỗi ghi nhận' in page.locator('.projectCard').filter(has_text='Ecotextile').inner_text()
        assert 'Chất lượng: 5 lỗi' in page.locator('.projectCard').filter(has_text='Inventech').inner_text()
        page.locator('.projectCard').filter(has_text='Winner').get_by_role('button').click();assert page.locator('#dashRows .dashIssue').count()==5;assert 'Winner' in page.locator('#vendorFocus').inner_text();page.locator('#vendorClear').click()
        page.locator('#projectExport').click();page.locator('#projectDownload').wait_for(state='visible')
        with page.expect_download() as d:page.locator('#projectDownload').click()
        dest=root/'project.xlsx';d.value.save_as(dest);ws=load_workbook(dest).active;assert ws.max_row==5 and ws.max_column==33;assert ws['B2'].value==1 and ws['C2'].value==100 and ws['E2'].data_type=='n'
        page.evaluate('window.allowed=false');page.locator('#projectExport').click();page.wait_for_function("document.getElementById('projectExportStatus').textContent.includes('project_forbidden')");assert not page.locator('#projectDownload').is_visible();page.evaluate('window.allowed=true')
        page.locator('#dashFilters').evaluate('n=>n.open=true');page.locator('#dashSearch').fill('a1');assert page.locator('.projectCard').filter(has_text='Chưa tính điểm: Phạm vi').count()==4;page.locator('#dashSearch').fill('');page.locator('#dashFilters').evaluate('n=>n.open=false')
        page.locator('#projectEval').evaluate("n=>n.scrollIntoView({block:'start'})");page.locator('#dashPanel').evaluate('n=>n.scrollTop-=55');pass
        for w in (320,390,768):
            page.set_viewport_size({'width':w,'height':844});assert page.locator('#dashPanel').evaluate('(n)=>n.scrollWidth<=n.clientWidth+1')
        page.select_option('#dashScope','p:p2');page.locator('#dashLoad').click();page.locator('.projectCard').first.wait_for();assert page.locator('.projectCard').count()==1 and 'Chưa xếp hạng' in page.locator('.projectCard').inner_text()
        assert not errors,errors
        b.close()
print('PASS: periodic report, date ranges, copy, 26-column XLSX, denied export; executive risk counts, deduplication, exact drilldown, period presets, XLSX 18 columns, denied export, project regression, responsive widths.')
