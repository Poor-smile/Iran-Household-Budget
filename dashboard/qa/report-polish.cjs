'use strict';
// Visual regression tests for the library and filters. No job is submitted.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8741/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
async function audit(browser,width,height,colorScheme){
 const p=await browser.newPage({viewport:{width,height},colorScheme,locale:'fa-IR',baseURL:base.href});
 const errors=[];
 p.on('pageerror',e=>errors.push(String(e)));
 p.setDefaultTimeout(16000);
 await p.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
 await p.goto('/reports.html');
 await p.waitForSelector('button.card');
 await p.evaluate(()=>document.fonts.ready);
 const visible=await p.locator('button.card').evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().bottom<=innerHeight).length);
 if(width===390)assert(visible>=4,'Four cards should fit: '+visible);
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const scroll=await p.locator('#cards').evaluate(el=>{el.scrollTop=721;return el.scrollTop});
 const target=await p.locator('#cards').evaluate(el=>Array.from(el.querySelectorAll('button.card')).find(n=>n.getBoundingClientRect().top>=el.getBoundingClientRect().top).dataset.id);
 await p.click('button[data-id="'+target+'"]');
 const saved=await p.evaluate(()=>document.getElementById('formPage').hidden);
 assert(!saved);
 await p.click('#choose');
 assert(Math.abs(await p.locator('#cards').evaluate(e=>e.scrollTop)-scroll)<=1);
 const small=width<=870;
 if(small)await p.click('#quickSearch');
 const input=small?'#titleQuery':'#find';
 if(small)assert(await p.locator(input+':focus').count());
 await p.fill(input,'۶۱');
 if(small)await p.press(input,'Enter');
 assert.equal(await p.locator('button.card').count(),1);
 await p.click('button[data-id="61"]');
 await p.waitForSelector('#next');
 await p.waitForTimeout(300);
 const issues=[];
 for(let i=0;i<18;i++){
  await p.keyboard.press('Tab');
  await p.waitForTimeout(35);
  const issue=await p.evaluate(()=>{
   const el=document.activeElement;
   if(!el.closest('#fields'))return;
   const box=el.getBoundingClientRect(),footer=document.querySelector('#formPage .actions').getBoundingClientRect();
   const top=document.querySelector('#mast').getBoundingClientRect().bottom;
   const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
   if(box.bottom>footer.top-8||box.top<top||!el.contains(hit))
    return [el.id||el.textContent.slice(0,20),box.top,box.bottom,footer.top,top];
  });
  if(issue)issues.push(issue);
 }
 assert.deepEqual(issues,[],width+' focus occlusion '+JSON.stringify(issues));
 await p.click('#next');
 await p.click('[data-open=items]');
 await p.waitForSelector('#catList .cat-row');
 if(!await p.isVisible('#catNav'))await p.click('#catBrowse summary');
 const housing=p.locator('#catNav [data-group]').filter({hasText:'مسکن'}).first();
 assert(await housing.isDisabled());
 assert.equal(await housing.getAttribute('aria-describedby'),'catReason');
 assert.match(await p.innerText('#catReason'),/قلم کیلویی ندارند/);
 const total=await p.locator('#catNav [data-section=items]>small').textContent();
 assert.equal(await p.textContent('#catCount'),total+' مورد');
 await p.locator('#catNav [data-group]').filter({hasText:'خوراک'}).first().click();
 assert.equal(await p.textContent('#catCount'),total+' مورد');
 await p.keyboard.press('Escape');
 await p.click('#choose');
 assert.equal(await p.locator('button.card').count(),1);
 assert.deepEqual(errors,[]);
 console.log({width,height,visible,total,colorScheme,errors});
 await p.close();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});
 try{for(const dims of [[320,640,'light'],[390,844,'dark'],[1366,768,'light']])await audit(browser,...dims)}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
