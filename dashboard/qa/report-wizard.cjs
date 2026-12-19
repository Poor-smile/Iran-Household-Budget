'use strict';
// Integrated loopback test. Uses isolated browser sessions, never the owner's cookies.
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');

const base=process.env.DASHBOARD_URL||'http://127.0.0.1:8751/';
assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base));
const fonts=['IRNazanin','IRNazanin-Bold'];
async function downloadPDF(page,link){
  assert.match(await link.innerText(),/دانلود PDF/);
  const href=await link.getAttribute('href');
  assert.match(href,/^\/api\/report-jobs\/[a-f0-9]{32}$/);
  const head=await page.request.head(new URL(href,base).href);
  assert.equal(head.status(),200);
  const headers=head.headers();
  assert.match(headers['content-type'],/^application\/pdf\b/i);
  assert.match(headers['content-disposition'],/^attachment;\s*filename="[^"]+\.pdf"$/i);
  const [file]=await Promise.all([page.waitForEvent('download'),link.click()]);
  assert.equal(await file.failure(),null);
  assert.match(file.suggestedFilename(),/\.pdf$/i);
  const bytes=await fs.readFile(await file.path());
  const pdf=bytes.toString('latin1');
  assert.match(pdf.slice(0,8),/^%PDF-\d\.\d/);
  assert.match(pdf.slice(-32),/%%EOF\s*$/);
  const count=pdf.match(/\/Type\s*\/Page\b/g)?.length||0;
  assert(count>=2,'missing pages');
  // Verify a font program is attached to each descriptor, not just a name in metadata.
  const embedded=new Set();
  for(const [object] of pdf.matchAll(/\/Type\s*\/FontDescriptor\b[\s\S]*?endobj/g)){
    const name=object.match(/\/FontName\s*\/(?:[A-Z]{6}\+)?([^\s/<>]+)/)?.[1];
    const ref=object.match(/\/FontFile[23]?\s+(\d+)\s+0\s+R\b/)?.[1];
    if(ref&&new RegExp('(?:^|\\n)'+ref+' 0 obj\\s*<<[^>]*>>\\s*stream\\b').test(pdf))embedded.add(name);
  }
  for(const name of fonts)assert(embedded.has(name),'Missing '+name+' in '+[...embedded].join(', '));
  return count;
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
  const contexts=await Promise.all([320,390,1360].map(width=>browser.newContext({viewport:{width,height:850}})));
  await Promise.all(contexts.map(ctx=>ctx.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'))));
  const pages=await Promise.all(contexts.map(ctx=>ctx.newPage()));
  const p=pages[0],root=base+'reports.html';
  const errors=[];
  for(const page of pages)page.on('pageerror',e=>errors.push(e.message));
  const open=async id=>{await p.goto(root+(id?'?id='+id:''));await p.waitForSelector(id?'#next':'#catalog')};
  const click=s=>p.locator(s).click();
  const next=()=>click('#next');
  await open();
  assert.equal(await p.locator('#cards button.card').count(),138);
  assert.equal(await p.isVisible('#find'),false);
  await click('#familyToggle');
  await p.waitForSelector('#find');
  await p.uncheck('#available');
  assert.equal(await p.locator('.gap').count(),7);
  assert.equal(await p.locator('.family').count(),30);
  await p.fill('#find','۶۱');
  await click('#seeReports');
  assert.equal(await p.getAttribute('#familyToggle','aria-expanded'),'false');
  await click('button[data-id="61"]');
  await click('[data-period="5"]');
  await next();
  await next();
  await p.waitForSelector('.review');
  assert.match(await p.innerText('#next'),/PDF/);
  await click('#pageInfo');
  assert.match(await p.innerText('#guideBody'),/فایل PDF/);
  await p.keyboard.press('Escape');
  await next();
  await p.waitForSelector('a[download],.job.failed',{timeout:120000});
  assert.deepEqual(await p.locator('.job.failed .problem').allTextContents(),[]);
  const sheets=await downloadPDF(p,p.locator('a[download]'));
  await open(95);
  await click('button[data-set=areas][data-value=Rural]');
  await click('button[data-set=provinces][data-value="23"]');
  assert(await p.locator('#next').isDisabled());
  await click('button[data-set=deciles][data-value="2"]');
  assert(await p.locator('#next').isEnabled());
  await open(61);
  await click('button[data-set=deciles][data-value="1"]');
  await click('button[data-set=provinces][data-value="15"]');
  await next();
  await click('[data-open=items]');
  await p.fill('#catSearch','بوقلمون');
  await click('[data-only=c11233]');
  if(await p.locator('#catApply').isVisible())await click('#catApply');
  await next();
  await click('[data-repair=alternative]');
  assert.match(await p.locator('#fields').innerText(),/بوقلمون/);
  assert.match(await p.locator('#fields').innerText(),/کل کشور/);
  const meta=await (await p.request.get(base+'api/report-wizard')).json();
  const send=(ctx,i)=>ctx.request.post(base+'api/report-jobs',{
   headers:{'X-Report':'wizard'},
   form:Object.fromEntries(Object.entries(meta.reports[i-1].preset).filter(([,v])=>String(v)).map(([k,v])=>[k,String(v)]))
  });
  const list=async ctx=>(await ctx.request.get(base+'api/report-jobs')).json();
  await Promise.all(contexts.map(ctx=>ctx.request.get(base+'api/report-wizard')));
  const start=Date.now();
  const batch=await Promise.all(contexts.flatMap(ctx=>[104,104,108,61].map(i=>send(ctx,i))));
  assert(batch.every(response=>response.status()===202));
  const elapsed=Date.now()-start;
  const submitted=await Promise.all(batch.map(r=>r.json()));
  assert.equal(new Set(submitted.map(j=>j.id)).size,9);
  const mine=submitted[0].id;
  assert.equal((await contexts[1].request.get(base+'api/report-jobs/'+mine)).status(),404);
  await pages[1].close();
  let all;
  for(let n=0;n<240;n++){
   all=await Promise.all(contexts.map(list));
   assert(all.every(rows=>rows.filter(j=>j.status==='running').length<=1));
   assert(all.flat().every(j=>j.status!=='failed'),JSON.stringify(all.flat().filter(j=>j.status==='failed').map(j=>j.error)));
   if(all.flat().every(j=>j.status==='ready'))break;
   await new Promise(resolve=>setTimeout(resolve,1000));
  }
  assert(all.flat().every(j=>j.status==='ready'&&j.format==='pdf'));
  assert.equal(all.flat().length,10);
  assert.equal((await contexts[1].request.get(base+'api/report-jobs/'+mine)).status(),404);
  assert.equal((await p.request.get(base+'api/report-jobs/'+mine)).status(),200);
  const total=Date.now()-start;
  // Reopen the closed tab in its original isolated context to retrieve its result.
  pages[1]=await contexts[1].newPage();
  pages[1].on('pageerror',e=>errors.push(e.message));
  const downloads=await Promise.all(pages.map(async(page,i)=>{
   await page.goto(root+'?downloads');
   await page.waitForSelector('.ready a[download]');
   const id=submitted[4*i+[0,2,3][i]].id;
   return downloadPDF(page,page.locator('[data-job="'+id+'"] a[download]'));
  }));
  // Emulate an earlier queue entry only in the UI. Never replace a real server file.
  const legacy={...all[1][0],format:'html'};
  await pages[1].route(base+'api/report-jobs',route=>route.fulfill({json:[legacy]}));
  await pages[1].reload();
  await pages[1].waitForSelector('.legacy');
  assert.match(await pages[1].innerText('a[download]'),/دانلود HTML/);
  assert.match(await pages[1].innerText('[data-edit]'),/ویرایش و ساخت PDF/);
  await pages[1].click('[data-edit]');
  assert.equal(new URL(pages[1].url()).searchParams.get('id'),new URLSearchParams(legacy.query).get('id'));
  for(const page of [p,pages[2]]){
   for(const url of ['','?id=61','?id=104&step=1','?id=95','?downloads']){
    await page.goto(root+url);
    await page.waitForSelector(url==='?downloads'?'.job':url?'#next':'#catalog');
    await page.waitForSelector('#badge');
    await page.evaluate(()=>document.fonts.ready);
    // Measure the actual palette after the panel entrance has finished.
    await page.evaluate(()=>Promise.allSettled(document.getAnimations()
       .filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished)));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const a=await new AxeBuilder({page}).analyze();
    assert.deepEqual(a.violations.map(v=>[url,v.id,v.nodes.map(n=>[n.target,n.failureSummary])]),[]);
   }
  }
  assert.deepEqual(errors,[]);
  console.log({sheets,downloads,fonts,submitted:12,unique:9,sessions:3,submissionMs:elapsed,completionMs:total,errors});
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
