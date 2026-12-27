(()=>{
'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[<>"'&]/g,k=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[k]));
const sym=name=>'<svg class="sym" aria-hidden="true"><use href="/report-icons.svg?v=portal110#'+name+'"/></svg>';
const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
const norm=x=>String(x).toLowerCase().replace(/[۰-۹٠-٩]/g,d=>d.charCodeAt(0)%16).replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[آأإ]/g,'ا').replace(/[ًَُِّٔ]/g,'').replace(/[\s‌]+/g,' ').trim();
const clone=x=>JSON.parse(JSON.stringify(x));
let info,cat,reports,byId,items,families,selected='',r,v,step,steps,busy=false,page='',timer,jobs=[],highlight='';
const drafts=new Map();
async function request(path,opts){
 const resp=await fetch(path,{cache:'no-store',...opts});
 const data=await resp.json().catch(()=>null);
 if(!resp.ok||!data)throw Error(data?.error||'دریافت اطلاعات ممکن نشد. دوباره تلاش کنید.');
 return data;
}
const compact=matchMedia('(max-width:870px)');
let libraryPosition=0,lastReport='';
function quickSearch(open){
 const toggle=$('quickSearch'),input=$('titleQuery');
 toggle.setAttribute('aria-expanded',String(open));
 toggle.setAttribute('aria-label',toggle.title=open?'بستن جست‌وجو':'جست‌وجوی گزارش');
 toggle.innerHTML=sym(open?'arrow_forward':'search');
 $('titleSearch').hidden=!open;
 $('reportHead').classList.toggle('search-active',open);
 if(open){
  if($('reportFilters').classList.contains('open'))filters(false);
  input.value=$('find').value;
  input.focus();input.select();
 }
}
function filters(open,focus=false){
 if(open&&!$('titleSearch').hidden)quickSearch(false);
 $('familyToggle').setAttribute('aria-expanded',String(open));
 $('reportFilters').classList.toggle('open',open);
 if(focus)(open?$('find'):$('familyToggle')).focus({preventScroll:true});
}
function setReportTabs(id){
 $('downloads').setAttribute('aria-current',id==='queue'?'page':'false');
 $('library').setAttribute('aria-current',id!=='queue'?'page':'false');
 $('familyToggle').hidden=id!=='catalog';
 $('quickSearch').hidden=id!=='catalog';
 if(id!=='catalog')quickSearch(false);
 if(id!=='catalog'&&compact.matches)filters(false);
}
function show(id){
 for(const section of ['catalog','formPage','queue','loading'])$(section).hidden=section!==id;
 setReportTabs(id);
 const previous=page;
 page=id;
 if(previous&&previous!==id)window.revealPanel($(id));
 const progress=$('progress');
 if(previous!=='formPage'||id!=='formPage'||progress.getBoundingClientRect().top<$('mast').getBoundingClientRect().bottom)
   window.scrollTo(0,0);
 const target=id==='catalog'?(compact.matches&&$('reportFilters').classList.contains('open')?$('find'):$('reportTitle')):$(id).querySelector('h2');
 target?.focus({preventScroll:true});
}
function route(url){
 if(location.search!==url)history.pushState(null,'','reports.html'+url);
 openPage();
}
function openPage(){
 const params=new URLSearchParams(location.search);
 if(page==='catalog'&&byId)libraryPosition=$('cards').scrollTop;
 if(!byId){
  const queue=params.has('downloads');
  $('loading').dataset.panel=queue?'queue':params.has('id')?'formPage':'catalog';
  setReportTabs($('loading').dataset.panel);
  return;
 }
 if(params.has('downloads')){
  show('queue'); drawJobs(); refresh();return;
 }
 const current=byId.get(+params.get('id'));
 if(current&&!current.reason){
  r=current;v=drafts.get(r.id)||clone(r.preset);
  if(!drafts.has(r.id)&&history.state?.query){
   const [prior,a]=restore(history.state.query);
   if(prior.id===r.id)v=a;
  }
  steps=['general',...(r.items||r.params.length?['special']:[]),'review'];
  step=Math.min(Math.max(0,parseInt(params.get('step'),10)||0),steps.length-1);
  $('choose').innerHTML=sym('arrow_forward')+'انتخاب گزارش دیگر';
  $('rIcon').innerHTML=sym(r.icon);
  $('rTitle').textContent=r.title;
  $('question').textContent=r.question;
  $('rules').innerHTML=[...r.general,...r.special].map(t=>'<li>'+esc(t)+'</li>').join('');
  $('requires').open=steps[step]==='review';
  show('formPage');mount();return;
 }
 if(current?.reason){$('available').checked=false;selected='';$('find').value=String(current.id)}
 const restorePosition=page!=='catalog'&&!current?.reason;
 drawCatalog();show('catalog');
 if(restorePosition){
  $('cards').scrollTop=libraryPosition;
  if(lastReport)$('cards').querySelector('[data-id="'+lastReport+'"]')?.focus({preventScroll:true});
 }
}
function drawCatalog(){
 const q=norm($('find').value);
 const matches=reports.filter(t=>!q||(/^\d+$/.test(q)?t.id===Number(q):q.split(' ').every(w=>t.search.includes(w))));
 const list=matches.filter(t=>!$('available').checked||!t.reason);
 const showUnavailable=matches.some(t=>t.reason&&(!selected||t.family===selected));
 const shown=selected?list.filter(t=>t.family===selected):list;
 const caption=selected||'همهٔ گزارش‌ها';
 const outside=!!(selected&&q&&list.length>shown.length);
 $('searchEverywhere').hidden=$('removeCategory').hidden=!outside;
 const dropQuery=()=>{$('titleQuery').value=$('find').value='';drawCatalog()};
 window.filterRecap?.('#familyToggle',[
   selected&&{label:selected,active:true,target:'#families [aria-pressed=true]',clear:()=>{selected='';drawCatalog()}},
   q&&{label:'«'+$('find').value.trim()+'»',active:true,target:'#find',clear:dropQuery},
   !$('available').checked&&{label:'شامل گزارش‌های غیرفعال',active:true,target:'#available',clear:()=>{$('available').checked=true;drawCatalog()}}
 ]);

 $('seeReports').textContent=shown.length?'نمایش '+fa(shown.length)+' گزارش':'نمایش نتیجه';
 $('familyToggle').classList.toggle('filtered',!!(selected||q||!$('available').checked));
 $('families').innerHTML='<h2>دسته‌بندی</h2>'+[['','grid_view'],...families].map(([name,icon],idx)=>{
  const n=name?list.filter(t=>t.family===name).length:list.length;
  if(!n&&name!==selected&&idx)return '';
  return '<button class="family" data-family="'+esc(name)+'" aria-pressed="'+(name===selected)+'">'+sym(icon)+'<span>'+esc(name||'همهٔ گزارش‌ها')+'</span><small>'+fa(n)+'</small></button>';
 }).join('');
 $('heading').textContent=(q?'نتایج «'+$('find').value.trim()+'»'+(selected?' در '+selected:''):caption)+'  ('+fa(shown.length)+')';
 $('cards').scrollTop=0;
 $('cards').innerHTML=shown.map(t=>{
  const label=t.first===t.last?fa(t.first):fa(t.first+' تا '+t.last);
  const title='<span class="ctop"><span class="glyph">'+sym(t.icon)+'</span>'+(selected?'':'<span>'+esc(t.family)+'</span>')+'<small>شمارهٔ '+fa(t.id)+'</small></span><strong>'+esc(t.title)+'</strong><span class="desc">'+esc(t.question)+'</span>';
  return t.reason?'<article class="card gap">'+title+'<details><summary>دادهٔ ناکافی · چه چیزی لازم است؟</summary>'+esc(t.reason)+'</details></article>':
   '<button class="card" data-id="'+t.id+'">'+title+'<span class="bottom"><span>'+sym('date_range')+label+'</span><b>انتخاب '+sym('arrow_back')+'</b></span></button>';
 }).join('')||(showUnavailable?'<div class="empty"><h3>برای این عنوان‌ها هنوز دادهٔ کافی نداریم</h3><button id="explain" class="outline">نمایش علت و دادهٔ مورد نیاز</button></div>':'<div class="empty"><h3>گزارشی با این مشخصات پیدا نشد</h3>'+(q?'<button class="outline" id="removeQuery">پاک‌کردن عبارت</button>':'')+'<button class="outline" id="reset">بازنشانی فهرست</button></div>');
}
function chooseFamily(name){
 selected=name;
 if(compact.matches)filters(false);
 const aside=$('families');
 const y=aside.scrollTop;
 drawCatalog();
 aside.scrollTop=y;
 const active=$('families').querySelector('[aria-pressed=true]');
 (active?.getClientRects().length?active:$('familyToggle')).focus({preventScroll:true});
 window.revealPanel($('cards'));
}
function details(t,a){
 const rows=[],ys=a.years,ps=cat.provinces.filter(p=>a.provinces.includes(p.id));
 rows.push(['دوره',fa(ys.length===1?ys[0]:ys[0]+' تا '+ys.at(-1))]);
 if(t.geo!=='none')rows.push(['محدوده',ps.length?ps.map(p=>p.label).join('، '):'کل کشور']);
 if(t.areas!=='none')rows.push(['سکونت',a.areas.length===1?(a.areas[0]==='Urban'?'شهری':'روستایی'):'شهر و روستا']);
 if(t.deciles!=='none')rows.push(['دهک هزینه',a.deciles.length?fa(a.deciles.join('، ')):t.id===99?'سه دهک پایین در برابر کل':'همهٔ دهک‌ها']);
 if(t.basis!=='none')rows.push(['مقیاس',a.basis==='person'?'هر نفر':'هر خانوار']);
 if(t.money)rows.push(['قیمت',a.price?'ثابت '+fa(a.price):'جاری']);
 for(const key of ['items','items2'].slice(0,t.items))rows.push([t.items===1?'سبد':key==='items'?'سبد اول':'سبد دوم',a[key].map(id=>items.get(id)?.label).join('، ')||'انتخاب کنید']);
 for(const k of t.params){
  const n=a[k];
  if(k==='pattern'){
   const names=['درآمد','هزینه','سهم','مقدار','مبلغ','ارزش واحد'];
   rows.push(['الگو',[...n].map((x,i)=>x==='*'?'':names[i]+' '+({'+':'افزایشی','-':'کاهشی','0':'ثابت'})[x]).filter(Boolean).join('، ')]);
  }else if(k==='group')rows.push(['گروه',info.groups[n]]);
  else if(k==='month')rows.push(['ماه مرجع','فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ')[n-1]]);
  else rows.push([{threshold:'حد سهم',payment:t.id===131?'مبلغ سال مبنا':'هر پرداخت',rounds:'نوبت در سال',shock:'تغییر قیمت'}[k],
   n===''?'وارد کنید':Number(n).toLocaleString('fa-IR',{maximumFractionDigits:12})+({payment:' تومان',rounds:''}[k]??' درصد')]);
 }
 return rows;
}
const dl=rows=>'<dl>'+rows.map(([k,a])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(a)+'</dd></div>').join('')+'</dl>';
const describe=(t,a)=>details(t,a).map(([k,b])=>k+' '+b).join('  ·  ');
function eligibility(){
 if(r.id!==95)return '';
 const available=r.eligible?.[v.areas[0]||'all']?.[v.provinces[0]]||[];
 for(const b of $('fields').querySelectorAll('button[data-set=deciles]')){
  b.disabled=!available.includes(+b.dataset.value);
  b.title=b.disabled?'نمونه برای مقایسهٔ دو تعریف دهک کافی نیست':'';
 }
 return available.includes(v.deciles[0])?'':'نمونهٔ این دهک در محدودهٔ انتخابی برای مقایسه کافی نیست. یکی از دهک‌های فعال یا «شهر و روستا» را انتخاب کنید.';
}
function update(){
 drafts.set(r.id,v);
 history.replaceState({query:String(serialize(v))},'');
 const problem=eligibility()||WizardControls.error(r,v,steps[step]==='review'?'general':steps[step])||
   (steps[step]==='review'&&steps.includes('special')?WizardControls.error(r,v,'special'):'');
 $('details').innerHTML=dl(details(r,v));
 if($('reviewChoices').getAttribute('aria-expanded')==='false'){
  const scope=details(r,v).slice(0,2).map(row=>row[1]).join(' · ');
  $('reviewChoices').textContent='مرور انتخاب‌ها · '+scope;
 }

 $('feedback').removeAttribute('data-checking');
 $('feedback').textContent=problem||'';
 if(r.id===95){
   const label=$('fields').querySelector('button[data-set=deciles]')?.parentElement;
   if(label){
    let note=$('eligibility');
    if(!note){note=document.createElement('p');note.id='eligibility';label.after(note)}
    note.textContent=problem||($('fields').querySelector('button[data-set=deciles]:disabled')?'دهک‌های کم‌رنگ برای مقایسهٔ استانی و کشوری نمونهٔ کافی ندارند.':'');
   }
 }
 $('next').disabled=busy||!!problem;
}
function mount(){
 const stage=steps[step],final=stage==='review';
 const captions={general:'محدوده و مبنا',special:r.items?'انتخاب سبد و شرایط':'شرایط گزارش',review:'بازبینی و ثبت'};
 const icons={general:'map',special:r.items?'category':'tune',review:'fact_check'};
 $('progress').innerHTML=steps.map((s,i)=>'<li><button data-step="'+i+'" aria-label="مرحلهٔ '+fa(i+1)+'، '+captions[s]+'" '+(i===step?'aria-current="step"':'')+(i>=step?' disabled':'')+'><span>'+sym(i<step?'check':icons[s])+'</span>'+captions[s]+'</button></li>').join('');
 $('previous').textContent=step?'مرحلهٔ قبل':'فهرست گزارش‌ها';
 $('next').innerHTML=final?sym('description')+'ساخت PDF':'ادامه'+sym('arrow_back');
 $('formPage').classList.toggle('review',final);
 $('reviewChoices').setAttribute('aria-expanded','false');
 $('reviewChoices').textContent='مرور انتخاب‌ها';
 $('requires').open=final;
 if(final){
  $('fields').innerHTML='<h2>پیش از ثبت</h2><p>محدوده و شرایط گزارش را مرور کنید.</p>'+
    dl(details(r,v))+'<div class="edit-review">'+steps.slice(0,-1).map((s,i)=>'<button type="button" class="link" data-revise="'+i+'">ویرایش '+captions[s]+'</button>').join('')+'</div><p data-info class="hint">پس از ساخت، فایل PDF را از «دانلودهای من» بگیرید. قلم فارسی در فایل تعبیه شده و نیازی به نصب ندارد.</p>';
  $('fields').querySelectorAll('[data-revise]').forEach(b=>b.onclick=()=>{if(!busy)move(+b.dataset.revise)});
 }else WizardControls.mount($('fields'),r,cat,info,v,update,stage);
 window.revealPanel($('fields'));
 update();
}
function move(n){route('?id='+r.id+(n?'&step='+n:''))}
function serialize(a){
 const p=new URLSearchParams();
 for(const k of Object.keys(r.preset)){
  const x=a[k];
  if(!Array.isArray(x)||x.length)p.set(k,String(x));
 }
 return p;
}
function restore(query){
 const p=new URLSearchParams(query),t=byId.get(+p.get('id')),a=clone(t.preset);
 for(const [k,val] of p){
  if(!(k in a))continue;
  a[k]=Array.isArray(a[k])?val.split(',').map(x=>['years','provinces','deciles'].includes(k)?+x:x):typeof a[k]==='number'?+val:val;
 }
 return [t,a];
}
let alternative='';
async function advance(){
 if(steps[step]==='review')return submit();
 if(steps[step]!=='special'||!r.items)return move(step+1);
 const id=r.id,body=serialize(v);
 $('next').disabled=true;
 $('feedback').setAttribute('data-checking','');
 $('feedback').textContent='در حال بررسی پوشش سبد در سال‌های انتخابی…';
 const active=()=>page==='formPage'&&r.id===id&&steps[step]==='special'&&String(serialize(v))===String(body);
 try{
  const result=await request('/api/report-check',{method:'POST',headers:{'X-Report':'wizard'},body});
  if(!active())return;
  if(!result.problem)return move(step+1);
  alternative=result.alternative||'';
  const option=alternative?restore(alternative)[1]:null;
  const changes=option?[['deciles','همهٔ دهک‌ها'],['provinces','کل کشور'],['areas','شهر و روستا']].filter(([k])=>v[k].length&&!option[k].length).map(a=>a[1]):[];
  $('feedback').innerHTML=esc(result.problem)+'<div class="repair">'+
   (changes.length?'<button class="outline" data-repair="alternative">همین سبد با پوشش کافی در '+changes.join('، ')+'</button>':'')+
   '<button class="link" data-repair="edit">ویرایش محدوده</button><button class="link" data-repair="preset">دیدن تنظیمات آزموده‌شده</button></div>';
 }catch(e){
  if(active())$('feedback').textContent=/[آ-ی]/.test(e.message)?e.message:'اتصال قطع شد. دوباره تلاش کنید.';
 }finally{if(active()){$('feedback').removeAttribute('data-checking');$('next').disabled=false}}
}
async function submit(){
 if(busy)return;
 const id=r.id;
 $('feedback').setAttribute('data-checking','');
 busy=true;$('next').disabled=true;$('feedback').textContent='در حال بررسی پوشش و ثبت درخواست…';
 try{
  const result=await request('/api/report-jobs',{method:'POST',headers:{'X-Report':'wizard'},body:serialize(v)});
  highlight=result.id;
  jobs=[result,...jobs.filter(j=>j.id!==result.id)];
  $('notice').textContent='درخواست ثبت شد. پس از آماده شدن گزارش، دکمهٔ دانلود در همین صفحه نشان داده می‌شود.';
  if(page==='formPage'&&r.id===id)route('?downloads');else refresh();
 }catch(e){
  if(page==='formPage'&&r.id===id){
   const msg=/[آ-ی]/.test(e.message)?e.message:'اتصال قطع شد. پس از اتصال دوباره ثبت کنید.';
   $('feedback').innerHTML=esc(msg)+'<div class="repair"><button class="link" data-repair="edit">ویرایش محدوده</button>'+
    (r.items?'<button class="link" data-repair="items">ویرایش سبد</button>':'')+
    '<button class="link" data-repair="preset">دیدن تنظیمات آزموده‌شده</button></div>';
  }
 }finally{busy=false;$('feedback').removeAttribute('data-checking');if(page==='formPage'){if(r.id===id)$('next').disabled=false;else update()}}
}
function drawJobs(){
 const n=jobs.length;
 $('badge').hidden=!n;$('badge').textContent=fa(n);
 const readyCount=jobs.filter(j=>j.status==='ready').length;
 const countLabel='دانلودهای من'+(n?'، '+fa(n)+' سفارش، '+fa(readyCount)+' آماده':'');
 $('downloads').setAttribute('aria-label',countLabel);
 $('downloads').title=countLabel;
 $('more').hidden=!n;
 // An unanswered first request is not an empty downloads list.
 if(page!=='queue'||(!jobsLoaded&&!n))return;
 const order=jobs.slice().sort((a,b)=>Number(b.id===highlight)-Number(a.id===highlight));
 const latest=jobs.find(j=>j.id===highlight);
 if(highlight&&!latest){highlight='';$('notice').textContent=''}
 if(latest?.status==='ready')$('notice').textContent='گزارش «'+restore(latest.query)[0].title+'» آمادهٔ دانلود است.';
 if(latest?.status==='failed')$('notice').textContent='گزارش آماده نشد. پیام زیر را بررسی کنید.';
 const focus=document.activeElement;
 const focusedJob=focus.closest('#jobs .job')?.dataset.job;
 $('jobs').innerHTML=order.map(j=>{
  const [t,a]=restore(j.query),ready=j.status==='ready',failed=j.status==='failed';
  const legacy=j.format==='html',format=legacy?'HTML':'PDF';
  const date=new Date(j.created*1000).toLocaleString('fa-IR',{dateStyle:'short',timeStyle:'short'});
  const state={ready:'آمادهٔ دانلود',queued:'نوبت '+fa(j.position)+' در صف',failed:'نیاز به بازبینی',running:'در حال ساخت '+format}[j.status];
  const expires=ready&&Number.isFinite(j.expires)?new Date(j.expires*1000):null;
  const receipt=ready?'<p class="receipt">در همین مرورگر تا '+(expires?'<time datetime="'+expires.toISOString()+'">'+esc(expires.toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'}))+'</time> (۲۴ ساعت پس از آماده شدن)':'۲۴ ساعت پس از آماده شدن')+' قابل دریافت است.</p>':'';
  const edit=failed?'اصلاح انتخاب‌ها':legacy?'ویرایش و ساخت PDF':'مشاهدهٔ تنظیمات';
  return '<article class="job '+j.status+'" data-job="'+esc(j.id)+'"><span class="glyph">'+sym(t.icon)+'</span><div class="jobmain"><small>'+esc(date)+' • گزارش '+fa(t.id)+'</small><h2>'+esc(t.title)+'</h2><p>'+esc(describe(t,a))+'</p>'+receipt+
    (failed?'<p class="problem">'+esc(j.error)+'</p>':legacy?'<p class="legacy">این گزارش با قالب قبلی ساخته شده است. برای دریافت PDF، آن را با همین تنظیمات دوباره ثبت کنید.</p>':'')+
    '</div><div class="jobbuttons"><b>'+sym(ready?'check_circle':failed?'info':'schedule')+state+'</b>'+
    (ready?'<a class="'+(legacy?'outline':'solid')+'" download href="/api/report-jobs/'+encodeURIComponent(j.id)+'" aria-label="دانلود '+format+' گزارش '+esc(t.title)+'">'+sym('download')+'دانلود '+format+'</a>':'')+
    '<button class="link" data-edit="'+esc(j.id)+'" aria-label="'+edit+' گزارش '+esc(t.title)+'">'+edit+'</button>'+
    (failed?'<button class="outline" data-preset="'+t.id+'">تنظیمات آزموده‌شده</button>':'')+'</div></article>';
 }).join('')||'<div class="empty">'+sym('folder_open')+'<h2>هنوز گزارشی ثبت نکرده‌اید</h2><button class="outline" id="create">انتخاب گزارش</button></div>';
 if(focusedJob){
  const row=Array.from($('jobs').children).find(el=>el.dataset.job===focusedJob);
  row?.querySelector(focus.matches('a')?'a[download]':focus.hasAttribute('data-preset')?'[data-preset]':'[data-edit]')?.focus({preventScroll:true});
 }
}
let revision=0,jobsLoaded=false;
async function refresh(){
 const ticket=++revision;
 clearTimeout(timer);
 if(!jobsLoaded&&!jobs.length)$('jobs').setAttribute('aria-busy','true');
 try{
  const next=await request('/api/report-jobs');
  if(ticket!==revision)return;
  jobsLoaded=true;
  $('jobs').removeAttribute('data-stale');
  if($('notice').textContent.startsWith('اتصال به صف'))$('notice').textContent='';
  const changed=JSON.stringify(jobs)!==JSON.stringify(next);
  jobs=next;
  if(changed||!$('jobs').childElementCount)drawJobs();
  if(jobs.some(j=>['queued','running'].includes(j.status)))timer=setTimeout(refresh,document.hidden?15000:2600);
  else if(page==='queue'){
   const soonest=Math.min(...jobs.map(j=>j.expires).filter(Number.isFinite));
   if(Number.isFinite(soonest))timer=setTimeout(refresh,Math.min(86400000,Math.max(60000,soonest*1000-Date.now()+1000)));
  }
 }catch{
  if(ticket!==revision)return;
  $('jobs').setAttribute('data-stale','');
  if(page==='queue')$('notice').textContent='اتصال به صف قطع شد. چند ثانیهٔ دیگر دوباره بررسی می‌کنیم.';
  timer=setTimeout(refresh,12000);
 }finally{if(ticket===revision)$('jobs').removeAttribute('aria-busy')}
}
function preset(id){
 const t=byId.get(id);
 drafts.set(id,clone(t.preset));
 route('?id='+id+'&step='+(t.items||t.params.length?2:1));
}
function init(){
 $('reviewChoices').onclick=()=>{
   const btn=$('reviewChoices'),open=btn.getAttribute('aria-expanded')!=='true';
   btn.setAttribute('aria-expanded',String(open));
   btn.textContent=open?'بستن خلاصه':'مرور انتخاب‌ها · '+details(r,v).slice(0,2).map(row=>row[1]).join(' · ');
 };
 reports=info.reports;byId=new Map(reports.map(t=>[t.id,t]));items=new Map(cat.items.map(t=>[t.id,t]));
 families=new Map(reports.map(t=>[t.family,t.familyIcon]));
 for(const t of reports){
  t.search=norm([t.family,t.title,t.question,...t.general,...t.special,t.items?'کالا سبد محصول خرید':'',t.kg?'گوشت برنج مصرف کیلوگرم':''].join(' '));
 }
 $('subtitle').textContent=fa(reports.length)+' عنوان در '+fa(families.size)+' دسته، '+fa(info.supported.length)+' گزارش قابل دریافت به‌صورت PDF';
 $('more').onclick=$('choose').onclick=()=>route('');
 $('find').oninput=()=>{$('titleQuery').value=$('find').value;drawCatalog()};
 $('removeCategory').onclick=()=>{selected='';drawCatalog();$('find').focus()};
 $('searchEverywhere').onclick=()=>{selected='';drawCatalog();$('heading').focus()};
 $('quickSearch').onclick=()=>quickSearch($('titleSearch').hidden);
 $('titleQuery').oninput=e=>{$('find').value=e.target.value;drawCatalog()};
 $('titleQuery').onkeydown=e=>{
  if(e.isComposing||!['Escape','Enter'].includes(e.key))return;
  e.preventDefault();quickSearch(false);
  (e.key==='Escape'?$('quickSearch'):$('heading')).focus({preventScroll:true});
 };
 $('available').onchange=drawCatalog;
 $('seeReports').onclick=()=>{filters(false);$('heading').focus({preventScroll:true})};
 $('reportFilters').onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();filters(false,true)}
  else if(compact.matches&&e.key==='Enter'&&e.target===$('find')&&!e.isComposing){e.preventDefault();$('seeReports').click()}
 };
 $('families').onclick=e=>{const b=e.target.closest('button');if(b)chooseFamily(b.dataset.family)};
 $('cards').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  if(b.id==='explain'){$('available').checked=false;drawCatalog();$('cards').querySelectorAll('details').forEach(el=>el.open=true);return}
  if(b.id==='removeQuery'){$('find').value=$('titleQuery').value='';drawCatalog();$('heading').focus();return}
  if(b.id==='reset'){$('find').value=$('titleQuery').value='';$('available').checked=true;chooseFamily('');return}
  lastReport=b.dataset.id;
  route('?id='+lastReport);
 };
 $('previous').onclick=()=>step?move(step-1):route('');
 $('progress').onclick=e=>{const b=e.target.closest('button');if(b&&!b.disabled)move(+b.dataset.step)};
 $('next').onclick=advance;
 $('feedback').onclick=e=>{const key=e.target.dataset.repair;if(key==='alternative'&&alternative){drafts.set(r.id,restore(alternative)[1]);move(step+1)}else if(key==='preset')preset(r.id);else if(key)move(key==='edit'?0:1)};
 $('jobs').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='create')return route('');
  if(b.dataset.preset)return preset(+b.dataset.preset);
  const [t,a]=restore(jobs.find(j=>j.id===b.dataset.edit).query);
  drafts.set(t.id,a);route('?id='+t.id);
 };
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 openPage();if(page!=='queue')refresh();
}
$('familyToggle').onclick=()=>filters($('familyToggle').getAttribute('aria-expanded')!=='true',!!byId);
const actionBar=$('formPage').querySelector('.actions');
new ResizeObserver(()=>{
 document.documentElement.style.setProperty('--report-action-height',actionBar.offsetHeight+'px');
}).observe(actionBar);
compact.addEventListener('change',()=>{quickSearch(false);filters(!compact.matches)});
filters(!compact.matches);
$('library').onclick=()=>route('');
$('downloads').onclick=()=>{highlight='';$('notice').textContent='';route('?downloads')};
window.addEventListener('popstate',openPage);
openPage();
Promise.all([request('/api/report-wizard'),request('/api/catalog'),request('/iran.json').catch(()=>null)]).then(([m,c,g])=>{
 info=m;cat=c;info.geo=g;init();
}).catch(e=>{
 console.error(e);
 $('loading').innerHTML='دریافت فهرست گزارش‌ها ممکن نشد. <button class="outline" id="retryInit">تلاش دوباره</button>';
 $('retryInit').onclick=()=>location.reload();
});
})();
