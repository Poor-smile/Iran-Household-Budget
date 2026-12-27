import {Plot,num,date,point,download,reason,css} from './plot.js';
const $=s=>document.querySelector(s),main=$('main'),root=document.documentElement;
const esc=s=>String(s??'').replace(/[<>"'&]/g,k=>'&#'+k.charCodeAt(0)+';');
const get=(rows,id)=>rows.find(r=>r.id===id);
const option=(id,label,v)=>'<option value="'+esc(id)+'" '+(id===v?'selected':'')+'>'+esc(label)+'</option>';
const status=(node,state,html)=>{node.dataset.state=state;node.setAttribute('aria-busy',String(state==='loading'));node.innerHTML=html};
const icon=id=>'<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><use href="static/report-icons.svg#'+id+'"></use></svg>';
const picture=(id,title)=>'<img class="illustration" src="'+imageURL(id)+'" data-art="'+id+'" alt="'+esc(title)+'">';
const imageURL=id=>'static/'+(p.illustration==='budget'?'budget':'tour')+'-'+id+(root.hasAttribute('data-dark')?'-dark':'')+'.webp';
const aux=[{id:'about',kind:'about',title:'معرفی'},{id:'changelog',kind:'changelog',title:'تاریخچهٔ تغییرات'}];
const symbols={home:'home',explore:'query_stats',about:'auto_stories',changelog:'event_repeat',chart:'show_chart',table:'table_chart',map:'map'};
let active=null,advanced=false;
const media=matchMedia('(prefers-color-scheme: dark)');
let p,page,q,view,notice='',session,plots=[],key,geo,collapsed=matchMedia('(max-width:900px)').matches;
async function api(url,options={}){
  const res=await fetch('api/'+url,options),data=await res.json();
  if(!res.ok)throw Error(data.error||'دریافت اطلاعات ممکن نشد.');
  return data;
}
function theme(){
  const choice=$('#theme').value,dark=choice==='dark'||choice==='system'&&media.matches;
  root.toggleAttribute('data-dark',dark);
  const base=/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:'#086454';
  const rgb=base.slice(1).match(/../g).map(h=>parseInt(h,16));
  const lum=rgb.reduce((l,c,i)=>l+[.2126,.7152,.0722][i]*Math.pow((c/255+.055)/1.055,2.4),0);
  root.style.setProperty('--accent',dark?'color-mix(in srgb,'+base+' 35%,white)':lum>.14?'color-mix(in srgb,'+base+' 35%,black)':base);
  document.querySelectorAll('[data-art]').forEach(img=>img.src=imageURL(img.dataset.art));
  plots.forEach(x=>x.draw());
}
function bounds(metric,regions){
  const limits=[metric,...regions.map(id=>get(p.regions,id))];
  return p.periods.filter(t=>limits.every(a=>(!a.start||t>=a.start)&&(!a.end||t<=a.end)));
}
function normalize(input={}){
  const m=get(p.metrics,input.metric)||get(p.metrics,page.metric)||p.metrics[0];
  const ids=(input.regions||'').split(',').filter(id=>m.regions.includes(id));
  if(!ids.length)ids.push(m.regions[0]);
  if(ids.some(id=>get(p.regions,id).total)||!bounds(m,ids).length)ids.splice(1);
  const times=bounds(m,ids),start=times.includes(input.start)?input.start:times[0];
  return {metric:m.id,regions:[...new Set(ids)].join(','),start,end:times.includes(input.end)&&input.end>=start?input.end:times.at(-1),unit:Object.hasOwn(m.units,input.unit)?input.unit:m.unit};
}
function changeMetric(current,metric){
  const m=get(p.metrics,metric),previous=get(p.metrics,current.metric);
  const oldRange=bounds(previous,current.regions.split(','));
  const next=normalize({metric,regions:current.regions,unit:current.unit});
  if(current.start===oldRange[0]&&current.end===oldRange.at(-1))return next;
  if(current.start>next.end||current.end<next.start){
    notice='این شاخص در دورهٔ قبلی داده ندارد. بازهٔ در دسترس نمایش داده شده است.';
    return next;
  }
  if(current.start>next.start)next.start=current.start;
  if(current.end<next.end)next.end=current.end;
  if(current.start!==next.start||current.end!==next.end)notice='فقط دورهٔ مشترک با شاخص تازه نمایش داده شده است.';
  return next;
}
function scope(r){
  const names=r.series.length>3?num(r.series.length)+' محدوده':r.series.map(s=>s.label).join('، ');
  const first='<bdi dir="ltr">'+esc(date(r.periods[0]))+'</bdi>';
  const last='<bdi dir="ltr">'+esc(date(r.periods.at(-1)))+'</bdi>';
  return esc(names)+' · '+(r.periods.length===1?first:'از '+first+' تا '+last);
}
function url(id,params={},tab='chart'){return '?'+new URLSearchParams({page:id,...params,view:tab})}
function go(changes={},tab=view){
  const next=normalize({...q,...changes});
  if(changes.end&&changes.end<next.start)next.start=next.end=changes.end;
  const focused=document.activeElement,fieldId=focused?.id;
  history.pushState(null,'',url(page.id,next,tab));route();
  if(fieldId)document.getElementById(fieldId)?.focus({preventScroll:true});
  if(focused?.dataset.view)$('[data-view="'+tab+'"]').focus({preventScroll:true});
}
function route(){
  const args=Object.fromEntries(new URLSearchParams(location.search));
  session?.abort();session=new AbortController();plots.forEach(x=>x.dispose());plots=[];
  active=null;page=get(p.pages,args.page)||get(aux,args.page)||p.pages[0];q=normalize(args);
  view=['chart','table',...(p.map?['map']:[])].includes(args.view)?args.view:'chart';
  if(page.kind==='explore'&&Object.keys(q).some(k=>args[k]!==undefined&&args[k]!==q[k])){
    notice='انتخاب پیوند خارج از پوشش این شاخص بود. محدودهٔ قابل نمایش و نشانی را به‌روز کردیم.';
    history.replaceState(null,'',url(page.id,q,view));
  }
  main.classList.toggle('hourly',p.frequency==='hour');
  document.title=page.title+' | '+p.title;
  $('nav').innerHTML=[...p.pages,...aux].map(a=>'<a href="'+esc(url(a.id))+'" '+(a===page?'aria-current="page"':'')+'>'+icon(symbols[a.kind])+esc(a.title)+'</a>').join('');
  if(page.kind==='home')home();
  else if(page.kind==='explore')explore();
  else about(page.kind==='changelog');
}
function loading(node){status(node,'loading','<div class="loading" role="status">دریافت داده‌ها…</div>')}
function fail(node,e){
  if(e.name==='AbortError')return;
  status(node,'error','<p role="alert">'+esc(e.message)+'</p><button>تلاش دوباره</button>');
  node.querySelector('button').onclick=route;
}
async function query(params,signal){return api('query?'+new URLSearchParams(params),{signal})}
function home(){
  const target=p.pages.find(a=>a.kind==='explore'),signal=session.signal;
  const cards=p.cards??(target?p.metrics.map(m=>({page:target.id,label:m.label,metric:m.id})):[]);
  main.innerHTML='<h1>'+esc(p.title)+'</h1><p class="subtitle">'+esc(p.subtitle)+'</p><div class="cards"></div><div class="routes"></div>';
  const routes=$('.routes');
  for(const a of [...p.pages.filter(x=>x.kind!=='home'),...aux]){
    routes.insertAdjacentHTML('beforeend','<a href="'+esc(url(a.id))+'">'+icon(symbols[a.kind])+esc(a.title)+icon('arrow_back')+'</a>');
  }
  if(p.tour?.length){
    const show=document.createElement('button');show.id='learn';
    show.innerHTML=picture(1,'')+'<span>آشنایی در '+num(p.tour.length)+' گام</span>'+icon('arrow_back');
    show.onclick=()=>tour(0);routes.prepend(show);
  }
  if(p.reports?.length){
    const report=document.createElement('button');report.innerHTML=icon('description')+'گزارش‌ها و دریافت فایل'+icon('arrow_back');
    report.onclick=()=>reports();routes.append(report);
  }
  if(!cards.length)status($('.cards'),'empty','<p>'+esc(p.empty||'هنوز کارتی تعریف نشده است.')+'</p>');
  cards.forEach(async card=>{
    const a=document.createElement('a');a.className='card enter';a.href=url(card.page,card.metric?{metric:card.metric}:{});
    a.innerHTML='<strong>'+icon(symbols.explore)+esc(card.label)+icon('arrow_back')+'</strong><section></section>';$('.cards').append(a);
    const section=a.querySelector('section');
    if(!card.metric){status(section,'ready','<p>مشاهدهٔ صفحه</p>');return}
    loading(section);
    try{
      const r=await query(normalize({metric:card.metric}),signal);if(signal.aborted)return;
      const last=r.total.points.at(-1);
      status(section,r.coverage.valid?'ready':'empty','<p>'+esc(r.series[0].label)+' · '+date(r.periods.at(-1))+'</p><bdi class="large">'+esc(point(last,r.metric.digits))+'</bdi> '+esc(r.unit)+'<canvas aria-hidden="true"></canvas>');
      plots.push(new Plot(section.querySelector('canvas'),p,r,true));
    }catch(e){if(!signal.aborted)status(section,'error','<p>بارگیری انجام نشد. برای بررسی وارد صفحه شوید.</p>')}
  });
}
function about(historyPage){
  const logs=p.changelog?.length?p.changelog:[{version:p.version,text:p.subtitle}];
  if(historyPage){
    main.innerHTML='<h1>تاریخچهٔ تغییرات '+esc(p.title)+'</h1><div class="history">'+logs.map(item=>
      '<article class="panel"><h2>'+icon('event_repeat')+' نسخهٔ <bdi dir="ltr">'+esc(date(item.version))+'</bdi></h2><p>'+esc(item.text)+'</p></article>').join('')+'</div>';
    return;
  }
  const first=p.pages.find(a=>a.kind==='explore');
  main.innerHTML='<h1>معرفی '+esc(p.title)+'</h1><div class="intro">'+
    (p.tour||[]).map((step,i)=>'<article class="panel">'+picture(i+1,step.title)+'<h2>'+esc(step.title)+'</h2><p>'+esc(step.text)+'</p></article>').join('')+
    '</div><div class="row"><a class="primary" href="'+esc(url(first.id))+'">'+icon('query_stats')+'ورود به کاوش</a><a href="?page=changelog">'+icon('event_repeat')+'تاریخچهٔ تغییرات</a></div>';
}
function info(){
  const m=active?.metric;
  const meta='<p>منبع داده · '+esc(active?.source||p.source)+'</p><p>تقویم '+(p.calendar==='jalali'?'هجری شمسی':'میلادی')+' · '+esc(p.timezone)+'</p><p>نسخهٔ داده · <bdi>'+esc(p.version)+'</bdi></p>';
  const note=active?'<p>'+scope(active)+' · '+esc(active.unit)+'</p><p>'+esc(m.description)+'</p><p>پوشش '+num(active.coverage.valid)+' از '+num(active.coverage.expected)+' مشاهده</p>':
    '<p>'+esc(p.subtitle)+'</p>'+p.metrics.map(metric=>'<div><strong>'+esc(metric.label)+'</strong><p>'+esc(metric.description)+'</p></div>').join('');
  const statusKey='<p>علامت ستاره یا مثلث کنار یک مقدار یعنی برای تفسیر آن باید محدودیت داده را در نظر بگیرید. مقدار پنهان یا ناموجود صفر نیست.</p>';
  modal(m?m.label:p.title,note+statusKey+meta+(active&&view==='map'?'<p>'+esc(p.mapCredit)+'</p>':'')+'<a href="?page=about">'+icon('auto_stories')+'معرفی داشبورد</a>');
}
const labels={metric:'شاخص',regions:'محدوده',start:'از',end:'تا',unit:'واحد'};
// Bind within a particular panel. Report edits never change exploration.
function bindSummary(container,fields,prefix='',reveal=()=>{}){
  container.querySelectorAll('[data-chip]').forEach(button=>{
    button.onclick=()=>{
      reveal();
      const target=fields.querySelector('#'+prefix+button.dataset.chip);
      const parent=target?.closest('details');if(parent)parent.open=true;
      target?.focus();
    };
  });
}
function field(id,v,label=labels[id],prefix=''){
  const m=get(p.metrics,v.metric),periods=bounds(m,v.regions.split(','));
  const opts=id==='metric'?p.metrics:id==='regions'?p.regions.filter(a=>m.regions.includes(a.id)):id==='unit'?Object.keys(m.units).map(u=>({id:u,label:u})):periods.map(t=>({id:t,label:date(t)}));
  if(id==='regions'&&!prefix)return '<fieldset><legend>'+esc(label)+'</legend><button id="regions">'+esc(areaLabel(v))+'</button></fieldset>';
  return '<label>'+esc(label)+'<select id="'+prefix+id+'" '+(['start','end'].includes(id)?'dir="ltr"':'')+'>'+opts.map(a=>option(a.id,a.label,v[id])).join('')+'</select></label>';
}
function areaLabel(v){const ids=v.regions.split(',');return ids.length>2?num(ids.length)+' محدوده':ids.map(id=>get(p.regions,id).label).join('، ')}
function explore(){
  const m=get(p.metrics,q.metric),signal=session.signal;
  const desc={metric:m.label,regions:areaLabel(q),start:'از \u2066'+date(q.start)+'\u2069',end:'تا \u2066'+date(q.end)+'\u2069',unit:q.unit};
  const tabs={chart:'نمودار',table:'جدول',...(p.map?{map:'نقشه'}:{})};
  main.innerHTML='<div class="row"><h1 class="grow">'+esc(page.title)+'</h1><div class="tabs">'+Object.entries(tabs).map(([v,t])=>'<button data-view="'+v+'" aria-pressed="'+(v===view)+'">'+icon(symbols[v])+t+'</button>').join('')+'</div></div>'+
  '<div class="row chips"><button id="toggle" aria-controls="filters" aria-expanded="'+!collapsed+'">'+icon('filter_alt')+(collapsed?'فیلترها':'بستن فیلترها')+'</button>'+Object.keys(desc).filter(id=>id!=='unit'||q.unit!==m.unit).map(id=>'<button data-chip="'+id+'">'+esc(desc[id])+'</button>').join('')+'</div>'+
  '<div class="layout '+(collapsed?'fold':'')+'"><aside id="filters" class="panel" '+(collapsed?'hidden':'')+'><div class="fields"><div data-tier="1">'+field('metric',q)+'</div><div data-tier="2">'+field('regions',q)+'</div><div class="pair" data-tier="2">'+field('start',q)+field('end',q)+'</div><details id="more" '+(advanced?'open':'')+' data-tier="3"><summary>'+icon('tune')+' تنظیمات بیشتر</summary>'+field('unit',q)+'</details></div><button id="reset">'+icon('refresh')+'بازنشانی</button></aside><article id="result" class="panel"></article></div>';
  for(const id in labels)$('#'+id).onchange=e=>go(id==='metric'?changeMetric(q,e.target.value):{[id]:e.target.value});
  $('#more').ontoggle=e=>{if(e.target.isConnected)advanced=e.target.open};
  $('#toggle').onclick=()=>{collapsed=!collapsed;$('#filters').hidden=collapsed;$('.layout').classList.toggle('fold',collapsed);$('#toggle').innerHTML=icon('filter_alt')+(collapsed?'فیلترها':'بستن فیلترها');$('#toggle').setAttribute('aria-expanded',String(!collapsed))};
  bindSummary($('.chips'),$('#filters'),'',()=>{if(collapsed)$('#toggle').click()});
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>go({},b.dataset.view));
  $('#reset').onclick=()=>{advanced=false;go(normalize(),'chart')};
  $('#regions').onclick=()=>picker(q,v=>go(v));
  const node=$('#result');loading(node);
  query(q,signal).then(r=>{if(!signal.aborted)render(node,r,signal)}).catch(e=>fail(node,e));
}
function render(node,r,signal){
  active=r;
  const m=r.metric,last=r.total.points.at(-1),c=r.coverage;
  const warn=r.series.some(s=>s.points.some(a=>a.status==='qualified'));
  status(node,c.valid?'ready':'empty','<div class="row"><h2 class="grow">'+esc(m.label)+' · <bdi>'+esc(r.unit)+'</bdi></h2><button id="csv">'+icon('download')+'جدول CSV</button>'+(view==='chart'?'<button id="png">'+icon('download')+'تصویر PNG</button>':'')+'</div>'+
    (notice?'<p role="status" class="warn">'+esc(notice)+'</p>':'')+'<p>'+scope(r)+'</p><div class="row"><span>'+(r.series.length>1?r.total.label+' · ':'')+'پایان دوره · <bdi dir="ltr">'+date(r.periods.at(-1))+'</bdi></span><bdi class="large">'+esc(point(last,m.digits))+'</bdi> <bdi>'+esc(r.unit)+'</bdi></div>'+
    '<section class="enter" id="visual"></section>'+(warn?'<small class="warn">'+(r.periods.length===1||view!=='chart'?'* ':'▲ / * ')+(p.warnBelow?'نمونهٔ بعضی محدوده‌ها کمتر از '+num(p.warnBelow)+' است. مقایسه را با احتیاط بخوانید.':'بعضی مقادیر مشروط‌اند. در جدول با ستاره مشخص شده‌اند.')+'</small>':''));
  notice='';$('#csv').onclick=()=>csv(r);const v=$('#visual');if(c.valid===0&&view==='chart'){status(v,'empty','<p role="status">برای این انتخاب هیچ مقدار قابل نمایش وجود ندارد. دلیل هر مورد را در جدول ببینید.</p>');$('#png').disabled=true;return}
  if(view==='table')table(v,r);
  if(view==='map')map(v,r,signal);
  if(view==='chart'){
    const lines=r.series.length>5?[r.total]:r.series;
    v.innerHTML='<figure><figcaption>'+lines.map((s,i)=>r.periods.length===1?esc(s.label):'<span>'+esc(s.label)+' ('+['پیوسته','خط‌چین','نقطه‌چین','خط و نقطه','خط بلند'][i]+')</span>').join(' · ')+'</figcaption><canvas tabindex="0" role="img" aria-label="'+esc(m.label+' '+r.unit+' '+r.scope+(r.periods.length===1?'':'، با کلیدهای جهت‌نما حرکت کنید.'))+'"></canvas><output></output></figure>';
    const plot=new Plot(v.querySelector('canvas'),p,r);plots.push(plot);$('#png').onclick=()=>plot.png();
  }
}
function table(node,r){
  node.innerHTML='<div class="scroll" tabindex="0"><table><caption>'+esc(r.metric.label+' · '+r.unit)+'</caption><thead><tr><th>زمان</th>'+(r.series.length>1?[r.total,...r.series]:r.series).map(s=>'<th>'+esc(s.label)+'</th>').join('')+'</tr></thead><tbody>'+r.periods.map((t,i)=>'<tr><th scope="row"><bdi dir="ltr">'+date(t)+'</bdi></th>'+(r.series.length>1?[r.total,...r.series]:r.series).map(s=>'<td><bdi>'+esc(point(s.points[i],r.metric.digits))+'</bdi></td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function csv(r){
  const rows=[['project','version','metric','scope','region','period','value','unit','status','source','calendar','timezone']];
  for(const s of r.series.length>1?[r.total,...r.series]:r.series)r.periods.forEach((t,i)=>rows.push([p.title,p.version,r.metric.label,r.scope,s.label,t,s.points[i].value,r.unit,s.points[i].status,r.source,p.calendar,p.timezone]));
  const quote=x=>'"'+(typeof x==='string'&&/^[=+@\-]/.test(x)?"'":'')+String(x??'').replaceAll('"','""')+'"';
  download(new Blob(['\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv'}),p.id+'-'+q.metric+'.csv');
}
async function init(){
  p=await api('config');key='dashkit:'+p.id+':';$('#brand').innerHTML=icon(p.mark==='bolt'?'bolt':p.mark==='home'?'house':'bar_chart')+esc(p.title);
  $('#info').innerHTML=icon('info');$('#info').onclick=info;
  $('#close').innerHTML=icon('close');
  $('#help').innerHTML=icon('auto_stories');
  $('#report').innerHTML=icon('description')+'ساخت گزارش';
  $('#theme').value=localStorage.getItem(key+'theme')||'system';theme();
  $('#theme').onchange=()=>{localStorage.setItem(key+'theme',$('#theme').value);theme()};
  media.onchange=theme;window.onpopstate=route;
  $('#close').onclick=()=>$('dialog').close();
  $('#help').hidden=!p.tour?.length;$('#help').onclick=()=>tour(0);
  $('#report').hidden=!p.reports?.length;$('#report').onclick=()=>reports();
  route();document.fonts.ready.then(()=>plots.forEach(x=>x.draw()));
}
init().catch(e=>{fail(main,e);main.querySelector('button').onclick=()=>location.reload()});

function modal(title,content){
  $('#modal-title').textContent=title;
  $('#modal').innerHTML=content;
  if(!$('dialog').open)$('dialog').showModal();
}
function tour(i){
  const step=p.tour[i],last=i===p.tour.length-1;
  modal(p.title,'<div class="slide enter"><div><small>گام '+num(i+1)+' از '+num(p.tour.length)+'</small><h2>'+esc(step.title)+'</h2><p>'+esc(step.text)+'</p></div>'+picture(i+1,step.title)+'</div><div class="row"><button id="prev" '+(!i?'disabled':'')+'>قبلی</button><button id="next" class="primary">'+(last?'پایان':'بعدی')+'</button></div>');
  $('#prev').onclick=()=>tour(i-1);$('#next').onclick=()=>last?$('dialog').close():tour(i+1);
  $('#next').focus();
}
function picker(params,apply,cancel=()=>$('dialog').close()){
  const m=get(p.metrics,params.metric),regions=p.regions.filter(s=>m.regions.includes(s.id));
  const groups=[...new Set(regions.map(a=>a.group))],selected=new Set(params.regions.split(','));
  modal('انتخاب محدوده','<input id="find" type="search" aria-label="جست‌وجوی محدوده" placeholder="جست‌وجو"><div class="row"><button id="all">همه</button><button id="none">پاک کردن</button></div><div class="options"></div><small role="status" id="feedback"></small><div class="row"><button class="primary" id="apply">اعمال</button><button id="cancel">انصراف</button></div>');
  const visible=s=>[s.label,s.group].join(' ').includes($('#find').value.trim());
  function feedback(){
    const valid=selected.size&&bounds(m,[...selected]).length;
    $('#feedback').textContent=valid?num(selected.size)+' مورد انتخاب شد':selected.size?'دورهٔ مشترکی وجود ندارد.':'یک مورد را انتخاب کنید.';
    $('#apply').disabled=!valid;
  }
  function show(){
    $('.options').innerHTML=groups.map(group=>{
      const list=regions.filter(a=>a.group===group&&visible(a));
      if(!list.length)return '';
      return '<details open><summary>'+esc(group||'همهٔ محدوده‌ها')+'</summary>'+list.map(a=>'<label><input type="checkbox" value="'+esc(a.id)+'" '+(selected.has(a.id)?'checked':'')+'>'+esc(a.label)+'</label>').join('')+'</details>';
    }).join('')||'<p>موردی پیدا نشد.</p>';feedback();
  }
  $('#find').oninput=show; $('#find').focus();
  $('.options').onchange=e=>{
    const a=get(regions,e.target.value);
    if(e.target.checked){
      if(a.total)selected.clear();
      else regions.filter(x=>x.total).forEach(x=>selected.delete(x.id));
      selected.add(a.id);
    }else selected.delete(a.id);
    document.querySelectorAll('.options input').forEach(x=>x.checked=selected.has(x.value));feedback();
  };
  $('#all').onclick=()=>{selected.clear();regions.filter(x=>visible(x)&&!x.total).forEach(a=>selected.add(a.id));show()};
  $('#none').onclick=()=>{selected.clear();show()};
  $('#cancel').onclick=cancel;
  $('#apply').onclick=()=>{const v=normalize({...params,regions:[...selected].join(',')});$('dialog').close();apply(v)};
  show();
}
function reports(params=q,report=p.reports[0]){
  modal('ساخت گزارش','<label>گزارش<select id="type">'+p.reports.map(a=>option(a.id,a.label,report.id)).join('')+'</select></label><div class="row chips" id="selection"></div><div class="fields" id="spec"></div><p id="issue" role="status"></p><button id="submit" class="primary">'+icon('description')+'درخواست PDF</button><h2>گزارش‌های من</h2><section id="jobs"></section>');
  $('#type').onchange=e=>reports(params,get(p.reports,e.target.value));
  const update=()=>{
    const previous=$('#r-more')?.open;
    $('#spec').innerHTML=report.fields.map(f=>{
      const control=f.id==='regions'?'<fieldset><legend>'+esc(f.label)+'</legend><button id="r-regions">'+esc(areaLabel(params))+'</button></fieldset>':field(f.id,params,f.label,'r-');
      if(f.id==='unit')return '<details id="r-more" data-tier="3" '+(previous?'open':'')+'><summary>'+icon('tune')+' تنظیمات بیشتر</summary>'+control+'</details>';
      return '<div data-tier="'+(f.id==='metric'?1:2)+'">'+control+'</div>';
    }).join('');
    const selected={metric:get(p.metrics,params.metric).label,regions:areaLabel(params),unit:params.unit,start:date(params.start),end:date(params.end)};
    $('#selection').innerHTML=report.fields.filter(f=>f.id!=='unit'||params.unit!==get(p.metrics,params.metric).unit).map(f=>'<button data-chip="'+f.id+'">'+esc(f.label+' · '+selected[f.id])+'</button>').join('');
    bindSummary($('#selection'),$('#spec'),'r-');
    for(const f of report.fields){
      const el=$('#r-'+f.id);
      if(f.id==='regions'){el.onclick=()=>picker(params,v=>reports(v,report),()=>reports(params,report));continue}
      el.onchange=()=>{
        params=f.id==='metric'?changeMetric(params,el.value):normalize({...params,[f.id]:el.value});$('#issue').textContent=notice;notice='';
        if(f.id==='end'&&el.value<params.start)params.start=params.end=el.value;
        update();$('#r-'+f.id).focus();
      };
    }
  };update();
  $('#submit').onclick=async()=>{
    const b=$('#submit'),feedback=$('#issue');b.disabled=true;feedback.textContent='ارسال درخواست…';
    try{
      const payload=Object.fromEntries(report.fields.map(f=>[f.id,params[f.id]]));
      await api('jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({report:report.id,params:payload})});
      feedback.textContent='درخواست ثبت شد.';jobs($('#jobs'));
    }catch(e){feedback.textContent=e.message}finally{b.disabled=false}
  };
  jobs($('#jobs'));
}
let clock;
async function jobs(node){
  if(!node||!node.isConnected||!$('dialog').open)return;
  clearTimeout(clock);
  try{
    const rows=await api('jobs');
    if(!node.isConnected||!$('dialog').open)return;
    const names={queued:'در صف',running:'در حال ساخت',failed:'ساخت ناموفق',error:'ساخت ناموفق',ready:'آماده'};
    status(node,rows.length?'ready':'empty',rows.map((r,i)=>'<div class="row"><span class="grow">گزارش '+num(rows.length-i)+' · '+esc(names[r.status]||r.status)+'</span>'+(r.status==='ready'?'<a download href="api/jobs/'+encodeURIComponent(r.id)+'">دریافت PDF</a>':'')+'</div>').join('')||'<p>هنوز گزارشی نساخته‌اید.</p>');
    if(rows.some(a=>['queued','running'].includes(a.status)))clock=setTimeout(()=>jobs(node),1400);
  }catch(e){status(node,'error','<p role="alert">'+esc(e.message)+'</p>')}
}

async function map(node,r,signal){
  loading(node);
  try{
    geo??=await api('map',{signal});if(signal.aborted)return;
    const series=r.series,selected=series.map(a=>a.id),d=r.metric.digits;
    const features=geo.features.map(f=>{
      const id=String(f.properties.code),g=f.geometry;
      return {id,label:get(p.regions,id)?.label||f.properties.name||id,rings:g.type==='MultiPolygon'?g.coordinates.flat():g.coordinates};
    });
    const [x0,y0,x1,y1]=features.reduce((box,f)=>{
      for(const ring of f.rings)for(const [x,y] of ring){box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y)}
      return box;
    },[Infinity,Infinity,-Infinity,-Infinity]);
    const pts=series.map(s=>s.points.at(-1)),values=pts.map(a=>a.value).filter(Number.isFinite);
    const fixed=p.mapRanges?.[r.metric.id]?.[r.unit];
    const [lo,hi]=fixed||[Math.min(...values),Math.max(...values)];
    const color=v=>v==null?'url(#gap)':'color-mix(in srgb,var(--accent) '+(hi===lo?85:15+Math.min(1,Math.max(0,(v-lo)/(hi-lo)))*85)+'%, var(--surface))';
    const decision=globalThis.DashkitCharts.select({periods:[r.periods.at(-1)],values,unit:r.unit,goal:'map',geometry:features,seriesCount:series.length});
    node.dataset.chart=decision.type;
    if(decision.type==='table'){table(node,r);node.dataset.state='empty';node.setAttribute('aria-busy','false');return}
    const paths=features.map(f=>{
      const pt=pts[selected.indexOf(f.id)];
      const path=f.rings.map(ring=>'M'+ring.map(([x,y])=>Number(x)+' '+(-Number(y))).join('L')+'Z').join('');
      return '<path d="'+path+'" data-id="'+esc(f.id)+'" fill="'+(pt?color(pt.value):'var(--line)')+'" stroke="var(--surface)" stroke-width=".04" fill-rule="evenodd"><title>'+esc(f.label+' · '+(pt?point(pt,d):'خارج از انتخاب'))+'</title></path>';
    }).join('');
    status(node,values.length?'ready':'empty','<div class="row"><label class="grow">محدوده روی نقشه<select id="choose">'+series.map(a=>option(a.id,a.label,selected[0])).join('')+'</select></label><button id="whole">همهٔ محدوده‌ها</button></div><output id="readout"></output><svg class="map" role="img" aria-label="'+esc(r.metric.label+' '+r.unit+' '+r.periods.at(-1))+'" viewBox="'+[x0,-y1,x1-x0,y1-y0].join(' ')+'"><defs><pattern id="gap" width=".18" height=".18" patternUnits="userSpaceOnUse"><path d="M0 .18L.18 0" stroke="var(--muted)" stroke-width=".03"/></pattern></defs>'+paths+'</svg><div class="row">'+(values.length?'<bdi>'+num(lo,d)+'</bdi><span class="scale"></span><bdi>'+num(hi,d)+'</bdi> '+esc(r.unit):'')+'<small>خاکستری خارج از انتخاب · هاشور بدون مقدار</small></div><small>'+esc(p.mapCredit)+'</small>');
    const select=id=>{
      const s=get(series,id);if(!s)return;
      $('#choose').value=id;$('#readout').textContent=s.label+' · '+point(s.points.at(-1),d)+' '+r.unit;
      node.querySelectorAll('path[data-id]').forEach(a=>a.classList.toggle('picked',a.dataset.id===id));
    };
    $('#choose').onchange=e=>select(e.target.value);
    $('.map').onclick=e=>select(e.target.dataset.id);
    $('#whole').onclick=()=>go({regions:r.metric.regions.filter(id=>!get(p.regions,id).total).join(',')});
    select(selected[0]);
  }catch(e){if(!signal.aborted)fail(node,e)}
}
