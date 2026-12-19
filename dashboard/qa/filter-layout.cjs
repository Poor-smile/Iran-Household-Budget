'use strict';
// A single title row with adjacent tab icons and a right-hand filter panel.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8752/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
const pages=[
 ['trends.html','#plot canvas','#showFilters','#controls','#style button'],
 ['combined.html','#comboResult','#comboPanes .edit-view','#comboFilters','#comboPanes [data-result]'],
 ['shifts.html','#shiftPanes','#shTune','#shPanel','#shiftPanes [data-pane]'],
 ['overview?tab=geo','#map','#budgetFiltersToggle','#budgetFilters','#budgetTabs a,#geoViews button'],
 ['reports.html','#catalog','#familyToggle','#reportFilters','#reportHead nav button']
];
async function run(browser,width){
 const context=await browser.newContext({viewport:{width,height:800},colorScheme:width%2?'light':'dark',locale:'fa-IR'});
 await context.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
 const p=await context.newPage(),errors=[];
 p.setDefaultTimeout(16500);
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
 const go=async path=>p.goto(new URL('/'+path,base).href);
 await go('');
 await p.waitForSelector('#spark svg');
 assert(await p.isVisible('.history .area-switch'));
 assert.equal(await p.locator('.desk-tune').count(),0);
 await go('inflation.html');
 await p.waitForSelector('#annual button');
 assert.equal(await p.locator('#rateFiltersToggle').count(),0);
 assert(!(await p.isVisible('#year')));
 await p.click('#monthlyTab');
 await p.waitForSelector('#year:enabled');
 await p.selectOption('#year','1398');
 assert.equal(await p.inputValue('#year'),'1398');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 for(const [path,ready,toggle,panel,tabs] of pages){
   await go(path);
   await p.waitForSelector(ready);await p.waitForSelector(toggle);
   await p.evaluate(()=>document.fonts.ready);
   const expanded=width>870;
   const check=async open=>{
     const h=await p.evaluate(({toggle,tabs,panel})=>{
       const rect=n=>n.getBoundingClientRect();
       const center=n=>rect(n).y+rect(n).height/2;
       const title=document.querySelector('main h1'),button=document.querySelector(toggle);
       const controls=[...document.querySelectorAll(tabs)].filter(n=>n.getClientRects().length);
       const area=document.querySelector(panel);
       const box=rect(area);
       return {single:[...controls,button].every(n=>Math.abs(center(n)-center(title))<=4),
         icons:controls.length>=2&&controls.every(n=>n.querySelector('svg')?.getBoundingClientRect().width>0&&(n.getAttribute('aria-label')||n.innerText.trim())),
         fit:document.documentElement.scrollWidth<=innerWidth+1&&rect(button).left>=0,
         right:box.right>innerWidth/2&&box.width>=299&&box.width<=356,
         shown:!!box.width,expanded:button.getAttribute('aria-expanded'),x:Math.round(rect(button).x),y:Math.round(rect(button).y)};
     },{toggle,tabs,panel});
     assert(h.single&&h.icons&&h.fit&&h.shown===open&&h.expanded===String(open)&&(!open||!expanded||h.right),JSON.stringify({width,path,h}));
     return [h.x,h.y];
   };
   const before=await check(expanded);
   for(const flag of [!expanded,expanded]){
     await p.click(toggle);
     assert.deepEqual(await check(flag),before,path+' '+width);
   }
 }
 assert.deepEqual(errors,[]);
 console.log({width,live,pages:pages.length,errors});
 await context.close();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});
 try{for(const width of (live?[1366,360]:[1366,320,391,871,1101,1441]))await run(browser,width)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

