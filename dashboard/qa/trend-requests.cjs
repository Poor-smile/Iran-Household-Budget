'use strict';
// node dashboard/qa/trend-requests.cjs with the dashboard running on loopback.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8741').origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const route='/?items=c11211,c11212,c11231&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403'+
  '&provinces=16&deciles=1,2,3,4,5,6,7&areas=Urban&split=item&metric=share&basis=household&style=line&price=1404'+
  '#overview=year%3D1403%26province%3D16%26group%3Dsources%26area%3DUrban';

async function run(browser) {
  const page=await browser.newPage({viewport:{width:1366,height:900},serviceWorkers:'block'});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Hold a real response past a newer selection, even if cancellation was requested.
  await page.addInitScript(()=>{
    localStorage.setItem('hbsir.welcome.v1','1');
    const fetch=window.fetch.bind(window);
    const stats=window.stats={catalog:0,trends:0,cpi:0};
    window.fetch=async (input,opts)=>{
      const {pathname,origin}=new URL(input,location.href);
      if (origin!==location.origin) throw new Error('Non-local request');
      if (pathname==='/api/catalog') stats.catalog++;
      if (pathname==='/cpi.json') stats.cpi++;
      if (pathname==='/api/trends') {
        stats.trends++;
        if (window.hold) {
          window.hold=false;
          const response=await fetch(input);
          await new Promise(resolve=>{window.release=resolve;});
          return response;
        }
        if (window.fail) {
          window.fail=false;
          return new Response('{"error":"retry-test"}',{status:503});
        }
      }
      return fetch(input,opts);
    };
  });
  const ready=()=>page.waitForSelector('#csv:enabled');
  const counters=()=>page.evaluate(()=>window.stats);
  const table=()=>page.innerText('#rows');
  const initial={catalog:1,trends:1,cpi:0};
  await page.goto(origin+route);
  await ready();
  assert.deepEqual(await counters(),initial);
  assert.equal(await page.locator('#rows tbody tr').count(),30);
  const before=await table();
  await page.click('[data-metric="share"]');
  await page.click('[aria-controls="who"]');
  for (const i of [8,9,10,10,9,8]) {
    await page.click('[data-decile="'+i+'"]');
    await page.waitForTimeout(100);
  }
  await ready();
  assert.deepEqual(await counters(),initial);
  assert.equal(await table(),before);
  await page.evaluate(()=>{window.hold=true;});
  for (const i of [8,9,10]) await page.click('[data-decile="'+i+'"]');
  await page.waitForFunction(()=>window.release!==undefined);
  await page.click('[data-areas="Urban"]');
  assert.equal((await counters()).trends,2);
  await page.click('[data-areas="Rural"]');
  await ready();
  assert.equal((await counters()).trends,3);
  const after=await table();
  await page.evaluate(()=>window.release());
  await page.waitForTimeout(150);
  assert.equal(await table(),after);
  await page.click('[aria-controls="what"]');
  await page.click('[data-metric="cost"]');
  await ready();
  assert.match(await page.innerText('#subtitle'),/تومان ثابت ۱۴۰۴/);
  await page.click('#currentPrice');
  await page.click('#fixedPrice');
  assert.deepEqual(await counters(),{catalog:1,trends:4,cpi:1});
  await page.evaluate(()=>{window.fail=true;});
  await page.click('[aria-controls="who"]');
  await page.click('[data-decile="6"]');
  await page.waitForFunction(()=>document.querySelector('#chartStatus').textContent==='retry-test');
  await page.click('[aria-controls="what"]');
  await page.click('[data-metric="cost"]');
  await ready();
  assert.equal((await counters()).trends,6);
  assert.deepEqual(errors,[]);
  console.log('PASS: share startup, rapid edits, request reuse, stale response, CPI, retry');
}
(async()=>{
  let browser;
  for (const channel of [undefined,'chrome','msedge']) {
    try {browser=await chromium.launch({channel});break;}
    catch(error) {if (channel==='msedge') throw error;}
  }
  try {await run(browser);} finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
