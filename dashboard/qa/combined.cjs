'use strict';
// Run against a local server. Passing a port also verifies the packaged build.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {AxeBuilder}=require('@axe-core/playwright');
const fs=require('node:fs');
const out=require('node:path').resolve(__dirname,'../../temp/combo-qa');
fs.mkdirSync(out,{recursive:true});
const base='http://127.0.0.1:'+Number(process.argv[2]||8741);
async function run(b,width){
  const context=await b.newContext({viewport:{width,height:842},locale:'fa-IR',hasTouch:width<600,serviceWorkers:'block'});
  await context.addInitScript(()=>localStorage.setItem('hbsir.welcome.v1','1'));
  const p=await context.newPage();
  const errors=[];
  let calls=0;
  p.setDefaultTimeout(10000);
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('request',r=>{if(new URL(r.url()).pathname==='/api/combined')calls++});
  const ready=async()=>{
    await p.waitForSelector('#comboResult:not([hidden])');
    if(!await p.isVisible('#comboFilters'))await p.click('#comboPanes .edit-view');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  };
  const mode=async m=>{await p.click('[data-mode="'+m+'"]');await ready()};
  const check=async name=>{
    const axe=await new AxeBuilder({page:p}).analyze();
    console.log(width,name,JSON.stringify(axe.violations.map(v=>[v.id,v.nodes[0].target])),axe.incomplete.length,'manual');
    assert.deepEqual(axe.violations.map(v=>v.id),[]);
  };
  const nav=async k=>{
    const a=p.locator('#dashboardNav [data-destination='+k+']');
    if(!await a.isVisible())await p.click('#navToggle');
    await a.click();
  };
  const select=async(id='c11211',scope='provinces=16')=>{
    await p.goto(base+'/combined.html?items='+id+'&years=1394,1403&areas=Urban&deciles=1,2,3,4,5,6,7&'+scope);await ready();
  };
  await select('net');
  const align=await p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const header=box('.ca-lead'),title=box('#comboTitle'),panel=box('#comboFilters'),output=box('#comboResult');
    return {height:header.height,width:panel.width,gap:panel.left-output.right,
      sameRow:[...document.querySelectorAll('#comboPanes button')].every(b=>{
        const r=b.getBoundingClientRect();
        return r.top<title.bottom&&r.bottom>title.top&&r.width>=44&&b.title&&b.ariaLabel&&b.querySelector('svg use');
      })};
  });
  assert(align.sameRow);
  assert.equal(align.height,width>870?72:60);
  if(width>870){
    assert(align.width>=300&&align.width<=355);
    assert.equal(align.gap,20);
    await p.click('#comboPanes .edit-view');
  }else await p.tap('#showComboResult');
  assert(!await p.isVisible('#comboFilters'));
  await p.click('#comboPanes .edit-view');
  await p.click('#analysisMore summary');await p.focus('#resetAll');await p.keyboard.press('Escape');
  assert.equal(await p.locator('#comboPanes .edit-view').getAttribute('aria-expanded'),'false');
  assert.equal(await p.locator('.cv-row').count(),2);
  assert.equal(await p.locator('.cv-years thead th').count(),3);
  await select();
  assert.equal(await p.locator('[data-example]').count(),0);
  assert.equal(await p.locator('.cv-row').count(),6);
  await p.click('[data-result=reading]');
  assert(!await p.isVisible('.cv-row'));
  assert.match(await p.innerText('#reading'),/۱۸٫۰۲/);
  await p.click('[data-result=table]');
  assert(await p.isVisible('.cv-years table')&&!await p.isVisible('#reading'));
  await p.click('[data-result=chart]');
  assert.equal(await p.isVisible('#comboFields'),width>870);
  assert(!await p.isVisible('.cv-detail>p:first-child'));
  assert(await p.isVisible('.cv-row')&&!await p.isVisible('.cv-years table'));
  assert.match(await p.innerText('#resultTitle'),/سهم بیشتر، مقدار کمتر/);
  await check('details');
  await select('c11151');
  assert.match(await p.innerText('#resultTitle'),/سهم کمتر، مقدار بیشتر/);
  for(const [id,ext] of [['imageExport','png'],['dataExport','csv']]){
    await p.click('#caOutput summary');
    const [download]=await Promise.all([p.waitForEvent('download'),p.click('#'+id)]);
    const f=out+'/'+width+'.'+ext;await download.saveAs(f);
    if(ext==='csv'){
      const content=fs.readFileSync(f,'utf8');
      assert.equal(content.split('\r\n').length,11);assert.ok(content.includes('c11151'));
    }else assert.ok(fs.statSync(f).size>5000);
  }
  await select('c11211','mode=province&sign=**%2B-**');
  await p.waitForSelector('.cv-geo svg');
  assert.ok(await p.locator('.cv-result').count()>0);
  await check('map');
  await p.click('[data-result=rank]');
  assert(!await p.isVisible('.cv-geo'));
  const filter=p.url();
  await p.click('.cv-result');await ready();
  await nav('inflation');
  await p.waitForSelector('#tables:not([hidden])');
  await nav('combined');await ready();
  await p.click('#backList');await p.waitForURL(filter);await ready();
  await p.selectOption('#to','1404');await ready();
  assert.match(await p.innerText('#notice'),/۱۴۰۴ فقط خلاصه/);
  await p.selectOption('#to','1403');await ready();
  await p.click('#clearSigns');await ready();assert.equal(await p.locator('.cv-result').count(),31);
  await p.click('#provincesBtn');await p.click('#clearSubset');
  for(const id of ['16','23'])await p.check('#subsetList [value="'+id+'"]');
  await p.click('#saveSubset');await ready();
  assert.equal(await p.locator('.cv-result').count(),2);
  await p.click('[data-field=direction2] [data-value="+"]');
  await p.click('[data-field=direction3] [data-value="-"]');
  assert.equal(await p.locator('#applyPressure').count(),0);
  assert.equal(new URL(p.url()).searchParams.get('provinces'),'16,23');
  await p.click('#clearSigns');
  await mode('decile');assert.equal(await p.locator('.cv-result').count(),7);
  await mode('area');assert.equal(await p.locator('.cv-result').count(),2);
  await mode('all');await check('all');
  const before=calls;
  await p.selectOption('#kind','kg');await p.fill('#word','گوشت');
  await p.click('[data-field=direction2] [data-value="+"]');await p.selectOption('#sortMetric','3');
  await p.waitForTimeout(300);
  assert.equal(calls,before);
  await p.click('#clearSigns');
  assert.equal(await p.inputValue('#word'),'گوشت');
  await p.fill('#word','');
  await p.selectOption('#kind','income');await p.selectOption('#sortMetric','4');
  await p.click('.cv-result');await ready();assert.match(await p.innerText('#visual'),/از درآمد/);
  await p.click('#caItems');await p.fill('#catSearch','۱۱۲۱۱');
  await p.click('[data-only="c11211"]');await p.click('#catApply');await ready();
  await p.selectOption('#to','1404');await ready();
  assert.match(await p.innerText('#visual'),/فاقد تفکیک/);
  await select();
  await mode('theory');await check('theory');
  assert.equal(await p.locator('.ca-matrix tbody tr').count(),36);
  await p.click('#analysisMore summary');await p.check('#equal');assert.equal(await p.locator('.ca-matrix tbody tr').count(),177);
  await p.click('[data-field=validity] [data-value="both"]');assert.equal(await p.locator('.ca-matrix tbody tr').count(),729);
  await p.click('[data-field=validity] [data-value="possible"]');
  for(const [i,d] of [...'+--+--'].entries())await p.click('[data-field=direction'+i+'] [data-value="'+d+'"]');
  await p.click('#searchMatches');await ready();
  assert.match(await p.innerText('.cv-ranking'),/نان ماشینی/);
  await p.reload();await ready();assert.match(await p.innerText('.cv-ranking'),/نان ماشینی/);
  assert.deepEqual(errors,[]);
  console.log('PASS',width,'combined');
  await context.close();
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{for(const width of [1366,390,320])await run(b,width)}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
