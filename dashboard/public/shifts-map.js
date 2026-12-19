// A province remains selectable even when none of its deciles has usable data.
window.ShiftsMap=(()=>{
  'use strict';
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const finite=Number.isFinite;
  const isolate=x=>'\u2066'+x+'\u2069';
  const decimal=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3});
  const tiny=new Intl.NumberFormat('fa-IR',{maximumSignificantDigits:3});
  const whole=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0});
  const ordered=new Intl.Collator('fa-IR');
  const layouts=new WeakMap();
  let serial=0;
  const anchors=[
    [141,136],[142,71],[200,86],[79,51],[60,79],[88,134],[127,190],[214,260],
    [280,225],[321,107],[187,154],[351,284],[92,104],[122,115],[161,184],[110,150],
    [94,164],[162,209],[168,252],[116,82],[240,108],[236,183],[234,300],[176,107],
    [114,48],[167,122],[143,94],[242,69],[275,62],[315,167],[161,96]
  ];
  const breaks={3:['آذربایجان','شرقی'],4:['آذربایجان','غربی'],9:['خراسان','رضوی'],
    11:['سیستان و','بلوچستان'],14:['چهارمحال','و بختیاری'],17:['کهگیلویه','و بویراحمد'],
    28:['خراسان','شمالی'],29:['خراسان','جنوبی']};
  const light='#193c3c',muted='#49635e';
  function number(n,money=false) {
    const a=Math.abs(n);
    const fmt=a && a<(money?1:.001)?tiny:money?whole:decimal;
    return isolate((n<0?'−':n>0?'+':'')+fmt.format(a));
  }
  function geometry(geo) {
    if (!layouts.has(geo)) {
      const xy=([x,y])=>((x-53.7)*Math.cos(32.4*Math.PI/180)*22+215).toFixed(1)+','+((32.4-y)*22+175).toFixed(1);
      const paths=geo.features.map(({geometry:g,properties:{code,name}})=>{
        const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
        const path=polys.flatMap(p=>p.map(ring=>'M'+ring.map(xy).join('L')+'Z')).join('');
        const [x,y]=anchors[code];
        const size=[14,17,30,26,4].includes(code)?5.8:[0,1,5,13,16,19,23,24,25,27].includes(code)?6.9:8.5;
        return {id:String(code),label:name,x,y,path,size,lines:breaks[code]||[name]};
      });
      layouts.set(geo,paths.sort((a,b)=>ordered.compare(a.label,b.label)));
    }
    return layouts.get(geo);
  }
  const special={
    missing:{label:'دادهٔ کافی نیست',fill:'#e8edeb',hatch:'#96a6a6'},
    filtered:{label:'حذف به علت نمونهٔ کوچک',fill:'#fff1d9',hatch:'#c18136'},
    none:{label:'بدون انطباق',fill:'#d7dfe1'},
    unavailable:{label:'شدت ناموجود',fill:'#eae4ef',hatch:'#9178a0'},
    outside:{label:'خارج از انتخاب',fill:'#fafbfa'}
  };
  function status(p,count) {
    if (!p) return 'outside';
    if (!p.valid) return p.total>0?'filtered':'missing';
    if (!p.hits) return 'none';
    if (!count && !finite(p.value)) return 'unavailable';
    return '';
  }
  function model(o) {
    const count=o.mode==='count', all=o.decile==='all';
    const lookup=new Map(o.provinces.map(p=>[String(p.id),p]));
    const rows=geometry(o.geo).map(shape=>{
      const p=lookup.get(shape.id),kind=status(p,count);
      const val=kind && kind!=='none'?null:count?p.hits:kind?null:p.value;
      return {...shape,p,kind,val,label:p?.label||shape.label};
    });
    const max=Math.max(0,...rows.map(r=>Math.abs(r.val)));
    const unit=count?'تعداد دهک‌های منطبق':o.unit;
    const selected=String(o.selected??'');
    const money=String(o.unit).includes('تومان');
    const divisor=!count && money && max>=1e6?1e6:!count && money && max>=1e3?1e3:1;
    const scaleUnit=(divisor===1e6?'میلیون ':divisor===1e3?'هزار ':'')+unit;
    const legend=[];
    if (count) {
      const palette=['#d4eee5','#9cd8c7','#60b6a1','#207e70','#005a53'];
      if (all) palette.forEach((fill,i)=>legend.push({fill,label:fa(2*i+1)+' تا '+fa(2*i+2),ink:i>=3?'white':light}));
      else legend.push({fill:'#00675e',label:'۱ منطبق',ink:'white'});
    } else {
      const half=max/2/divisor;
      if (max) legend.push(
        {fill:'#a6411d',label:'کمتر از '+number(-half),ink:'white'},
        {fill:'#f5c2a5',label:number(-half)+' تا پیش از صفر'});
      legend.push({fill:'#fff9e6',label:'تغییر صفر'});
      if (max) legend.push(
        {fill:'#9edcca',label:'بیش از صفر تا '+number(half)},
        {fill:'#00675e',label:'بیش از '+number(half),ink:'white'});
    }
    // Theme only the on-screen colors. The bitmap export uses the original ink and paper.
    legend.forEach((tone,index)=>{
      tone.keyName=(count?'count-':'change-')+(count&&!all?4:!count&&!max?2:index);
      tone.lightInk=count?(all&&index<2):!max||(index!==0&&index!==4);
    });
    for (const r of rows) {
      const {p,kind,val}=r;
      const bin=count?(all?Math.ceil(val/2)-1:0):!max?0:val< -max/2?0:val<0?1:val===0?2:val<=max/2?3:4;
      r.tone=special[kind]||legend[bin];
      r.small=Boolean(p?.small && p.hits>0);
      r.star=r.small?' *':'';
      r.sign=finite(val)?count?fa(val):val===0?'۰':val<0?'−':'+':kind==='none'?'·':'—';
      r.value=finite(val)?count?fa(val):number(val,money):special[kind].label;
      r.ratio=p?.valid?fa(p.hits)+' از '+fa(p.valid)+' دهک قابل مقایسه':'';
      const excluded=(p?.total||0)-(p?.valid||0);
      r.caption=kind==='filtered'?'':kind?special[kind].label:count?'':r.value+' '+unit;
      const detail=p?.detail?.replace(/[+−-][۰-۹0-9٬٫,.]+/g,isolate);
      r.info=[r.ratio,excluded>0?fa(excluded)+' دهک حذف‌شده به علت نمونهٔ کوچک':'',detail,
        r.small?'* نمونهٔ کوچک':''].filter(Boolean).join(' · ');
    }
    const extra=Object.entries(special).filter(([k])=>rows.some(r=>r.kind===k))
      .map(([key,v])=>({key,...v,label:key==='none'&&count?'۰ بدون انطباق':v.label}));
    const hasValue=rows.some(r=>finite(r.val));
    if (!hasValue) legend.length=0;
    const range=!hasValue?' · بدون مقدار قابل نمایش':!count && max?' · از '+number(-max/divisor)+' تا '+number(max/divisor):'';
    const explanation=count?
      all?'عدد هر استان شمار دهک‌های منطبق است. تعداد دهک‌های قابل مقایسه ممکن است متفاوت باشد.':'۱ یعنی انطباق و ۰ یعنی نبود انطباق در دهک انتخابی.':
      all?'رنگ و علامت، تغییر سبد در دهک منطبق با بیشترین قدر مطلق تغییر را در هر استان نشان می‌دهند.':
      'رنگ و علامت، اختلاف پایان و شروع را در استان‌های منطبق نشان می‌دهند.';
    return {rows,selected,unit,scaleUnit,range,explanation,count,legend,extra,all,
      note:rows.some(r=>r.small)?'* نمونهٔ کوچک، مقایسه با احتیاط':'',
      title:o.title,context:o.context,scope:all?'همهٔ دهک‌ها':'دهک '+fa(o.decile)};
  }
  const swatch=tone=>'var(--zone-'+(tone.key||tone.keyName)+','+tone.fill+')';
  const stripe=tone=>'var(--stripe-'+tone.key+','+tone.hatch+')';
  function patterns(prefix,extra) {
    return extra.filter(e=>e.hatch).map(e=>'<pattern id="'+prefix+e.key+'" width="5" height="5" patternUnits="userSpaceOnUse">'+
      '<rect width="5" height="5" fill="'+swatch(e)+'"/><path stroke="'+stripe(e)+'" stroke-width=".95" d="'+
      (e.key==='filtered'?'M-1 4L1 6M0 0L5 5M4 -1L6 1':'M-1 1L1 -1M0 5L5 0M4 6L6 4')+'"/></pattern>').join('');
  }
  function symbol(r) {
    const size=[14,17,23,25,26,30].includes(+r.id)?10.5:13.6;
    const fill='var(--zone-'+(r.kind||r.tone.lightInk?'light':'dark')+','+(r.tone.ink||light)+')';
    return '<text aria-hidden="true" x="'+r.x+'" y="'+(r.y+size*.32)+'" class="sm-symbol" font-size="'+size+'" fill="'+fill+'">'+
      r.sign+(r.small?'<tspan dy="-2.5" font-size="9">*</tspan>':'')+'</text>'+
      '<text aria-hidden="true" class="sm-name" font-size="'+r.size+'" fill="'+fill+'">'+
      r.lines.map((s,i)=>'<tspan x="'+r.x+'" y="'+(r.y+r.size*(.32+i-(r.lines.length-1)/2))+'">'+esc(s)+(r.small && !i?'*':'')+'</tspan>').join('')+'</text>';
  }
  function shape(r,prefix,focus,selected) {
    const fill=r.tone.hatch?'url(#'+prefix+r.kind+')':swatch(r.kind?{...r.tone,key:r.kind}:r.tone);
    return '<path class="sm-province" data-province="'+r.id+'" d="'+r.path+'" fill="'+fill+'" fill-rule="evenodd" '+
      'role="button" aria-label="'+esc([r.label,r.caption,r.info].filter(Boolean).join('، '))+'" aria-pressed="'+(selected===r.id)+'" tabindex="'+(focus===r.id?0:-1)+'"/>';
  }
  function key(tone) {
    const hatch=tone.hatch?'background-image:repeating-linear-gradient('+(tone.key==='filtered'?'45':'135')+'deg,'+stripe(tone)+' 0 1px,transparent 1px 5px)':'';
    return '<span><i style="background-color:'+swatch(tone)+';'+hatch+'"></i>'+esc(tone.label)+'</span>';
  }
  // Find a nearby label in the requested geographic direction, independent of RTL.
  function neighbor(rows,from,dx,dy) {
    let best=from,min=Infinity;
    for (const r of rows) {
      const x=r.x-from.x,y=r.y-from.y;
      const along=x*dx+y*dy,across=Math.abs(x*dy-y*dx);
      if (along<=0) continue;
      const distance=Math.hypot(along,across)+across*1.6;
      if (distance<min) {best=r;min=distance;}
    }
    return best;
  }
  function render(root,opts) {
    if (!opts.geo?.features?.length) {
      root.innerHTML='<p class="sm-unavailable">نقشه در دسترس نیست. از فهرست استان‌ها استفاده کنید.</p>';
      return;
    }
    const d=model(opts),prefix='shiftMap'+(++serial)+'-';
    const byId=new Map(d.rows.map(r=>[r.id,r]));
    const selected=byId.get(d.selected);
    const active=root.contains(document.activeElement)?document.activeElement:null;
    const focus=active?.dataset?.province??selected?.id??d.rows[0].id;
    const names=root.querySelector('.sm-names')?.getAttribute('aria-pressed')==='true';
    const host=document.createElement('section');
    host.dir='rtl';
    host.className='sm-map';
    host.innerHTML='<div class="sm-heading"><h2>'+esc(d.title)+'</h2>'+
      '<button class="sm-png" type="button" aria-label="دریافت تصویر نقشه PNG"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>PNG</button></div>'+
      '<p class="sm-meta">'+esc(d.scope)+' · '+esc(d.explanation)+'</p><p data-info>برای دیدن تغییر هر دو سبد، استان را انتخاب کنید.</p>'+
      '<div class="sm-legend">'+
      '<div class="sm-caption"><b>'+esc(d.scaleUnit)+'</b>'+esc(d.range)+'</div>'+
      '<div class="sm-scale">'+d.legend.map(key).join('')+'</div><div class="sm-special">'+d.extra.map(key).join('')+'</div>'+
      '</div>'+
      '<div class="sm-controls"><select aria-label="انتخاب استان روی نقشه"><option value="" disabled>انتخاب استان</option>'+
      d.rows.map(r=>'<option value="'+r.id+'" '+(r===selected?'selected':'')+'>'+esc(r.label)+'</option>').join('')+'</select>'+
      '<button type="button" class="sm-names" aria-pressed="'+names+'">نام استان‌ها</button></div>'+
      '<div class="sm-stage"><svg class="sm-iran" role="group" aria-label="استان‌های ایران، حرکت با کلیدهای جهت، انتخاب با Enter" viewBox="29 6 372 342">'+
      '<defs>'+patterns(prefix,d.extra)+'</defs>'+
      d.rows.map(r=>shape(r,prefix,focus,d.selected)).join('')+
      '<path class="sm-outline" aria-hidden="true" d="'+(selected?.path||'')+'"/>'+
      d.rows.map(symbol).join('')+'</svg><div class="sm-tip" hidden></div></div>'+
      '<div class="sm-read" role="status"></div>'+
      (d.note?'<p class="sm-note">'+d.note+'</p>':'')+
      '<p class="sm-source"><a href="/map-source.txt">منبع مرزها</a> · © <a href="https://www.openstreetmap.org/copyright">مشارکت‌کنندگان OpenStreetMap</a></p>'+
      '<p class="sm-error" role="status"></p>';
    root.replaceChildren(host);
    const find=s=>host.querySelector(s),svg=find('.sm-iran'),tip=find('.sm-tip'),read=find('.sm-read');
    const paths=new Map([...svg.querySelectorAll('[data-province]')].map(e=>[e.dataset.province,e]));
    const lookup=e=>byId.get(e.target.dataset.province);
    const content=r=>'<strong>'+esc(r.label)+'</strong>'+(r.caption?' · '+esc(r.caption):'')+
      (r.info?'<div>'+esc(r.info)+'</div>':'');
    function show(r) {
      read.innerHTML=r?content(r):'برای مشاهدهٔ جزئیات، یک استان را انتخاب کنید.';
    }
    function choose(id) {
      tip.hidden=true;
      show(byId.get(id));
      opts.select(id);
    }
    const chooser=find('select');
    chooser.value=selected?.id??'';
    chooser.onchange=()=>choose(chooser.value);
    find('.sm-names').onclick=e=>{
      const b=e.currentTarget;
      b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));
    };
    svg.onclick=e=>{if(lookup(e)) choose(lookup(e).id);};
    svg.onpointermove=e=>{
      const r=lookup(e);
      if (!r || e.pointerType==='touch') {tip.hidden=true;return;}
      if (tip.dataset.id!==r.id) {
        tip.dataset.id=r.id;
        tip.innerHTML=content(r);
      }
      tip.hidden=false;
      const rect=svg.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
      tip.style.left=Math.max(0,Math.min(x-tip.offsetWidth/2,rect.width-tip.offsetWidth))+'px';
      tip.style.top=(y>tip.offsetHeight+12?y-tip.offsetHeight-10:y+12)+'px';
    };
    svg.onpointerleave=()=>{tip.hidden=true;};
    svg.addEventListener('focusin',e=>{
      const r=lookup(e);
      if (!r) return;
      svg.querySelector('[tabindex="0"]').tabIndex=-1;
      e.target.tabIndex=0;
      show(r);
    });
    svg.addEventListener('focusout',e=>{if (!svg.contains(e.relatedTarget)) show(selected);});
    svg.onkeydown=e=>{
      const r=lookup(e);
      if (!r) return;
      const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
      if (['Enter',' '].includes(e.key)) {e.preventDefault();choose(r.id);return;}
      if (e.key==='Escape') {tip.hidden=true;return;}
      let next;
      if (e.key==='Home') next=d.rows[0];
      else if (e.key==='End') next=d.rows.at(-1);
      else if (Object.hasOwn(directions,e.key)) next=neighbor(d.rows,r,...directions[e.key]);
      if (next) {e.preventDefault();tip.hidden=true;paths.get(next.id).focus();}
    };
    find('.sm-png').onclick=async e=>{
      const b=e.currentTarget;
      b.disabled=true;find('.sm-error').textContent='';
      try {await download(d);}
      catch {find('.sm-error').textContent='تصویر نقشه آماده نشد. دوباره تلاش کنید.';}
      finally {b.disabled=false;}
    };
    show(selected);
    if (active?.dataset?.province) paths.get(focus)?.focus({preventScroll:true});
    else if (active?.tagName==='SELECT') chooser.focus({preventScroll:true});
  }
  // Draw from local geometry rather than rasterising a page or fetching tiles.
  async function download(d) {
    await document.fonts.ready;
    const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
    const width=1460,pad=40;
    const font=(size,weight)=>{c.font=weight+' '+size+'px Vazirmatn,Tahoma,sans-serif';};
    function text(t,x,y,size=18,weight=500,ink=light,align='right') {
      font(size,weight);c.fillStyle=ink;c.textAlign=align;c.direction='rtl';
      c.textBaseline='middle';c.fillText(t,x,y);
    }
    let cursor=42;
    const lines=[];
    function paragraph(value,size=19,weight=500,ink=muted) {
      if (!value) return;
      font(size,weight);
      let line='';
      const push=()=>{
        lines.push([line,width-pad,cursor,size,weight,ink]);
        cursor+=size*1.72;
        line='';
      };
      for (const word of String(value).split(/\s+/)) {
        if (line && c.measureText(line+' '+word).width>width-2*pad) push();
        if (c.measureText(word).width>width-2*pad) {
          for (const ch of word) {
            if (c.measureText(line+ch).width>width-2*pad) push();
            line+=ch;
          }
        } else line+=(line?' ':'')+word;
      }
      if (line) push();
    }
    paragraph(d.title,31,800,light);
    paragraph(d.context);
    paragraph(d.scope+' · '+d.explanation);
    const chosen=d.rows.find(r=>r.id===d.selected);
    if (chosen) paragraph([chosen.label,chosen.caption,chosen.info].filter(Boolean).join(' · '),18,650,light);
    const top=cursor+8,tableWidth=540,mapWidth=width-tableWidth-2*pad-22;
    const scale=mapWidth/372,mapLeft=width-pad-mapWidth;
    const keyY=top+scale*342+20;
    const swatches=[],box=18;
    let x=width-pad,y=keyY+40;
    font(17,520);
    for (const t of [...d.legend,...d.extra]) {
      if (d.legend.length && t===d.extra[0]) {x=width-pad;y+=34;}
      const w=c.measureText(t.label).width+box+32;
      if (x-w<mapLeft) {x=width-pad;y+=34;}
      swatches.push({tone:t,x:x-box,y:y-box/2});
      x-=w;
    }
    const rowHeight=28;
    cursor=Math.max(y+46,top+rowHeight*(d.rows.length+1)+30);
    paragraph(d.note,18,600,'#8a401c');
    paragraph('منبع، طرح هزینه و درآمد خانوار مرکز آمار ایران · مرز استان‌ها © مشارکت‌کنندگان OpenStreetMap · ODbL 1.0',17);
    canvas.width=width*2;canvas.height=Math.ceil(cursor+24)*2;
    c.scale(2,2);
    c.fillStyle='white';c.fillRect(0,0,width,canvas.height/2);
    lines.forEach(args=>text(...args));
    const fills=new Map();
    function fill(tone) {
      if (!tone.hatch) return tone.fill;
      if (!fills.has(tone)) {
        const tile=document.createElement('canvas');
        tile.width=tile.height=8;
        const t=tile.getContext('2d');
        t.fillStyle=tone.fill;t.fillRect(0,0,8,8);
        const filtered=tone===special.filtered;
        t.strokeStyle=tone.hatch;t.lineWidth=1.3;
        t.moveTo(0,filtered?0:8);t.lineTo(8,filtered?8:0);t.stroke();
        fills.set(tone,c.createPattern(tile,'repeat'));
      }
      return fills.get(tone);
    }
    c.save();c.translate(mapLeft,top);c.scale(scale,scale);c.translate(-29,-6);
    c.lineJoin='round';
    for (const r of d.rows) {
      const path=new Path2D(r.path);
      c.fillStyle=fill(r.tone);c.fill(path,'evenodd');
      c.strokeStyle='#98aca8';c.lineWidth=.48;c.stroke(path);
    }
    if (chosen) {c.strokeStyle=light;c.lineWidth=1.7;c.stroke(new Path2D(chosen.path));}
    for (const r of d.rows) r.lines.forEach((s,i)=>{
      text(s+(r.small && !i?'*':''),r.x,r.y+r.size*(i-(r.lines.length-1)/2),r.size,650,r.tone.ink||light,'center');
    });
    c.restore();
    text(d.scaleUnit+d.range,width-pad,keyY,19,710);
    for (const swatch of swatches) {
      const {x,y,tone}=swatch;
      c.fillStyle=fill(tone.key?special[tone.key]:tone);c.fillRect(x,y,box,box);
      c.strokeStyle='#a1b5b1';c.strokeRect(x,y,box,box);
      text(tone.label,x-7,y+box/2,17,520);
    }
    const right=pad+tableWidth-10;
    c.fillStyle='#e3f0eb';c.fillRect(pad,top,tableWidth,rowHeight);
    text('استان',right,top+14,16,760);
    text('منطبق از قابل مقایسه',right-158,top+14,16,760);
    text(d.count?'وضعیت':d.unit,pad+105,top+14,16,760,light,'center');
    d.rows.forEach((r,i)=>{
      const y=top+rowHeight*(i+1);
      c.fillStyle=r===chosen?'#e1f3ec':i%2?'#f4f7f5':'white';
      c.fillRect(pad,y,tableWidth,rowHeight);
      text(r.label+r.star,right,y+14,16,620);
      const counts=r.p?.valid?fa(r.p.hits)+' از '+fa(r.p.valid):'—';
      text(counts,right-219,y+14,16,550,light,'center');
      const value=r.kind?special[r.kind].label:d.count?'منطبق':r.value;
      text(value,pad+105,y+14,16,570,light,'center');
    });
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('PNG unavailable');
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='HBSIR-shifts-map-'+(d.count?'count':'intensity')+'.png';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  return {render};
})();
