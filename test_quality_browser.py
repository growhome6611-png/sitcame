"""Optional Chromium integration test; requires Python playwright and pillow. No live Drive."""
from playwright.sync_api import sync_playwright
import json,hashlib,io
from PIL import Image
from pathlib import Path
from urllib.parse import unquote
root=Path(__file__).parent
unit='11111111-1111-4111-8111-111111111111';photo='22222222-2222-4222-8222-222222222222';other='33333333-3333-4333-8333-333333333333'
buf=io.BytesIO();Image.new('RGB',(320,240),'white').save(buf,format='JPEG');pic=buf.getvalue();sha=hashlib.sha256(pic).hexdigest();a={'sha':sha,'size':len(pic)}
rev={'format':'sitecam-flutter-sync-1','parents':[],'content':{'unit':unit,'drawing':{'id':unit,'name':'A1.jpg','pages':1,'pdf':False,'pins':[{'id':'p1','code':'1','page':0,'x':.5,'y':.5,'note':'<b>Test issue</b>','team':'Crew A','resolved':False,'foundAt':'2020-01-01','deadline':'2020-01-02','quickSeverityCode':'D','issueType':'quality'}]},'photos':[{'id':photo,'pinId':'p1','kind':'Before'}],'assets':{'drawing':a,'photo:'+photo:a}}}
b=json.dumps(rev).encode();h=hashlib.sha256(b).hexdigest();files=[{'id':'rev1','name':f'SCF_rev_{unit}_{h}.json','size':str(len(b)),'sha256Checksum':h},{'id':'blob1','name':'SCF_blob_'+sha,'size':str(len(pic)),'sha256Checksum':sha},{'id':'bad','name':f'SCF_rev_{other}_{"a"*64}.json','size':'4','sha256Checksum':'a'*64}]
# Inject verified fixture bytes and known digests into an offline about:blank page.
# The Node bridge tests separately exercise real WebCrypto SHA-256.
import base64
fixtures={k:base64.b64encode(v).decode() for k,v in {'rev1':b,'blob1':pic,'bad':b'bad!'}.items()}
digests={v:hashlib.sha256(base64.b64decode(v)).hexdigest() for v in fixtures.values()}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<!doctype html><meta charset=utf-8><div id=host><button id=companyDriveOpen>Drive</button></div>');page.add_style_tag(path=str(root/'flutter_bridge.css'))
 page.evaluate("""({fixtures,digests,files})=>{
 window.calls=[];window.fail=false;
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 if(!crypto.subtle)Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>{const key=btoa(String.fromCharCode(...new Uint8Array(b)));const h=digests[key];if(!h)throw Error('Unknown fixture');return Uint8Array.from(h.match(/../g),s=>parseInt(s,16)).buffer;}}});
 window.fieldDrive={parseFolder:()=>({id:'rootfolder'})};window.SiteCamDriveAPI={ensureAuth:async()=>true};window.DHApp={state:{projects:[{name:'Test project',folderUrl:'https://drive.google.com/drive/folders/rootfolder'}]}};
 window.SiteCamLiveDrive={ready:()=>true,fetch:async(u,o)=>{const method=o?.method||'GET';calls.push([method,u]);if(method!=='GET')throw Error('Unexpected write');const url=new URL(u);if(url.searchParams.get('alt')==='media')return new Response(bytes(fixtures[url.pathname.split('/').pop()]));return Response.json(window.fail?{incompleteSearch:true,files:[]}:url.searchParams.get('q').includes('rootfolder')?{files:[{id:'subfolder',name:'SITECAM_FLUTTER_V75',mimeType:'application/vnd.google-apps.folder'}]}:{files});}};
 }""",{'fixtures':fixtures,'digests':digests,'files':files})
 for f in ['flutter_bridge_core.js','quality_core.js','quality_dashboard.js','history_core.js','history_panel.js','flutter_bridge.js']:page.add_script_tag(path=str(root/f))
 page.get_by_role('button',name='Dữ liệu Flutter').click();page.get_by_role('button',name='Kết nối & tải').click();page.locator('.scf-marker.quality').wait_for(timeout=12000);assert page.locator('.scf-marker.quality').evaluate('(el)=>getComputedStyle(el).backgroundColor')=='rgb(23, 74, 135)'
 page.get_by_role('button',name='Dashboard chất lượng').click();page.locator('.scq-panel').wait_for();assert 'CẢNH BÁO' in page.locator('.scq-notice').inner_text();assert page.locator('.scq-card').first.inner_text().endswith('1');assert '<b>Test issue</b>' in page.locator('.scq-panel').inner_text();assert page.locator('.scq-panel b').count()==0
 n=page.evaluate('calls.length');page.get_by_label('Mức độ',exact=True).select_option('A');assert page.locator('.scq-card').first.inner_text().endswith('0');page.get_by_label('Mức độ',exact=True).select_option('D');assert page.locator('.scq-card').first.inner_text().endswith('1');page.get_by_label('Trạng thái danh sách lỗi').select_option('resolved');assert 'Không có lỗi phù hợp' in page.locator('.scq-panel').inner_text();page.get_by_label('Trạng thái danh sách lỗi').select_option('overdue');assert page.evaluate('calls.length')==n
 with page.expect_popup() as pp:page.get_by_role('button',name='In / Lưu PDF tổng hợp').click()
 pop=pp.value;pop.get_by_text('ĐÁNH GIÁ XỬ LÝ LỖI CHẤT LƯỢNG NHÀ THẦU PHỤ').wait_for();assert 'DỮ LIỆU CHƯA ĐẦY ĐỦ' in pop.locator('body').inner_text();assert 'Crew A' in pop.locator('body').inner_text();assert 'Test project' in pop.locator('body').inner_text();pop.close();assert page.evaluate('calls.length')==n
 page.evaluate('window.fail=true');page.get_by_role('button',name='Đồng bộ xem').click();page.wait_for_function("document.querySelector('.scq-notice').textContent.includes('lần đồng bộ thất bại')");assert page.locator('.scq-card').first.inner_text().endswith('1');page.evaluate('window.fail=false');page.get_by_role('button',name='Đồng bộ xem').click();page.wait_for_function("!document.querySelector('.scq-notice').textContent.includes('lần đồng bộ thất bại')");page.get_by_role('button',name='#1 · A1.jpg / 1').click();page.get_by_role('button',name='Xem ảnh').wait_for();page.get_by_role('button',name='Xem ảnh').click();page.wait_for_function("document.querySelector('.scf-gallery img')?.naturalWidth>0");assert not errors,errors
 page.get_by_role('button',name='Lịch sử đồng bộ').click();page.locator('.scf-history details').first.wait_for(timeout=12000);assert '1 phiên bản' in page.locator('.scf-history').inner_text();page.locator('.scf-history details summary').first.click();assert 'Không rõ (bản cũ)' in page.locator('.scf-history').inner_text();page.locator('.scf-history select').select_option(other);page.wait_for_function("document.querySelector('.scf-history > p:nth-of-type(2)').textContent.includes('Checksum') || document.querySelector('.scf-history > p:nth-of-type(2)').textContent.includes('SHA-256')");page.locator('.scf-history').get_by_role('button',name='Đóng').click();assert not errors,errors;assert page.evaluate('calls.every(x=>x[0]==="GET")')
 print('PASS Chromium: mocked Drive, partial/stale warnings, filters, literal untrusted text, bilingual report window, drill-down and verified photo; no write requests.');browser.close()
