// SVG coordinates use the same projection as the overview. Labels sit near
// each province's interior pole, with shorter lines for the narrow provinces.
window.TrendMap = (() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fa=n=>String(n).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const finite=Number.isFinite;
  const number=(n,d=2)=>!finite(n)?'—':n.toLocaleString('fa-IR',
    n && Math.abs(n)<10**-d ? {maximumSignificantDigits:2} : {maximumFractionDigits:d});
  const signed=n=>finite(n) && n>0 ? '+'+number(n) : number(n);
  const dir=n=>!finite(n)||n===0?'flat':n>0?'up':'down';
  const missing='url(#mapMissing)', outside='#edf0f1';
  const svg=$('provinceMap'), slider=$('mapSlider'), play=$('mapPlay'), tip=$('mapTip');
  const map=$('trendMap'), viewer=document.createElement('dialog');
  viewer.id='mapViewer';
  viewer.setAttribute('aria-labelledby','mapFullTitle');
  viewer.innerHTML='<h2 id="mapFullTitle"></h2><p id="mapFullScope"></p>';
  document.body.append(viewer);
  const home=document.createComment('map position');
  map.before(home);
  const decileBar=document.createElement('div');
  decileBar.className='map-deciles';
  decileBar.hidden=true;
  decileBar.innerHTML='<label for="mapDecile">دهک هزینهٔ خالص روی نقشه</label>'+
    '<select id="mapDecile" aria-describedby="mapDecileSummary"></select>'+
    '<span id="mapDecileSummary" role="status"></span>';
  map.prepend(decileBar);
  const decileSelect=$('mapDecile');
  let returnToDecile=null;
  function showDeciles({deciles=[],mapDecile,onDecile,metric}) {
    decileBar.hidden=deciles.length<2;
    if (decileBar.hidden) return;
    const active=deciles.includes(mapDecile)?mapDecile:null;
    const names=deciles.map(d=>number(d,0));
    decileSelect.replaceChildren(new Option('همهٔ دهک‌های انتخابی',''),
      ...deciles.map((d,i)=>new Option('فقط دهک '+names[i],String(d))));
    decileSelect.value=active??'';
    const summary=$('mapDecileSummary');
    summary.replaceChildren();
    if (active===null) {
      const together=document.createElement('strong');
      together.textContent='دهک‌های '+names.slice(0,-1).join('، ')+' و '+names.at(-1)+' با هم';
      summary.append(together);
    }
    if (metric==='share') summary.append((active===null?' · ':'')+
      'سهم در هر استان از نسبت مجموع‌های وزنی همین خانوارها به دست می‌آید.');
    decileSelect.onchange=()=>{
      const selected=decileSelect.value?Number(decileSelect.value):null;
      if (!watching || selected===active) return;
      pause();
      returnToDecile={expanded:viewer.open};
      onDecile(selected);
    };
  }
  function expand() {
    if (viewer.open) return viewer.close();
    $('mapFullTitle').textContent=response.title;
    $('mapFullScope').textContent=response.subtitle+' · '+response.scope;
    viewer.append(map);
    $('mapExpand').textContent='بازگشت';
    viewer.showModal();
    $('mapExpand').focus({preventScroll:true});
  }
  viewer.onclose=()=>{
    if (viewer.open) return;
    home.after(map);
    $('mapExpand').textContent='بزرگ‌نمایی';
    if (watching) $('mapExpand').focus({preventScroll:true});
  };
  if ($('mapExpand')) $('mapExpand').onclick=expand;
  const anchors=[
    [141,136],[142,71],[200,86],[79,51],[60,79],[88,134],[127,190],[214,260],
    [280,225],[321,107],[187,154],[351,284],[92,104],[122,115],[161,184],[110,150],
    [94,164],[162,209],[168,252],[116,82],[240,108],[236,183],[234,300],[176,107],
    [114,48],[167,122],[143,94],[242,69],[275,62],[315,167],[161,96]
  ];
  const breaks={3:['آذربایجان','شرقی'],4:['آذربایجان','غربی'],9:['خراسان','رضوی'],
    11:['سیستان و','بلوچستان'],14:['چهارمحال','و بختیاری'],17:['کهگیلویه','و بویراحمد'],
    28:['خراسان','شمالی'],29:['خراسان','جنوبی']};
  const regions=[], paths=[], texts=[], rankButtons=[];
  let loading, response, model, provinces, mode, color, legend, legendUnit, focus, cursor=0, onUpdate;
  let clock=null, hovered=null, watching=false;
  const prefersStill=matchMedia('(prefers-reduced-motion: reduce)');
  let wantsPlay=!prefersStill.matches;
  const frame=()=>model.frames[cursor];
  const modeName=()=>mode==='level'?'مقدار':mode==='change'?'تغییر از '+fa(model.years[0]):'تغییر نسبت به سال قبل';
  const changeUnit=()=>response.unit==='درصد'?'واحد درصد':response.unit;
  function geometry(geo) {
    const point=([lon,lat])=>((lon-53.7)*Math.cos(32.4*Math.PI/180)*22+215).toFixed(1)+','+((32.4-lat)*22+175).toFixed(1);
    const entries=geo.features.map(({geometry:g,properties:{code:id,name:label}})=>{
      const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
      const d=polys.flatMap(p=>p.map(ring=>'M'+ring.map(point).join('L')+'Z')).join('');
      const [x,y]=anchors[id];
      return {id,label,x,y,d,lines:breaks[id]||[label]};
    }).sort((a,b)=>a.id-b.id);
    if (entries.length!==31 || entries.some((r,i)=>i!==r.id)) throw new Error('Invalid map');
    regions.splice(0,regions.length,...entries);
    svg.innerHTML='<defs><pattern id="mapMissing" width="5" height="5" patternUnits="userSpaceOnUse">'+
      '<rect width="5" height="5" fill="#e1e6e5"/><path d="M-1 1L1 -1M0 5L5 0M4 6L6 4" stroke="#a9b5b3" stroke-width="1"/></pattern></defs>'+
      entries.map(r=>'<path data-region="'+r.id+'" d="'+r.d+'" role="button" tabindex="0" fill-rule="evenodd"/>').join('')+
      '<use id="mapOutline" fill="none" stroke="#172e38" stroke-width="1.6" stroke-linejoin="round" pointer-events="none"/>'+
      entries.map(r=>{
        const size=[14,17,30,26,4].includes(r.id)?5.8:[0,1,5,13,16,19,23,24,25,27].includes(r.id)?6.9:8.5;
        return '<text text-anchor="middle" font-size="'+size+'" font-weight="620" pointer-events="none">'+
          r.lines.map((s,i)=>'<tspan x="'+r.x+'" y="'+(r.y+size*(0.32+(i-(r.lines.length-1)/2)*1.13))+'">'+esc(s)+'</tspan>').join('')+'</text>';
      }).join('');
    for (const r of entries) {
      const path=svg.querySelector('[data-region="'+r.id+'"]');
      path.id='map-region-'+r.id;
      paths[r.id]=path;
      const button=document.createElement('button');
      button.dataset.rank=r.id;
      button.innerHTML='<span>'+esc(r.label)+'</span><bdi dir="ltr"></bdi>';
      button.onclick=()=>pin(r.id);
      rankButtons[r.id]=button;
    }
    texts.splice(0,texts.length,...svg.querySelectorAll('text'));
  }
  function load() {
    if (!loading) loading=fetch('/iran.json').then(r=>{
      if (!r.ok) throw new Error('Map unavailable');
      return r.json();
    }).then(geometry).catch(e=>{loading=null;throw e;});
    return loading;
  }
  // Compute one scale for the entire timeline. Only values actually in the
  // selected years and provinces participate, including genuine zeroes.
  function scale() {
    const values=model.frames.flatMap(f=>f.rows.map(r=>r.display)).filter(finite).sort((a,b)=>a-b);
    legend=[];
    const extent=Math.max(Math.abs(model.max||0),Math.abs(model.min||0));
    const divisor=model.unit.includes('تومان') && extent>=1e6 ? 1e6 : model.unit.includes('تومان') && extent>=1e3 ? 1e3 : 1;
    const prefix=divisor===1e6?'میلیون ':divisor===1e3?'هزار ':'';
    legendUnit=prefix+model.unit;
    const fmt=n=>number(n/divisor,2);
    if (mode==='level') {
      const shades=['#d9f1e4','#95d6bd','#42b3a0','#117880','#153f60'];
      const cuts=[.2,.4,.6,.8].map(q=>values[Math.floor(values.length*q)])
        .filter((v,i,a)=>v>model.min && a.indexOf(v)===i);
      const palette=cuts.length?Array.from({length:cuts.length+1},(_,i)=>shades[Math.round(i*4/cuts.length)]):[shades[2]];
      color=v=>palette[cuts.filter(c=>v>=c).length];
      if (values.length) legend=palette.map((fill,i)=>[fill,!cuts.length ?
        (model.min===model.max?fmt(model.min):fmt(model.min)+' تا '+fmt(model.max)) :
        i===0?'زیر '+fmt(cuts[0]):i===cuts.length?fmt(cuts.at(-1))+' و بیشتر':fmt(cuts[i-1])+' تا '+fmt(cuts[i])]);
    } else {
      const absolute=values.filter(x=>x!==0).map(Math.abs).sort((a,b)=>a-b);
      const threshold=absolute[Math.floor(absolute.length*.6)] || 0;
      const cut=fmt(threshold);
      const shades=['#a4381b','#efac79','#f5f2df','#7cc9bd','#006457'];
      color=v=>shades[v===0?2:v<0?(v<=-threshold?0:1):(v>=threshold?4:3)];
      if (values.length) legend=threshold ?
        [[shades[0],'کاهش '+cut+' و بیشتر'],[shades[1],'کاهش کمتر از '+cut],[shades[2],'بدون تغییر'],
         [shades[3],'افزایش کمتر از '+cut],[shades[4],'افزایش '+cut+' و بیشتر']] :
        [[shades[2],'بدون تغییر']];
    }
    if (model.frames.some(f=>f.rows.some(r=>r.selected && !finite(r.display)))) legend.push([missing,'فاقد داده']);
    if (frame().rows.some(r=>!r.selected)) legend.push([outside,'خارج از انتخاب']);
    $('mapColors').innerHTML=legend.map(([fill,label])=>'<span><i '+(fill===missing?'class="missing-swatch"':'style="background:'+fill+'"')+'></i>'+esc(label)+'</span>').join('');
    $('mapLegendText').textContent=modeName()+' · '+prefix+model.unit+' · مرز رنگ‌ها در کل دوره ثابت است.'+
      (mode==='level'?' رنگ تیره‌تر یعنی مقدار بیشتر.':' تغییر برابر با اختلاف دو مقدار است.')+
      (model.years.some((y,i,a)=>i && y-a[i-1]>1)?' پخش فقط سال‌های انتخابی را با فاصلهٔ زمانی یکسان نشان می‌دهد.':'');
    $('mapRankTitle').textContent=modeName()+' · '+model.unit;
  }
  function describe(row,compact=false) {
    const f=frame();
    const diff=finite(row.delta) && f.baseYear!==f.year;
    const change=diff ? '<p>نسبت به '+fa(f.baseYear)+' · <bdi dir="ltr">'+signed(row.delta)+'</bdi> '+changeUnit()+'</p>' : '';
    const sample=!compact && row.n ? '<p>'+number(row.n,0)+' خانوار در نمونه'+(row.reporters!=null?' · '+number(row.reporters,0)+' گزارش‌دهنده':'')+'</p>':'';
    return '<h3>'+esc(row.label)+' · '+fa(f.year)+'</h3><strong>'+(finite(row.value)?'<bdi dir="ltr">'+number(row.value)+'</bdi> '+esc(response.unit):'—')+'</strong>'+
      change+sample+(row.reason?'<p>'+esc(row.reason)+'</p>':'');
  }
  function selection() {
    for (const {id} of regions) {
      paths[id].setAttribute('aria-pressed',String(id===focus));
      rankButtons[id].setAttribute('aria-pressed',String(id===focus));
    }
    $('mapOutline').setAttribute('href','#map-region-'+focus);
    $('mapDetail').innerHTML=describe(frame().rows[focus]);
  }
  function pin(id) {
    if (!watching || !frame().rows[id]?.selected) return;
    focus=id;
    selection();
    onUpdate(mode,wantsPlay?null:frame().year,focus);
  }
  function paint() {
    const f=frame();
    $('mapYear').textContent=fa(f.year);
    slider.value=cursor;
    slider.setAttribute('aria-valuetext','سال '+fa(f.year));
    const selected=f.rows.filter(r=>r.selected);
    const changeCounts=[0,0,0];
    for (const r of f.rows) {
      const region=regions[r.id], path=paths[r.id], text=texts[r.id];
      region.fill=!r.selected?outside:finite(r.display)?color(r.display):missing;
      region.ink=['#117880','#153f60','#a4381b','#006457'].includes(region.fill)?'#ffffff':r.selected?'#112e37':'#455c5b';
      path.setAttribute('fill',region.fill);
      text.setAttribute('fill',region.ink);
      text.setAttribute('stroke',region.ink==='#ffffff'?'#153b47':'#f6fcf9');
      path.setAttribute('aria-label',r.label+'، '+fa(f.year)+'، '+(finite(r.display)?number(r.display)+' '+model.unit:r.reason || 'فاقد داده'));
      path.setAttribute('aria-disabled',String(!r.selected));
      path.setAttribute('tabindex',r.selected?'0':'-1');
      if (r.selected && finite(r.delta)) changeCounts[r.delta>0?0:r.delta<0?1:2]++;
    }
    if (!selected.some(r=>r.id===focus)) focus=selected[0].id;
    const ranked=selected.sort((a,b)=>(b.display??-Infinity)-(a.display??-Infinity)||a.id-b.id);
    const focused=document.activeElement?.dataset.rank;
    const scroll=$('mapRanking').scrollTop;
    $('mapRanking').replaceChildren(...ranked.map(r=>{
      const button=rankButtons[r.id], v=button.lastChild;
      v.textContent=mode==='level'?number(r.display):signed(r.display);
      v.className=mode==='level'?'':dir(r.display);
      button.title=r.reason || r.label;
      return button;
    }));
    $('mapRanking').scrollTop=scroll;
    if (focused!=null) rankButtons[focused].focus({preventScroll:true});
    const comparable=changeCounts.reduce((n,x)=>n+x,0);
    $('mapCounts').innerHTML=f.year===f.baseYear?'سال شروع مقایسه':!comparable?
      (f.baseYear===null?'سال قبل در بازه نیست.':'دادهٔ قابل مقایسه نداریم.') :
      '<span>نسبت به '+fa(f.baseYear)+'</span>'+['افزایش','کاهش','ثابت'].map((s,i)=>
        '<span class="'+['up','down','flat'][i]+'">'+number(changeCounts[i])+' '+s+'</span>').join('')+
      (comparable<selected.length?'<span>'+number(selected.length-comparable)+' ناموجود</span>':'');
    selection();
    if (hovered!=null) tip.innerHTML=describe(f.rows[hovered],true);
    $('mapPrev').disabled=cursor===0;
    $('mapNext').disabled=cursor===model.frames.length-1;
  }
  function stop() {
    clearInterval(clock);
    clock=null;
    play.setAttribute('aria-pressed','false');
    play.textContent='پخش';
  }
  function run() {
    stop();
    if (!watching || !wantsPlay || model.frames.length<2 || document.hidden) return;
    play.setAttribute('aria-pressed','true');
    play.textContent='مکث';
    clock=setInterval(()=>{
      if (cursor===model.frames.length-1 && !$('mapLoop').checked) return pause();
      cursor=(cursor+1)%model.frames.length;
      paint();
    },1500/Number($('mapSpeed').value));
  }
  function pause() {
    wantsPlay=false;
    stop();
    if (watching) onUpdate(mode,frame().year,focus);
  }
  function seek(index,commit=true) {
    if (!watching) return;
    wantsPlay=false;
    stop();
    cursor=Math.max(0,Math.min(index,model.frames.length-1));
    paint();
    if (commit) onUpdate(mode,frame().year,focus);
  }
  function setMode(next) {
    mode=next;
    for (const b of document.querySelectorAll('[data-map-mode]')) b.setAttribute('aria-pressed',String(b.dataset.mapMode===mode));
    model=window.MapData.prepare(response,provinces,mode);
    scale();
    paint();
  }
  function show(data,labels,settings) {
    response=data;
    provinces=labels;
    onUpdate=settings.update;
    watching=true;
    $('trendMap').hidden=false;
    showDeciles(settings);
    const years=response.years;
    cursor=Math.max(0,years.indexOf(settings.year));
    if (settings.still) wantsPlay=false;
    if (settings.restart) wantsPlay=!prefersStill.matches;
    focus=settings.focus??(response.series.some(s=>Number(s.id)===23)?23:Number(response.series[0].id));
    slider.min=0;
    slider.max=years.length-1;
    slider.disabled=play.disabled=years.length===1;
    $('mapStart').textContent=fa(years[0]);
    $('mapEnd').textContent=fa(years.at(-1));
    setMode(settings.mode);
    run();
    // The request temporarily hides the map. Restore keyboard focus only
    // when the user has not moved to a different control while it loaded.
    if (returnToDecile && !decileBar.hidden && [document.body,decileSelect].includes(document.activeElement)) {
      if (returnToDecile.expanded && !viewer.open) expand();
      decileSelect.focus({preventScroll:true});
    }
    returnToDecile=null;
  }
  function hide() {
    if (!watching) returnToDecile=null;
    if (viewer.open) viewer.close();
    watching=false;
    stop();
    hovered=null;
    tip.hidden=true;
    $('trendMap').hidden=true;
  }
  play.onclick=()=>{
    if (clock!==null) return pause();
    if (cursor===model.frames.length-1) {cursor=0;paint();}
    wantsPlay=true;
    onUpdate(mode,null,focus);
    run();
  };
  $('mapPrev').onclick=()=>seek(cursor-1);
  $('mapNext').onclick=()=>seek(cursor+1);
  slider.oninput=()=>seek(Number(slider.value),false);
  slider.onchange=()=>seek(Number(slider.value));
  $('mapSpeed').onchange=run;
  for (const b of document.querySelectorAll('[data-map-mode]')) b.onclick=()=>{
    if (!watching) return;
    setMode(b.dataset.mapMode);
    onUpdate(mode,wantsPlay?null:frame().year,focus);
  };
  document.addEventListener('visibilitychange',run);
  prefersStill.addEventListener('change',()=>{if (prefersStill.matches) pause();});
  svg.onclick=e=>pin(Number(e.target.dataset.region));
  svg.onkeydown=e=>{
    if (e.key===' ' || e.key==='Enter') {e.preventDefault();pin(Number(e.target.dataset.region));}
  };
  svg.onpointermove=e=>{
    const id=Number(e.target.dataset.region);
    if (!watching || !Number.isInteger(id) || e.pointerType==='touch') {tip.hidden=true;hovered=null;return;}
    if (hovered!==id) tip.innerHTML=describe(frame().rows[id],true);
    hovered=id;
    tip.hidden=false;
    const box=$('mapStage').getBoundingClientRect();
    tip.style.left=Math.max(0,Math.min(e.clientX-box.left+12,box.width-tip.offsetWidth))+'px';
    tip.style.top=Math.max(0,Math.min(e.clientY-box.top+12,box.height-tip.offsetHeight))+'px';
  };
  svg.onpointerleave=()=>{hovered=null;tip.hidden=true;};
  return {
    load,show,hide,
    currentYear:()=>watching?frame().year:null,
    exportPNG:()=>{
      if (!watching) return;
      pause();
      return window.exportMapPNG({response,frame:frame(),mode,unit:model.unit,regions:regions.map(r=>({...r})),legend,legendUnit,focus});
    }
  };
})();
