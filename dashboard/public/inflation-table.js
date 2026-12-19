'use strict';
(() => {
  const byId=id=>document.getElementById(id);
  const names='فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ');
  const yearText=year=>year.toLocaleString('fa-IR',{useGrouping:false});
  const index=(x,digits=2)=>x.toLocaleString('fa-IR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const percent=x=>Number.isFinite(x)
    ? '<bdi dir="ltr">'+(Math.abs(x)<0.05?0:x).toLocaleString('fa-IR',{minimumFractionDigits:1,maximumFractionDigits:1})+'٪</bdi>' : '<span role="img" aria-label="دورهٔ مرجع موجود نیست" title="دورهٔ مرجع موجود نیست">—</span>';
  const notes={
    mom:'ماهانه، تغییر نسبت به ماه قبل',
    yoy:'نقطه‌به‌نقطه، تغییر نسبت به ماه مشابه سال قبل',
    year:'دوازده‌ماهه، تغییر میانگین شاخص ۱۲ ماه اخیر نسبت به ۱۲ ماه پیش از آن'
  };
  const hints=document.querySelectorAll('#rateMeaning,[data-rate]');
  for(const btn of hints)btn.onclick=()=>{
    const open=btn.getAttribute('aria-expanded')!=='true';
    for(const item of hints)item.setAttribute('aria-expanded',String(item===btn&&open));
    const note=byId('rateNote');
    note.textContent=notes[btn.dataset.rate]||Object.values(notes).join(' · ');
    note.hidden=!open;
    if(open)byId('detail').scrollTop=0;
  };
  function pane(monthly){
    const url=new URL(location.href);
    if(monthly)url.searchParams.set('period','monthly');
    else url.searchParams.delete('period');
    history.replaceState(history.state,'',url);
    window.AnalysisNav.syncInflation();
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
    const maxRate=Math.max(...annual.map(r=>Math.abs(r.rate)),1);
    byId('annualCoverage').textContent='آخرین سال کامل '+yearText(annual.at(-1).year);
    const latest=monthly.at(-1);
    if(!lookup.has(latest.year)) byId('annualCoverage').textContent+=' · دادهٔ ماهانه تا '+names[latest.month-1]+' '+yearText(latest.year);
    const select=byId('year');
    const complete=annual.at(-1).year;
    for (const year of years) select.add(new Option(yearText(year),year));
    select.add(new Option('آخرین سال کامل · '+yearText(complete),'complete'));
    byId('annual').innerHTML=years.map(year=>{
      const row=lookup.get(year);
      const button='<button data-year="'+year+'" aria-controls="monthly" title="نمایش ماه‌های '+yearText(year)+'" aria-label="ماه‌های '+yearText(year)+'">'+yearText(year)+'</button>';
      return '<tr><td>'+button+'</td>'+(row
        ? '<td>'+index(row.index)+'</td>'+(Number.isFinite(row.rate)
          ? '<td class="rate"><span style="width:'+Math.abs(row.rate)*100/maxRate+'%"></span>'+percent(row.rate)+'</td>'
          : '<td class="no-rate">بدون سال مرجع</td>')
        : '<td colspan="2">فقط دادهٔ ماهانه</td>')+'</tr>';
    }).join('');
    function show(year) {
      select.value=year;
      for (const btn of byId('annual').querySelectorAll('button')) btn.setAttribute('aria-pressed',Number(btn.dataset.year)===year);
      const rows=monthly.filter(r=>r.year===year);
      byId('coverage').textContent='سال '+yearText(year)+' از فروردین تا '+names[rows.at(-1).month-1]+(lookup.has(year)?'':' · سال ناقص است و در تعدیل استفاده نمی‌شود.');
      if(rows.some(r=>[r.mom,r.yoy,r.rate].some(x=>!Number.isFinite(x))))
        byId('coverage').textContent+=' · خط تیره یعنی دورهٔ مرجع موجود نیست.';
      byId('monthly').innerHTML=rows.map(r=>'<tr><td>'+names[r.month-1]+'</td><td>'+index(r.index,r.year===1405 && r.month>=5?1:2)+'</td>'+
        [r.mom,r.yoy,r.rate].map(rate=>'<td>'+percent(rate)+'</td>').join('')+'</tr>').join('');
      const base=lookup.has(year)?year:annual.at(-1).year;
      byId('compare').href='/?items=income,net&years=all&split=item&price='+base;
      byId('compare').textContent='درآمد و هزینهٔ کل کشور در همهٔ سال‌ها به قیمت '+yearText(base)+(lookup.has(year)?'':' (آخرین سال کامل)')+' ←';
      const url=new URL(location.href);
      url.searchParams.set('year',year);
      history.replaceState(history.state,'',url);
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
    select.onchange=()=>{
      choose(select.value==='complete'?complete:Number(select.value));
      byId('detail').scrollTop=0;
    };
    const requested=Number(new URLSearchParams(location.search).get('year'));
    show(years.includes(requested)?requested:complete);
    pane(new URLSearchParams(location.search).get('period')==='monthly');
    byId('loading').hidden=true;
    byId('tables').hidden=false;
  }
  Promise.resolve(window.Inflation?.ready).then(build).catch(()=>{
    byId('loading').setAttribute('data-error','');
    byId('loading').textContent='جدول تورم بارگذاری نشد. ';
    const retry=document.createElement('button');
    retry.textContent='تلاش دوباره';
    retry.onclick=()=>location.reload();
    byId('loading').append(retry);
  });
})();
