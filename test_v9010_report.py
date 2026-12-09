from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('<html><body></body></html>')
    page.add_script_tag(path=str(root/'sitecam-pdf-lib.js'))
    page.add_script_tag(path=str(root/'contractor_stats.js'))
    for filename in ['internal_management.mjs','internal_pin_style.mjs','internal_legacy_report.mjs','internal_report.js']:
        import re
        source=(root/filename).read_text()
        source=re.sub(r'^import .*?;\s*$', '',source,flags=re.M)
        source=re.sub(r'\bexport (?=(?:async )?function|const |let )','',source)
        source=source.replace("await import('./contractor_stats.js');",'')
        # Use the identical functions in distinct scopes, preserving imports as explicit globals.
        names={'internal_management.mjs':'current,dayVN,levels,types,overdue','internal_pin_style.mjs':'drawPin,normalizeStyle,pinVisual,paintPin','internal_legacy_report.mjs':'createClassicRenderer,adaptPin','internal_report.js':'buildReport,landscapeIssuePages,layoutLandscapeInfo'}[filename]
        page.add_script_tag(content='(()=>{'+source+';Object.assign(window,{'+names+'});})();')
    result=page.evaluate('''async()=>{
      const c=document.createElement('canvas');c.width=800;c.height=500;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,800,500);ctx.strokeStyle='#333';for(let i=50;i<800;i+=50){ctx.strokeRect(i,50,40,400);}const photo=c.toDataURL('image/jpeg');
      const meta={project:'Winner (thử nghiệm)',drawing:'Mặt bằng A',at:'2026-12-09T03:00:00Z'};
      const pin={id:'p1',version:1,reportNo:'1VT',page:1,x:.5,y:.5,description:'Ván khuôn chưa được gia cố chắc chắn. Yêu cầu bổ sung thanh chống.',state:'open',createdAt:'2026-12-08T00:00:00Z',hasBefore:true,management:{issueType:'safety',severity:'high',contractor:'Tổ đội ván khuôn',deadline:'2026-12-09',engineer:'Kỹ sư A'}};
      const opts={meta,items:[{pin,translation:'模板尚未加固。'}],detail:async p=>({pin:p,media:{before:photo}}),planFor:async()=>c,alive:()=>true,progress:()=>{},layout:'landscape',quality:'fast'};
      const blocks=[{label:'施工单位 / Nhà thầu',value:'Tổ đội ván khuôn'},{label:'发现日期 / Ngày phát hiện',value:'8/12/2026'},{label:'整改期限 / Hạn hoàn thành',value:'09/12/2026'},{label:'状态 / Tình trạng',value:'未处理 / Chưa xử lý'},{label:'完成日期 / Ngày hoàn thành',value:'—'},{label:'问题类型 / Loại lỗi',value:'An toàn / 安全 · C'},{label:'工程师 / Kỹ sư',value:'Kỹ sư A'},{label:'问题描述 / Nội dung lỗi',value:pin.description,emphasis:true},{label:'补充译文 / Bản dịch',value:'模板尚未加固。',emphasis:true}];
      const fit=layoutLandscapeInfo(ctx,blocks,862,463);
      if(fit.length!==1||!fit[0].rows.some(r=>r.bold&&r.size>29)||!fit[0].rows.some(r=>!r.bold&&r.size>25))throw Error('Adaptive sizing failed');
      for(const items of [blocks,[{label:'Nội dung',value:'Dài '.repeat(1000),emphasis:true}],[{label:'Nội dung',value:'A',emphasis:true}]]){
        const pages=layoutLandscapeInfo(ctx,items,862,463);for(const pg of pages){const height=pg.rows.reduce((h,r)=>h+r.step,0)+pg.extra*(pg.rows.length-1);if(height>463.01)throw Error('Height overflow');for(const r of pg.rows){ctx.font=(r.bold?'bold ':'')+r.size+'px Arial, "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", sans-serif';if(ctx.measureText(r.text).width>862.1)throw Error('Width overflow');}}
      }
      const data=await buildReport({...opts,format:'pdf'});const doc=await PDFLib.PDFDocument.load(await data.blob.arrayBuffer());const pg=doc.getPage(0);if(doc.getPageCount()!==1||Math.abs(pg.getWidth()-841.89)>.1||Math.abs(pg.getHeight()-595.28)>.1)throw Error('Not A4 landscape');
      const jpg=await buildReport({...opts,format:'png'});if(jpg.ext!=='jpg'||jpg.blob.type!=='image/jpeg')throw Error('Wrong image format');
      let png;await landscapeIssuePages(meta,pin,{before:photo},c,1,1,'模板尚未加固。',null,async canvas=>{png=canvas.toDataURL('image/png')},()=>true,null,'fast','');
      const long={...pin,description:'Nội dung dài không được cắt. '.repeat(75)};const out=await buildReport({...opts,items:[{pin:long}],format:'pdf'});if(out.count<2)throw Error('Long description not paginated');
      let stale=false;try{await buildReport({...opts,detail:async p=>({pin:{...p,version:2},media:{before:photo}}),format:'pdf'})}catch(e){stale=e.message.includes('Ghim vừa thay đổi')}if(!stale)throw Error('Version guard failed');
      const old=await buildReport({...opts,layout:'modern',format:'pdf'});if(old.count!==1)throw Error('Old report broken');
      return {count:data.count,longPages:out.count,bytes:data.blob.size,factFont:fit[0].rows[0].size,descriptionFont:fit[0].rows.find(r=>r.bold).size,png};
    }''')
    import base64
    Path('/mnt/data/SiteCam_V9010_A4_preview.png').write_bytes(base64.b64decode(result.pop('png').split(',')[1]))
    print('PASS A4 landscape, JPG, long-text pagination, old layout and version guard:',result)
    browser.close()
server.shutdown()
