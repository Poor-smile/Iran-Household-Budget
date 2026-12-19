'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.DASHBOARD_URL||'http://127.0.0.1:8751/';
assert(/^http:\/\/127\.0\.0\.1(:\d+)?\/$/.test(base));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const issues=[],summary=[],logs=[];
 try{
 const page=await browser.newPage({viewport:{width:1330,height:920}});
 page.on('pageerror',e=>issues.push(e.message));
 await page.goto(base+'reports-preview.html');
 await page.waitForSelector('.sheet',{timeout:15000});
 const spec=await (await page.request.get(base+'api/report-options')).json();
 const missing=Object.keys(spec.missing).map(Number);
 assert.equal(missing.length,7);
 assert.equal(spec.supported.length,138);
 const choose=async i=>{
  await page.selectOption('#report',String(i));
  await page.waitForFunction(()=>document.querySelector('.sheet')||!document.querySelector('#message').textContent.startsWith('در حال'),null,{timeout:35000});
  return page.evaluate(async()=>{
    await document.fonts.ready;
    ReportPages.fit(document);
    const sheets=[...document.querySelectorAll('.sheet')];
    const text=document.querySelector('#pages').innerText;
    const heights=sheets.map(s=>s.offsetHeight);
    return {pages:sheets.length,high:Math.max(...heights),title:document.querySelector('h2')?.textContent,
     failed:/undefined|NaN|Infinity|\[|\]/.test(text),mode:document.querySelector('#view').value,
     error:!sheets.length?document.querySelector('#message').textContent:'',text:text.slice(0,3200)};
  });
 };
 for(let i=1;i<=145;i++){
   const result=await choose(i);
   logs.push(i+'\n'+result.text);delete result.text;
   summary.push({id:i,...result});
   if(result.mode!==(missing.includes(i)?'guide':'live')||result.pages<3||result.failed||result.high>1121){
    issues.push([i,result]);console.log(i,result);
   }
   if([9,45,71,83,104,141].includes(i))await page.pdf({path:'temp/test-report-'+i+'.pdf',preferCSSPageSize:true,printBackground:true});
 }
 fs.writeFileSync('temp/report-live.txt',logs.join('\n'));
 fs.writeFileSync('temp/report-live.json',JSON.stringify(summary));
 console.log('Checked',summary.length,'titles. Issues',issues.length);
 const rebuild=async()=>{
  await page.locator('#settings button[type=submit]').click();
  await page.waitForSelector('.sheet',{timeout:15000});
  await page.evaluate(async()=>{await document.fonts.ready;ReportPages.fit(document)});
 };
 await choose(141);
 await page.selectOption('#group','11');
 await page.selectOption('#start','1390');
 await page.selectOption('#end','1404');
 await rebuild();
 assert(await page.evaluate(()=>[...document.querySelectorAll('.sheet')].every(el=>el.innerText.includes('نان و غلات')&&el.offsetHeight<=1121)));
 await page.pdf({path:'temp/test-report-grain.pdf',preferCSSPageSize:true,printBackground:true});
 await choose(95);
 assert.match(await page.locator('#pages').innerText(),/تومان در سال برای هر خانوار/);
 await choose(141);
 await page.selectOption('#start','1393');
 await page.selectOption('#end','1403');
 await choose(104);
 const tables=await page.locator('.re-double').count();
 assert(tables>0);
 assert(await page.evaluate(()=>[...document.querySelectorAll('.re-double')].every(el=>el.closest('.sheet').innerText.includes('برنج'))));
 await page.setViewportSize({width:360,height:800});
 for(const id of [9,33,45,71,95,104,108,122,134,141,145]){
   const result=await choose(id);
   if(!result.pages||!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))issues.push(['mobile',id]);
 }
 assert.deepEqual(issues,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
