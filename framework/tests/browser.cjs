'use strict';
const {chromium}=require('playwright'), {AxeBuilder}=require('@axe-core/playwright');
const assert=require('node:assert/strict'), fs=require('node:fs');
const base=process.env.DASHKIT_URL||'http://127.0.0.1:8774';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const projects=process.argv.slice(2);
const headless=async()=>{
 const b=await chromium.launch({channel:'chrome', args:['--disable-background-networking']});
 const issues=[], errors=[];
 let reviews=0, runs=0;
 try{
 for(const id of projects.length?projects:['power','budget','hourly']){
  const ctx=await b.newContext({reducedMotion:'reduce',acceptDownloads:true});
  const p=await ctx.newPage(),path=base+'/p/'+id+'/';
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>{errors.push(id+': '+e.message);console.log(e.message)});
  const ready=()=>p.waitForSelector('#result[data-state=ready]');
  async function audit(label){
   await p.evaluate(()=>document.fonts.ready);
   const widths=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
   assert(widths[0]<=widths[1]+1,id+' '+label+' overflow '+widths);
   const a=await new AxeBuilder({page:p}).analyze();
   reviews+=a.incomplete.length;runs++;
   for(const v of a.violations)issues.push([id,label,v.id,v.nodes.slice(0,3).map(n=>n.target)]);
  }
  for(const [w,theme] of [[1366,'light'],[390,'dark'],[320,'system']]){
   await p.setViewportSize({width:w,height:w===1366?768:812});
   await p.goto(path);await p.waitForSelector('.card section[data-state=ready]');
   await p.selectOption('#theme',theme);await audit('home'+w);
   await p.goto(path+'?page=explore');await ready();await audit('chart'+w);
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+id+w+'.png',fullPage:true});
   await p.click('[data-chip=metric]');assert(await p.locator('#metric').evaluate(e=>e===document.activeElement));
   if(id==='power'){
    await p.selectOption('#metric','generation_net');await ready();
    assert.equal(await p.inputValue('#end'),'1403');assert.equal(await p.locator('#end option[value="1404"]').count(),0);
    await p.selectOption('#metric','peak');await ready();
    await p.selectOption('#start','1403');await ready();
    assert(!await p.isVisible('#unit'));await p.click('#more summary');
    await p.selectOption('#unit','GW');await ready();
    await p.reload();await ready();assert.equal(await p.inputValue('#unit'),'GW');
   }
   for(const fmt of ['png','csv']){
    console.log('export',id,w,fmt);const [download]=await Promise.all([p.waitForEvent('download'),p.click('#'+fmt)]);
    const buf=fs.readFileSync(await download.path());
    if(fmt==='png')assert(buf.length>3000&&buf.toString('ascii',1,4)==='PNG');
    else if(id==='power')assert(buf.includes('77.497')&&buf.includes('79.872')&&buf.includes('GW'));
   }
   await p.click('[data-view=table]');await ready();await audit('table'+w);
   if(id==='power')assert.match(await p.locator('table').innerText(),/۷۷٫۴۹۷/);
   if(id==='budget'){
    await p.click('[data-view=map]');await p.waitForSelector('#visual svg');
    await audit('map'+w);
   }
   await p.click('#report');await p.waitForSelector('#submit');
   await audit('report'+w);
   if(w===1366){
    await p.click('#submit');await p.waitForSelector('#jobs a');
    const dl=await Promise.all([p.waitForEvent('download'),p.click('#jobs a')]);
    assert(fs.readFileSync(await dl[0].path()).toString('ascii',0,5)==='%PDF-');
   }
   await p.click('#close');await p.click('#info');await p.waitForSelector('dialog[open]');await p.keyboard.press('Escape');
   await p.click('#help');
   for(let i=1;i<=3;i++){
    await p.waitForFunction(i=>document.querySelector('dialog [data-art="'+i+'"]')?.naturalWidth>0,i);
    await p.click('#next');
   }
   await p.goto(path+'?page=about');await p.waitForSelector('.intro article');
   assert.equal(await p.locator('.intro .illustration').count(),3);await audit('intro'+w);
   await p.goto(path+'?page=changelog');await p.waitForSelector('.history article');await audit('history'+w);
   console.log(id,w,theme,'ok');
  }
  await ctx.close();
 }
 console.log(JSON.stringify({runs,manualReview:reviews,violations:issues.length,examples:issues.slice(0,6),errors}));
 assert(!errors.length&&!issues.length);
 }finally{await b.close()}
};
headless().catch(e=>{console.error(e);process.exitCode=1});
