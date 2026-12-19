'use strict';
// Browser regression checks for the household budget design review.
// DASHBOARD_URL defaults to the loopback server and must point to a complete installation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=new URL(process.env.DASHBOARD_URL||'http://127.0.0.1:8741/');
const live=base.origin==='https://hbsir.khordad.site';
assert(live||base.hostname==='127.0.0.1');
const compare='items=income,net&years=1403,1404&areas=Rural&split=item&basis=household&metric=cost&style=bar&price=1404';
const missing='items=c11233&years=1403,1404&provinces=15&deciles=1&areas=Rural&split=area&metric=quantity&basis=household&style=line&price=0';
const map='items=income&style=map&frame=1403&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403&price=1404';

async function check(browser,width,height,colorScheme){
  const ctx=await browser.newContext({baseURL:base.href,viewport:{width,height},colorScheme,locale:'fa-IR',hasTouch:width<600});
  try {
    await ctx.addInitScript(()=>{
      localStorage.setItem('hbsir.welcome.v1','1');
      window.plotText=[];
      const original=CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText=function (...args){
        if(this.canvas.closest('#plot'))window.plotText.push(args[0]);
        return original.apply(this,args);
      };
    });
    const page=await ctx.newPage(),errors=[];
    page.setDefaultTimeout(15000);
    page.on('pageerror',err=>errors.push(err.message));
    async function go(query,selector){
      await page.goto('/trends.html?'+query);
      await page.waitForSelector(selector);
      await page.evaluate(()=>document.fonts.ready);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    async function table(){
      await page.click('#viewValues');
      await page.waitForSelector('#trendTable[open] #rows td');
      assert(await page.locator('#trendTable [data-dismiss] svg').evaluate(n=>getComputedStyle(n).fill!=='none'));
      assert(await page.locator('#rows').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
      assert(await page.locator('#rows tbody td').evaluateAll(cells=>cells.every(n=>{
        const {left,right}=n.getBoundingClientRect();
        return left>=0 && right<=innerWidth && n.scrollWidth<=n.clientWidth+1;
      })));
    }
    await go(compare,'#plot canvas');
    assert.match(await page.innerText('#chartTitle'),/درآمد و هزینهٔ خالص خانوار روستایی/);
    assert.match(await page.innerText('#subtitle'),/میلیون تومان ثابت ۱۴۰۴/);
    const legend=await page.innerText('#plot');
    assert.match(legend,/۲٫۰۶٪ کاهش نسبت به ۱۴۰۳/);
    assert.match(legend,/۱٫۱۳٪ افزایش نسبت به ۱۴۰۳/);
    const labels=await page.evaluate(()=>window.plotText);
    for(const n of ['۲۹۷٫۱۱','۳۰۳٫۳۴','۲۲۰٫۳۷','۲۱۷٫۹۱'])assert(labels.includes(n),n);
    await table();
    const row=await page.locator('#rows tbody tr').first().innerText();
    assert.match(row,/۲۹۷٬۱۰۷٬۳۶۹/);
    assert.match(row,/۱۷٬۸۵۶/);
    await page.click('#trendTable [data-dismiss]');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'viewValues');
    if(width===1366){
      const [image]=await Promise.all([page.waitForEvent('download'),page.click('#png')]);
      assert.match(image.suggestedFilename(),/1403-1404-price-1404\.png$/);
      assert.equal(await image.failure(),null);
      await image.delete();
    }
    if(width<600){
      await page.click('#showFilters');
      await page.focus('#showFilters');
      const focused=new Set();
      for(const key of ['Tab','Shift+Tab']){
        for(let i=0;i<64;i++){
          await page.keyboard.press(key);
          const f=await page.evaluate(()=>{
            const n=document.activeElement,box=n.getBoundingClientRect();
            const parent=document.querySelector('#controls .filter-scroll').getBoundingClientRect();
            return {id:n.id,inside:!!n.closest('.filter-scroll'),
              full:box.top>=parent.top-1 && box.bottom<=parent.bottom+1 && box.bottom<=innerHeight &&
                n.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))};
          });
          if(!f.inside){assert.equal(f.id,key==='Tab'?'seeResult':'showFilters');break}
          assert(f.full,JSON.stringify({width,key,f}));
          focused.add(f.id);
        }
      }
      for(const id of ['start','end','provincesInput','currentPrice','fixedPrice','price'])assert(focused.has(id));
    }
    assert(await page.isVisible('#who'));
    await page.fill('#provincesInput','لرستان');
    await page.waitForSelector('#provincesList button');
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>new URL(location.href).searchParams.get('provinces')==='15');
    if(width<600)await page.click('#seeResult');
    await page.waitForSelector('#plot canvas');
    assert(await page.isVisible('#compare'));
    await page.click('[data-style=map]');
    await page.waitForSelector('#mapColors span');
    await page.click('[data-style=bar]');
    await page.waitForSelector('#plot canvas');
    const restored=new URL(page.url()).searchParams;
    for (const [k,v] of Object.entries({provinces:'15',years:'1403,1404',price:'1404'}))assert.equal(restored.get(k),v);
    await go(missing,'#chartStatus .missing-years');
    assert.match(await page.innerText('#chartStatus'),/۱۴۰۴.*فاقد تفکیک/);
    assert.match(await page.innerText('#chartStatus'),/۱۴۰۳.*بدون گزارش کالا/);
    await table();
    assert.match(await page.innerText('#rows'),/بدون گزارش کالا/);
    await go(map,'#mapColors span');
    const positions=await page.evaluate(()=>['#mapYear','#mapLegend','#provinceMap'].map(id=>{
      const r=document.querySelector(id).getBoundingClientRect();
      return {id,top:r.top,bottom:r.bottom};
    }));
    assert(positions[1].bottom<=positions[2].top && positions[1].bottom<=height);
    if(width>=1200)assert(positions[2].bottom<=height,JSON.stringify(positions));
    const colors=await page.innerText('#mapColors');
    await page.locator('#mapSlider').press('Home');
    await page.waitForFunction(()=>document.querySelector('#mapYear').textContent==='۱۳۹۴');
    assert.equal(await page.innerText('#mapColors'),colors);
    assert.deepEqual(errors,[]);
    console.log({width,height,colorScheme,live,tests:'years, units, labels, warnings, focus, map'});
  }finally{await ctx.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars'],args:live?['--no-proxy-server']:[]});
  try{
    for(const [w,h,theme] of [[320,640,'light'],[390,844,'dark'],[1366,768,'light']])await check(browser,w,h,theme);
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
