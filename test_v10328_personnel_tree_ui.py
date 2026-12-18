"""Browser verification for the four-branch personnel tree and Excel round trip."""
import ast
import tempfile
from pathlib import Path

from openpyxl import load_workbook, Workbook
from playwright.sync_api import expect

fixture = Path(__file__).with_name("test_v10325_project_offline_ui.py")
nodes = []
for node in ast.parse(fixture.read_text()).body:
    if isinstance(node, ast.With):
        break
    nodes.append(node)
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(fixture), "exec"), globals())

HOOK += r'''
window.personnelUI={
 install(){
  session={...session,role:'admin',email:'owner@example.test',adminOwner:true};
  $('adminToggle').hidden=false;$('admin').hidden=false;roleUI();
  window.rosterCalls=[];
  let serial=4;
  const projects=[{id:'p1',name:'Công trình A'},{id:'p2',name:'Công trình B'}];
  const profile=(id,group,name,extra={})=>({id,group,name,title:'Tổ trưởng',category:'QC',source:group==='admin'?'admin':group==='company'?'company':'project',codeStatus:'none',revision:'1',...extra});
  const rows={
   p1:[profile('s1','field','Kỹ sư mẫu',{projectId:'p1',projectName:projects[0].name,role:'engineer'}),profile('v1','contractor','Đại diện thầu',{projectId:'p1',projectName:projects[0].name,role:'contractor',contractor:'Đội A'}),
    profile('legacy-device','field','Kỹ sư dùng mã cũ',{source:'member',direct:true,status:'Hoạt động',codeStatus:'legacy',projectId:'p1',projectName:projects[0].name,role:'engineer'}),
    profile('hash-only','field','Kỹ sư có mã đời cũ',{codeStatus:'active',projectId:'p1',projectName:projects[0].name,role:'engineer',devices:1})],
   p2:[profile('s2','field','Kỹ sư công trình B',{projectId:'p2',projectName:projects[1].name,role:'supervisor'})],
  };
  const global={owner:true,admin:[profile('owner@example.test','admin','Quản trị chính',{email:'owner@example.test',owner:true,codeStatus:'google'})],
   company:[profile('c1','company','Người quản lý công ty')],projects};
  const subset=(q)=>q.group==='company'?global.company:q.group==='admin'?global.admin:rows[q.projectId];
  const old=window.fetch;
  window.fetch=async(url,opts={})=>{
   const q=opts.body?JSON.parse(opts.body):{};
   if(!q.op?.startsWith('personnel'))return old(url,opts);
   rosterCalls.push(q);
   const res=value=>new Response(JSON.stringify(value),{status:200});
   if(q.op==='personnelOverview')return res(global);
   if(q.op==='personnelProject')return res({rows:rows[q.projectId],directory:{engineers:[],contractors:['Đội A','Đội chưa có hồ sơ']}});
   if(q.op==='personnelSave'){
    const list=subset(q),previous=q.id&&list.find(x=>x.id===q.id);
    if(previous){Object.assign(previous,q,{revision:'2'});return res({id:previous.id});}
    const record=profile(q.email||'profile'+(++serial),q.group,q.name,{...q,projectName:projects.find(p=>p.id===q.projectId)?.name});
    list.push(record);return res({id:record.id});
   }
   if(q.op==='personnelCode'){
    const record=subset(q).find(x=>x.id===q.id);
    if(q.source==='member'&&q.action==='issue'){
     Object.assign(record,{id:'converted-profile',source:'project',direct:false,codeStatus:'active',revision:'2',devices:1});
     return res({code:'ST-'+'C'.repeat(32),row:record,kept:true});
    }
    if(q.id==='hash-only'&&q.action==='view')return res({status:'not_saved',code:''});
    if(q.action==='revoke'){record.codeStatus='none';return res({ok:true});}
    if(q.action!=='view')record.codeStatus='active';
    return res({code:'ST-'+'A'.repeat(32)});
   }
   if(q.op==='personnelRemove'){
    const list=subset(q);list.splice(list.findIndex(x=>x.id===q.id),1);return res({ok:true});
   }
   if(q.op==='personnelMove'){
    const from=subset(q),index=from.findIndex(x=>x.id===q.id);
    from.splice(index,1);const to=q.destination;
    const record=profile('moved'+(++serial),to.group,to.name,{...to,projectName:projects.find(p=>p.id===to.projectId)?.name});
    subset(to).push(record);return res({id:record.id});
   }
   throw Error('Unknown test operation '+q.op);
  };
 }
};
'''

def save_file(page,button,path):
    with page.expect_download() as info:
        button.click()
    info.value.save_as(path)

with tempfile.TemporaryDirectory(prefix="sitecam-tree-") as tmp, sync_playwright() as pw:
    output=Path(tmp)
    launch={"args":["--no-sandbox"]}
    if os.environ.get("CHROMIUM_PATH"):
        launch["executable_path"]=os.environ["CHROMIUM_PATH"]
    browser=pw.chromium.launch(**launch)
    page,errors=fresh(browser,390,{"pages":1,"pinsPerPage":0})
    page.set_default_timeout(10000)
    page.evaluate("personnelUI.install()")
    page.locator("#adminToggle").click()
    panel=page.locator("#personnelTree")
    branches=panel.locator(".personnel-branch")
    expect(branches).to_have_count(4)
    assert branches.locator("summary strong").all_text_contents()==["Quản trị","Quản lý công ty","Quản lý hiện trường","Thầu phụ"]
    assert page.locator("#peopleDirectory").is_hidden()
    for width in (320,390,1280):
        page.set_viewport_size({"width":width,"height":850})
        for selector in ("#personnelTree","#personnelExport","#personnelImport"):
            box=page.locator(selector).bounding_box()
            assert box["x"]>=-.5 and box["x"]+box["width"]<=width+.5,(width,selector,box)
    page.set_viewport_size({"width":390,"height":850})
    panel.locator('[data-group="admin"] > summary').click()
    panel.get_by_role("button",name="+ Thêm thành viên",exact=True).click()
    dialog=panel.locator("#personnelDialog")
    dialog.get_by_label("Họ và tên").fill("Quản trị mới")
    dialog.get_by_label("Chức vụ").fill("Điều hành")
    dialog.get_by_label("Email Google").fill("second@example.test")
    dialog.get_by_role("button",name="Lưu hồ sơ",exact=True).click()
    expect(panel.get_by_role("button",name="Quản trị mới",exact=False)).to_be_visible()
    assert page.evaluate('rosterCalls.some(x=>x.op==="personnelSave" && x.email==="second@example.test")')
    panel.locator('[data-group="field"] > summary').click()
    field=panel.locator('[data-group="field"]')
    field.locator(".personnel-project > summary").filter(has_text="Công trình A").click()
    field.get_by_role("button",name="Kỹ sư dùng mã cũ",exact=False).click()
    expect(dialog.get_by_role("button",name="Chuyển nhóm",exact=True)).to_be_visible()
    dialog.get_by_role("button",name="Cấp mã",exact=True).click()
    expect(dialog.get_by_label("Mã đăng nhập",exact=True)).to_have_value("ST-"+"C"*32)
    expect(dialog.get_by_text("Đã cấp mã riêng và giữ quyền của thiết bị hiện tại.")).to_be_visible()
    dialog.get_by_role("button",name="Xem / sao chép mã",exact=True).click()
    assert page.evaluate('rosterCalls.some(x=>x.source==="project" && x.id==="converted-profile" && x.action==="view")')
    dialog.get_by_role("button",name="Đổi mã",exact=True).click()
    dialog.get_by_role("button",name="Thu hồi mã",exact=True).click()
    expect(dialog.get_by_role("button",name="Cấp mã",exact=True)).to_be_visible()
    dialog.locator("#personnelDialogClose").click()
    expect(field.get_by_role("button",name="Kỹ sư dùng mã cũ",exact=False)).to_have_count(1)
    field.get_by_role("button",name="Kỹ sư có mã đời cũ",exact=False).click()
    dialog.get_by_role("button",name="Xem / sao chép mã",exact=True).click()
    expect(dialog.get_by_text("Mã cũ chưa có bản có thể xem lại.",exact=False)).to_be_visible()
    expect(dialog.get_by_role("button",name="Đổi mã",exact=True)).to_be_visible()
    dialog.locator("#personnelDialogClose").click()
    field.get_by_role("button",name="Kỹ sư mẫu",exact=False).click()
    dialog.get_by_label("Họ và tên").fill("Kỹ sư đổi tên")
    dialog.get_by_label("Quyền hiện trường").select_option("supervisor")
    dialog.get_by_role("button",name="Lưu hồ sơ",exact=True).click()
    expect(field.get_by_role("button",name="Kỹ sư đổi tên",exact=False)).to_be_visible()
    field.get_by_role("button",name="Kỹ sư đổi tên",exact=False).click()
    dialog.get_by_role("button",name="Cấp mã",exact=True).click()
    expect(dialog.get_by_label("Mã đăng nhập",exact=True)).to_have_value("ST-"+"A"*32)
    dialog.get_by_role("button",name="Đổi mã",exact=True).click()
    dialog.get_by_role("button",name="Thu hồi mã",exact=True).click()
    expect(dialog.get_by_role("button",name="Cấp mã",exact=True)).to_be_visible()
    dialog.get_by_role("button",name="Chuyển nhóm",exact=True).click()
    dialog.get_by_label("Nhóm mới").select_option("company")
    dialog.get_by_role("button",name="Xác nhận chuyển nhóm",exact=True).click()
    expect(panel.locator('[data-group="company"]').get_by_role("button",name="Kỹ sư đổi tên",exact=False)).to_be_visible()
    assert page.evaluate('rosterCalls.some(x=>x.op==="personnelMove" && x.destination.group==="company")')
    panel.locator('[data-group="company"]').get_by_role("button",name="Kỹ sư đổi tên",exact=False).click()
    dialog.get_by_role("button",name="Bỏ thành viên",exact=True).click()
    expect(panel.locator('[data-group="company"]').get_by_role("button",name="Kỹ sư đổi tên",exact=False)).to_have_count(0)
    print("PASS four responsive branches, Google admin add, member edit, code actions, transfer and removal",flush=True)

    exported=output/"exported.xlsx"
    save_file(page,panel.get_by_role("button",name="Xuất dữ liệu ra Excel",exact=True),exported)
    book=load_workbook(exported,read_only=True)
    values=list(book["Danh_sach"].values)
    assert values[0][0]=="Cấp" and values[0][9]=="Mã hồ sơ",values[0]
    assert any(row[1]=="Kỹ sư công trình B" for row in values[1:])
    assert ("ST-"+"A"*32) not in str(values)
    book.close()
    file=output/"import.xlsx"
    book=Workbook()
    tab=book.active;tab.title="Danh_sach";tab.append(values[0])
    tab.append(["Thầu phụ","Người nhập từ Excel","Đội trưởng","Công trình B","","Đội mới","BTCT","","Không","",""])
    book.save(file)
    panel.get_by_role("button",name="Nhập dữ liệu từ Excel",exact=True).click()
    dialog.get_by_label("Chọn tệp .xlsx").set_input_files(file)
    expect(dialog.get_by_text("1 hồ sơ mới",exact=False)).to_be_visible()
    assert not page.evaluate('rosterCalls.some(x=>x.name==="Người nhập từ Excel")')
    dialog.get_by_role("button",name="Nhập hồ sơ mới",exact=True).click()
    expect(dialog.get_by_text("Đã thêm 1",exact=False)).to_be_visible()
    assert page.evaluate('rosterCalls.some(x=>x.op==="personnelSave" && x.group==="contractor" && x.name==="Người nhập từ Excel" && x.projectId==="p2")')
    print("PASS real XLSX export, no credential leakage, reviewed import to the selected project",flush=True)
    assert not errors,errors
    finish(page,errors)
    browser.close()
