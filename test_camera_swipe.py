"""Chromium mobile gesture integration with a simulated camera, no live Drive."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import re, mimetypes
root=Path(__file__).parent
html=(root/'index.html').read_text()
# Load local scripts; block third-party network dependencies.
def inline_script(m):
    f=root/m.group(1).split('?')[0]
    return '<script>'+f.read_text().replace('</script','<\\/script')+'</script>' if f.is_file() else ''
html=re.sub(r'<script[^>]*src="([^"]+)"[^>]*>\s*</script>',inline_script,html)
# Expose read-only camera/gesture state for assertions. Use a simulated ready camera state.
needle='window.DHApp={cameraGeometryVersion:'
assert html.count(needle)==1
html=html.replace(needle,"window.__swipeTest={ready:()=>cameraReady&&!!stream,focus:()=>({...focusPoint}),armed:()=>!!planSwipe,setReady(){cameraResumeWanted=false;cameraReady=true;stream={getTracks:()=>[],getVideoTracks:()=>[]};$('previewCanvas').classList.remove('hidden');$('empty').classList.add('hidden')}};"+needle)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2,service_workers='block')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    mock="""<script>if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> '11111111-1111-4111-8111-111111111111'});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>null,setItem(){},removeItem(){}}});</script>"""
    html=html.replace('<head>','<head>'+mock,1)
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded')
    page.wait_for_function('window.__swipeTest');page.wait_for_timeout(350);page.evaluate('__swipeTest.setReady()')
    client=page.context.new_cdp_session(page)
    stage=page.locator('#stage');r=stage.bounding_box();x=r['x'];y=r['y']+r['height']*.36;w=r['width']
    def touch(kind,pts):
        client.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':a,'y':b,'id':i} for i,a,b in pts]})
    def swipe(sx,sy,dx,dy):
        touch('touchStart',[(1,sx,sy)])
        for i in range(1,6): touch('touchMove',[(1,sx+dx*i/5,sy+dy*i/5)])
        touch('touchEnd',[])
        page.wait_for_timeout(100)
    def closed():return page.evaluate("document.getElementById('planDialog').classList.contains('hidden')")
    assert closed()
    swipe(x+w*.25,y,8,0);assert closed(),'tap opened drawing'
    swipe(x+w*.25,y,10,110);assert closed(),'vertical opened drawing'
    swipe(x+w*.35,y,-95,0);assert closed(),'leftward opened drawing'
    swipe(x+w*.60,y,90,0);assert closed(),'right half opened drawing'
    # A second finger cancels recognition even if the first finger moves far enough.
    touch('touchStart',[(1,x+w*.23,y)])
    touch('touchStart',[(1,x+w*.23,y),(2,x+w*.45,y+50)])
    touch('touchMove',[(1,x+w*.60,y),(2,x+w*.70,y+50)])
    touch('touchEnd',[]);assert closed(),'multitouch opened drawing'
    swipe(x+w*.22,y,w*.36,3);assert not closed(),'valid swipe failed'
    page.locator('#planClose').click();page.evaluate('__swipeTest.setReady()')
    assert closed();swipe(x+w*.22,y,w*.36,3);assert not closed(),'repeat swipe failed'
    print('PASS: live-camera swipe, repeat after closing, tap, vertical, leftward, right-half and two-finger rejection. Browser errors:',errors)
    assert not errors,errors
    browser.close()
