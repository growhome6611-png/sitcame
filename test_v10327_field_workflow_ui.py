"""Responsive field actions, image comparison/import, and project roster in Chromium."""
import ast
from io import BytesIO
from base64 import b64encode
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect

fixture = Path(__file__).with_name("test_v10325_project_offline_ui.py")
nodes = []
for node in ast.parse(fixture.read_text()).body:
    if isinstance(node, ast.With):
        break
    nodes.append(node)
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(fixture), "exec"), globals())

HOOK += r'''
window.fieldUI={
 async ready(){
  for(const item of Offline.list(session.uid))await Offline.remove(session.uid,item.operationId);
  queueStatus();
  const rows=window.serverPages.get('d1:1');
  const states=[['progress','2000-01-01',true],['progress','2099-01-01',true],['closed','2000-01-01',true]];
  rows.forEach((p,i)=>{
   const [state,deadline,hasAfter]=states[i];Object.assign(p,{state,hasAfter,pinCode:String(i+1),x:.23+i*.25,y:.45});
   p.createdById=i===1?session.uid:'another_device';
   p.management.deadline=deadline;
   detailRows.set(p.id,{pin:p,media:{before:offlineJpeg,after:offlineJpeg}});
  });
  $('drawings').value='d1';await openPdf();await new Promise(r=>setTimeout(r,30));
 },
 reviewRole(role){joinedRows[0].projectRole=role;roleUI();},
 queuedReview(){return Offline.list(session.uid).find(r=>r.approveImprovement===true);},
 admin(){
  session={...session,role:'admin',email:'admin@fixture.invalid'};
  $('adminToggle').hidden=false;$('admin').hidden=false;roleUI();
  const existing=window.fetch,stamp='2026-12-17T01:01:00.000Z';
  const row=(id,kind,name,role,extra={})=>({id,kind,name,role,title:'',category:'',status:'Hoạt động',updatedAt:stamp,revision:'1',...extra});
  const members=[row('dev-a','member','Thiết bị nhân sự','engineer',{profileId:'profile-a',shared:true}),
    row('dev-b','member','Nguyễn B','engineer'),row('dev-c','member','Nhà thầu C','contractor',{contractor:'Đội C'})];
  const profiles=[row('profile-a','profile','Nguyễn A','engineer'),row('profile-d','profile','Nguyễn D','support',{status:'Chưa dùng mã riêng trên thiết bị'})];
  window.memberRequests=[];
  window.fetch=async(url,opts={})=>{
   const body=opts.body?JSON.parse(opts.body):{};
   if(!['memberDirectory','memberProfileSave'].includes(body.op))return existing(url,opts);
   memberRequests.push(body);
   const response=data=>new Response(JSON.stringify(data),{status:200});
   const all=body.kind==='profile'?profiles:members;
   if(body.op==='memberDirectory'){
    const offset=body.cursor?all.findIndex(x=>x.id===body.cursor)+1:0;
    const items=all.slice(offset,offset+2);
    return response({items,next:offset+items.length<all.length?items.at(-1).id:null});
   }
   const result=all.find(x=>x.id===body.id);
   Object.assign(result,{name:body.name,role:body.role,title:body.title,category:body.category,revision:'2'});
   return response({ok:true});
  };
 },
 draft(){return draft&&{id:draft.id,before:selectedPhotos.before?.size,after:selectedPhotos.after?.size};}
};
'''

CAMERA_HTML = """<!doctype html><body><button id="openPlan">Plan</button><div id="internalPlanShell" hidden></div><div id="stage"></div>
<script>window.SiteCamClassicCamera={begin(){return true},end(){},stop(){},busy(){return false}};
window.DHApp={openCamera(){}};</script><script src="/internal_classic_shell.js?v=10334"></script></body>"""


def control_state(page):
    return page.evaluate("""() => {
      const ids=['syncNow','offlineQuickPrepare','offlineQuickCheck','fieldDataToggle','syncAutoLabel'];
      const rect=ids.map(id=>document.getElementById(id).getBoundingClientRect());
      return {oneline:rect.every(r=>Math.abs(r.top-rect[0].top)<3),
        tapSize:rect.every(r=>r.width>=40 && r.height>=40),
        fits:rect.at(-1).right<=innerWidth};
    }""")


def jpeg():
    buffer=BytesIO()
    Image.new("RGB",(640,480),"#237fc2").save(buffer,format="JPEG",quality=96)
    return {"name":"ảnh cải thiện đã chụp.jpg","mimeType":"image/jpeg","buffer":buffer.getvalue()}


with sync_playwright() as playwright:
    launch={"args":["--no-sandbox"]}
    if os.environ.get("CHROMIUM_PATH"):
        launch["executable_path"]=os.environ["CHROMIUM_PATH"]
    browser=playwright.chromium.launch(**launch)
    page,errors=fresh(browser,320,{"pages":2,"pinsPerPage":3,"legacy":False})
    page.set_default_timeout(10000)
    page.evaluate("fieldUI.ready()")
    expect(page.locator(".mark[data-lifecycle]")).to_have_count(3)
    assert control_state(page)=={"oneline":True,"tapSize":True,"fits":True}, control_state(page)
    expect(page.locator("#fieldDataDetails")).to_be_hidden()
    page.locator("#fieldDataToggle").click()
    expect(page.locator("#fieldDataDetails")).to_be_visible()
    page.locator("#fieldDataToggle").click()
    assert page.locator(".mark[data-lifecycle]").evaluate_all("els=>els.map(x=>x.dataset.lifecycle)") == ["overdue","improved","accepted"]
    for width in [390,1280]:
        page.set_viewport_size({"width":width,"height":900})
        assert all(control_state(page).values()), control_state(page)
    page.set_viewport_size({"width":390,"height":900})
    print("PASS compact actions and lifecycle labels at mobile and desktop widths",flush=True)

    page.locator(".mark[data-lifecycle=overdue]").click()
    expect(page.locator("#quickEdit")).to_have_count(0)
    expect(page.locator("#quickDelete")).to_be_hidden()
    expect(page.locator("#quickThumb")).to_be_visible()
    page.locator("#quickThumb").click()
    expect(page.locator("#quickLarge")).to_be_visible()
    page.locator("#fieldCompareToggle").click()
    expect(page.locator("#quickAfterLarge")).to_be_visible()
    page.locator("#fieldAfterReplace").click()
    page.locator("#fieldPhotoPicker").set_input_files(jpeg())
    expect(page.locator("#editor")).to_be_visible()
    expect(page.locator("#afterPreview")).to_be_visible()
    assert page.evaluate("fieldUI.draft().after") == len(jpeg()["buffer"])
    expect(page.locator("#quickPhoto")).to_be_hidden()
    page.locator("#cancel").click()
    print("PASS mini image, compare, replace from device in the correct draft",flush=True)

    page.evaluate("fieldUI.reviewRole('support')")
    page.locator(".mark[data-lifecycle=improved]").click()
    expect(page.locator("#quickDelete")).to_be_hidden()
    page.locator("#quickCompare").click()
    expect(page.locator("#fieldApproveLabel")).to_be_hidden()
    page.locator("#quickPhotoClose").click()
    page.evaluate("fieldUI.reviewRole('engineer')")
    page.locator(".mark[data-lifecycle=improved]").click()
    expect(page.locator("#quickDelete")).to_be_visible()
    expect(page.locator("#quickDelete")).to_have_css("background-color","rgb(180, 35, 24)")
    page.locator("#quickCompare").click()
    expect(page.locator("#fieldIssue")).to_contain_text("Lỗi d1")
    expect(page.locator("#fieldContractor")).to_have_text("Nhà thầu A")
    expect(page.locator("#fieldEngineer")).to_have_text("Kỹ sư hiện trường")
    expect(page.locator("#fieldApprove")).to_be_enabled()
    page.locator("#fieldAfterZoom").click()
    expect(page.locator("#fieldZoomView[open]")).to_be_visible()
    expect(page.locator("#fieldZoomImage")).to_have_attribute("alt","Ảnh cải thiện")
    page.keyboard.press("Escape")
    expect(page.locator("#fieldZoomView")).to_be_hidden()
    expect(page.locator("#quickPhoto")).to_be_visible()
    page.locator("#fieldApprove").check()
    expect(page.locator("#quickPhoto")).to_be_hidden()
    expect(page.locator(".mark[data-lifecycle=accepted]")).to_have_count(2)
    approval=page.evaluate("fieldUI.queuedReview()")
    assert approval['state']=='closed' and approval['version']==1 and approval['after']=='',approval
    assert page.evaluate("!apiCalls.some(r=>r.op==='save'&&r.approveImprovement)")
    print("PASS permission-specific controls, photo zoom and durable manual-mode approval",flush=True)

    page.route("**/index.html?pinCamera=1*",lambda route:route.fulfill(body=CAMERA_HTML,content_type="text/html"))
    page.locator(".mark[data-lifecycle=overdue]").click()
    page.locator("#quickBefore").click()
    camera=page.frame_locator('iframe[title="Camera SiteCam"]')
    expect(camera.locator("#classicPinPhotoImport")).to_be_visible()
    camera.locator("#classicPinPhotoImport").click()
    # The capture frame is removed on success. Schedule the change event after
    # the browser has acknowledged the test command to that frame.
    camera.locator("#classicPinBanner input[type=file]").evaluate("""(input, encoded)=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))],'anh-tu-may.jpg',{type:'image/jpeg'}));
      input.files=transfer.files;
      setTimeout(()=>input.dispatchEvent(new Event('change',{bubbles:true})),50);
    }""",b64encode(jpeg()["buffer"]).decode())
    expect(page.locator("#editor")).to_be_visible()
    page.wait_for_function("size => fieldUI.draft()?.before === size",arg=len(jpeg()["buffer"]))
    expect(page.locator("#beforePreview")).to_be_visible()
    page.locator("#cancel").click()
    print("PASS camera imports existing file through the same-origin camera bridge",flush=True)

    page.evaluate("fieldUI.admin()")
    page.locator("#adminToggle").click()
    page.locator("#personnelAdvanced > summary").click()
    expect(page.locator("#membersStatus")).to_have_text("4/4 hồ sơ · 3 thiết bị")
    assert page.evaluate("memberRequests.some(x=>x.kind==='member'&&x.cursor==='dev-b')")
    page.locator("#memberSearch").fill("Nguyen A")
    expect(page.locator("#members .member-card")).to_have_count(1)
    card=page.locator("#members .member-card")
    card.locator("summary").click()
    card.get_by_label("Họ và tên").fill("Nguyễn Minh A")
    card.get_by_label("Loại tài khoản").select_option("supervisor")
    card.get_by_label("Chức vụ").fill("Chỉ huy trưởng")
    card.get_by_role("button",name="Lưu thông tin").click()
    expect(page.locator("#members .member-card").filter(has_text="Nguyễn Minh A")).to_be_visible()
    saved=page.evaluate("memberRequests.filter(x=>x.op==='memberProfileSave').at(-1)")
    assert (saved["id"],saved["kind"],saved["role"],saved["title"])==("profile-a","profile","supervisor","Chỉ huy trưởng"),saved
    assert not errors,errors
    print("PASS administrator paginated roster and linked profile update",flush=True)
    finish(page,errors)
    browser.close()
