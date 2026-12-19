'use strict';
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8752/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(browser,width,height){
 const ctx=await browser.newContext({viewport:{width,height},locale:'fa-IR'});
 await ctx.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
 const page=await ctx.newPage(),errors=[];
 page.setDefaultTimeout(15000);
 page.on('pageerror',e=>errors.push(e.message));
 const press=k=>page.keyboard.press(k);
 const modal=page.locator('#aboutApp');
 const pages=[
  ['/','#spark svg'],['/trends.html?items=income,net&years=1402,1403&split=item&price=1404','#plot canvas'],
  ['/overview?tab=geo&year=1403','#export:enabled'],['/combined.html','#comboPanes'],
  ['/shifts.html','#shiftPanes'],['/inflation.html','#annual button'],['/reports.html?id=61','#next']
 ];
 for(const [path,ready] of pages){
   await page.goto(new URL(path,base).href);
   await page.waitForSelector(ready);
   await page.evaluate(()=>document.fonts.ready);
   const url=page.url();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path);
   await page.click('#appIdentity');
   await modal.waitFor();
   assert.equal(await modal.locator('.app-version').innerText(),'نسخهٔ ۱.۰.۳');
   assert(await modal.locator('.app-logo').isVisible());
   assert.equal(await modal.locator('[role=tab]').count(),3);
   for(const [id,key] of [['appSummary',null],['appCredits','ArrowLeft'],['appChanges','End']]){
     if(key)await press(key);
     const panel=modal.locator('#'+id);
     assert(await panel.isVisible(),path+' '+id);
     assert.equal(await modal.locator('[role=tabpanel]:visible').count(),1);
     assert(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
     if(id==='appCredits'){
       const copy=await panel.innerText();
       for(const name of ['حسین پوراسمعیل','علی آخوندی','اندیشکدهٔ حکمرانی شریف','مرکز آمار ایران','محمدامین علویان'])assert(copy.includes(name),name);
       const links=await panel.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href));
       for(const link of ['https://poorsmile.ir/','https://gptt.ir/','https://github.com/Iran-Open-Data/HBSIR'])assert(links.includes(link));
     }
     if(id==='appChanges'){
       assert((await panel.locator('li').first().innerText()).includes('۱.۰.۳'));
       assert((await panel.innerText()).includes('۱.۰.۲'));
       assert((await panel.innerText()).includes('۱.۰.۱'));
       assert((await panel.innerText()).includes('۱.۰.۰'));
     }
     if(!live&&path==='/'){
       const result=await new AxeBuilder({page}).include('#aboutApp').analyze();
       assert.deepEqual(result.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),[]);
     }
   }
   await press('ArrowRight');assert(await page.isVisible('#appCredits'));
   await press('Home');assert(await page.isVisible('#appSummary'));
   await press('Escape');await modal.waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>document.activeElement.id),'appIdentity');
   assert.equal(page.url(),url);
   await page.click('#pageInfo');await page.waitForSelector('#pageGuide[open]');
   await press('Escape');
   if(path.startsWith('/reports')){
     await page.click('#appIdentity');await page.click('#appPeople');
     await modal.locator('[data-dismiss]').click();
     assert.equal(await page.getAttribute('#mast .home','href'),'/');
     assert(await page.isVisible('#next'));
   }
 }
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log({width,height,live,pages:pages.length,errors});
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:live?['--no-proxy-server']:[]});
 try{for(const dims of [[1366,768],[320,640],[390,844]])await run(browser,...dims)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
