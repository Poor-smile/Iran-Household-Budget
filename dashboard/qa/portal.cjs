'use strict';
// A local differential test. With DASHBOARD_REFERENCE, a second browser context uses
// the previous release's HTML, CSS and JS against exactly the same aggregate APIs.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8791/').origin;
assert.match(base,/^http:\/\/127\.0\.0\.1(?::\d+)?$/);
const reference=process.env.DASHBOARD_REFERENCE;
const pub=path.resolve(__dirname,'../public');
const config=JSON.parse(fs.readFileSync(path.join(pub,'portal.json'),'utf8'));
const readSprite=root=>fs.readFileSync(path.join(root,'report-icons.svg'),'utf8').replace(/\r\n/g,'\n');
const sprite=readSprite(pub);
if(reference){
 const previous=readSprite(reference);
 for(const [text] of previous.matchAll(/<symbol id="([\w-]+)"[^>]*>[\s\S]*?<\/symbol>/g))assert(sprite.includes(text));
}
const glyphs=[...sprite.matchAll(/<symbol id="([\w-]+)"[^>]*>([\s\S]*?)<\/symbol>/g)];
assert(glyphs.length>0&&glyphs.every(m=>m[2].includes('<path d=')));
const ids=glyphs.map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
const cases=[
 ['home','/','#changes b'],['index','/overview','#export:enabled','#budgetFiltersToggle'],
 ['trends','/trends.html?items=income,net&years=1401,1402,1403&split=item','#plot canvas','#showFilters'],
 ['combined','/combined.html','#comboResult:not([hidden])','#comboPanes .edit-view'],
 ['shifts','/shifts.html','#shiftPanes','#shTune'],
 ['inflation','/inflation.html','#annual button'],['reports','/reports.html','button.card','#familyToggle']
];
assert.deepEqual(cases.map(a=>a[0]).sort(),config.pages.map(p=>p.id).sort());
const results={sprite:ids,checks:[]};
async function library(p,reports,small,exercise){
 if(small)await p.click('#familyToggle');
 await p.locator('#available').uncheck();
 await p.waitForFunction(()=>document.querySelectorAll('#cards .card').length===145);
 const info=await p.evaluate(({reports,exercise})=>{
  const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
  const check=(v,m)=>{if(!v)throw Error(m)};
  const glyph=el=>el.querySelector('use')?.getAttribute('href').split('#').at(-1);
  const supported=reports.filter(t=>!t.reason);
  const cards=all('#cards .card').map((card,i)=>{
   const item=reports[i],icon=glyph(card);
   check(card.querySelector('strong').textContent===item.title&&icon===item.icon,'card '+item.id);
   check(item.reason?card.matches('article.gap'):card.dataset.id===String(item.id),'eligibility '+item.id);
   return [item.id,icon,!!item.reason];
  });
  const expected=new Map(reports.map(t=>[t.family,t.familyIcon]));
  expected.set('','grid_view');
  const families=all('#families .family').map(el=>[el.dataset.family,glyph(el)]);
  check(families.length===expected.size,'missing family');
  for(const [name,icon] of families){
   check(expected.get(name)===icon,'family icon '+name);
   const get=()=>all('#families .family').find(el=>el.dataset.family===name);
   get().click();check(get().getAttribute('aria-pressed')==='true','family state '+name);
   check(all('#cards .card').length===reports.filter(r=>!name||r.family===name).length,'family size '+name);
  }
  all('#families .family')[0].click();
  q('#available').click();check(all('button.card').length===supported.length,'eligible switch');
  const states=[],controls={};
  if(exercise)for(const report of supported){
   const {id}=report;
   for(let step=0;step<(report.items||report.params.length?3:2);step++){
    history.replaceState(null,'','?id='+id+'&step='+step);
    dispatchEvent(new PopStateEvent('popstate'));
    check(q('#rTitle').textContent===report.title&&glyph(q('#rIcon'))===report.icon,'form '+id);
    const fields=all('#fields button[data-price],#fields button[data-choice],#fields button[data-period],#fields button[data-set]');
    for(const field of fields){
     const key=['price','choice','period','set'].find(k=>k in field.dataset);
     const label=key+':'+field.dataset[key]+':'+(field.dataset.value??'');
     const state=()=>field.getAttribute('aria-pressed');
     const before=state();
     check(['true','false'].includes(before),'invalid initial '+id+' '+label);
     if(!field.disabled)field.click();
     const after=state();
     check(['true','false'].includes(after),'invalid result '+id+' '+label);
     if(!field.disabled&&key==='price'){
       check(after==='true'&&q('[data-field=price]').disabled===(field.dataset.price==='current'),'price '+id);
     }
     if(!field.disabled&&key==='choice')check(after==='true','choice '+id+' '+label);
     states.push([id,step,label,before,after,field.disabled]);
     controls[key]=(controls[key]||0)+1;
    }
   }
  }
  return {cards,families,controls,states};
 },{reports,exercise});
 assert.equal(info.cards.length,145);
 assert(info.cards.every(c=>ids.includes(c[1])));
 assert(info.families.every(f=>ids.includes(f[1])));
 return info;
}
async function run(browser,width,old){
 const small=width<600, height=small?844:840;
 const context=await browser.newContext({baseURL:base,viewport:{width,height},locale:'fa-IR',hasTouch:small,isMobile:small,reducedMotion:'reduce',colorScheme:'light',serviceWorkers:'block'});
 await context.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
 const p=await context.newPage(),errors=[],snapshots=[];
 p.setDefaultTimeout(20000);
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base||r.request().method()!=='GET')return r.abort();
  if(old&&!u.pathname.startsWith('/api/')){
   const file=u.pathname==='/'?'home.html':u.pathname==='/overview'?'index.html':u.pathname.slice(1);
   if(/^[\w.-]+$/.test(file)&&fs.existsSync(path.join(reference,file)))return r.fulfill({path:path.join(reference,file)});
  }
  return r.continue();
 });
 const snap=async label=>{
  const state=await p.evaluate(()=>{
   const all=s=>[...document.querySelectorAll(s)];
   const icons=all('svg use').map(n=>{
    const ref=n.getAttribute('href')||n.getAttribute('xlink:href')||'';
    const target=n.closest('a,button');
    return [ref,target?.getAttribute('aria-label')||target?.title||target?.id||'',n.closest('svg').getAttribute('aria-hidden')];
   });
   const switches=all('[role=switch],input[type=checkbox],button[aria-pressed],button[aria-expanded],button[aria-selected],[aria-current=page]').map(n=>[
    n.id||n.getAttribute('aria-label')||n.textContent.trim().slice(0,40),n.getAttribute('role'),
    n.getAttribute('aria-checked'),n.getAttribute('aria-pressed'),n.getAttribute('aria-expanded'),n.getAttribute('aria-selected'),
    n.getAttribute('aria-current'),n.checked??null,!!n.disabled
   ]);
   return {icons,switches,theme:document.documentElement.dataset.theme,rail:document.documentElement.dataset.rail||null,
    drawer:!!document.querySelector('#navDrawer[open]'),active:document.querySelector('#dashboardNav [aria-current=page]')?.dataset.destination||null};
  });
  for(const [ref] of state.icons)if(ref.includes('report-icons.svg'))assert(ids.includes(ref.split('#').at(-1)),label+' '+ref);
  for(const [name,role,...flags] of state.switches)for(const flag of flags.slice(0,4))
    assert(flag==null||['true','false','mixed'].includes(flag),label+' '+name+' '+flag);
  snapshots.push([label,state]);
 };
 let reports,lib;
 for(const [name,url,selector,toggle] of cases){
  const wizard=name==='reports'?p.waitForResponse(r=>new URL(r.url()).pathname==='/api/report-wizard'):null;
  await p.goto(url);await p.waitForSelector(selector);await p.evaluate(()=>document.fonts.ready);
  if(wizard)reports=(await (await wizard).json()).reports;
  if(!old)assert.deepEqual(await p.evaluate(()=>window.DashkitPortal.config),config);
  assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),name+' overflow');
  if(name!=='reports')assert.equal(await p.locator('#dashboardNav [aria-current=page]').count(),1,name);
  if(!old){
    assert.equal(await p.getAttribute('body','data-portal-page'),name);
    const tier3=await p.locator('[data-tier="3"]').evaluateAll(els=>els.every(el=>el.matches('details:not([open])')));
    assert(tier3,name+' expanded a secondary control by default');
    if(name==='home'){
      const bad=await p.evaluate(async ids=>{
        const div=document.createElement('div');div.style='position:fixed;left:0;top:0;opacity:0;pointer-events:none';
        div.innerHTML=ids.map(id=>'<svg width="24" height="24" viewBox="0 0 24 24"><use href="'+DashkitConfig.icons+'#'+id+'"/></svg>').join('');
        document.body.append(div);
        const refs=[...div.querySelectorAll('use')];
        const test=()=>refs.flatMap((e,i)=>{const box=e.getBBox();return box.width>0&&box.height>0?[]:[ids[i]]});
        let failed;
        for(let i=0;i<80;i++){await new Promise(r=>requestAnimationFrame(r));failed=test();if(!failed.length)break}
        div.remove();return failed;
      },ids);
      assert.deepEqual(bad,[]);
    }
  }
  await snap(name+'/ready');
  if(name!=='reports'){
   const initial=await p.getAttribute('#navToggle','aria-expanded');
   await p.click('#navToggle');assert.notEqual(await p.getAttribute('#navToggle','aria-expanded'),initial);
   await snap(name+'/navigation');
   if(!small)await p.click('#navToggle');
  }
  for(const theme of ['dark','light']){
   await p.click('#themeToggle');
   assert.equal(await p.getAttribute('html','data-theme'),theme,name);
   assert.equal(await p.getAttribute('#themeToggle','aria-checked'),String(theme==='dark'));
   await snap(name+'/'+theme);
  }
  if(name!=='reports'&&small){await p.keyboard.press('Escape');await p.waitForSelector('#navDrawer',{state:'hidden'})}
  if(toggle){
   const expanded=await p.getAttribute(toggle,'aria-expanded');
   await p.click(toggle);assert.notEqual(await p.getAttribute(toggle,'aria-expanded'),expanded,name);
   await snap(name+'/filters');
   await p.click(toggle);assert.equal(await p.getAttribute(toggle,'aria-expanded'),expanded,name);
  }
  if(name==='inflation'){
   await p.click('#monthlyTab');await snap(name+'/monthly');await p.click('#annualTab');
  }
  if(name==='home'){
   for(const area of ['Urban','Rural','all']){
    const s='[data-area="'+area+'"]';await p.click(s);assert.equal(await p.getAttribute(s,'aria-pressed'),'true');await snap(name+'/'+area);
   }
  }
  if(name==='reports')lib=await library(p,reports,small,true);
  console.log(width,old?'reference':'new',name);
 }
 if(!old){
  for(const [id,panel] of [['intro','appSummary'],['credits','appCredits'],['changelog','appChanges']]){
   await p.goto('/?about='+id);await p.waitForSelector('#aboutApp[open] #'+panel);
   assert.equal(await p.getAttribute('#aboutLink','href'),'/?about='+id);
   assert.equal(await p.getAttribute('#aboutApp [data-version]','data-version'),config.version);
   assert(await p.locator('#aboutApp,#'+panel+',.app-top').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)));
   await p.keyboard.press('Escape');await p.waitForURL(base+'/');
  }
 }
 assert.deepEqual(errors,[]);
 await context.close();
 return {snapshots,lib};
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const width of (process.env.PORTAL_WIDTHS||'1366,390').split(',').map(Number)){
   const current=await run(b,width,false);
   if(reference){
    const original=await run(b,width,true);
    for(const [i,[label,state]] of current.snapshots.entries()){
      const prior=original.snapshots[i][1];
      if(config.version==='1.0.3')assert.deepEqual(state,prior,label);
      else {
        for(const field of ['theme','rail','drawer','active','switches'])assert.deepEqual(state[field],prior[field],label+' '+field);
        for(const [ref] of prior.icons)assert(state.icons.some(([id])=>id.split('#').at(-1)===ref.split('#').at(-1)),label+' '+ref);
      }
    }
    assert.deepEqual(current.lib,original.lib);
   }
   const {lib,snapshots}=current;
   console.log(JSON.stringify({width,matched:!!reference,states:snapshots.length,icons:snapshots.reduce((n,x)=>n+x[1].icons.length,0),
    switches:snapshots.reduce((n,x)=>n+x[1].switches.length,0),reports:lib.cards.length,families:lib.families.length-1,formControls:lib.controls}));
   results.checks.push({width,matched:!!reference,...current});
  }
  if(process.env.PORTAL_EVIDENCE)fs.writeFileSync(process.env.PORTAL_EVIDENCE,JSON.stringify(results));
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
