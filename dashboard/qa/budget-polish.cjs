'use strict';
// Browser regression checks for the compact budget selector, year-specific samples and CPI tables.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8767/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(browser,width,colorScheme) {
  const context=await browser.newContext({viewport:{width,height:width<360?640:800},hasTouch:width<600,locale:'fa-IR',colorScheme});
  const p=await context.newPage(),errors=[];
  p.setDefaultTimeout(13000);
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
  await p.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  const go=async path=>{
    await p.goto(new URL(path,base).href);
    await p.waitForSelector(path.startsWith('overview')?'#export:enabled':'#annual button');
    await p.evaluate(()=>document.fonts.ready);
  };
  const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const select=async(n,button)=>width<366?p.selectOption('#budgetSubview',String(n)):p.click(button);
  await go('overview?tab=geo');
  const tune=await p.locator('#budgetFiltersToggle').boundingBox();
  if(width<366){
    const hits=await p.locator('#budgetTabs a,#budgetSubview,#budgetFiltersToggle').evaluateAll(nodes=>nodes.map(el=>{
      const r=el.getBoundingClientRect();
      return Math.min(r.width,r.height)>=40&&r.left>=-1&&r.right<=innerWidth+1 &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    assert.equal(hits.length,6);assert(hits.every(Boolean));
  }
  await select(1,'[data-action=ranking]');await p.waitForSelector('.ranking button');
  await select(0,'[data-action=map]');await p.waitForSelector('#map');
  assert.deepEqual(await p.locator('#budgetFiltersToggle').boundingBox(),tune);
  await p.click('#budgetTabs a[data-tab=mix]');
  assert(await p.isVisible('.part .detail-note'));
  await select(0,'[data-view=home]');await p.waitForSelector('.summary');
  assert(await p.isVisible('#content>.detail-note'));await fit();
  await go('overview?year=1390');
  assert.match(await p.innerText('.insight'),/سالی پس از ۱۳۹۰/);
  assert.equal(await p.locator('.measures .amount').count(),2);
  assert.equal(await p.locator('.shares .amount').count(),3);
  await go('overview?tab=table&price=1404');
  assert.equal(await p.locator('[data-action=download]').count(),1);
  assert.equal(await p.locator('tbody tr').count(),31);
  assert.deepEqual(await p.locator('thead [data-sort]').evaluateAll(nodes=>nodes.slice(0,3).map(n=>n.dataset.sort)),['province','net','income']);
  await p.click('#export');
  assert.match(await p.innerText('#exportRows'),/۳۱/);
  assert.match(await p.innerText('#exportScope'),/قیمت ثابت ۱۴۰۴/);
  for (const [action,count] of [['summary',1],['download',31]]){
    if(action==='download')await p.click('#export');
    const [file]=await Promise.all([p.waitForEvent('download'),p.click('[data-action='+action+']')]);
    const lines=require('node:fs').readFileSync(await file.path(),'utf8').trim().split(/\r?\n/);
    assert.equal(lines.length,count+1);
    assert.match(lines[0],/جمع وزن درآمد/);
    assert.match(lines[0],/ریال ثابت ۱۴۰۴/);
    assert(await p.locator('#export').evaluate(el=>el===document.activeElement));
    await file.delete();
  }
  await fit();
  await go('overview?tab=trend&area=Rural&price=1404');
  const row=p.locator('.series-row[data-year="1404"]');
  assert.match(await row.innerText(),/۱۷٬۸۵۶/);
  assert.match(await p.innerText('.series .description'),/هر خانوار، میلیون تومان به قیمت ثابت ۱۴۰۴/);
  assert(!/۱۷٬۸۵۶/.test(await p.innerText('#selectionScope')));
  assert.equal(await p.locator('.series-row small').count(),15);
  assert(await p.locator('.series-row').evaluateAll(rows=>rows.every(r=>r.scrollWidth<=r.clientWidth+1)));
  await select(1,'[data-jump=annualDeciles]');await p.waitForSelector('#annualDeciles');
  assert.equal(await p.locator('.series-row small').count(),10);await fit();
  await go('inflation.html?year=1393');
  assert.match(await p.innerText('#annualCoverage'),/۱۴۰۴/);
  assert.equal(await p.locator('#annual .no-rate').count(),1);
  assert.equal(await p.locator('#annual tr:has(.no-rate) .rate span').count(),0);
  await p.click('#monthlyTab');
  for(const key of ['mom','yoy','year']){
    await p.click('[data-rate='+key+']');
    assert(await p.isVisible('#rateNote'));
    assert((await p.innerText('#rateNote')).length>15);
    await fit();
  }
  await p.click('[data-rate=year]');
  assert(!await p.isVisible('#rateNote'));
  assert.match(await p.innerText('#detail .index-base'),/کل کشور.*۱۴۰۰ = ۱۰۰/);
  assert.equal(await p.locator('#detail thead th:has-text("٪")').count(),3);
  assert.equal(await p.locator('#monthly tr').count(),12);
  const failures=await p.evaluate(()=>{
    const input=document.querySelector('#year'),panel=document.querySelector('#detail'),bad=[];
    for(const o of input.options){
      input.value=o.value;input.dispatchEvent(new Event('change'));
      if(panel.scrollWidth>panel.clientWidth+1)bad.push([o.value,'overflow',panel.scrollWidth,panel.clientWidth]);
      for(const td of panel.querySelectorAll('th,td')){
        const min=td.matches('td:not(:first-child)')?14:13;
        if(parseFloat(getComputedStyle(td).fontSize)<min||td.scrollWidth>td.clientWidth+1)bad.push([o.value,td.textContent]);
      }
    }
    return bad;
  });
  assert.deepEqual(failures,[]);await fit();
  assert.deepEqual(errors,[]);
  console.log({width,colorScheme,live,failures});
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});
  try{for(const width of (live?[1366,320,390]:[320,390,1366,365,366]))for(const theme of ['light','dark'])await run(browser,width,theme)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
