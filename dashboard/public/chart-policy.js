/* Sharif chart kit 1.2 selection rules, shared by browser, print and QA.
   All values are published aggregates in the displayed unit, not raw records. */
(function(host){
  'use strict';
  function select({periods=[],values=[],unit='',goal='trend',seriesCount=1,geometry,
                   reportId,share=false,ordered=true,comparable=true}={}){
    const raw=values.flat().filter(Number.isFinite);
    const table=reason=>({type:'table',reason});
    if([50,135,140,142,143,144,145].includes(Number(reportId)))return table('دادهٔ لازم برای این گزارش در دسترس نیست.');
    if(!raw.length)return table('مقدار قابل نمایش در دسترس نیست.');
    if(!comparable)return table('واحدها یا مخرج‌ها متفاوت‌اند.');
    const n=new Set(periods).size;
    const multi=seriesCount>1;
    const bounded=(share||goal==='share')&&raw.every(x=>x>=0&&x<=100);
    const range=bounded?{domain:[0,100]}:{};
    const chart=(type,reason,extra)=>({type,reason,...range,...extra});
    if(goal==='matrix')return chart('heatmap','مقایسهٔ خانه‌های هم‌واحد در دو بُعد');
    if(goal==='map')return geometry?chart('choropleth','مقایسهٔ شاخص مناطق با مرز و شناسهٔ منطبق'):table('هندسهٔ منطبق موجود نیست.');
    if(goal==='change')return chart('diverging','فاصله از صفر، با حفظ علامت تغییر',{baseline:0});
    if(goal==='rank')return chart('ranked-bar','ترتیب بر اساس مقدار یک شاخص هم‌واحد',{baseline:0});
    if(goal==='trend'&&n>1&&ordered&&raw.length>1){
      return chart('line',n===2?'مقایسهٔ دو دورهٔ منتخب بدون استنباط روند پایدار':'روند دوره‌های مرتب با حفظ فاصله و شکاف داده');
    }
    if(goal==='trend'&&n>1&&!ordered)return table('ترتیب دوره‌ها مشخص نیست.');
    if(goal==='share')return chart('bar-horizontal',bounded?'سهم بر پایهٔ مشترک صددرصدی':'حفظ مقدار واقعی سهم بیرون از بازهٔ معمول',{baseline:0});
    return chart(multi?'bar-grouped':'bar-horizontal','مقایسهٔ مقادیر با مبدأ صفر',{baseline:0});
  }
  host.DashkitCharts=Object.freeze({version:'1.2.0',select});
})(globalThis);
