'use strict';
// Run with the dashboard on the local loopback port and the QA dependencies installed.
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const out=path.resolve(__dirname,'../../output/navigation');
const host=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8741').origin;
assert.match(host,/^http:\/\/127\.0\.0\.1(?::\d+)?$/);
const keys=['landing','trends','combined','shifts','home','inflation'];
const tabs=['mix','geo','trend','table'];
const annual=id=>id==='home'||tabs.includes(id);
const nav=id=>'#dashboardNav [data-destination="'+id+'"]';
const tab=id=>id==='home'?'#budgetViews [data-view="home"]':'#budgetTabs [data-tab="'+id+'"]';
fs.mkdirSync(out,{recursive:true});
async function run(browser,width,height){
  const mobile=width<600;
  const compact=width<366;
  const context=await browser.newContext({viewport:{width,height},locale:'fa-IR',hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  await context.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  const p=await context.newPage();
  const errors=[];
  p.setDefaultTimeout(7500);
  await context.route('**/*',r=>new URL(r.request().url()).origin===host?r.continue():r.abort());
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('response',r=>{if (r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname);});
  const snap=name=>p.screenshot({path:path.join(out,width+'-'+name+'.png'),animations:'disabled'});
  const entries=()=>p.evaluate(()=>history.length);
  const initial='/trends.html?items=net,income&years=1399,1404&areas=Urban&split=item';
  const inspect=async id=>{
    await p.waitForSelector(id==='landing'?'body[data-page="landing"]':id==='trends'?'#plot canvas':id==='combined'?'#comboResult:not([hidden])':id==='shifts'?'#shiftPanes':id==='inflation'?'#tables:not([hidden])':'#export:enabled');
    await p.waitForSelector(nav(annual(id)?'home':id)+'[aria-current=page]',{state:'attached'});
    if(annual(id)){
      assert.deepEqual(await p.locator('#budgetTabs a').evaluateAll(nodes=>nodes.map(a=>a.dataset.tab)),tabs);
      assert.equal(await p.locator('#budgetTabs [aria-current=page]').count(),1);
      await p.waitForSelector(tab(id)+'[aria-current=page]',{state:compact&&id==='home'?'attached':'visible'});
      if(id==='mix')await p.waitForSelector('#budgetViews [data-view="mix"][aria-current=page]',{state:compact?'attached':'visible'});
      if(compact&&['home','mix'].includes(id)){
        assert(await p.isVisible('#budgetSubview'));
        assert.equal(await p.inputValue('#budgetSubview'),id==='home'?'0':'1');
      }
      if(id==='home')assert.equal(await p.locator('#content .map-panel,#content .part').count(),0);
      assert(await p.locator('#budgetTabs a').evaluateAll(nodes=>nodes.every(a=>{
        const r=a.getBoundingClientRect();
        return r.left>=0 && r.right<=innerWidth+1 && r.height>=44 && r.width>=44;
      })));
    }
    assert.equal(await p.locator('.dashboard-report[href="/reports.html"]').count(),1);
    assert(await p.isVisible('.dashboard-header .dashboard-report'));
    if(mobile){
      assert(!await p.isVisible('#dashboardNav'));
      await p.tap('#navToggle');
      await p.waitForSelector('#navDrawer[open]');
      await p.evaluate(()=>Promise.all(document.getElementById('navDrawer').getAnimations().map(a=>a.finished)));
      assert(await p.isVisible('#navDrawer .dashboard-report'));
    }
    const data=await p.locator('#dashboardNav').evaluate(el=>({
      links:[...el.querySelectorAll('a')].map(a=>a.dataset.destination),
      fit:[...el.querySelectorAll('a')].every(a=>{
        const r=a.getBoundingClientRect();
        return r.left>=0 && r.right<=innerWidth+1 && r.height>=44 && r.width>=44 && a.origin===location.origin;
      }),
      active:el.querySelectorAll('[aria-current]').length,
      overflow:document.documentElement.scrollWidth>innerWidth+1
    }));
    assert.deepEqual(data,{links:keys,fit:true,active:1,overflow:false});
    if(mobile){
      await p.keyboard.press('Escape');
      await p.waitForSelector('.dashboard-header .dashboard-report');
      assert(await p.isVisible('#navToggle:focus'));
    }
  };
  const activate=selector=>mobile?p.tap(selector):p.click(selector);
  const goto=async id=>{
    if(!annual(id)||!await p.isVisible('#budgetTabs')){
      if(mobile)await p.tap('#navToggle');
      await activate(nav(annual(id)?'home':id));
      if(annual(id))await p.waitForSelector('#export:enabled');
    }
    if(annual(id)){
      if(id==='home'&&await p.locator('#budgetViews').evaluate(el=>el.hidden))await activate(tab('mix'));
      if(id==='home'&&compact)await p.selectOption('#budgetSubview','0');
      else await activate(tab(id));
    }
    await inspect(id);
  };
  const verifyScope=async()=>{
    assert.equal(await p.inputValue('#year'),'1403');
    assert.equal(await p.inputValue('#base'),'1400');
    assert.equal(await p.inputValue('#province'),'7');
    assert.equal(await p.inputValue('#decile'),'4');
    assert.equal(await p.inputValue('#price'),'1404');
    assert.equal(await p.getAttribute('[data-area=Rural]','aria-pressed'),'true');
  };
  const skip=async target=>{
    const route=p.url(), n=await entries();
    await p.focus('.skip');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(()=>document.activeElement.id),target);
    assert.equal(p.url(),route);
    assert.equal(await entries(),n);
  };
  const accessibility=async()=>{
    const result=await new AxeBuilder({page:p}).include(mobile?'#navDrawer':'.dashboard-header').include('#dashboardNav').include('#budgetTabs').analyze();
    assert.deepEqual(result.violations.map(v=>v.id),[]);
  };
  await p.goto(host+'/');
  await inspect('landing');
  await goto('trends');
  assert.equal(new URL(p.url()).pathname,'/trends.html');
  await p.goto(host+initial);
  await inspect('trends');
  await snap('trends');
  if (!mobile) {
    await p.click('#navToggle');
    assert.equal(await p.getAttribute('html','data-rail'),'compact');
    await p.focus(nav('home'));
    assert.equal(await p.innerText('.nav-tip'),'بودجه به تفکیک');
    await p.keyboard.press('Escape');
    assert(!await p.isVisible('.nav-tip'));
    await snap('compact');
  }
  await skip('chartTitle');
  await goto('combined');
  if (!mobile) {
    assert.equal(await p.getAttribute('html','data-rail'),'compact');
    await p.click('#navToggle');
    assert.equal(await p.getAttribute('html','data-rail'),'full');
  }
  await goto('trends');
  await goto('mix');
  assert.equal(await p.inputValue('#base'),'1399');
  await skip('content');
  const start=await entries();
  if(mobile)await activate('#budgetFiltersToggle');
  await p.selectOption('#year','1403');
  await p.selectOption('#province','7');
  await p.selectOption('#decile','4');
  await p.click('[data-area=Rural]');
  await p.selectOption('#price','1404');
  await p.selectOption('#base','1400');
  await verifyScope();
  await goto('mix');
  assert.equal(await entries(),start);
  await goto('trends');
  await skip('chartTitle');
  await goto('mix');
  await verifyScope();
  const sequence=[['mix',p.url()]];
  const length=await entries();
  for (const id of ['geo','trend','table','mix','home']) {
    await goto(id);
    await goto(id);
    sequence.push([id,p.url()]);
  }
  assert.equal(await entries(),length+5);
  for (const [id,route] of sequence.slice(0,-1).reverse()) {
    await p.goBack(); await inspect(id); assert.equal(p.url(),route);
  }
  await verifyScope();
  for (const [id,route] of sequence.slice(1)) {
    await p.goForward(); await inspect(id); assert.equal(p.url(),route);
  }
  await goto('inflation');
  await skip('inflationTitle');
  await p.click('#monthlyTab');
  if(mobile)await activate('#rateFiltersToggle');
  await p.selectOption('#year','1398');
  await goto('table');
  await goto('inflation');
  assert.equal(await p.inputValue('#year'),'1398');
  await goto('trends');
  await goto('mix');
  await verifyScope();
  await p.click('.cpi-link');
  await inspect('inflation');
  assert.equal(await p.inputValue('#year'),'1404');
  await snap('inflation');
  if(mobile)await activate('#rateFiltersToggle');
  await p.click('#returnSource');
  await inspect('mix');await verifyScope();
  await p.click('a.category[href*="items=energy&"]');
  await inspect('trends');
  assert.equal(await p.locator('dialog[open]').count(),0);
  await skip('chartTitle');
  await goto('inflation');
  if(mobile)await activate('#rateFiltersToggle');
  await p.click('#returnSource');
  await inspect('trends');
  await goto('geo');
  await goto('trends');
  await goto('mix');
  await verifyScope();
  await p.reload();
  await inspect('mix');await verifyScope();
  await snap('mix');
  await p.focus(tab('mix'));
  await p.keyboard.press('ArrowLeft');
  assert(await p.isVisible(tab('geo')+':focus'));
  await p.keyboard.press('End');
  assert(await p.isVisible(tab('table')+':focus'));
  await p.keyboard.press('Home');
  assert(await p.isVisible(tab('mix')+':focus'));
  if (mobile) {
    await p.goto(host+'/overview?tab=table');
    await inspect('table');
    await p.waitForSelector('#export:enabled');
    await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
    assert((await p.locator('#navToggle').boundingBox()).y>=0);
    await p.tap('#navToggle');
    await p.waitForSelector('#navDrawer[open]');
    await snap('end');
    await accessibility();
    await p.keyboard.press('Escape');
    await p.tap(tab('geo'));
    await inspect('geo');
    assert.equal(await p.evaluate(()=>scrollY),0);
  } else {
    await accessibility();
    const [other]=await Promise.all([context.waitForEvent('page'),p.click(tab('table'),{modifiers:['Control']})]);
    await other.waitForSelector(tab('table')+'[aria-current=page]');
    assert.equal(await other.inputValue('#province'),'7');
    await other.close();
    await inspect('mix');
  }
  await goto('geo');
  if(compact)await p.selectOption('#budgetSubview','1');else await activate('[data-action=ranking]');
  assert(await p.isVisible('.ranking button')&&!await p.isVisible('#map'));
  await goto('trend');
  if(compact)await p.selectOption('#budgetSubview','1');else await activate('[data-jump=annualDeciles]');
  assert(await p.isVisible('#annualDeciles')&&!await p.isVisible('#annualYears'));
  await p.goBack();await inspect('geo');
  assert(await p.isVisible('.ranking button'));
  if(compact)await p.selectOption('#budgetSubview','0');else await activate('[data-action=map]');
  assert(await p.isVisible('#map')&&!await p.isVisible('.ranking'));
  await goto('table');
  await activate('#pageInfo');
  await p.waitForSelector('#pageGuide[open]');
  assert.match(await p.innerText('#pageGuide'),/سهم‌ها بر اساس هزینهٔ خالص/);
  await p.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS',width,keys.length,'destinations, four annual tabs, summary, comparison, filters, Back/Forward, inflation year, skip, direct links, navigation axe');
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {for(const [w,h] of [[1366,768],[320,568],[390,844]]) await run(browser,w,h);}
  finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
