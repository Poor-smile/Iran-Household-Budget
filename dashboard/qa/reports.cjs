'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.DASHBOARD_URL||'http://127.0.0.1:8751/';
assert(/^http:\/\/127\.0\.0\.1(:\d+)?\/$/.test(base));
const pdf={preferCSSPageSize:true,printBackground:true};
const tmp='tmp/pdfs/';
(async()=>{
 fs.mkdirSync(tmp,{recursive:true});fs.mkdirSync('output/pdf',{recursive:true});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1350,height:940}});
 page.on('pageerror',e=>console.log(e.message));
 await page.addInitScript(()=>{
  Object.defineProperty(window,'reportSource',{configurable:true,set(source){
   Object.defineProperty(window,'reportSource',{value:{...source,load:async opt=>{
    const data=await source.load(opt);
    window.testSnapshot={opt,data};return data;
   }}})
  }});
 });
 await page.goto(base+'reports-preview.html');
 const wait=async()=>{
  await page.waitForFunction(()=>document.querySelector('.sheet')||document.getElementById('message').textContent.includes('ممکن نشد'),null,{timeout:15000});
  await page.evaluate(async()=>{await document.fonts.ready;ReportPages.fit(document)});
 };
 await wait();
 console.log(await page.locator('#message').textContent());
 const snapshot=await page.evaluate(()=>window.testSnapshot);
 assert(snapshot?.data?.series);
 fs.writeFileSync(tmp+'sample.json',JSON.stringify(snapshot));
 const text=await page.locator('#pages').innerText();
 assert.match(text,/۱۲٫۹۶/);assert.match(text,/۴٫۶۶۴۸/);
 fs.writeFileSync(tmp+'sample.txt',text);
 await page.emulateMedia({media:'print'});
 await page.pdf({...pdf,path:'output/pdf/west-meat-fa.pdf'});
 const heights=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.sheet'),el=>el.offsetHeight));
 console.log('sample',await heights());
 const result=await page.evaluate(async()=>{
  const text=[],issues=[];
  let cnt=0;
  for(const id of reportSource.supported){
    const opt={...testSnapshot.opt,id};
    const data=await reportSource.load(opt);
    const root=document.querySelector('#pages');
    root.innerHTML=ReportPages.live(reportBook.reports[id-1],data,opt);ReportPages.fit(root);
    if(id===106&&!root.querySelector('h2').textContent.includes('سبد منتخب'))throw Error('basket title');
    if(root.querySelectorAll('svg').length<2||/NaN|undefined|Infinity|\[|\]/.test(root.innerText))throw Error('invalid output '+id);
    for(const [j,el] of [...root.children].entries()){
     if(el.offsetHeight>1121)issues.push([id,j+1,el.offsetHeight]);
    }
    text.push(root.innerText);cnt++;
  }
  return {issues,text,cnt};
 });
 console.log('live',result.cnt,'overflow',result.issues);
 fs.writeFileSync(tmp+'live.txt',result.text.join('\n'));
 await page.evaluate(()=>{
  const root=document.querySelector('#pages');
  root.innerHTML=reportBook.reports.map(r=>ReportPages.guide(r,reportBook.modes)).join('');
  ReportPages.fit(root);
 });
 const h=await heights(),bad=h.map((x,i)=>[Math.floor(i/3)+1,i%3+1,x]).filter(x=>x[2]>1121);
 console.log('guides',h.length,'overflow',bad.length,bad.slice(0,8));
 assert.equal(h.length,435);
 fs.writeFileSync(tmp+'guides.txt',await page.locator('#pages').innerText());
 if(process.argv.includes('--book')){
  const stats=await page.evaluate(()=>{
   const {year,table,fit}=ReportPages,{modes,reports}=reportBook;
   const sheets=[];
   function add(title,body){
    sheets.push('<article class="sheet"><div class="ruler"><b>بودجهٔ خانوار ایران</b><span>راهنمای گزارش‌های مدیریتی</span></div><div class="content">'+
     '<h2>'+title+'</h2>'+body+'</div><div class="foot"><span>راهنمای تحلیل و چاپ</span><strong>'+year(sheets.length+1)+'</strong></div></article>');
   }
   for(let i=0;i<reports.length;i+=15){
    const rows=reports.slice(i,i+15).map(r=>[year(r.id),r.family,'<a href="#r'+r.id+'">'+r.title+'</a>',year(11+(r.id-1)*3)]);
    add('فهرست گزارش‌ها', (i?'':'<p>برای هر عنوان، دو صفحه به تفسیر و یک صفحه به طراحی نمودار اختصاص دارد. در پایان کتاب، از صفحهٔ ۴۴۶، قواعد نمایش برای ۱۰۲ حالت داده آمده است.</p>')+
    table(['شماره','موضوع','عنوان گزارش','صفحه'],rows));
   }
   const root=document.querySelector('#pages');
   [...root.children].forEach((el,i)=>{if(i%3===0)el.id='r'+(i/3+1);el.querySelector('.foot strong').textContent=year(i+11)});
   root.insertAdjacentHTML('afterbegin',sheets.join(''));sheets.length=445;
   for(let i=0;i<modes.length;i+=9)add('قواعد چاپ برای حالت‌های مختلف داده',table(['حالت','شیوهٔ نمایش'],modes.slice(i,i+9)));
   root.insertAdjacentHTML('beforeend',sheets.slice(445).join(''));
   fit(root);return [root.children.length,[...root.children].filter(x=>x.offsetHeight>1121).length];
  });
  console.log('book pages and overflow',stats);
  assert.deepEqual(stats,[457,0]);
  await page.pdf({...pdf,path:'output/pdf/print-guide-fa.pdf',outline:true,tagged:true});
 }
 await page.emulateMedia({media:'screen'});
 await page.setViewportSize({width:360,height:800});
 await page.reload();await wait();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.selectOption('#report','145');
 assert.equal(await page.locator('.sheet').count(),3);
 assert.match(await page.locator('.sheet').nth(1).innerText(),/بالاتر از مرجع/);
 await page.check('#filter');
 assert.equal(await page.locator('#report option').count(),138);
 await page.selectOption('#report','61');await wait();
 await page.selectOption('#end','1404');await page.locator('[type="submit"]').click();
 await page.waitForFunction(()=>!document.querySelector('.sheet')&&!document.querySelector('#message').textContent.startsWith('در حال'));
 console.log('1404',await page.locator('#message').innerText());
 assert(await page.locator('#print').isDisabled());
 assert.equal(bad.length+result.issues.length,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

