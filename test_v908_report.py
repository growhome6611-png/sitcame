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
        names={'internal_management.mjs':'current,dayVN,levels,types,overdue','internal_pin_style.mjs':'drawPin,normalizeStyle,pinVisual,paintPin','internal_legacy_report.mjs':'createClassicRenderer,adaptPin','internal_report.js':'buildReport'}[filename]
        page.add_script_tag(content='(()=>{'+source+';Object.assign(window,{'+names+'});})();')
    result=page.evaluate('''async()=>{const c=document.createElement('canvas');c.width=800;c.height=500;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,800,500);ctx.strokeStyle='#333';for(let i=50;i<800;i+=50){ctx.strokeRect(i,50,40,400);}const photo=c.toDataURL('image/jpeg');const meta={project:'Dự án thử nghiệm',drawing:'Mặt bằng A',at:'2026-12-09T03:00:00Z'};const pin=(id,n)=>({id,version:1,reportNo:n+"AB",page:1,x:.3*n,y:.5,description:'Ván khuôn chưa gia cố',state:n===1?'open':'closed',createdAt:'2026-12-08T00:00:00Z',resolvedAt:n===2?'2026-12-09T00:00:00Z':'',hasBefore:true,hasAfter:n===2,management:{issueType:n===1?'safety':'quality',severity:n===1?'critical':'high',contractor:'Tổ A',repeats:1,repairDays:1,deadline:'2026-12-09',engineer:'Kỹ sư A'}});const items=[{pin:pin('p1',1),translation:'模板未加固'},{pin:pin('p2',2),translation:''}];let inFlight=0,max=0,started=0,overlap=false;const detail=async p=>{started++;inFlight++;max=Math.max(max,inFlight);await new Promise(r=>setTimeout(r,60));inFlight--;return {pin:p,media:{before:photo,after:p.hasAfter?photo:''}}};const renderer=createClassicRenderer(meta,{quality:'fast',author:'Kỹ sư A',includeStats:true,issueType:'all'});const rows=renderer.rows(items.map(i=>adaptPin(i.pin,i.translation)));const im=new Image();im.src=photo;await im.decode();const shot=renderer.render(rows[0],0,rows.length,{before:im,after:null});const png=shot.toDataURL('image/png');const data=await buildReport({meta,items,detail,planFor:async()=>{overlap=started===2;return c},alive:()=>true,progress:()=>{},format:'pdf',layout:'classic',quality:'fast',includeStats:true});const doc=await PDFLib.PDFDocument.load(await data.blob.arrayBuffer());if(max!==2||!overlap)throw Error('No parallel detail before map');if(doc.getPageCount()!==data.count||data.count<4)throw Error('Missing pages');if(pinVisual(items[0].pin,normalizeStyle()).shape!=='triangle'||pinVisual(items[1].pin,normalizeStyle()).shape!=='square')throw Error('Shape mismatch');let stale=false;try{await buildReport({meta,items:items.slice(0,1),detail:async p=>({pin:{...p,version:2},media:{before:photo}}),planFor:async()=>c,alive:()=>true,progress:()=>{},format:'pdf',includeStats:false,layout:'classic'})}catch(e){stale=e.message.includes('Ghim vừa thay đổi')}if(!stale)throw Error('Version guard failed');return {count:data.count,max,bytes:data.blob.size,png};}''')
    import base64
    Path('/mnt/data/v908_report_preview.png').write_bytes(base64.b64decode(result.pop('png').split(',')[1]))
    print('PASS report PDF and contractor summary, parallel reads, version guard, shapes:',result)
    browser.close()
server.shutdown()
