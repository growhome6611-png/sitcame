"""Actual mobile HTML, CSS and module graph; mocked role state, no live Firebase."""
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
        src+='''\nwindow.ui918={setup(kind){session={uid:'test',role:kind==='admin'?'admin':'member',...(kind==='company'?{companyIdentity:true,company:{name:'Nguyễn Văn A',title:'Trưởng phòng công trình',department:'Phòng công trình'}}:{})};project='p';drawing='d';joinedRows=[{id:'p',name:'Winner',projectRole:kind==='support'?'support':kind==='manager'?'manager':kind==='invalid'?'INVALID':'engineer',memberName:kind==='company'?'Nguyễn Văn A':'Nguyễn Văn B',title:kind==='company'?'Trưởng phòng công trình':'Kỹ sư trắc đạc',category:kind==='company'?'Phòng công trình':'Kỹ thuật'}];$('body').hidden=false;$('login').hidden=$('anonymous').hidden=true;$('logout').hidden=false;$('notice').textContent='Đã kết nối';$('adminProject').textContent='Winner';$('admin').hidden=kind!=='admin';$('adminToggle').hidden=kind!=='admin';$('who').textContent='Quản trị viên';options($('projects'),joinedRows,'p','Chọn công trình');options($('drawings'),[{id:'d',name:'05污水处理池PDF_01-07.pdf'}],'d','Chọn bản vẽ');roleUI();},roles(){return {edit:canChangePin(null),approve:canApprove(),role:projectRole(),own:canChangePin({createdById:'test',state:'open'}),other:canChangePin({createdById:'other',state:'open'}),closed:canChangePin({createdById:'test',state:'closed'}),del:canDeletePin({createdById:'test',state:'open',version:1})}},companyForm(){$('admin').open=true;$('companyPanel').hidden=false;$('companyName').value='Nguyễn Văn A';$('companyDepartment').value='Phòng công trình';$('companyTitle').value='Trưởng phòng công trình';},fieldForm(){$('admin').open=true;renderPersonal({directory:{engineers:['Nguyễn Văn B'],contractors:['Đội cốt thép']},items:[],generation:0},'p');$('personalRole').value='support';personalFields('Nguyễn Văn B');},async savedCodes(){user={getIdToken:async()=> 'mock'};const staff={id:'staff',name:'Nguyễn Văn B',role:'engineer',title:'Kỹ sư',enabled:true,permanent:true,generation:0,deviceCount:1,maxDevices:3};const ct={id:'company',name:'Nguyễn Văn A',title:'Trưởng phòng',department:'Phòng công trình',enabled:true,permanent:true,deviceCount:2,maxDevices:3};window.calls=[];window.fetch=async(url,opts)=>{const q=JSON.parse(opts.body);window.calls.push(q);let payload;if(q.op==='companyList')payload={items:[ct]};else if(q.op==='companyExport'&&q.profileId==='company')payload={items:[{...ct,code:'CT-'+'A'.repeat(32)}]};else if(q.op==='personalExport'&&q.projectId==='p'&&q.inviteId==='staff')payload={projectName:'Winner',items:[{...staff,code:'ST-'+'B'.repeat(32)}]};else throw Error('unexpected scoped request');return new Response(JSON.stringify(payload),{status:200});};renderPersonal({directory:{engineers:['Nguyễn Văn B'],contractors:[]},items:[staff],generation:0},'p');await loadCompany();},};'''
    cache[path]='data:text/javascript;base64,'+base64.b64encode(src.encode()).decode();return cache[path]
soup=BeautifulSoup((root/'internal.html').read_text(),'html.parser')
assert soup.find(id='projectRoleStatus').parent!=soup.find(id='projects').parent
for t in soup.select('script,link'):t.decompose()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);
    for width in (320,350,390,430,812):
        page=browser.new_page(viewport={'width':width,'height':780},is_mobile=True,has_touch=True,device_scale_factor=1)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(str(soup));page.add_style_tag(path=str(root/'company_portal.css'));page.add_style_tag(path=str(root/'internal_mobile.css'))
        page.evaluate('()=>import('+json.dumps(module('internal.js'))+')')
        for kind in ('admin','support','company','manager','invalid'):
            page.evaluate(f"ui918.setup('{kind}')")
            rect=page.locator('.selector').bounding_box();pr=page.locator('#projects').bounding_box();dr=page.locator('#drawings').bounding_box();status=page.locator('#projectRoleStatus').bounding_box()
            assert rect['x']+rect['width']<=width+1,(width,rect)
            assert pr['width']>=70 and dr['width']>=70,(width,pr,dr)
            assert rect['height']<=115,(width,rect)
            if kind=='admin':assert status is None
            else:
                assert status and status['width']>=width-24 and status['height']<=42,(width,status)
                assert page.locator('#newPin').is_disabled()==(kind in ('support','invalid'))
                rights=page.evaluate('ui918.roles()');assert rights['edit']==(kind in ('company','manager')),rights
                if kind=='manager':assert rights=={'edit':True,'approve':True,'role':'manager','own':True,'other':True,'closed':True,'del':True},rights
                if kind=='invalid':assert rights['role']=='support' and not rights['approve'],rights
                if kind=='company':assert rights=={'edit':True,'approve':False,'role':'company','own':True,'other':False,'closed':False,'del':False},rights
            
        page.evaluate("ui918.setup('admin');ui918.companyForm()")
        assert page.locator('#companyTitle').is_visible()
        assert page.locator('#companyDepartment').is_visible()
        assert page.locator('#rosterTemplate').is_visible() and page.locator('#rosterExportProject').is_visible()
        assert page.locator('#bulkRoster').bounding_box()['width']<=width
        assert page.locator('#personalAlias,#companyAlias,#personalDays,#companyDays,#rosterDays').count()==0
        page.evaluate('ui918.fieldForm()');assert page.locator('#personalTitle').count()==1;assert page.locator('#personalRole').input_value()=='support';assert page.locator('#personalName').input_value()=='Nguyễn Văn B'
        if width==390:
            page.evaluate('ui918.savedCodes()')
            for prefix,code,owner in [('company','CT-'+'A'*32,'Nguyễn Văn A'),('personal','ST-'+'B'*32,'Nguyễn Văn B')]:
                page.locator('#'+prefix+'Rows').get_by_role('button',name='Xem / sao chép mã').click()
                page.locator('#'+prefix+'Output').wait_for(state='visible')
                assert page.locator('#'+prefix+'Code').input_value()==code
                assert owner in page.locator('#'+prefix+'CodeOwner').inner_text()
                page.locator('#'+prefix+'HideCode').click()
                assert page.locator('#'+prefix+'Output').is_hidden() and page.locator('#'+prefix+'Code').input_value()==''
            assert page.evaluate('calls.filter(q=>q.op.endsWith("Export")).length')==2
        assert not errors,errors;page.close()
    browser.close()
print('PASS mobile selector 320/350/390/430/812 px, admin role row hidden, company create/own edit, manager create/edit/approve, invalid and support read-only, independent company department/title and site custom title controls')
