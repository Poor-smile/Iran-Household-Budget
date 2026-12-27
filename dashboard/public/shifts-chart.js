// Paired annual observations, already weighted and adjusted by the host.
window.ShiftsChart=(()=>{
  'use strict';
  const observers=new WeakMap();
  const colors=['#00675e','#ae4b22'], marks=['●','◆'];
  const directions=['کاهش','ثبات','افزایش'];
  const finite=Number.isFinite;
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const formats=Array.from({length:6},(_,d)=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:d}));
  const tiny=new Intl.NumberFormat('fa-IR',{maximumSignificantDigits:3});
  const isolate=x=>'\u2066'+x+'\u2069';
  function number(x,d=2,signed=false) {
    if (!finite(x)) return '—';
    const n=Math.abs(x);
    return (x<0?'−':signed && x>0?'+':'')+(n && n<10**-d?tiny:formats[d]).format(n);
  }
  const difference=(a,b)=>finite(a)&&finite(b)?b-a:null;
  const mean=xs=>xs.every(finite)?xs.reduce((a,b)=>a+b,0)/xs.length:null;
  const arrow=x=>!finite(x)?'—':x>0?'↑':x<0?'↓':'=';
  const signName=x=>!finite(x)?'ناموجود':directions[Math.sign(x)+1];
  function model({a,b,metric,basis,price,context}) {
    const m=Number(metric), share=m===2;
    const name=share?'سهم از '+(a.income?'کل درآمد':'کل هزینهٔ خالص'):['مقدار تأمین','مبلغ','ارزش واحد'][m-3];
    const unit=['درصد','کیلوگرم','تومان','تومان برای هر کیلوگرم'][m-2];
    const scope=(m===3||m===4?' · سالانه برای '+(basis==='person'?'هر نفر':'هر خانوار'):'')+
      (m>=4?' · '+(price?'قیمت ثابت '+fa(price):'قیمت جاری'):'');
    const labels=[a.label,b.label];
    const points=[a,b].map(s=>new Map(s.points.map(p=>[p.year,p])));
    const all=[...points[0].keys(),...points[1].keys()].filter(Number.isInteger);
    if (!all.length) return {years:[]};
    const first=Math.min(...all),last=Math.max(...all);
    const years=Array.from({length:last-first+1},(_,i)=>first+i);
    const end=years.length-1;
    const series=points.map(map=>years.map(y=>{
      const p=map.get(y),v=p?.values[m];
      return {value:finite(v)?v:null,small:Boolean(p?.small),note:p?.note || (!finite(v)?'دادهٔ قابل نمایش نیست.':'')};
    }));
    const values=series.flat().map(p=>p.value).filter(finite);
    const maximum=Math.max(0,...values.map(Math.abs));
    const scale=m<4?1:maximum>=1e9?1e9:maximum>=1e6?1e6:maximum>=1e3?1e3:1;
    const axis=({1:'',1000:'هزار ',1000000:'میلیون ',1000000000:'میلیارد '})[scale]+unit;
    const digits=share?3:m===3?4:0;
    const level=x=>isolate(number(x,digits)+(share && finite(x)?'٪':''));
    const value=p=>level(p.value)+(p.small?' *':'');
    function summary(start,finish) {
      const diff=difference(start,finish);
      if (!finite(diff)) return {main:'دادهٔ ناکافی',extra:'',diff};
      const absolute=isolate(number(diff,digits,true))+' '+(share?'واحد درصد':unit);
      if (share) return {main:absolute,extra:'',diff};
      if (start<=0||finish<0) return {main:absolute,extra:'نرخ محاسبه نمی‌شود',diff};
      return {main:isolate(number(diff/start*100,2,true)+'٪'),extra:absolute,diff};
    }
    const totals=series.map(s=>summary(s[0].value,end?s[end].value:null));
    const smooth=series.map(s=>end>=5?summary(mean(s.slice(0,3).map(p=>p.value)),mean(s.slice(-3).map(p=>p.value))):null);
    const changes=years.slice(1).map((year,j)=>{
      const diffs=series.map(s=>difference(s[j].value,s[j+1].value));
      const summaries=series.map(s=>summary(s[j].value,s[j+1].value));
      return {year,diffs,summaries,valid:diffs.every(finite),small:series.some(s=>s[j].small||s[j+1].small)};
    });
    const flags=[];
    if (series.some(s=>s.some(p=>p.small))) flags.push('ستاره، نقطهٔ توخالی و خط‌چین نشانهٔ نمونهٔ کوچک‌اند. با احتیاط مقایسه کنید.');
    if (series.some(s=>s.some(p=>p.value===null))) flags.push('«—» یعنی مقدار در دسترس نیست. علت‌ها در جدول سالانه آمده‌اند.');
    if (!share && series.some(s=>s[0].value!==null && (s[0].value<=0 || s[end].value<0)))
      flags.push('برای مبدأ نامثبت یا پایان منفی فقط اختلاف نمایش داده می‌شود.');
    if (m===5) flags.push('ارزش واحد از نسبت مبلغ به مقدار به دست می‌آید و به ترکیب کالاها نیز وابسته است.');
    // Keep series order, arrows and marker shapes tied to the user's baskets.
    // Income stays teal when compared with expenditure, including in the PNG.
    const reverseColors=!a.income && Boolean(b.income);
    return {reverseColors,m,name,unit,scope,labels,first,last,years,end,series,values,scale,axis,level,value,totals,smooth,changes,flags,context};
  }

  function font(c,size,weight=500) {c.font=weight+' '+size+'px Vazirmatn,Tahoma,sans-serif';}
  function text(c,t,x,y,align='right',color='#435e59') {
    c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.direction='rtl';
    c.fillText(t,x,y);
  }
  // The downloaded figure and the responsive plot share one coordinate system.
  function paint(c,w,h,data,active,print=false,night=null) {
    const tones=night?.series||colors;
    const palette=data.reverseColors?[tones[1],tones[0]]:tones;
    const paper=night?.surface||'white';
    const label=night?.label||'#435e59';
    const {years,end,values,scale}=data;
    const fs=print?18:12;
    font(c,fs);
    const policy=globalThis.DashkitCharts?.select({goal:'trend',periods:years,values,
      unit:data.unit,seriesCount:2,share:data.m===2});
    const [min,max]=policy?.domain||[Math.min(0,...values),Math.max(0,...values)];
    const span=(max-min || 1)/4, power=10**Math.floor(Math.log10(span));
    const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*power>=span)*power;
    const lo=Math.floor(min/step),hi=Math.ceil((max||(!min?1:0))/step);
    const ticks=Array.from({length:hi-lo+1},(_,i)=>number((lo+i)*step/scale,5));
    const left=Math.max(25,...ticks.map(t=>c.measureText(t).width))+14;
    const right=w-(print?35:20),top=print?23:15,bottom=h-(print?44:31);
    const x=i=>left+(right-left)*(end?i/end:.5);
    const y=v=>bottom-(v/step-lo)/(hi-lo)*(bottom-top);
    const line=(x1,y1,x2,y2,color,width=1,dash=[])=>{
      c.beginPath();c.setLineDash(dash);c.moveTo(x1,y1);c.lineTo(x2,y2);
      c.lineWidth=width;c.strokeStyle=color;c.stroke();c.setLineDash([]);
    };
    c.fillStyle=paper;c.fillRect(0,0,w,h);
    if (!values.length) {
      text(c,'برای این انتخاب دادهٔ قابل رسم وجود ندارد.',w/2,h/2,'center',label);
      return ()=>0;
    }
    ticks.forEach((t,i)=>{
      const py=y((i+lo)*step);
      line(left,py,right,py,i+lo===0?'#889c98':night?.line||'#dce7e2');
      text(c,isolate(t),left-9,py,'right',label);
    });
    const slots=Math.max(1,Math.floor((right-left)/(c.measureText(fa(1403)).width+13)));
    const stride=Math.max(1,Math.ceil(end/slots));
    years.forEach((year,i)=>{
      if (i===0||i===end||(!(i%stride) && end-i>=stride)) text(c,fa(year),x(i),bottom+fs+6,'center',label);
    });
    if (active!=null) line(x(active),top,x(active),bottom,night?.label||'#6c8382',1,[3,4]);
    if(!end && policy?.type==='bar-grouped'){
      const size=Math.min(75,(right-left)/4);
      data.series.forEach((s,j)=>{
        if(!finite(s[0].value))return;
        c.fillStyle=palette[j];
        c.fillRect(x(0)+(j-1)*size+3,y(0),size-6,y(s[0].value)-y(0));
      });
      return x;
    }
    data.series.forEach((s,j)=>{
      for (let i=1;i<s.length;i++) {
        const a=s[i-1],b=s[i];
        if (!finite(a.value)||!finite(b.value)) continue;
        line(x(i-1),y(a.value),x(i),y(b.value),palette[j],print?4:2.6,a.small||b.small?[5,4]:[]);
      }
    });
    data.series.forEach((s,j)=>s.forEach((p,i)=>{
      if (!finite(p.value)) return;
      const stacked=p.value===data.series[1-j][i].value;
      const px=x(i),py=y(p.value),r=(print?6:w<400?3:4)+(active===i?1.5:0)+(stacked?(j?-1:2):0);
      c.beginPath();
      if (j) {
        c.moveTo(px,py-r-1);c.lineTo(px+r+1,py);c.lineTo(px,py+r+1);c.lineTo(px-r-1,py);c.closePath();
      } else c.arc(px,py,r,0,Math.PI*2);
      c.fillStyle=p.small?paper:palette[j];c.strokeStyle=palette[j];c.lineWidth=1.6;c.fill();c.stroke();
    }));
    return px=>Math.max(0,Math.min(end,Math.round((px-left)/(right-left)*end)));
  }

  function frequency(d,pair) {
    const hit=row=>row.valid && row.diffs.every((v,i)=>Math.sign(v)===pair[i]);
    const valid=d.changes.filter(x=>x.valid),matches=valid.filter(hit);
    const label=valid.length?fa(matches.length)+' بار از '+fa(valid.length)+' تغییر سالانهٔ قابل مقایسه':'سال‌های متوالی کافی برای مقایسه نداریم.';
    const selection=pair.map((v,i)=>marks[i]+' '+directions[v+1]).join(' و ');
    return {hit,label,selection,years:matches.map(x=>fa(x.year)+(x.small?'*':''))};
  }
  function sensitivity(d) {
    if (d.end<5) return 'مقایسهٔ دو دورهٔ سه‌سالهٔ جدا به دست‌کم شش سال نیاز دارد.';
    return 'میانگین سال‌های '+fa(d.first)+' تا '+fa(d.first+2)+' در برابر '+fa(d.last-2)+' تا '+fa(d.last);
  }
  const smoothHint='وزن سال‌ها برابر است. اگر حتی یک سال از این دو دوره برای سبدی موجود نباشد، تغییر میانگین آن محاسبه نمی‌شود.';
  const caution='حرکت خلاف‌جهت به‌تنهایی جانشینی دو سبد را ثابت نمی‌کند.';
  function endpointText(d,j) {
    const s=d.series[j];
    return 'از '+d.value(s[0])+' در '+fa(d.first)+' به '+d.value(s[d.end])+' در '+fa(d.last);
  }
  function seriesText(d,j) {
    return marks[j]+' '+d.labels[j]+'   ·   '+endpointText(d,j)+'   ·   '+d.totals[j].main+
      (d.totals[j].extra?'  ('+d.totals[j].extra+')':'');
  }
  async function download(d,pair) {
    await document.fonts.ready;
    const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
    const w=1200,pad=50,width=w-2*pad,chartHeight=420;
    const lines=[];
    let cursor=42;
    // Measure wrapped Persian text before allocating the final export height.
    function paragraph(value,size=19,weight=500,color='#385652') {
      if (!value) return;
      font(c,size,weight);
      let line='';
      function push() {
        lines.push({line,size,weight,color,y:cursor});
        cursor+=size*1.65;
        line='';
      }
      for (const word of String(value).split(/\s+/)) {
        if (line && c.measureText(line+' '+word).width>width) push();
        if (c.measureText(word).width>width) {
          for (const ch of word) {
            if (c.measureText(line+ch).width>width) push();
            line+=ch;
          }
        } else line+=(line?' ':'')+word;
      }
      if (line) push();
    }
    paragraph('تغییر '+d.name+' از '+fa(d.first)+' تا '+fa(d.last),30,780,'#172e31');
    paragraph(d.context);
    paragraph('واحد ارقام، '+d.unit+d.scope+' · محور عمودی، '+d.axis+(d.m<4?' · بدون تعدیل تورم':''));
    d.series.forEach((_,j)=>paragraph(seriesText(d,j),21,670,colors[d.reverseColors?1-j:j]));
    const chartY=cursor;
    cursor+=chartHeight+24;
    const freq=frequency(d,pair);
    paragraph(freq.selection+'   ·   '+freq.label+(freq.years.length?'   ·   '+freq.years.join('، '):''),20,670);
    paragraph(sensitivity(d),20,670);
    if (d.end>=5) {
      paragraph(d.smooth.map((s,j)=>marks[j]+' '+s.main+(d.series[j].some((p,i)=>p.small && (i<3 || i>d.end-3))?' *':'')).join('     ·     ')+'    ·    '+smoothHint,18);
    }
    for (const flag of d.flags) paragraph(flag.replace('علت‌ها در جدول سالانه آمده‌اند.',''),18,500,'#8a401c');
    paragraph(caution,18);
    paragraph('منبع، طرح هزینه و درآمد خانوار مرکز آمار ایران · داشبورد بودجهٔ خانوار ایران',17);
    canvas.width=w*2;canvas.height=Math.ceil(cursor+24)*2;
    c.scale(2,2);c.fillStyle='#fff';c.fillRect(0,0,w,canvas.height/2);
    for (const {line,size,weight,color,y} of lines) {
      font(c,size,weight);text(c,line,w-pad,y,'right',color);
    }
    c.translate(pad,chartY);paint(c,width,chartHeight,d,null,true);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('PNG unavailable');
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='HBSIR-shifts-'+d.first+'-'+d.last+'-'+d.m+'.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }

  function render(root,options) {
    observers.get(root)?.disconnect();
    const d=model(options);
    if (!d.years.length || (d.m===2 && Boolean(options.a.income)!==Boolean(options.b.income))) {
      root.textContent=d.years.length?'سهم با دو مخرج متفاوت قابل مقایسه نیست.':'داده‌ای برای این بازه وجود ندارد.';
      return;
    }
    const host=document.createElement('section');
    host.className='sc-panel';host.dir='rtl';
    const tone=j=>d.reverseColors?1-j:j;
    const previous=Array.from(root.querySelectorAll('.sc-dir select'),s=>Number(s.value));
    const mark=j=>'<span class="sc-mark sc-'+tone(j)+'" aria-hidden="true">'+marks[j]+'</span>';
    const keyed=j=>mark(j)+' '+esc(d.labels[j]);
    const both='<div class="sc-pair-title">'+d.labels.map((_,j)=>'<b>'+keyed(j)+'</b>').join('')+'</div>';
    const opposite=d.totals[0].diff*d.totals[1].diff<0;
    const control=j=>'<label class="sc-dir">'+mark(j)+' سبد '+(j?'دوم':'اول')+
      '<select aria-label="سبد '+(j?'دوم':'اول')+'، جهت تغییر '+esc(d.labels[j])+'">'+directions.map((t,i)=>
        '<option value="'+(i-1)+'" '+(i-1===(previous[j]??(j?-1:1))?'selected':'')+'>'+t+'</option>').join('')+'</select></label>';
    const sensitivityHTML=d.end<5?'':'<div class="sc-averages">'+d.smooth.map((s,j)=>
      '<div>'+mark(j)+' <strong>'+s.main+'</strong>'+(d.series[j].some((p,i)=>p.small && (i<3 || i>d.end-3))?' *':'')+'</div>').join('')+
      '</div>'+(d.smooth[0].diff*d.smooth[1].diff<0?'<p>'+caution+'</p>':'')+'<p>'+smoothHint+'</p>';
    host.innerHTML='<div class="sc-head"><h3>'+d.name+' · '+fa(d.first)+' تا '+fa(d.last)+'</h3>'+
      '<button class="sc-png" type="button" aria-label="دریافت تصویر PNG"><svg class="ms" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#download"/></svg>PNG</button></div>'+
      '<p class="sc-error" role="status"></p><p>'+d.unit+d.scope+'</p>'+
      (options.directionPanel?both:'')+
      '<div class="sc-keys">'+d.totals.map((t,j)=>'<div class="sc-key sc-'+tone(j)+'"><strong>'+keyed(j)+'</strong>'+
        '<div class="sc-level">'+endpointText(d,j)+'</div><div><b>'+t.main+'</b>'+(t.extra?' <small>('+t.extra+')</small>':'')+'</div></div>').join('')+'</div>'+
      (opposite?'<p class="sc-caution">'+caution+'</p>':'')+
      '<p data-info>محور عمودی، '+d.axis+' · زمان از چپ به راست</p>'+
      (d.scale>1?'<p class="sc-axis">'+d.axis+'</p>':'')+
      '<canvas class="sc-canvas" tabindex="0" role="slider" dir="ltr" aria-label="سال نمودار '+d.name+'، برای بررسی سال‌ها از کلیدهای جهت استفاده کنید" aria-valuemin="'+d.first+'" aria-valuemax="'+d.last+'"></canvas>'+
      '<div class="sc-read"></div>'+
      (d.flags.length?'<div class="sc-quality">'+d.flags.map(f=>'<p>'+f+'</p>').join('')+'</div>':'')+
      '<div class="sc-annual"><h4>تغییر نسبت به سال قبل</h4>'+
      '<div class="sc-choose">'+control(0)+control(1)+'</div>'+
      '<strong class="sc-count" role="status"></strong><div class="sc-changes"></div>'+
      '<div class="sc-year-change"></div><p class="sc-annual-note"></p><p>پیکان راست برای سبد اول و پیکان چپ برای سبد دوم است.</p><p data-info>برای دیدن تغییر هر سال، سال را انتخاب کنید.</p></div>'+
      '<div class="sc-sensitivity"><h4>تغییر میانگین سه‌ساله</h4><p>'+sensitivity(d)+'</p>'+sensitivityHTML+'</div>'+
      '<section class="sc-table"><h4>جدول سالانه و کیفیت داده‌ها</h4>'+
      '<p>'+d.unit+d.scope+'</p><table><thead><tr><th>سال</th>'+d.labels.map((_,j)=>'<th>'+keyed(j)+'</th>').join('')+'</tr></thead>'+
      '<tbody>'+d.years.map((year,i)=>'<tr><th scope="row">'+fa(year)+'</th>'+d.series.map(s=>'<td>'+d.value(s[i])+
        (s[i].note?'<small>'+esc(s[i].note)+'</small>':'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>';
    root.replaceChildren(host);
    const find=selector=>host.querySelector(selector);
    const canvas=find('canvas'), read=find('.sc-read'), changes=find('.sc-changes');
    if(d.series.some(s=>s.some(p=>p.value===null))&&options.showTable){
      const link=document.createElement('button');
      link.textContent='بررسی علت در جدول';link.className='sc-reason';
      link.onclick=options.showTable;
      find('.sc-quality').append(link);
    }
    const directionsBox=find('.sc-choose');
    if(options.directionPanel)for(const select of directionsBox.querySelectorAll('select')){
      const row=document.createElement('div');
      row.className='filter-segments';
      row.setAttribute('role','group');row.setAttribute('aria-label',select.getAttribute('aria-label'));
      select.hidden=true;
      for(const opt of select.options){
        const b=document.createElement('button');b.type='button';b.textContent=opt.text;b.dataset.value=opt.value;
        b.onclick=()=>{select.value=opt.value;select.dispatchEvent(new Event('change',{bubbles:true}))};
        row.append(b);
      }
      select.parentElement.after(row);
    }
    const pair=()=>Array.from(directionsBox.querySelectorAll('select'),s=>Number(s.value));
    let active=d.end, nearest=()=>d.end, width=0, height=0, night;
    function updatePalette(){
      const style=getComputedStyle(host);
      const get=key=>style.getPropertyValue(key).trim();
      night=document.documentElement.dataset.theme==='dark'?{
        surface:get('--night-surface'),line:get('--night-line'),label:get('--sc-muted'),
        series:[get('--sc-first'),get('--sc-second')]
      }:null;
    }
    updatePalette();
    function redraw() {
      width=canvas.clientWidth;height=canvas.clientHeight;
      if (!width || !height) return;
      const scale=Math.min(3,window.devicePixelRatio||1);
      canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
      const c=canvas.getContext('2d');
      c.scale(scale,scale);
      nearest=paint(c,width,height,d,active,false,night);
    }
    function show(i) {
      active=i;
      const row=d.series.map((s,j)=>mark(j)+' '+d.value(s[i]));
      read.innerHTML='<strong>'+fa(d.years[i])+'</strong>'+row.map(x=>'<span>'+x+'</span>').join('');
      for(const step of [-1,1]){
        const b=document.createElement('button');b.type='button';b.className='sc-step';
        b.textContent=step<0?'سال قبل':'سال بعد';b.disabled=i+step<0||i+step>d.end;
        b.onclick=()=>{show(i+step);const next=read.querySelectorAll('.sc-step')[step<0?0:1];(next.disabled?canvas:next).focus({preventScroll:true})};
        if(step<0)read.prepend(b);else read.append(b);
      }
      const r=d.changes[i-1];
      find('.sc-year-change').innerHTML=r?'<span>از '+fa(r.year-1)+' تا '+fa(r.year)+(r.small?' *':'')+'</span>'+
        r.summaries.map((v,j)=>'<span>'+mark(j)+' '+v.main+'</span>').join(''):'';
      canvas.setAttribute('aria-valuenow',d.years[i]);
      canvas.setAttribute('aria-valuetext',fa(d.years[i])+'، '+d.series.map((s,j)=>d.labels[j]+' '+d.value(s[i])+' '+d.unit).join('، '));
      for (const button of changes.children) button.setAttribute('aria-pressed',Number(button.dataset.i)===i);
      redraw();
    }
    function update() {
      for(const select of directionsBox.querySelectorAll('select')){
        for(const b of select.parentElement.nextElementSibling?.querySelectorAll('button')||[]){
          b.setAttribute('aria-pressed',String(b.dataset.value===select.value));
        }
      }
      const result=frequency(d,pair());
      find('.sc-count').textContent=result.selection+' · '+result.label;
      find('.sc-annual-note').textContent=pair()[0]*pair()[1]<0&&result.years.length?caution:'';
      changes.innerHTML=d.changes.map((r,j)=>{
        const desc=fa(r.year)+'، '+r.diffs.map((x,k)=>d.labels[k]+' '+signName(x)).join('، ')+(r.small?'، نمونهٔ کوچک':'');
        return '<button type="button" data-i="'+(j+1)+'" aria-label="'+esc(desc)+'" title="'+esc(desc)+'" '+
          'class="'+(result.hit(r)?'sc-match':'')+'" aria-pressed="'+(j+1===active)+'">'+
          '<span>'+fa(r.year)+(r.small?'*':'')+'</span><span class="sc-arrows">'+r.diffs.map((x,k)=>'<b class="sc-'+tone(k)+'">'+arrow(x)+'</b>').join('')+'</span></button>';
      }).join('');
    }
    directionsBox.onchange=update;
    options.directionPanel?.replaceChildren(directionsBox);
    changes.onclick=e=>{const b=e.target.closest('button');if (b) show(Number(b.dataset.i));};
    canvas.onpointermove=canvas.onpointerdown=e=>{
      const i=nearest(e.clientX-canvas.getBoundingClientRect().left);
      if (i!==active) show(i);
    };
    canvas.onkeydown=e=>{
      const i={ArrowLeft:active-1,ArrowRight:active+1,ArrowUp:active+1,ArrowDown:active-1,Home:0,End:d.end}[e.key];
      if (finite(i)) {e.preventDefault();show(Math.max(0,Math.min(i,d.end)));}
    };
    find('.sc-png').onclick=async e=>{
      const button=e.currentTarget;
      button.disabled=true;find('.sc-error').textContent='';
      try {await download(d,pair());}
      catch {find('.sc-error').textContent='تصویر آماده نشد. دوباره تلاش کنید.';}
      finally {button.disabled=false;}
    };
    update();show(active);
    const observer=new ResizeObserver(()=>{if (canvas.clientWidth!==width || canvas.clientHeight!==height) redraw();});
    const changeTheme=()=>{updatePalette();redraw()};
    window.addEventListener('themechange',changeTheme);
    observer.observe(canvas);
    observers.set(root,{disconnect(){
      observer.disconnect();
      window.removeEventListener('themechange',changeTheme);
    }});
    document.fonts.ready.then(()=>{if(host.isConnected) redraw();});
  }
  return {render};
})();
