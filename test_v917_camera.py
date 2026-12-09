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
html=html.replace(needle,"""window.__qualityTest={ready:()=>cameraReady&&!!stream&&!!video.videoWidth,dimensions:()=>[video.videoWidth,video.videoHeight],ratio:()=>liveFrameRatio(video),render:()=>renderPreview(),output:(quality,rotation=0)=>{state.photoQuality=quality;state.zoom=1;focusPoint={x:.92,y:.1};const canvas=buildPhotoCanvas(video,liveFrameRatio(video),rotation,captureProfile(),activeCameraFacing);const ctx=canvas.getContext('2d');const points=[[.12,.12],[.88,.12],[.12,.75],[.88,.75]];return {w:canvas.width,h:canvas.height,pixels:points.map(([x,y])=>Array.from(ctx.getImageData(Math.round(x*canvas.width),Math.round(y*canvas.height),1,1).data))}},rect:()=>previewRect,loop:()=>({workers:rapidCaptureWorkers,queued:rapidCaptureQueue.length}),geometry:()=>photoGeometry.sceneCrop(video.videoWidth,video.videoHeight,liveFrameRatio(video),2,{x:.5,y:.5})};"""+needle)
mock="""<script>if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> '11111111-1111-4111-8111-111111111111'});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>null,setItem(){},removeItem(){}}});window.cameraRequests=[];const media={getSupportedConstraints:()=>({resizeMode:true}),getUserMedia:async opts=>{cameraRequests.push(opts);if(cameraRequests.length===1){const error=new Error('cap');error.name='OverconstrainedError';throw error;}const canvas=document.createElement('canvas');canvas.width=720;canvas.height=960;const ctx=canvas.getContext('2d');const paint=()=>{ctx.fillStyle='#ff0000';ctx.fillRect(0,0,360,480);ctx.fillStyle='#00ff00';ctx.fillRect(720,0,360,480);ctx.fillStyle='#0000ff';ctx.fillRect(0,1280,360,480);ctx.fillStyle='#ffff00';ctx.fillRect(360,480,360,480)};paint();setInterval(paint,100);return canvas.captureStream(10)},enumerateDevices:async()=>[]};Object.defineProperty(navigator,'mediaDevices',{value:media});</script>"""
html=html.replace('<head>','<head>'+mock,1)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-ui-for-media-stream'])
    page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=3,is_mobile=True,has_touch=True,service_workers='block')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded')
    page.wait_for_function('window.__qualityTest && __qualityTest.ready()',timeout=15000)
    assert page.evaluate('cameraRequests.length')==2
    assert page.evaluate('cameraRequests[0].video.width.max')==1440 and page.evaluate('cameraRequests[1].video.width.max===undefined')
    assert page.evaluate('document.getElementById("video").style.filter')=='none'
    page.wait_for_timeout(500)
    for w,h in [(320,600),(390,844),(430,932),(812,375)]:
        page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(200);page.evaluate('__qualityTest.render()')
        info=page.evaluate("()=>{let b=document.querySelector('#stampSettingsQuick').getBoundingClientRect(),s=document.querySelector('#stage').getBoundingClientRect(),r=__qualityTest.rect();return {buttonBottom:b.bottom,photoTop:s.top+r.top,buttonRight:b.right,stageRight:s.right,ratio:r.width/r.height}}")
        assert info['buttonBottom']<=info['photoTop']+.6 and info['buttonRight']<=info['stageRight'] and abs(info['ratio']-.75)<.001,info
    page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(200)
    page.screenshot(path='/mnt/data/SiteCam_V917_camera_preview.png')
    page.locator('#stampSettingsQuick').click();assert page.locator('#editor').is_visible()
    page.locator('#closeEditor').click();page.wait_for_function('__qualityTest.ready()')
    old=page.evaluate('DHApp.cameraRenderState().scenePaints');page.wait_for_timeout(1100);assert page.evaluate('DHApp.cameraRenderState().scenePaints')==old
    page.evaluate("()=>{let el=document.getElementById('cameraRenderer');el.value='canvas';el.dispatchEvent(new Event('change'))}")
    a=page.evaluate('DHApp.cameraRenderState().scenePaints');page.wait_for_timeout(1100);b=page.evaluate('DHApp.cameraRenderState().scenePaints');assert 3<=b-a<=16,(a,b)
    assert page.evaluate('document.getElementById("previewCanvas").width <= document.getElementById("stage").clientWidth*1.25+1')
    page.evaluate("()=>{let el=document.getElementById('cameraRenderer');el.value='direct';el.dispatchEvent(new Event('change'))}")
    a=page.evaluate('DHApp.cameraRenderState().scenePaints');page.wait_for_timeout(1100);assert page.evaluate('DHApp.cameraRenderState().scenePaints')==a
    assert not errors,errors
    print('PASS smooth cap fallback, quick settings outside image at four viewports, direct zero scene copies, Canvas follows 10fps fake stream, switching cancels frame loop, no browser errors.')
    browser.close()
