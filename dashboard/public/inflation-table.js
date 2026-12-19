'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const names='فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ');
  const yearText=year=>year.toLocaleString('fa-IR',{useGrouping:false});
  const index=(x,digits=2)=>x.toLocaleString('fa-IR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const percent=x=>Number.isFinite(x)
    ? '<bdi dir="ltr">'+(Math.abs(x)<0.05?0:x).toLocaleString('fa-IR',{minimumFractionDigits:1,maximumFractionDigits:1})+'٪</bdi>' : '—';
  function pane(monthly){
    if(byId('annualPanel').hidden===monthly)return;
    byId('annualTab').setAttribute('aria-pressed',String(!monthly));
    byId('monthlyTab').setAttribute('aria-pressed',String(monthly));
    byId('annualPanel').hidden=monthly;
    byId('detail').hidden=!monthly;
    if(!byId('tables').hidden)window.revealPanel(byId(monthly?'detail':'annualPanel'));
  }
  byId('annualTab').onclick=()=>pane(false);
  byId('monthlyTab').onclick=()=>pane(true);
  function build({annual,monthly}) {
    const years=[...new Set(monthly.map(r=>r.year))].reverse();
    const lookup=new Map(annual.map(r=>[r.year,r]));
    const maxRate=Math.max(...annual.map(r=>Math.abs(r.rate)));
    const select=byId('year');
    for (const year of years) select.add(new Option(yearText(year),year));
    byId('annual').innerHTML=years.map(year=>{
      const row=lookup.get(year);
      const button='<button data-year="'+year+'" aria-controls="monthly">'+yearText(year)+'</button>';
      return '<tr><td>'+button+'</td>'+(row
        ? '<td>'+index(row.index)+'</td><td class="rate"><span style="width:'+Math.abs(row.rate)*100/maxRate+'%"></span>'+percent(row.rate)+'</td>'
        : '<td colspan="2">فقط دادهٔ ماهانه</td>')+'</tr>';
    }).join('');
    function show(year) {
      select.value=year;
      for (const btn of byId('annual').querySelectorAll('button')) btn.setAttribute('aria-pressed',Number(btn.dataset.year)===year);
      const rows=monthly.filter(r=>r.year===year);
      byId('coverage').textContent='سال '+yearText(year)+' از فروردین تا '+names[rows.at(-1).month-1]+(lookup.has(year)?'':' · سال ناقص است و در تعدیل استفاده نمی‌شود.');
      byId('monthly').innerHTML=rows.map(r=>'<tr><td>'+names[r.month-1]+'</td><td>'+index(r.index,r.year===1405 && r.month>=5?1:2)+'</td>'+
        [r.mom,r.yoy,r.rate].map(rate=>'<td>'+percent(rate)+'</td>').join('')+'</tr>').join('');
      const base=lookup.has(year)?year:annual.at(-1).year;
      byId('compare').href='/?items=income,net&years=all&split=item&price='+base;
      byId('compare').textContent='درآمد و هزینهٔ کل کشور در همهٔ سال‌ها به قیمت '+yearText(base)+' ←';
      history.replaceState(null,'','?year='+year+location.hash);
      window.AnalysisNav.syncInflation();
    }
    function choose(year) {
      try {sessionStorage.setItem('hbsir.inflationYear',String(year));} catch {}
      show(year);
    }
    byId('annual').onclick=event=>{
      const button=event.target.closest('tr')?.querySelector('button');
      if (!button) return;
      choose(Number(button.dataset.year));
      pane(true);
      byId('periodTabs').scrollIntoView({block:'nearest'});
      (select.offsetWidth?select:byId('monthlyTab')).focus({preventScroll:true});
    };
    select.disabled=false;
    select.onchange=()=>{choose(Number(select.value));pane(true)};
    const requested=Number(new URLSearchParams(location.search).get('year'));
    show(years.includes(requested)?requested:annual.at(-1).year);
    byId('loading').hidden=true;
    byId('tables').hidden=false;
  }
  Promise.resolve(window.Inflation?.ready).then(build).catch(()=>{
    byId('loading').setAttribute('data-error','');
    byId('loading').textContent='جدول تورم بارگذاری نشد. صفحه را دوباره باز کنید.';
  });
})();
