"""Chromium camera simulation: native frame, quality changes, output and zoom."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import re
root=Path(__file__).parent
html=(root/'index.html').read_text()
def inline(m):
    f=root/m.group(1).split('?')[0]
    return '<script>'+f.read_text().replace('</script','<\\/script')+'</script>' if f.is_file() else ''
html=re.sub(r'<script[^>]*src="([^"]+)"[^>]*>\s*</script>',inline,html)
needle='window.DHApp={cameraGeometryVersion:'
assert html.count(needle)==1
html=html.replace(needle,"""window.__qualityTest={ready:()=>cameraReady&&!!stream&&!!video.videoWidth,dimensions:()=>[video.videoWidth,video.videoHeight],ratio:()=>liveFrameRatio(video),render:()=>renderPreview(),output:(quality,rotation=0)=>{state.photoQuality=quality;state.zoom=1;focusPoint={x:.92,y:.1};const canvas=buildPhotoCanvas(video,liveFrameRatio(video),rotation,captureProfile(),activeCameraFacing);const ctx=canvas.getContext('2d');const points=[[.12,.12],[.88,.12],[.12,.75],[.88,.75]];return {w:canvas.width,h:canvas.height,pixels:points.map(([x,y])=>Array.from(ctx.getImageData(Math.round(x*canvas.width),Math.round(y*canvas.height),1,1).data))}},geometry:()=>photoGeometry.sceneCrop(video.videoWidth,video.videoHeight,liveFrameRatio(video),2,{x:.5,y:.5})};"""+needle)
mock="""<script>if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> '11111111-1111-4111-8111-111111111111'});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>null,setItem(){},removeItem(){}}});window.cameraRequests=[];const media={getSupportedConstraints:()=>({resizeMode:true}),getUserMedia:async opts=>{cameraRequests.push(opts);const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=2560;const ctx=canvas.getContext('2d');const paint=()=>{ctx.fillStyle='#ff0000';ctx.fillRect(0,0,720,1280);ctx.fillStyle='#00ff00';ctx.fillRect(720,0,720,1280);ctx.fillStyle='#0000ff';ctx.fillRect(0,1280,720,1280);ctx.fillStyle='#ffff00';ctx.fillRect(720,1280,720,1280)};paint();setInterval(paint,100);return canvas.captureStream(10)},enumerateDevices:async()=>[]};Object.defineProperty(navigator,'mediaDevices',{value:media});</script>"""
html=html.replace('<head>','<head>'+mock,1)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-ui-for-media-stream'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded')
    page.wait_for_function('window.__qualityTest && __qualityTest.ready()',timeout=15000)
    assert page.evaluate('__qualityTest.dimensions()')==[1440,2560]
    initial=page.evaluate('cameraRequests.length'); assert initial==1,initial
    constraints=page.evaluate('cameraRequests[0].video'); assert constraints['aspectRatio']['ideal']==.75 and constraints['resizeMode']['ideal']=='none'
    for value in ['low','high','medium']:
        page.evaluate("v=>{let e=document.getElementById('photoQuality');e.value=v;e.dispatchEvent(new Event('change'))}",value)
        page.wait_for_timeout(100)
    assert page.evaluate('cameraRequests.length')==initial,'quality reopened camera'
    for quality,expected in [('low',(720,1280)),('medium',(1080,1920)),('high',(1440,2560))]:
        out=page.evaluate('q=>__qualityTest.output(q)',quality)
        assert (out['w'],out['h'])==expected,out
        # Sample the upper left and right quadrants; watermark may overlap lower left.
        assert out['pixels'][0][0]>220 and out['pixels'][0][1]<35,out
        assert out['pixels'][1][1]>220 and out['pixels'][1][0]<35,out
        assert out['pixels'][3][0]>220 and out['pixels'][3][1]>220,out
    rotated=page.evaluate("__qualityTest.output('medium',90)");assert (rotated['w'],rotated['h'])==(1920,1080),rotated
    assert page.evaluate('__qualityTest.geometry()')=={'x':360,'y':640,'w':720,'h':1280}
    assert not errors,errors
    print('PASS: quality changes do not reopen camera; 16:9 full-frame fallback; all output sizes; landscape orientation; 2x zoom; no browser errors.')
    browser.close()
