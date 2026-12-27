// Turn approved aggregates into a self-contained printable file without launching Chrome.
'use strict';
const fs = require('node:fs');
const read = name => fs.readFileSync(__dirname + '/public/' + name, 'utf8');
global.window = global;
require(fs.existsSync(__dirname+'/public/chart-policy.js')
  ? './public/chart-policy.js' : '../framework/charts/chart-policy.js');
require('./public/report-book.js');
require('./public/report-pages.js');
require('./public/report-extra.js');
// beforeprint can run while the mobile screen media query is still active.
// Measure the actual A4 layout synchronously, then restore screen styles.
function install(fit) {
  const sheets=[...document.querySelectorAll('.sheet')];
  const adjust=()=>fit(document);
  const print=()=>{
    const responsive=[...document.styleSheets[0].cssRules].filter(rule=>rule.media?.mediaText.startsWith('screen'));
    const original=responsive.map(rule=>rule.media.mediaText);
    const root=document.getElementById('pages');
    try{
      responsive.forEach(rule=>{rule.media.mediaText='not all'});
      root.style.width='210mm';
      fit(document,true);
      for(const sheet of sheets){
        const body=sheet.querySelector('.content');
        if(sheet.offsetHeight>1120){
          const zoom=parseFloat(getComputedStyle(body).zoom)||1;
          body.style.zoom=String(zoom*(940/(sheet.offsetHeight-165)));
        }
      }
    }finally{
      root.style.width='';
      responsive.forEach((rule,n)=>{rule.media.mediaText=original[n]});
    }
  };
  document.fonts.ready.then(adjust);
  addEventListener('beforeprint',print);
  addEventListener('afterprint',()=>{
    for(const sheet of sheets){
      sheet.classList.remove('tight','compact','dense');
      sheet.querySelector('.content').style.zoom='';
    }
    adjust();
  });
  addEventListener('resize',adjust);
}
const {data, opt, original} = JSON.parse(fs.readFileSync(0,'utf8'));
const report = {...reportBook.reports.find(r=>r.id===opt.id),title:opt.title};
function cover(){
  const {esc,year}=ReportPages, years=opt.years;
  const period=years.length===1?'سال '+year(years[0]):
    years.every((v,i)=>!i||v===years[i-1]+1)?'سال‌های '+year(years[0])+' تا '+year(years.at(-1)):years.map(year).join('، ');
  const details=[opt.showBasis?(opt.basis==='person'?'سرانه':'به‌ازای خانوار'):'',
    opt.showPrice?(opt.price?'قیمت ثابت سال '+year(opt.price):'قیمت جاری'):''].filter(Boolean);
  const basket=[opt.basket,opt.basket2].filter(Boolean).join(' در مقایسه با ');
  return '<article class="sheet cover"><div class="content">'+
    '<div class="cover-series">بودجهٔ خانوار ایران</div><div class="cover-core">'+
    '<div>گزارش مدیریتی</div><h1>'+esc(report.title)+'</h1>'+
    (basket&&basket.length<120?'<div>'+basket+'</div>':'')+'<strong>'+period+'</strong>'+
    '<p>'+opt.scope+'</p>'+(details.length?'<p>'+details.join('　•　')+'</p>':'')+
    '</div><div class="cover-source">بر پایهٔ داده‌های مرکز آمار ایران<br>شمارهٔ گزارش　'+year(report.id)+'</div></div></article>';
}
// Convert only style values and SVG paint. Preserve labels, links, IDs and data URLs.
function ink(s){
  return s.replace(/((?:fill|stroke)="|(?:color|background|border[^:;{}]*):[^;{}"<>]*?)#([a-f0-9]{6})\b/gi,
    (_,prefix,hex)=>{
      const [r,g,b]=hex.match(/../g).map(v=>parseInt(v,16));
      const v=Math.round(.299*r+.587*g+.114*b);
      return prefix+'#'+(v<105?'00':v.toString(16)).repeat(3);
    });
}
if(opt.id===83) opt.geo=JSON.parse(read('iran.json'));
try {
  const pages = original ? ReportPages.live(report,data,opt) : extraPages(report,data,opt);
  if((pages.match(/<article class="sheet/g)||[]).length<2) throw Error('داده برای ساخت صفحه‌های گزارش کافی نیست.');
  const font = fs.readFileSync(__dirname+'/public/Vazirmatn.woff2').toString('base64');
  const css = read('reports.css').replace('Vazirmatn.woff2','data:font/woff2;base64,'+font)+read('report-extra.css');
  process.stdout.write('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>'+ReportPages.esc(report.title)+'</title>'+
    '<style>'+ink(css)+'</style><body><header class="screen"><button onclick="window.print()">چاپ یا ذخیرهٔ PDF</button> کاغذ A4، اندازهٔ واقعی</header>'+
    '<main id="pages">'+cover()+ink(pages)+'</main><script>('+install.toString()+')('+ReportPages.fit.toString()+');</script></body></html>');
} catch (err) {
  process.stderr.write(err.message);
  process.exitCode = 2;
}
