"""Render actual PDF/image reports from immutable synthetic local data.

Run with Python Playwright, PyMuPDF and Pillow; set CHROMIUM_PATH if needed.
All browser requests are served from this checkout. No Firebase/user data is used.
"""
from pathlib import Path
from urllib.parse import urlparse, unquote
import base64
import io
import json
import mimetypes
import os
import tempfile
import zipfile

import fitz
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
AUTHOR = 'Nguyễn Minh An 王明'
LOCAL_NOTE = '本机数据未同步 / Có dữ liệu trên máy chưa đồng bộ'
FIXTURE = '<!doctype html><meta charset="utf-8"><title>Local report rendering</title>'
JS = r'''async ({layout,format,quality='fast',pending=true,long=false}) => {
 const {buildReport}=await import('/internal_report.js');
 const assert=(ok,message)=>{if(!ok)throw Error(message)};
 const photo=document.createElement('canvas');photo.width=120;photo.height=90;
 const pc=photo.getContext('2d');pc.fillStyle='#d02030';pc.fillRect(0,0,60,90);pc.fillStyle='#2050d0';pc.fillRect(60,0,60,90);
 const before=photo.toDataURL('image/jpeg',.92),after=before;
 const plan=document.createElement('canvas');plan.width=900;plan.height=650;
 const ctx=plan.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,900,650);ctx.strokeStyle='#222';ctx.lineWidth=2;ctx.strokeRect(40,40,820,570);ctx.strokeRect(220,160,330,260);
 const pin={id:'new_local_pin',version:2,reportNo:'19A',page:1,x:.4,y:.5,pending,
  description:long?'Đã bổ sung thanh chống. '.repeat(80):'Đã bổ sung thanh chống.',state:'progress',
  createdAt:'2026-12-12T09:00:00Z',updatedAt:'2026-12-12T09:15:00Z',createdBy:'Kỹ sư A',updatedBy:'Kỹ sư A',hasBefore:true,hasAfter:true,
  management:{issueType:'safety',severity:'high',contractor:'Tổ đội A',repeats:1,repairDays:2,deadline:'2026-12-14',engineer:'Kỹ sư A'}};
 const meta={project:'Dự án thử nghiệm',drawing:'Mặt bằng A',at:'2026-12-12T10:00:00Z'};
 const items=[{pin,translation:'加固完成。'}],media={before,after};
 const original=JSON.stringify({items,media,meta});
 // Observe real canvas drawing and real encoding; neither renderer nor PDF engine is mocked.
 const output=[],texts=new WeakMap(),draws=new WeakMap();
 const fill=CanvasRenderingContext2D.prototype.fillText,draw=CanvasRenderingContext2D.prototype.drawImage,toBlob=HTMLCanvasElement.prototype.toBlob;
 CanvasRenderingContext2D.prototype.fillText=function(text,x,y,max){
  const entries=texts.get(this.canvas)||[];const m=this.getTransform();
  entries.push({text:String(text),x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,size:parseFloat(this.font.match(/([\d.]+)px/)?.[1]||0)*m.d});texts.set(this.canvas,entries);
  return arguments.length>3?fill.call(this,text,x,y,max):fill.call(this,text,x,y);
 };
 CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
  if(source instanceof HTMLImageElement&&source.src.startsWith('data:image/jpeg;')){
   const entries=draws.get(this.canvas)||[];entries.push({src:source.src,iw:source.naturalWidth,ih:source.naturalHeight,args});draws.set(this.canvas,entries);
  }
  return draw.call(this,source,...args);
 };
 HTMLCanvasElement.prototype.toBlob=function(callback,type,quality){
  output.push({width:this.width,height:this.height,texts:texts.get(this)||[],photos:draws.get(this)||[]});
  return toBlob.call(this,callback,type,quality);
 };
 const opts={meta,items,detail:async p=>({pin:structuredClone(p),media:structuredClone(media)}),planFor:async()=>plan,
  alive:()=>true,progress:()=>{},layout,format,quality,author:'Nguyễn Minh An 王明',includeStats:true};
 let report;
 try{report=await buildReport(opts)}finally{
  CanvasRenderingContext2D.prototype.fillText=fill;CanvasRenderingContext2D.prototype.drawImage=draw;HTMLCanvasElement.prototype.toBlob=toBlob;
 }
 assert(JSON.stringify({items,media,meta})===original,'Report mutated local data');
 assert(output.length===report.count,'Missing rendered page');
 let photoPages=0;
 for(const [i,page] of output.entries()){
  const printed=page.texts.map(v=>v.text).join(' ');
  assert(printed.includes('Nguyễn Minh An 王明'),`${layout} page ${i+1} lost account author`);
  assert(printed.includes('Có dữ liệu trên máy chưa đồng bộ')===pending,`${layout} page ${i+1} incorrect local provenance`);
  for(const t of page.texts.filter(v=>v.text.includes('Người lập')||v.text.includes('Có dữ liệu trên máy'))){
   assert(t.x>=0&&t.y>=0&&t.y+t.size<=page.height,`${layout} footer outside page`);
  }
  if(page.photos.length){
   photoPages++;
   assert(printed.replace(/\s+/g,'').includes('Đãbổsungthanhchống.'),`${layout} issue page lost latest local note`);
   for(const p of page.photos){assert(p.src===before,'Photo source was modified');assert(p.args.length===4,'Photo was cropped');assert(Math.abs(p.args[2]/p.args[3]-p.iw/p.ih)<.0001,'Photo aspect ratio changed');}
  }
 }
 assert(photoPages>0,'No saved local photo rendered');
 const buffer=await report.blob.arrayBuffer();let data='';for(const b of new Uint8Array(buffer))data+=String.fromCharCode(b);
 return {layout,format,quality,pending,ext:report.ext,type:report.blob.type,count:report.count,pages:output.map(p=>({width:p.width,height:p.height,photoCount:p.photos.length})),data:btoa(data)};
}'''


def serve(route):
    parsed = urlparse(route.request.url)
    if parsed.netloc != 'sitecam.test' or route.request.method != 'GET':
        raise AssertionError('Unexpected browser request: ' + route.request.url)
    name = unquote(parsed.path).lstrip('/')
    if name == 'fixture':
        route.fulfill(status=200, content_type='text/html', body=FIXTURE)
        return
    path = (ROOT / name).resolve()
    assert path.is_relative_to(ROOT) and path.is_file(), name
    mime = 'text/javascript' if path.suffix in ('.mjs', '.js') else mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
    route.fulfill(status=200, content_type=mime, body=path.read_bytes())


def check_artifact(result, dest):
    payload = base64.b64decode(result.pop('data'))
    path = dest / f"{result['layout']}_{result['format']}_{result['quality']}_{result['pending']}.{result['ext']}"
    path.write_bytes(payload)
    if result['ext'] == 'pdf':
        with fitz.open(path) as pdf:
            assert len(pdf) == result['count']
            assert pdf.metadata['author'] == AUTHOR, pdf.metadata
            assert (LOCAL_NOTE in pdf.metadata['subject']) == result['pending']
            for page, source in zip(pdf, result['pages']):
                width, height = (841.89, 595.28) if source['width'] > source['height'] else (595.28, 841.89)
                assert abs(page.rect.width - width) < .1 and abs(page.rect.height - height) < .1
                assert page.get_images(full=True), 'Report PDF page has no rendered content'
    else:
        if result['ext'] == 'zip':
            with zipfile.ZipFile(io.BytesIO(payload)) as bundle:
                assert bundle.testzip() is None
                assert len(bundle.namelist()) == result['count']
                images = [bundle.read(name) for name in bundle.namelist()]
        else:
            images = [payload]
        for data, source in zip(images, result['pages']):
            with Image.open(io.BytesIO(data)) as im:
                im.load()
                assert im.size == (source['width'], source['height'])
                assert im.getextrema()[0][0] < 100 and im.getextrema()[0][1] > 245
    return path


with tempfile.TemporaryDirectory(prefix='sitecam-report-render-') as temporary, sync_playwright() as p:
    out = Path(os.environ.get('REPORT_TEST_OUTPUT', temporary))
    out.mkdir(parents=True, exist_ok=True)
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'), args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':390,'height':844},device_scale_factor=2)
    page = context.new_page()
    errors = []
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('**/*',serve)
    page.goto('https://sitecam.test/fixture')
    results = []
    for layout in ('classic','modern','landscape','contractor'):
        for fmt in ('pdf','png'):
            result = page.evaluate(JS, {'layout':layout,'format':fmt})
            check_artifact(result,out)
            results.append({k:result[k] for k in ('layout','format','ext','count')})
    # No local warning on confirmed reports, even when made on this same device.
    confirmed = page.evaluate(JS, {'layout':'modern','format':'pdf','pending':False})
    check_artifact(confirmed,out)
    # Print profile and continuation pages retain every name/provenance footer.
    printed = page.evaluate(JS, {'layout':'landscape','format':'pdf','quality':'print','long':True})
    check_artifact(printed,out)
    assert printed['count'] > 1
    for p in printed['pages']:
        assert p['width'] > 1754 and p['height'] > 1240
    failures = page.evaluate(r'''async()=>{
     const {buildReport}=await import('/internal_report.js');
     const pin={id:'p',version:0,reportNo:'1A',pending:true,page:1,x:.5,y:.5,state:'open',description:'Ghi chú mới',hasBefore:true};
     const base={meta:{project:'P',drawing:'D',at:new Date().toISOString()},items:[{pin}],alive:()=>true,progress:()=>{},format:'pdf',layout:'modern',planFor:async()=>{throw Error('Unexpected plan read')}};
     const result=[];
     for(const detail of [async p=>({pin:{...p,version:1},media:{}}),async p=>({pin:p,media:{}})]){
      try{await buildReport({...base,detail});throw Error('Expected failure')}catch(e){result.push(e.message)}
     }
     return result;
    }''')
    assert 'Ghim vừa thay đổi' in failures[0], failures
    assert 'Thiếu ảnh báo cáo' in failures[1], failures
    assert not errors, errors
    browser.close()
print('PASS: real PDF/image export in four layouts, author on every sheet and PDF metadata, local-data notes, unchanged photos/aspect ratio, latest description, print continuations, exact-version and missing-photo guards.')
print(json.dumps(results, ensure_ascii=False))
