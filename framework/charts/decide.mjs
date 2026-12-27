/** Validate the approved data locally. Only decisions, never data rows, are written into the project. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import './chart-policy.js';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../..');
const skill=process.env.SHARIF_CHART_SELECTOR||join(homedir(),'.codex/skills/sharif-chart-selector');
const kit=module=>import(pathToFileURL(join(skill,'assets/chart-kit',module+'.mjs')));
const {assertSpec}=await kit('validate'),{recommend}=await kit('recommend');
const {select}=globalThis.DashkitCharts;
const read=path=>JSON.parse(fs.readFileSync(path,'utf8').replace(/^\uFEFF/,''));
const file=join(root,'temp/allreports-chart-input.json'),data=read(file);
const geo=read(join(root,'dashboard/public/iran.json'));
const entries=[],specs=[],profiles=[];
const get=id=>data['report-'+id];
const full='مرکز آمار ایران، طرح هزینه و درآمد خانوار';
const cpi='مرکز آمار ایران، شاخص قیمت مصرف‌کننده';
const digits=s=>String(s).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
const yearsLabel=ys=>digits(ys.length>1?ys[0]+' تا '+ys.at(-1):ys[0]);
const roleValues={category:'category',value:'value'};
const timeRoles={x:'period',y:'value',series:'series'};
const measure=['درآمد','هزینهٔ خالص','سهم از هزینه','مقدار تأمین','مبلغ سبد','ارزش هر کیلوگرم'];
const missing='نبود داده یا پنهان‌سازی با صفر برابر نیست.';
const caution='مقایسهٔ دو دوره تغییر مستمر یا رابطهٔ علّی را اثبات نمی‌کند.';
const valueOnly='برای مقادیر با واحد یا مخرج متفاوت، جدول را به تفکیک سنجه بخوانید.';
const scalar=Number.isFinite;
const positiveShare=(label,unit)=>unit==='درصد'&&/سهم|خانوارهای دارای|برخوردار|دسترسی|نرخ پوشش/.test(label)&&!/تغییر|رشد|اختلاف|فاصله/.test(label);
const blocked=(id,question,limitation,source=full)=>entries.push({id,question,primary:'none',alternative:'اطلاع از دادهٔ لازم',limitation,source,rationale:'نبود دادهٔ لازم، رسم و محاسبه را نامعتبر می‌کند.',transforms:[],grain:null,roles:{},denominator:null,unit:null});
function accepted(meta,rows,goal,options={}){
  const values=rows.map(r=>r.value);
  const periods=[...new Set(rows.map(r=>r.period).filter(t=>t!==undefined))];
  const choice=select({periods,values,goal,unit:meta.unit,share:options.share,geometry:options.geometry});
  assert.notEqual(choice.type,'table',meta.id);
  const line=choice.type==='line';
  const encoding=line?timeRoles:roleValues;
  const opts={xLabel:line?meta.timeLabel||'سال':meta.unit,yLabel:line?meta.unit:meta.grain,
    ...(line?{xKind:options.hour?'time':'number'}:{}),
    ...(choice.domain?{domain:choice.domain}:{}),
    ...(choice.baseline!==undefined?{baseline:choice.baseline}:{}),
    ...(options.geometry?{geometry:geo,featureKey:'code'}:{})};
  const analyticalGoal=line?'time':goal==='map'?'geography':goal==='change'?'deviation':goal==='rank'?'ranking':'comparison';
  const proposal=recommend({goal:analyticalGoal,rows,encoding,options:opts});
  const candidate=proposal.candidates[0];
  assert(candidate,meta.id);
  const type=choice.type;
  const spec={id:meta.id,type,title:meta.title,summary:meta.question,unit:meta.unit,
    denominator:meta.denominator,source:meta.source,sourceLabel:meta.sourceLabel,
    rows,encoding,options:opts,notes:[meta.limitation,missing]};
  assertSpec(spec);
  assert.equal(candidate.type,type,meta.id);
  specs.push(spec);
  profiles.push(...rows.map((r,index)=>({id:meta.id,index,unit:meta.unit,value:r.value})));
  entries.push({...meta,primary:type,alternative:line?'جدول دوره‌ها':'جدول ردیف‌ها',roles:encoding,
    rationale:choice.reason,proposal:candidate.type,observed:values.filter(scalar).length,
    missing:values.filter(x=>x===null).length,scale:choice.domain||null,baseline:choice.baseline??null});
}
function base(i,report,unit,label){
  const {opt}=report;
  const priceIndex=[71,72,73,74,141].includes(i),period=yearsLabel(opt.years);
  const basis=opt.basis==='person'?'نفر':'خانوار';
  let denominator=priceIndex?'پایه و دورهٔ مرجع شاخص قیمت':unit.includes('هر نفر')?'جمع وزنی اعضا':basis==='نفر'?'جمع وزنی اعضای گروه هدف':'جمع وزن خانوارهای واجد شرایط سنجه';
  if(i===1)denominator='جمع وزن خانوارهای دارای درآمد ثبت‌شده برای درآمد و کل وزن معتبر برای هزینه';
  if(i===66)denominator='مجموع وزنی مقدار تأمین به کیلوگرم';
  if(i===104)denominator='هر خانوار در هر برش استان و دهک';
  if([32,35].includes(i))denominator='کل هزینهٔ خالص همان سال';
  if(positiveShare(label,unit))denominator=/درآمد/.test(report.title+label)?'کل درآمد معتبر گروه در همان سال':/خانوارهای|دسترسی|برخورداری/.test(report.title+label)?'جمع وزن خانوارهای واجد شرایط':'کل مرجع تعریف‌شده برای «'+label+'» در همان گروه و دوره';
  if([32,35].includes(i))denominator='کل هزینهٔ خالص همان سال';
  if(['رتبه','ضریب','قلم','ترکیب','سال','گروه','دهک'].includes(unit))denominator='گروه‌های قابل مقایسه در محدودهٔ انتخابی، مطابق تعریف '+report.title;
  const transforms=priceIndex?['انتخاب دورهٔ مشترک شاخص، بدون تعدیل دوباره']:['محاسبه با روش گزارش '+digits(i)+' پیش از گرد کردن','پنهان‌سازی نمونه‌های کمتر از پنج و هشدار نمونه‌های پنج تا بیست‌ونه'];
  if(unit.includes('تومان')&&opt.showPrice)transforms.push('قیمت پایه طبق فرم همین گزارش، بدون تبدیل دوباره');
  return {id:report.id,question:report.question,title:report.title,indicator:label,grain:opt.scope+' · '+period,
    unit,denominator,source:(priceIndex?cpi:full)+'، '+period+'، گزارش '+digits(i),sourceLabel:(priceIndex?'شاخص قیمت':'بودجهٔ خانوار')+' · '+period,
    limitation:opt.years.length===1?valueOnly:caution,transforms};
}
for(let i=1;i<=145;i++){
  const report=get(i),{data:d,opt,reason}=report;
  if(reason){blocked(report.id,report.question,reason);continue}
  const ys=opt.years;
  if(d.series){
    const m=d.metric,meta=base(i,report,d.unit,measure[m]);
    const rows=d.series.points.flatMap(p=>(i===1?[0,1]:[m]).map(axis=>({period:p.year,series:measure[axis],value:p.values[axis]})));
    accepted(meta,rows,'trend');continue;
  }
  const normalized=d.rows.map(([label,unit,values])=>{
    let vs=values;
    if(vs.length!==ys.length){
      assert(vs.length<=2);
      vs=ys.map((_,j)=>j===ys.length-1?values.at(-1)??null:j===0&&values.length===2?values[0]:null);
    }
    return {label,unit,vs,count:vs.filter(scalar).length};
  });
  const primary=i===104?normalized[2]:[102,105].includes(i)&&normalized[1]?.count>1?normalized[1]:normalized.find(item=>item.count);
  const {label,unit,vs,count}=primary;
  const meta=base(i,report,unit,label);
  meta.indicators=normalized.length;
  meta.units=[...new Set(normalized.map(x=>x.unit))];
  meta.companion='هر ردیف پیوست با واحد خودش در جدول اصلی و میله‌های هم‌مقیاس در همان واحد';
  if(i===83){
    const normalize=s=>s.replace(/[\u200c\s]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
    const order=new Map(normalized.map(r=>[normalize(r.label),r]));
    const regions=geo.features.map(f=>({category:String(f.properties.code),label:f.properties.name,
      value:order.get(normalize(f.properties.name))?.vs.at(-1)}));
    assert.equal(regions.length,31);assert(!regions.some(r=>r.value===undefined));
    meta.indicator='میانگین استانی در سال پایانی';
    meta.transforms.push('اتصال یکتای نام هر ۳۱ استان به شناسهٔ مرز محلی، بدون جمع دوبارهٔ ردیف کشور');
    meta.source+=' · © OpenStreetMap contributors، ODbL 1.0';
    accepted(meta,regions,'map',{geometry:true});
  }else if(d.rankings){
    const current=d.rankings.filter(r=>scalar(r.total)).at(-1);
    meta.transforms.push('سه سهم بزرگ با ترتیب مصوب سال پایانی، بدون تبدیل سه سهم به صد درصد');
    meta.limitation='سه قلم یا گروه، همهٔ سبد را پوشش نمی‌دهند.';
    accepted(meta,current.entries.map(r=>({category:r.label,value:r.share,rank:r.rank,period:current.year})),'share');
  }else if(count>1){
    const same=normalized.find(q=>q!==primary&&q.unit===unit&&q.count>1);
    const rows=[primary,...(same?[same]:[])].flatMap(s=>s.vs.map((v,j)=>({period:ys[j],series:s.label,value:v})));
    if(i===98)meta.limitation='شاخص تجمیعی به‌جای برآورد توزیع خام تفسیر می‌شود.';
    accepted(meta,rows,'trend');
  }else{
    const j=vs.findIndex(scalar);
    const same=normalized.filter(q=>q.unit===unit&&scalar(q.vs[j]));
    const rows=same.map(q=>({category:q.label,value:q.vs[j]}));
    meta.limitation=valueOnly;
    const goal=[45,104,111,112,113].includes(i)?'change':same.every(q=>positiveShare(q.label,q.unit))?'share':'comparison';
    accepted(meta,rows,goal);
  }
}
for(const [id,item] of Object.entries(data)){
  if(id.startsWith('report-'))continue;
  const d=item.data,power=id.startsWith('power-'),budget=id.startsWith('budget-'),hour=id.startsWith('hourly-');
  const frequency=hour?'ساعت':id==='starter-visits'?'ماه':'سال';
  const meta={id,title:item.title,question:item.title+' در هر '+frequency+' و محدوده چقدر است؟',
    grain:d.scope,unit:d.unit,source:d.source+'، '+item.version,sourceLabel:d.source+' · '+yearsLabel(d.periods),
    denominator:budget?'جمع وزن خانوارهای شهری دهک ششم'+(id==='budget-income'?' با درآمد ثبت‌شده':''):power?'کل کشور در هر سال':hour?'هر ایستگاه در یک ساعت':'مراجعه در ماه',
    timeLabel:frequency,limitation:d.metric.description,transforms:[budget?'میانگین وزنی با مخرج معتبر اختصاصی':power?'رقم کل منتشرشده، بدون جمع دوبارهٔ اجزا':hour?'جمع مکانی پیش از تجمیع زمانی':'نمونهٔ ساختگی برای آزمون']};
  const rows=d.series.flatMap(s=>s.points.map((p,j)=>({period:hour?d.axis[j].start:id==='starter-visits'?j+1:Number(d.periods[j]),
    label:d.periods[j],series:s.label,category:s.label,value:p.value,status:p.status})));
  accepted(meta,rows,'trend',{hour});
}
const clone=(id,key,title,question)=>{
 const source=specs.find(s=>s.id===key),example=entries.find(x=>x.id===key);
 const decision={...example,id,question,title,reference:key};
 if(source){const spec={...source,id,title,summary:question};assertSpec(spec);specs.push(spec)}
 entries.push(decision);
};
clone('page-home','report-1','خانه','درآمد و هزینه در سال‌های اخیر چگونه تغییر کرده‌اند؟');
clone('page-index','report-83','بودجهٔ خانوار','تفاوت میانگین استانی در یک دوره چقدر است؟');
clone('page-trends','report-61','کاوش روندها','مقدار سالانهٔ یک سبد در بازهٔ انتخابی چقدر است؟');
clone('page-combined','report-67','تحلیل ترکیبی','مبلغ و مقدار با مقیاس‌های مستقل چه تغییری کرده‌اند؟');
clone('page-shifts','report-101','تغییر سبد','مقدار دو سبد در هر سال چه تغییری کرده است؟');
clone('page-inflation','report-73','تورم','نرخ تورم در دوره‌های همسان چقدر بوده است؟');
entries.push({id:'page-reports',primary:'table',question:'برای هر گزارش چه داده‌ای لازم است؟',grain:'عنوان گزارش',
 roles:{category:'عنوان',status:'دسترسی'},unit:'عنوان',denominator:'۱۴۵ عنوان گزارش',source:'فهرست گزارش‌های بودجهٔ خانوار',
 sourceLabel:'گزارش‌ساز',rationale:'انتخاب عنوان و وضعیت دسترسی، مقایسهٔ عددی نیست.',alternative:'فهرست دسته‌بندی‌شده',
 limitation:'هفت عنوان به دادهٔ دیگری نیاز دارند.',transforms:['جداسازی ورودی‌های فعال از هفت عنوان بدون پوشش']});
const result={schema:1,kit:'1.2.0',entries};
assert.equal(entries.length,161);assert.equal(specs.length,153);
assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
fs.writeFileSync(join(here,'data/chart-decisions.json'),JSON.stringify(result,null,2)+'\n');
fs.writeFileSync(join(root,'temp/allreports-specs.json'),JSON.stringify(specs));
fs.writeFileSync(join(root,'temp/allreports-profile-input.json'),JSON.stringify(profiles));
console.log(JSON.stringify({entries:entries.length,approved:specs.length,blocked:entries.filter(e=>e.primary==='none').length,
  counts:Object.fromEntries([...new Set(entries.map(e=>e.primary))].map(k=>[k,entries.filter(e=>e.primary===k).length]))}));