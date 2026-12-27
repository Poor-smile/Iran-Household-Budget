(() => {
  'use strict';
  if(location.hash.startsWith('#definitions')) {
    location.replace('/trends.html'+location.search+location.hash);
    return;
  }
  const $=id=>document.getElementById(id);
  const number=(x,decimals=0)=>x.toLocaleString('fa-IR',{useGrouping:false,maximumFractionDigits:decimals});
  const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/report-icons.svg?v=portal110#'+id+'"/></svg>';
  for(const a of document.querySelectorAll('[data-icon]')){
    if(a.closest('.mini')){a.setAttribute('aria-label',a.textContent);a.title=a.textContent}
    a.insertAdjacentHTML('afterbegin',icon(a.dataset.icon));
    if(a.closest('h2'))a.insertAdjacentHTML('beforeend',icon('arrow_back'));
  }
  function historyChart(data,area){
    const {years,year,baseYear}=data;
    const series=['income','net'].map(id=>data.areas[area][id].map(n=>Number.isFinite(n)?n/1e6:null));
    $('historyLink').href='/trends.html?items=income,net&years='+years.join(',')+'&areas='+area+'&split=item&price='+baseYear+'&basis=household&metric=cost&style=line&provinces=all&deciles=all';
    const names=['درآمد','هزینهٔ خالص'];
    $('historyLegend').innerHTML=series.map((values,i)=>'<span>'+names[i]+' <b>'+(values.at(-1)==null?'—':number(values.at(-1),1))+'</b></span>').join('')+
      '<small>میلیون تومان در '+number(year)+'</small>';
    const points=series.flat().filter(Number.isFinite);
    const layout=DashkitCharts.select({periods:years,values:series,seriesCount:2,unit:'میلیون تومان',goal:'trend'});
    $('spark').dataset.chart=layout.type;
    if(layout.type==='table'){$('spark').textContent='داده‌ای برای این انتخاب نداریم.';return}
    const min=Math.floor(Math.min(...points)/50)*50,max=Math.ceil(Math.max(...points)/50)*50;
    const step=Math.max(50,Math.ceil((max-min)/150)*50),top=min+Math.ceil((max-min)/step)*step;
    const w=Math.max(260,$('spark').clientWidth),h=Math.max(105,$('spark').clientHeight);
    const x=i=>36+(w-55)*i/(years.length-1),y=n=>10+(top-n)*(h-38)/(top-min||1);
    let drawing='';
    for(let n=min;n<=top;n+=step) drawing+='<path d="M32 '+y(n)+'H'+(w-10)+'" stroke="#dce8e4" stroke-dasharray="3 4"/><text x="12" y="'+(y(n)+4)+'">'+number(n)+'</text>';
    years.forEach((v,i)=>{
      if(w>465||i===years.length-1||i%3===0)drawing+='<text x="'+x(i)+'" y="'+(h-5)+'">'+number(v)+'</text>';
    });
    series.forEach((values,j)=>{
      const color=['var(--night-accent,#006d63)','var(--night-warm,#bf5930)'][j];
      const line=values.map((n,i)=>n===null?'':(values[i-1]==null?'M':'L')+x(i)+' '+y(n)).join(' ');
      drawing+='<path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="2.6" stroke-linejoin="round"/>';
      values.forEach((n,i)=>{
        if(n!==null)drawing+='<circle cx="'+x(i)+'" cy="'+y(n)+'" r="'+(i===years.length-1?5:3.3)+'" fill="'+color+'" stroke="#fff" stroke-width="1.5"><title>'+names[j]+' '+number(years[i])+'، '+number(n,1)+' میلیون تومان</title></circle>';
      });
    });
    $('spark').innerHTML='<svg role="img" aria-label="درآمد و هزینهٔ خالص سالانهٔ هر خانوار از '+number(years[0])+' تا '+number(year)+' به میلیون تومان" viewBox="0 0 '+w+' '+h+'">'+drawing+'</svg>';
  }
  function show(data){
    const {combined:c,reports,expenses,inflation}=data;
    $('period').textContent='کل کشور · سالانه برای هر خانوار · مبالغ به قیمت '+number(data.baseYear);
    const areas=[...document.querySelectorAll('[data-area]')];
    let area='all';
    for(const button of areas)button.onclick=()=>{
      area=button.dataset.area;
      areas.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      historyChart(data,area);
    };
    historyChart(data,area);
    new ResizeObserver(()=>historyChart(data,area)).observe($('spark'));
    $('sixLink').href='/combined.html?'+c.query;
    $('sample').textContent=c.label+' · کل کشور، شهر و روستا · '+c.years.map(y=>number(y)).join(' تا ');
    $('incomeNote').textContent=[...new Set(c.notes.filter(Boolean))].join(' ');
    const labels=['درآمد خانوار','هزینهٔ خالص','سهم از هزینه','مقدار','مبلغ','ارزش هر کیلو'];
    $('changes').innerHTML=labels.map((label,i)=>{
      const from=c.values[0][i],to=c.values[1][i],share=i===2;
      if(!Number.isFinite(from)||!Number.isFinite(to)||(!share&&from<=0)){
        const reason=!Number.isFinite(from)||!Number.isFinite(to)?'دادهٔ ناکافی':'مبنای نامعتبر';
        return '<div>'+label+'<b>— <small>'+reason+'</small></b></div>';
      }
      const change=share?to-from:100*(to/from-1);
      const rounded=Number(change.toFixed(share?2:1));
      const sign=rounded>0?'+':rounded<0?'−':'';
      return '<div>'+label+'<b><bdi dir="ltr">'+sign+number(Math.abs(change),share?2:1)+(share?'':'٪')+'</bdi>'+(share?'<small> واحد درصد</small>':'')+'</b></div>';
    }).join('');
    $('costYear').textContent='سهم از هزینهٔ خالص در '+number(data.year);
    const shares=DashkitCharts.select({goal:'share',values:expenses.slice(0,3).map(e=>e.share),unit:'٪'});
    $('shares').dataset.chart=shares.type;
    const footprint=data.provinces;
    const count=Array.isArray(footprint)?footprint.length:Object.keys(footprint||{}).length;
    if(count===31)$('shiftHighlight').innerHTML='<b>'+number(count)+'</b> استان · ۱۰ دهک هزینه';
    $('shares').replaceChildren(...expenses.slice(0,3).map(({label,share})=>{
      const row=document.createElement('div'),value=document.createElement('b'),bar=document.createElement('i');
      value.textContent=Number.isFinite(share)?number(share,1)+'٪':'—';
      if(shares.type!=='table'&&Number.isFinite(share))bar.style.setProperty('--share',share+'%');
      row.append(label,value,bar);return row;
    }));
    $('rate').innerHTML='<b>'+number(inflation.rate,1)+'٪</b> سالانهٔ '+number(inflation.year);
    $('reportCount').innerHTML='<b>'+number(reports.available)+'</b> عنوان قابل ساخت';
  }
  fetch('/home-data.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(show).catch(()=>{
    $('homeError').hidden=false;
    $('homeError').textContent='خلاصهٔ داده‌ها بارگذاری نشد. پیوند بخش‌ها فعال است. ';
    const retry=document.createElement('button');
    retry.textContent='بارگیری دوباره';
    retry.onclick=()=>location.reload();
    $('homeError').append(retry);
    document.querySelectorAll('.area-switch button').forEach(button=>button.disabled=true);
  });
})();
