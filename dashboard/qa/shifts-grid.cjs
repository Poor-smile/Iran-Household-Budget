'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const live=process.argv[2]==='public';
const base=live?'https://hbsir.khordad.site':'http://127.0.0.1:'+Number(process.argv[2]||8751);
async function run(b,width){
  const c=await b.newContext({viewport:{width,height:850},locale:'fa-IR',hasTouch:width<600,serviceWorkers:'block'});
  await c.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  const p=await c.newPage(),errors=[];
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('response',r=>{if(r.status()>=400&&!(process.argv[2]==='8741'&&r.status()===400&&r.url().includes('split=grid')))errors.push([r.status(),r.url()])});
  const ready=async()=>{
    await p.waitForSelector('#sgArea:not([hidden]) .sm-province',{state:'attached'});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await p.locator('.sm-province').count(),31);
  };
  const top=()=>p.locator('#sgRows button').first().getAttribute('data-cell');
  const box=id=>'[data-box="'+id+'"]';
  const selected=base+'/shifts.html?items=c11111,c11112,c11113,c11114,c11115,c11116&compare=c11211,c11212&m=3';
  const filters=async()=>{if(!await p.isVisible('#sgGo'))await p.click('#shTune')};
  const results=async()=>{if(await p.isVisible('#shDone'))await p.click('#shDone')};
  await p.goto(selected);await p.waitForSelector('#shTune');await filters();
  const t=Date.now();await filters();await p.click('#sgGo');await ready();await results();
  const summary=await p.innerText('#sgCounts');
  console.log(width,Date.now()-t,'ms',summary);
  assert.match(summary,/۸۴ انطباق در ۲۳ استان/);
  assert.match(summary,/۱۹۳ قابل مقایسه از ۳۱۰/);
  assert.equal(await p.locator('[data-box]').count(),310);
  for(const [kind,count] of [['rise',71],['fall',13],['missing',117],['other',109]])
    assert.equal(await p.locator('[data-box].sg-'+kind).count(),count);
  if(!live&&width!==320){
    const audit=await new AxeBuilder({page:p}).analyze();
    console.log('axe',audit.violations.map(v=>[v.id,v.nodes[0].target]),audit.incomplete.map(x=>x.id));
    assert.deepEqual(audit.violations.map(v=>v.id),[]);
  }
  if(width<600)await p.click('#sgMapJump');
  for(const id of ['#sgCsv','.sm-png']){
    await p.click(id==='#sgCsv'?'#sgRankJump':'#sgMapJump');
    await p.click('#shOutput summary');
    const [download]=await Promise.all([p.waitForEvent('download'),p.click(id==='#csv'?id:'[data-export="'+id+'"]')]);
    const data=fs.readFileSync(await download.path());
    if(id==='#sgCsv')assert.equal(data.toString('utf8').trim().split('\n').length,85);
    else assert.equal(data.readUInt32BE(),0x89504e47);
    if(live&&width===1366){
      fs.mkdirSync('output/combinations',{recursive:true});
      await download.saveAs('output/combinations/shifts-map.'+(id==='#sgCsv'?'csv':'png'));
    }
  }
  await p.selectOption('#sgMap select','15');assert(await p.isVisible('#sgMap'));await p.click('#sgSeeRank');
  assert.match(await p.innerText('#sgRankTitle'),/لرستان.*۲ مورد/);
  await filters();await p.selectOption('#sgProvince','');
  await filters();
  await p.click('[data-field=sgMatch] [data-value="rise"]');
  await p.click('#analysisMore summary');await p.check('#sgSafe');
  assert.equal(await p.locator('[data-cell]').count(),4);
  assert.equal(await top(),'6:6');
  assert.match(await p.innerText('#sgRows'),/۱۹٫۱۱۵/);
  await p.click('[data-field=sgAxis] [data-value="b"]');
  assert.equal(await p.inputValue('#sgMode'),'intensity');
  assert.equal(await top(),'6:8');
  assert.match(await p.innerText('#sgRows'),/۱۰٫۷۶۲/);
  await p.click('#sgTableJump');
  assert(!await p.isVisible('#sgRank')&&!await p.isVisible('#sgMap'));
  await p.click(box('6:6'));
  assert.match(await p.innerText('#sgCell'),/خوزستان.*۶/);
  const old=p.url();
  await p.click('#sgCell button');
  await p.waitForSelector('#chart .sc-keys');
  assert.equal(new URL(p.url()).searchParams.get('provinces'),'6');
  assert.equal(new URL(p.url()).searchParams.get('deciles'),'6');
  await filters();await p.click('#sgGo');await ready();await results();assert.equal(p.url(),old);
  assert(await p.isVisible('#sgCell'));
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.box),'6:6');
  await p.reload();await ready();assert.equal(await top(),'6:8');
  await filters();
  await p.click('[data-field=sgDecile] [data-value="6"]');
  assert.equal(await p.locator('[data-box]').count(),31);
  await p.click('#swap');await ready();
  assert.equal(await p.inputValue('#sgMatch'),'fall');
  assert.equal(await top(),'6:6');
  await results();await p.click('#sgAll');
  await p.goto(selected+'&view=grid');await ready();
  if(!await p.isVisible('#to'))await p.click('#shTune');
  await p.selectOption('#to','1404');await p.click('#shDone');await ready();
  assert.equal(await p.locator('.sg-missing[data-box]').count(),310);
  assert(await p.isDisabled('#sgCsv'));
  await p.goto(selected+'&view=grid');await ready();
  await filters();for(const m of [2,4,5,3]){
    await p.click('[data-m="'+m+'"]');await results();await ready();await filters();
    assert(await p.locator('[data-cell]').count());
  }
  assert.deepEqual(errors,[]);
  console.log('PASS grid',width);
  await c.close();
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true,args:live?['--no-proxy-server']:[]});try{
  for(const w of live?[1366,390]:[1366,390,320])await run(b,w);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
