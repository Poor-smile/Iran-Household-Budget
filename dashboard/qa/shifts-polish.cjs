'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8767/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(b,width,colorScheme){
 const height=width===1366?768:width===320?640:844;
 const c=await b.newContext({viewport:{width,height},baseURL:base.href,locale:'fa-IR',hasTouch:width<600,colorScheme});
 try{
 await c.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1',1));
 const p=await c.newPage(),errors=[];
 p.setDefaultTimeout(15500);
 p.on('pageerror',e=>errors.push(String(e)));
 const snap=async n=>{
   await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);
   if(process.env.HBSIR_QA_SHOTS)await p.screenshot({path:'temp/basket102-'+n+width+colorScheme+'.jpg',quality:88});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n+' '+width);
 };
 const a='c11111,c11112,c11113,c11114,c11115,c11116';
 const url='/shifts.html?items='+a+'&compare=c11211,c11212&m=3&years=1394,1403';
 await p.goto(url+'&provinces=15');
 await p.waitForSelector('#readout button');
 await snap('chart');
 assert.match(await p.innerText('#readout'),/برعکس/);
 await p.click('#readout button');await p.waitForSelector('#family tr');await snap('family');
 await p.goto(url+'&view=grid&mapmode=intensity');
 await p.waitForSelector('.sm-map .sm-stage');await snap('grid');
 assert.match(await p.innerText('.sm-heading'),/بزرگ‌ترین تغییر/);
 assert.match(await p.innerText('#sgCounts'),/جانشینی/);
 const end=await p.evaluate(()=>['.sm-legend','.sm-stage'].map(k=>Math.round(document.querySelector(k).getBoundingClientRect().bottom)));
 console.log(width,colorScheme,'map bottom',end);
 if(width>=1100)assert(Math.max(...end)<=height);
 await p.goto(url.replace('1403','1404'));
 await p.waitForSelector('#coverageAlert button');await p.click('#coverageAlert button');
 await p.waitForSelector('.sc-keys');assert.equal(await p.inputValue('#to'),'1403');
 assert.deepEqual(errors,[]);
 }finally{await c.close()}
}
(async()=>{let b=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});try{
 for(let w of [1366,390,320])for(let t of ['light','dark'])await run(b,w,t);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
