'use strict';
// GET only. Exercise defaults and eligibility for the complete library locally.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8768/');
const live=url.origin==='https://hbsir.khordad.site';
assert(live||url.hostname==='127.0.0.1');
async function run(browser,width){
 const context=await browser.newContext({baseURL:url.href,viewport:{width,height:width>600?768:844},locale:'fa-IR',hasTouch:width<600,colorScheme:width===390?'dark':'light'});
 await context.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1',1));
 const p=await context.newPage(),errors=[];
 p.setDefaultTimeout(12000);
 p.on('pageerror',err=>errors.push(err.message));
 p.on('request',req=>{if(req.method()!=='GET')errors.push(req.method())});
 const ready=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/report-wizard');
 await p.goto('/reports.html');
 const catalog=(await (await ready).json()).reports;
 await p.waitForSelector('button.card');
 if(width<871)await p.click('#familyToggle');
 await p.click('#families .family[data-family="تراز و کفایت"]');
 if(width<871)await p.click('#quickSearch');
 await p.fill(width<871?'#titleQuery':'#find','۶۱');
 if(width<871)await p.press('#titleQuery','Enter');
 assert.equal(await p.locator('button.card').count(),0);
 assert((await p.innerText('#heading')).includes('تراز و کفایت'));
 await p.click('#searchEverywhere');
 assert.equal(await p.locator('button.card').count(),1);
 if(width>870)await p.click('#familyToggle');
 await p.click('.filter-recap [aria-label^="برداشتن"]');
 assert.equal(await p.locator('button.card').count(),138);
 await p.click('#familyToggle');await p.press('#find','Escape');
 assert.equal(await p.getAttribute('#familyToggle','aria-expanded'),'false');
 const navigate=async(id,step=0)=>p.evaluate(({id,step})=>{
   history.pushState(null,'','?id='+id+'&step='+step);
   dispatchEvent(new PopStateEvent('popstate'));
 },{id,step});
 if(!live){
  const issues=await p.evaluate(reports=>{
    const issues=[];
    for(const r of reports){
      if(r.reason)continue;
      for(let step=0;step<(r.items||r.params.length?3:2);step++){
       history.replaceState(null,'','?id='+r.id+'&step='+step);
       dispatchEvent(new PopStateEvent('popstate'));
       const q=s=>document.querySelector(s);
       if(q('#formPage').hidden||!q('#fields').children.length||q('#rTitle').textContent!==r.title)issues.push([r.id,step,'page']);
       if(q('#next').disabled)issues.push([r.id,step,q('#feedback').textContent]);
       if(document.documentElement.scrollWidth>innerWidth+1)issues.push([r.id,step,'overflow']);
      }
    }
    return issues;
  },catalog);
  assert.deepEqual(issues,[]);
 }
 await navigate(107,1);
 await p.click('button[data-choice=pattern0][data-value="+"]');
 assert.equal(await p.getAttribute('button[data-choice=pattern0][data-value="+"]','aria-pressed'),'true');
 await navigate(107,2);
 assert((await p.innerText('#fields')).includes('درآمد افزایشی'));
 await p.click('[data-revise="1"]');
 assert.equal(await p.getAttribute('button[data-choice=pattern0][data-value="+"]','aria-pressed'),'true');
 await navigate(66);await p.click('button[data-choice=basis][data-value=person]');
 assert((await p.textContent('#details')).includes('هر نفر'));
 await navigate(134,1);await p.fill('[data-number=payment]','12345678');
 assert.equal(await p.inputValue('[data-number=payment]'),'۱۲٬۳۴۵٬۶۷۸');
 await p.fill('[data-number=rounds]','23');await p.click('[data-round="1"]');
 assert.equal(await p.inputValue('[data-number=rounds]'),'۲۴');
 await navigate(61,1);
 const items=await p.innerText('[data-list=items]');
 await p.click('[data-clear=items]');assert(await p.isDisabled('#next'));
 await p.click('[data-restore=items]');assert.equal(await p.innerText('[data-list=items]'),items);
 assert(await p.isEnabled('#next'));
 assert.deepEqual(errors,[]);
 console.log({width,forms:live?'smoke':catalog.filter(r=>!r.reason).length,errors});
 await context.close();
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:live?['--no-proxy-server']:[]});
 try{for(const width of live?[1366,390]:[390,1366,320])await run(b,width)}finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
