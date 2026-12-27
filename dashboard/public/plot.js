/* A single canvas renderer is used for the live plot and local PNG download. */
(() => {
  'use strict';
  const base = ['#007568','#cc5728','#4665b0','#a13f7a','#957016','#5f8631','#61469a','#007fa3'];
  const night = ['#64dcc9','#ffb282','#91baff','#f8a5da','#efd16e','#b3df85','#c4a6ff','#74d5ff'];
  const isDark = () => document.documentElement.dataset.theme==='dark';
  const color = (i,dark=false) => (dark?night:base)[i] || 'hsl('+(i*137.5%360)+(dark?' 70% 73%)':' 57% 40%)');
  const year = v => String(v).replace(/\d/g, d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const fmt = (v, digits=2) => v.toLocaleString('fa-IR',{maximumFractionDigits:digits});
  const number = (v,unit) => fmt(v,unit.includes('تومان')?0:unit==='درصد'?2:5);
  const pair = data => data.years.length===2 && data.series.length<=2;
  const scaleFor = max => max>=1e9?1e9:max>=1e6?1e6:max>=1e3?1e3:1;
  const prefix = unit => ({1:'',1000:'هزار ',1000000:'میلیون ',1000000000:'میلیارد '})[unit];
  // Keep the displayed unit fixed when the reader hides a series in a two-year chart.
  const pairScale = data => scaleFor(Math.max(0,...data.series.flatMap(s=>s.points.map(p=>Math.abs(p.value||0)))));
  window.trendSubtitle = (data,style) => style==='bar'&&pair(data)
    ? data.subtitle.replace(data.unit,prefix(pairScale(data))+data.unit) : data.subtitle;
  const change = (s,data) => {
    const [a,b]=s.points.map(p=>p.value);
    if(!Number.isFinite(a)||!Number.isFinite(b))return 'مقایسه ممکن نیست';
    const share=data.unit==='درصد';
    if(!share && a<=0)return 'رشد درصدی قابل محاسبه نیست';
    const d=share?b-a:100*(b-a)/a;
    if(!d)return 'بدون تغییر';
    const scale=share?' واحد درصد':'٪';
    return (Math.abs(d)<.005?'کمتر از ۰٫۰۱':fmt(Math.abs(d)))+scale+(d>0?' افزایش':' کاهش');
  };
  const comparison = (s,data) => change(s,data)+' نسبت به '+year(data.years[0]);
  const el = (tag, style, text='') => {
    const obj = document.createElement(tag);
    obj.style.cssText = style;
    obj.textContent = text;
    return obj;
  };
  const font = (c,size=12,bold=450) => { c.font = bold+' '+size+'px Vazirmatn, Tahoma, sans-serif'; };
  const text = (c,str,x,y,align='right',ink='#455b59') => {
    c.fillStyle=ink;
    c.textAlign=align;
    c.direction='rtl';
    c.textBaseline='middle';
    c.fillText(str,x,y);
  };
  const resize = (canvas,width,height,scale) => {
    canvas.width=Math.round(width*scale);
    canvas.height=Math.round(height*scale);
    canvas.style.width=width+'px';
    canvas.style.height=height+'px';
    const c=canvas.getContext('2d');
    c.scale(scale,scale);
    c.fillStyle=canvas.isConnected&&isDark()?'#19272e':'#fff';
    c.fillRect(0,0,width,height);
    return c;
  };
  function render(c,w,h,data,series,style,hover=-1,print=false) {
    const dark=!print&&isDark();
    const labelInk=dark?'#c5dbdc':'#455b59';
    const values=series.flatMap(s=>s.points.map(p=>p.value).filter(Number.isFinite));
    const {years}=data;
    const choice=globalThis.DashkitCharts?.select({periods:years,values,unit:data.unit,seriesCount:series.length,
      goal:style==='bar'?'comparison':'trend',share:data.unit==='درصد'});
    const [min,max]=choice?.domain||[Math.min(...values,0),Math.max(...values,0)];
    const raw=(max-min || 1)/5, power=10**Math.floor(Math.log10(raw));
    const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(i=>i*power>=raw)*power;
    const low=Math.floor(min/step), high=Math.ceil((max||(!min?1:0))/step);
    const direct=style==='bar'&&pair(data);
    const unit=direct?pairScale(data):scaleFor(Math.max(max,-min));
    const label=n=>fmt(n*step/unit,Math.min(10,Math.max(1,1-Math.floor(Math.log10(step/unit)))));
    font(c,print?14:13);
    const left=Math.max(c.measureText(label(low)).width,c.measureText(label(high)).width,24)+13;
    const right=w-20, top=38, bottom=h-36;
    const y=n=>bottom-(n/step-low)/(high-low)*(bottom-top);
    const span=years.at(-1)-years[0];
    const pad=!span?(right-left)/2:style==='bar'?(right-left)/(span+1)*.5:6;
    const x=i=>direct?left+(i+.5)*(right-left)/2:left+pad+(years[i]-years[0])/(span||1)*(right-left-2*pad);
    const line=(x1,y1,x2,y2,stroke)=>{
      c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2); c.lineWidth=1; c.strokeStyle=stroke; c.stroke();
    };
    if(!direct)text(c,prefix(unit)+data.unit,w-8,12,'right',labelInk);
    if(values.length){
      for(let i=low;i<=high;i++){
        line(left,y(i*step),right,y(i*step),dark?(i?'#354951':'#7a989f'):(i?'#e4ecea':'#a0b7b2'));
        text(c,label(i),left-8,y(i*step),'right',labelInk);
      }
    }
    let prev=-Infinity;
    const tick=print?49:38;
    for(let i=0;i<years.length;i++){
      const missing=series.every(s=>s.points[i].value==null);
      if(missing && values.length){
        c.setLineDash([3,5]);
        line(x(i),top,x(i),bottom,dark?'#798e93':'#c7cfcd');
        c.setLineDash([]);
        text(c,'—',x(i),top+10,'center',dark?'#ffcd95':'#967350');
      }
      if(i===years.length-1||((x(i)-prev>=tick)&&(x(years.length-1)-x(i)>=tick))){
        text(c,year(years[i]),x(i),bottom+21,'center',dark?(missing?'#ffcd95':labelInk):(missing?'#9a7350':'#3e5350'));
        prev=x(i);
      }
    }
    if(!values.length){
      font(c,14);
      text(c,series.length?'برای این انتخاب داده‌ای در دسترس نیست':'یک سری را از راهنما فعال کنید',w/2,h/2,'center',labelInk);
      return x;
    }
    if(hover>=0) line(x(hover),top,x(hover),bottom,'#829894');
    const ordered=series.some(s=>s.focus) ? [...series].sort((a,b)=>Number(a.focus)-Number(b.focus)) : series;
    const muted=ordered.some(s=>s.focus);
    ordered.forEach((s,j)=>{
      const points=s.points, ink=color(s.idx,dark);
      c.globalAlpha=muted && !s.focus ? .22 : 1;
      if(style==='bar'){
        const block=direct?Math.min(180,(right-left)*.46):Math.min(135,(right-left)/(span+1)*.75);
        const size=block/series.length;
        c.fillStyle=ink;
        points.forEach((p,i)=>{
          if(p.value==null) return;
          const yy=y(p.value);
          const center=x(i)-block/2+size*(j+.5);
          c.fillStyle=ink;
          c.fillRect(center-size*.445, Math.min(yy,y(0)), Math.max(.4,size*.89), Math.abs(yy-y(0)));
          if(direct){
            font(c,print?18:13,600);
            const v=p.value/unit;
            const label=v&&Math.abs(v)<.005?v.toLocaleString('fa-IR',{maximumSignificantDigits:2}):fmt(v);
            c.textAlign='center';c.direction='ltr';c.fillStyle=labelInk;
            c.strokeStyle=dark?'#19272e':'#fff';c.lineWidth=4;
            c.strokeText(label,center,yy+(v<0?14:-14),size-2);
            c.fillText(label,center,yy+(v<0?14:-14),size-2);
          }
        });
        return;
      }
      let start=0;
      for(let i=0;i<=points.length;i++){
        if(points[i]?.value!=null) continue;
        if(i>start){
          c.beginPath(); c.moveTo(x(start),y(points[start].value));
          for(let k=start+1;k<i;k++) c.lineTo(x(k),y(points[k].value));
          c.lineWidth=s.focus?3.5:series.length>10?1.6:print?3:2.6;
          c.lineJoin='round'; c.strokeStyle=ink; c.stroke();
          if(style==='area'){
            c.lineTo(x(i-1),y(0)); c.lineTo(x(start),y(0)); c.closePath();
            const grad=c.createLinearGradient(0,top,0,bottom);
            grad.addColorStop(0,ink); grad.addColorStop(1,dark?'#19272e':'#ffffff');
            c.save(); c.globalAlpha*=.19; c.fillStyle=grad; c.fill(); c.restore();
          }
        }
        start=i+1;
      }
      points.forEach((p,i)=>{
        if(p.value==null) return;
        c.beginPath(); c.arc(x(i),y(p.value),hover===i?5:series.length>10?2.5:3.9,0,Math.PI*2);
        c.fillStyle=ink; c.fill(); c.strokeStyle=dark?'#19272e':'white'; c.lineWidth=1.3; c.stroke();
      });
    });
    c.globalAlpha=1;
    return x;
  }

  let state;
  window.drawTrends=(container,data,{style='line',price=0,keepSelection=false}={})=>{
    if(state) state.observer.disconnect();
    const previous=new Map(keepSelection ? state?.series.map(s=>[s.id,s]) : []);
    const series=data.series.map((s,idx)=>({
      ...s,idx,show:previous.get(s.id)?.show??true,focus:previous.get(s.id)?.focus??false
    }));
    if (series.length===2 && series.some(s=>s.id==='income') && series.some(s=>s.id==='net')) {
      series.forEach(s=>s.idx=s.id==='income'?0:1);
      series.sort((a,b)=>a.idx-b.idx);
    }
    const box=el('div','position:relative;width:100%;min-width:0');
    const chart=el('canvas','display:block;touch-action:pan-y;cursor:crosshair');
    chart.setAttribute('role','img');
    chart.setAttribute('aria-label',data.title+'، '+window.trendSubtitle(data,style)+'، برای بررسی سال‌ها از جهت چپ و راست استفاده کنید. جدول کامل را با دکمهٔ جدول سالانه باز کنید.');
    chart.tabIndex=0;
    chart.dataset.chartType=style==='bar'?(series.length>1?'bar-grouped':'bar-vertical'):style;
    const tip=el('div','position:absolute;top:24px;padding:10px 13px;background:#153b39f5;color:white;max-width:94%;font-size:12px;line-height:1.9;border-radius:10px;box-shadow:0 6px 20px #173a3224;pointer-events:auto;z-index:3;max-height:85%;overflow:auto');
    tip.hidden=true;
    tip.setAttribute('aria-live','polite');
    box.append(chart,tip);
    const legend=el('div','display:flex;justify-content:center;flex-wrap:wrap;gap:4px 14px;padding:9px 0 12px');
    container.replaceChildren(box,legend);
    let hover=-1, x;
    function paint(){
      const w=box.clientWidth;
      if(w<40) return;
      const compactPair=w<500 && pair(data) && style!=='bar' && innerHeight<=720;
      const h=compactPair?Math.max(158,innerHeight-482):w<500?Math.max(212,Math.min(286,innerHeight-416)):Math.max(316,Math.min(420,w*.425));
      const c=resize(chart,w,h,Math.max(1,window.devicePixelRatio));
      const current=series.filter(s=>s.show);
      x=render(c,w,h,data,current,style,hover);
      tip.hidden=hover<0;
      if(hover<0) return;
      tip.replaceChildren(el('strong','display:block',year(data.years[hover])+' · '+data.unit));
      for(const s of current){
        const p=s.points[hover];
        const r=el('div','display:flex;align-items:center;gap:7px;justify-content:space-between');
        const dot=el('i','flex:none;background:'+color(s.idx,isDark())+';border:1px solid white;width:9px;height:9px;border-radius:50%');
        r.append(dot,el('span','flex:1',s.label),el('bdi','white-space:nowrap',p.value==null?'— '+p.reason:number(p.value,data.unit)));
        tip.append(r);
      }
      tip.append(el('small','display:block','مرکز آمار ایران · طرح هزینه و درآمد خانوار · '+data.subtitle));
      tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,x(hover)>w/2?x(hover)-tip.offsetWidth-12:x(hover)+12))+'px';
    }
    const show=i=>{ if(i!==hover){ hover=i; paint(); } };
    let pinned=false;
    const inspect=e=>{
      if(!x) return;
      const pos=e.clientX-chart.getBoundingClientRect().left;
      show(data.years.reduce((best,_,i)=>Math.abs(x(i)-pos)<Math.abs(x(best)-pos)?i:best,0));
    };
    chart.onpointermove=e=>{if(!pinned)inspect(e)};
    chart.onpointerdown=e=>{
      const before=hover;
      inspect(e);
      if(pinned&&before===hover){pinned=false;show(-1)}
      else pinned=true;
    };
    box.onpointerleave=()=>{if(!pinned&&document.activeElement!==chart)show(-1)};
    chart.onblur=()=>{pinned=false;show(-1)};
    tip.onpointerdown=e=>e.preventDefault();
    chart.onfocus=()=>show(hover<0?data.years.length-1:hover);
    chart.onkeydown=e=>{
      if(e.key==='Escape'){pinned=false;show(-1)}
      if(e.key==='Enter'||e.key===' '){e.preventDefault();pinned=!pinned;if(pinned&&hover<0)show(data.years.length-1)}
      if(!tip.hidden&&['PageUp','PageDown'].includes(e.key)){e.preventDefault();tip.scrollTop+=tip.clientHeight*(e.key==='PageUp'?-1:1)}
      if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
        e.preventDefault();
        show(Math.min(data.years.length-1,Math.max(0,e.key==='Home'?0:e.key==='End'?data.years.length-1:hover+(e.key==='ArrowRight'?1:-1))));
      }
    };
    const select=el('select','padding:3px 8px;max-width:62%;font:inherit;border:1px solid var(--night-control,#cbd9d1);border-radius:6px;background:var(--night-surface,white)');
    if(series.length>2){
      const highlight=el('label','display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;padding:8px 0;color:var(--night-muted,#425853)','برجسته در نمودار و تصویر');
      select.add(new Option('همه یکسان',''));
      series.forEach(s=>select.add(new Option(s.label,String(s.idx))));
      select.onchange=()=>{
        series.forEach(s=>{s.focus=select.value===String(s.idx);});
        paint();
      };
      highlight.append(select);
      box.after(highlight);
    }
    series.forEach(s=>{
      const b=el('button','display:inline-flex;align-items:center;gap:7px;border:0;background:transparent;min-height:28px;height:auto;padding:2px 6px;color:var(--night-text,#294642);font-size:12.5px;font-weight:550;white-space:normal;line-height:1.7;text-align:right;cursor:pointer');
      b.append(el('i','width:11px;height:11px;flex-shrink:0;border-radius:50%;background:'+color(s.idx,isDark())),s.label);
      if(pair(data)){
        b.className='period-comparison';
        b.style.fontSize='14px';
        const details=el('span','font-size:13px;font-weight:450');
        details.className='pair-details';
        if(style!=='bar' && s.points.every(p=>Number.isFinite(p.value))){
          const values=el('span','');
          values.className='pair-endpoints';
          const scale=data.unit.includes('تومان')?pairScale(data):1;
          const amount=v=>scale>1&&Math.abs(v/scale)>=.005?fmt(v/scale):scale>1?(v/scale).toLocaleString('fa-IR',{maximumSignificantDigits:3}):number(v,data.unit);
          const unit=scale>1?prefix(scale)+'تومان':data.unit;
          values.append(el('bdi','',amount(s.points[0].value)),' تا ',el('bdi','',amount(s.points[1].value)),' '+unit);
          details.append(values);
        }
        details.append(el('span','',comparison(s,data)));
        b.append(details);
      }
      b.title='نمایش یا پنهان کردن این سری در نمودار و تصویر';
      const updateLegend=()=>{
        b.setAttribute('aria-pressed',String(s.show));
        if(select.options.length){
          select.options[s.idx+1].disabled=!s.show;
          if(s.focus && !s.show){s.focus=false; select.value='';}
          if(s.focus) select.value=String(s.idx);
        }
        b.style.background=s.show?'transparent':'var(--night-raised,#eef3f1)'; b.style.textDecoration=s.show?'none':'line-through';
      };
      updateLegend();
      b.onclick=()=>{
        if(s.show && series.filter(t=>t.show).length===1) return;
        s.show=!s.show;
        updateLegend();
        hover=-1; paint();
      };
      legend.append(b);
    });
    const observer=new ResizeObserver(paint);
    state={data,series,observer,style,price,recolor(){
      series.forEach(s=>legend.children[s.idx].firstChild.style.background=color(s.idx,isDark()));
      paint();
    }};
    observer.observe(box);
    paint();
    document.fonts.ready.then(paint);
  };

  window.addEventListener('themechange',()=>state?.recolor());

  window.exportTrendPNG=async()=>{
    if(!state) return;
    await document.fonts.ready;
    const {data,series,style,price}=state;
    const active=series.filter(s=>s.show);
    const width=1100, margin=52, plotHeight=444;
    const canvas=el('canvas','');
    function page(c){
      let y=40;
      function paragraph(str,size,weight,ink,indent=0){
        font(c,size,weight);
        let line='';
        const write=()=>{text(c,line,width-margin-indent,y,'right',ink); y+=size*1.72;};
        String(str).split(' ').forEach(word=>{
          if(line && c.measureText(line+' '+word).width>width-2*margin-indent){write(); line='';}
          line+=(line?' ':'')+word;
        });
        if(line) write();
      }
      paragraph('بودجهٔ خانوار ایران    /    '+year(data.years[0])+(data.years.length>1?' تا '+year(data.years.at(-1)):''),16,600,'#007568');
      y+=10;
      paragraph(data.title,27,800,'#112f2d');
      paragraph(window.trendSubtitle(data,style)+'   •   '+data.scope,16,480,'#435f5c');
      const focus=active.find(s=>s.focus);
      if(focus) paragraph('سری برجسته، '+focus.label,16,700,color(focus.idx));
      y+=9;
      c.save(); c.translate(margin,y);
      render(c,width-2*margin,plotHeight,data,active,style,-1,true);
      c.restore(); y+=plotHeight+26;
      let pos=width-margin;
      font(c,15,600);
      active.forEach(s=>{
        const label=pair(data)?s.label+'، '+comparison(s,data):s.label;
        const length=c.measureText(label).width+44;
        if(pos-length<margin){pos=width-margin; y+=32;}
        c.fillStyle=color(s.idx); c.beginPath(); c.arc(pos-6,y,6,0,Math.PI*2); c.fill();
        text(c,label,pos-21,y,'right','#213c39');
        pos-=length;
      });
      y+=32;
      c.fillStyle='#d4e4e0'; c.fillRect(margin,y,width-2*margin,1);
      y+=26;
      for(const note of data.notes) paragraph(note,14,450,'#485d5b');
      y+=6;
      paragraph('منبع داده‌ها، طرح هزینه و درآمد خانوار مرکز آمار ایران   •   دهک‌های هزینهٔ خالص جداگانه برای شهر و روستا در هر سال',14,600,'#276c64');
      return Math.ceil(y+16);
    }
    const height=page(canvas.getContext('2d'));
    const scale=Math.min(2,Math.sqrt(23500000/(height*width)),30000/height);
    page(resize(canvas,width,height,scale));
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob) throw new Error('PNG');
    const link=document.createElement('a');
    link.download='HBSIR-'+data.title.slice(0,58)+'-'+data.years[0]+'-'+data.years.at(-1)+(price?'-price-'+price:'')+'.png';
    link.href=URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
})();
