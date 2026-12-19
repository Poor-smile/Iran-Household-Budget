// Compare independent, weighted survey aggregates. Never reconstruct hidden cells.
(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const norm=x=>String(x).toLowerCase().replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
    .replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[ئيى]/g,'ی').replace(/ك/g,'ک').replace(/[آإأ]/g,'ا').replace(/[\u064B-\u065F\s\u200C_\-،(),]/g,'');
  const fmt=(n,d=2)=>n.toLocaleString('fa-IR',Math.abs(n)&&Math.abs(n)<10**-d?{maximumSignificantDigits:3}:{maximumFractionDigits:d});
  const code=x=>/^c\d+$/.test(x.id)?fa(x.id.slice(1).padStart(6,'0')):x.id;
  const metadata=x=>[x.group,code(x),fa(x.first)+' تا '+fa(x.last),x.unit==='kg'?'کیلوگرم':''].filter(Boolean).join(' · ');
  const search=(data,q)=>data.filter(x=>x.key.includes(norm(q))).sort((a,b)=>Number(norm(b.label).startsWith(norm(q)))-Number(norm(a.label).startsWith(norm(q))));
  const options=o=>Object.entries(o).map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('');
  const query=o=>new URLSearchParams(o).toString().replaceAll('%2C',',');
  const codes=s=>s.split(' ').map(x=>'c'+x);
  const rice=codes('11111 11112 11113 11114 11115 11116'),foreign=codes('11117 11118'),meat=codes('11211 11212');
  const families=[
    ['برنج',[...rice,...foreign],rice,'۶ قلم منتخب','برنج خارجی'],
    ['گوشت قرمز با شتر',[...meat,'c11213'],meat,'گوشت دام بدون شتر','گوشت شتر'],
    ['نان',codes('11141 11142 11143 11144 11151 11152 11153')],
    ['مرغ',codes('11231 11232')]
  ];
  const defaults=()=>({a:['net'],b:['income'],from:1394,to:1403,provinces:[],deciles:[],areas:'all',basis:'household',
    price:1404,metric:4,group:'all',direction:'opp',safe:true,word:'',order:'size',page:1,pattern:[1,-1],
    grid:false,scan:window.ShiftsGrid.defaults()});
  const same=(x,y)=>x.length===y.length&&x.every(k=>y.includes(k));
  const places={all:'شهر و روستا',Urban:'شهری',Rural:'روستایی'};
  const finite=Number.isFinite;
  let cat,byId,model,subs,validate,picker,state,editing,active,request,visible=[],found=[],ready=false,grid;
  let fields,draft,undo;
  const ids=x=>x.length?x.join(','):'all';
  const income=items=>byId.get(items[0]).kind==='income';
  const kg=items=>items.every(k=>byId.get(k).unit==='kg');
  const years=()=>cat.years.filter(y=>state.from<=y&&y<=state.to);
  const ctx=()=>[fa(state.from)+' تا '+fa(state.to),scope('provinces'),scope('deciles'),places[state.areas],
    [3,4].includes(state.metric)?(state.basis==='person'?'سرانه':'خانوار'):'',state.metric>=4?(state.price?'قیمت ثابت '+fa(state.price):'قیمت جاری'):''].filter(Boolean).join(' · ');
  const units=()=>({2:'واحد درصد',3:'کیلوگرم',4:'تومان',5:'تومان برای هر کیلو'})[state.metric];
  const metricName=()=>({2:'سهم از '+(income(state.a)?'درآمد':'هزینهٔ خالص'),3:'مقدار تأمین',4:'مبلغ',5:'ارزش هر کیلو'})[state.metric];
  const change=row=>{
    const p=row.points[0],q=row.points.at(-1),x=p.values[state.metric],y=q.values[state.metric];
    return {x,y,d:finite(x)&&finite(y)?y-x:null,r:x>0&&finite(y)&&y>=0?(y-x)/x*100:null,small:p.small||q.small};
  };
  const signed=(x,d=2)=>x==null?'—':'<bdi dir="ltr">'+(x>0?'+':x<0?'−':'')+fmt(Math.abs(x),d)+'</bdi>';
  const magnitude=x=>x==null?'—':fmt(x,state.metric>=4?0:3);
  function name(items){
    if(same(items,rice))return '۶ قلم منتخب برنج';
    if(same(items,foreign))return 'برنج خارجی';
    if(same(items,meat))return 'گوشت قرمز';
    const group=families.find(([,full])=>same(items,full));
    if(group)return 'کل '+group[0]+' ('+fmt(items.length)+' قلم)';
    if(items.length===1)return byId.get(items[0]).label;
    const label=items.map(k=>byId.get(k).label).join(' + ');
    return label.length<65?label:'سبد '+fmt(items.length)+' قلمی · '+byId.get(items[0]).label.slice(0,30)+'…';
  }
  function scope(k){
    if(!state[k].length||state[k].length===subs[k].size)return k==='provinces'?'کل کشور':'همهٔ دهک‌ها';
    return k==='provinces'?state[k].map(id=>subs[k].get(id)).join('، '):'دهک '+fa(state[k].join('، '));
  }
  function message(t=''){$('message').textContent=t;$('message').hidden=!t}
  const mobile=matchMedia('(max-width:870px)');
  function showFilters(open){
    $('shPanel').hidden=!open;
    $('shApp').classList.toggle('filters-closed',!open);
    $('shTune').setAttribute('aria-expanded',String(open));
    $('shTune').title=open?'بستن فیلترها':'باز کردن فیلترها';
    if(open)$('shPanel').scrollTop=0;
  }
  let paneFade;
  function setPane(requested,commit=false){
    const s=state;
    const eligible=familyFor(s.a);
    $('shOutput').open=false;
    $('shiftPanes').hidden=s.grid;
    $('gridPanes').hidden=!s.grid;
    $('shiftPanes').querySelector('[data-pane="family"]').hidden=!eligible;
    const buttons=s.grid?$('gridPanes'):$('shiftPanes');
    const key=s.grid?'grid':'pane';
    const picks=Array.from(buttons.querySelectorAll('button[data-'+key+']:not([hidden])'));
    s.pane=picks.some(b=>b.dataset[key]===requested)?requested:picks[0].dataset[key];
    for(const b of picks)b.setAttribute('aria-pressed',String(b.dataset[key]===s.pane));
    const changed=$('shApp').dataset.panel!==s.pane;
    $('shApp').dataset.panel=s.pane;
    if(commit){
      if(mobile.matches)showFilters(false);
      save();
      const target=$(s.grid?'sgArea':'contentGrid');
      if(changed&&!target.hidden){
        paneFade?.cancel();
        const content=s.grid?target.querySelector(s.pane==='map'?'.sg-mapbox':s.pane==='rank'?'#sgRank':'.sg-matrix'):target;
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
          paneFade=content.animate([{opacity:.55},{opacity:1}],{duration:150,easing:'ease-out'});
      }
    }
  }
  function restore(){
    const s=defaults(),p=new URLSearchParams(location.search);
    if(!p.size)return s;
    s.grid=p.get('view')==='grid';
    s.pane=p.get('pane');
    s.scan=grid.restore(p);
    function parse(key,set){
      const arg=p.get(key);
      if(!arg||arg==='all')return [];
      const list=[...new Set(arg.split(','))];
      if(!list.every(v=>set.has(v)))throw Error('شناسهٔ نامعتبر در پیوند.');
      return list;
    }
    const items=parse('items',byId),other=parse('compare',byId);
    for(const k of Object.keys(subs))s[k]=parse(k,subs[k]);
    const yr=parse('years',new Set(cat.years.map(String))).map(Number).sort((a,b)=>a-b);
    if(yr.length){
      s.to=yr.at(-1);s.from=yr.length>1?yr[0]:Math.max(cat.years[0],s.to-1);
      if(s.from===s.to)s.to++;
      if(yr.length===1||yr.length>2&&yr.length<s.to-s.from+1)message('برای مقایسه، بازهٔ پیوستهٔ سالانه نمایش داده می‌شود.');
    }else if(p.get('years')==='all'){s.from=cat.years[0];s.to=cat.years.at(-1)}
    if(items.length){
      s.a=items;
      if(other.length)s.b=other;
      else if(items.length===2&&(p.get('split')==='item'||p.get('mode')==='item'||validate(items))&&!model.overlap(items.slice(0,1),items.slice(1))){
        s.a=[items[0]];s.b=[items[1]];
      }else{
        if(validate(s.a)){
          s.a=items.slice(0,1);
          message('اقلام ورودی قابل جمع نبودند. قلم اول به عنوان سبد اول حفظ شد.');
        }
        const candidates=kg(s.a)?[meat,rice,['c11231']]:income(s.a)?[['net']]:[['income']];
        s.b=candidates.find(v=>!model.overlap(s.a,v))||['income'];
        const joined=(p.get('split')==='item'||p.get('mode')==='item')&&s.a.length>1;
        const notice=joined?fmt(s.a.length)+' قلم جداگانه در سبد اول جمع شدند. ':'';
        message($('message').textContent+' '+notice+'برای مقایسه، «'+name(s.b)+'» به‌عنوان سبد دوم پیشنهاد شده است. می‌توانید آن را تغییر دهید.');
      }
    }
    if(validate(s.a)||validate(s.b)||model.overlap(s.a,s.b))throw Error('دو سبد پیوند قابل مقایسه نیستند.');
    for(const k of ['areas','basis','direction','group','order']){
      if([...$(k).options].some(opt=>opt.value===p.get(k)))s[k]=p.get(k);
    }
    if(p.has('price')&&[0,...cat.years].includes(+p.get('price')))s.price=+p.get('price');
    if(/^[2345]$/.test(p.get('m')))s.metric=+p.get('m');
    else if(p.get('metric')==='share')s.metric=2;
    else s.metric=p.get('metric')!=='cost'&&kg([...s.a,...s.b])?3:4;
    if(!p.has('group'))s.group=kg(s.a)?'item':income(s.a)?'income':'all';
    if(p.get('safe')==='0')s.safe=false;
    s.word=(p.get('word')||'').slice(0,90);
    if(/^[1-9]\d{0,3}$/.test(p.get('page')))s.page=+p.get('page');
    if(/^-?[01],-?[01]$/.test(p.get('pattern')))s.pattern=p.get('pattern').split(',').map(Number);
    return s;
  }
  function closeFilters(){
    showFilters(false);$('shTune').focus({preventScroll:true});
  }
  function summary(){
    const s=state,o=s.scan,d=defaults(),entries=[];
    const add=(label,target,active=false,clear)=>entries.push({label,target,active,clear});
    for(const k of ['a','b'])add((k==='a'?'اول، ':'دوم، ')+name(s[k])+(s[k].length>1?' · '+fmt(s[k].length)+' قلم':''),k==='a'?'#pickA':'#pickB',!same(s[k],d[k]));
    add(metricName(),'#metrics [aria-pressed=true]',s.metric!==d.metric);
    add(fa(s.from)+' تا '+fa(s.to),'#from',s.from!==d.from||s.to!==d.to);
    if(!s.grid)for(const k of ['provinces','deciles']){
      const active=!!s[k].length;
      add(scope(k),'#'+k+'Btn',active,active?()=>{s[k]=[];refresh()}:null);
    }
    add(places[s.areas],'[data-field=areas] [aria-pressed=true]',s.areas!=='all');
    if([3,4].includes(s.metric))add(s.basis==='person'?'هر نفر':'هر خانوار','[data-field=basis] [aria-pressed=true]',s.basis!==d.basis);
    if(s.metric>=4)add(s.price?'ثابت '+fa(s.price):'قیمت جاری','[data-field=prices] [aria-pressed=true]',s.price!==d.price);
    if(s.pane==='annual'){
      add(s.pattern.map((v,i)=>(i?'دوم ':'اول ')+['کاهش','ثبات','افزایش'][v+1]).join('، '),'#shAnnual button[aria-pressed=true]',s.pattern.join()!==d.pattern.join());
    }
    if(s.grid){
      add($('sgMatch').selectedOptions[0].text,'[data-field=sgMatch] [aria-pressed=true]',o.match!==d.scan.match);
      add(o.decile==='all'?'همهٔ دهک‌ها':'دهک '+fa(o.decile),'[data-field=sgDecile] [aria-pressed=true]',o.decile!=='all',o.decile==='all'?null:()=>$('sgAll').click());
      if(s.pane==='rank'&&o.province)add(subs.provinces.get(o.province),'#sgProvince',true,()=>{$('sgProvince').value='';$('sgProvince').dispatchEvent(new Event('change'))});
      if(o.safe)add('بدون نمونه‌های کوچک','#sgSafe',true,()=>$('sgSafe').click());
    }else if(s.pane==='discover'){
      add($('direction').selectedOptions[0].text,'#direction',s.direction!==d.direction);
      add($('group').selectedOptions[0].text,'#group',s.group!==d.group);
      if(s.word)add(s.word,'#word',true,()=>{$('word').value='';$('word').dispatchEvent(new Event('input'))});
      if(s.safe)add('بدون نمونه‌های کوچک','#safe',false,()=>$('safe').click());
    }
    window.filterRecap?.('#shTune',entries);
  }
  function save(){
    const s=state;
    const area=s.grid?(s.pane==='rank'&&s.scan.province?subs.provinces.get(s.scan.province):'همهٔ استان‌ها'):scope('provinces');
    const deciles=s.grid?(s.scan.decile==='all'?'همهٔ دهک‌ها':'دهک '+fa(s.scan.decile)):scope('deciles');
    $('scopeTitle').textContent=[metricName(),fa(s.from)+' تا '+fa(s.to),area,deciles,places[s.areas],
      [3,4].includes(s.metric)?(s.basis==='person'?'هر نفر':'هر خانوار'):'',
      s.metric>=4?(s.price?'قیمت ثابت '+fa(s.price):'قیمت جاری'):''].filter(Boolean).join(' · ');
    const base={items:ids(s.a),years:ids(years()),provinces:ids(s.provinces),deciles:ids(s.deciles),areas:s.areas,basis:s.basis,price:s.price};
    const params={...base,compare:ids(s.b),m:s.metric,group:s.group,direction:s.direction,order:s.order,pattern:s.pattern.join(',')};
    if(s.page>1)params.page=s.page;
    if(s.word)params.word=s.word;
    if(!s.safe)params.safe=0;
    if(s.grid)Object.assign(params,{view:'grid'},grid.params(s.scan));
    if(s.pane&&s.pane!==(s.grid?'map':'chart'))params.pane=s.pane;
    const key=query(params);
    history.replaceState(history.state,'','?'+key);
    const annual={year:s.to,base:s.from,area:s.areas,price:s.price};
    if(s.grid){
      base.provinces=s.pane==='rank'&&s.scan.province?s.scan.province:'all';base.deciles=s.scan.decile;
      if(s.pane==='rank'&&s.scan.province)annual.province=s.scan.province;
      if(s.scan.decile!=='all')annual.decile=s.scan.decile;
    }else{
      if(s.provinces.length===1)annual.province=s.provinces[0];
      if(s.deciles.length===1)annual.decile=s.deciles[0];
    }
    window.AnalysisNav.syncShifts({query:key,combined:query({...base,mode:'none'}),annualQuery:query(annual),year:s.price||s.to,
      trendQuery:query({...base,split:'none',metric:s.metric===3?'quantity':s.metric===2?'share':'cost',style:'line'})});
    $('copy').disabled=false;
    $('sgSafe').parentElement.hidden=!s.grid;
    $('safe').parentElement.hidden=s.grid||s.pane!=='discover';
    $('sgMode').parentElement.hidden=s.pane!=='map';
    $('sgAxis').parentElement.hidden=s.pane!=='rank'&&!(s.pane==='map'&&s.scan.mode==='intensity');
    draft.paint();summary();
  }
  function controls(){
    const s=state;
    $('discardDraft').textContent='انصراف از تغییرات';$('discardDraft').onclick=()=>{draft.clear();controls()};
    if(s.price&&!window.Inflation.years.includes(s.price)){s.price=0;message('شاخص قیمت دریافت نشد. قیمت‌ها جاری‌اند.')}
    for(const k of ['from','to','areas','basis','word','direction','group'])$(k).value=s[k];
    for(const opt of $('from').options)opt.disabled=+opt.value>=s.to;
    for(const opt of $('to').options)opt.disabled=+opt.value<=s.from;
    $('prices').value=s.price;$('safe').checked=s.safe;
    for(const k of ['a','b']){
      const button=$(k==='a'?'pickA':'pickB');
      button.classList.toggle('sh-warm',income(s.a)!==income(s.b)?!income(s[k]):k==='b');
      button.querySelector('strong').textContent=name(s[k]);button.title=s[k].map(id=>byId.get(id).label).join(' + ');
    }
    for(const k of Object.keys(subs)){
      const el=$(k+'Btn');el.title=scope(k);
      el.textContent=k==='provinces'&&s[k].length>2?fmt(s[k].length)+' استان':scope(k);
    }
    $('sgViews').hidden=false;
    $('sgGo').setAttribute('aria-pressed',String(s.grid));
    $('sgTrend').setAttribute('aria-pressed',String(!s.grid));
    $('sgGo').lastChild.textContent=history.state?.fromGrid&&!s.grid?'بازگشت به نقشه':'نقشهٔ استان‌ها و دهک‌ها';
    $('shApp').classList.toggle('sg-active',s.grid);
    const physical=kg([...s.a,...s.b]),different=income(s.a)!==income(s.b);
    const share=!different&&![s.a,s.b].some(v=>validate(v,'none','share'));
    const issues=[];
    if(!physical)issues.push('مقدار و ارزش واحد فقط برای دو سبد کیلویی است.');
    if(different)issues.push('مخرج سهم درآمد و هزینه متفاوت است. درآمد برای خانوارهای دارای رکورد درآمد محاسبه می‌شود.');
    else if(!share)issues.push('سهم مبلغ ناخالص از جمع خالص تعریف نشده است.');
    $('coverageAlert').textContent=s.to===1404&&[...s.a,...s.b].some(k=>byId.get(k).last<1404)?
      '۱۴۰۴ فقط خلاصه دارد. برای ریزاقلام سال پایان را به ۱۴۰۳ تغییر دهید.':'';
    if(!physical&&[3,5].includes(s.metric)||!share&&s.metric===2){
      s.metric=4;message('سنجهٔ پیشین با ترکیب این دو سبد سازگار نیست. مبلغ نمایش داده شد.');
    }
    if(s.metric===3)issues.push('مقدار به کیلوگرم است و با تورم تعدیل نمی‌شود.');
    if(s.metric===2)issues.push('سهم از نسبت جمع‌ها به دست می‌آید و تعدیل نمی‌شود.');
    $('prices').disabled=s.metric<4;
    $('basis').disabled=![3,4].includes(s.metric);
    $('limits').textContent=issues.join(' ');
    const fix=document.querySelector('#shPanel .sh-fix');
    fix.hidden=!$('coverageAlert').textContent || s.from>=1403;
    if(!fix.hidden){
      const action=document.createElement('button');
      action.className='sh-fix';action.textContent='تغییر به ۱۴۰۳';
      $('coverageAlert').append(' ',action);
    }
    for(const bt of document.querySelectorAll('[data-m]')){
      const m=+bt.dataset.m;
      bt.disabled=m===2?!share:m!==4&&!physical;
      bt.setAttribute('aria-pressed',String(m===s.metric));
      if(m===2)bt.textContent=income(s.a)&&!different?'سهم درآمد':'سهم هزینه';
      bt.title=bt.disabled?(m===2?'مخرج سهم دو سبد باید سازگار باشد.':'هر دو سبد باید کیلویی باشند.'):m===5?'مبلغ سبد تقسیم بر مقدار به کیلوگرم':bt.textContent;
    }
    $('order').querySelector('[value=rate]').disabled=s.metric===2;
    if(s.metric===2&&s.order==='rate')s.order='size';
    for(const option of $('group').options){
      option.disabled=[3,5].includes(s.metric)&&['income','group'].includes(option.value)
        ||s.metric===2&&(income(s.a)?['item','group'].includes(option.value):option.value==='income');
    }
    if($('group').selectedOptions[0]?.disabled)s.group=$('group').value='all';
    $('order').value=s.order;
    save();
  }
  function familyFor(items){
    for(const [label,full,base,first,second] of families){
      if(!items.every(k=>full.includes(k)))continue;
      const all=same(full,items),part=all?(base||full.slice(0,1)):items;
      const rest=full.filter(k=>!part.includes(k));
      return {label,full,part,rest,all,first:base&&same(part,base)?first:name(part),second:base&&same(part,base)?second:name(rest)};
    }
  }
  function showFamily(rows,f){
    const block=$('family'),s=state;
    block.hidden=!f;
    if(!f)return;
    const target=f.all?f.part:f.full,clash=model.overlap(target,s.b);
    const reverse=change(rows[0]).d*change(rows[2]).d<0;
    const warning=f.all?'جهت تغییر '+f.first+' با کل '+f.label+' متفاوت است.':
      'با افزودن '+f.second+'، جهت تغییر '+metricName()+' برعکس می‌شود.';
    const common=clash?target.filter(id=>model.overlap([id],s.b)).map(id=>byId.get(id).label):[];
    const tr=(r,i)=>{
      const {x,y,d,r:rate,small}=change(r);
      const text=s.metric===2?signed(d,3):rate==null?'—':'<bdi dir="ltr">'+signed(rate,1)+'٪</bdi>';
      return '<tr><td>'+esc([f.first,f.second,'کل '+f.label][i])+(small?' *':'')+'</td><td>'+magnitude(x)+'</td><td>'+magnitude(y)+'</td><td>'+text+'</td></tr>';
    };
    block.innerHTML='<h2>ترکیب '+esc(f.label)+'</h2><p class="sh-hint">'+metricName()+' · '+(s.metric===2?'درصد، تغییر به واحد درصد':units())+'</p>'+
      '<table><thead><tr><th>سبد</th><th>'+fa(s.from)+'</th><th>'+fa(s.to)+'</th><th>تغییر</th></tr></thead><tbody>'+rows.map(tr).join('')+'</tbody></table>'+
      (reverse?'<b>'+esc(warning)+'</b>':'')+
      (rows.some(r=>change(r).small)?'<p class="sh-hint">* نمونهٔ کوچک در ابتدا یا انتهای بازه</p>':'')+
      (clash?'<p class="sh-hint">اقلام مشترک با سبد دوم، '+esc(common.join('، '))+'</p><button id="editSecond">ویرایش سبد دوم</button>':'')+
      '<button id="complete" '+(clash?'disabled':'')+'>'+(f.all?'مقایسه با '+esc(f.first):'نمایش کل '+esc(f.label)+' روی نمودار')+'</button>';
    if(clash)$('editSecond').onclick=()=>$('pickB').click();
    $('complete').onclick=()=>{state.a=[...target];refresh(true)};
    if(reverse){
      $('readout').replaceChildren(document.createTextNode(warning+' '));
      const link=document.createElement('button');
      link.textContent='بررسی ترکیب';link.onclick=()=>{setPane('family',true);$('shiftPanes').querySelector('[data-pane=family]').focus({preventScroll:true})};
      $('readout').append(link);
    }
  }
  function define(){
    const index=new Map(found.map(r=>[r.id,r]));
    $('define').innerHTML=['a','b'].map((k,j)=>'<h3>سبد '+(j?'دوم':'اول')+' · '+fmt(state[k].length)+' انتخاب</h3>'+
      state[k].map(id=>{
        const item=byId.get(id),rec=index.get(id);
        const info=rec?' · '+(state.metric===2?'درصد':units())+' · '+rec.points.map(p=>fa(p.year)+'، '+magnitude(p.values[state.metric])+(p.small?' *':'')+(p.values[state.metric]===null?' '+esc(p.note):'')).join(' · '):'';
        return '<p><b>'+esc(item.label)+' · <bdi dir="ltr">'+esc(code(item))+'</bdi></b> · پوشش '+fa(item.first)+' تا '+fa(item.last)+info+'<br>'+esc(item.note)+'</p>';
      }).join('')).join('');
  }
  function display(){
    const {a,b}=active,s=state;
    const chead=change(a),other=change(b);
    const missing=chead.d==null||other.d==null;
    $('readout').textContent=missing?'در یک یا هر دو سر بازه دادهٔ کافی برای مقایسه نداریم.':'';
    $('contentGrid').hidden=false;
    window.ShiftsChart.render($('chart'),{a,b,metric:s.metric,basis:s.basis,price:s.price,context:ctx(),directionPanel:$('shAnnual'),showTable:()=>{setPane('table',true);$('shiftPanes').querySelector('[data-pane=table]').focus({preventScroll:true})}});
    const selects=[...$('shAnnual').querySelectorAll('.sc-dir select')];
    if(selects.length){
      selects.forEach((v,i)=>v.value=s.pattern[i]);
      selects[0].dispatchEvent(new Event('change',{bubbles:true}));
    }
    $('csv').disabled=false;
    define();
  }
  const pageSize=10;
  function rank(){
    if(!ready)return;
    const s=state,q=norm(s.word),ref=change(active.a);
    const rel=['opp','same'].includes(s.direction);
    const include=x=>s.group==='all'||(s.group==='group'?!['item','income'].includes(x.kind):x.kind===s.group);
    const pool=found.filter(row=>{
      const item=byId.get(row.id);
      if(!include(item)||!item.key.includes(q))return false;
      if([3,5].includes(s.metric)&&item.unit!=='kg')return false;
      if(s.metric===2&&income(s.a)!==row.income)return false;
      return !model.overlap(s.a,[row.id]);
    }).map(r=>({...change(r),row:r}));
    const comparable=pool.filter(x=>finite(x.d));
    const matches=comparable.filter(x=>({same:x.d*ref.d>0,opp:x.d*ref.d<0,up:x.d>0,down:x.d<0,all:true})[s.direction]);
    const good=matches.filter(x=>!s.safe||!x.small);
    visible=good.filter(x=>s.order!=='rate'||finite(x.r));
    const score=x=>({size:Math.abs(x.d),rate:Math.abs(x.r),desc:x.d,asc:-x.d})[s.order];
    visible.sort((a,b)=>score(b)-score(a));
    const pages=Math.max(1,Math.ceil(visible.length/pageSize));
    if(s.page>pages){s.page=pages;save()}
    $('prev').disabled=s.page<=1;$('next').disabled=s.page>=pages;
    $('pager').hidden=pages===1;$('page').textContent=fmt(s.page)+' از '+fmt(pages);
    $('exportList').disabled=!visible.length;
    const unit=s.order==='rate'?'درصد':units();
    $('discoverContext').textContent='● '+name(s.a)+' · '+$('direction').selectedOptions[0].text+' · '+$('order').selectedOptions[0].text+' ('+unit+') · انتخاب ردیف، سبد دوم را عوض می‌کند.';
    $('counts').textContent=fmt(visible.length)+' نتیجه از '+fmt(comparable.length)+' مورد قابل مقایسه · '+fmt(pool.length-comparable.length)+' فاقد داده'+
      (s.safe?' · '+fmt(matches.length-good.length)+' کم‌نمونه حذف شد':'')+(good.length>visible.length?' · '+fmt(good.length-visible.length)+' بدون نرخ':'');
    $('refwarn').textContent=ref.small?'سبد اول هشدار نمونهٔ کوچک دارد. فیلتر فقط روی اقلام فهرست اعمال می‌شود.':'';
    const peak=visible.reduce((p,x)=>Math.max(p,Math.abs(s.order==='rate'?x.r:x.d)),0)||1;
    const viewport=$('list');
    viewport.innerHTML=visible.slice((s.page-1)*pageSize,s.page*pageSize).map(x=>{
      const item=byId.get(x.row.id),v=s.order==='rate'?x.r:x.d;
      return '<button data-id="'+esc(item.id)+'" title="کد قلم، '+esc(code(item))+'" aria-pressed="'+same(s.b,[item.id])+'"><span>'+esc(item.label)+(x.small?' *':'')+
        '<small>از '+magnitude(x.x)+' به '+magnitude(x.y)+'</small></span>'+
        '<span class="sh-change '+(v<0?'down':'')+'">'+signed(v,s.order==='rate'?2:s.metric>=4?0:3)+'<small>'+unit+'</small>'+
        '<i aria-hidden="true" style="--w:'+Math.abs(v)/peak*50+'%"></i></span></button>';
    }).join('');
    if(!visible.length)viewport.textContent=rel&&ref.d==null?'برای سبد اول دادهٔ کافی نیست. جهت «همه» یا بازهٔ دیگری را انتخاب کنید.':
      rel&&ref.d===0?'سبد اول تغییری نداشته است. افزایش یا کاهش را جداگانه جست‌وجو کنید.':
      s.group==='income'&&s.metric!==4&&!income(s.a)?'برای مقایسه با منابع درآمد، «مبلغ» را انتخاب کنید.':
      'نتیجه‌ای با این فیلترها پیدا نشد. دامنه، جهت یا شرط نمونه را تغییر دهید.';
  }
  function retry(box,err){
    box.textContent='دریافت داده ممکن نشد. '+err.message+' ';
    const b=document.createElement('button');b.textContent='تلاش دوباره';b.onclick=()=>refresh();box.append(b);
  }
  async function refresh(focus=false,retain=false,submit=false){
    fields.status(submit?'pending':draft.dirty()?'dirty':'');
    paneFade?.cancel();
    request?.abort();request=new AbortController();
    const {signal}=request,s=state;
    if(!retain){if(s.grid)s.scan.page=1;else s.page=1}
    setPane(focus?'chart':s.pane);
    controls();
    ready=false;found=[];visible=[];active=null;
    $('shAnnual').replaceChildren();
    $('csv').disabled=$('exportList').disabled=true;
    $('list').replaceChildren();$('counts').textContent='جست‌وجوی اقلام…';$('pager').hidden=true;
    for(const k of ['discoverContext','refwarn'])$(k).textContent='';
    $('progress').textContent='در حال دریافت روند دو سبد…';$('contentGrid').hidden=true;$('family').hidden=true;$('sgArea').hidden=true;
    if(s.grid){
      $('gridFilters').inert=true;
      $('progress').textContent='بررسی هر دو سبد در همهٔ استان‌ها و دهک‌ها…';
      try{
        await grid.load(s,signal);
        if(!signal.aborted){
          $('gridFilters').inert=false;$('progress').textContent='';
          if(submit){fields.status('');closeFilters()}
        }
      }catch(err){
        if(!signal.aborted){$('sgArea').hidden=true;fields.status('');retry($('progress'),err);if(submit){showFilters(true);$('discardDraft').hidden=false;$('discardDraft').textContent='تلاش دوباره';$('discardDraft').onclick=()=>refresh(false,false,true)}}
      }
      return;
    }
    const series=v=>model.series(v,s,signal);
    try{
      const [a,b]=await Promise.all([series(s.a),series(s.b)]);
      if(signal.aborted)return;
      active={a:{...a,label:name(s.a)},b:{...b,label:name(s.b)}};
      display();$('progress').textContent='';
      if(focus){$('mainChart').focus({preventScroll:true});$('mainChart').scrollIntoView({block:'start'})}
    }catch(err){if(!signal.aborted)retry($('progress'),err);return}
    const f=familyFor(s.a);
    if(f){
      $('family').hidden=false;
      $('family').textContent='در حال بررسی ترکیب سبد…';
      Promise.all([f.part,f.rest,f.full].map(series)).then(rows=>{
      if(!signal.aborted)showFamily(rows,f);
      }).catch(err=>{if(!signal.aborted)retry($('family'),err)});
    }
    try{
      const data=await model.discover(s,signal);
      if(signal.aborted)return;
      found=data;ready=true;define();rank();
    }catch(err){if(!signal.aborted)retry($('counts'),err)}
  }
  function download(discovery){
    const s=state;
    const table=[['نقش','کدها','عنوان','سال','کد استان','دهک هزینه','سکونت','مبنا','سال قیمت','مخرج سهم','سهم درصد','مقدار کیلوگرم','مبلغ تومان','تومان برای هر کیلو','نمونه کوچک','توضیح','سنجه','اختلاف','واحد اختلاف','نرخ تغییر درصد']];
    function add(role,items,r){
      const c=change(r);
      for(const p of r.points)table.push([role,ids(items),r.label,p.year,ids(s.provinces),ids(s.deciles),s.areas,s.basis,s.price||'current',
        r.income?'income':'net',...p.values.slice(2),+p.small,p.note,metricName(),c.d,units(),s.metric===2?null:c.r]);
    }
    add('سبد اول',s.a,active.a);
    if(discovery)for(const {row} of visible)add('کشف',[row.id],row);
    else add('سبد دوم',s.b,active.b);
    const text=table.map(line=>line.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));
    a.download='hbsir-'+(discovery?'discover':'shifts')+'-'+s.from+'-'+s.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  function init(){
    byId=new Map(cat.items.map(x=>[x.id,x]));
    for(const x of byId.values())x.key=norm([x.id,x.label,x.group,code(x)].join('|'));
    model=window.ShiftsData.create(cat);validate=window.CategoryData.create(cat).validate;
    subs={provinces:new Map(cat.provinces.map(x=>[String(x.id),x.label])),
      deciles:new Map(Array.from({length:10},(_,i)=>[String(i+1),'دهک '+fa(i+1)]))};
    grid=window.ShiftsGrid.create({model,subs,save,setPane,change,metricName,units,places,name,fmt,fa,esc,signed,magnitude,
      detail(row){
        history.pushState({fromGrid:true},'',location.href);
        draft.clear();state.grid=false;state.provinces=[row.province];state.deciles=[row.decile];
          state.pattern=[row.a,row.b].map(x=>Math.sign(x.d??0));
        message();refresh(true);
      }
    });
    for(const id of ['sgGo','sgTrend'])$(id).onclick=()=>{
      const on=id==='sgGo';
      if(on===state.grid)return;
      if(on&&history.state?.fromGrid){if(mobile.matches)showFilters(false);history.back();return}
      draft.clear();history.pushState(null,'',location.href);state.grid=on;message();refresh(false,true);
    };
    const splits={none:'یک سبد',item:'هر قلم',province:'استان',decile:'دهک',area:'شهر و روستا'};
    picker=window.CategoryPicker({catalog:cat,byId,search,normalize:norm,metadata,esc,count:fmt,options,splits,apply({items}){
      if(state.grid){
        const id=editing==='a'?'pickA':'pickB';
        draft.stage(editing,items,same(items,state[editing])?items:null);
        $(id).querySelector('strong').textContent=name(items);
        return;
      }
      state[editing]=items;
      if(editing==='a'){state.group=income(items)?'income':kg(items)?'item':'all';state.word=''}
      message();refresh();
    }});
    for(const k of ['a','b'])$(k==='a'?'pickA':'pickB').onclick=()=>{
      editing=k;
      $('catTitle').textContent=k==='a'?'انتخاب سبد اول':'انتخاب سبد دوم';
      picker.open({items:draft.get(k)||state[k],years:years(),metric:'cost',split:'none',aggregateOnly:true,
        extraCheck:selected=>model.overlap(selected,draft.get(k==='a'?'b':'a')||state[k==='a'?'b':'a'])?'این سبد با سبد دیگر قلم مشترک دارد. مورد مشترک را بردارید.':''});
    };
    for(const y of cat.years){
      $('from').add(new Option(fa(y),y));$('to').add(new Option(fa(y)+(+y===1404?' · خلاصه':''),y));
    }
    for(const y of [...window.Inflation.years].sort((a,b)=>b-a))$('prices').add(new Option('ثابت '+fa(y),y));
    $('prices').add(new Option('جاری','0'));
    fields=window.basketFields('shPanel','shDone');
    fields.segment('sgMatch',['هر دو حالت','اول ↑ دوم ↓','اول ↓ دوم ↑']);
    fields.segment('sgDecile',['همه',...Array.from({length:10},(_,i)=>fmt(i+1))]);
    fields.segment('sgAxis');fields.segment('sgMode');
    const more=$('analysisMore');
    more.prepend($('safe').parentElement,$('sgSafe').parentElement);more.prepend(more.querySelector('summary'));
    draft=fields.watch(()=>state.grid?state:null,(changes,submit)=>{
      Object.assign(state,changes);
      message();refresh(false,false,submit);
    });
    $('discardDraft').onclick=()=>{draft.clear();controls()};
    $('undoScope').onclick=()=>{draft.clear();state=undo;undo=null;$('undoScope').hidden=true;refresh(false,true)};
    const checkpoint=()=>{undo=structuredClone(state);$('undoScope').hidden=false;draft.clear()};
    for(const k of Object.keys(subs))$(k+'Btn').onclick=()=>window.openBasketSubset(k,{state,subs,fmt,norm,esc,refresh});
    $('cancelSubset').onclick=()=>$('subset').close();
    $('swap').onclick=()=>{
      if(draft.dirty()){ $('discardDraft').focus();return }
      checkpoint();
      [state.a,state.b]=[state.b,state.a];state.pattern.reverse();
      if(state.grid){
        state.scan.match=({rise:'fall',fall:'rise',opposite:'opposite'})[state.scan.match];
        state.scan.axis=state.scan.axis==='a'?'b':'a';
      }
      state.group=income(state.a)?'income':kg(state.a)?'item':'all';state.word='';message();refresh();
    };
    $('reset').onclick=()=>{
      checkpoint();state={...defaults(),grid:state.grid,pane:state.pane,order:state.order};message();refresh();$('undoScope').focus();
    };
    $('metrics').onclick=e=>{
      if(!e.target.dataset.m)return;
      if(state.grid){
        draft.stage('metric',+e.target.dataset.m,state.metric);
        for(const b of $('metrics').children)b.setAttribute('aria-pressed',String(b===e.target));
        return;
      }
      state.metric=+e.target.dataset.m;message();refresh();
    };
    $('shAnnual').addEventListener('change',()=>{
      state.pattern=[...$('shAnnual').querySelectorAll('.sc-dir select')].map(sel=>+sel.value);
      save();
    });
    $('list').onclick=e=>{
      const k=e.target.closest('button')?.dataset.id;
      if(!k)return;
      history.pushState(null,'',location.href);
      state.b=[k];message();refresh(true,true);
    };
    $('shiftPanes').onclick=e=>{
      const b=e.target.closest('button[data-pane]');
      if(b)setPane(b.dataset.pane,true);
    };
    $('shApp').addEventListener('click',e=>{
      if(!e.target.closest('.sh-fix'))return;
      $('to').value='1403';$('to').dispatchEvent(new Event('change'));
      if(mobile.matches&&$('shPanel').hidden)$('shTune').focus();else $('to').focus();
    });
    const output=$('shOutput');
    output.ontoggle=()=>{
      if(!output.open)return;
      const panel=$('shApp').dataset.panel;
      $('csv').hidden=state.grid||['discover','family'].includes(panel);
      for(const b of output.querySelectorAll('[data-export]')){
        const selector=b.dataset.export;
        const show=selector==='#copy'||(state.grid?
          (selector==='.sm-png'&&panel==='map'||selector==='#sgCsv'):
          (selector==='.sc-png'&&panel==='chart'||selector==='#exportList'&&panel==='discover'));
        b.hidden=!show;
        const source=document.querySelector(selector);
        b.disabled=!source||source.disabled||(!state.grid&&selector==='.sc-png'&&!active)||(state.grid&&selector!=='#copy'&&$('sgArea').hidden);
      }
    };
    const closeOutput=()=>{output.open=false;output.querySelector('summary').focus({preventScroll:true})};
    output.addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.dataset.export)document.querySelector(b.dataset.export)?.click();
      closeOutput();
    });
    output.onkeydown=e=>{if(e.key==='Escape')closeOutput()};
    document.addEventListener('click',e=>{if(!output.contains(e.target))output.open=false});
    output.onfocusout=e=>{if(e.relatedTarget&&!output.contains(e.relatedTarget))output.open=false};
    $('shTune').onclick=()=>showFilters($('shPanel').hidden);
    $('shDone').onclick=()=>draft.dirty()?draft.apply():closeFilters();

    $('shPanel').addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!(e.target.type==='search'&&e.target.value))closeFilters();
    });
    for(const k of ['group','direction','order','word','safe']){
      $(k).addEventListener(k==='word'?'input':'change',()=>{
        state[k]=k==='safe'?$(k).checked:$(k).value;
        state.page=1;save();rank();
      });
    }
    for(const k of ['prev','next'])$(k).onclick=()=>{state.page+=k==='prev'?-1:1;save();rank();$('jump').click()};
    $('csv').onclick=()=>download(false);$('exportList').onclick=()=>download(true);
    $('about').onclick=()=>$('helpCombo').showModal();$('closeHelp').onclick=()=>$('helpCombo').close();
    $('copy').onclick=async()=>{
      try{await navigator.clipboard.writeText(location.href);message('پیوند با همین تنظیمات کپی شد.')}
      catch{message('کپی خودکار ممکن نشد. نشانی را از نوار مرورگر کپی کنید.')}
    };
    const layout=()=>showFilters(!mobile.matches);
    mobile.addEventListener('change',layout);layout();
    function reload(){
      draft.clear();$('undoScope').hidden=true;message();
      try{state=restore()}catch(err){state=defaults();message(err.message+' وضعیت اولیه نمایش داده شد.')}
      refresh(false,true);
    }
    $('boot').hidden=true;$('shApp').hidden=false;$('shTune').hidden=false;
    window.addEventListener('popstate',reload);reload();
  }
  Promise.all([fetch('/api/catalog').then(r=>r.json()),window.Inflation.ready.catch(()=>null)]).then(([data])=>{
    cat=data;init();
  }).catch(err=>{
    console.error(err);$('boot').hidden=false;$('boot').textContent='دریافت فهرست ممکن نشد. ';
    const b=document.createElement('button');b.textContent='تلاش دوباره';b.onclick=()=>location.reload();$('boot').append(b);
  });
})();
