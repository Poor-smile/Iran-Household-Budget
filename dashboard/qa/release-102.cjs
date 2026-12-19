'use strict';
// Read-only browser scenarios, including a fresh downloads session. No orders submitted.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8767/');
const live=url.origin==='https://hbsir.khordad.site';
assert(live||url.hostname==='127.0.0.1');
async function run(browser,width,height,colorScheme){
 const ctx=await browser.newContext({baseURL:url.href,viewport:{width,height},colorScheme,locale:'fa-IR',hasTouch:width<600});
 await ctx.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1',1));
 const p=await ctx.newPage(),errors=[];
 p.setDefaultTimeout(18000);
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()])});
 const snap=async k=>{
   await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),k);
   if(process.env.HBSIR_QA_SHOTS){
     fs.mkdirSync('temp/qa102-images',{recursive:true});
     await p.screenshot({path:'temp/qa102-images/'+k+width+colorScheme+'.jpg',quality:90});
   }
 };
 await p.goto('/');await p.waitForSelector('#changes b');await snap('home');
 const path=await p.getAttribute('#sixLink','href');
 await p.goto(path);await p.waitForSelector('.cv-metrics button');await snap('six');
 const cells=p.locator('.cv-metrics button');
 assert.equal(await cells.count(),6);
 const bottom=await cells.evaluateAll(a=>Math.max(...a.map(e=>e.getBoundingClientRect().bottom)));
 assert(bottom<=height,'sixth metric below fold '+bottom);
 for(let i=0;i<6;i++){
   const summary=await cells.nth(i).locator('strong').innerText();
   assert.equal(summary,await p.locator('.cv-row').nth(i).locator('.cv-diff strong').innerText());
 }
 await cells.nth(5).click();
 assert.equal(await p.locator('.cv-row:visible').count(),1);
 assert.match(await p.innerText('.cv-row:visible'),/ارزش واحد/);
 await p.click('[data-all-metrics]');assert.equal(await p.locator('.cv-row:visible').count(),6);
 await p.click('[data-result=table]');assert(!await p.isVisible('.cv-summary'));
 await p.click('[data-result=chart]');assert(await p.isVisible('.cv-summary'));
 await p.goto('/combined.html');await p.waitForSelector('[data-pick-weight]');
 assert.equal(await p.locator('.cv-unavailable').count(),2);await snap('weight');
 await p.click('[data-pick-weight]');assert.equal(await p.inputValue('#catFilter'),'kg');
 await p.fill('#catSearch','برنج');await p.waitForSelector('#catList [data-only="c11111"]');await snap('pick');
 await p.keyboard.press('Escape');
 await p.goto('/reports.html?downloads');await p.waitForSelector('#create');
 assert(!await p.isVisible('#more'));await snap('queue');await p.click('#create');
 await p.waitForSelector('#cards [data-id]');
 assert.equal(await p.locator('#cards [data-id]').count(),138);
 if(width<870)await p.click('#familyToggle');
 await p.locator('.family[data-family]:not([data-family=""])').first().click();
 await p.waitForSelector('#cards button');assert.equal(await p.locator('.ctop>span:not(.glyph)').count(),0);
 await snap('cards');
 await p.goto('/reports.html?id=61');await p.waitForSelector('#next');
 if(width<870){await p.click('#reviewChoices');assert(await p.isVisible('#details'));await p.click('#reviewChoices');assert(!await p.isVisible('#details'))}
 await snap('wizard');assert.deepEqual(errors,[]);
 console.log({width,height,colorScheme,bottom,live,errors});await ctx.close()
}
(async()=>{let b=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});try{
 for(let args of [[1366,768,'light'],[320,640,'light'],[390,844,'dark'],[1366,768,'dark'],[390,844,'light'],[320,640,'dark']])await run(b,...args);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
