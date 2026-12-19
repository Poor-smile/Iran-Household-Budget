'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8768/');
assert(['127.0.0.1','hbsir.khordad.site'].includes(base.hostname));
async function run(b,width){
 const mobile=width<=870;
 const p=await b.newPage({baseURL:base.href,viewport:{width,height:width===320?640:844},hasTouch:mobile,locale:'fa-IR',colorScheme:width===390?'dark':'light'});
 const errors=[];p.setDefaultTimeout(5800);
 p.on('pageerror',e=>errors.push(String(e)));
 await p.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1',1));
 const q=k=>new URL(p.url()).searchParams.get(k);
 const shot=async n=>{
  await p.evaluate(()=>document.fonts.ready);
  await p.waitForTimeout(140);
  if(process.env.TREND_SHOTS)await p.screenshot({path:'temp/trend103-'+width+n+'.jpg',quality:90});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n);
 };
 await p.goto('/trends.html');await p.waitForSelector('#plot canvas');
 if(mobile)await p.click('#showFilters');
 await shot('filters');
 for(const id of ['itemsInput','start','end','areas','provincesInput','deciles'])assert(await p.isVisible('#'+id));
 await p.click('#itemsInput');
 await p.waitForSelector('#catSearch');await p.fill('#catSearch','برنج');
 await p.check('#catWeight');await p.selectOption('#catFilter','full');await shot('pick');
 assert(await p.isChecked('#catWeight'));
 await p.click('[data-only=c11111]');await p.click('#catUndo');assert.equal(await p.locator('#catPicked [data-remove=net]').count(),1);
 await p.click('[data-only=c11111]');await p.click('#catApply');
 assert.equal(q('items'),'c11111');assert(await p.isVisible('#controls'));
 assert.equal(await p.evaluate(()=>document.activeElement.id),'itemsInput');
 await p.click('[data-metric=quantity]');await p.click('[data-areas=Urban]');
 await p.fill('#provincesInput','لرستان');await p.keyboard.press('Enter');
 assert(await p.isVisible('#provincesList'));await p.keyboard.press('Escape');
 assert(!await p.isVisible('#provincesList'));assert(await p.isVisible('#controls'));
 await p.click('[data-decile="4"]');await p.click('[data-decile="5"]');
 assert.equal(q('deciles'),'4,5');assert.equal(q('provinces'),'15');
 await p.click('#trendMore summary');await p.click('#reset');assert.equal(q('items'),'net');
 await p.click('#trendUndo button');assert.equal(q('items'),'c11111');assert.equal(q('deciles'),'4,5');
 await p.click(mobile?'#seeResult':'#showFilters');await p.waitForFunction(()=>!document.querySelector('#chartStatus').hasAttribute('data-calculating'));await shot('closed');assert.match(await p.innerText('#chartStatus'),/نمونهٔ گزارش‌دهنده کافی نیست/);
 assert.match(await p.innerText('.filter-recap'),/لرستان/);
 await p.click('.filter-recap [aria-label*="برداشتن شرط لرستان"]');
 assert.equal(q('provinces'),'all');await p.waitForSelector('#plot canvas');
 assert(!await p.isVisible('#controls'));await p.click('#showFilters');
 await p.focus('#start');await p.keyboard.press('Escape');assert(!await p.isVisible('#controls'));
 assert.equal(await p.evaluate(()=>document.activeElement.id),'showFilters');
 assert.deepEqual(errors,[]);await p.close();console.log(width,'trend filters OK');
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:base.hostname==='127.0.0.1'?[]:['--no-proxy-server']});
 try{for(const width of [390,320,1366])await run(b,width)}finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
