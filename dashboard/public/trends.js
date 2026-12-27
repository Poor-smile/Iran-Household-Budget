(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = text => String(text ?? '').replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const fa = number => String(number).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const count = n => n == null ? '—' : n.toLocaleString('fa-IR');
  const normalize = value => String(value).toLowerCase().replace(/[۰-۹]/g, s=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(s))
    .replace(/[٠-٩]/g,s=>'٠١٢٣٤٥٦٧٨٩'.indexOf(s)).replace(/[ئيى]/g,'ی').replace(/ك/g,'ک')
    .replace(/[آإأ]/g,'ا').replace(/[\u064B-\u065F\s\u200C_\-،(),]/g,'');
  const icon = name => `<svg aria-hidden="true" class="ms icon" viewBox="0 0 24 24"><use href="/report-icons.svg?v=portal110#${name}"/></svg>`;
  const cross = icon('close');
  const numericSort = (a,b) => a-b;
  const ranges = years => {
    const groups = [];
    for (const y of years) {
      const current = groups.at(-1);
      if (current && current[1] === y-1) current[1] = y;
      else groups.push([y,y]);
    }
    return groups.map(([a,b]) => a===b ? fa(a) : fa(a)+' تا '+fa(b)).join('، ');
  };
  const labels = {
    split:{none:'یک روند ترکیبی',area:'شهر و روستا',province:'استان',decile:'دهک هزینه',item:'شاخص و کالا'},
    metric:{cost:'مبلغ',quantity:'مقدار',share:'سهم'},
    basis:{household:'هر خانوار',person:'هر نفر'},
    areas:{Urban:'شهری',Rural:'روستایی'},
    style:{line:'خطی',bar:'ستونی',area:'سطحی',map:'نقشه'}
  };
  const deciles = Array.from({length:10},(_,i)=>i+1);
  const pickerMap = {items:'indicators',provinces:'provinces'};
  let chooser, canCombine, quickPick, validateSelection;
  const mapView={mode:'level',year:null,item:null,restart:false,resume:null,focus:null,decile:null};
  let userStyle=Object.hasOwn(labels.style,new URLSearchParams(location.search).get('style'));
  const isMap=()=>state.style==='map';
  const shownDeciles=()=>isMap() && mapView.decile ? [mapView.decile] : state.deciles;
  const shownIds=()=>isMap() && mapView.item && mapView.item!=='combined'?[mapView.item]:state.items;
  const shownItems=()=>shownIds().map(id=>byId.get(id));
  let catalog, byId, provinces, state, rawResponse, response, pending, timer, toastTimer;
  let priceYears, pricesReady, priceWarning='';
  const recent=new Map();
  let revision=0;
  const activePrice = ()=>state.metric==='cost' ? state.price : 0;
  let chosen = new Set(), activeItem;
  const selectedItems = ()=>state.items.map(id=>byId.get(id));
  const options = obj => Object.entries(obj).map(([v,label])=>`<option value="${v}">${label}</option>`).join('');
  const toast = msg => {
    clearTimeout(toastTimer);
    $('toast').textContent = msg;
    $('toast').hidden = false;
    toastTimer = setTimeout(()=>{ $('toast').hidden = true; },3600);
  };
  function preset(name) {
    const income = ['Cash_Aid','Cash_Interest','Cash_Rent','Cash_Retirement','Cash_Transfer','Cash_Home_Production'];
    return {
      items:name==='meat'?['c11211','c11212']:name==='income' ? income : [name==='turkey' ? catalog.turkey : name==='housing'?'housing':name==='energy'?'energy':'net'],
      years:catalog.years.filter(y=>y>=1394 && y<=1403),
      provinces:[],deciles:[],areas:['Urban','Rural'],
      split:name==='meat'?'province':name==='income' ? 'item' : 'area',
      metric:['turkey','meat'].includes(name) ? 'quantity' : 'cost',
      basis:name==='meat'?'person':'household',style:name==='meat'?'map':'line',price:0
    };
  }
  function fromURL() {
    const query = new URLSearchParams(location.search);
    const config = preset(query.get('example'));
    const dims = {items:[...byId.keys()],years:catalog.years,provinces:[...provinces.keys()],deciles,areas:Object.keys(labels.areas)};
    for (const [k,allowed] of Object.entries(dims)) {
      if (!query.has(k)) continue;
      const raw = query.get(k);
      if (raw==='all' && k!=='items') {
        config[k] = k==='years' || k==='areas' ? [...allowed] : [];
        continue;
      }
      const arr = [...new Set(raw.split(',').filter(Boolean))].map(s=>typeof allowed[0]==='number'? Number(s) : s);
      if (arr.some(v=>!allowed.includes(v)) || (!arr.length && k!=='items')) throw new Error('invalid');
      config[k] = k==='years' || k==='deciles' ? arr.sort(numericSort) : arr;
    }
    for (const k of ['style','metric','basis','split']) {
      if (Object.hasOwn(labels[k],query.get(k))) config[k]=query.get(k);
    }
    if (config.metric==='share') config.basis='household';
    if (config.style==='map') {
      if (['change','previous'].includes(query.get('mapMode'))) mapView.mode=query.get('mapMode');
      if (config.years.includes(Number(query.get('frame')))) mapView.year=Number(query.get('frame'));
      if (query.has('focus') && provinces.has(Number(query.get('focus')))) mapView.focus=Number(query.get('focus'));
      mapView.item=query.get('mapItem');
      const selected=Number(query.get('mapDecile'));
      if (config.deciles.length>1 && config.deciles.includes(selected)) mapView.decile=selected;
    }
    const price=Number(query.get('price'));
    // Keep an inactive price choice without blocking a share/quantity chart on CPI.
    if (catalog.years.includes(price)) config.price=price;
    else if (price!==0) priceWarning='سال قیمت ثابت در دسترس نیست. مبالغ به قیمت جاری نمایش داده می‌شوند.';
    if (query.get('coverage')==='available') config.coverage='available';
    return config;
  }
  function queryString(includeDisplay=true) {
    const query = new URLSearchParams();
    for (const [key,x] of Object.entries(state)) {
      if (!includeDisplay && (key==='style'||key==='price')) continue;
      query.set(key,Array.isArray(x) ? (!x.length && key!=='items' ? 'all' : x.join(',')) : x);
    }
    if (isMap()) {
      if (includeDisplay) {
        query.set('mapMode',mapView.mode);
        if (mapView.year) query.set('frame',mapView.year);
        if (mapView.focus!=null) query.set('focus',mapView.focus);
        if (mapView.decile) query.set('mapDecile',mapView.decile);
        if (state.items.length>1) query.set('mapItem',mapView.item);
      } else {
        query.set('items',shownIds().join(','));
        query.set('split','province');
        if (mapView.decile) query.set('deciles',mapView.decile);
        if (shownIds().length===1) query.delete('coverage');
      }
    }
    return query.toString().replaceAll('%2C',',');
  }
  let origin=new URLSearchParams(location.hash.slice(1)).get('overview');
  let priorAnnual;
  function save() {
    const query=queryString();
    const year=isMap() && mapView.year || state.years.at(-1);
    const linked=new URLSearchParams({year});
    if (state.years.length===2 && state.years[0]<year) linked.set('base',state.years[0]);
    const limits=[];
    const focused=isMap() && mapView.year && state.provinces.length>1 && state.provinces.includes(mapView.focus);
    if (focused) limits.push(provinces.get(mapView.focus));
    for (const [key,values,name] of [['province',focused?[mapView.focus]:state.provinces,'استان'],['decile',shownDeciles(),'دهک'],['area',state.areas,'محل سکونت']]) {
      if (values.length===1) linked.set(key,values[0]);
      else if (values.length>1 && key!=='area') limits.push('همهٔ '+name+'‌ها');
    }
    if (state.years.length>1) limits.unshift('سال '+fa(linked.get('year')));
    if (activePrice()) linked.set('price',activePrice());
    if (shownIds().length===1) {
      const id=shownIds()[0];
      if (id==='income' || byId.get(id).kind==='income') linked.set('group','sources');
      if (['net','income'].includes(id) || state.metric==='share' && ['housing','energy','h01'].includes(id))
        linked.set('metric',id==='h01'?'food':id);
    }
    if (origin!==null && priorAnnual) {
      // Changing one chart filter must not erase unrelated annual choices.
      const saved=new URLSearchParams(origin);
      for (const key of ['year','base','province','decile','area','price','group','metric']) {
        if (linked.get(key)===priorAnnual.get(key)) continue;
        if (linked.has(key)) saved.set(key,linked.get(key)); else saved.delete(key);
      }
      origin=saved.toString();
    }
    priorAnnual=linked;
    const back=new URLSearchParams(location.hash.slice(1)).get('shifts');
    const extra=new URLSearchParams(origin===null?{}:{overview:origin});
    if(back)extra.set('shifts',back);
    history.replaceState(null,'','?'+query+(extra.size?'#'+extra:''));
    window.AnalysisNav.syncTrends({query,linked,limits,year:activePrice()||year,origin});
  }
  const codeOf = x => /^c\d+$/.test(x.id) ? fa(x.id.slice(1).padStart(6,'0')) : x.id;
  const metadata = x => `${x.group} · ${codeOf(x)} · ${fa(x.first)} تا ${fa(x.last)}${x.unit==='kg'?' · کیلوگرم':''}`;
  const search = (data, input) => {
    const q = normalize(input);
    if (!q) return data;
    const exact=[],prefix=[],main=[],other=[];
    for (const x of data) {
      if (!x.key.includes(q)) continue;
      if (x.id==='c'+q || normalize(codeOf(x))===q || normalize(x.label)===q) exact.push(x);
      else if (normalize(x.label).startsWith(q)) prefix.push(x);
      else if (normalize(x.label).includes(q)) main.push(x);
      else other.push(x);
    }
    return [...exact,...prefix,...main,...other];
  };
  function chips(key) {
    const isItem = key==='items';
    const list = state[key];
    const root = $(pickerMap[key]);
    root.querySelector('.clear').hidden = !list.length;
    root.querySelector('.chips').innerHTML = list.map(id=>{
      const label = esc(isItem ? byId.get(id).label : provinces.get(id));
      const remove = `<button data-remove="${esc(id)}" aria-label="حذف ${label}"><span>${label}</span>${cross}</button>`;
      return isItem ? `<div class="selected">${remove}<button data-define="${esc(id)}" aria-label="تعریف و اجزای ${label}">تعریف و اجزا</button></div>` : remove;
    }).join('');
    if (!isItem) root.querySelector('input').placeholder = list.length ? 'افزودن استان' : 'همهٔ استان‌ها';
    const category=isItem && chooser.nameFor(list);
    if(isItem){
      $('itemCaption').textContent=itemCaption();
      $('itemsInput').title=$('itemCaption').textContent;
      $('itemsInput').setAttribute('aria-label',itemCaption()+(list.length?'، انتخاب شاخص و کالا':''));
      $('itemDetailsPanel').hidden=!list.length;
      $('itemDetailsPanel').querySelector('summary').textContent=list.length>1 ? 'تعریف و ویرایش '+count(list.length)+' قلم' : 'تعریف و اجزا';
    }
    root.querySelector('.hint').textContent = isItem
      ? (category?'دستهٔ «'+category+'» · ':'')+(list.length>1 ? count(list.length)+(isMap()?' شاخص انتخابی':state.split==='item'?' شاخص جداگانه':' شاخص در یک سبد') : category?'یک شاخص':'')
      : list.length ? count(list.length)+' استان انتخاب شده' : '';
  }
  function buildIndicators() {
    const root=$('indicators');
    root.innerHTML=`<div class="item-picker-head">
      <button id="itemsInput" class="searchbox" aria-label="انتخاب شاخص و کالا" aria-haspopup="dialog" aria-controls="categoryDialog">
        ${icon('grid_view')}
        <span id="itemCaption">انتخاب شاخص و کالا</span> ${icon('arrow_back_ios_new')}</button>
      </div>
      <details id="itemDetailsPanel"><summary>تعریف و ویرایش اقلام</summary>
        <div class="chips"></div><button class="clear" aria-label="پاک کردن همهٔ شاخص‌ها و کالاها">پاک کردن همه</button>
      </details><div data-info class="hint"></div>`;
    chooser=window.CategoryPicker({catalog,byId,search,normalize,metadata,esc,count,options,
      splits:labels.split,apply:selection=>{
        mapView.item=null;
        Object.assign(state,selection);
        change(0);
      }});
    root.querySelectorAll('[aria-haspopup]').forEach(button=>button.onclick=()=>chooser.open(state));
    root.querySelector('.clear').onclick=()=>{remember('اقلام پاک شدند.');state.items=[];change();$('itemsInput').focus();};
    root.querySelector('.chips').onclick=e=>{
      const button=e.target.closest('button');
      if (!button) return;
      if (button.dataset.define) definition(button.dataset.define);
      else {remember('قلم حذف شد.');state.items=state.items.filter(x=>x!==button.dataset.remove);change();(root.querySelector('[data-remove]')||$('itemsInput')).focus();}
    };
  }
  function buildProvincePicker() {
    const key='provinces', root=$(key), data=catalog.provinces, title='استان';
    root.innerHTML = `<div class="field-title"><label for="${key}Input">${title}</label>
      <button class="clear">همهٔ استان‌ها</button></div>
      <div class="searchbox">${icon('search')}
        <input id="${key}Input" autocomplete="off" type="search" role="combobox" aria-controls="${key}List" aria-expanded="false" aria-autocomplete="list">
        <button aria-label="فهرست ${title}">${icon('expand_more')}</button>
      </div>
      <div class="menu" tabindex="-1" id="${key}List" role="listbox" aria-label="${title}" aria-multiselectable="true" hidden></div>
      <div class="chips"></div><div data-info class="hint"></div>`;
    const input=root.querySelector('input'), menu=root.querySelector('.menu'), box=root.querySelector('.searchbox');
    let index=-1;
    function position() {
      if (menu.hidden) return;
      const rect=box.getBoundingClientRect();
      const bounds=(narrowFilters.matches?root.closest('.filter-scroll'):$('controls')).getBoundingClientRect();
      const viewport=window.visualViewport;
      const top=rect.top-Math.max(viewport?.offsetTop||0,bounds.top)-8;
      const bottom=Math.min(viewport?viewport.offsetTop+viewport.height:innerHeight,bounds.bottom)-rect.bottom-8;
      const above=bottom<215 && top>bottom;
      menu.style.maxHeight=Math.max(60,Math.min(335,above?top:bottom))+'px';
      menu.style.top=above?'auto':(box.offsetTop+box.offsetHeight+5)+'px';
      menu.style.bottom=above?(root.clientHeight-box.offsetTop+5)+'px':'auto';
    }
    function close() {
      menu.hidden=true;
      input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
      index=-1;
    }
    function open() {
      const result=search(data,input.value);
      let start=0;
      function more() {
        const batch=result.slice(start,start+75);
        menu.insertAdjacentHTML('beforeend',batch.map((x,i)=>`<button role="option" aria-selected="${state[key].includes(x.id)}" tabindex="-1"
          data-id="${esc(x.id)}" id="${key}-option-${start+i}"><span class="tick">${icon('check')}</span>
          <span><strong>${esc(x.label)}</strong></span></button>`).join(''));
        start+=batch.length;
      }
      menu.innerHTML=input.value.trim() ? (result.length?'':'<p>نتیجه‌ای پیدا نشد.</p>') :
        '<button role="option" aria-selected="'+(!state[key].length)+'" tabindex="-1" data-id="all" id="provinceAll">کل کشور</button>';
      more();
      menu.onscroll=()=>{
        if (start<result.length && menu.scrollHeight-menu.scrollTop-menu.clientHeight<140) more();
      };
      menu.hidden=false;
      menu.scrollTop=0;
      input.setAttribute('aria-expanded','true');
      input.removeAttribute('aria-activedescendant');
      index=-1;
      position();
    }
    function toggle(raw) {
      const id=Number(raw);
      const list=state[key];
      const added=!list.includes(id);
      const keep=!menu.hidden, prior=menu.scrollTop;
      state[key]=raw==='all'?[]:added ? [...list,id] : list.filter(x=>x!==id);
      input.value='';
      close();
      change();
      if(keep && raw!=='all') {
        open();
        menu.scrollTop=prior;
        const chosen=menu.querySelector('[data-id="'+id+'"]');
        if(chosen){
          index=[...menu.children].indexOf(chosen);
          input.setAttribute('aria-activedescendant',chosen.id);
          chosen.classList.add('active');
          chosen.scrollIntoView({block:'nearest'});
        }
      }
      if (added) {
        const c = root.querySelector('.chips');
        c.scrollTop=c.scrollHeight;
      }
    }
    input.onfocus=open;
    input.onclick=()=>{ if (menu.hidden) open(); };
    input.oninput=open;
    input.onkeydown=e=>{
      if (e.key==='Tab')close();
      if (e.key==='Escape' && !menu.hidden) { e.preventDefault(); close(); return; }
      if (!['ArrowDown','ArrowUp','Enter'].includes(e.key)) return;
      e.preventDefault();
      if (menu.hidden) open();
      const buttons=menu.querySelectorAll('button');
      if (!buttons.length) return;
      if (e.key==='Enter') return toggle(buttons[Math.max(index,0)].dataset.id);
      index=e.key==='ArrowDown'? (index+1)%buttons.length : index<=0 ? buttons.length-1 : index-1;
      buttons.forEach((b,i)=>b.classList.toggle('active',i===index));
      input.setAttribute('aria-activedescendant',buttons[index].id);
      buttons[index].scrollIntoView({block:'nearest'});
    };
    box.querySelector('button').onclick=()=>{ if (!menu.hidden) close(); else {input.focus();open();} };
    menu.onmousedown=e=>e.preventDefault();
    menu.onclick=e=>{ const button=e.target.closest('[data-id]'); if (button) toggle(button.dataset.id); };
    root.querySelector('.clear').onclick=()=>{ state[key]=[];input.value='';close();change(); };
    root.querySelector('.chips').onclick=e=>{
      const button=e.target.closest('button');
      if (!button) return;
      toggle(button.dataset.remove);
    };
    document.addEventListener('pointerdown',e=>{ if (!menu.contains(e.target) && !box.contains(e.target)) close(); });
    root.addEventListener('focusout',e=>{ if (!box.contains(e.relatedTarget)) close(); });
    window.addEventListener('resize',position);
    window.visualViewport?.addEventListener('resize',position);
    window.addEventListener('scroll',position,{passive:true});
    root.closest('.filter-scroll').addEventListener('scroll',position,{passive:true});
    $('controls').addEventListener('scroll',position,{passive:true});
  }

  function definition(id) {
    activeItem=byId.get(id);
    chosen=new Set();
    $('itemTitle').textContent=activeItem.label;
    $('itemDetails').innerHTML=`<p class="hint">${esc(metadata(activeItem))}</p><p>${esc(activeItem.note||activeItem.label)}</p>`;
    $('components').hidden=!activeItem.children?.length;
    $('childSearch').value='';
    if (!$('components').hidden) renderChildren();
    $('definition').showModal();
    $('definition').scrollTop=0;
  }
  function renderChildren() {
    const result=search(activeItem.children.map(id=>byId.get(id)),$('childSearch').value);
    $('allChildren').textContent=($('childSearch').value ? 'انتخاب نتایج' : 'انتخاب همه')+' ('+count(result.length)+')';
    $('allChildren').disabled=!result.length;
    $('childList').innerHTML=result.map(x=>`<label>
      <input type="checkbox" value="${esc(x.id)}" ${chosen.has(x.id)?'checked':''}>
      <span>${esc(x.label)} <bdi class="hint">${esc(codeOf(x))}</bdi>
      ${x.note?`<small>${esc(x.note)}</small>`:''}</span></label>`).join('') || '<p>نتیجه‌ای پیدا نشد.</p>';
    $('childList').scrollTop=0;
    updateChildren();
  }
  function updateChildren() {
    const total=state.items.filter(x=>x!==activeItem.id && !chosen.has(x)).length+chosen.size;
    $('chosen').textContent=(chosen.size?count(chosen.size)+' جزء جایگزین این شاخص می‌شود.':'اجزای دلخواه را انتخاب کنید.')+(total>100?' مقایسه تا ۱۰۰ شاخص ممکن است.':'');
    const ids=[...new Set(state.items.flatMap(x=>x===activeItem.id?[...chosen]:[x]))];
    const canWeigh=ids.every(id=>byId.get(id).unit==='kg');
    const metric=state.metric==='quantity'&&!canWeigh?'cost':state.metric;
    const message=chosen.size?validateSelection(ids,'none',metric):'';
    $('replaceSum').textContent='جمع · '+({quantity:'کیلوگرم',cost:'تومان',share:'درصد'})[metric];
    $('replaceItems').textContent='جداگانه ('+count(total)+' سری)';
    $('replaceSum').disabled=!chosen.size || total>1200 || Boolean(message);
    if(message)$('chosen').textContent+=' '+message;
    $('replaceItems').disabled=!chosen.size || total>100;
  }
  function replaceChildren(split) {
    state.items=[...new Set(state.items.flatMap(x=>x===activeItem.id ? [...chosen] : [x]))];
    state.split=split;
    if (state.metric==='quantity' && selectedItems().some(x=>x.unit!=='kg')) state.metric='cost';
    $('definition').close();
    change();
  }
  async function loadPrices() {
    try {
      await window.Inflation.ready;
      priceYears=window.Inflation.years.filter(Number.isInteger).sort((a,b)=>b-a);
    } catch {
      priceYears=[];
    }
    for (const year of priceYears) $('price').add(new Option(fa(year),year));
    if (state.price && !priceYears.includes(state.price)) {
      state.price=0;
      priceWarning='سال قیمت ثابت در دسترس نیست. مبالغ به قیمت جاری نمایش داده می‌شوند.';
      save();
    }
    renderPrice();recap();
  }
  function renderPrice() {
    const cost=state.metric==='cost';
    $('priceMode').parentElement.hidden=!cost;
    const year=activePrice();
    $('currentPrice').disabled=$('fixedPrice').disabled=$('price').disabled=!cost || !priceYears?.length;
    $('currentPrice').setAttribute('aria-pressed',cost && !year);
    $('fixedPrice').setAttribute('aria-pressed',Boolean(year));
    $('fixedYear').hidden=!year || !priceYears;
    if (year && priceYears) $('price').value=year;
    const hint=$('priceHint');
    hint.toggleAttribute('data-info',!cost);
    hint.classList.toggle('warn',cost && (priceYears?.length===0 || Boolean(priceWarning)));
    if (!cost) hint.textContent='تعدیل تورم فقط برای مبالغ کاربرد دارد.';
    else if (!priceYears) hint.textContent='';
    else if (!priceYears.length) hint.textContent='جدول تورم بارگذاری نشد. مبالغ به قیمت جاری نمایش داده می‌شوند.';
    else hint.textContent=priceWarning;
  }
  function setPrice(year) {
    if (state.metric!=='cost' || (year && !priceYears?.includes(year)) || (state.price===year && !priceWarning)) return;
    holdViewport();
    state.price=year;
    priceWarning='';
    save();
    renderPrice();
    recap();
    if (rawResponse) showResult(true);
  }
  function buildControls() {
    $('currentPrice').onclick=()=>setPrice(0);
    $('fixedPrice').onclick=()=>setPrice(Number($('price').value));
    $('price').onchange=e=>setPrice(Number(e.target.value));
    buildIndicators();
    buildProvincePicker();
    $('compare').innerHTML=options(labels.split);
    $('compare').onchange=e=>chooseSplit(e.target.value);
    quickPick=window.QuickPick?.({catalog,byId,search,normalize,esc,
      selectOnly,selectProvinces:ids=>{state.provinces=ids.slice();change();},
      compareProvinces:()=>chooseSplit('province',true)});
    for (const [id,key,title] of [['measure','metric','سنجه'],['basis','basis','مبنای محاسبه'],['areas','areas','محل سکونت']]) {
      const pairs=Object.entries(labels[key]);
      if (key==='areas') pairs.unshift(['all','هر دو']);
      $(id).innerHTML=`<div class="field-title">${title}</div><div class="seg" role="group" aria-label="${title}">${pairs.map(([v,label])=>`<button data-${key}="${v}">${label}</button>`).join('')}</div><div data-info class="hint"></div>`;
      $(id).onclick=e=>{
        const value=e.target.closest('button')?.dataset[key];
        if (!value) return;
        const selected=key==='areas' ? state.areas.length===2?'all':state.areas[0] : state[key];
        if (selected===value && response) return;
        if (key==='areas') state.areas=value==='all'?Object.keys(labels.areas):[value];
        else state[key]=value;
        if (state.metric==='share') state.basis='household';
        change();
      };
    }
    $('deciles').innerHTML=`<div class="field-title">دهک هزینه<button class="clear">همهٔ دهک‌ها</button></div>
      <div class="dec-grid">${deciles.map(v=>`<button data-decile="${v}" aria-label="دهک ${fa(v)}">${fa(v)}</button>`).join('')}</div>`;
    $('deciles').onclick=e=>{
      const button=e.target.closest('button');
      if (!button) return;
      const v=Number(button.dataset.decile);
      if (!v) state.deciles=[];
      else if (state.deciles.includes(v)) state.deciles=state.deciles.filter(d=>d!==v);
      else {
        state.deciles.push(v);
        state.deciles.sort(numericSort);
      }
      mapView.decile=null;
      change();
    };
    const yearOptions=options(Object.fromEntries(catalog.years.map(y=>[y,fa(y)])));
    $('years').innerHTML=`<div><div class="field-title">بازهٔ زمانی <small id="length"></small></div>
        <div class="range"><label>از <select id="start">${yearOptions}</select></label><label>تا <select id="end">${yearOptions}</select></label></div>
        <div class="presets"><button data-last="5">۵ سال آخر</button><button data-last="10">۱۰ سال آخر</button><button data-last="all">همه</button></div></div>
        <details id="yearPicks"><summary>سال‌های ناپیوسته</summary>
        <div class="years-grid">${catalog.years.map(y=>`<button data-year="${y}">${fa(y)}</button>`).join('')}</div>
        <button data-last="fill" class="clear">پر کردن فاصلهٔ بین سال‌ها</button></details>`;
    $('years').onchange=e=>{
      let a=Number($('start').value), b=Number($('end').value);
      if (a>b) { if (e.target.id==='start') b=a; else a=b; }
      state.years=catalog.years.filter(y=>y>=a && y<=b);
      change();
    };
    $('years').onclick=e=>{
      const button=e.target.closest('button');
      if (!button) return;
      const {year,last}=button.dataset;
      if (last) {
        state.years=period(last);
        $('years').querySelector('details').open=false;
      } else {
        const y=Number(year);
        if (state.years.includes(y)) {
          if (state.years.length===1) return toast('حداقل یک سال انتخاب کنید.');
          state.years=state.years.filter(x=>x!==y);
        } else state.years=[...state.years,y].sort(numericSort);
      }
      change();
    };
    $('style').onclick=e=>{
      const button=e.target.closest('button');
      if (!button) return;
      if(narrowFilters.matches)filters(false);
      userStyle=true;
      if (state.style===button.dataset.style) return;
      if (isMap() || button.dataset.style==='map') {
        if (isMap()) mapView.resume=window.TrendMap.currentYear();
        state.style=button.dataset.style;
        mapView.restart=isMap() && mapView.year===null && mapView.resume===null;
        return change(0);
      }
      holdViewport();
      state.style=button.dataset.style;save();press('style',state.style);
      if (response) draw(true);
    };
    $('mapItem').onchange=e=>{mapView.item=e.target.value;change();};
    $('mapDecade').onclick=()=>{
      const active=shownItems();
      const start=Math.max(...active.map(x=>x.first)), end=Math.min(...active.map(x=>x.last));
      const years=catalog.years.filter(y=>y>=start && y<=end).slice(-10);
      if (!years.length) return toast('این اقلام سال مشترک ندارند. یک قلم را انتخاب کنید.');
      if (years.length<10) toast('برای این انتخاب فقط '+count(years.length)+' سال مشترک وجود دارد.');
      remember('بازهٔ نقشه تغییر کرد.');
      mapView.year=null;
      mapView.restart=true;
      state.years=years;
      change(0);
    };
  }
  function prepareMapChoice() {
    if (state.deciles.length<2 || !state.deciles.includes(mapView.decile)) mapView.decile=null;
    $('chartCompare').hidden=isMap();
    $('mapChoice').hidden=!isMap() || state.items.length<2;
    $('seeResult').textContent='نمایش نتیجه';
    if (!isMap()) return;
    if (state.provinces.length && !state.provinces.includes(mapView.focus)) mapView.focus=state.provinces[0];
    if (!state.years.includes(mapView.year)) mapView.year=null;
    const items=selectedItems();
    if (items.length<2) {mapView.item=null;return;}
    const combined=canCombine(state.items,state.metric);
    if (!state.items.includes(mapView.item) && !(combined && mapView.item==='combined'))
      mapView.item=combined && state.split!=='item'?'combined':state.items[0];
    const select=$('mapItem');
    select.replaceChildren();
    if (combined) select.add(new Option('جمع '+count(items.length)+' قلم انتخابی','combined'));
    for (const item of items) select.add(new Option(item.label,item.id));
    select.value=mapView.item;
  }
  function press(key,value) {
    document.querySelectorAll(`[data-${key}]`).forEach(b=>b.setAttribute('aria-pressed', Array.isArray(value)?value.includes(Number(b.dataset[key])):b.dataset[key]===value));
  }
  function coverage() {
    const items=shownItems();
    const available=(x,y)=>x.first<=y && x.last>=y;
    const missing=items.filter(x=>!state.years.some(y=>available(x,y)));
    const boxes=[$('coverage'),$('coverageHint')];
    boxes.forEach(el=>{el.hidden=!missing.length;});
    if (!missing.length) return;
    const common=catalog.years.filter(y=>items.every(x=>available(x,y)));
    const none=missing.length===items.length;
    const target=none && common.length ? common.slice(-10) :
      [...new Set([...state.years,...missing.map(x=>x.last)])].sort(numericSort);
    const separate=state.split!=='item' && !common.length && items.length<=100;
    const action=(separate?'مقایسهٔ جداگانه در ':target.length===1?'نمایش سال ':'نمایش سال‌های ')+ranges(target);
    const message=(missing.length===1 ? missing[0].label : count(missing.length)+' شاخص انتخابی')+
      ' در بازهٔ انتخابی داده ندارد.'+(missing.length!==1 ? '' :
      missing[0].first===missing[0].last ? ' فقط برای سال '+fa(missing[0].first)+' در دسترس است.' :
      ' پوشش داده از '+fa(missing[0].first)+' تا '+fa(missing[0].last)+' است.');
    boxes.forEach(el=>{
      el.hidden=false;
      el.innerHTML=esc(message)+' <button>'+esc(action)+'</button>';
      el.querySelector('button').onclick=()=>{
        state.years=target;
        if (separate) {state.split='item';mapView.item=null;}
        change(0);
      };
    });
  }
  function renderControls() {
    renderPrice();
    quickPick?.render(state);
    const groupLabel=state.items.length>1 && state.items.length<=100 && canCombine(state.items,state.metric);
    for (const option of $('compare').options) {
      option.disabled=Boolean(validateSelection(state.items,option.value,state.metric)) && option.value!==state.split;
      option.textContent=labels.split[option.value]+(groupLabel && !['item','none'].includes(option.value)?' · جمع اقلام':'');
    }
    $('basketCoverage').hidden=!isItemBasket();
    $('availableCodes').checked=state.coverage==='available';
    chips('items');chips('provinces');
    coverage();
    $('compare').value=state.split;
    press('decile',state.deciles);
    $('deciles').querySelector('.clear').setAttribute('aria-pressed',!state.deciles.length);
    press('areas',state.areas.length===2?'all':state.areas[0]);
    press('metric',state.metric);
    press('basis',state.basis);
    press('style',state.style);
    const kg=state.items.length>0 && selectedItems().every(x=>x.unit==='kg');
    document.querySelector('[data-metric="quantity"]').disabled=!kg;
    const metricHint=$('measure').querySelector('.hint');
    metricHint.removeAttribute('data-info');
    metricHint.id='weightHint';
    metricHint.textContent=kg || !state.items.length ? '' : 'مقدار فقط برای اقلام دارای وزن در دسترس است.';
    document.querySelector('[data-metric="quantity"]').setAttribute('aria-describedby','weightHint');
    $('changingBasket').hidden=state.coverage!=='available'||shownIds().length<2||(!isMap()&&state.split==='item');
    $('basis').hidden=state.metric==='share';
    $('start').value=state.years[0];$('end').value=state.years.at(-1);
    press('year',state.years);
    updatePeriod();
    recap();
  }
  function itemCaption(){
    const n=state.items.length;
    return n ? (chooser.nameFor(state.items)||byId.get(state.items[0]).label)+(n>1?' · '+count(n)+' قلم':'') : 'انتخاب شاخص و کالا';
  }
  function period(last){
    if(last==='fill') return catalog.years.filter(y=>y>=state.years[0]&&y<=state.years.at(-1));
    if(last==='all') return [...catalog.years];
    const items=shownItems();
    return catalog.years.filter(y=>items.every(x=>x.first<=y&&x.last>=y)).slice(-Number(last));
  }
  function updatePeriod(){
    const chosen=shownItems();
    const gaps=catalog.years.filter(y=>chosen.some(x=>x.first>y||x.last<y));
    for(const id of ['start','end']){
      for(const o of $(id).options){
        o.textContent=fa(o.value)+(gaps.includes(+o.value)?' *':'');
        o.title=gaps.includes(+o.value)?'پوشش بعضی اقلام ناقص است':'';
      }
    }
    $('length').textContent=count(state.years.length)+' سال'+(gaps.length?' · * پوشش ناقص':'');
    for(const b of document.querySelectorAll('#years [data-last]')){
      const key=b.dataset.last, ys=period(key);
      if(key==='fill'){
        b.hidden=ys.length===state.years.length;
        continue;
      }
      b.disabled=!ys.length;
      b.textContent=key==='all'?'همه':count(+key)+' سال آخر';
      b.hidden=key!=='all'&&ys.length<+key;
      b.title=ys.length?ranges(ys):'سال مشترک وجود ندارد';
      b.setAttribute('aria-label',b.textContent+'، '+b.title);
      b.setAttribute('aria-pressed',String(ys.join()===state.years.join()));
    }
    const affected=state.years.filter(y=>gaps.includes(y));
    $('affectedYears').textContent=affected.length?'پوشش ناقص در '+ranges(affected)+'، ترکیب سبد ممکن است تغییر کند.':'همهٔ اقلام دورهٔ انتخابی را پوشش می‌دهند.';
    $('moreCount').textContent=state.coverage==='available'?' · ۱ شرط فعال':'';
    const recent=period(10);
    $('mapDecade').title=recent.length?ranges(recent):'بدون سال مشترک';
    $('mapDecade').textContent=recent.length ? ranges(recent) : '۱۰ سال اخیر';
    $('mapDecade').setAttribute('aria-label','سال‌های اخیر نقشه، '+$('mapDecade').title);
  }
  function recap(){
    if(!chooser||!window.filterRecap)return;
    const def=preset(), [ys,area,geo,dec]=scope();
    const clear=(key,extra)=>()=>{state[key]=def[key];extra?.();change(0);};
    const lines=[
      {label:itemCaption(),target:'#itemsInput',active:state.items.join()!==def.items.join()},
      {label:labels.metric[state.metric],target:'#measure [aria-pressed=true]',active:state.metric!==def.metric},
      {label:ys,target:'#start',active:state.years.join()!==def.years.join()},
      {label:state.provinces.length>2?count(state.provinces.length)+' استان':geo,target:'#provincesInput',
        active:!!state.provinces.length,clear:state.provinces.length?clear('provinces'):undefined},
      {label:area,target:'#areas [aria-pressed=true]',active:state.areas.length===1,clear:state.areas.length===1?clear('areas'):undefined},
      {label:dec,target:'#deciles .dec-grid button',active:!!state.deciles.length,clear:state.deciles.length?clear('deciles',()=>mapView.decile=null):undefined}
    ];
    if(state.metric!=='share')lines.push({label:labels.basis[state.basis],target:'#basis [aria-pressed=true]',active:state.basis!==def.basis});
    if(state.metric==='cost')lines.push({label:activePrice()?'ثابت '+fa(state.price):'قیمت جاری',target:'#priceMode [aria-pressed=true]',active:!!activePrice()});
    if(state.coverage==='available')lines.push({label:'کدهای موجود',target:()=>{$('trendMore').open=true;$('availableCodes').focus();},active:true,clear:()=>{delete state.coverage;change(0)}});
    window.filterRecap('#showFilters',lines);
  }
  let undoTimer;
  function remember(message){
    const previous=structuredClone(state), map={...mapView}, priorOrigin=origin;
    const undo=$('trendUndo');
    clearTimeout(undoTimer);
    undo.querySelector('span').textContent=message;
    undo.querySelector('button').onclick=()=>{
      state=previous;Object.assign(mapView,map);origin=priorOrigin;
      undo.hidden=true;change(0);
      ($('controls').classList.contains('open')?$('itemsInput'):$('showFilters')).focus({preventScroll:true});
    };
    undo.hidden=false;
    undoTimer=setTimeout(()=>{undo.hidden=true},10000);
  }
  function scope() {
    return [
      ranges(state.years)+(state.years.at(-1)-state.years[0]+1!==state.years.length?' ('+count(state.years.length)+' سال انتخابی)':''),
      state.areas.length===2?'شهر و روستا':labels.areas[state.areas[0]],
      state.provinces.length?state.provinces.map(id=>provinces.get(id)).join('، ')+(state.provinces.length>1&&!isMap()&&state.split!=='province'?' با هم':''):'کل کشور',
      shownDeciles().length?'دهک '+ranges(shownDeciles())+(shownDeciles().length>1 && (isMap() || state.split!=='decile')?' با هم':''):'همهٔ دهک‌ها'
    ];
  }
  function notice(msg,retry=false,calculating=false) {
    $('chartStatus').toggleAttribute('data-calculating',calculating);
    $('chartStatus').textContent=msg;
    if (retry) {
      const button=document.createElement('button');
      button.textContent='تلاش دوباره';button.onclick=()=>change();
      $('chartStatus').append(button);
    }
  }
  function selectOnly(id) {
    if (!byId.has(id)) return;
    if (state.items.length===1 && state.items[0]===id && response) return;
    remember('انتخاب قبلی جایگزین شد.');
    state.items=[id];
    mapView.item=null;
    if (validateSelection([id],state.split,state.metric)) {
      state.metric='cost';
      toast('برای این قلم سنجه به مبلغ تغییر کرد.');
    }
    change();
  }
  function chooseSplit(split,bringIntoView=false) {
    if (!isMap() && state.split===split && response && !bringIntoView) return;
    if (isMap()) {
      mapView.resume=window.TrendMap.currentYear();
      state.style='line';
    }
    state.split=split;
    change(160,bringIntoView);
  }
  function invalidSelection(error) {
    const items=selectedItems();
    const names=items.length===2?items.map(x=>x.label).join(' و '):'';
    notice((names?names+' — ':'')+error);
    const fix=(label,action)=>{
      const button=document.createElement('button');
      button.textContent=label;
      button.onclick=action;
      $('chartStatus').append(button);
    };
    if (items.length===2) for (const item of items) {
      fix('فقط '+item.label,()=>selectOnly(item.id));
    }
    if (state.split!=='item' && !validateSelection(state.items,'item',state.metric))
      fix('نمایش جداگانهٔ شاخص‌ها',()=>chooseSplit('item'));
    if (!validateSelection(state.items,state.split,'cost') && state.metric!=='cost')
      fix('نمایش مبلغ',()=>{state.metric='cost';change(0);});
    fix('ویرایش انتخاب‌ها',()=>chooser.open(state));
  }
  function isItemBasket() {
    return shownIds().length>1 && (isMap()||state.split!=='item') && shownItems().every(x=>x.kind==='item');
  }
  // Only successful, unadjusted responses stay in this tab. The exact API
  // query preserves item order and includes map overrides and coverage rules.
  function fetchTrends(key) {
    if (pending?.key===key) return pending.promise;
    pending?.controller.abort();
    const controller=new AbortController();
    const promise=fetch('/api/trends?'+key,{signal:controller.signal}).then(async res=>{
      const data=await res.json();
      if (!res.ok || data.error) return {error:data.error || 'محاسبهٔ این ترکیب ممکن نیست.'};
      if (!controller.signal.aborted) {
        recent.set(key,{data,expires:performance.now()+30000});
        if (recent.size>12) recent.delete(recent.keys().next().value);
      }
      return data;
    }).finally(()=>{
      if (pending?.controller===controller) pending=null;
    });
    pending={key,controller,promise};
    return promise;
  }
  // Keep the viewport anchored to the controls while a tall result is replaced
  // by a short one. Only reserve space already visible, then release on return.
  function holdViewport(){
    const root=$('workbench');
    if(root.hidden || scrollY<=0)return;
    root.style.minHeight=Math.ceil(innerHeight-root.getBoundingClientRect().top)+'px';
  }
  function releaseViewport(){
    $('workbench').style.removeProperty('min-height');
  }
  function change(delay=320,bringIntoView=false) {
    // Invalidate immediately, but wait for rapid edits to settle before
    // replacing an in-flight request: the user may return to the same query.
    const current=++revision;
    clearTimeout(timer);
    holdViewport();
    window.TrendMap.hide();
    prepareMapChoice();
    if (!isItemBasket()) delete state.coverage;
    const invalid=validateSelection(shownIds(),isMap()?'province':state.split,state.metric);
    const key=queryString(false);
    const cached=recent.get(key);
    if (cached && cached.expires<=performance.now()) recent.delete(key);
    if (invalid) {
      pending?.controller.abort();
      pending=null;
    } else if (!delay || recent.has(key) || pending?.key===key) load();
    else timer=setTimeout(load,delay);
    // On first paint the validated query is already in flight while search
    // keys, category controls and their event handlers are initialized.
    if (!chooser) {
      for (const x of [...catalog.items,...catalog.provinces]) {
        x.key=normalize([x.label,x.id,x.group||'',codeOf(x)].join('|'));
      }
      buildControls();
      events();
      $('startup').hidden=true;
      $('workbench').hidden=false;
    }
    save();renderControls();
    rawResponse=response=null;
    $('scope').innerHTML=scope().map(x=>`<span>${esc(x)}</span>`).join('');
    $('plot').hidden=$('values').hidden=true;
    $('viewValues').disabled=true;
    $('csv').disabled=$('png').disabled=$('copy').disabled=$('outputToggle').disabled=true;
    $('fileScope').textContent='';
    $('warnings').textContent=$('subtitle').textContent='';
    $('chartTitle').textContent=state.items.length===1?byId.get(state.items[0]).label:'روند سالانه';
    if (!state.items.length) return notice('شاخص یا کالایی را از تنظیمات نمودار انتخاب کنید.');
    if (invalid) return invalidSelection(invalid);
    notice('در حال محاسبهٔ روند…',false,true);
    async function load() {
      try {
        const result=recent.get(key)?.data || fetchTrends(key);
        if (state.metric==='cost') pricesReady??=loadPrices();
        const [data]=await Promise.all([result,isMap()?window.TrendMap.load():null,activePrice()?pricesReady:null]);
        if (current!==revision) return;
        if (data.error) return notice(data.error);
        rawResponse=data;
        showResult();
        if (bringIntoView && !$('plot').hidden && $('plot').getBoundingClientRect().bottom>innerHeight) {
          $('chartTitle').focus({preventScroll:true});
          $('chartTitle').scrollIntoView({block:'start'});
          const guide=$('plot').querySelector('button');
          if (innerHeight<650 && guide?.getBoundingClientRect().bottom>innerHeight)
            guide.scrollIntoView({block:'nearest'});
        }
      } catch(error) {
        if (current===revision) {
          console.error(error);
          notice('روند دریافت نشد. اتصال به سرویس را بررسی کنید.',true);
        }
      }
    }
  }
  function showResult(keepSelection=false) {
    // Always derive the selected constant-price series from the original annual values.
    response=rawResponse;
    if (activePrice()) {
      try {
        response=window.Inflation.adjust(rawResponse,state.price);
      } catch {
        state.price=0;
        priceWarning='تعدیل تورم انجام نشد. مبالغ به قیمت جاری نمایش داده می‌شوند.';
        save();
        renderPrice();recap();
      }
    }
    if (shownIds().length===2 && shownIds().includes('c11211') && shownIds().includes('c11212'))
      response={...response,title:({quantity:'مقدار تأمین',cost:'هزینهٔ',share:'سهم'})[state.metric]+' گوشت گوسفند، بز، گاو و گوساله'};
    const category=chooser.nameFor(shownIds());
    if (category) response={...response,title:'دستهٔ «'+category+'» · '+response.title};
    if (state.split==='item' && !isMap() && !category && response.series.length===2 &&
        state.metric==='cost' && ['income','net'].every(id=>response.series.some(s=>s.id===id))) {
      const area=state.areas.length===1 ? ' '+labels.areas[state.areas[0]] : '';
      response={...response,title:'درآمد و هزینهٔ خالص'+(state.basis==='household'?' خانوار':' سرانه')+area};
    }
    $('chartTitle').textContent=response.title.replace(/\b\d+\b/g,fa);
    $('copy').disabled=false;
    notice('');
    table();
    draw(keepSelection);
  }
  function draw(keepSelection=false) {
    const decision=globalThis.DashkitCharts?.select({
      periods:response.years,values:response.series.flatMap(s=>s.points.map(p=>p.value)),
      seriesCount:response.series.length,unit:response.unit,share:state.metric==='share'
    });
    if(!isMap() && !userStyle && decision && decision.type!=='table'){
      const recommended=decision.type.startsWith('bar-')?'bar':'line';
      if(state.style!==recommended){
        state.style=recommended;
        press('style',state.style);
        save();
      }
    }
    $('subtitle').textContent=window.trendSubtitle(response,state.style);
    $('png').disabled=true;
    if (isMap()) {
      $('plot').hidden=true;
      const year=keepSelection?window.TrendMap.currentYear():mapView.year??mapView.resume;
      window.TrendMap.show(response,catalog.provinces,{
        deciles:[...state.deciles],mapDecile:mapView.decile,metric:state.metric,
        onDecile:value=>{
          mapView.decile=state.deciles.includes(value)?value:null;
          change();
        },
        year,mode:mapView.mode,still:mapView.year!==null,restart:mapView.restart,focus:mapView.focus,
        update:(mode,year,focus)=>{mapView.mode=mode;mapView.year=year;mapView.focus=focus;save();}
      });
      mapView.restart=false;
      mapView.resume=null;
      $('png').disabled=false;
      return;
    }
    if (!response.series.some(s=>s.points.some(p=>Number.isFinite(p.value)))) {
      $('plot').hidden=true;
      notice('برای این انتخاب مقداری ثبت نشده یا قابل نمایش نیست.');
      const groups=new Map();
      for (const point of rows()) {
        const key=point.warning || 'داده‌ای در دسترس نیست';
        if (!groups.has(key)) groups.set(key,new Set());
        groups.get(key).add(point.year);
      }
      const summary=document.createElement('ul');
      summary.className='missing-years';
      for (const [reason,years] of groups) {
        const li=document.createElement('li');
        const label=document.createElement('strong');
        label.textContent=ranges([...years].sort((a,b)=>a-b));
        li.append(label,' · '+reason);
        summary.append(li);
      }
      $('chartStatus').append(summary);
      if (response.series.length>1) {
        const link=document.createElement('button');
        link.textContent='مشاهدهٔ علت برای هر گروه';
        link.onclick=()=>$('viewValues').click();
        $('chartStatus').append(link);
      }
      return;
    }
    try {
      $('plot').hidden=false;
      window.drawTrends($('plot'),response,{style:state.style,price:activePrice(),keepSelection});
      $('png').disabled=false;
    } catch (error) {
      console.error(error);
      notice('نمودار رسم نشد. جدول سالانه در دسترس است.',true);
    }
  }

  function rows() {
    return response.series.flatMap(s=>s.points.map(p=>{
      const warnings=[p.reason];
      if (p.n!=null && p.n<30) warnings.push('نمونه کمتر از ۳۰ خانوار');
      if (p.reporters!=null && p.reporters<30) warnings.push('کمتر از ۳۰ گزارش‌دهنده');
      return {...p,label:s.label,warning:warnings.filter(Boolean).join('، ')};
    })).sort((a,b)=>b.year-a.year);
  }
  function valueText(v) {
    if (!Number.isFinite(v)) return '—';
    const digits=state.metric==='cost'?0:state.metric==='share'?3:5;
    return v.toLocaleString('fa-IR',v && Math.abs(v)<Math.pow(10,-digits) ? {maximumSignificantDigits:3}:{maximumFractionDigits:digits});
  }
  function paragraphs(arr) {
    return arr.map(s=>s.length>450?`<details><summary>جزئیات محاسبه و فهرست اقلام</summary><p>${esc(s)}</p></details>`:`<p>${esc(s)}</p>`).join('');
  }
  function table() {
    const points=rows();
    const reporters=points.some(p=>p.reporters!=null);
    const warning=points.some(p=>p.warning);
    $('viewValues').disabled=false;
    $('values').hidden=false;
    $('tableNote').textContent=(isMap()?'مقادیر سالانهٔ استان‌ها · ':'')+count(points.length)+' ردیف · '+response.unit;
    $('tableContext').textContent=[$('chartTitle').textContent,response.subtitle,...scope()].join(' · ');
    $('rows').innerHTML=`<table><thead><tr><th>سال</th><th>گروه</th><th>${esc(response.unit)}</th><th>خانوار نمونه</th>
      ${reporters?'<th>گزارش‌دهنده</th>':''}${warning?'<th>ملاحظه</th>':''}</tr></thead><tbody>
      ${points.map(p=>`<tr><td>${fa(p.year)}</td><td>${esc(p.label)}</td>
        <td><bdi dir="ltr">${valueText(p.value)}</bdi></td><td class="sample-count"><span aria-hidden="true">خانوار نمونه </span>${count(p.n)}</td>
        ${reporters?`<td class="report-count"><span aria-hidden="true">گزارش‌دهنده </span>${count(p.reporters)}</td>`:''}
        ${warning?`<td class="reason warn">${esc(p.warning)}</td>`:''}</tr>`).join('')}
      </tbody></table>`;
    $('rows').scrollTop=0;
    const exportScope=isMap()?'جدول، مقدار هر سال را نشان می‌دهد. فایل CSV تغییرات مربوط به حالت نقشه را هم دارد.':
      response.series.length>1?'جدول و فایل CSV گروه‌های پنهان نمودار را هم نشان می‌دهند.':'';
    $('tableScope').textContent=exportScope;
    $('tableScope').hidden=!exportScope;
    $('fileScope').textContent=exportScope||'جدول سالانه و تصویر نمودار';
    $('csv').title=exportScope||'دریافت جدول CSV';
    $('csv').setAttribute('aria-describedby','fileScope');
    $('footnotes').innerHTML=paragraphs([
      'تعداد خانوارها پیش از وزن‌دهی است. خط تیره یعنی مقدار در دسترس نیست یا برای آن ردیف کاربرد ندارد.',
      ...(reporters?['گزارش‌دهنده خانواری است که برای این قلم گزارش معتبر دارد.']:[])
    ]);
    const alerts=response.notes.filter(note=>/نمونه|کمتر از|ناکافی|ناقص|پنهان|محدودیت پوشش/.test(note));
    $('warnings').toggleAttribute('data-info',!alerts.length);
    $('warnings').innerHTML=paragraphs(alerts.length?alerts:response.notes);
    if($('pageGuide')?.open)window.refreshTrendNotes?.();
    $('csv').disabled=$('outputToggle').disabled=false;
  }
  function csv() {
    if (!response) return;
    const ids=shownIds().join(',');
    const values=[['سال','گروه','مقدار','واحد','تعداد خانوار نمونه','تعداد گزارش‌دهنده','ملاحظه','عنوان','مبنا','دامنه','مقایسه','شناسه شاخص‌ها'],
      ...rows().map(p=>[p.year,p.label,p.value,response.unit,p.n,p.reporters,p.warning,response.title,response.subtitle,response.scope,labels.split[isMap()?'province':state.split],ids])];
    if (isMap()) {
      const data=window.MapData.prepare(response,catalog.provinces,mapView.mode);
      const index=new Map(data.frames.flatMap(f=>f.rows.map(r=>[f.year+'/'+r.label,[f.baseYear,r.base,r.delta,r.display,r.reason]])));
      values[0].push('سال مبنا','مقدار مبنا','تغییر نسبت به مبنا','مقدار روی نقشه','ملاحظهٔ مقایسه','واحد تغییر','واحد نقشه');
      for (const row of values.slice(1)) row.push(...index.get(row[0]+'/'+row[1]),response.unit==='درصد'?'واحد درصد':response.unit,data.unit);
    }
    const csv=values.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');
    a.href=url;
    const priceTag=activePrice() ? '-price-'+activePrice() : '';
    const tag=shownIds().length===1?shownIds()[0]:isMap()?'basket-'+shownIds().length:'trends';
    const mapTag=isMap()?'-map-'+mapView.mode:'';
    a.download=`HBSIR-${tag}${mapTag}-${state.metric}-${state.years[0]}-${state.years.at(-1)}${priceTag}.csv`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function reset() {
    remember('دامنه بازنشانی شد.');
    const {style,split}=state;
    state={...preset(),style,split};
    mapView.item=mapView.year=mapView.resume=mapView.decile=mapView.focus=null;
    mapView.restart=false;
    mapView.mode='level';
    priceWarning='';
    $('price').selectedIndex=0;
    document.querySelectorAll('.picker input').forEach(input=>{input.value='';});
    $('yearPicks').open=false;
    $('itemDetailsPanel').open=false;
    change(0);
  }
  const narrowFilters=matchMedia('(max-width:870px)');
  function filters(open) {
    holdViewport();
    $('controls').classList.toggle('open',open);
    $('controls').classList.toggle('closed',!open&&!narrowFilters.matches);
    $('showFilters').setAttribute('aria-expanded',open);
  }
  function events() {
    window.addEventListener('scroll',()=>{if(scrollY<=0)releaseViewport()},{passive:true});
    window.addEventListener('resize',releaseViewport);
    window.addEventListener('DOMContentLoaded',recap,{once:true});
    $('availableCodes').onchange=e=>{
      if (e.target.checked) state.coverage='available';
      else delete state.coverage;
      change();
    };
    $('about').disabled=false;
    window.refreshTrendNotes=()=>{
      $('notes').innerHTML=paragraphs([
        'منبع، طرح هزینه و درآمد خانوار مرکز آمار ایران است. سال‌ها شمسی‌اند. برای ۱۴۰۴ فایل خلاصه در دسترس است و تفکیک بعضی شاخص‌ها وجود ندارد.',
        'در داشبورد می‌توانید استان و نوع سکونت شهری یا روستایی را انتخاب کنید. در فایل ۱۴۰۴، شناسهٔ آماری خانوار شامل نوع سکونت، استان، شهرستان، خوشه و ردیف خانوار است. کد پستی یا گشت پستی مستند در فایل وجود ندارد. وجود کد شهرستان به‌تنهایی نمایندگی نمونه را در آن سطح تضمین نمی‌کند.',
        'هر خانوار با وزن نمونه‌گیری خود وارد محاسبه می‌شود. در میانگین خانوار، جمع وزن‌دار شاخص بر جمع وزن خانوارها تقسیم می‌شود. در میانگین سرانه، مخرج جمع وزن‌دار اعضای خانوارهاست. برای درآمد فقط نمونهٔ دارای اطلاعات معتبر درآمد لحاظ می‌شود.',
        activePrice()
          ? 'مبالغ به تومان ثابت سال '+fa(state.price)+' نمایش داده می‌شوند. مبلغ جاری هر سال در نسبت شاخص قیمت سال انتخابی به شاخص قیمت همان سال ضرب می‌شود.'
          : state.metric==='cost'
            ? 'مبالغ سالانه از ریال به تومان جاری تبدیل شده‌اند. تغییرات مبلغ اسمی است و اثر تورم از آن حذف نشده است.'
            : 'تعدیل تورم روی سهم‌ها و مقادیر وزنی اعمال نمی‌شود.',
        'سهم هزینه از هزینهٔ خالص و سهم درآمد از کل درآمد همان گروه محاسبه می‌شود.',
        'در نقشه، هر استان با وزن‌های همان استان محاسبه می‌شود. رنگ مقدار با پنج گروه از کل مقادیر معتبر دوره تعیین می‌شود. تغییر، اختلاف مقدار با سال شروع یا سال تقویمی قبل است. مرز رنگ روشن و تیره در حالت تغییر، صدک شصتم اندازهٔ تغییرات غیرصفر کل دوره است. سبز افزایش، نارنجی کاهش، هاشور نشانهٔ نبود داده و خاکستری ساده نشانهٔ استان انتخاب‌نشده است.',
        'دهک‌ها بر اساس هزینهٔ خالص خانوار به تفکیک شهر و روستا در هر سال تعیین می‌شوند. دهک ۱ کم‌هزینه‌ترین گروه است. برش‌های دارای کمتر از ۵ خانوار پنهان می‌شوند. برای کمتر از ۳۰ خانوار با احتیاط تفسیر کنید.',
        'در «شاخص و کالا» اقلام را انتخاب کنید. برای جمع، «یک روند ترکیبی» و برای مقایسه، «جداگانه برای هر شاخص» را انتخاب کنید. دسته‌های شخصی در همین مرورگر ذخیره می‌شوند. پیوند نمودار شامل شناسهٔ اقلام است. نام دسته در پیوند ذخیره نمی‌شود، اما در تصویر و CSV می‌آید.',
        ...(response?.notes||[])
      ]);
    };
    if($('pageGuide')?.open)window.refreshTrendNotes();
    $('about').onclick=()=>{
      window.refreshTrendNotes();
      $('method').showModal();$('method').scrollTop=0;
    };
    $('close').onclick=()=>$('method').close();
    $('hideDefinition').onclick=()=>$('definition').close();
    $('childSearch').oninput=renderChildren;
    $('childList').onchange=e=>{
      if (e.target.checked) chosen.add(e.target.value); else chosen.delete(e.target.value);
      updateChildren();
    };
    $('allChildren').onclick=()=>{
      $('childList').querySelectorAll('input').forEach(input=>chosen.add(input.value));
      renderChildren();
    };
    $('noChildren').onclick=()=>{ chosen.clear(); renderChildren(); };
    $('replaceSum').onclick=()=>replaceChildren('none');
    $('replaceItems').onclick=()=>replaceChildren('item');
    const compactOutput=matchMedia('(max-width:870px)');
    const trigger=$('outputToggle'),optionsPanel=$('outputOptions');
    function files(open,restore=false) {
      trigger.setAttribute('aria-expanded',String(open));
      optionsPanel.hidden=compactOutput.matches&&!open;
      if(restore)trigger.focus({preventScroll:true});
    }
    files(false);
    compactOutput.addEventListener('change',()=>files(false));
    trigger.onclick=()=>files(optionsPanel.hidden);
    trigger.parentElement.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&compactOutput.matches&&!optionsPanel.hidden){
        e.stopPropagation();
        files(false,true);
      }
    });
    function closeFiles(e){
      if(compactOutput.matches&&!optionsPanel.hidden&&!trigger.parentElement.contains(e.target))files(false);
    }
    document.addEventListener('pointerdown',closeFiles);
    document.addEventListener('focusin',closeFiles);
    optionsPanel.addEventListener('click',e=>{
      if(compactOutput.matches&&e.target.closest('button'))files(false,true);
    });
    $('copy').onclick=async()=>{
      const url=new URL(location.href);
      if (isMap() && window.TrendMap.currentYear()) url.searchParams.set('frame',window.TrendMap.currentYear());
      try { await navigator.clipboard.writeText(url.href);toast('پیوند با همین تنظیمات کپی شد.'); }
      catch { toast('برای کپی پیوند، نشانی صفحه را از نوار مرورگر بردارید.'); }
    };
    $('png').onclick=async()=>{
      try {await (isMap()?window.TrendMap.exportPNG():window.exportTrendPNG());}
      catch {toast('تصویر آماده نشد. دوباره تلاش کنید.');}
    };
    $('csv').onclick=csv;
    $('reset').onclick=reset;
    filters(!narrowFilters.matches);
    narrowFilters.addEventListener('change',()=>filters(!narrowFilters.matches));
    $('controls').addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!e.defaultPrevented){
        filters(false);$('showFilters').focus({preventScroll:true});
      }
    });
    $('showFilters').onclick=()=>filters(!$('controls').classList.contains('open'));
    $('seeResult').onclick=()=>{
      filters(false);
      $('showFilters').focus({preventScroll:true});
    };
  }
  async function start() {
    try {
      const result=await fetch('/api/catalog');
      if (!result.ok) throw new Error('Catalog unavailable');
      catalog=await result.json();
      const {validate}=window.CategoryData.create(catalog);
      validateSelection=validate;
      canCombine=(ids,metric)=>!validate(ids,'province',metric);
      byId=new Map(catalog.items.map(x=>[x.id,x]));
      provinces=new Map(catalog.provinces.map(x=>[x.id,x.label]));
      const openDefinition=location.hash==='#definitions';
      try { state=fromURL(); }
      catch { state=preset();toast('بخشی از پیوند معتبر نبود. تنظیمات اولیه نمایش داده شد.'); }
      change(0);
      if (openDefinition && state.items.length) definition(state.items[0]);
    } catch (error) {
      console.error(error);
      $('startup').hidden=false;
      $('startup').innerHTML='دریافت فهرست شاخص‌ها ممکن نشد. <button>تلاش دوباره</button>';
      $('startup').querySelector('button').onclick=()=>location.reload();
    }
  }
  start();
})();

