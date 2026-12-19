(async()=>{
'use strict';
const $=id=>document.getElementById(id);
const {guide,live,fit,esc,year,table}=window.ReportPages;
const {reports,modes}=window.reportBook;
const offline=!!window.reportSnapshot;
const original=offline?[61]:window.reportSource.supported;
let supported=original,meta={baskets:[],second:[],single:{},missing:{}};
const isCPI=id=>[71,72,73,74,141].includes(id);
const noGeo=id=>isCPI(id)||id===131;
const allAreas=id=>noGeo(id)||(id>=86&&id<=90)||id===115;
const allDeciles=id=>noGeo(id)||[27,54,91,92,93,94].includes(id);
const patternIds=[107,108,109,110,139];
const parameters={month:[71,72,73,74],group:[141],threshold:[53,116],shock:[132],rounds:[134],payment:[131,134],province:[95],decile:[95]};
const select=$('report'),view=$('view'),message=$('message'),out=$('pages');
const current=()=>reports[+select.value-1];
const option=(s,v,t)=>s.add(new Option(t,v));
const selected=id=>[...$(id).querySelectorAll('input:checked')].map(e=>e.value);
const labels=id=>[...$(id).querySelectorAll('input:checked')].map(e=>e.parentElement.textContent.trim());
const both=()=>$('area').selectedOptions[0].textContent;
const short=(list,fallback)=>list.length?list.join('، '):fallback;
let seq=0,ready=false;
let goodsCatalog=[],showAllGoods=false;
function goodsMode(all){
 if(showAllGoods===all)return;
 showAllGoods=all;
 for(const [suffix,ids] of [['',selected('items')],['2',selected('items2')]]){
  $('items'+suffix).replaceChildren();
  checkboxes('items'+suffix,goodsCatalog.filter(row=>all||row.unit==='kg'),ids);
  $('search'+suffix).value='';
  $('search'+suffix).placeholder=all?'جست‌وجو در همهٔ اقلام هزینه':'جست‌وجو در اقلام کیلویی';
  $('search'+suffix).setAttribute('aria-label',$('search'+suffix).placeholder+(suffix?'، سبد دوم':''));
 }
}
const reset=()=>{seq++;out.replaceChildren();$('print').disabled=true;};
function mount(html,msg){
 out.innerHTML=html;message.textContent=msg;
 const ticket=seq;document.fonts.ready.then(()=>{if(ticket===seq&&out.childElementCount){fit(out);$('print').disabled=false}});
}
function checkboxes(id,list,defaults){
 for(const row of list){
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';input.checked=defaults.includes(row.id);input.value=row.id;
  label.append(input,row.label);$(id).append(label);
 }
}
function summary(){
 const list=labels('items'),ps=labels('provinces'),ds=$('decs').hidden?[]:selected('deciles');
 const extra=labels('items2');$('goods2').querySelector('span').textContent=extra.length>2?year(extra.length)+' قلم':short(extra,'سبد خالی');
 $('goods').querySelector('span').textContent=list.length>2?year(list.length)+' قلم':short(list,'سبد خالی');
 $('provinces').parentElement.querySelector('span').textContent=(ps.length>4?year(ps.length)+' استان':short(ps,'کل کشور'))+' • '+(ds.length?'دهک '+year(ds.join('، ')):'همهٔ دهک‌ها');
}
function drawGuide(){
 const r=current();
 const gap=meta.missing[r.id];
 mount(guide(gap?{...r,unavailable:gap}:r,modes),'راهنمای سه‌صفحه‌ای برای تدوین گزارش است و نتیجهٔ آماری محسوب نمی‌شود. '+(supported.includes(r.id)?'':offline?'در این فایل فقط نمونهٔ گوشت دادهٔ عددی دارد.':'دادهٔ مورد نیاز برای محاسبه • '+(gap||r.condition)));
}
async function render(){
 reset();
 const token=seq,r=current();
 if(view.value==='guide')return drawGuide();
 try{
  if(offline){mount(live(r,reportSnapshot.data,reportSnapshot.opt),'نمونهٔ محاسبه‌شده با داده‌های تجمیعی سامانه');return}
  if(!ready)return;
  const single=meta.single[r.id],start=single||+$('start').value,end=single||+$('end').value;
  if(!single&&end<=start)throw new Error('سال پایان باید پس از سال آغاز باشد.');
  const ps=labels('provinces'),items=$('goods').hidden?[]:selected('items'),deciles=allDeciles(r.id)?[]:selected('deciles').map(Number);
  if(!$('goods').hidden&&(!items.length||items.length>6))throw new Error('از یک تا شش قلم را انتخاب کنید.');
  const region=ps.length===31||!ps.length?'کل کشور':ps.length>4?year(ps.length)+' استان منتخب':ps.length===1?'استان '+ps[0]:'استان‌های '+ps.join('، ');
  const opt={id:r.id,items,years:Array.from({length:end-start+1},(_,i)=>start+i),
   provinces:selected('provinces').map(Number),deciles,areas:$('area').value?[$('area').value]:[],
   basis:$('basis').value,price:+$('price').value,region:esc(region),
   scope:esc(region+'  •  '+both()+'  •  '+(deciles.length?'دهک‌ '+year(deciles.join('، ')):'همهٔ دهک‌ها')),
   basket:items.length?esc(labels('items').join('، ')):''};
  message.textContent='در حال محاسبهٔ گزارش و کنترل پوشش داده‌ها…';
  let html;
  if(original.includes(r.id)){
   const data=await reportSource.load(opt);
   if(seq!==token)return;
   html=live(r,data,opt);
  }else{
   if(allAreas(r.id)){
    opt.areas=[];opt.scope=esc(region+' • شهر و روستا • '+(deciles.length?'دهک '+year(deciles.join('، ')):'همهٔ دهک‌ها'));
   }
   if(noGeo(r.id)){
    opt.scope='کل کشور';opt.provinces=[];opt.deciles=[];
   }
   if(r.id===95){
    opt.provinces=[+$('province').value];opt.deciles=[+$('decile').value];
    opt.scope=esc($('province').selectedOptions[0].textContent+' • '+both()+' • دهک '+year($('decile').value));
   }
   if(r.id===141)opt.scope='گروه «'+esc($('group').selectedOptions[0].textContent)+'» • کل کشور، شهر و روستا';
   if([71,72,73,74].includes(r.id))opt.scope+=' • ماه مرجع '+$('month').selectedOptions[0].textContent;
   if(r.id===99&&(!opt.deciles.length||opt.deciles.length===10))opt.scope=esc(region+' • '+both()+' • سه دهک پایین در مقایسه با کل');
   if(!$('goods2').hidden){
    opt.items2=selected('items2');
    if(!opt.items2.length||opt.items2.length>6)throw Error('برای سبد دوم یک تا شش قلم انتخاب کنید.');
    opt.basket2=esc(labels('items2').join('، '));
   }
   const params=new URLSearchParams({id:r.id,price:opt.price});
   for(const k of ['years','provinces','deciles','areas','items','items2'])if(opt[k]?.length)params.set(k,opt[k].join(','));
   for(const [k,list] of Object.entries(parameters))if(list.includes(r.id)&&!['decile','province'].includes(k)){
    if(!$(k).value)throw Error('مقدار پارامتر گزارش را وارد کنید.');
    params.set(k,$(k).value);
   }
   if(patternIds.includes(r.id))params.set('pattern',[...$('pattern').querySelectorAll('select')].map(e=>e.value).join(''));
   const [resp,geo]=await Promise.all([fetch('/api/report?'+params),r.id===83?fetch('/iran.json').then(r=>r.json()).catch(()=>null):null]);
   const data=await resp.json();
   if(seq!==token)return;
   if(!resp.ok)throw Error(data.error);
   opt.geo=geo;
   html=window.extraPages(r,data,opt);
  }
  mount(html,'محاسبه با داده‌های تجمیعی سامانه انجام شد. برای چاپ، کاغذ A4 و اندازهٔ واقعی را انتخاب کنید.');
 }catch(e){if(token===seq)message.textContent=/[آ-ی]/.test(e.message)?e.message:'دریافت یا پردازش داده‌ها ممکن نشد. دوباره تلاش کنید.';}
}
function choose(auto){
 const id=current().id,ok=supported.includes(id);
 if(auto)view.value=ok?'live':'guide';
 view.options[0].disabled=!ok;
 $('settings').hidden=offline||view.value==='guide';
 $('modes').hidden=view.value!=='guide';
 const extra=!original.includes(id);
 const fixed=meta.single[id];
 $('goods').hidden=extra?!meta.baskets.includes(id):[1,75].includes(id);
 if(!$('goods').hidden)goodsMode(!!meta.expenseItems?.includes(id));
 $('goods2').hidden=!meta.second.includes(id);
 $('pattern').hidden=!patternIds.includes(id);
 $('geo').hidden=noGeo(id)||id===95;
 $('decs').hidden=allDeciles(id);
 $('area').parentElement.hidden=allAreas(id);
 $('basis').parentElement.hidden=extra;
 $('price').parentElement.hidden=isCPI(id)||[131,134].includes(id);
 for(const k of ['start','end'])$(k).parentElement.hidden=!!fixed;
 for(const [k,ids] of Object.entries(parameters)){
   $(k).parentElement.hidden=!ids.includes(id);
   $(k).disabled=!ids.includes(id);
 }
 $('params').hidden=!Object.values(parameters).some(ids=>ids.includes(id));
 $('coverage').textContent=fixed?'در داده‌های فعلی، این گزارش فقط برای سال '+year(fixed)+' قابل محاسبه است.':
  id===33?'سبد اول برای مخارج ضروری و سبد دوم برای مخارج انتخابی است. تعریف هر دو را خودتان تعیین کنید.':
  id===99?'اگر دهکی مشخص نکنید، سه دهک پایین با کل خانوارهای محدوده مقایسه می‌شوند.':
  id===82?'گروه اول استان‌های انتخاب‌شده و گروه دوم بقیهٔ کشور است. با انتخاب کل کشور، استان مرکزی گروه اول می‌شود.':
  isCPI(id)?(id===141?'تورم سالانهٔ گروه منتخب در کل کشور، شهر و روستا. سری استانی یا دهکی در دسترس نیست.':'شاخص ملی • هر ۱۲ ماه در جدول چاپ می‌شوند.'):
  allDeciles(id)?'این گزارش همهٔ دهک‌ها را با مرزهای کشوری مقایسه می‌کند.':
  allAreas(id)?'شهر و روستا با هم بررسی می‌شوند.':
  patternIds.includes(id)?'شرط‌ها بر تغییر از سال آغاز به پایان اعمال می‌شوند. گزینهٔ آزاد شرطی بر شاخص نمی‌گذارد.':
  !$('goods').hidden?'اقلام تفصیلی تا سال ۱۴۰۳ قابل انتخاب‌اند.':'';
 summary();
 $('basis').disabled=[1,61,62].includes(id);
 if($('basis').disabled)$('basis').value=id===61?'person':'household';
 render();
}
function fillReports(){
 const last=+select.value||61;
 select.replaceChildren();
 for(const r of reports){
  if($('filter').checked&&!supported.includes(r.id))continue;
  const title=r.id===106?'جایگاه یک قلم یا سبد در بودجهٔ خانوار':r.title;
  option(select,r.id,year(r.id)+' • '+title+(supported.includes(r.id)?'  (عددی)':''));
 }
 select.value=$('filter').checked&&!supported.includes(last)?'61':String(last);
}
fillReports();
$('filter').onchange=()=>{fillReports();choose(true)};
$('modes').insertAdjacentHTML('beforeend',table(['حالت','شیوهٔ چاپ'],modes));
$('report').onchange=()=>choose(true);
view.onchange=()=>choose(false);
$('print').onclick=()=>window.print();
window.addEventListener('beforeprint',()=>fit(out));
window.addEventListener('resize',()=>fit(out));
$('config').onsubmit=e=>{e.preventDefault();render()};
if(offline){$('back').hidden=true;choose(true);return}
$('settings').oninput=e=>{
 if(e.target.type==='search')return;
 reset();summary();message.textContent='انتخاب‌ها تغییر کردند. برای دیدن نتیجه، «ساخت گزارش» را بزنید.';
};
$('search').oninput=e=>{
 for(const l of $('items').children) l.hidden=!l.textContent.includes(e.target.value.trim());
};
for(const button of document.querySelectorAll('[data-clear]'))button.onclick=()=>{
 for(const el of $(button.dataset.clear).querySelectorAll('input'))el.checked=false;
 $('settings').dispatchEvent(new Event('input'));
};
try{
 message.textContent='در حال دریافت فهرست داده‌ها…';
 const [cat,info]=await Promise.all([fetch('/api/catalog').then(r=>r.json()),fetch('/api/report-options').then(r=>r.ok?r.json():null).catch(()=>null)]);
 if(info){
  meta=info;supported=meta.supported;
  const gaps=Object.entries(meta.missing);
  $('gaps').hidden=false;
  $('gaps').querySelector('summary').textContent=year(supported.length)+' گزارش عددی • دادهٔ مورد نیاز '+year(gaps.length)+' گزارش دیگر';
  $('gaps').insertAdjacentHTML('beforeend',table(['عنوان','دادهٔ لازم'],gaps.map(([id,note])=>[year(id)+' • '+esc(reports[id-1].title),esc(note)])));
  info.groups.forEach((g,i)=>option($('group'),i,g));
  const cpi=reports[140];
  Object.assign(cpi,{title:'تورم گروه‌های کالایی در کشور، شهر و روستا',question:'تورم گروه منتخب در شهر و روستا چه تفاوتی دارد؟',
   lead:'تغییر میانگین سالانهٔ شاخص قیمت گروه منتخب را در کل کشور، شهر و روستا مقایسه می‌کنیم.',
   source:'شاخص قیمت مصرف‌کنندهٔ مرکز آمار ایران، به تفکیک گروه و محل سکونت.',
   condition:'پایهٔ شاخص سال ۱۴۰۰ است.',limit:'از این سه سری نمی‌توان تورم یک استان یا یک دهک را برآورد کرد.',
   unavailable:'برای هر نرخ به دو سال متوالی با دوازده شاخص ماهانهٔ معتبر در هر سال نیاز داریم.',
   analysis:'مقایسهٔ تورم یک گروه در شهر و روستا نشان می‌دهد نرخ تغییر قیمت آن گروه کجا بیشتر بوده است. این مقایسه برای تعیین اینکه سطح قیمت در کدام منطقه بیشتر است کافی نیست.'});
  fillReports();
 }
 for(const p of cat.provinces)option($('province'),p.id,p.label);
 $('province').value='15';
 for(let i=1;i<=10;i++)option($('decile'),i,year(i));
 'فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ').forEach((m,i)=>option($('month'),i+1,m));
 $('month').value='12';
 ['درآمد','هزینه','سهم','مقدار','مبلغ','ارزش واحد'].forEach((text,i)=>{
   const l=document.createElement('label'),s=document.createElement('select');
   l.append(text,s);$('pattern').append(l);
   for(const [v,t] of [['*','آزاد'],['+','افزایش'],['-','کاهش'],['0','ثبات']])option(s,v,t);
   s.value=i===3?'-':'*';
 });
 $('search2').oninput=e=>{for(const l of $('items2').children) l.hidden=!l.textContent.includes(e.target.value.trim())};
 for(const y of cat.years)for(const id of ['start','end','price'])option($(id),y,year(y));
 $('start').value='1393';$('end').value='1403';$('price').value='1403';
 goodsCatalog=cat.items.filter(o=>o.kind==='item');
 checkboxes('items',goodsCatalog.filter(o=>o.unit==='kg'),['c11211','c11212']);
 checkboxes('items2',cat.items.filter(o=>o.unit==='kg'&&o.kind==='item'),['c11117','c11118']);
 checkboxes('provinces',cat.provinces,[5,12,15,16]);
 checkboxes('deciles',Array.from({length:10},(_,i)=>({id:i+1,label:'دهک '+year(i+1)})),[]);
 const direct=new URLSearchParams(location.search).get('id');
 if(reports.some(r=>String(r.id)===direct))select.value=direct;
 ready=true;summary();choose(true);
}catch{view.value='guide';choose(false);message.textContent='فهرست داده‌ها در دسترس نیست. راهنمای تحلیل همچنان قابل مطالعه است.'}
})();
