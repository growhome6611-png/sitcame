"""Exercise the drawing landing, authenticated translation UI and phone photo cache."""
import ast
from pathlib import Path

from playwright.sync_api import expect

fixture = Path(__file__).with_name('test_v10325_project_offline_ui.py')
nodes = []
for node in ast.parse(fixture.read_text()).body:
    if isinstance(node, ast.With):
        break
    nodes.append(node)
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(fixture), 'exec'), globals())

HOOK += r'''
window.translationUI={
 async ready(){
  for(const item of Offline.list(session.uid))await Offline.remove(session.uid,item.operationId);
  queueStatus();
  $('drawings').value='d1';await openPdf();
  const existing=window.fetch,keys={google:false,gemini:false};
  window.translationCalls=[];
  window.fetch=async(url,options={})=>{
   const b=options.body?JSON.parse(options.body):{};
   if(!b.op?.startsWith('translation'))return existing(url,options);
   translationCalls.push(b);
   if(b.op==='translationStatus')return Response.json({configured:keys});
   if(b.op==='translationSaveKey'){
    keys[b.provider]=!b.remove;
    return Response.json({configured:keys});
   }
   const rows=[...serverPages].filter(([k])=>k.startsWith(b.drawingId+':')).flatMap(([,pins])=>pins);
   const items=rows.filter(p=>!b.pinIds||b.pinIds.includes(p.id)).map(p=>{
    p.translations??={};const previous=p.translations[b.target];
    const translation=previous||{source:p.description,text:'已保存的中文译文',provider:b.provider};
    p.translations[b.target]=translation;
    return {id:p.id,status:previous?'saved':'translated',translation};
   });
   return Response.json({items,nextCursor:null});
  };
 },
 admin(){session={...session,role:'admin',email:'admin@fixture.invalid'};roleUI();$('adminToggle').hidden=false;$('admin').hidden=false;},
 report(){openReport('pdf');},
 reopenViewed(){hideQuick();clearPinMedia();localMedia.clear();window.apiCalls=[];},
 photoIsStored(){
  const p=marks[0];
  return photoCache().then(cache=>cache.load({uid:session.uid,projectId:project,drawingId:drawing,pinId:p.id,version:p.version})).then(media=>!!media?.before&&!!media?.after);
 },
 differentVersion(){this.reopenViewed();marks=marks.map((p,i)=>i?p:{...p,version:p.version+1});renderMarks();}
};
'''


def verify_landing(browser):
    # Run the real early redirect script with isolated destination pages.
    index = (ROOT / 'index.html').read_text()
    redirect = re.search(r'<script>\s*\(function\(\)\{const q=new URLSearchParams.*?</script>', index, re.S)[0]
    page = browser.new_page()

    def serve(route):
        path = urlparse(route.request.url).path
        page_kind = ('drawing' if path == '/internal.html' else 'camera')
        page_script = '' if page_kind == 'drawing' else redirect
        route.fulfill(content_type='text/html', body=f'<!doctype html>{page_script}<h1>{page_kind}</h1>')

    page.route('**/*', serve)
    page.goto('https://sitecam.test/?source=pwa#join=SC-EXAMPLE')
    expect(page.locator('h1')).to_have_text('drawing')
    assert page.url.endswith('/internal.html#join=SC-EXAMPLE'), page.url
    for path in ('/index.html?camera=1', '/index.html?pinCamera=1', '/?view=warning', '/?drive_auth=ok', '/?legacy=1'):
        page.goto('https://sitecam.test' + path)
        expect(page.locator('h1')).to_have_text('camera')
        assert page.url.endswith(path), page.url
    page.close()


with sync_playwright() as playwright:
    options = {'args': ['--no-sandbox']}
    if os.environ.get('CHROMIUM_PATH'):
        options['executable_path'] = os.environ['CHROMIUM_PATH']
    browser = playwright.chromium.launch(**options)
    verify_landing(browser)
    page, errors = fresh(browser, 390, {'pages': 2, 'pinsPerPage': 1, 'legacy': False})
    page.evaluate('translationUI.ready()')
    page.route('**/sitewarning/index.html?v=10313', lambda route: route.fulfill(
        content_type='text/html', body='<!doctype html><h1>SiteWarning</h1>'))
    page.locator('#classicWarningLink').click()
    expect(page.frame_locator('#sitewarningDialog iframe').locator('h1')).to_have_text('SiteWarning')
    page.locator('#sitewarningDialog button').click()
    expect(page.locator('#sitewarningDialog')).to_be_hidden()
    pin = page.locator('.mark').first
    pin.click()
    expect(page.locator('#quickThumb')).to_be_visible()
    page.wait_for_function('translationUI.photoIsStored()')
    page.evaluate('translationUI.reopenViewed()')
    pin.click()
    expect(page.locator('#quickThumb')).to_be_visible()
    page.locator('#quickCompare').click()
    expect(page.locator('#quickLarge')).to_be_visible()
    expect(page.locator('#quickAfterLarge')).to_be_visible()
    assert page.evaluate("!apiCalls.some(r=>r.op==='detail')")
    page.evaluate('translationUI.differentVersion()')
    pin.click()
    page.wait_for_function("apiCalls.some(r=>r.op==='detail')")
    page.evaluate('translationUI.reopenViewed();translationUI.report()')
    expect(page.locator('#reportTranslation')).to_be_hidden()
    page.locator('#reportClose').click()

    page.evaluate('translationUI.admin()')
    page.locator('#adminToggle').click()
    page.locator('#translationSettings > summary').click()
    expect(page.locator('#translationGoogleState')).to_have_text('Chưa có API key')
    expect(page.locator('#translationGeminiKey')).to_have_attribute('type', 'password')
    page.locator('#translationGoogleKey').fill('synthetic_key_browser_test_12345')
    page.locator('#translationGoogleSave').click()
    expect(page.locator('#translationGoogleState')).to_have_text('Đã lưu API key')
    expect(page.locator('#translationGoogleKey')).to_have_value('')
    page.locator('#admin > summary').click()

    page.evaluate('translationUI.report()')
    expect(page.locator('#reportRows textarea').first).to_be_attached()
    page.locator('#reportTranslation > summary').click()
    page.locator('#reportSelect').click()
    page.locator('#reportTranslateSelected').click()
    expect(page.locator('#reportTranslateStatus')).to_contain_text('Đã dịch 1')
    expect(page.locator('#reportRows textarea').first).to_have_value('已保存的中文译文')
    page.locator('#reportTranslateProject').click()
    expect(page.locator('#reportTranslateStatus')).to_contain_text('Đã có bản dịch 1')
    assert page.evaluate("translationCalls.some(b=>b.op==='translationBatch'&&b.drawingId==='d2')")
    page.locator('#reportClose').click()
    pin.click()
    expect(page.locator('#quickTranslation')).to_have_text('已保存的中文译文')
    assert not errors, errors
    browser.close()

print('PASS drawing-first routing, prior camera routes, IndexedDB photo reuse, version isolation, administrator keys and selected/project translations')
