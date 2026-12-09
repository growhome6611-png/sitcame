from pathlib import Path
from playwright.sync_api import sync_playwright
import re,base64
root=Path(__file__).resolve().parent
html=(root/'index.html').read_text()
# Instrument only this isolated browser test, never production source.
html=html.replace('window.DHApp={cameraGeometryVersion:', '''window.__rc84={render(rotation=0){const raw=document.createElement('canvas');raw.width=720;raw.height=960;const g=raw.getContext('2d');g.fillStyle='#555';g.fillRect(0,0,720,960);return buildPhotoCanvas(raw,3/4,rotation,{output:960,jpeg:.9},'environment');},values:()=>contextualStampValues(),captureContext:()=>classicPinContext};window.DHApp={cameraGeometryVersion:''')
def inline(m):
    f=root/m.group(1).split('?')[0].lstrip('/')
    if not f.is_file():return ''
    s=f.read_text()
    if f.name=='internal_classic_shell.js':s=re.sub(r"frame.src='/internal\.html(?:\?[^']*)?'", "frame.srcdoc='<html><body>Simulated plan</body></html>'",s)
    return '<script>'+s.replace('</script','<\\/script')+'</script>'
html=re.sub(r'<script[^>]*src="([^"]+)"[^>]*>\s*</script>',inline,html)
mock="""<script>if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=> '11111111-1111-4111-8111-111111111111'});const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>null,setItem(){},removeItem(){}}});</script>"""
html=html.replace('<head>','<head>'+mock,1)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':393,'height':780},is_mobile=True,has_touch=True,service_workers='block');page.set_default_timeout(7000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.wait_for_function('window.SiteCamClassicShell && window.DHApp && window.__rc84')
    page.evaluate('''()=>{let s=DHApp.state;s.values.area='Nha xuong';s.values.supervisor='Test supervisor';s.custom=[{name:'Test custom',value:'123',enabled:true}];s.enabled.work=false;s.mode='transparent';s.marker.enabled=false;DHApp.persist();}''')
    page.evaluate('SiteCamClassicShell.open()');page.wait_for_function("document.querySelector('#internalPlanShell iframe').contentWindow.document.body?.textContent.includes('Simulated plan')")
    assert page.evaluate("(()=>{const w=document.querySelector('#internalPlanShell iframe').contentWindow;window.pin={meta:{kind:'before',project:'GROWIN',drawing:'Abc',page:1,pin:'test-id',code:'16NR',person:'Test engineer'},valid:()=>true,accept:b=>window.result=b};return SiteCamClassicShell.requestPinCamera(w,pin)})()")
    page.locator('#classicPinStampSettings').click();assert page.locator('#editor').is_visible()
    assert page.locator('#markerText').input_value()=='16NR' and page.locator('#markerText').evaluate('(e)=>e.readOnly')
    assert page.locator('#markerEnabled').is_checked() and page.locator('#markerEnabled').is_disabled()
    assert page.locator('#fields input').evaluate_all('(es)=>es.some(e=>e.value==="GROWIN")&&es.some(e=>e.value==="Nha xuong")&&es.some(e=>e.value==="Test supervisor")&&es.some(e=>e.value==="123")')
    page.locator('#markerSize').evaluate("e=>{e.value=72;e.dispatchEvent(new Event('input'))}")
    page.screenshot(path='/mnt/data/v904_stamp_settings.png');page.locator('#closeEditor').click()
    page.locator('#stampTouch').dispatch_event('click');assert page.locator('#editor').is_visible();page.locator('#closeEditor').click()
    result=page.evaluate('''()=>{let labels=[];const orig=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...args){labels.push(String(t));return orig.call(this,t,...args)};let c=__rc84.render();CanvasRenderingContext2D.prototype.fillText=orig;let g=c.getContext('2d');const a=g.getImageData(Math.floor(c.width*.65),0,Math.floor(c.width*.35),Math.floor(c.height*.3)).data;let red=0;for(let i=0;i<a.length;i+=4)if(a[i]>130&&a[i]>a[i+1]*2&&a[i]>a[i+2]*1.5)red++;return {labels,w:c.width,h:c.height,red,data:c.toDataURL('image/jpeg',.9)}}''')
    assert result['red']>40,result['red'];assert any(re.fullmatch(r'16[A-Z]{1,2}',x) for x in result['labels']),result['labels'];assert '16-PHT12345678' not in result['labels']
    Path('/mnt/data/v904_stamp_test.jpg').write_bytes(base64.b64decode(result['data'].split(',')[1]))
    # Landscape uses same renderer and orientation.
    assert page.evaluate('''()=>{const c=__rc84.render(90);return c.width>c.height}''')
    page.evaluate("SiteCamClassicShell.finishPin(pin,new Blob(['test'],{type:'image/jpeg'}))")
    assert page.evaluate("!DHApp.state.marker.enabled && DHApp.state.pinMarker.size===72 && DHApp.state.values.area==='Nha xuong' && DHApp.state.custom.length===1 && result.size===4")
    assert not page.locator('#markerText').evaluate('(e)=>e.readOnly')
    print('PASS actual original canvas renderer, settings, pin number, landscape, original settings retained, Blob returns to pin; simulated frame',result['w'],result['h'],result['red'],'page errors',errors)
    b.close()
