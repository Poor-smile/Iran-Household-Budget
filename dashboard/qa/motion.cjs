'use strict';
// Only navigation and reads. Hold responses in the browser to exercise early clicks.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8752/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function audit(browser,width,compact,reducedMotion){
 const context=await browser.newContext({viewport:{width,height:820},reducedMotion,locale:'fa-IR',colorScheme:'light'});
 const p=await context.newPage(),errors=[];
 p.setDefaultTimeout(16000);
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
 await p.addInitScript(c=>{
   localStorage.setItem('hbsir.welcome.v1','1');
   localStorage.setItem('hbsir.navCompact',c?'1':'0');
 },compact);
 const goto=async path=>p.goto(new URL(path,base).href,{waitUntil:'domcontentloaded'});
 const boxes=sel=>p.locator(sel).evaluateAll(ns=>ns.map(n=>{
   const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round);
 }));
 function same(a,b,id){
   assert(a.length&&a.length===b.length&&a.flat().every((n,i)=>Math.abs(n-b.flat()[i])<=1),
     JSON.stringify({width,id,a,b}));
 }
 async function stable(sel,option){
   await p.waitForSelector(sel);
   const coords=await boxes(sel);
   if(option!==undefined)await p.selectOption(sel,option);else await p.click(sel);
   for(const delay of [0,80,170]){
     if(delay)await p.waitForTimeout(delay);
     same(coords,await boxes(sel),sel);
   }
 }
 const menu='#dashboardNav a,#navToggle,#themeToggle';
 if(width>1100){
   await goto('/');await p.waitForSelector('#changes b');
   const rect=await boxes(menu);
   for(const [id,ready] of Object.entries({trends:'#plot canvas',combined:'#comboResult',shifts:'#shiftPanes',inflation:'#annual button',home:'#export:enabled',landing:'#changes b'})){
     await Promise.all([p.waitForEvent('domcontentloaded'),p.click('[data-destination='+id+']')]);
     same(rect,await boxes(menu),id+' start');
     await p.waitForSelector(ready);
     same(rect,await boxes(menu),id+' ready');
   }
 }
 await goto('/overview?tab=geo');
 await p.waitForSelector('#export:enabled');
 if(width<1101){
   await p.click('#navToggle');
   await p.locator('#navDrawer').evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
 }
 const switchRect=await boxes('#themeToggle');
 for(const theme of ['dark','light']){
   await p.click('#themeToggle');
   await p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);
   if(reducedMotion==='reduce')assert.equal(await p.locator('[data-switching]').count(),0);
   await p.waitForFunction(()=>!document.documentElement.hasAttribute('data-switching'));
   same(switchRect,await boxes('#themeToggle'),theme);
 }
 if(width<1101)await p.keyboard.press('Escape');
 const scope=await boxes('.cpi-link');
 for(const tab of ['trend','table','mix','geo']){
   await stable('#budgetTabs [data-tab='+tab+']');
   same(scope,await boxes('.cpi-link'),'year');
 }
 if(width<366){
   await stable('#budgetSubview','1');await stable('#budgetSubview','0');
 }else{
   await stable('[data-action=ranking]');await stable('[data-action=map]');
 }
 await stable('#budgetTabs [data-tab=trend]');
 if(width<366)await stable('#budgetSubview','1');else await stable('[data-jump=annualDeciles]');
 await p.click('#appIdentity');await stable('#appPeople');await stable('#appLog');await p.keyboard.press('Escape');
 for(const [path,ready,sel] of [['combined.html','#comboResult','[data-result=table]'],['shifts.html','#shiftPanes','[data-pane=table]'],['trends.html','#plot canvas','[data-style=map]']]){
   await goto('/'+path);await p.waitForSelector(ready);await stable(sel);
 }
 async function hold(pattern){
   let release;
   const pending=new Promise(resolve=>{release=resolve});
   await p.route(pattern,async r=>{await pending;await r.continue()},{times:1});
   return release;
 }
 const cpi=await hold('**/cpi.json*');
 const periodFont=await hold('**/Vazirmatn.woff2*');
 await goto('/inflation.html');
 const period=await boxes('#monthlyTab');
 await p.click('#monthlyTab');periodFont();cpi();
 await p.evaluate(()=>document.fonts.ready);
 await p.waitForSelector('#monthly tr');
 same(period,await boxes('#monthlyTab'),'inflation');
 const report=await hold('**/api/report-wizard*');
 const font=await hold('**/Vazirmatn.woff2*');
 await goto('/reports.html');
 const sel='#downloads,#library,#pageInfo,#themeToggle';
 const controls=await boxes(sel);
 for(const id of ['downloads','library','downloads'])await p.click('#'+id);
 font();report();
 await p.evaluate(()=>document.fonts.ready);
 await p.waitForSelector('#queue:not([hidden])');
 same(controls,await boxes(sel),'reports');
 await stable('#library');await stable('#downloads');
 assert.deepEqual(errors,[]);
 console.log({width,compact,reducedMotion,errors});
 await context.close();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});
 try{for(const dims of [[1440,true,'no-preference'],[360,false,'no-preference'],[1366,false,'reduce']])await audit(browser,...dims)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

