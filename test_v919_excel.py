from pathlib import Path
import base64, io, json
from playwright.sync_api import sync_playwright
from openpyxl import Workbook,load_workbook
root=Path(__file__).parent
source=(root/'internal_roster_excel.mjs').read_text()
headers=['Công trình','Nhóm quyền','Họ tên','Nhà thầu','Phòng ban / Phân loại','Chức vụ','Xem toàn bộ PDF','Mã quản lý']
wb=Workbook();ws=wb.active;ws.title='Danh_sach';ws.append(headers)
ws.append(['Winner','Giám đốc hạng mục','Nguyễn Văn A','','Thi công','Giám đốc','Không','DHINVENTECHQL01'])
ws.append(['Winner','Nhà thầu','Đại diện B','Tổ thép','Cốt thép','Đội trưởng','Có','DHINVENTECHNT01'])
ws.append(['','Cấp công ty','Trần Văn C','','Phòng công trình','Trưởng phòng','','DHPCT01'])
f=io.BytesIO();wb.save(f)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=b.new_page()
 page.set_content('<html><head></head><body></body></html>');page.add_script_tag(path=str(root/'internal_zip_vendor.js'))
 url='data:text/javascript;base64,'+base64.b64encode(source.encode()).decode()
 out=page.evaluate('''async ({url,bytes})=>{const m=await import(url),file=new File([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],'roster.xlsx');const rows=await m.readRoster(file),res=m.validateRoster(rows,[{id:'winner',name:'Winner'}]);if(res.groups.length!==2||res.preview.length!==3||!res.groups[0].rows[1].fullDrawings||res.groups[0].rows[0].alias!=='DHINVENTECHQL01'||res.groups[1].rows[0].alias!=='DHPCT01')throw Error('bad parsed rows');let rejected=0;for(const list of [[rows[0],rows[0]],[{...rows[0],values:['Wrong',...rows[0].values.slice(1)]}],[{...rows[0],values:['Winner','admin',...rows[0].values.slice(2)]}]])try{m.validateRoster(list,[{id:'winner',name:'Winner'}]);}catch{rejected++;}if(rejected!==3)throw Error('validation');const encode=async blob=>{const a=new Uint8Array(await blob.arrayBuffer());return btoa(Array.from(a,v=>String.fromCharCode(v)).join(''));};return {template:await encode(await m.workbook(m.HEADERS,[])),exported:await encode(await m.workbook(['Họ tên','Mã đăng nhập','Link'],[['=1+1','ST-TEST','https://example.com/#join=ST-TEST'],['<>&中文','NT-TEST','']]))};}''',{'url':url,'bytes':base64.b64encode(f.getvalue()).decode()})
 b.close()
for key in ['template','exported']:
 raw=base64.b64decode(out[key]);check=load_workbook(io.BytesIO(raw));s=check['Danh_sach'];assert s.freeze_panes=='A2'
 if key=='template':assert [x.value for x in s[1]]==headers
 else:assert s['A2'].value=='=1+1' and s['A2'].data_type=='s' and s['A3'].value=='<>&中文'
 if key=='template' and __name__=='__main__': (Path('/mnt/data')/'SiteCam_Mau_nhap_nhan_su_V919.xlsx').write_bytes(raw)
print('PASS real XLSX import/export, Vietnamese text, validation, formula-safe literal exports, workbook read by openpyxl')
