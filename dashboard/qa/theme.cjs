'use strict';
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8752/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function run(browser,width,height){
 const ctx=await browser.newContext({viewport:{width,height},colorScheme:'dark',locale:'fa-IR',reducedMotion:'reduce'});
 const p=await ctx.newPage(),errors=[],violations=[],review=new Set();
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
 p.setDefaultTimeout(20000);
 const goto=async (path,selector)=>{
   await p.goto(new URL(path,base).href);
   await p.waitForSelector(selector);
   await p.evaluate(()=>document.fonts.ready);
 };
 const check=async (id,scope)=>{
   assert.equal(await p.getAttribute('html','data-theme'),'dark',id);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+' overflow');
   if(live)return;
   const scan=new AxeBuilder({page:p}).withRules(['color-contrast']);
   if(scope)scan.include(scope);
   const result=await scan.analyze();
   for(const v of result.violations)for(const n of v.nodes)violations.push([id,n.target.join(' '),n.any[0]?.message]);
   for(const v of result.incomplete)for(const n of v.nodes)review.add(n.target.join(' '));
 };
 const toggle=async expected=>{
   const url=p.url();
   const drawer=!await p.isVisible('#themeToggle');
   if(drawer)await p.click('#navToggle');
   if(drawer&&expected==='light')await check('drawer','#navDrawer');
   await p.click('#themeToggle');
   assert.equal(await p.getAttribute('html','data-theme'),expected);
   assert.equal(await p.getAttribute('#themeToggle','aria-checked'),String(expected==='dark'));
   if(drawer)await p.keyboard.press('Escape');
   assert.equal(p.url(),url);
 };
 await goto('/','#tourNext');
 for(const i of [1,2,3]){
   await p.waitForFunction(i=>document.querySelector('#tourArt img')?.src.endsWith('tour-'+i+'-dark.webp?v=madar110')&&document.querySelector('#tourArt img').naturalWidth>0,i);
   if(i===1)await check('welcome','#welcomeTour');
   await p.click('#tourNext');
 }
 await p.waitForSelector('#changes b');
 await check('home');
 const art=async dark=>p.waitForFunction(d=>{const img=document.querySelector('.print img');return img.naturalWidth&&img.src.endsWith(d?'tour-3-dark.webp?v=madar110':'tour-3.webp?v=madar110')},dark);
 await art(true);
 await toggle('light');await art(false);
 await p.reload();await p.waitForSelector('#spark svg');
 assert.equal(await p.getAttribute('html','data-theme'),'light');
 await toggle('dark');await art(true);
 await p.click('#appIdentity');assert.match(await p.locator('.app-art').evaluate(n=>getComputedStyle(n).backgroundImage),/tour-1-dark/);
 for(const id of ['appIntro','appPeople','appLog']){await p.click('#'+id);await check(id,'#aboutApp')}
 await p.keyboard.press('Escape');
 await p.click('#pageInfo');await check('guide','#pageGuide');await p.keyboard.press('Escape');
 await goto('/trends.html?items=income,net&years=1401,1402,1403&split=item','#plot canvas');
 await check('trends');
 const bg=()=>p.locator('#plot canvas').evaluate(n=>[...n.getContext('2d').getImageData(1,1,1,1).data].slice(0,3));
 assert.deepEqual(await bg(),[25,39,46]);await toggle('light');assert.deepEqual(await bg(),[255,255,255]);await toggle('dark');assert.deepEqual(await bg(),[25,39,46]);
 await p.click('#viewValues');await check('rows','#trendTable');await p.keyboard.press('Escape');
 if(width<870)await p.click('#showFilters');
 await p.click('#itemsInput');await check('categories','#categoryDialog');await p.keyboard.press('Escape');
 for(const [path,sel] of [['trends.html?items=energy&style=map&years=1401,1402,1403','#mapYear'],['overview','#export:enabled'],['overview?tab=mix','#export:enabled'],['overview?tab=geo','#export:enabled'],['overview?tab=trend','#export:enabled'],['overview?tab=table','#export:enabled'],['inflation.html','#annual button'],['combined.html','#comboPanes'],['shifts.html','#shiftPanes'],['reports.html','#catalog'],['reports.html?id=95','#next'],['reports.html?id=61','#next'],['reports.html?downloads','#jobs .empty']]){
   await goto('/'+path,sel);await check(path);
   if(path==='reports.html'&&width<=870){await p.click('#familyToggle');await check('reportFilters','#reportFilters');await p.click('#familyToggle')}
   if(path==='inflation.html'){await p.click('#monthlyTab');await check('monthly')}
 }
 await toggle('light');
 await goto('/','#spark svg');assert.equal(await p.getAttribute('html','data-theme'),'light');
 await ctx.close();
 console.log({width,height,live,errors,violations:violations.slice(0,12),review:[...review].slice(0,10)});
 assert.deepEqual(errors,[]);
 if(violations.length)process.exitCode=1;
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:live?['--no-proxy-server']:[]});
 try{for(const dims of [[1366,800],[360,780]])await run(browser,...dims)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
