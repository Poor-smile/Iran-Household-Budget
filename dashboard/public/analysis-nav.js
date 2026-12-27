(() => {
  'use strict';
  // Translate product-specific bookmarks to the registered portal routes.
  const {byId,route,storage,mountRail}=globalThis.DashkitPortal;
  const {links,labels,select}=mountRail();
  const views=new Map(Object.entries(byId.get('index').tabs));
  const trendsPath=route('trends');
  const activePage=()=>document.body.dataset.page==='landing'?'landing':location.pathname===route('shifts')?'shifts':location.pathname===route('combined')?'combined':location.pathname===route('inflation')?'inflation':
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
        const preferred=sessionStorage.getItem(storage('inflationYear'));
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
    const comboLink=path(route('combined'),combined,context);
    const shiftLink=path(route('shifts'),shifts||(current==='combined'?annualContext?.combined:combined));
    function keepShifts(href){
      if(!shifts)return href;
      const url=new URL(href,location.origin),hash=new URLSearchParams(url.hash.slice(1));
      hash.set('shifts',shifts);url.hash=hash.toString();return url.href;
    }
    const annual=views.has(current);
    select(annual?'home':current,annual?labels.get('home')+' / '+views.get(current):labels.get(current),(id,active)=>{
      if(id==='landing')return route('home');
      if(active)return location.href;
      if(id==='shifts')return shiftLink;
      if(id==='combined')return comboLink;
      if(id==='trends')return keepShifts(trends);
      if(id==='inflation')return keepShifts(inflation);
      if(id==='home')return path(route('index'),annualQuery,{...annualContext,...context});
    });
  }
  routes({current:activePage(),annualQuery:'',trends:trendsPath,inflation:route('inflation')});

  function syncTrends({query,linked,limits,year,origin}) {
    const base=origin===null ? linked.toString():origin;
    const context={trends:query};
    if (origin!==null) context.origin=origin;
    const inflation=path(route('inflation'),{year}, {...context,overview:base,from:'trends'});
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
    const inflation=path(route('inflation'),{year},{overview:query,...outgoing,...(saved?{}:{explore:exploreQuery}),from:tab});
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
    routes({current:'inflation',annualQuery:query,annualContext:context,trends,inflation:route('inflation'),combined});
    const back=document.getElementById('returnSource');
    if (back && (original || info.has('overview') || combined) && (views.has(from)||['trends','combined','shifts'].includes(from))) {
      back.href=from==='shifts'?path(route('shifts'),info.get('shifts')||''):from==='combined'?path(route('combined'),combined||''):from==='trends'?trends:path(route('index'),query,context);
      back.textContent='بازگشت به '+(views.get(from)||labels.get(from));
      back.hidden=false;
    }
  }
  function syncCombined({query,trendQuery,annualQuery,year}) {
    const context={combined:query,trends:trendQuery};
    routes({current:'combined',annualQuery,annualContext:context,
      trends:path(trendsPath,trendQuery,{overview:annualQuery}),
      inflation:path(route('inflation'),{year},{...context,from:'combined',overview:annualQuery})});
  }
  function syncShifts({query,trendQuery,annualQuery,year,combined}){
    const context={shifts:query,combined,trends:trendQuery};
    routes({current:'shifts',annualQuery,annualContext:context,combined,
      trends:path(trendsPath,trendQuery,{shifts:query,overview:annualQuery}),
      inflation:path(route('inflation'),{year},{...context,from:'shifts',overview:annualQuery})});
    links.get('combined').href=path(route('combined'),combined,{shifts:query});
  }
  window.AnalysisNav={syncTrends,syncOverview,syncInflation,syncCombined,syncShifts};
  if (activePage()==='inflation') syncInflation();
})();
