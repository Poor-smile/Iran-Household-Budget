'use strict';
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8752/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(browser,width,height){
 const ctx=await browser.newContext({viewport:{width,height},locale:'fa-IR',reducedMotion:width<500?'reduce':'no-preference'});
 const p=await ctx.newPage();
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
 p.setDefaultTimeout(15000);
 const goto=async path=>{await p.goto(new URL(path,base).href);await p.evaluate(()=>document.fonts.ready)};
 const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),p.url());
 const axe=async()=>{
   if(live)return;
   const result=await new AxeBuilder({page:p}).analyze();
   assert.deepEqual(result.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),[]);
 };
 await goto('/');
 await p.waitForSelector('#welcomeTour[open]');
 for(let i=1;i<=3;i++){
   await p.waitForFunction(i=>document.querySelector('#tourArt img')?.src.endsWith('tour-'+i+'.webp?v=madar110')&&document.querySelector('#tourArt img').naturalWidth>0,i);
   assert(await p.locator('#tourNext').evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight+1));
   if(i===2){await p.click('#tourBack');await p.click('#tourNext')}
   if(i===1)await axe();
   await p.click('#tourNext');
 }
 await p.waitForFunction(()=>localStorage.getItem('hbsir.welcome.v1')==='1');
 await p.reload();
 await p.waitForSelector('#spark svg');
 await fit();
 assert(!await p.isVisible('#welcomeTour'));
 assert.equal(await p.locator('#changes b').count(),6);
 assert.equal(await p.locator('#spark circle').count(),20);
 assert.equal(await p.locator('#dashboardNav a').count(),6);
 assert.equal(await p.locator('.tiles a:visible').count(),11);
 assert(await p.locator('.tiles h2').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().top<innerHeight)));
 await axe();
 await p.click('#pageInfo');await p.click('#replayTour');await p.waitForSelector('#welcomeTour[open]');
 await p.keyboard.press('Escape');
 await p.click('[data-area=Rural]');
 const link=await p.getAttribute('#historyLink','href');
 assert(link.includes('areas=Rural'));
 await p.click('#historyLink');await p.waitForSelector('#plot canvas');
 assert.match(await p.innerText('#subtitle'),/ثابت ۱۴۰۴/);
 assert.match(await p.innerText('#scope'),/روستا/);
 await p.click('#viewValues');await p.waitForSelector('#trendTable[open] #rows td');
 assert.equal(await p.locator('#rows tbody tr').count(),20);
 await p.keyboard.press('Escape');
 if(width<870)await p.click('#showFilters');
 for(const id of ['who','years','what']){
   assert(!await p.isVisible('#filterSections'));
   assert(await p.isVisible('#'+id));
   assert.equal(await p.locator('#trendPrimary section:visible').count(),3);
 }
 await goto('/inflation.html');
 await p.click('#annual button[data-year="1403"]');
 assert.equal(await p.locator('#monthly tr').count(),12);
 await p.click('#annualTab');assert(!await p.isVisible('#detail'));
 for(const path of ['/','/trends.html','/overview','/combined.html','/shifts.html','/inflation.html','/reports.html','/reports.html?id=61','/reports.html?downloads']){
   await goto(path);
   await p.waitForSelector('#pageInfo');
   await fit();
   assert.equal(await p.locator('body>footer:visible,[data-info]:visible').count(),0);
   await p.click('#pageInfo');await p.waitForSelector('#pageGuide[open]');
   await p.waitForFunction(()=>document.querySelector('#guideBody').innerText.length>60&&!document.querySelector('#guideBody').innerText.includes('در حال دریافت توضیحات'));
   assert((await p.innerText('#guideBody')).length>60,path);
   await p.keyboard.press('Escape');await p.waitForSelector('#pageGuide',{state:'hidden'});
 }
 if(!live){
   let release;
   const hold=new Promise(done=>{release=done});
   await p.route('**/api/rollups',async route=>{await hold;await route.continue()},{times:1});
   await goto('/overview');
   await p.click('#pageInfo');
   assert.match(await p.innerText('#guideBody'),/در حال دریافت توضیحات/);
   release();
   await p.waitForFunction(()=>document.querySelector('#guideBody').innerText.length>500);
   assert(await p.isVisible('#pageGuide'));
   await p.keyboard.press('Escape');
 }
 await goto('/?items=income,net&years=1403&price=1404&split=item');
 await p.waitForSelector('#plot canvas');
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log({width,height,live,home:true,tour:true,sections:true,errors});
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:live?['--no-proxy-server']:[]});
 try{for(const dims of [[1366,768],[360,740],[320,640]])await run(browser,...dims)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
