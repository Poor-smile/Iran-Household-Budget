'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8767/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(b,width,height,colorScheme){
 const p=await b.newPage({baseURL:base.href,viewport:{width,height},colorScheme,locale:'fa-IR',hasTouch:width<600});
 p.setDefaultTimeout(14000);
 await p.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1',1));
 const errors=[];
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()])});
 const shot=async n=>{
   await p.evaluate(()=>document.fonts.ready);
   await p.waitForTimeout(300);
   if(process.env.TIER_SHOTS)await p.screenshot({path:'temp/ux102'+n+width+colorScheme+'.jpg',quality:90});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n);
 };
 await p.goto('/');await p.waitForSelector('#changes b');
 await shot('home');
 assert.equal(await p.locator('.tiles a:visible').count(),11);
 assert(await p.locator('.tiles h2').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().top<innerHeight)));
 await p.click('[data-area=Rural]');
 assert.match(await p.innerText('#sample'),/شهر و روستا/);
 await p.click('#historyLink');await p.waitForSelector('#plot canvas');
 await shot('chart');
 assert.equal(await p.locator('#indicators [aria-haspopup]').count(),1);
 if(width<600){
   assert(!await p.isVisible('#csv'));
   await p.click('#outputToggle');await shot('files');
   assert(await p.isVisible('#csv'));await p.keyboard.press('Escape');
   assert.equal(await p.evaluate(()=>document.activeElement.id),'outputToggle');
   await p.click('#outputToggle');
 }
 const [csv]=await Promise.all([p.waitForEvent('download'),p.click('#csv')]);
 assert.equal(await csv.failure(),null);await csv.delete();
 await p.click('#plot button[aria-pressed=true]:first-child');
 await p.click('#viewValues');await p.waitForSelector('#trendTable[open]');
 assert.match(await p.innerText('#tableContext'),/روستا/);
 assert.match(await p.innerText('#tableScope'),/پنهان/);
 assert.equal(await p.locator('#rows tbody tr').count(),20);
 await shot('table');await p.keyboard.press('Escape');
 if(width<600)await p.click('#showFilters');
 await shot('filters');
 assert(await p.isVisible('#weightHint'));
 await p.click('#itemsInput');
 await p.waitForSelector('#categoryDialog[open]');
 assert.deepEqual(errors,[]);await p.close();console.log(width,colorScheme,'OK');
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:live?['--no-proxy-server']:[]});
 try{for(const dims of [[320,640],[390,844],[1366,768]])for(const mode of ['light','dark'])await run(b,...dims,mode)}
 finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
