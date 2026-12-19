(() => {
  'use strict';
  const nav=document.getElementById('dashboardNav');
  const pages=[
    ['landing','خانه','home'],['trends','کاوش روندها','show_chart'],['combined','تحلیل ترکیبی','analytics'],
    ['shifts','تغییر سبد','compare_arrows'],['home','بودجه به تفکیک','dashboard'],['inflation','تورم','trending_up']
  ];
  const views=new Map([['home','جمع‌بندی'],['mix','هزینه و درآمد'],['geo','استان‌ها'],['trend','سال و دهک'],['table','جدول']]);
  const trendsPath='/trends.html';
  const links=new Map();
  const currentLabel=document.createElement('span');
  currentLabel.className='nav-current';
  document.querySelector('.dashboard-brand').after(currentLabel);
  const labels=new Map(pages.map(([id,label])=>[id,label]));
  const activePage=()=>document.body.dataset.page==='landing'?'landing':location.pathname==='/shifts.html'?'shifts':location.pathname==='/combined.html'?'combined':location.pathname==='/inflation.html'?'inflation':
    document.getElementById('workbench')?'trends':new URLSearchParams(location.search).get('tab')||'home';
  const source=()=>new URLSearchParams(location.hash.slice(1));
  const originContext=params=>params.has('origin')?{overview:params.get('origin')}:{};
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  // Nested state is a query only. Every path stays on the dashboard.
  const path=(route,query,context={})=>{
    const params=new URLSearchParams(query).toString().replaceAll('%2C',',');
    const hash=new URLSearchParams(context).toString();
    return route+(params?'?'+params:'')+(hash?'#'+hash:'');
  };
  function routes({current,annualQuery,annualContext,trends,inflation,combined}) {
    // A year explicitly picked in the inflation table belongs to that page.
    // Contextual links beside a chart keep the price/comparison year instead.
    if (inflation && current!=='inflation') {
      try {
        const preferred=sessionStorage.getItem('hbsir.inflationYear');
        if (/^1[34]\d{2}$/.test(preferred)) {
          const target=new URL(inflation,location.origin);
          target.searchParams.set('year',preferred);
          inflation=target.href;
        }
      } catch { /* Browser storage is optional. */ }
    }
    combined=combined||source().get('combined')||annualContext?.trends||'';
    const shifts=source().get('shifts');
    const context=shifts?{shifts}:{};
    const comboLink=path('/combined.html',combined,context);
    const shiftLink=path('/shifts.html',shifts||(current==='combined'?annualContext?.combined:combined));
    function keepShifts(href){
      if(!shifts)return href;
      const url=new URL(href,location.origin),hash=new URLSearchParams(url.hash.slice(1));
      hash.set('shifts',shifts);url.hash=hash.toString();return url.href;
    }
    const annual=views.has(current);
    currentLabel.textContent=annual?labels.get('home')+' / '+views.get(current):labels.get(current)||'';
    for (const [id,link] of links) {
      const active=id===(annual?'home':current);
      const href=id==='landing'?'/':active ? location.href : id==='shifts'?shiftLink:id==='combined'?comboLink:id==='trends'?keepShifts(trends):id==='inflation'?keepShifts(inflation):
        path('/overview',annualQuery,{...annualContext,...context});
      if (active) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
      link.href=href;
    }
  }
  const symbol=name=>'<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/report-icons.svg?v=sidebar1#'+name+'"/></svg>';
  nav.replaceChildren();
  for (const [id,label,icon] of pages) {
    if (id==='inflation') {
      const heading=document.createElement('span');
      heading.className='nav-section';
      heading.setAttribute('aria-hidden','true');
      nav.append(heading);
    }
    const link=document.createElement('a');
    link.dataset.destination=id;
    if (id==='home') link.id='overview';
    if (id==='trends') link.className='explore';
    link.setAttribute('aria-label',label);
    link.innerHTML=symbol(icon)+'<span>'+label+'</span>';
    links.set(id,link);
    nav.append(link);
  }
  // Keep the same anchors and listeners when switching between a rail and a native modal.
  const header=document.querySelector('.dashboard-header');
  const tools=header.querySelector('.dashboard-tools');
  const report=tools.querySelector('.dashboard-report');
  const toggle=document.getElementById('navToggle');
  const drawer=document.createElement('dialog');
  drawer.id='navDrawer';
  drawer.setAttribute('aria-label','بخش‌های داشبورد');
  drawer.innerHTML='<div class="nav-drawer-head"><button type="button" aria-label="بستن فهرست">'+symbol('close')+
    '</button><strong>بخش‌ها</strong></div>';
  const drawerHead=drawer.firstElementChild;
  const close=drawerHead.firstElementChild;
  const tip=document.createElement('span');
  tip.className='nav-tip';
  tip.setAttribute('aria-hidden','true');
  tip.hidden=true;
  header.after(drawer,tip);
  const mobile=matchMedia('(max-width:68.75rem)');
  const pref='hbsir.navCompact';
  let compact=matchMedia('(max-width:80rem)').matches;
  try {
    const saved=localStorage.getItem(pref);
    if (saved!==null) compact=saved==='1';
  } catch { /* Private browsing can disable storage. */ }
  function showTip(link) {
    if (!link || mobile.matches || !compact) return;
    const box=link.getBoundingClientRect();
    tip.textContent=link.getAttribute('aria-label');
    tip.style.top=(box.top+box.height/2)+'px';
    tip.hidden=false;
  }
  function hideTip(){tip.hidden=true}
  nav.addEventListener('mouseover',event=>showTip(event.target.closest('a')));
  nav.addEventListener('focusin',event=>showTip(event.target.closest('a')));
  nav.addEventListener('mouseleave',hideTip);
  nav.addEventListener('focusout',hideTip);
  nav.addEventListener('scroll',hideTip);
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hideTip()});
  function updateToggle() {
    const narrow=mobile.matches;
    const label=narrow?'باز کردن فهرست بخش‌ها':compact?'گسترش فهرست بخش‌ها':'جمع کردن فهرست بخش‌ها';
    toggle.title=label;
    toggle.setAttribute('aria-label',label);
    toggle.setAttribute('aria-controls',narrow?'navDrawer':'dashboardNav');
    toggle.setAttribute('aria-expanded',String(narrow?drawer.open:!compact));
    toggle.querySelector('use').setAttribute('href','/report-icons.svg?v=sidebar1#'+(narrow?'menu':compact?'left_panel_open':'left_panel_close'));
    document.documentElement.dataset.rail=narrow?'drawer':compact?'compact':'full';
  }
  function restoreHeader() {
    if (drawer.open) return;
    if (report.parentElement!==tools) tools.append(report);
    updateToggle();
  }
  function dismiss() {
    if (!drawer.open) return;
    drawer.close();
    restoreHeader();
    toggle.focus({preventScroll:true});
  }
  function layout() {
    hideTip();
    dismiss();
    if (mobile.matches) {
      if (nav.contains(document.activeElement)) toggle.focus({preventScroll:true});
      drawer.append(nav);
      toggle.setAttribute('aria-haspopup','dialog');
    } else {
      header.after(nav);
      toggle.removeAttribute('aria-haspopup');
    }
    restoreHeader();
  }
  toggle.hidden=false;
  layout();
  // A short viewport may have a scrolled rail. Restore its own scroll,
  // independently of the destination page or browser history.
  const railKey='hbsir.railY';
  if(!mobile.matches)try{nav.scrollTop=Number(sessionStorage.getItem(railKey))||0}catch{}
  mobile.addEventListener('change',layout);
  toggle.addEventListener('click',()=>{
    if (!mobile.matches) {
      compact=!compact;
      try {localStorage.setItem(pref,compact?'1':'0')} catch {}
      updateToggle();
      return;
    }
    // Reuse the one report action so that it remains operable inside a modal.
    drawerHead.append(report);
    drawer.showModal();
    close.focus({preventScroll:true});
    drawer.scrollTop=0;
    updateToggle();
  });
  close.addEventListener('click',dismiss);
  drawer.addEventListener('cancel',event=>{
    event.preventDefault();
    dismiss();
  });
  drawer.addEventListener('close',restoreHeader);
  drawer.addEventListener('click',event=>{
    if (event.target===drawer && event.clientX<drawer.getBoundingClientRect().left) dismiss();
  });
  window.addEventListener('pagehide',()=>{
    if(!mobile.matches)try{sessionStorage.setItem(railKey,String(nav.scrollTop))}catch{}
    if (drawer.open) drawer.close();
    restoreHeader();
    hideTip();
  });
  nav.addEventListener('click',event=>{
    if (event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.button!==0) return;
    const link=event.target.closest('a');
    if(!link)return;
    if (link.matches('[aria-current="page"]')) {
      event.preventDefault();
      dismiss();
      return;
    }
    if(!mobile.matches)try{sessionStorage.setItem(railKey,String(nav.scrollTop))}catch{}
  });
  document.querySelector('.skip')?.addEventListener('click',event=>{
    const target=document.getElementById(event.currentTarget.hash.slice(1));
    if (!target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  });
  routes({current:activePage(),annualQuery:'',trends:trendsPath,inflation:'/inflation.html'});

  function syncTrends({query,linked,limits,year,origin}) {
    const base=origin===null ? linked.toString():origin;
    const context={trends:query};
    if (origin!==null) context.origin=origin;
    const inflation=path('/inflation.html',{year}, {...context,overview:base,from:'trends'});
    routes({current:'trends',annualQuery:base,annualContext:context,trends:trendsPath,inflation,combined:query});
    links.get('home').title=labels.get('home')+(limits.length?' · '+limits.join('، '):'');
    document.querySelector('.price-row a').href=inflation;
  }
  function syncOverview({tab,explore,year,scope,metricLabel,edited,tabChanged}) {
    const info=source();
    const original=info.get('trends');
    const saved=original && new URLSearchParams(original).has('items');
    const query=location.search.slice(1);
    const exploreQuery=new URL(explore,location.origin).search.slice(1);
    const outgoing=saved?{trends:original}:{};
    if (saved && (edited||tabChanged)) {
      // Remember the edited annual view independently of the original trend.
      info.set('origin',query);
      history.replaceState(history.state,'','#'+info.toString());
    }
    if (saved && info.has('origin')) outgoing.origin=info.get('origin');
    const currentChart=path(trendsPath,exploreQuery,{overview:query});
    const inflation=path('/inflation.html',{year},{overview:query,...outgoing,...(saved?{}:{explore:exploreQuery}),from:tab});
    routes({current:tab,annualQuery:query,annualContext:outgoing,combined:!edited&&info.has('combined')?info.get('combined'):exploreQuery,
      trends:saved?path(trendsPath,original,originContext(info)):currentChart,inflation});
    const box=document.getElementById('analysisOrigin');
    box.hidden=!saved;
    links.get('trends').title=saved?'بازگشت به نمودار و فیلترهای قبلی':'روند همهٔ سال‌ها با فیلترهای این صفحه';
    if (saved) {
      const selected=new URLSearchParams(original);
      const multi=key=>selected.get(key)?.includes(',');
      const changes=[];
      if (multi('years') && tab!=='trend') changes.push('سال '+fa(document.getElementById('year').value));
      if (multi('provinces') || (multi('deciles') && !selected.has('mapDecile'))) changes.push(scope);
      if (tab==='geo') changes.push('نقشهٔ '+metricLabel);
      box.querySelector('span').textContent=(changes.length?changes.join(' · ')+' — ':'')+
        '«کاوش روندها» نمودار قبلی شما را باز می‌کند.';
      document.getElementById('openCurrent').href=currentChart;
    }
    for (const a of document.querySelectorAll('a.cpi-link,#notes a[href^="/inflation.html"]')) a.href=inflation;
    for (const a of document.querySelectorAll('a.category')) {
      const target=new URL(a.href);
      a.href=path(trendsPath,target.search,{overview:query});
      a.title='روند این گروه در همهٔ سال‌ها';
    }
  }
  function syncInflation() {
    const info=source(), query=info.get('overview')||'';
    const original=info.get('trends');
    const from=info.get('from') || (info.has('overview')?(new URLSearchParams(query).get('tab')||'home'):'trends');
    const context=original?{trends:original}:{};
    if (original && info.has('origin')) context.origin=info.get('origin');
    const trends=original?path(trendsPath,original,originContext(info)):info.has('explore')?path(trendsPath,info.get('explore'),{overview:query}):trendsPath;
    const combined=info.get('combined');
    routes({current:'inflation',annualQuery:query,annualContext:context,trends,inflation:'/inflation.html',combined});
    const back=document.getElementById('returnSource');
    if (back && (original || info.has('overview') || combined) && (views.has(from)||['trends','combined','shifts'].includes(from))) {
      back.href=from==='shifts'?path('/shifts.html',info.get('shifts')||''):from==='combined'?path('/combined.html',combined||''):from==='trends'?trends:path('/overview',query,context);
      back.textContent='بازگشت به '+(views.get(from)||labels.get(from));
      back.hidden=false;
    }
  }
  function syncCombined({query,trendQuery,annualQuery,year}) {
    const context={combined:query,trends:trendQuery};
    routes({current:'combined',annualQuery,annualContext:context,
      trends:path(trendsPath,trendQuery,{overview:annualQuery}),
      inflation:path('/inflation.html',{year},{...context,from:'combined',overview:annualQuery})});
  }
  function syncShifts({query,trendQuery,annualQuery,year,combined}){
    const context={shifts:query,combined,trends:trendQuery};
    routes({current:'shifts',annualQuery,annualContext:context,combined,
      trends:path(trendsPath,trendQuery,{shifts:query,overview:annualQuery}),
      inflation:path('/inflation.html',{year},{...context,from:'shifts',overview:annualQuery})});
    links.get('combined').href=path('/combined.html',combined,{shifts:query});
  }
  window.AnalysisNav={syncTrends,syncOverview,syncInflation,syncCombined,syncShifts};
  if (activePage()==='inflation') syncInflation();
})();
