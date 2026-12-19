'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8767/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(b,width,height,colorScheme){
 const c=await b.newContext({viewport:{width,height},baseURL:base.href,locale:'fa-IR',hasTouch:width<600,colorScheme});
 await c.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1',1));
 const p=await c.newPage(),errors=[];
 p.setDefaultTimeout(14000);
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()])});
 const snap=async n=>{
   await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
   if(process.env.HBSIR_QA_SHOTS){
     fs.mkdirSync('temp/qa101',{recursive:true});
     await p.screenshot({path:'temp/qa101/'+n+width+'.png'});
   }
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n+' '+width);
 };
 await p.goto('/');await p.waitForSelector('#changes b');
 await p.click('[data-area=Rural]');await snap('home');
 assert.match(await p.innerText('#sample'),/کل کشور، شهر و روستا/);
 assert.match(await p.getAttribute('#historyLink','href'),/areas=Rural/);
 assert.match(await p.getAttribute('#sixLink','href'),/areas=all/);
 await p.click('#appIdentity');await p.click('#appLog');await snap('about');
 assert.match(await p.innerText('.app-version'),/۱\.۰\.۲/);await p.keyboard.press('Escape');
 await p.goto('/combined.html');await p.waitForSelector('.cv-row');await snap('combo');
 assert.equal(await p.locator('.cv-row').count(),4);
 await p.click('[data-pick-weight]');assert.equal(await p.inputValue('#catFilter'),'kg');
 await p.click('#catList [data-only="c11211"]');await p.click('#catApply');
 await p.waitForFunction(()=>document.querySelectorAll('.cv-row').length===6);await snap('weight');
 assert.equal(await p.locator('.cv-row').count(),6);
 if(width<600){
   await p.click('#comboPanes .edit-view');
   await p.locator('#comboFilters button:visible').first().focus();
   let visited=new Set();
   for(let i=0;i<24;i++){
     await p.keyboard.press('Tab');await p.waitForTimeout(90);
     const state=await p.evaluate(()=>{
       const el=document.activeElement,r=el.getBoundingClientRect(),bar=document.querySelector('#showComboResult');
       return [el.id,Math.round(r.bottom),Math.round(bar.getBoundingClientRect().top),el.closest('#comboFilters')!==null];
     });
     if(!state[3])break;
     if(['provincesBtn','decilesBtn','areas','basis','prices'].includes(state[0])){
       visited.add(state[0]);assert(state[1]+7<=state[2],JSON.stringify({width,state}));
     }
   }
   assert(visited.has('provincesBtn')&&visited.has('decilesBtn'));
 }
 await p.goto('/shifts.html');await p.waitForSelector('.sc-key');await snap('shift');
 async function colors(){
   assert.match(await p.innerText('.sc-key.sc-0'),/درآمد/);
   assert.match(await p.innerText('.sc-key.sc-1'),/هزینه/);
   assert.match(await p.locator('.sh-pair .sh-warm strong').textContent(),/هزینه/);
 }
 await colors();
 if(width<600)await p.click('#shTune');
 await p.click('#swap');await p.waitForSelector('.sc-key.sc-0:first-child',{state:'attached'});await colors();
 await p.goto('/shifts.html?items=c11111,c11112,c11113,c11114,c11115,c11116&compare=c11211,c11212&m=3');
 if(width<600)await p.click('#shTune');
 await p.click('#sgGo');await p.waitForSelector('#sgArea .sm-province',{state:'attached'});
 if(await p.isVisible('#shDone'))await p.click('#shDone');
 if(width<600)await p.click('#sgMapJump');
 await p.waitForSelector('.sm-map .sm-stage');await snap('map');
 const end=await p.evaluate(()=>['.sm-legend','.sm-stage'].map(k=>Math.round(document.querySelector(k).getBoundingClientRect().bottom)));
 console.log(width,colorScheme,'map bottom',end);
 if(width>=1100)assert(Math.max(...end)<=height);
 assert.deepEqual(errors,[]);await c.close();
}
(async()=>{let b=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});try{
 for(let args of [[1366,768,'light'],[320,640,'light'],[390,844,'dark']])await run(b,...args);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
