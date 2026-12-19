// One state shared by the scope controls, chart, URL and exports.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const names=['درآمد','کل هزینهٔ خالص','سهم','مقدار','مبلغ قلم','ارزش هر کیلو'];
  const splits={none:'یک سبد',province:'استان',decile:'دهک',area:'شهر و روستا',item:'هر قلم'};
  const modes=[...Object.keys(splits),'all','theory','cross'];
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const fmt=(n,d=2)=>n.toLocaleString('fa-IR',{maximumFractionDigits:d});
  const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const norm=x=>String(x).toLowerCase().replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
    .replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[ئيى]/g,'ی').replace(/ك/g,'ک').replace(/[آإأ]/g,'ا').replace(/[\u064B-\u065F\s\u200C_\-،(),]/g,'');
  const code=x=>/^c\d+$/.test(x.id)?fa(x.id.slice(1).padStart(6,'0')):x.id;
  const metadata=x=>[x.group,code(x),fa(x.first)+' تا '+fa(x.last),x.unit==='kg'?'کیلوگرم':''].filter(Boolean).join(' · ');
  const search=(data,q)=>data.filter(x=>x.key.includes(norm(q))).sort((a,b)=>Number(norm(b.label).startsWith(norm(q)))-Number(norm(a.label).startsWith(norm(q))));
  const rowsOptions=obj=>Object.entries(obj).map(([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>').join('');
  const endpoint=(s,i)=>[s.points[0]?.values[i],s.points.at(-1)?.values[i]];
  const direction=([a,b])=>![a,b].every(Number.isFinite)?'?':a<b?'+':a>b?'-':'=';
  const signature=s=>names.map((_,i)=>direction(endpoint(s,i))).join('');
  const signs={'+':'↑ افزایش','-':'↓ کاهش','=':'= برابر','*':'همه'};
  const theory=window.ComboReading.cases();
  const apiCache=new Map();
  let catalog, byId, chooser, validate, geoPromise, request, timer, generation=0;
  let subs, state, raw, series=[], visible=[], theoryRows=[], geo=null,previousList='';
  const emptySigns='******';
  const opts=()=>({basis:state.basis,price:state.price,metric:state.sort,split:state.mode==='all'?'item':state.mode,geo,select:openRow});
  const areaText={Urban:'شهری',Rural:'روستایی',all:'شهر و روستا'};
  const values=(arr)=>arr.length?arr.join(','):'all';
  const annual=()=>catalog.years.filter(y=>y>=state.from&&y<=state.to);
  const queryString=o=>new URLSearchParams(o).toString().replaceAll('%2C',',');
  const single=()=>state.mode==='none';
  const cross=()=>state.mode==='cross';
  let crossCache, itemCount;
  const itemsMode=()=>['all','item'].includes(state.mode);
  const prices=()=>state.price?'تومان ثابت '+fa(state.price):'تومان جاری';
  const defaults=()=>({
    items:['h01'],from:1394,to:1403,provinces:[],
    deciles:[],areas:'all',basis:'household',price:1404,
    mode:'none',sort:2,kind:'expense',sign:emptySigns,
    safe:false,stable:false,validity:'possible',word:'',order:'magnitude',page:1
  });
  const title=()=>chooser.nameFor(state.items)||state.items.map(k=>byId.get(k).label).join(' + ');
  function notice(msg=''){$('info').textContent=msg;$('info').hidden=!msg}
  function restore(){
    const p=new URLSearchParams(location.search);
    if(!p.size)return defaults();
    const s=defaults();
    const pick=(k,allowed,other)=>allowed.includes(p.get(k))?p.get(k):other;
    function list(k,ok){
      if(!p.has(k)||p.get(k)==='all') return [];
      const a=[...new Set(p.get(k).split(','))];
      if(!a.every(v=>ok.has(v)))throw Error('مقدار یکی از فیلترهای پیوند معتبر نیست.');
      return a;
    }
    const ids=list('items',byId);
    if(ids.length)s.items=ids;
    for(const k of Object.keys(subs))s[k]=list(k,subs[k]);
    s.areas=pick('areas',['Rural','Urban'],'all');
    s.basis=pick('basis',['person'],'household');
    if(p.has('price')&&(p.get('price')==='0'||catalog.years.includes(+p.get('price'))))s.price=+p.get('price');
    const years=list('years',new Set(catalog.years.map(String))).map(Number).sort((a,b)=>a-b);
    if(years.length===1){
      s.to=years[0];s.from=Math.max(catalog.years[0],s.to-1);
      if(s.from===s.to)s.to++;
      notice('برای مقایسه، سال مجاور هم به تنها سال انتخابی افزوده شد.');
    }else if(years.length||p.get('years')==='all'){
      s.from=years[0]??catalog.years[0];s.to=years.at(-1)??catalog.years.at(-1);
      if(years.length>2 && years.length!==s.to-s.from+1)notice('برای خواندن روند، همهٔ سال‌های بین دو سر انتخاب شما نمایش داده می‌شوند.');
    }
    s.mode=pick('mode',modes,ids.length>1&&p.get('split')==='item'?'item':'none');
    s.pane=pick('pane',['reading','table','rank','facets'],'');
    s.kind=pick('kind',['expense','income','kg'],byId.get(s.items[0]).kind==='income'?'income':'expense');
    if(/^[0-5]$/.test(p.get('sort')))s.sort=+p.get('sort');
    if(/^[*+=-]{6}$/.test(p.get('sign')))s.sign=p.get('sign');
    s.safe=p.get('safe')==='1';s.stable=p.get('stable')==='1'||s.sign.includes('=');
    s.validity=pick('validity',['both','impossible'],'possible');
    s.word=(p.get('word')||'').slice(0,90);
    if(s.mode==='cross'){
      s.order=pick('order',['asc','desc'],'magnitude');
      if(/^[1-9]\d{0,6}$/.test(p.get('page')))s.page=+p.get('page');
    }
    return s;
  }
  function base(){
    const s=state;
    return {items:values(s.items),years:values(annual()),provinces:values(s.provinces),deciles:values(s.deciles),
      areas:s.areas,basis:s.basis};
  }
  function save(){
    const s=state;
    const params={...base(),price:s.price,mode:s.mode,sort:s.sort,kind:s.kind};
    if(s.pane)params.pane=s.pane;
    if(cross()){
      delete params.items;delete params.kind;
      params.years=s.from+','+s.to;
      if(s.page>1)params.page=s.page;
      if(s.order!=='magnitude')params.order=s.order;
    }
    if(s.sign!==emptySigns)params.sign=s.sign;
    if(s.safe)params.safe=1;
    if(s.stable)params.stable=1;
    if(s.validity!=='possible')params.validity=s.validity;
    if(s.word)params.word=s.word;
    const query=queryString(params);
    const back=new URLSearchParams(location.hash.slice(1)).get('shifts');
    history.replaceState(history.state,'','?'+query+(back?'#'+new URLSearchParams({shifts:back}):''));
    // Keep an explicit way back after a detour through another dashboard tab.
    if(single()){
      try{
        if(history.state?.list)sessionStorage.setItem('hbsir.comparison',JSON.stringify({query,back:history.state.list}));
        const saved=JSON.parse(sessionStorage.getItem('hbsir.comparison')||'null');
        previousList=saved?.query===query?saved.back:'';
      }catch{previousList=''}
    }
    $('backList').hidden=!single()||!(history.state?.list||previousList);
    const annualQuery={year:s.to,base:s.from,price:s.price,area:s.areas};
    for(const k of ['provinces','deciles'])if(s[k].length===1)annualQuery[k.slice(0,-1)]=s[k][0];
    const split=Object.hasOwn(splits,s.mode)?s.mode:validate(s.items,'none','cost')?'item':'none';
    const trendQuery=queryString({...base(),price:s.price,split,metric:'cost',style:'line'});
    window.AnalysisNav.syncCombined({query,trendQuery,annualQuery:queryString(annualQuery),year:s.price||s.to});
    $('copy').disabled=false;
  }
  function scope(k){
    const ids=state[k];
    if(!ids.length||ids.length===subs[k].size)return k==='provinces'?(cross()?'همهٔ استان‌ها':'کل کشور'):'همهٔ دهک‌ها';
    const sorted=ids.map(Number).sort((a,b)=>a-b);
    if(k==='deciles')return 'دهک '+fa(sorted.length>2&&sorted.at(-1)-sorted[0]===sorted.length-1 ? sorted[0]+' تا '+sorted.at(-1) : sorted.join('، '));
    return ids.map(id=>subs[k].get(id)).join('، ');
  }
  function context(){
    const s=state;
    return [fa(s.from)+' تا '+fa(s.to),scope('provinces'),areaText[s.areas],scope('deciles'),
      s.basis==='person'?'سالانه برای هر نفر':'سالانه برای هر خانوار',prices()].join(' · ');
  }
  function controls(){
    const s=state, hypothetical=s.mode==='theory';
    for(const k of ['from','to','basis','areas'])$(k).value=s[k];
    for(const opt of $('from').options)opt.disabled=+opt.value>=s.to;
    for(const opt of $('to').options)opt.disabled=+opt.value<=s.from;
    $('prices').value=s.price;
    $('caItems').textContent=s.mode==='all'?'همهٔ شاخص‌ها و کالاها':s.items.length>2?fmt(s.items.length)+' شاخص انتخابی':title();
    $('caItems').title=s.mode==='all'?'انتخاب از فهرست':title();
    const weightHint=$('caWeight');
    weightHint.hidden=!single()||s.items.some(k=>['net','income'].includes(k)||byId.get(k)?.kind==='income');
    weightHint.textContent=weightHint.hidden?'':s.items.every(k=>byId.get(k)?.unit==='kg')?'واحد مقدار تأمین، کیلوگرم':'مقدار و ارزش هر کیلو برای این انتخاب محاسبه نمی‌شود.';
    $('caItems').parentElement.hidden=cross();
    $('wordLabel').textContent=cross()?'نام یا کد در '+fmt(itemCount)+' قلم':'فیلتر نام یا کد';
    for(const k of Object.keys(subs)){
      const b=$(k+'Btn');b.textContent=k==='provinces'&&s[k].length>2?fmt(s[k].length)+' استان':scope(k);b.title=scope(k);
    }
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode)));
    $('patterns').hidden=single();$('rankOptions').hidden=hypothetical;$('theoryOptions').hidden=!hypothetical;
    $('patternJump').hidden=$('patterns').hidden;
    $('kindBox').hidden=!itemsMode();$('wordBox').hidden=!itemsMode()&&!cross();
    $('orderBox').hidden=!cross();$('crossOrder').value=s.order;
    $('crossGo').hidden=cross();
    $('wholeScope').hidden=true;
    $('sortMetric').value=s.sort;$('kind').value=s.kind;$('word').value=s.word;
    $('reliable').checked=s.safe;$('equal').checked=s.stable;$('validity').value=s.validity;
    $('signs').querySelectorAll('select').forEach((el,i)=>el.value=s.sign[i]);
    $('dirTitle').textContent=hypothetical?'الگوی نظری برای کالاهای دارای مقدار و مبلغ مثبت':'جست‌وجو با جهت تغییر';
    if(cross())$('dirTitle').textContent='جست‌وجوی الگو در کالا × استان × دهک';
    $('imageExport').hidden=!single();
    $('definitions').hidden=hypothetical;
    $('definitionsBody').replaceChildren();
    if(s.mode!=='all'&&!cross())for(const id of s.items){
      const x=byId.get(id);
      const para=document.createElement('p');para.textContent=x.label+' · '+metadata(x)+' — '+x.note;
      $('definitionsBody').append(para);
    }
    else $('definitionsBody').textContent='برای دیدن تعریف، پوشش و مسیر سالانه، روی ردیف هر شاخص بزنید.';
    save();
  }
  function openRow(id){
    const s=state;
    if(cross())history.replaceState({...history.state,crossRow:visible.indexOf(id)},'',location.href);
    history.pushState({list:location.search.slice(1)},'',location.href);
    if(cross()){
      s.items=[id.item];s.provinces=[id.province];s.deciles=[id.decile];s.kind='expense';
    }
    else if(itemsMode())s.items=[String(id)];
    else if(s.mode==='area')s.areas=id;
    else if(s.mode==='province'||s.mode==='decile')s[s.mode+'s']=[String(id)];
    s.mode='none';s.sign=emptySigns;s.word='';s.pane='';
    refresh(0,true);
  }
  function showReading(entry){
    const box=$('reading');box.hidden=false;
    box.innerHTML='<h3>'+esc(entry.title)+'</h3>'+entry.lines.map(s=>'<p>'+esc(s)+'</p>').join('')+
      (entry.question?'<p class="ca-question">'+esc(entry.question)+'</p>':'');
  }
  function renderTheory(){
    const s=state;
    const all=theory.filter(x=>(s.stable||!x.key.includes('='))&&match(x.key));
    const valid=all.filter(x=>x.possible).length;
    theoryRows=all.filter(x=>s.validity==='both'||x.possible===(s.validity==='possible'));
    $('resultTitle').textContent=fmt(valid)+' حالت سازگار از '+fmt(all.length)+' ترکیب';
    $('context').textContent='مبلغ قلم = کل هزینهٔ خالص × سهم اعشاری = مقدار × ارزش واحد. جهت‌ها فرضی‌اند و به فیلترهای جغرافیا و زمان وابسته نیستند.';
    $('filterMessage').textContent='بدون ثبات، ۳۶ حالت از ۶۴ ترکیب و با ثبات دقیق، ۱۷۷ حالت از ۷۲۹ ترکیب ممکن است.';
    const view=$('visual');
    view.innerHTML='';
    $('searchMatches').disabled=!valid;
    $('dataExport').disabled=!theoryRows.length;
    if(!theoryRows.length){
      if(all.length&&!valid)showReading(all[0]);
      else view.textContent='حالتی با این مشخصات پیدا نشد.';
      return;
    }
    const arrow={'+':'↑','-':'↓','=':'='};
    view.innerHTML='<div class="ca-matrix" tabindex="0"><table><thead><tr>'+[...names,'تفسیر'].map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+
      theoryRows.map((x,i)=>'<tr data-i="'+i+'">'+[...x.key].map(c=>'<td class="ca-dir" data-v="'+c+'">'+arrow[c]+'</td>').join('')+
        '<td><button>'+esc(x.title)+'</button></td></tr>').join('')+'</tbody></table></div>';
    const choose=i=>{
      const x=theoryRows[i];
      showReading(x);
      view.querySelectorAll('[data-i]').forEach(row=>row.classList.toggle('picked',row.dataset.i===String(i)));
      if(x.possible){
        const b=document.createElement('button');b.textContent='یافتن این شش جهت در همهٔ کالاها، استان‌ها و دهک‌ها';b.className='primary';
        b.onclick=()=>{state.sign=x.key;mode('cross');showFilters(true);focusPattern()};$('reading').append(b);
      }
    };
    view.querySelector('tbody').onclick=e=>{
      const row=e.target.closest('tr');
      if(row){choose(row.dataset.i);activatePane('reading',true);$('resultTitle').focus({preventScroll:true})}
    };
    choose(0);
  }
  function match(key){return [...state.sign].every((v,i)=>v==='*'||v===key[i])}

  function renderCross(){
    const s=state;
    const {rows,comparable,small,total}=window.CrossModel.find(series,s,norm(s.word));
    visible=rows;
    $('wholeScope').hidden=!(s.provinces.length||s.deciles.length||s.word);

    $('dataExport').disabled=!rows.length;
    $('context').textContent=[areaText[s.areas],scope('provinces'),scope('deciles'),'مقایسهٔ ابتدا و انتهای بازه'].join(' · ');
    $('resultTitle').textContent=fmt(rows.length)+' نتیجه در '+fmt(new Set(rows.map(r=>r.item)).size)+' قلم';
    $('filterMessage').textContent=fmt(total)+' انطباق از '+fmt(comparable)+' ترکیب قابل مقایسه · '+fmt(small)+
      ' مورد با نمونهٔ کوچک در یکی از دو سال یا هر دو'+(s.safe?' کنار گذاشته شد.':'');
    const pages=Math.max(1,Math.ceil(rows.length/window.CrossResults.pageSize));
    if(s.page>pages){s.page=pages;save()}
    if(!rows.length){
      $('visual').replaceChildren();
      $('notice').textContent=total?'همهٔ موارد منطبق هشدار نمونهٔ کوچک دارند.':
        !theory.some(x=>x.possible&&match(x.key))?'جهت‌های انتخابی برای اقلام با مبلغ و مقدار مثبت از نظر حسابی ناسازگارند.':
        comparable?'هیچ ترکیبی با این الگو پیدا نشد. برای آزاد کردن یک شرط، «همه» را انتخاب کنید.':
        'در محدودهٔ انتخابی، دادهٔ کافی برای مقایسهٔ شاخص‌های خواسته‌شده نداریم.';
      if(s.to===1404){
        $('filterMessage').textContent='';
        $('resultTitle').textContent='سال ۱۴۰۴ تفکیک کالا ندارد';
        $('notice').textContent='برای سال ۱۴۰۴ فقط خلاصهٔ خانوار موجود است. سال پایان را به ۱۴۰۳ یا پیش‌تر تغییر دهید.';
      }
      return;
    }
    window.CrossResults.render($('visual'),rows,{
      ...opts(),years:[s.from,s.to],page:s.page,order:s.order,
      changePage(page){s.page=page;save();render()},
      sort(i){s.sort=i;$('sortMetric').value=i;local()},
      filter(k,value){s[k]=[String(value)];s.pane='';controls();local();$('resultTitle').scrollIntoView({block:'start'})}
    });
  }

  const compactScreen=matchMedia('(max-width:870px)');
  function showFilters(open){
    $('comboApp').classList.toggle('filters-closed',!open);
    $('comboFilters').hidden=!open;
    $('comboPanes').querySelector('.edit-view')?.setAttribute('aria-expanded',String(open));
  }
  function closeFilters(){
    showFilters(false);
    $('comboPanes').querySelector('.edit-view')?.focus({preventScroll:true});
    if(compactScreen.matches)window.scrollTo(0,0);
  }
  function focusPattern(){
    const panel=$('comboFilters'), patterns=$('patterns');
    $('dirTitle').focus({preventScroll:true});
    if(getComputedStyle(panel).position==='sticky'){
      panel.scrollTop+=patterns.getBoundingClientRect().top-panel.getBoundingClientRect().top-10;
    }else patterns.scrollIntoView({block:'start'});
  }
  let paneFade;
  function activatePane(name, commit=false){
    const buttons=Array.from($('comboPanes').querySelectorAll('[data-result]'));
    const active=buttons.find(b=>!b.disabled&&b.dataset.result===name)||buttons.find(b=>!b.disabled);
    if(!active)return;
    for(const b of buttons)b.setAttribute('aria-pressed',String(b===active));
    const pane=active.dataset.result, changed=$('comboResult').dataset.panel!==pane;
    $('comboResult').dataset.panel=pane;
    const table=$('visual').querySelector('.cv-years');
    if(table)table.open=pane==='table';
    if(commit){
      if(compactScreen.matches&&!$('comboFilters').hidden){
        showFilters(false);
        window.scrollTo(0,0);
      }
      state.pane=active===buttons[0]?'':pane;
      save();
      if(changed&&!$('comboResult').hidden){
        paneFade?.cancel();
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
          paneFade=$(pane==='reading'?'reading':'visual').animate([{opacity:.55},{opacity:1}],{duration:150,easing:'ease-out'});
      }
    }
  }
  // The destinations depend on the comparison mode, not the network response.
  // Leave them mounted and usable while replacing the result underneath.
  function renderPanes(pending=false){
    const tabs=$('comboPanes');
    const sections=single()?[['chart','نمودار'],['table','جدول سالانه'],['reading','تفسیر']]:
      cross()?[['results','نتایج'],['facets','پراکندگی']]:
      state.mode==='theory'?[['theory','جدول حالت‌ها'],['reading','تفسیر']]:
      state.mode==='province'?[['map','نقشه'],['rank','رتبه‌بندی']]:[['rank','رتبه‌بندی']];
    const key=sections.map(([id])=>id).join('-');
    if(tabs.dataset.choices!==key){
      tabs.dataset.choices=key;
      const icons={chart:'show_chart',table:'table_chart',reading:'auto_stories',results:'list_alt',
        facets:'scatter_plot',theory:'grid_view',map:'map',rank:'format_list_numbered',filters:'tune'};
      tabs.innerHTML=[...sections,['filters','فیلترها']].map(([id,label])=>{
        const attrs=id==='filters'?'class="edit-view" aria-controls="comboFilters"':'data-result="'+id+'"';
        return '<button '+attrs+' title="'+label+'" aria-label="'+label+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+
          '<use href="/report-icons.svg?v=sidebar1#'+icons[id]+'"/></svg><span>'+label+'</span></button>';
      }).join('');
      showFilters(!$('comboApp').classList.contains('filters-closed'));
      tabs.onclick=e=>{
        const button=e.target.closest('button');
        if(!button)return;
        if(button.dataset.result)return activatePane(button.dataset.result,true);
        if(button.getAttribute('aria-expanded')==='true')return closeFilters();
        showFilters(true);
        if(compactScreen.matches&&scrollY>0)window.scrollTo(0,0);
      };
    }
    tabs.hidden=false;
    const missingMap=!pending&&state.mode==='province'&&!geo;
    const missingMatrix=!pending&&state.mode==='theory'&&!theoryRows.length;
    for(const button of tabs.querySelectorAll('[data-result]')){
      const id=button.dataset.result;
      button.disabled=(id==='map'&&missingMap)||(id==='theory'&&missingMatrix&&!$('reading').hidden)||
        (id==='reading'&&missingMatrix&&$('reading').hidden)||(id==='facets'&&!pending&&!visible.length);
    }
    activatePane(state.pane);
  }
  function render(){
    renderData();
    const help=$('visual').querySelector('.cv-detail>p.cv-muted:first-child');
    if(help)help.dataset.info='';
    renderPanes();
  }
  function renderData(){
    const s=state;
    $('comboResult').hidden=false;
    if(!cross())$('visual').replaceChildren();
    $('notice').textContent='';
    $('reading').hidden=true;$('reading').replaceChildren();
    $('filterMessage').textContent='';
    if(s.mode==='theory'){renderTheory();return}
    if(!raw)return;
    if(cross()){renderCross();return}
    $('context').textContent=context();
    if(single()){
      visible=series;
      const one=series[0];
      const read=window.ComboReading.read(one,opts());
      const totals=s.items.length===1&&['net','income'].includes(s.items[0]);
      $('resultTitle').textContent=totals?'درآمد و هزینهٔ خالص خانوار':title()+' · '+read.title;
      $('dataExport').disabled=false;
      const withoutWeight=!totals&&!one.income&&s.items.some(k=>byId.get(k)?.unit!=='kg');
      window.ComboVisual.detail($('visual'),{...one,label:title()},{...opts(),totals,withoutWeight});
      const pick=$('visual').querySelector('[data-pick-weight]');
      if(pick)pick.onclick=()=>{
        chooser.open({items:[],years:annual(),metric:'cost',split:'none'});
        $('catFilter').value='kg';
        $('catFilter').dispatchEvent(new Event('change'));
      };
      if(totals)showReading({title:'مقایسهٔ بودجهٔ کل',lines:[
        'برای بررسی سهم یک قلم از بودجه، آن را در «شاخص، کالا یا سبد» انتخاب کنید. مقدار و ارزش هر کیلوگرم فقط برای اقلام دارای وزن قابل محاسبه است.'
      ]});
      else showReading({...read,title:'خوانش تغییرات'});
      if(one.points.some(p=>!Number.isFinite(p.values[4])))$('notice').textContent='برای بخشی از بازه مبلغ قابل نمایش نیست. سال‌های انتخابی حفظ شده‌اند.';
      return;
    }
    const group=itemsMode(), q=norm(s.word);
    const candidates=series.filter(row=>!group||(
      (s.kind==='income'?row.income:s.kind==='kg'?byId.get(row.id).unit==='kg':!row.income)
      &&(!q||byId.get(row.id).key.includes(q))));
    const rate=row=>window.ComboVisual.delta(row,s.sort);
    visible=candidates.filter(row=>match(signature(row))&&(!s.safe||!row.points.some(p=>p.small)));
    visible.sort((a,b)=>(rate(b)??-Infinity)-(rate(a)??-Infinity));
    $('resultTitle').textContent=(group?s.mode==='all'?'کاوش همهٔ اقلام':'مقایسهٔ اقلام انتخابی':title())+' · '+fmt(visible.length)+' نتیجه';
    const extra=[];
    if(group){
      const ni=series.filter(x=>x.income).length;
      extra.push(fmt(series.length-ni)+' شاخص هزینه و '+fmt(ni)+' شاخص درآمد، جدا بر اساس مخرج سهم');
    }
    if(s.mode==='province'&&!geo)extra.push('نقشه بارگذاری نشد. همهٔ نتیجه‌ها در فهرست آمده‌اند.');
    $('filterMessage').textContent=extra.join(' · ');
    const unranked=visible.filter(x=>rate(x)===null).length;
    $('dataExport').disabled=!visible.length;
    if(!visible.length){
      $('notice').textContent='نتیجه‌ای با این فیلترها پیدا نشد. جهت‌های نامعلوم از شرط افزایش، کاهش و ثبات کنار می‌روند.';
      if(s.to===1404 && (s.sign[3]!=='*'||s.sign[5]!=='*'||(candidates.length&&candidates.every(x=>x.points.at(-1).values[4]===null))))
        $('notice').textContent='برای سال ۱۴۰۴ فقط خلاصهٔ خانوار داریم. برای مقایسهٔ مقدار و اقلام تفصیلی، سال پایان را به ۱۴۰۳ یا پیش‌تر تغییر دهید.';
      if(!group||s.kind!=='income'){
        if(!theory.some(x=>x.possible&&match(x.key)))$('notice').textContent+=' برای کالاهای دارای مقدار و مبلغ مثبت، این ترکیب با روابط حسابی سازگار نیست.';
      }
      return;
    }
    if(unranked)$('notice').textContent=fmt(unranked)+' ردیف برای شاخص انتخابی نرخ یا اختلاف قابل رتبه‌بندی ندارند و در انتهای فهرست آمده‌اند.';
    if(visible.every(x=>x.income)&&[3,5].includes(s.sort))$('notice').textContent='برای درآمد، مقدار و ارزش هر کیلو کاربرد ندارند. مبلغ یا سهم را انتخاب کنید.';
    window.ComboVisual.compare($('visual'),visible,opts());
  }
  async function json(path,signal){
    const res=await fetch(path,{signal});
    const data=await res.json();
    if(!res.ok||data.error)throw Error(data.error||'پاسخ معتبر دریافت نشد.');
    return data;
  }
  function displayError(err){
    showFilters(true);
    $('comboResult').hidden=true;
    $('loading').hidden=false;
    $('loading').textContent='دریافت تحلیل ممکن نشد. '+(err.message||'')+' ';
    const b=document.createElement('button');b.textContent='تلاش دوباره';b.onclick=()=>refresh();
    $('loading').append(b);
  }
  function refresh(delay=0,focus=false,retain=false){
    const n=++generation;
    clearTimeout(timer);
    request?.abort();request=null;
    raw=null;visible=[];series=[];
    if(!retain)state.page=1;
    paneFade?.cancel();
    $('comboResult').hidden=true;$('filterMessage').textContent='';
    $('loading').hidden=true;
    if(!retain)notice();
    controls();
    renderPanes(true);
    if(state.mode==='theory'){render();return}
    if(state.mode!=='all'&&!cross()){
      const invalid=validate(state.items,state.mode,'cost');
      if(invalid){showFilters(true);notice(invalid+' «شاخص، کالا یا سبد» را برای ویرایش باز کنید.');return}
    }
    const s=state;
    const params={...base(),split:s.mode==='all'?'item':s.mode};
    if(s.mode==='all')params.items='all';
    if(!single())params.years=s.from+','+s.to;
    const key=queryString(cross()?{years:params.years,areas:s.areas,basis:s.basis}:params);
    $('loading').hidden=false;$('loading').textContent='در حال دریافت داده‌های تجمیعی…';
    timer=setTimeout(async()=>{
      request=new AbortController();
      try{
        if(cross()){
          if(crossCache?.key!==key){
            const data=await json('/api/cross?'+key,request.signal);
            if(generation!==n)return;
            crossCache={key,data};
          }
          raw=crossCache.data;
          if(crossCache.price!==s.price){
            const factors=raw.years.map(y=>window.Inflation.factor(y,s.price));
            crossCache.series=window.CrossModel.prepare(raw,byId,subs.provinces,factors);
            crossCache.price=s.price;
          }
          series=crossCache.series;
          $('loading').hidden=true;
          render();
          const index=history.state?.crossRow;
          if(retain&&Number.isInteger(index))$('visual').querySelector('[data-cr-row="'+index+'"]')?.focus();
          return;
        }
        const map=s.mode==='province';
        if(map&&!geoPromise)geoPromise=json('/iran.json').catch(()=>{geoPromise=null;return null});
        const [data,shapes]=await Promise.all([apiCache.get(key)||json('/api/combined?'+key,request.signal),map?geoPromise:null]);
        if(generation!==n)return;
        if(!apiCache.has(key)){
          apiCache.set(key,data);
          if(apiCache.size>7)apiCache.delete(apiCache.keys().next().value);
        }
        geo=shapes;raw=data;
        series=data.series.map(r=>({...r,points:r.points.map(p=>{
          const k=window.Inflation.factor(p.year,s.price);
          return {...p,values:p.values.map((x,i)=>x===null||i===2||i===3?x:x*k)};
        })}));
        $('loading').hidden=true;
        render();
        if(focus){$('resultTitle').focus({preventScroll:true});$('comboResult').scrollIntoView({block:'start'})}
      }catch(err){
        if(generation===n&&err.name!=='AbortError'){raw=null;displayError(err)}
      }
    },delay);
  }
  function local(){
    state.page=1;
    save();
    if(raw||state.mode==='theory')render();
  }
  function mode(name){
    const s=state;
    if(name===s.mode)return;
    let message='';
    if(name==='province'&&s.provinces.length===1){s.provinces=[];message='برای مقایسه، همهٔ استان‌ها انتخاب شدند.'}
    if(name==='decile'&&s.deciles.length===1){s.deciles=[];message='برای مقایسه، همهٔ دهک‌ها انتخاب شدند.'}
    if(name==='area'&&s.areas!=='all'){s.areas='all';message='شهر و روستا برای مقایسه انتخاب شدند.'}
    if(name==='item')s.kind=byId.get(s.items[0]).kind==='income'?'income':'expense';
    if(name==='cross'){
      s.provinces=[];s.deciles=[];s.word='';s.kind='expense';
      if(s.sign===emptySigns&&single()){
        s.sign='**+-**';s.sort=2;
      }
    }
    s.mode=name;s.pane='';
    if(name==='none'){s.sign=emptySigns;s.word=''}
    refresh();
    if(message)notice(message);
  }
  function download(blob,name){
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download='hbsir-'+state.from+'-'+state.to+'-'+name;
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  function exportRows(){
    if(cross()){download(window.CrossModel.csv(visible,state,names),'cross.csv');return}
    const rows=[];
    if(state.mode==='theory'){
      rows.push([...names,'سازگاری','تفسیر','پرسش']);
      for(const row of theoryRows)rows.push([...[...row.key].map(c=>signs[c]),row.possible?'ممکن':'ناسازگار',row.lines.join(' '),row.question]);
    }else{
      rows.push(['شناسه','عنوان','سال','استان','محل سکونت','دهک','مبنا','سال قیمت','مخرج سهم','درآمد تومان','کل هزینهٔ خالص تومان','سهم درصد','مقدار کیلوگرم','مبلغ تومان','تومان برای هر کیلو','نمونه کوچک','توضیح']);
      for(const x of visible)for(const p of x.points){
        rows.push([itemsMode()?x.id:state.items.join(','),single()?state.items.map(k=>byId.get(k).label).join(' + '):x.label,
          p.year,state.mode==='province'?x.id:values(state.provinces),state.mode==='area'?x.id:state.areas,
          state.mode==='decile'?x.id:values(state.deciles),state.basis,state.price||'current',x.income?'income':'net',...p.values,p.small?1:0,p.note]);
      }
    }
    const text=rows.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
    download(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}),state.mode+'.csv');
  }
  function exportImage(){
    if(!single()||!visible[0])return;
    const row=visible[0], canvas=document.createElement('canvas'), c=canvas.getContext('2d');
    const unit=['تومان','تومان','درصد','کیلوگرم','تومان','تومان برای هر کیلو'];
    const heading=state.items.length>5?'سبد '+fmt(state.items.length)+' شاخص':title();
    const meta=[heading, context(),row.income?'سهم از درآمد':'سهم از کل هزینهٔ خالص'];
    const foot=['طرح هزینه و درآمد خانوار · دهک هزینهٔ خالص کشوری، جدا برای شهر و روستا',
      'زمان از چپ به راست است. هر ردیف مقیاس جداگانه دارد. خط تیره یعنی مقدار قابل نمایش نیست.'];
    if(row.points.some(p=>p.small))foot.unshift('نمونهٔ کوچک در '+row.points.filter(p=>p.small).map(p=>fa(p.year)).join('، ')+' · تفسیر با احتیاط');
    const wrap=(txt,size)=>{
      c.font=size+'px Vazirmatn';
      const lines=[''];
      for(const word of txt.split(' ')){
        if(c.measureText(lines.at(-1)+word).width>1260)lines.push('');
        lines[lines.length-1]+=word+' ';
      }
      return lines;
    };
    const lines=meta.flatMap((x,i)=>wrap(x,i===0?30:22));
    canvas.width=1400;canvas.height=720+lines.length*40+foot.length*34;
    c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);
    function write(txt,x,y,size,color='#173738',align='right'){
      c.fillStyle=color;c.direction='rtl';c.textAlign=align;c.font='600 '+size+'px Vazirmatn';c.fillText(txt,x,y);
    }
    let y=55;
    for(const [i,t] of lines.entries()){write(t,1340,y,i===0?30:22);y+=40}
    y+=18;
    write('شاخص',1340,y,22);write(fa(state.to),960,y,22,'#245757','center');write(fa(state.from),425,y,22,'#245757','center');write('تغییر',165,y,22,'#245757','center');
    for(let i=0;i<6;i++){
      y+=92;
      c.fillStyle='#dbe6e1';c.fillRect(60,y-46,1280,2);
      write(names[i],1340,y,23);write(unit[i],1340,y+29,17,'#496761');
      const [a,b]=endpoint(row,i),d=window.ComboVisual.delta(row,i);
      const n=v=>v===null?'—':fmt(v,v&&Math.abs(v)<.01?7:i===2||i===3?3:0);
      write(n(a),425,y+8,22,'#173738','center');write(n(b),960,y+8,22,'#173738','center');
      const vs=row.points.map(p=>p.values[i]),nums=vs.filter(Number.isFinite),min=Math.min(...nums),max=Math.max(...nums);
      c.strokeStyle=b<a?'#9b4620':'#00675e';c.lineWidth=3;c.beginPath();let last=false;
      for(const [j,v] of vs.entries()){
        if(!Number.isFinite(v)){last=false;continue}
        const x=555+j*270/(vs.length-1),cy=y+8+(min===max?0:26-(v-min)*52/(max-min));
        c[last?'lineTo':'moveTo'](x,cy);last=true;
        c.fillStyle=c.strokeStyle;c.fillRect(x-3,cy-3,6,6);
      }
      c.stroke();
      const direction=signature(row)[i],suffix=i===2?' واحد درصد':'٪';
      write(d===null?(direction==='?'?'—':'بدون نرخ'):fmt(Math.abs(d),Math.abs(d)<.01?6:2)+suffix,165,y,21,'#173738','center');
      write(signs[direction]||'',165,y+30,17,direction==='-'?'#9b4620':'#00675e','center');
    }
    y+=85;for(const t of foot){write(t,1340,y,18,'#496761');y+=34}
    canvas.toBlob(b=>{if(b)download(b,'combined.png')});
  }
  function init(){
    showFilters(!compactScreen.matches);
    $('showComboResult').onclick=closeFilters;
    $('patternJump').onclick=focusPattern;
    $('comboFilters').addEventListener('keydown',e=>{
      if(e.key==='Escape'&&e.target.type!=='search')closeFilters();
    });
    compactScreen.addEventListener('change',()=>showFilters(!compactScreen.matches));
    byId=new Map(catalog.items.map(x=>[x.id,x]));
    itemCount=catalog.items.filter(x=>x.kind==='item').length;
    for(const x of byId.values())x.key=norm([x.id,x.label,x.group,code(x)].join('|'));
    subs={provinces:new Map(catalog.provinces.map(x=>[String(x.id),x.label])),
      deciles:new Map(Array.from({length:10},(_,i)=>[String(i+1),'دهک '+fa(i+1)]))};
    validate=window.CategoryData.create(catalog).validate;
    chooser=window.CategoryPicker({catalog,byId,search,normalize:norm,metadata,esc,count:fmt,options:rowsOptions,splits,
      apply:({items,split})=>{
        Object.assign(state,{items,mode:split,kind:byId.get(items[0]).kind==='income'?'income':'expense',word:''});
        refresh();
      }});
    for(const y of catalog.years){
      $('from').add(new Option(fa(y),y));$('to').add(new Option(fa(y),y));
    }
    for(const y of [...window.Inflation.years].sort((a,b)=>b-a))$('prices').add(new Option('ثابت '+fa(y),y));
    $('prices').add(new Option('جاری','0'));
    names.forEach((name,i)=>{
      $('sortMetric').add(new Option(name,i));
      const label=document.createElement('label'),sel=document.createElement('select');
      for(const k of ['*','+','-','='])sel.add(new Option(signs[k],k));
      sel.id='direction'+i;
      sel.onchange=()=>{
        state.sign=state.sign.slice(0,i)+sel.value+state.sign.slice(i+1);
        if(sel.value==='=')state.stable=$('equal').checked=true;
        local();
      };
      label.append(name,sel);$('signs').append(label);
    });
    const output=$('caOutput');
    document.addEventListener('click',e=>{
      if(!output.open)return;
      if(!output.contains(e.target))output.open=false;
      else if(e.target.closest('button')){output.open=false;output.querySelector('summary').focus({preventScroll:true})}
    });
    output.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&output.open){e.stopPropagation();output.open=false;output.querySelector('summary').focus()}
    });
    output.addEventListener('focusout',e=>{if(e.relatedTarget&&!output.contains(e.relatedTarget))output.open=false});
    $('caItems').onclick=()=>chooser.open({items:state.items,years:annual(),metric:'cost',split:Object.hasOwn(splits,state.mode)?state.mode:'none'});
    $('crossGo').onclick=()=>mode('cross');
    $('crossOrder').onchange=e=>{state.order=e.target.value;local()};
    $('wholeScope').onclick=()=>{state.provinces=[];state.deciles=[];state.word='';controls();local()};
    for(const k of Object.keys(subs))$(k+'Btn').onclick=()=>window.openBasketSubset(k,{state,subs,fmt,norm,esc,refresh});
    $('cancelSubset').onclick=()=>$('subset').close();
    for(const k of ['from','to','basis','areas','prices'])$(k).onchange=e=>{
      state[k==='prices'?'price':k]=['basis','areas'].includes(k)?e.target.value:+e.target.value;
      refresh(140);
    };
    $('modes').onclick=e=>{if(e.target.dataset.mode)mode(e.target.dataset.mode)};

    $('resetAll').disabled=false;
    $('resetAll').onclick=()=>{history.pushState(null,'',location.href);state={...defaults(),provinces:[],deciles:[],areas:'all'};refresh()};
    $('clearSigns').onclick=()=>{state.sign=emptySigns;controls();local()};
    $('searchMatches').onclick=()=>{state.kind='kg';state.word='';state.safe=false;mode('all')};
    $('word').oninput=e=>{state.word=e.target.value;local()};
    $('kind').onchange=e=>{state.kind=e.target.value;local()};
    $('sortMetric').onchange=e=>{state.sort=+e.target.value;local()};
    $('reliable').onchange=e=>{state.safe=e.target.checked;local()};
    $('equal').onchange=e=>{
      state.stable=e.target.checked;
      if(!state.stable)state.sign=state.sign.replaceAll('=','*');
      controls();local();
    };
    $('validity').onchange=e=>{state.validity=e.target.value;local()};
    $('dataExport').onclick=exportRows;$('imageExport').onclick=exportImage;
    $('backList').onclick=()=>{
      if(history.state?.list)history.back();
      else if(previousList){history.pushState(null,'','?'+previousList);reload()}
    };
    $('about').onclick=()=>$('helpCombo').showModal();$('closeHelp').onclick=()=>$('helpCombo').close();
    $('copy').onclick=async()=>{
      try{await navigator.clipboard.writeText(location.href);notice('پیوند با همین انتخاب‌ها کپی شد.')}
      catch{notice('کپی خودکار ممکن نشد. نشانی را از نوار مرورگر کپی کنید.')}
    };
    function reload(){
      notice();
      try{state=restore()}catch(err){state=defaults();notice(err.message+' وضعیت اولیه نمایش داده می‌شود.')}
      if(state.price&&!window.Inflation.years.includes(state.price)){state.price=0;notice('شاخص قیمت دریافت نشد. مبلغ‌ها به قیمت جاری نمایش داده می‌شوند.')}
      refresh(0,false,true);
    }
    window.addEventListener('popstate',reload);
    $('boot').hidden=true;$('comboApp').hidden=false;
    reload();
  }
  Promise.all([json('/api/catalog'),window.Inflation.ready.catch(()=>null)]).then(([data])=>{
    catalog=data;init();
  }).catch(err=>{
    console.error(err);
    $('boot').hidden=false;
    $('boot').textContent='آماده‌سازی تحلیل ممکن نشد. ';
    const retry=document.createElement('button');retry.textContent='تلاش دوباره';retry.onclick=()=>location.reload();$('boot').append(retry);
  });
})();
