// All monetary observations already use the selected price year and denominator.
window.ComboVisual = (() => {
  'use strict';
  const finite=Number.isFinite;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const indices=[0,1,2,3,4,5];
  const headings=['درآمد','هزینه','سهم','مقدار','مبلغ','ارزش واحد'];
  const names=income=>['درآمد کل','کل هزینهٔ خالص',income?'سهم از درآمد':'سهم از هزینه','مقدار','مبلغ','ارزش واحد'];
  const units=['تومان','تومان','درصد','کیلوگرم','تومان','تومان برای هر کیلوگرم'];
  const applicable=(s,m)=>!(s.income && (m===3 || m===5));
  const endpoints=s=>[s.points[0],s.points.at(-1)];
  const fmt=[0,1,2,3,4].map(d=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:d}));
  const tiny=new Intl.NumberFormat('fa-IR',{maximumSignificantDigits:3});
  const number=(x,d=2,signed=false)=>{
    if (!finite(x)) return '—';
    const a=Math.abs(x);
    return (x<0?'−':signed && x>0?'+':'')+(a && a<10**-d ? tiny : fmt[d]).format(a);
  };
  const precise=new Intl.NumberFormat('fa-IR',{maximumSignificantDigits:15});
  const exact=x=>finite(x)?precise.format(x===0?0:x):'—';
  const figure=(x,d,signed=false,suffix='')=>'<bdi dir="ltr" title="'+exact(x)+'">'+number(x,d,signed)+(finite(x)?suffix:'')+'</bdi>';
  const digits=m=>m===2?3:m===3?4:0;
  const level=(x,m)=>figure(x,digits(m),false,m===2?'٪':'');
  const changeUnit=m=>m===2?'واحد درصد':units[m];
  const rateText=(x,m)=>figure(x,m===2?3:2,true,m===2?'':'٪')+(m===2 && finite(x)?' واحد درصد':'');
  const unitLine=o=>'سالانه برای '+(o.basis==='person'?'هر نفر':'هر خانوار')+' · '+(o.price?'مبالغ به قیمت ثابت '+fa(o.price):'مبالغ به قیمت جاری');
  function difference(s,m) {
    if (!applicable(s,m) || s.points.length<2) return null;
    const [a,b]=endpoints(s).map(p=>p.values[m]);
    return finite(a) && finite(b) && finite(b-a)?b-a:null;
  }
  // The caller sorts by this same unrounded quantity. Zero is a valid share.
  function delta(s,m) {
    m=Number(m);
    const diff=difference(s,m);
    if (!finite(diff) || m===2) return diff;
    const [a,b]=endpoints(s).map(p=>p.values[m]);
    if (a<=0 || b<0) return null;
    const rate=diff/a*100;
    return finite(rate)?rate:null;
  }
  const direction=x=>!finite(x)?'missing':x>0?'up':x<0?'down':'flat';
  const symbols={missing:'—',up:'↑',down:'↓',flat:'='};
  const meanings={missing:'ناموجود',up:'افزایش',down:'کاهش',flat:'ثابت'};
  const small=s=>endpoints(s).some(p=>p?.small);
  function arrow(s,m) {
    const dir=direction(difference(s,m));
    const label=headings[m]+'، '+(applicable(s,m)?meanings[dir]:'کاربرد ندارد');
    return '<span class="cv-'+dir+'" title="'+label+'" aria-label="'+label+'" role="img">'+(applicable(s,m)?symbols[dir]:'×')+'</span>';
  }
  function spark(s,m) {
    if (!applicable(s,m)) return '<span class="cv-muted">کاربرد ندارد</span>';
    const valid=s.points.filter(p=>finite(p.values[m]));
    if (!valid.length) return '<span class="cv-muted">داده‌ای نیست</span>';
    const [first,last]=endpoints(s);
    const ys=valid.map(p=>p.values[m]);
    const policy=globalThis.DashkitCharts?.select({goal:'trend',periods:s.points.map(p=>p.year),
      values:ys,unit:units[m],share:m===2});
    const [lo,hi]=policy?.domain||[Math.min(...ys),Math.max(...ys)];
    const x=p=>first.year===last.year?80:8+144*(p.year-first.year)/(last.year-first.year);
    const y=v=>lo===hi?24:40-32*(v-lo)/(hi-lo);
    let path='', dots='', previous;
    for (const p of valid) {
      const value=p.values[m], cx=x(p), cy=y(value);
      path+=(p.year===previous+1?'L':'M')+cx+' '+cy;
      previous=p.year;
      dots+='<circle cx="'+cx+'" cy="'+cy+'" r="'+(p===first || p===last?3.7:2.5)+'"><title>'+
        fa(p.year)+'، '+exact(value)+' '+units[m]+'</title></circle>';
    }
    return '<svg class="cv-spark cv-'+direction(difference(s,m))+'" viewBox="0 0 160 48" aria-hidden="true">'+
      (lo<0 && hi>0?'<path d="M4 '+y(0)+'H156" stroke="#90a5a0" stroke-dasharray="3 3"/>':'')+
      '<path d="'+path+'" stroke="currentColor" fill="none" stroke-width="2"/>'+dots+'</svg>';
  }
  function detailRow(s,m) {
    const [a,b]=endpoints(s);
    const diff=difference(s,m), rate=delta(s,m);
    const point=p=>'<span class="cv-end">'+level(applicable(s,m)?p.values[m]:null,m)+'<small>'+fa(p.year)+(p.small?' *':'')+'</small></span>';
    const absolute=finite(diff)?figure(diff,digits(m),true)+' '+changeUnit(m):'—';
    return '<div class="cv-row"><div class="cv-label"><strong>'+names(s.income)[m]+'</strong><small>'+units[m]+'</small></div>'+
      '<div class="cv-path" dir="ltr">'+point(a)+spark(s,m)+point(b)+'</div>'+
      '<div class="cv-diff cv-'+direction(diff)+'"><strong>'+arrow(s,m)+' '+(finite(rate)?rateText(rate,m):finite(diff)?'بدون نرخ':'')+'</strong>'+
      (m!==2 && finite(diff)?'<small>اختلاف '+absolute+'</small>':'')+'</div></div>';
  }
  // Share changes are percentage points. For a nonpositive base keep the signed difference.
  function overview(s,o,columns) {
    const [a,b]=endpoints(s);
    const visible=o.totals?[0,1]:indices;
    const entries=visible.map(m=>{
      const label=names(s.income)[m];
      const diff=difference(s,m), rate=delta(s,m);
      const enabled=columns.includes(m)&&applicable(s,m);
      let value;
      if(!enabled)value=s.income?'ویژهٔ کالا':'بدون وزن مشترک';
      else if(finite(rate))value=rateText(rate,m);
      else if(finite(diff))value=figure(diff,digits(m),true)+' '+changeUnit(m);
      else if(a.year===b.year)value=level(a.values[m],m)+' '+units[m];
      else value=(!finite(a.values[m])&&!finite(b.values[m]))?'بدون داده':'بدون داده در '+fa(!finite(a.values[m])?a.year:b.year);
      const mark=finite(diff)?arrow(s,m)+' ':'';
      const text='<span>'+label+'</span><strong class="cv-'+direction(diff)+'">'+mark+value+'</strong>';
      return enabled?'<button type="button" data-focus-metric="'+m+'" aria-pressed="false" aria-controls="metricHistory">'+text+'</button>':
        '<div class="cv-unavailable">'+text+'</div>';
    }).join('');
    return '<div class="cv-summary"><div class="cv-summary-title"><strong>'+
      (a.year===b.year?'سال '+fa(a.year):'تغییر از '+fa(a.year)+' تا '+fa(b.year))+
      '</strong><button type="button" data-all-metrics aria-controls="metricHistory" aria-pressed="true">همهٔ جزئیات</button></div>'+
      '<div class="cv-metrics'+(o.totals?' cv-pair':'')+'" role="group" aria-label="انتخاب سنجه برای نمایش روند">'+entries+'</div></div>';
  }
  function detail(root,s,o) {
    if (!s?.points?.length) {root.replaceChildren();return;}
    const [a,b]=endpoints(s);
    const heading=names(s.income);
    const columns=o.totals?[0,1]:o.withoutWeight?[0,1,2,4]:indices;
    const weightHelp=o.withoutWeight?'<div class="cv-weight"><span>برای نمایش مقدار و ارزش هر کیلو، سبدی از اقلام کیلویی انتخاب کنید.</span><button type="button" data-pick-weight aria-haspopup="dialog">انتخاب اقلام کیلویی</button></div>':'';
    const missed=s.points.some((p,i)=>i && p.year>s.points[i-1].year+1);
    const notes=new Map();
    for (const p of s.points) {
      if (!p.note) continue;
      const note=o.totals||o.withoutWeight?p.note.replace('این انتخاب مقدار قابل مقایسه به کیلوگرم ندارد.','').trim():p.note;
      if(!note)continue;
      if (!notes.has(note)) notes.set(note,[]);
      notes.get(note).push(fa(p.year));
    }
    const caution=s.points.some(p=>p.small)?'<p class="cv-caution">* نمونهٔ کوچک در سال‌های '+
      s.points.filter(p=>p.small).map(p=>fa(p.year)).join('، ')+'، با احتیاط مقایسه کنید.</p>':'';
    const annual='<details class="cv-years"><summary>جدول سالانه و ملاحظات</summary>'+
      '<div tabindex="0" role="region" aria-label="مقادیر سالانه"><table><thead><tr><th>سال</th>'+
      columns.map(m=>'<th>'+heading[m]+'<small>'+units[m]+'</small></th>').join('')+'</tr></thead><tbody>'+
      s.points.map(p=>'<tr><th scope="row">'+fa(p.year)+(p.small?' *':'')+'</th>'+
        columns.map(m=>'<td>'+(applicable(s,m)?level(p.values[m],m):'کاربرد ندارد')+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div></details>';
    root.innerHTML='<section class="cv cv-detail" dir="rtl" aria-label="'+esc(s.label)+'">'+
      '<p class="cv-muted">زمان از چپ به راست است. هر ردیف مقیاس خودش را دارد. شیب ردیف‌ها را با هم مقایسه نکنید.</p>'+
      overview(s,o,columns)+weightHelp+caution+'<div id="metricHistory"><div class="cv-group">بودجهٔ کل</div>'+[0,1].map(m=>detailRow(s,m)).join('')+
      (o.totals?'':'<div class="cv-group">'+(s.income?'منبع درآمد':'قلم یا سبد انتخابی')+'</div>'+columns.slice(2).map(m=>detailRow(s,m)).join(''))+
      '</div>'+(missed?'<p class="cv-muted">سال‌های میانی کامل نیستند. تغییر از ابتدا تا انتهای دوره محاسبه شده است.</p>':'')+
      (indices.some(m=>finite(difference(s,m)) && !finite(delta(s,m)))?'<p class="cv-muted">با مقدار آغاز نامثبت یا پایان منفی، فقط اختلاف نمایش داده می‌شود.</p>':'')+
      [...notes].map(([note,years])=>'<p class="cv-caution">'+years.join('، ')+' · '+esc(note)+'</p>').join('')+
      annual+'</section>';
    const history=root.querySelector('#metricHistory');
    const buttons=root.querySelectorAll('[data-focus-metric]');
    const all=root.querySelector('[data-all-metrics]');
    function focusMetric(chosen){
      const metric=chosen?Number(chosen.dataset.focusMetric):null;
      all.setAttribute('aria-pressed',String(!chosen));
      for(const b of buttons)b.setAttribute('aria-pressed',String(chosen===b));
      history.querySelectorAll('.cv-row').forEach((row,i)=>{row.hidden=chosen!==null&&columns[i]!==metric});
      history.querySelectorAll('.cv-group').forEach((label,i)=>{label.hidden=chosen!==null&&Number(metric>=2)!==i});
    }
    for(const b of buttons)b.onclick=()=>focusMetric(b.getAttribute('aria-pressed')==='true'?null:b);
    all.onclick=()=>focusMetric(null);
  }

  // The same local projection and interior label anchors as the trend map.
  const anchors=[
    [141,136],[142,71],[200,86],[79,51],[60,79],[88,134],[127,190],[214,260],
    [280,225],[321,107],[187,154],[351,284],[92,104],[122,115],[161,184],[110,150],
    [94,164],[162,209],[168,252],[116,82],[240,108],[236,183],[234,300],[176,107],
    [114,48],[167,122],[143,94],[242,69],[275,62],[315,167],[161,96]
  ];
  let serial=0;
  const shapes=new WeakMap();
  function geometry(geo) {
    if (!shapes.has(geo)) {
      const project=([lon,lat])=>((lon-53.7)*Math.cos(32.4*Math.PI/180)*22+215).toFixed(1)+','+((32.4-lat)*22+175).toFixed(1);
      shapes.set(geo,geo.features.map(({geometry:g,properties:{code,name}})=>{
        const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
        const d=polys.flatMap(p=>p.map(ring=>'M'+ring.map(project).join('L')+'Z')).join('');
        return {id:String(code),name,d};
      }));
    }
    return shapes.get(geo);
  }
  function rankValue(row,m) {
    if (finite(row.rate)) return rateText(row.rate,m);
    const diff=difference(row.s,m);
    if (!applicable(row.s,m)) return 'کاربرد ندارد';
    return finite(diff)?'اختلاف '+figure(diff,digits(m),true)+' '+changeUnit(m):'—';
  }
  function map(rows,o,max) {
    const index=new Map(rows.map(row=>[String(row.s.id),row]));
    const missing='cv-missing-'+(++serial);
    const mid=max/2;
    const colors=['#ae4b22','#f2c5ad','#e5ece8','#a7dcd1','#00675e'].map((c,i)=>'var(--zone-change-'+i+', '+c+')');
    const bin=x=>x< -mid?0:x<0?1:x===0?2:x<=mid?3:4;
    const shapes=geometry(o.geo).map(({id,d,name})=>{
      const row=index.get(id), rate=row?.rate, k=finite(rate)?bin(rate):null;
      const [x,y]=anchors[id]||[];
      const fill=!row?'var(--zone-outside,#f4f5f5)':k===null?'url(#'+missing+')':colors[k];
      const text=row&&x?'<text x="'+x+'" y="'+(y+4)+'" fill="'+(k===0 || k===4?'var(--zone-dark, white)':'var(--zone-light,#183431)')+'">'+
        (row.rank?fa(row.rank):'—')+'</text>':'';
      const access=row?'role="button" tabindex="'+(row.i===0?0:-1)+'" data-cv-index="'+row.i+'" aria-label="'+
        esc(name)+'، '+(row.rank?'رتبهٔ '+fa(row.rank)+'، '+number(rate,3,true)+(o.metric===2?' واحد درصد':' درصد'):'بدون رتبه')+'"':'';
      return '<path d="'+d+'" fill="'+fill+'" fill-rule="evenodd" '+access+'><title>'+esc(name)+'</title></path>'+text;
    }).join('');
    const neg=figure(-mid,3,true),pos=figure(mid,3,true);
    const thresholds=max?[['کمتر از '+neg,0],[neg+' تا پیش از صفر',1],['صفر',2],
      ['بیش از صفر تا '+pos,3],['بیش از '+pos,4]]:[['بدون تغییر',2]];
    return '<div class="cv-geo"><div class="cv-map-readout" aria-live="polite">عدد روی استان، رتبهٔ تغییر است.</div>'+
      '<svg viewBox="0 0 430 350" role="group" aria-label="نقشهٔ تغییر استان‌ها، حرکت با کلیدهای جهت و انتخاب با ورود">'+
      '<defs><pattern id="'+missing+'" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#eee"/>'+
      '<path stroke="#889b9c" d="M0 5L5 0"/></pattern></defs>'+shapes+'</svg>'+
      '<div class="cv-legend">'+thresholds.map(([text,i])=>'<span><i style="background:'+colors[i]+'"></i>'+text+'</span>').join('')+
      '<span><i class="cv-hatch"></i>بدون رتبه</span>'+(rows.length<o.geo.features.length?'<span><i class="cv-out"></i>خارج از انتخاب</span>':'')+'</div>'+
      '<p class="cv-source">'+(o.metric===2?'واحد درصد':'درصد تغییر')+' · <a href="/map-source.txt">مرزها</a> © <a href="https://www.openstreetmap.org/copyright">مشارکت‌کنندگان OpenStreetMap</a></p></div>';
  }
  function compare(root,seriesList,o) {
    if (!seriesList.length) {root.replaceChildren();return;}
    const m=Number(o.metric), first=seriesList[0];
    const [a,b]=endpoints(first);
    let rank=0, last;
    const rows=seriesList.map((s,i)=>{
      const rate=delta(s,m);
      if (finite(rate) && rate!==last) rank=i+1;
      last=rate;
      return {i,s,rate,rank:finite(rate)?rank:null};
    });
    const max=Math.max(...rows.map(r=>Math.abs(r.rate)),0);
    const mapChoice=globalThis.DashkitCharts?.select({goal:'map',geometry:o.geo?.features?.length,values:rows.map(r=>r.rate)});
    const hasMap=o.split==='province' && o.geo?.features?.length && mapChoice?.type!=='table';
    const size=o.split==='province'?31:20;
    const pages=Math.ceil(rows.length/size);
    const host=document.createElement('section');
    host.className='cv cv-compare';
    host.dir='rtl';
    host.innerHTML='<h3>تغییر '+names(first.income)[m]+' از '+fa(a?.year)+' تا '+fa(b?.year)+' · '+(m===2?'واحد درصد':'درصد')+'</h3>'+
      '<p class="cv-muted">پیکان‌ها جهت تغییر عدد را نشان می‌دهند.'+(first.income?' × یعنی کاربرد ندارد.':'')+'</p>'+
      (rows.some(r=>small(r.s))?'<p class="cv-caution">* نمونهٔ کوچک، مقایسه با احتیاط</p>':'')+
      (rows.some(r=>!r.rank && finite(difference(r.s,m)))?'<p class="cv-muted">آغاز نامثبت یا پایان منفی، بدون نرخ و رتبه و با اختلاف دو سال نشان داده می‌شود.</p>':'')+
      (!hasMap && o.split==='province'?'<p class="cv-muted">نقشه در دسترس نیست. از فهرست استان‌ها استفاده کنید.</p>':'')+
      '<div class="cv-split'+(hasMap?' cv-with-map':'')+'">'+(hasMap?map(rows,o,max):'')+
      '<div class="cv-results"><div class="cv-pager"></div><div class="cv-legend-row"><span>رتبه و نام</span><span class="cv-signs">'+
      headings.map((v,i)=>'<span'+(m===i?' class="cv-focus"':'')+'>'+v+'</span>').join('')+'</span><span>تغییر</span></div>'+
      '<div class="cv-ranking"></div></div></div></section>';
    root.replaceChildren(host);
    const list=host.querySelector('.cv-ranking'), pager=host.querySelector('.cv-pager');
    function render(page) {
      list.innerHTML=rows.slice(page*size,(page+1)*size).map(row=>{
        const {s,i,rank,rate}=row;
        const width=max && finite(rate)?50*Math.abs(rate)/max:0;
        const reason=endpoints(s).map(p=>p?.note).filter(Boolean).join(' · ');
        return '<button type="button" class="cv-result" data-cv-index="'+i+'" title="'+esc(reason||'مشاهدهٔ جزئیات')+'">'+
          '<span class="cv-name"><bdi>'+fa(rank??'—')+'</bdi><span>'+esc(s.label)+(small(s)?' *':'')+'</span></span>'+
          '<span class="cv-signs">'+indices.map(k=>arrow(s,k)).join('')+'</span>'+
          '<span class="cv-value cv-'+direction(rate)+'">'+rankValue(row,m)+
          (finite(rate)?'<span class="cv-bar"><i style="width:'+width+'%;'+(rate<0?'right':'left')+':50%"></i></span>':'')+'</span></button>';
      }).join('');
      list.scrollTop=0;
      if (pages>1) {
        pager.querySelector('select').value=page;
        pager.querySelector('[data-step="-1"]').disabled=page===0;
        pager.querySelector('[data-step="1"]').disabled=page===pages-1;
      }
    }
    if (pages>1) {
      pager.innerHTML='<button data-step="-1" type="button">قبلی</button><select aria-label="صفحهٔ نتایج">'+
        Array.from({length:pages},(_,i)=>'<option value="'+i+'">'+fa(i*size+1)+' تا '+fa(Math.min((i+1)*size,rows.length))+' از '+fa(rows.length)+'</option>').join('')+
        '</select><button data-step="1" type="button">بعدی</button>';
      const page=pager.querySelector('select');
      page.onchange=()=>render(Number(page.value));
      pager.onclick=e=>{
        if (!e.target.dataset.step) return;
        render(Number(page.value)+Number(e.target.dataset.step));
        if (e.target.disabled) page.focus();
      };
    }
    render(0);
    host.onclick=e=>{
      const target=e.target.closest('[data-cv-index]');
      if (target) o.select(rows[target.dataset.cvIndex].s.id);
    };
    if (hasMap) {
      const readout=host.querySelector('.cv-map-readout');
      const svg=host.querySelector('svg');
      const paths=[...svg.querySelectorAll('[data-cv-index]')].sort((a,b)=>a.dataset.cvIndex-b.dataset.cvIndex);
      svg.onkeydown=e=>{
        const i=paths.indexOf(e.target);
        if (i<0) return;
        if (['Enter',' '].includes(e.key)) {
          e.preventDefault();
          o.select(rows[e.target.dataset.cvIndex].s.id);
          return;
        }
        const next={ArrowDown:i+1,ArrowLeft:i+1,ArrowUp:i-1,ArrowRight:i-1,Home:0,End:paths.length-1}[e.key];
        if (!finite(next)) return;
        e.preventDefault();
        const target=paths[(next+paths.length)%paths.length];
        paths[i].tabIndex=-1;
        target.tabIndex=0;
        target.focus();
      };
      let active;
      function highlight(e) {
        const index=e.target.closest('[data-cv-index]')?.dataset.cvIndex;
        if (index===active) return;
        host.querySelectorAll('.cv-active').forEach(el=>el.classList.remove('cv-active'));
        active=index;
        if (index===undefined) {readout.textContent='عدد روی استان، رتبهٔ تغییر است.';return;}
        const row=rows[index];
        readout.innerHTML=esc(row.s.label)+' · '+rankValue(row,m)+(small(row.s)?' *':'');
        host.querySelectorAll('[data-cv-index="'+index+'"]').forEach(el=>el.classList.add('cv-active'));
      }
      host.addEventListener('pointerover',highlight);
      host.addEventListener('focusin',highlight);
      host.addEventListener('pointerleave',highlight);
    }
  }
  return {detail,compare,delta};
})();
