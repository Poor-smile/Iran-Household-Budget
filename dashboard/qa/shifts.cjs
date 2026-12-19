'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const live=process.argv[2]==='public';
const base=live?'https://hbsir.khordad.site':'http://127.0.0.1:'+Number(process.argv[2]||8741);
const userLink='/combined.html?items=c11112,c11111,c11115,c11113,c11114,c11116&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403&provinces=15&deciles=all&areas=all&basis=household&price=1404&mode=none&sort=2&kind=expense';
async function run(b,width){
  const c=await b.newContext({viewport:{width,height:850},locale:'fa-IR',hasTouch:width<600,serviceWorkers:'block'});
  await c.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  const p=await c.newPage(),errors=[];
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
  const ready=async()=>{
    await p.waitForSelector('#counts:not(:empty)',{state:'attached'});
    await p.waitForFunction(()=>document.querySelector('#counts').textContent.includes('نتیجه'));
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  };
  const nav=async k=>{
    const a=p.locator('#dashboardNav [data-destination='+k+']');
    if(!await a.isVisible())await p.click('#navToggle');
    await a.click();
  };
  const scope=async()=>{if(!await p.isVisible('#to'))await p.click('#shTune')};
  const item=async(k,id)=>{
    await scope();await p.click(k);await p.fill('#catSearch',id.slice(1));await p.click('[data-only="'+id+'"]');await p.click('#catApply');await ready();
  };
  await p.goto(base+userLink);await p.waitForSelector('.cv-row');
  const t=Date.now();await nav('shifts');await ready();
  const start=p.url();
  assert.equal(await p.isVisible('#to'),width>870);
  await p.click('#shTune');
  assert.equal(await p.isVisible('#to'),width<=870);
  await p.click('#shTune');
  assert.equal(await p.isVisible('#to'),width>870);
  console.log('ready',width,Date.now()-t,'ms',await p.innerText('#counts'));
  assert.match(await p.innerText('#counts'),/۵۹ نتیجه از ۱۰۹/);
  await p.click('[data-pane=annual]');
  assert(!await p.isVisible('.sc-keys'));
  assert.match(await p.innerText('.sc-count'),/۳ بار از ۹/);
  await p.click('[data-pane=chart]');
  assert.match(await p.innerText('.sc-keys'),/۱۵۲٫۰۷/);
  await p.click('[data-pane=average]');
  assert.match(await p.innerText('.sc-averages'),/۶٫۱۱/);
  await p.click('[data-pane=table]');
  assert(await p.isVisible('.sc-table')&&!await p.isVisible('.sc-averages'));
  assert.equal(await p.locator('#list button').first().getAttribute('data-id'),'c11142');
  await p.click('[data-pane=family]');
  assert.match(await p.innerText('#family'),/۱۵۵٫۴۶۵/);
  if(!live){
    const a=await new AxeBuilder({page:p}).analyze();
    console.log('axe',a.violations.map(v=>[v.id,v.nodes[0].target]),a.incomplete.map(x=>x.id));
    assert.deepEqual(a.violations.map(v=>v.id),[]);
  }
  for(const [id,n] of [['#csv',21],['#exportList',129],['.sc-png',0]]){
    await p.click(id==='#exportList'?'#jump':'[data-pane=chart]');
    await p.click('#shOutput summary');
    const [download]=await Promise.all([p.waitForEvent('download'),p.click(id==='#csv'?id:'[data-export="'+id+'"]')]);
    const f=await download.path();
    if(n)assert.equal(fs.readFileSync(f,'utf8').split('\r\n').length,n);
    else assert.ok(fs.statSync(f).size>5000);
  }
  await p.click('[data-pane=family]');
  await p.click('#complete');await ready();assert.match(await p.innerText('.sc-keys'),/۳۶٫۲۶/);
  await p.click('[data-pane=family]');await p.click('#complete');await ready();
  await scope();await p.click('[data-m="2"]');await ready();
  assert.match(await p.innerText('#counts'),/۹۹ نتیجه از ۲۹۱/);
  assert.match(await p.innerText('#list button'),/واحد درصد/);
  await p.click('[data-m="4"]');await ready();assert.match(await p.innerText('#counts'),/۱۰۷ نتیجه/);
  await p.click('[data-m="3"]');await ready();
  if(width<=870)await p.click('#shDone');
  await p.click('#jump');await p.click('#next');const previous=p.url();
  await p.click('#list button');await ready();await p.goBack();await ready();assert.equal(p.url(),previous);
  await p.click('[data-pane=annual]');await scope();await p.click('#shAnnual [data-value="-1"]');
  if(width<=870)await p.click('#shDone');
  const link=p.url();await nav('combined');await p.waitForSelector('.cv-row');await nav('shifts');await ready();
  assert.equal(p.url(),link);
  await p.goto(start);await ready();
  await scope();await p.click('[data-field=basis] [data-value="person"]');await ready();assert.match(await p.innerText('.sc-keys'),/۲۰۴٫۶۲/);
  await p.selectOption('#to','1404');await ready();assert.match(await p.innerText('#coverageAlert'),/۱۴۰۴/);
  await p.selectOption('#to','1403');await ready();
  for(const [k,ids] of [['provinces',['15','16']],['deciles',['5','7']]]){
    await p.click('#'+k+'Btn');await p.click('#clearSubset');
    for(const id of ids)await p.check('#subsetList [value="'+id+'"]');
    await p.click('#saveSubset');await ready();
    assert.equal(new URL(p.url()).searchParams.get(k),ids.join(','));
  }
  await p.goto(start);await ready();
  await item('#pickA','c45111');await item('#pickB','s04');
  for(const m of [2,3,5])assert(await p.isDisabled('[data-m="'+m+'"]'));
  assert.match(await p.innerText('#limits'),/مخرج/);
  await p.goto(start);await ready();
  await scope();await p.click('[data-field=areas] [data-value="Rural"]');await ready();
  await item('#pickB','c11213');
  assert.doesNotMatch(await p.innerText('.sc-count'),/۰ بار از ۰/);
  assert.deepEqual(errors,[]);
  console.log('PASS shifts',width);
  await c.close();
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
  for(const w of live?[1366,390]:[1366,390,320])await run(b,w);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
