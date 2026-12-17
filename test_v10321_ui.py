"""V10.3.21: exercise the real UI against local fake API/Firebase state.

No live Firebase, codes or project data are accessed. Run with Python Playwright
and its installed Chromium (or provide CHROMIUM_PATH for a local binary).
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import json
import mimetypes
import os
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
HTML = re.sub(r'<script\b[^>]*>.*?</script\s*>', '', (ROOT / 'internal.html').read_text(), flags=re.S | re.I)
HTML = re.sub(r'<link\b[^>]*>', '', HTML, flags=re.I)
HOOK = r'''
window.multiUI={
 setup(kind='admin',pilot=true){
  stopMultiRefresh?.();stopMultiRefresh=null;sharedRecovery=null;epoch++;closeEditor();deniedProjects.clear();
  session={uid:'device1',role:kind,multiProjectPilot:pilot};user={getIdToken:async()=> 'test-token'};db={};
  // This suite exercises the existing realtime access recovery behavior.
  syncPolicy.setMode(session.uid,'auto');notifications.setAutomatic(true);
  project='p1';drawing='d1';desiredProject='';saveBusy=false;multiBusy=false;pushJump=null;
  joinedRows=[{id:'p1',name:'Cong trinh A',projectRole:'engineer',memberName:'Nhan su test',multiPersonId:'person1',multiRevision:1},{id:'p2',name:'Cong trinh B',projectRole:'support',memberName:'Nhan su test',multiPersonId:'person1',multiRevision:1}];
  const no=()=>{};
  F={collection:(_, ...a)=>a.join('/'),doc:(_, ...a)=>a.join('/'),where:no,limit:no,query:r=>r,
   onSnapshot:(ref,opts,next)=>{if(ref==='sitecamV8Devices/device1/projects')window.projectSnapshot=next;else if(ref==='sitecamV8Projects/p1/drawings')window.drawingSnapshot=next;return no;}};
  $('body').hidden=false;$('admin').hidden=kind!=='admin';$('admin').open=kind==='admin';$('personnelAdvanced').open=kind==='admin';$('multiPanel').open=kind==='admin';$('joinPanel').hidden=kind==='admin';
  $('login').hidden=$('anonymous').hidden=true;$('adminToggle').hidden=kind!=='admin';
  options($('projects'),joinedRows,project,'Chọn công trình');
  peopleData={items:[{id:'person1',name:'Nhan su test',unit:'Dong Hui'},{id:'person2',name:'Nguoi khac',unit:'Dong Hui'}],links:[{personId:'person1',projectId:'p1',inviteId:'i1'},{personId:'person1',projectId:'p2',inviteId:'i2'}]};peopleProject='p1';
  options($('peopleSelect'),peopleData.items,'person1','Tạo người mới');showPerson();roleUI();
  window.calls=[];window.pendingResolve=null;window.holdOp='';window.testError='';window.accessRole='engineer';window.accessError='';window.drawingSnapshot=null;
  window.statusRecord={enabled:false,revision:0,deviceCount:0,maxDevices:3,projects:[{projectId:'p1',name:'Cong trinh A',inviteId:'i1',role:'engineer',title:'Ky su',eligible:true},{projectId:'p2',name:'Cong trinh B',inviteId:'i2',role:'support',title:'Ho tro',eligible:true}],devices:[]};
  window.fetch=async(url,opts)=>{
   const q=JSON.parse(opts.body);window.calls.push(q);let r;
   if(window.holdOp===q.op)r=await new Promise(resolve=>window.pendingResolve=resolve);
   else if(window.testError)r={error:window.testError};
   else if(q.op==='multiStatus')r={...window.statusRecord};
   else if(q.op==='multiIssue'){window.statusRecord={...window.statusRecord,enabled:true,revision:window.statusRecord.revision+1};r={...window.statusRecord,code:'ST-'+'A'.repeat(32)};}
   else if(q.op==='multiRevoke'){window.statusRecord={...window.statusRecord,enabled:false,revision:window.statusRecord.revision+1,devices:[],deviceCount:0};r={...window.statusRecord};}
   else if(q.op==='multiDeviceRevoke'){window.statusRecord={...window.statusRecord,deviceCount:window.statusRecord.deviceCount-1,devices:window.statusRecord.devices.filter(d=>d.uid!==q.uid)};r={...window.statusRecord};}
   else if(q.op==='peopleUnlink'){peopleData.links=peopleData.links.filter(l=>!(l.personId===q.personId&&l.projectId===q.projectId&&l.inviteId===q.inviteId));r={ok:true};}
   else if(q.op==='peopleList')r=peopleData;
   else if(q.op==='personalList')r={items:[]};
   else if(q.op==='memberDirectory')r={items:[],next:null};
   else if(q.op==='personnelOverview')r={owner:true,admin:[],company:[],projects:[]};
   else if(q.op==='multiRefresh')r={multi:true,personId:'person1',projects:[]};
   else if(q.op==='projectAccess')r=window.accessError?{error:window.accessError}:{project:{id:q.projectId,name:'Cong trinh A'},projectRole:window.accessRole};
   else if(q.op==='join')r=window.joinResult||{multi:true,personId:'person1',revision:1,projects:[{projectId:'p1',name:'Cong trinh A',projectRole:'engineer'},{projectId:'p2',name:'Cong trinh B',projectRole:'support'}],projectId:'p1',name:'Cong trinh A',memberName:'Nhan su test',deviceCount:2,maxDevices:3,excludedCount:0};
   else throw Error('Unexpected test request: '+q.op);
   return new Response(JSON.stringify(r),{status:r.error?409:200});
  };
 },
 state(){return {project,desiredProject,role:projectRole(),denied:deniedProjects.has(project),catalog:catalog.map(x=>x.id),multiRecord,multiBusy,draft:!!draft,pendingRows:pendingRows.slice(),text:$('description').value,photos:!!selectedPhotos.before};},
 dirty(){edit({id:'pin1',page:1,x:.4,y:.5,version:1,description:'old',state:'open'});$('description').value='Ghi chu chua luu';$('mgContractor').value='Nha thau X';pendingRows=[{operationId:'queued1',projectId:'p1',drawingId:'d1',pinId:'pending1',description:'queued'}];selectedPhotos.before=new Blob(['test'],{type:'image/jpeg'});},
 revoke(){projectError(Error('project_forbidden'));},
 snapshot(rows){window.projectSnapshot({metadata:{fromCache:false},docs:rows.map(data=>({data:()=>data}))});},
 watch(){watchProjects();},
 refresh(){watchMultiMembership();},
 recover(){return recoverDeniedSharedProject();},
 drawings(){window.drawingSnapshot({metadata:{fromCache:false},docs:[{data:()=>({id:'d1',name:'Ban ve A',active:true,size:123})}]});},
 stop(){stopMultiRefresh?.();stopProjects?.();},
 finishSave(){setSaveBusy(false);},
};
'''


def route_local(route):
    path = unquote(urlparse(route.request.url).path)
    if path == '/test.html':
        route.fulfill(body=HTML, content_type='text/html');return
    candidate = (ROOT / path.lstrip('/')).resolve()
    if not candidate.is_relative_to(ROOT) or not candidate.is_file():
        route.fulfill(status=404, body='Test resource unavailable');return
    content = candidate.read_text() if candidate.suffix in ('.js','.mjs','.css','.html','.json') else None
    if path == '/internal.js':
        content += '\n' + HOOK
    mime = 'text/javascript' if candidate.suffix in ('.js','.mjs') else mimetypes.guess_type(str(candidate))[0] or 'application/octet-stream'
    route.fulfill(body=content if content is not None else candidate.read_bytes(), content_type=mime)


with sync_playwright() as pw:
    launch = {'args':['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):
        launch['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = pw.chromium.launch(**launch)
    for width in (390, 1280):
        page = browser.new_page(viewport={'width':width,'height':850}, is_mobile=width<500)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        page.route('**/*', route_local)
        page.goto('http://sitecam.test/test.html')
        page.add_style_tag(path=str(ROOT/'company_portal.css'))
        page.add_style_tag(path=str(ROOT/'internal_mobile.css'))
        page.evaluate("()=>import('/internal.js')")
        page.evaluate('multiUI.setup()')
        page.locator('#multiLoad').click()
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiIssue').is_enabled()
        assert page.locator('#multiRevoke').is_disabled()
        assert 'Cong trinh A' in page.locator('#multiProjects').inner_text()
        assert 'Kỹ sư' in page.locator('#multiProjects').inner_text()
        assert 'chỉ xem' in page.locator('#multiProjects').inner_text()
        page.locator('#multiIssue').click()
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiIssue').is_disabled(), 'stateful button re-enabled after issue'
        assert page.locator('#multiReplace').is_enabled()
        assert page.locator('#multiCode').input_value() == 'ST-'+'A'*32
        page.locator('#multiHide').click()
        assert page.locator('#multiCode').input_value() == ''
        page.locator('#multiRevoke').click()
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiIssue').is_enabled()
        assert page.locator('#multiRevoke').is_disabled()

        # Error does not leave mutating controls active with stale revisions.
        page.evaluate("window.testError='multi_stale_revision'")
        page.locator('#multiIssue').click()
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiIssue').is_disabled()
        assert 'Kiểm tra lại trạng thái' in page.locator('#multiStatus').inner_text()
        page.evaluate("window.testError='';window.statusRecord={...statusRecord,enabled:true,deviceCount:2,devices:[{uid:'device1'},{uid:'device2'}]}")
        page.locator('#multiLoad').click()
        page.wait_for_function('!multiUI.state().multiBusy')
        page.get_by_role('button',name='Thu hồi thiết bị 1',exact=True).click()
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.evaluate('calls.filter(q=>q.op==="multiDeviceRevoke")[0].uid') == 'device1'
        assert '1/3 thiết bị' in page.locator('#multiStatus').inner_text()
        assert 'device2' in page.locator('#multiDevices').inner_text()
        panel = page.locator('#multiPanel').bounding_box()
        assert panel['x'] >= 0 and panel['x']+panel['width'] <= width+1, panel

        # Selecting another person while issue is in flight cannot reveal old code.
        page.evaluate("window.holdOp='multiIssue'")
        page.locator('#multiReplace').click()
        page.wait_for_function('!!pendingResolve')
        page.select_option('#peopleSelect','person2')
        page.evaluate("pendingResolve({enabled:true,revision:9,deviceCount:0,maxDevices:3,code:'ST-'+'B'.repeat(32)})")
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiOutput').is_hidden()
        assert page.locator('#multiCode').input_value() == ''
        assert page.locator('#multiIssue').is_disabled()

        # Closing panel while a code request is pending also cancels display.
        page.evaluate("window.holdOp='';multiUI.setup()")
        page.locator('#multiLoad').click();page.wait_for_function('!multiUI.state().multiBusy')
        page.evaluate("window.holdOp='multiIssue'")
        page.locator('#multiIssue').click();page.wait_for_function('!!pendingResolve')
        page.evaluate("document.getElementById('multiPanel').open=false")
        page.wait_for_function('multiUI.state().multiRecord===null')
        page.evaluate("pendingResolve({enabled:true,revision:1,deviceCount:0,maxDevices:3,code:'ST-'+'C'.repeat(32)})")
        page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiCode').input_value() == ''


        # A corrupt directory remains visible while emergency revocation stays usable.
        page.evaluate('multiUI.setup();window.statusRecord={...statusRecord,enabled:true,revision:1,deviceCount:1,devices:[{uid:"device1"}],projects:[],projectWarning:"multi_project_ambiguous"}')
        page.locator('#multiLoad').click();page.wait_for_function('!multiUI.state().multiBusy')
        assert 'Cần kiểm tra liên kết' in page.locator('#multiStatus').inner_text()
        assert 'vẫn có thể thu hồi' in page.locator('#multiProjects').inner_text()
        assert 'Chưa liên kết hồ sơ' not in page.locator('#multiProjects').inner_text()
        assert page.locator('#multiRevoke').is_enabled()
        assert page.get_by_role('button',name='Thu hồi thiết bị 1',exact=True).is_enabled()

        # Gated environment still permits status reads, never enables mutations.
        page.evaluate('multiUI.setup("admin",false)')
        page.locator('#multiLoad').click();page.wait_for_function('!multiUI.state().multiBusy')
        assert page.locator('#multiIssue').is_disabled()
        assert page.locator('#peopleLinks button').first.is_disabled()

        # Per-project unlink is explicitly scoped, leaves the other link intact.
        page.evaluate('multiUI.setup()')
        page.locator('#peopleLinks button').first.click()
        page.wait_for_function('calls.some(q=>q.op==="peopleList")')
        assert page.evaluate('calls.find(q=>q.op==="peopleUnlink")') == {'op':'peopleUnlink','personId':'person1','projectId':'p1','inviteId':'i1'}
        page.wait_for_function('document.querySelectorAll("#peopleLinks button").length===1')
        assert 'Cong trinh B' in page.locator('#peopleLinks').inner_text()

        # Shared join preserves the existing picker and roles from authoritative rows.
        page.evaluate('multiUI.setup("member")')
        page.locator('#joinCode').fill('ST-'+'A'*32)
        page.locator('#join').click()
        page.wait_for_function('calls.some(q=>q.op==="join")')
        page.wait_for_function('document.getElementById("notice").textContent.includes("2 công trình")')
        assert 'undefined' not in page.locator('#notice').inner_text()
        page.select_option('#projects','p2')
        assert page.evaluate('multiUI.state().role') == 'support'
        assert page.locator('#newPin').is_disabled()
        page.select_option('#projects','p1')
        assert page.evaluate('multiUI.state().role') == 'engineer'
        assert page.locator('#newPin').is_enabled()

        # Membership reconciliation is server-derived, scoped to active pilot members.
        page.evaluate('multiUI.setup("member");multiUI.refresh()')
        page.wait_for_function('calls.some(q=>q.op==="multiRefresh")')
        assert page.evaluate('calls.find(q=>q.op==="multiRefresh")') == {'op':'multiRefresh'}
        page.evaluate('multiUI.setup("member",false);multiUI.refresh()')
        assert page.evaluate('calls.length') == 0
        page.evaluate('multiUI.setup("admin");multiUI.refresh()')
        page.wait_for_function('calls.some(q=>q.op==="personnelOverview")')
        assert page.evaluate('calls.every(q=>q.op==="personnelOverview" || q.op==="memberDirectory" && q.projectId==="p1")')
        assert not page.evaluate('calls.some(q=>q.op==="multiRefresh")')

        # Legacy single-project join still reports the project name.
        page.evaluate('multiUI.setup("member",false);window.joinResult={projectId:"p1",name:"Cong trinh A",memberName:"Legacy"}')
        page.locator('#joinCode').fill('ST-'+'D'*32)
        page.locator('#join').click()
        page.wait_for_function('document.getElementById("notice").textContent.includes("Đã tham gia Cong trinh A")')
        page.evaluate('window.joinResult=null')


        # Existing legacy memberships receive clear, non-destructive join advice.
        page.evaluate('multiUI.setup("member");window.testError="multi_no_eligible_projects"')
        page.locator('#joinCode').fill('ST-'+'E'*32)
        page.locator('#join').click()
        page.wait_for_function('document.getElementById("notice").textContent.includes("tiếp tục dùng phiên hiện tại")')
        assert 'không tự chuyển sang mã chung' in page.locator('#notice').inner_text()
        assert page.locator('#joinCode').input_value() == 'ST-'+'E'*32

        # Revocation retains unsaved note/photo and queued work while denying edits.
        page.evaluate('multiUI.setup("member");multiUI.dirty();multiUI.watch()')
        before = page.evaluate('multiUI.state()')
        page.evaluate('multiUI.snapshot([{id:"p2",projectName:"Cong trinh B",name:"Nhan su test",projectRole:"support",multiPersonId:"person1",active:true,blocked:false}])')
        after = page.evaluate('multiUI.state()')
        assert after['draft'] and after['photos'] and after['text']==before['text']
        assert after['pendingRows']==before['pendingRows']
        assert after['project']=='p1' and after['role']=='support'
        assert page.locator('#editor').is_visible()
        assert page.locator('#description').is_disabled() and page.locator('#save').is_disabled()
        page.evaluate('multiUI.finishSave()')
        assert page.locator('#save').is_disabled(), 'save completion must not restore revoked permissions'
        page.evaluate('multiUI.stop()')

        # Reconcile a changed role after stale readers were denied, preserving a dirty note.
        page.evaluate('multiUI.setup("member");multiUI.dirty();multiUI.watch();multiUI.revoke();window.accessRole="manager"')
        before = page.evaluate('multiUI.state()')
        assert before['denied']
        page.evaluate('multiUI.snapshot([{id:"p1",projectName:"Cong trinh A",name:"Nhan su test",projectRole:"manager",multiPersonId:"person1",multiRevision:1,active:true,blocked:false}])')
        page.wait_for_function('!multiUI.state().denied')
        page.evaluate('multiUI.drawings()')
        after = page.evaluate('multiUI.state()')
        assert after['role']=='manager' and after['catalog']==['d1']
        assert after['draft'] and after['photos'] and after['text']==before['text']
        assert after['pendingRows']==before['pendingRows']
        assert page.locator('#save').is_enabled()
        assert page.locator('#drawings').input_value()=='d1'

        # A stale API role cannot clear denied state for a newer mirror role.
        page.evaluate('multiUI.revoke();window.accessRole="engineer"')
        page.evaluate('multiUI.snapshot([{id:"p1",projectName:"Cong trinh A",name:"Nhan su test",projectRole:"support",multiPersonId:"person1",multiRevision:1,active:true,blocked:false}])')
        page.evaluate('multiUI.recover()')
        assert page.evaluate('multiUI.state().denied')
        page.evaluate('window.accessRole="support";multiUI.recover()')
        assert not page.evaluate('multiUI.state().denied')
        assert page.locator('#save').is_disabled()
        assert page.evaluate('multiUI.state().draft')
        assert 'Quyền mới chỉ cho xem' in page.locator('#saveFeedback').inner_text()
        # A later refresh also rechecks a denied row when its mirror did not emit again.
        page.evaluate('multiUI.revoke();multiUI.refresh()')
        page.wait_for_function('!multiUI.state().denied')
        assert page.evaluate('multiUI.state().draft')
        page.evaluate('multiUI.stop()')
        assert not errors, errors
        page.close()
    browser.close()
print('PASS V10.3.21 UI at 390/1280px: shared/legacy join, project roles, issue/revoke/device revoke/unlink, gate, directory warnings, legacy advice, stale/closed-panel responses, role recovery and revocation preserve draft/photo/outbox.')
