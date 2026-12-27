// The wizard shell owns persistence and navigation. These controls edit its draft in place.
window.WizardControls=(()=>{
 'use strict';
 const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
 const en=x=>String(x).replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16)).replace(/٫/g,'.').replace(/[٬,]/g,'').replace(/−/g,'-');
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const normalize=s=>en(s).toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f]/g,'').replace(/[\s\u200c]+/g,' ').trim();
 const list=n=>Array.from({length:n},(_,i)=>i+1);
 const patterns=[107,108,109,110,139];
 const areaNames={Urban:'شهری',Rural:'روستایی'};
 const basisNames={household:'هر خانوار',person:'هر نفر'};
 const months='فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ');
 const numbers={
  threshold:[[53,116],'آستانهٔ سهم از هزینه (درصد)',0,100,10],
  shock:[[132],'تغییر فرضی قیمت (درصد)',-100,10000,10],
  payment:[[131,134],'مبلغ هر پرداخت (تومان)',1,100000000000,300000,true],
  rounds:[[134],'تعداد نوبت‌های پرداخت در سال',1,365,12,true]
 };
 const numericFields=id=>Object.entries(numbers).filter(([,v])=>v[0].includes(id));
 const minYears=r=>Math.max(1,r.minYears||1);
 const hasMonth=r=>[71,72,73,74].includes(r.id);
 const maxYear=r=>r.last??Infinity;
 const firstMonth=(r,v)=>r.id===71&&v.years[0]===1390?2:r.id===73&&v.years[0]===1391?12:1;
 const configs=new WeakMap(),mapCache=new WeakMap();
 let lastConfig,picker,onPicked;
 const checkGroup=(r,k,ids,values,config)=>{
  const label=r.items===2?(k==='items'?'سبد اول':'سبد دوم'):'سبد';
  if(!ids?.length)return 'برای '+label+' دست‌کم یک قلم انتخاب کنید.';
  if(r.id===114&&ids.length<2)return 'برای بررسی جبران مخارج، دست‌کم دو قلم متفاوت انتخاب کنید.';
  if(ids.length>6)return 'برای '+label+' حداکثر شش قلم نگه دارید.';
  if(new Set(ids).size<ids.length)return 'قلم تکراری را از '+label+' بردارید.';
  if(r.items===2&&ids.some(id=>values[k==='items'?'items2':'items']?.includes(id)))return 'قلم مشترک دو سبد را از یکی از آن‌ها بردارید.';
  if(!config)return '';
  for(const id of ids){
   const item=config.byId.get(id);
   if(item?.kind!=='item')return 'از بخش کالاها و خدمات، ریزقلم انتخاب کنید. جمع کل یا گروه قابل استفاده نیست.';
   if(r.kg&&item.unit!=='kg')return 'برای این گزارش «'+item.label+'» را با یک قلم کیلویی عوض کنید.';
   if(!coversPeriod(item,r,values))return '«'+item.label+'» همهٔ سال‌های گزارش را پوشش نمی‌دهد. قلم یا بازه را تغییر دهید.';
  }
  if(r.id===137){
   const prefixes=new Set(ids.map(id=>id.slice(0,-1)));
   if(!config.cat.items.some(item=>item.kind==='item'&&item.unit==='kg'&&prefixes.has(item.id.slice(0,-1))&&!ids.includes(item.id)))
    return 'در مقایسه با خانوادهٔ کامل، دست‌کم یک قلم از همان خانواده باید بیرون سبد باشد. بخشی از یک خانواده مثل برنج را انتخاب کنید.';
  }
  return '';
 };
 function error(r,v,step){
  const cfg=configs.get(v)||lastConfig;
  if(step==='general'){
   const ys=v.years||[],fixed=cfg?.info.single?.[r.id];
   if(fixed&&(ys.length!==1||ys[0]!==fixed))return 'این گزارش فقط برای '+fa(fixed)+' در دسترس است.';
   if(!fixed&&ys.some(y=>y<(r.first??0)||y>maxYear(r)))return 'سال‌ها را در دامنهٔ پوشش این گزارش انتخاب کنید.';
   if(!fixed&&(ys.length<minYears(r)||ys.some((y,i)=>i>0&&y!==ys[i-1]+1)))
    return 'دست‌کم '+fa(minYears(r))+' سال پیاپی انتخاب کنید.';
   if(r.money&&(!r.current&&!Number(v.price)||Number(v.price)&&cfg&&!cfg.cat.years.includes(+v.price)))return 'یک سال معتبر برای قیمت ثابت انتخاب کنید.';
   if(r.geo==='one'&&v.provinces?.length!==1)return 'یک استان انتخاب کنید.';
   if(r.id===82&&(!v.provinces?.length||v.provinces.length>=31))return 'برای مقایسه با بقیهٔ کشور، بین یک تا سی استان انتخاب کنید.';
   if(r.id===84&&v.provinces?.length===1)return 'یک استان دیگر یا کل کشور را انتخاب کنید تا رتبه‌ها قابل مقایسه باشند.';
   if(r.areas==='one'&&v.areas?.length!==1)return 'یکی از دو محدودهٔ شهری یا روستایی را انتخاب کنید.';
   if(r.deciles==='one'&&v.deciles?.length!==1)return 'یک دهک را انتخاب کنید.';
   return '';
  }
  if(r.items){
   const e=checkGroup(r,'items',v.items,v,cfg)||(r.items===2&&checkGroup(r,'items2',v.items2,v,cfg));
   if(e)return e;
  }
  if(hasMonth(r)&&!months[+v.month-1])return 'ماه مرجع را انتخاب کنید.';
  if(hasMonth(r)&&v.month<firstMonth(r,v))return 'ماه مرجع را از '+months[firstMonth(r,v)-1]+' به بعد انتخاب کنید.';
  if(r.id===141&&cfg&&!cfg.info.groups?.[+v.group])return 'گروه شاخص قیمت را انتخاب کنید.';
  if(patterns.includes(r.id)&&(!/^[*+0-]{6}$/.test(v.pattern)||v.pattern==='******'))return 'برای دست‌کم یک شاخص، افزایش، کاهش یا ثبات را انتخاب کنید.';
  for(const [key,[,label,lo,hi,,integer]] of numericFields(r.id)){
   const raw=v[key],n=Number(raw);
   if(raw==null||raw===''||!Number.isFinite(n)||n<lo||n>hi||integer&&!Number.isInteger(n))
    return 'برای «'+label+'» عدد'+(integer?' صحیح':'')+' بین '+fa(lo.toLocaleString('en-US'))+' و '+fa(hi.toLocaleString('en-US'))+' وارد کنید.';
  }
  return '';
 }
 const btn=(title,attr='')=>'<button type="button" '+attr+'>'+title+'</button>';
 const grouped=(title,body,hint='')=>'<fieldset><legend>'+esc(title)+'</legend>'+body+(hint?'<p data-info class="wc-help">'+hint+'</p>':'')+'</fieldset>';
 const select=(k,label,pairs,value)=>'<label class="wc-field"><span>'+esc(label)+'</span><select data-field="'+k+'">'+
  pairs.map(([key,name])=>'<option value="'+esc(key)+'"'+(String(key)===String(value)?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
 const segments=(k,title,pairs,value)=>'<div class="wc-field"><span>'+esc(title)+'</span><div class="filter-segments" role="group" aria-label="'+esc(title)+'">'+
  pairs.map(([key,name])=>btn(esc(name),'data-choice="'+k+'" data-value="'+esc(key)+'" aria-pressed="'+(value===key)+'"')).join('')+'</div></div>';
 const toggle=(group,key,title)=>btn(esc(title),'data-set="'+group+'" data-value="'+esc(key)+'" aria-pressed="false"');
 function mapMarkup(geo){
  if(!geo?.features?.length)return '';
  if(mapCache.has(geo))return mapCache.get(geo);
  const anchors=[
   [141,136],[142,71],[200,86],[79,51],[60,79],[88,134],[127,190],[214,260],
   [280,225],[321,107],[187,154],[351,284],[92,104],[122,115],[161,184],[110,150],
   [94,164],[162,209],[168,252],[116,82],[240,108],[236,183],[234,300],[176,107],
   [114,48],[167,122],[143,94],[242,69],[275,62],[315,167],[161,96]];
  const breaks={3:['آذربایجان','شرقی'],4:['آذربایجان','غربی'],9:['خراسان','رضوی'],11:['سیستان و','بلوچستان'],
   14:['چهارمحال','و بختیاری'],17:['کهگیلویه','و بویراحمد'],28:['خراسان','شمالی'],29:['خراسان','جنوبی']};
  const xy=([x,y])=>((x-53.7)*Math.cos(32.4*Math.PI/180)*22+215).toFixed(1)+','+((32.4-y)*22+175).toFixed(1);
  let paths='',labels='';
  for(const f of geo.features){
   const {code,name}=f.properties;
   if(!anchors[code])continue;
   const [x,y]=anchors[code],size=[14,17,30,26,4].includes(+code)?5.8:[0,1,5,13,16,19,23,24,25,27].includes(+code)?6.9:8.5;
   const lines=breaks[code]||[name],g=f.geometry,ps=g.type==='Polygon'?[g.coordinates]:g.coordinates;
   const d=ps.flatMap(p=>p.map(line=>'M'+line.map(xy).join('L')+'Z')).join('');
   paths+='<path data-set="provinces" data-value="'+esc(code)+'" d="'+d+'" fill-rule="evenodd"><title>'+esc(name)+'</title></path>';
   labels+='<text data-name="'+esc(code)+'" font-size="'+size+'">'+lines.map((s,i)=>'<tspan x="'+x+'" y="'+(y+size*(.32+i-(lines.length-1)/2))+'">'+esc(s)+'</tspan>').join('')+'</text>';
  }
  // The alphabetic button list is the equivalent keyboard and screen-reader control.
  const svg='<div class="wc-map"><svg aria-hidden="true" focusable="false" viewBox="29 6 372 342">'+paths+labels+'</svg>'+
   '<small data-info><a target="_blank" rel="noopener" href="/map-source.txt">مرزها</a> © <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">مشارکت‌کنندگان OpenStreetMap</a></small></div>';
  mapCache.set(geo,svg);return svg;
 }
 function prepare(r,v,cfg){
  const {cat,info,ys}=cfg;
  const fixed=info.single?.[r.id];
  v.years=fixed?[+fixed]:ys.filter(y=>v.years?.includes(y));
  if(!fixed&&(v.years.length<minYears(r)||v.years.some((y,i)=>i>0&&y!==v.years[i-1]+1))){
   const end=Math.max(minYears(r)-1,v.years.length?ys.indexOf(v.years.at(-1)):ys.length-1);
   v.years=ys.slice(Math.max(0,end-Math.max(minYears(r),v.years.length)+1),end+1);
  }
  if(!cat.years.includes(+v.price)&&!(r.current&&r.money&&v.price===0))v.price=cat.years.at(-1);
  if(r.basis==='both')v.basis=v.basis==='person'?'person':'household';
  else if(r.basis==='person'||r.basis==='household')v.basis=r.basis;
  for(const [key,mode,fallback] of [['areas',r.areas,'Urban'],['provinces',r.geo,15],['deciles',r.deciles,1]]){
   const choices=key==='areas'?Object.keys(areaNames):key==='provinces'?cat.provinces.map(p=>p.id):list(10);
   const a=[...new Set((v[key]||[]).filter(k=>choices.includes(k)))];
   v[key]=mode==='one'?[a[0]??fallback]:mode==='multi'&&a.length!==choices.length?a:[];
  }
  for(const k of ['items','items2'])v[k]??=[];
  if(hasMonth(r)&&(!months[v.month-1]||v.month<firstMonth(r,v)))v.month=12;
  if(r.id===141)v.group??=0;
  if(patterns.includes(r.id))v.pattern??='***-**';
  for(const [k,[,,,,value]] of numericFields(r.id))v[k]??=value;
 }
 function general(r,v,cfg){
  const {cat,info,ys}=cfg,min=minYears(r);
  const fixed=info.single?.[r.id]||ys.length===1;
  const years=ys.map(y=>[y,fa(y)]);
  const priceOptions=[...cat.years].reverse().map(y=>[y,fa(y)]);
  const switcher='<div class="wc-field"><span>مبنای قیمت</span><div class="wc-switch" role="group" aria-label="مبنای قیمت">'+
    btn('جاری','data-price="current"')+btn('ثابت','data-price="fixed"')+'</div></div>';
  let html='<div class="wc-grid">'+(fixed?'<div class="wc-field"><span>سال گزارش</span><strong>'+fa(v.years[0])+'</strong></div>':
    select('start','سال آغاز',years.slice(0,years.length-min+1),v.years[0])+select('end','سال پایان',years.slice(min-1),v.years.at(-1)))+
    (r.money?(r.current?switcher:'')+select('price','سال قیمت ثابت',priceOptions,v.price||cat.years.at(-1)):'')+
    (r.basis==='both'?segments('basis','مقیاس گزارش',Object.entries(basisNames),v.basis):'')+'</div>';
  const hints=[fixed?'فقط برای همین سال داده داریم.':'بازهٔ مجاز '+fa(ys[0])+' تا '+fa(ys.at(-1))+'، حداقل '+fa(min)+' سال پیاپی.',
    basisNames[r.basis]?'مقیاس گزارش برای '+basisNames[r.basis]+' است.':'',
    r.money&&!r.current?'مبالغ به قیمت ثابت گزارش می‌شوند.':''];
  html+='<p data-info class="wc-help">'+hints.filter(Boolean).join(' ')+'</p>';
  if(!fixed)html+='<div class="wc-line wc-years">'+[5,10].filter(n=>n>=min&&n<ys.length).map(n=>btn(fa(n)+' سال آخر','data-period="'+n+'"')).join('')+
   btn('کل بازه','data-period="'+ys.length+'"')+'<span role="status" data-years></span></div>';
  const area=r.areas==='multi'||r.areas==='one',d=r.deciles==='one'||r.deciles==='multi';
  if(area)html+=grouped('محل سکونت','<div class="wc-line">'+(r.areas==='multi'?toggle('areas','','شهر و روستا'):'')+
   Object.entries(areaNames).map(([k,t])=>toggle('areas',k,t)).join('')+'</div>');
  else if(r.areas==='all')html+='<p data-info class="wc-help">این گزارش شهر و روستا را با هم بررسی می‌کند.</p>';
  if(d)html+=grouped(r.deciles==='one'?'یک دهک هزینه':'دهک‌های هزینه','<div class="wc-line wc-deciles">'+
    (r.deciles==='multi'?toggle('deciles','','همهٔ دهک‌ها'):'')+
    list(10).map(i=>toggle('deciles',i,fa(i))).join('')+'</div>',
    (r.id===95?'یک دهک با هر دو مرز استانی و کشوری مقایسه می‌شود.':'دهک‌های هزینهٔ خالص در سطح کشور، جداگانه برای شهر و روستا تعیین می‌شوند.')+
    (r.id===99?' در حالت همهٔ دهک‌ها، سه دهک پایین با کل مقایسه می‌شوند.':''));
  else if(r.deciles==='all')html+='<p data-info class="wc-help">همهٔ دهک‌های هزینه در گزارش حضور دارند.</p>';
  if(r.geo==='one'||r.geo==='multi'){
   const svg=mapMarkup(info.geo||info.geoJSON);
   html+=grouped(r.geo==='one'?'یک استان':r.id===82?'استان‌های منطقهٔ اول':'محدودهٔ جغرافیایی',
    '<div class="wc-line wc-geoh">'+(r.geo==='multi'?toggle('provinces','',r.id===82?'پاک کردن انتخاب‌ها':'کل کشور'):'')+
    '<span data-count role="status"></span></div>'+
    (r.id===82?'<p data-info class="wc-help">استان‌های انتخابی با بقیهٔ کشور مقایسه می‌شوند. دست‌کم یک استان را در هر طرف نگه دارید.</p>':'')+
    '<div class="wc-geo'+(svg?'':' wc-list-only')+'">'+svg+
    '<div class="wc-regions"><input type="search" autocomplete="off" placeholder="جست‌وجوی استان" aria-label="جست‌وجوی استان" data-search>'+
    '<div class="wc-provinces">'+[...cat.provinces].sort((a,b)=>a.label.localeCompare(b.label,'fa')).map(({id,label})=>toggle('provinces',id,label)).join('')+'</div>'+
    '<p class="wc-help" hidden data-empty>استانی با این نام پیدا نشد.</p></div></div>');
  }else if(r.geo==='all')html+='<p data-info class="wc-help">دامنهٔ جغرافیایی این گزارش کل کشور است.</p>';
  return html;
 }
 function special(r,v,cfg){
  let html='';
  if(r.items){
   const desc='در هر سبد '+(r.id===114?'دو':'یک')+' تا شش '+(r.kg?'قلم کیلویی':'قلم کالا یا خدمت')+' انتخاب کنید.'+(r.items===2?' دو سبد نباید قلم مشترک داشته باشند.':'');
   html+='<p data-info class="wc-help">'+desc+(r.id===137?' دست‌کم یک قلم از همان خانواده بیرون از سبد بماند.':'')+'</p><div class="wc-baskets">'+list(r.items).map(i=>{
    const k=i===1?'items':'items2',title=r.id===33?(i===1?'سبد اول، مخارج ضروری':'سبد دوم، مخارج انتخابی'):r.items===1?'اقلام گزارش':i===1?'سبد اول':'سبد دوم';
    return grouped(title,'<div class="wc-line">'+btn('انتخاب از دسته‌ها','class="wc-pick" data-open="'+k+'" aria-haspopup="dialog" aria-controls="categoryDialog" aria-label="انتخاب از دسته‌ها برای '+title+'"')+
     btn('پاک کردن','data-clear="'+k+'" aria-label="پاک کردن '+title+'"')+'</div><div class="wc-chips" data-list="'+k+'"></div>');
   }).join('')+'</div>';
  }
  let f='';
  if(hasMonth(r))f=select('month','ماه مرجع',months.map((s,i)=>[i+1,s]).slice(firstMonth(r,v)-1),v.month);
  if(r.id===141)f=select('group','گروه شاخص قیمت',cfg.info.groups.map((s,i)=>[i,s]),v.group);
  for(const [k,[,name,lo,hi,,integer]] of numericFields(r.id)){
   if(k==='threshold'&&r.thresholds){
    f+=select(k,name,r.thresholds.map(n=>[n,fa(n)+' درصد']),v[k]);continue;
   }
   f+='<label class="wc-field"><span>'+esc(k==='payment'&&r.id===131?'مبلغ سال مبنا (تومان)':name)+'</span><input type="text" autocomplete="off" dir="ltr" inputmode="'+(k==='shock'?'text':integer?'numeric':'decimal')+'" '+
    'data-number="'+k+'" value="'+esc(k==='payment'&&v[k]!==''?Number(v[k]).toLocaleString('fa-IR'):fa(v[k]))+'"><small>'+fa(lo.toLocaleString('en-US'))+' تا '+fa(hi.toLocaleString('en-US'))+'</small></label>';
  }
  if(r.params.includes('rounds'))f+='<div class="wc-line wc-rounds">'+btn('یک نوبت کمتر','data-round="-1"')+btn('یک نوبت بیشتر','data-round="1"')+'</div>';
  if(f)html+='<div class="wc-grid">'+f+'</div>';
  if(hasMonth(r)&&firstMonth(r,v)>1)html+='<p data-info class="wc-help">'+(r.id===71?'برای ۱۳۹۰ نرخ ماهانه از اردیبهشت در دسترس است.':'برای ۱۳۹۱ فقط نرخ اسفند در دسترس است.')+'</p>';
  if(patterns.includes(r.id)){
   const names=['درآمد واقعی','هزینهٔ واقعی','سهم از هزینه','مقدار تأمین','مبلغ واقعی','ارزش واحد'];
   const dir=[['*','آزاد'],['+','افزایش'],['-','کاهش'],['0','ثبات']];
   html+=grouped('الگوی تغییر از آغاز تا پایان دوره','<div class="wc-grid wc-pattern">'+
    names.map((s,i)=>segments('pattern'+i,s,dir,v.pattern[i])).join('')+'</div>',
    'برای یافتن موارد منطبق، همهٔ شرط‌ها باید برقرار باشند. گزینهٔ آزاد، آن شاخص را از شرط‌ها کنار می‌گذارد.');
  }
  return html||'<p data-info class="wc-help">این گزارش به تنظیم دیگری نیاز ندارد.</p>';
 }
 function categoryPicker(cfg){
  if(picker)return picker;
  const {cat:catalog,byId}=cfg;
  const keys=new Map(catalog.items.map(o=>[o.id,normalize([o.label,o.id,o.group,o.id.replace(/^c/,'0')].join(' '))]));
  picker=window.CategoryPicker({catalog,byId,esc,normalize,count:fa,
   search(items,q){
    const words=normalize(q).split(' ');
    return items.filter(o=>o.kind==='item'&&words.every(w=>keys.get(o.id).includes(w)));
   },
   metadata:o=>[o.group,o.kind==='item'?fa(o.id.replace(/^c/,'0')):'گروه',o.unit==='kg'?'کیلوگرم':'',fa(o.first)+' تا '+fa(o.last)].filter(Boolean).join(' • '),
   options:opts=>Object.entries(opts).map(([k,label])=>'<option value="'+esc(k)+'">'+esc(label)+'</option>').join(''),
   splits:{none:'یک سبد',area:'محل سکونت',province:'استان',decile:'دهک',item:'اقلام جداگانه'},
   apply:({items})=>onPicked(items)});
  const dlg=document.getElementById('categoryDialog');
  const results=dlg.querySelector('.cat-results');
  results.removeAttribute('aria-labelledby');
  results.setAttribute('aria-label','انتخاب اقلام گزارش');
  document.getElementById('catNew').addEventListener('click',()=>showItems(dlg.classList.contains('wc-kg')));
  document.getElementById('catList').addEventListener('click',e=>{
   if(e.target.closest('[data-cmd=edit]')){
    showItems(dlg.classList.contains('wc-kg'));
    document.getElementById('catBasket').open=true;
    document.getElementById('catName').focus();
   }
  });
  return picker;
 }
 function showItems(kg){
  const $=id=>document.getElementById(id);
  $('catNav').querySelector('[data-section="items"]')?.click();
  if(kg){$('catFilter').value='kg';$('catFilter').dispatchEvent(new Event('change'))}
 }
 // The summary-only report (136) has a separate coverage contract. Detailed
 // availability and sample checks still run server-side before queueing.
 function coversPeriod(item,r,v){
  return r.id===136||v.years.every(y=>y>=item.first&&y<=item.last);
 }
 function openPicker(key,r,v,cfg,onApply){
  const tool=categoryPicker(cfg),$=id=>document.getElementById(id);
  onPicked=onApply;
  $('catTitle').textContent=r.items===1?'انتخاب اقلام گزارش':key==='items'?'انتخاب سبد اول':'انتخاب سبد دوم';
  $('catIntro').textContent=(r.id===114?'دو':'یک')+' تا شش '+(r.kg?'قلم کیلویی':'قلم کالا یا خدمت')+' از دسته‌ها انتخاب کنید.';
  $('catApply').textContent='تأیید سبد';
  $('categoryDialog').classList.toggle('wc-kg',r.kg);
  tool.open({items:v[key],years:v.years,metric:'cost',split:'none',aggregateOnly:true,
   eligible:item=>item.kind==='item'&&(!r.kg||item.unit==='kg')&&coversPeriod(item,r,v)&&!(r.items===2&&v[key==='items'?'items2':'items'].includes(item.id)),
   unavailableReason:r.kg?'دسته‌های زیر در این بازه قلم کیلویی ندارند.':'دسته‌های زیر در این بازه قلم قابل انتخاب ندارند.',
   extraCheck:ids=>checkGroup(r,key,ids,v,cfg)});
  // Keep the complete catalog for reading the user's categories, including
  // categories saved on another dashboard page. Restrict results, not storage.
  showItems(r.kg);
  $('catSearch').placeholder='نام یا کد کالا و خدمت';
 }
 function mount(root,r,cat,info,v,onChange,step){
  const cfg={cat,info,byId:new Map(cat.items.map(o=>[o.id,o])),ys:cat.years.filter(y=>y>=(r.first??0)&&y<=maxYear(r))};
  lastConfig=cfg;configs.set(v,cfg);prepare(r,v,cfg);
  const el=document.createElement('div');
  el.className='wc-controls';
  el.dir='rtl';
  const main=step==='general';
  el.innerHTML=main?general(r,v,cfg):special(r,v,cfg);
  root.replaceChildren(el);
  const $=s=>el.querySelector(s),all=s=>[...el.querySelectorAll(s)];
  const undo=new Map();
  const names=new Map(cat.provinces.map(p=>[p.id,p.label]));
  function refresh(key){
   const selected=v[key],allFlag=Array.isArray(selected)&&!selected.length;
   for(const node of all('[data-set="'+key+'"]')){
    const value=node.dataset.value,pressed=value===''?allFlag:Array.isArray(selected)?selected.some(i=>String(i)===value):String(selected)===value;
    if(node.tagName==='BUTTON')node.setAttribute('aria-pressed',String(pressed));
    else node.classList.toggle('wc-on',pressed);
   }
   if(key==='provinces'&&$('[data-count]')){
    const n=selected.length;
    $('[data-count]').textContent=n?(n<=4?selected.map(k=>names.get(k)).join('، '):fa(n)+' استان انتخاب شد'):r.id===82?'هنوز استانی انتخاب نشده است.':'همهٔ استان‌ها';
    for(const text of all('text[data-name]'))text.classList.toggle('wc-on',selected.includes(+text.dataset.name));
   }
  }
  function years(message=''){
   if(hasMonth(r)&&v.month<firstMonth(r,v))v.month=12;
   const a=v.years[0],b=v.years.at(-1),start=$('[data-field="start"]'),end=$('[data-field="end"]');
   if(!start||!end)return;
   start.value=a;end.value=b;
   for(const option of end.options)option.disabled=Number(option.value)<a+minYears(r)-1;
   for(const el of all('[data-period]'))el.setAttribute('aria-pressed',String(+el.dataset.period===v.years.length&&b===cfg.ys.at(-1)));
   $('[data-years]').textContent=message||fa(v.years.length)+' سال، از '+fa(a)+' تا '+fa(b);
  }
  function price(){
   const selector=$('[data-field=price]');
   if(!selector)return;
   selector.disabled=v.price===0;selector.closest('label').hidden=selector.disabled;
   for(const b of all('[data-price]'))b.setAttribute('aria-pressed',String((v.price===0)===(b.dataset.price==='current')));
  }
  function chips(k){
   const node=$('[data-list="'+k+'"]');
   if(!node)return;
   const ids=v[k],name=picker?.nameFor(ids);
   const getLabel=id=>cfg.byId.get(id)?.label||id;
   const missing=ids.filter(id=>{
    const item=cfg.byId.get(id);return item&&v.years.some(y=>y<item.first||y>item.last);
   });
   const clear=$('[data-clear="'+k+'"]');
   clear.hidden=!ids.length;
   let restore=clear.parentElement.querySelector('[data-restore]');
   if(!restore){
    restore=document.createElement('button');restore.type='button';restore.dataset.restore=k;
    restore.textContent='برگرداندن اقلام';clear.after(restore);
   }
   restore.hidden=!undo.has(k);
   $('[data-open="'+k+'"]').parentElement.parentElement.querySelector('legend').dataset.count=fa(ids.length)+' از ۶';
   node.innerHTML=(name?'<strong>دستهٔ «'+esc(name)+'»</strong>':'')+(ids.length?
    ids.map(id=>btn(esc(getLabel(id))+' <svg class="ms ms-remove" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#close"/></svg>','data-remove-item="'+esc(id)+'" data-basket="'+k+'" aria-label="حذف '+esc(getLabel(id))+'"')).join(''):'<span>سبد خالی است.</span>')+
    (missing.length?'<p class="wc-warn">پوشش این اقلام را در بازه بررسی کنید. '+esc(missing.map(getLabel).join('، '))+'</p>':'');
  }
  function pick(key,value){
   if(key==='areas')v.areas=value?[value]:[];
   else{
    const a=+value,one=key==='provinces'?r.geo==='one':r.deciles==='one';
    const current=v[key];
    if(value==='')v[key]=[];
    else if(one)v[key]=[a];
    else if(current.includes(a))v[key]=current.filter(id=>id!==a);
    else{
     const updated=[...current,a].sort((a,b)=>a-b);
     v[key]=updated.length===(key==='provinces'?names.size:10)&&!(r.id===82&&key==='provinces')?[]:updated;
    }
   }
   refresh(key);onChange();
  }
  el.onclick=e=>{
   const t=e.target.closest('button,path[data-set]');
   if(!t)return;
   const d=t.dataset;
   if(d.choice){
    const key=d.choice;
    if(key==='basis')v.basis=d.value;
    else{const a=[...v.pattern];a[Number(key.slice(7))]=d.value;v.pattern=a.join('')}
    for(const b of all('[data-choice="'+key+'"]'))b.setAttribute('aria-pressed',String(b===t));
    onChange();
   }else if(d.round){
    const input=$('[data-number=rounds]');
    input.value=fa(Math.max(1,Math.min(365,Number(v.rounds)+Number(d.round))));
    input.dispatchEvent(new Event('input',{bubbles:true}));
   }else if(d.set)pick(d.set,d.value);
   else if(d.price){v.price=d.price==='current'?0:Number($('[data-field=price]').value);price();onChange()}
   else if(d.period){v.years=cfg.ys.slice(-Number(d.period));years();onChange()}
   else if(d.open)openPicker(d.open,r,v,cfg,items=>{undo.delete(d.open);v[d.open]=items;chips(d.open);onChange()});
   else if(d.restore&&undo.has(d.restore)){
    const k=d.restore;v[k]=undo.get(k);undo.delete(k);chips(k);onChange();
    $('[data-open="'+k+'"]').focus();
   }else if(d.clear||d.removeItem){
    const k=d.clear||d.basket;
    undo.set(k,[...v[k]]);
    v[k]=d.clear?[]:v[k].filter(id=>id!==d.removeItem);
    chips(k);
    ($('[data-basket="'+k+'"]')||$('[data-open="'+k+'"]')).focus({preventScroll:true});onChange();
   }
  };
  el.onchange=e=>{
   const k=e.target.dataset.field,val=e.target.value;
   if(!k)return;
   if(k==='start'||k==='end'){
    const n=minYears(r);
    let a=k==='start'?+val:v.years[0],b=k==='end'?+val:v.years.at(-1),other='';
    if(b-a+1<n){
     if(k==='start'){b=a+n-1;other='سال پایان به '+fa(b)+' تغییر کرد.'}
     else{a=b-n+1;other='سال آغاز به '+fa(a)+' تغییر کرد.'}
    }
    v.years=cfg.ys.filter(y=>y>=a&&y<=b);years(other);
   }else v[k]=Number(val);
   onChange();
  };
  el.oninput=e=>{
   const t=e.target;
   if(t.hasAttribute('data-search')){
    const term=normalize(t.value).replace(/ /g,'');
    let found=0;
    for(const b of all('.wc-provinces button')){
     b.hidden=!normalize(b.textContent).replace(/ /g,'').includes(term);
     if(!b.hidden)found++;
    }
    $('[data-empty]').hidden=!!found;
   }
   if(t.dataset.number){
    const raw=en(t.value).trim();
    if(t.dataset.number==='payment'&&/^[0-9]{1,12}$/.test(raw)){
     const pos=en(t.value.slice(0,t.selectionStart)).length;
     t.value=Number(raw).toLocaleString('fa-IR');
     let i=0;
     while(i<t.value.length&&en(t.value.slice(0,i)).length<pos)i++;
     t.setSelectionRange(i,i);
    }
    v[t.dataset.number]=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)?Number(raw):'';
    onChange();
   }
  };
  el.onkeydown=e=>{
   if(e.target.hasAttribute('data-search')&&(e.key==='Enter'||e.key==='ArrowDown')){
    e.preventDefault();
    const found=all('.wc-provinces button:not([hidden])');
    if(e.key==='Enter'&&found.length===1)found[0].click();else found[0]?.focus();
   }
  };
  if(main){
   price();years();for(const key of ['areas','deciles','provinces'])refresh(key);
  }else{chips('items');chips('items2')}
 }
 return {mount,error};
})();
