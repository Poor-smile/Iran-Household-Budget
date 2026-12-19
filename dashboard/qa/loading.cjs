'use strict';
// A loopback-only browser regression. Hold requests explicitly rather than
// assuming how quickly a particular machine will respond. No report is queued.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8752/');
assert.equal(base.hostname,'127.0.0.1');
const cases=[
  ['/','/home-data.json','main.start','#reportCount b','#homeError'],
  ['/overview?tab=geo','/api/rollups','#content','#selectionScope .scope','#retry'],
  ['/overview','/api/rollups','#content','#selectionScope .scope','#retry'],
  ['/trends.html','/api/catalog','#startup','#workbench','#startup button'],
  ['/combined.html','/api/catalog','#boot','#comboApp','#boot button'],
  ['/shifts.html','/api/catalog','#boot','#shApp','#boot button'],
  ['/inflation.html','/cpi.json','#loading','#tables','#loading[data-error]'],
  ['/reports.html','/api/report-wizard','#loading','#catalog','#retryInit'],
  ['/reports.html?downloads','/api/report-jobs','#jobs','#jobs .empty','#jobs[data-stale]'],
  ['/combined.html','/api/combined','#loading','#comboResult','#loading button'],
  ['/shifts.html','/api/combined','#progress','#contentGrid','#progress button'],
  ['/trends.html','/api/trends','#chartStatus','#plot','#chartStatus button']
];
const errors=[];
async function setup(browser,theme){
  const mobile=theme==='dark';
  const p=await browser.newPage({
    locale:'fa-IR',colorScheme:theme,viewport:{width:mobile?350:1280,height:766},
    reducedMotion:mobile?'reduce':'no-preference'
  });
  await p.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  p.on('pageerror',err=>errors.push([p.url(),err.message]));
  p.setDefaultTimeout(15000);
  return p;
}
async function hold(p,path,fail=false){
  let release;
  const gate=new Promise(resolve=>release=resolve);
  await p.route(url=>url.pathname===path,async route=>{
    await gate;
    return fail?route.abort():route.continue();
  });
  return release;
}
async function clear(p){
  await p.waitForFunction(()=>!document.querySelector('[data-skeleton],.sk-frame,[aria-busy=true]'));
}
async function delayed(browser,theme,[page,path,anchor,ready,error],fail){
  const p=await setup(browser,theme);
  const release=await hold(p,path,fail);
  try{
    await p.goto(new URL(page,base).href,{waitUntil:'domcontentloaded'});
    await p.waitForSelector(anchor+'[data-skeleton]',{state:'attached'});
    if(anchor==='#content')assert(await p.evaluate(()=>document.querySelector('.sk-frame').getBoundingClientRect().top-document.querySelector('.loading').getBoundingClientRect().bottom<60),'gap before annual skeleton');
    await p.evaluate(()=>document.fonts.ready);
    const state=await p.evaluate(()=>{
      const frame=document.querySelector('.sk-frame');
      const style=frame?getComputedStyle(frame):getComputedStyle(document.getElementById('historyLegend'),'::before');
      return {
        theme:document.documentElement.dataset.theme,
        overflow:document.documentElement.scrollWidth>innerWidth,
        visible:frame?frame.offsetWidth>0&&frame.offsetHeight>0:style.content!=='none',
        motion:style.animationName.includes('loading-pulse'),
        decorative:!frame||frame.getAttribute('aria-hidden')==='true'&&style.pointerEvents==='none',
        falseEmpty:!!document.querySelector('#jobs .empty')
      };
    });
    assert.deepEqual(state,{theme,overflow:false,visible:true,decorative:true,falseEmpty:false,
      motion:theme==='light'},page+' '+path+' '+JSON.stringify(state));
    const slot={
      'main.start':['#spark','#spark'],
      '#startup':['.sk-pair .sk-card:last-child','.chart-panel'],
      '#boot':['.sk-pair .sk-card:last-child',page==='/combined.html'?'.ca-output':'.sh-results'],
      '#jobs':['.sk-frame','#jobs'],
      '#content':['.sk-frame>.sk-card','#content :is(.panel,.summary)'],
      '#chartStatus':['.sk-frame','#plot'],
      '#progress':['.sk-frame','#contentGrid'],
      '#loading':page==='/reports.html'?['.sk-cards','#cards']:['.sk-frame',ready]
    }[anchor];
    const position=selector=>p.locator(selector).first().evaluate(n=>{
      const rect=n.getBoundingClientRect();
      return {x:rect.x,y:rect.y+scrollY};
    });
    const start=await position(slot[0]);
    release();
    await p.waitForSelector(fail?error:ready,{state:fail&&anchor==='#jobs'?'attached':'visible'});
    await clear(p);
    if(!fail){
      const end=await position(slot[1]);
      assert(Math.abs(start.x-end.x)<24&&Math.abs(start.y-end.y)<64,
        JSON.stringify({page,path,theme,start,end}));
    }
  }finally{release();await p.close()}
}
async function change(browser,page,path,target){
  const p=await setup(browser,'light');
  let release;
  try{
    await p.goto(new URL(page,base).href);
    await p.waitForSelector(target);
    await p.evaluate(()=>document.fonts.ready);
    const tabs=page==='/combined.html'?'#comboPanes':page==='/shifts.html'?'#shiftPanes':'#controls';
    const top=selector=>p.locator(selector).evaluate(node=>node.getBoundingClientRect().top+scrollY);
    const before=await top(tabs);
    release=await hold(p,path);
    if(page==='/trends.html')await p.locator('#basis button').last().click();
    else await p.selectOption('#basis','person',{force:true});
    await p.waitForSelector('.sk-frame[aria-hidden=true]');
    assert(!await p.isVisible(target),'previous selection visible during calculation');
    const from=await top('.sk-frame');
    const loading=await top(tabs);
    release();
    await p.waitForSelector(target);
    await clear(p);
    const to=await top(target);
    const after=await top(tabs);
    assert(Math.max(before,loading,after)-Math.min(before,loading,after)<3,
      JSON.stringify({page,before,loading,after}));
    assert(Math.abs(from-to)<64,JSON.stringify({page,from,to}));
    assert.equal(new URL(p.url()).searchParams.get('basis'),'person');
  }finally{release?.();await p.close()}
}
async function queue(browser){
  const p=await setup(browser,'dark');
  const job={id:'0123456789ab',query:'id=61&years=1399,1400,1401,1402,1403&items=c11211,c11212&price=1403',
    created:Date.now()/1000,format:'pdf'};
  let count=0,release,started;
  const poll=new Promise(resolve=>started=resolve);
  const gate=new Promise(resolve=>release=resolve);
  await p.route('**/api/report-jobs',async route=>{
    if(++count===2){started();await gate}
    return route.fulfill({json:[{...job,status:count===1?'running':'ready'}]});
  });
  try{
    await p.goto(new URL('/reports.html?downloads',base).href);
    await p.waitForSelector('#jobs .running');
    await Promise.race([poll,p.waitForTimeout(7000)]);
    assert.equal(count,2);
    await p.waitForTimeout(350);
    assert.equal(await p.locator('.sk-frame,[data-skeleton]').count(),0);
    assert(await p.locator('#jobs .running').isVisible());
    release();
    await p.waitForSelector('#jobs .ready');
    await clear(p);
  }finally{release();await p.close()}
}
async function wizard(browser){
  const p=await setup(browser,'dark');
  const release=await hold(p,'/api/report-check');
  try{
    await p.goto(new URL('/reports.html?id=61',base).href);
    await p.click('#next');
    await p.click('#next');
    await p.waitForSelector('#feedback[data-skeleton]');
    release();
    await p.waitForSelector('.review');
    await clear(p);
  }finally{release();await p.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server']});
  try{
    for(const theme of ['light','dark']){
      for(const fail of [false,true]){
        for(let i=0;i<cases.length;i+=3)
          await Promise.all(cases.slice(i,i+3).map(test=>delayed(browser,theme,test,fail)));
        console.log({theme,fail,cases:cases.length});
      }
    }
    for(const [page,path,,target] of cases.slice(-3))await change(browser,page,path,target);
    await queue(browser);
    await wizard(browser);
    assert.deepEqual(errors,[]);
    console.log({filters:3,queue:true,wizard:true,errors});
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
