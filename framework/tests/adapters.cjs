const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
  const p=await b.newPage({reducedMotion:'reduce'}),url='http://127.0.0.1:'+process.argv[2]+'/p/';
  p.setDefaultTimeout(7500);
  for(const name of ['local','buffer']){
   await p.goto(url+name+'/');
   await p.click('a.card');
   await p.waitForSelector('#result[data-state=ready]');
   assert.equal(new URL(p.url()).searchParams.get('page'),'detail');
   assert.equal(await p.locator('#brand').textContent(),name);
   assert.equal(await p.locator('#report').isVisible(),false);
   assert.equal(await p.locator('#result .large').textContent(),name==='local'?'۱۷':'۷۷');
   assert.equal(await p.locator('#visual').evaluate(e=>getComputedStyle(e).animationName),'none');
  }
  await p.click('[data-view=table]');await p.waitForSelector('table');
  const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#csv')]);
  const data=fs.readFileSync(await dl.path(),'utf8');
  assert(!data.includes('12345678')&&data.includes('suppressed')&&data.includes('missing'));
  await p.selectOption('#end','1403-01');
  await p.waitForSelector('#result[data-state=empty]');
  const pattern='**/api/query?*';
  let release;
  const defer=new Promise(ok=>release=ok);
  await p.route(pattern,async route=>{await defer;await route.fulfill({status:503,json:{error:'آزمون خطا'}})});
  await p.click('#reset');await p.waitForSelector('#result[data-state=loading]');
  release();await p.waitForSelector('#result[data-state=error]');await p.unroute(pattern);
  await p.click('#result button');await p.waitForSelector('#result[data-state=ready]');
  console.log('2 sources, page registration, private fields, CSV, reduced motion, empty, retry: OK');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});