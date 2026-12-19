'use strict';
// Reproduce the eight high-priority review cases on the local aggregate dashboard.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8741').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1(?::\d+)?$/);
const out=path.join(__dirname,'../../output/ux-after');
fs.mkdirSync(out,{recursive:true});
const shot=(p,name)=>p.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
const url=p=>new URL(p.url()).searchParams;
const errors=[];
async function open(browser,width,height) {
  const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,locale:'fa-IR',serviceWorkers:'block'});
  page.setDefaultTimeout(7500);
  await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('response',r=>{if(r.status()>=400) errors.push([r.status(),new URL(r.url()).pathname]);});
  return page;
}
async function visit(p,route='/trends.html',target='#plot canvas') {
  await p.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  await p.goto(base+route,{waitUntil:'networkidle'});
  await p.waitForSelector(target);
}
async function mobile(p,width) {
  await visit(p);
  const taps=[];
  async function tap(selector) {
    const pos=await p.locator(selector).boundingBox();
    assert(pos && pos.y>=0 && pos.y+pos.height<=p.viewportSize().height,selector);
    await p.tap(selector);
    taps.push(selector);
    if (taps.length<6) assert.equal(await p.evaluate(()=>scrollY),0);
  }
  await tap('#quickItem');
  await p.keyboard.insertText('برق');
  assert((await p.innerText('[data-quick-item="c45111"]')).includes('۰۴۵۱۱۱'));
  await tap('[data-quick-item="c45111"]');
  await tap('#quickProvince');
  await p.keyboard.insertText('تهران');
  await tap('[data-quick-province="23"]');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'quickProvince');
  await p.keyboard.insertText('فارس');
  await tap('[data-quick-province="7"]');
  await tap('#quickCompare');
  await p.waitForSelector('#plot canvas');
  assert.equal(url(p).get('items'),'c45111');
  assert.equal(url(p).get('provinces'),'23,7');
  assert.equal(url(p).get('split'),'province');
  assert.equal(await p.locator('#plot button').count(),2);
  assert.equal(taps.length,6);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  await p.waitForTimeout(500);
  const bottom=await p.locator('#plot button').last().evaluate(el=>el.getBoundingClientRect().bottom);
  assert(bottom<=p.viewportSize().height,'Legend below screen '+bottom);
  await shot(p,'power-'+width);
  console.log('F2',width,taps.length,'taps 3 inputs no manual scroll, legend at',bottom,await p.innerText('#plot'));
  const original=p.url();
  await p.tap('#navToggle');
  await p.tap('#overview');
  await p.waitForSelector('#export:enabled');
  await p.tap('#navToggle');
  assert(await p.locator('#dashboardNav').evaluate(el=>el.querySelectorAll('a').length===6 &&
    el.scrollWidth<=el.clientWidth+1 && Array.from(el.children).every(child=>child.scrollHeight<=child.clientHeight+1)));
  await shot(p,'nav-'+width);
  await p.tap('a.explore');
  await p.waitForSelector('#plot canvas');
  assert.equal(new URL(p.url()).search,new URL(original).search);
  await visit(p);
  await p.tap('#showFilters');
  await p.tap('#itemsInput');
  await p.fill('#catSearch','برق');
  await p.tap('[data-only="c45111"]');
  if (await p.isVisible('#catApply')) await p.tap('#catApply');
  assert.equal(url(p).get('items'),'c45111');
  assert(await p.isVisible('#seeResult'));
  await p.tap('#seeResult');
  assert(!await p.isVisible('#controls'));
  await p.waitForSelector('#plot canvas');
}
async function compare(p) {
  for (const items of ['housing,energy','income,net','energy,c45111']) {
    await visit(p,'/?items='+items+'&years=1401,1402,1403&split=item');
    assert(await p.isVisible('#who'));
    for (const d of [1,10]) await p.click('[data-decile="'+d+'"]');
    for (const province of ['تهران','فارس']) {
      await p.fill('#provincesInput',province);
      await p.locator('#provincesList button').first().click();
    }
    await p.waitForSelector('#plot canvas');
    assert.equal(url(p).get('split'),'item');
    assert.equal(url(p).get('deciles'),'1,10');
    assert.equal(url(p).get('provinces'),'23,7');
    assert.equal(await p.locator('#plot button').count(),2);
    console.log('F1',items,await p.innerText('#plot'));
    if(items==='housing,energy') {
      await p.evaluate(()=>window.scrollTo(0,0));
      await shot(p,'preserved');
    }
  }
  await p.keyboard.press('Escape');
  assert(await p.locator('#compare option[value=province]').isDisabled());
  await p.click('#itemsInput');
  await p.fill('#catSearch','برق');
  await p.click('[data-only=c45111]');
  await p.click('#catApply');
  await p.selectOption('#compare','province');
  await p.waitForSelector('#plot canvas');
  assert.equal(url(p).get('items'),'c45111');
  assert.equal(url(p).get('provinces'),'23,7');
  assert.equal(url(p).get('split'),'province');
}
async function navigation(p) {
  for (const route of [
    '/?items=energy&provinces=19&deciles=1&areas=Rural&years=1403&price=1404&split=item',
    '/?items=housing,energy&provinces=19,23&deciles=1,10&areas=Urban&years=1399,1401,1403&price=1404&split=item&style=bar'
  ]) {
    await visit(p,route);
    const original=p.url();
    await p.click('[data-destination=home]');
    await p.waitForSelector('#export:enabled');
    assert.equal(await p.inputValue('#year'),'1403');
    assert.equal(await p.inputValue('#price'),'1404');
    if (!route.includes('19,23')) {
      assert.equal(await p.inputValue('#province'),'19');
      assert.equal(await p.inputValue('#decile'),'1');
      assert.equal(await p.getAttribute('[data-area=Rural]','aria-pressed'),'true');
    }
    await p.click('[data-view=mix]');
    const overview=p.url();
    await shot(p,'overview-back');
    await p.click('.cpi-link');
    await p.waitForSelector('#annual button');
    await p.click('#annual button[data-year="1399"]');
    await p.click('#returnSource');
    await p.waitForSelector('#export:enabled');
    assert.equal(p.url(),overview);
    await p.click('a.explore');
    await p.waitForSelector('#plot canvas');
    assert.equal(new URL(p.url()).search,new URL(original).search);
  }
  await visit(p,'/overview?province=21&area=Rural&group=sources&decile=1&tab=mix&year=1403','#export:enabled');
  const normal=p.url();
  await p.click('.cpi-link');
  await p.waitForSelector('#annual button');
  await p.click('#returnSource');
  await p.waitForSelector('#export:enabled');
  assert.equal(p.url(),normal);
  console.log('F4 F7 scope round trips OK');
}
async function keyboard(p) {
  await visit(p);
  await p.focus('#itemsInput');
  for(const key of ['Enter','ArrowDown','ArrowDown','Space','Tab']) await p.keyboard.press(key);
  assert.equal(await p.evaluate(()=>document.activeElement.id),'catJumpApply');
  await p.keyboard.press('Enter');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'catApply');
  await p.keyboard.press('Control+Enter');
  assert(!await p.isVisible('#categoryDialog'));
  console.log('F5 keyboard shortcut OK');
}
async function overview(p) {
  await visit(p,'/overview?tab=mix','#export:enabled');
  const group=p.locator('.part:has(.category)').first();
  const text=await group.innerText();
  assert(text.includes('فقط جمع گروه') && text.includes('۱۳۸٫۹۴') && text.includes('۳۹٫۱') && text.includes('۹۹٫۳۸'),text);
  assert.equal(await p.locator('a.category[href*="items=h04"]').count(),1);
  await shot(p,'H04-'+p.viewportSize().width);
  if(!await p.isVisible('#year'))await p.click('#budgetFiltersToggle');
  await p.selectOption('#year','1403');
  for (const id of ['housing','energy','water_services','energy_fees'])
    assert.equal(await p.locator('a.category[href*="items='+id+'&"]').count(),1);

  await p.click('[data-tab=geo]');
  assert.equal(await p.locator('#map path[tabindex="0"]').count(),1);
  await p.focus('[data-action=ranking]');
  await p.keyboard.press('Enter');
  assert(await p.evaluate(()=>document.activeElement===document.querySelector('.ranking button')));
  const last=p.locator('.ranking button').last();
  await last.focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  const y=await p.evaluate(()=>document.activeElement.getBoundingClientRect().y);
  assert(y>=0 && y<p.viewportSize().height);
  assert(await p.evaluate(()=>document.activeElement===Array.from(document.querySelectorAll('.ranking button')).at(-1)));
  console.log('F3 F16 H04 & rank focus OK',y);
}
async function map(p) {
  await visit(p,'/?items=h04&years=1403,1404&areas=Urban&provinces=19&deciles=1,10&metric=share&split=decile&style=map&frame=1404&focus=19','#mapDecile');
  for(const [key,value] of [['','۲۴٫۵۷'],['1','۱۲۹٫۱۶'],['10','۲۰٫۷۳']]) {
    if(key) await p.selectOption('#mapDecile',key);
    await p.waitForFunction(t=>document.querySelector('#mapDetail').innerText.includes(t),value);
    assert.equal(url(p).get('deciles'),'1,10');
    assert.equal(url(p).get('mapDecile'),key||null);
    if(!key) await shot(p,'deciles');
  }
  await p.reload({waitUntil:'networkidle'});
  assert.equal(await p.inputValue('#mapDecile'),'10');
  await p.click('[data-style=line]');
  await p.waitForSelector('#plot canvas');
  assert.equal(await p.locator('#plot button').count(),2);
  await p.click('[data-style=map]');
  await p.waitForSelector('#mapDecile');
  assert.equal(await p.inputValue('#mapDecile'),'10');
  await visit(p,'/?items=housing&years=1404&split=item','#viewValues:enabled');
  await p.click('#viewValues');
  assert((await p.innerText('#rows')).includes('—'));
  console.log('F6 map deciles and unavailable 1404 OK');
}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  try {
    const desk=await open(b,1366,768);
    await compare(desk);
    await navigation(desk);
    await keyboard(desk);
    await overview(desk);
    await map(desk);
    for(const [w,h] of [[390,844],[320,568]]) {
      const p=await open(b,w,h);
      await mobile(p,w);
      if(w===390) await overview(p);
      await p.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS');
  } finally {await b.close();}
})().catch(err=>{console.error(err,errors);process.exitCode=1;});
