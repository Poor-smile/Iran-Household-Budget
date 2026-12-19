// Compare every province × national expenditure decile before any display filter.
window.ShiftsGrid=(()=>{
  'use strict';
  const defaults=()=>({match:'opposite',mode:'count',axis:'a',decile:'all',safe:false,province:'',page:1});
  const $=id=>document.getElementById(id);
  const pageSize=8;
  function compare(a,b){
    if(!Number.isFinite(a)||!Number.isFinite(b))return 'missing';
    return a>0&&b<0?'rise':a<0&&b>0?'fall':a===0||b===0?'flat':'same';
  }
  function evaluate(rows,opt){
    const opp=x=>x.kind==='rise'||x.kind==='fall';
    const allowed=x=>x.kind!=='missing'&&(!opt.safe||!x.small);
    const matches=x=>allowed(x)&&opp(x)&&(opt.match==='opposite'||x.kind===opt.match);
    const rank=(x,y)=>Math.abs(y[opt.axis].d)-Math.abs(x[opt.axis].d)||+x.decile- +y.decile||+x.province- +y.province;
    const pool=opt.decile==='all'?rows:rows.filter(x=>x.decile===opt.decile);
    const valid=pool.filter(allowed);
    const observed=pool.filter(x=>x.kind!=='missing');
    const hits=valid.filter(matches).sort(rank);
    const list=opt.province?hits.filter(x=>x.province===opt.province):hits;
    return {pool,valid,hits,list,observed,matches,allowed};
  }
  function create({model,subs,save,setPane,change,metricName,units,places,name,fmt,fa,esc,signed,magnitude,detail}){
    let state,rows,analysis,geo,geometry,cell,highlight='';
    const geoNames=[...subs.provinces].sort((a,b)=>a[1].localeCompare(b[1],'fa'));
    const controls={match:'sgMatch',mode:'sgMode',axis:'sgAxis',decile:'sgDecile',province:'sgProvince',safe:'sgSafe'};
    for(const [id,title] of geoNames)$('sgProvince').add(new Option(title,id));
    for(const [id,title] of subs.deciles)$('sgDecile').add(new Option(title,id));
    function restore(params){
      const o=defaults();
      const get=k=>params.get('map'+k);
      for(const [k,id] of Object.entries(controls)){
        if(k==='safe')o.safe=get(k)==='1';
        else if([...$(id).options].some(opt=>opt.value===get(k)))o[k]=get(k);
      }
      if(/^[1-9]\d?$/.test(get('page')))o.page=+get('page');
      return o;
    }
    const params=o=>Object.fromEntries(Object.entries(o).filter(([k,v])=>v!==defaults()[k]).map(([k,v])=>['map'+k,k==='safe'?1:v]));
    const direction=x=>x>0?'↑':x<0?'↓':'=';
    const quality=x=>x.small?' *':'';
    const digits=()=>state.metric<4?3:0;
    const diff=x=>signed(x.d,digits());
    const delta=x=>x.d==null?'—':(x.d<0?'−':x.d>0?'+':'')+fmt(Math.abs(x.d),digits());
    const unit=()=>units();
    const context=()=>[fa(state.from)+' تا '+fa(state.to),places[state.areas],
      ![3,4].includes(state.metric)?'':state.basis==='person'?'هر نفر':'هر خانوار',
      state.metric>=4?(state.price?'تومان ثابت '+fa(state.price):'تومان جاری'):'',
      state.scan.decile==='all'?'همهٔ دهک‌ها':'دهک '+fa(state.scan.decile),$('sgMatch').selectedOptions[0].text,
      state.scan.safe?'بدون نمونه‌های کوچک':'با نمونه‌های کوچک'].filter(Boolean).join(' · ');
    function ensureMap(){
      if(!geometry)geometry=fetch('/iran.json').then(r=>{
        if(!r.ok)throw Error();
        return r.json();
      }).catch(()=>{geometry=null;return null});
      return geometry;
    }
    async function load(s,signal){
      const [a,b,shape]=await Promise.all([model.grid(s.a,s,signal),model.grid(s.b,s,signal),ensureMap()]);
      if(signal.aborted)return;
      const second=new Map(b.map(v=>[v.id,v]));
      rows=a.map(first=>{
        const [province,decile]=first.id.split(':');
        const other=second.get(first.id),a=change(first),b=change(other);
        return {id:first.id,province,decile,label:subs.provinces.get(province),a,b,
          small:a.small||b.small,kind:compare(a.d,b.d),first,other};
      });
      const back=history.state?.gridReturn;
      state=s;geo=shape;cell=back?.matrix?back.id:null;
      $('sgArea').hidden=false;
      if(back)setPane(back.matrix?'matrix':'rank');
      render();
      if(back){
        history.replaceState(null,'',location.href);
        const el=document.querySelector('[data-'+(back.matrix?'box':'cell')+'="'+CSS.escape(back.id)+'"]');
        if(el){
          const table=$('sgMatrix');
          table.scrollTop=back.top;table.scrollLeft=back.left;
          el.focus({preventScroll:true});
          requestAnimationFrame(()=>{if(!signal.aborted)window.scrollTo(0,back.y)});
        }
      }
    }
    function openDetail(row,matrix=false){
      const table=$('sgMatrix');
      history.replaceState({gridReturn:{id:row.id,matrix,top:table.scrollTop,left:table.scrollLeft,y:scrollY}},'',location.href);
      detail(row);
    }
    function render(){
      const o=state.scan;
      for(const [k,id] of Object.entries(controls)){
        if(k==='safe')$(id).checked=o.safe;else $(id).value=o[k];
      }
      analysis=evaluate(rows,o);
      const {observed,pool,valid,hits,list}=analysis;
      const total=new Set(hits.map(x=>x.province)).size;
      const small=hits.filter(x=>x.small).length;
      const nRise=hits.filter(x=>x.kind==='rise').length;
      const pair=o.match==='opposite'?' · اول ↑ دوم ↓ '+fmt(nRise)+' مورد · اول ↓ دوم ↑ '+fmt(hits.length-nRise)+' مورد':'';
      const condition=o.match==='opposite'?'هر دو حالت خلاف‌جهت':o.match==='rise'?'افزایش اول و کاهش دوم':'کاهش اول و افزایش دوم';
      const text=!valid.length?'دادهٔ کافی برای مقایسه نداریم':fmt(hits.length)+' انطباق در '+fmt(total)+' استان';
      $('sgCounts').innerHTML='<div class="sg-total"><strong>'+text+'</strong><span>'+fmt(valid.length)+' قابل مقایسه از '+fmt(pool.length)+' ترکیب</span></div>'+
        '<div class="sg-pair"><b>● '+esc(name(state.a))+'</b> و <b>◆ '+esc(name(state.b))+'</b> · '+condition+pair+'</div>'+
        '<span class="sg-caution">'+fmt(pool.length-observed.length)+' فاقد دادهٔ کافی · '+
        (o.safe?fmt(observed.length-valid.length)+' ترکیب کم‌نمونه کنار گذاشته شد':fmt(small)+' انطباق با هشدار نمونهٔ کوچک')+'</span>'+
        (hits.length?'<span>خلاف‌جهت بودن، جانشینی را ثابت نمی‌کند.</span>':'');
      const pages=Math.max(1,Math.ceil(list.length/pageSize));
      o.page=Math.min(pages,o.page);
      save();drawMap();drawList();matrix();
    }
    function drawMap(){
      const o=state.scan,count=o.mode==='count';
      const {observed,hits,valid}=analysis;
      const axis=o.axis==='a'?'اول':'دوم';
      const title=count?'تعداد دهک‌های منطبق':
        (o.decile==='all'?'بزرگ‌ترین تغییر بین دهک‌های منطبق':'تغییر دهک '+fa(o.decile))+' · سبد '+axis+'، '+name(state[o.axis])+' · '+unit();
      const provinces=geoNames.map(([id,label])=>{
        const among=x=>x.province===id;
        const matching=hits.filter(among),top=matching[0],n=valid.filter(among).length;
        return {id,label,hits:matching.length,total:observed.filter(among).length,valid:n,
          value:count?(n?matching.length:null):top?top[o.axis].d:null,
          small:count?matching.some(x=>x.small):!!top?.small,
          detail:top?'دهک '+fa(top.decile)+quality(top)+' · اول '+delta(top.a)+' · دوم '+delta(top.b)+' '+unit():''};
      });
      if(!geo){
        $('sgMap').textContent='نقشه دریافت نشد. همهٔ نتیجه‌ها در فهرست و جدول در دسترس‌اند. ';
        const btn=document.createElement('button');btn.textContent='تلاش دوباره';
        btn.onclick=async()=>{geo=await ensureMap();if(state.grid)drawMap()};
        $('sgMap').append(btn);return;
      }
      window.ShiftsMap.render($('sgMap'),{geo,provinces,title:metricName()+' · '+title,
        context:'اول، '+name(state.a)+' · دوم، '+name(state.b)+' · '+context(),
        mode:o.mode,unit:count?'دهک':unit(),selected:highlight,decile:o.decile,
        select(id){
          highlight=highlight===String(id)?'':String(id);
          drawMap();
        }});
      if(highlight){
        const b=document.createElement('button');
        b.id='sgSeeRank';b.textContent='دیدن رتبه‌های '+subs.provinces.get(highlight);
        b.onclick=()=>{update({province:highlight});showRank()};
        $('sgMap').querySelector('.sm-controls').append(b);
      }
    }
    function drawList(){
      const o=state.scan,{list,pool,valid,observed,hits}=analysis;
      const pages=Math.max(1,Math.ceil(list.length/pageSize));
      const selected=x=>!o.province||x.province===o.province;
      const n=valid.filter(selected).length;
      $('sgRankTitle').textContent=(o.province?subs.provinces.get(o.province):'همهٔ استان‌ها')+' · '+fmt(list.length)+' مورد منطبق';
      $('sgCsv').disabled=!list.length;
      const chosen=o.axis==='a'?'اول':'دوم';
      const num=observed.filter(selected).length;
      const notAvailable=pool.filter(selected).length-num;
      $('sgRankNote').textContent=fmt(n)+' مورد قابل مقایسه · '+fmt(notAvailable)+' ناکافی'+(o.safe?' · '+fmt(num-n)+' حذف کم‌نمونه':'')+
        ' · به ترتیب بزرگی تغییر سبد '+chosen+' ('+unit()+')';
      for(const btn of document.querySelectorAll('[data-sort]')){
        btn.setAttribute('aria-pressed',String(btn.dataset.sort===o.axis));btn.title=name(state[btn.dataset.sort]);
        const label=btn.title.length<=20?btn.title:btn.dataset.sort==='a'?'سبد اول':'سبد دوم';
        btn.textContent=(btn.dataset.sort==='a'?'● ':'◆ ')+label;
      }
      const peak=hits.reduce((max,x)=>Math.max(max,Math.abs(x.a.d),Math.abs(x.b.d)),0)||1;
      function bar(v){
        const rate=state.metric===2?'':v.r==null?'<small>نرخ تعریف نشده</small>':'<small><bdi dir="ltr">'+signed(v.r)+'٪</bdi></small>';
        return '<span class="sh-change '+(v.d<0?'down':'')+'"><strong>'+diff(v)+'</strong>'+rate+
          '<i aria-hidden="true" style="--w:'+Math.abs(v.d)/peak*50+'%"></i></span>';
      }
      const offset=(o.page-1)*pageSize;
      $('sgRows').innerHTML=list.slice(offset,offset+pageSize).map(x=>
        '<button class="sg-cols" data-cell="'+x.id+'"><span>'+esc(x.label)+'<small>دهک '+fa(x.decile)+(x.small?' <em>* کم‌نمونه</em>':'')+
        '</small></span>'+bar(x.a)+bar(x.b)+'</button>').join('');
      if(!list.length)$('sgRows').textContent=state.to===1404&&num===0?'برای ۱۴۰۴ فقط خلاصه موجود است. پوشش دو سبد و سال پایان را بررسی کنید.':
        n?'هیچ موردی با جهت انتخابی منطبق نیست.':num?'همهٔ موارد قابل مقایسه هشدار نمونهٔ کوچک دارند.':'برای این انتخاب دادهٔ کافی در هر دو سال موجود نیست.';
      $('sgPager').hidden=pages===1;
      $('sgPage').textContent=fmt(o.page)+' از '+fmt(pages);
      $('sgPrev').disabled=o.page===1;$('sgNext').disabled=o.page===pages;
    }
    function matrix(){
      const o=state.scan,byId=new Map(rows.map(r=>[r.id,r]));
      const {matches,allowed}=analysis;
      const title=x=>x.label+'، دهک '+fa(x.decile);
      const status=x=>x.kind==='missing'?'دادهٔ ناکافی':!allowed(x)?'کنار گذاشته‌شده به علت نمونهٔ کوچک':matches(x)?'منطبق':'بدون انطباق';
      const text=x=>status(x)+' · اول '+delta(x.a)+' · دوم '+delta(x.b)+' '+unit()+(x.small?' · نمونهٔ کوچک':'');
      const info=$('sgCell');
      function inspect(x){
        if(!x){info.hidden=true;return}
        cell=x.id;info.hidden=false;
        info.innerHTML='<b>'+esc(title(x))+' · '+status(x)+'</b>'+
          [x.a,x.b].map((c,j)=>'<span>'+(j?'◆ دوم':'● اول')+' از '+magnitude(c.x)+' به '+magnitude(c.y)+(state.metric===2?'٪':'')+' ('+diff(c)+' '+unit()+')</span>').join('')+
          (x.small?' <em>* نمونهٔ کوچک</em>':'')+'<button>دیدن روند سالانه</button>';
        info.querySelector('button').onclick=()=>openDetail(x,true);
        $('sgMatrix').querySelector('[aria-pressed=true]')?.removeAttribute('aria-pressed');
        $('sgMatrix').querySelector('[data-box="'+x.id+'"]').setAttribute('aria-pressed','true');
      }
      const deciles=[...subs.deciles.keys()].filter(k=>o.decile==='all'||o.decile===k);
      function square(x){
        const missing=x.kind==='missing',ignored=!allowed(x);
        const tag=missing?'missing':ignored?'excluded':matches(x)?x.kind:'other';
        const symbol=missing?'—':ignored?'×':direction(x.a.d)+' '+direction(x.b.d)+(x.small?'*':'');
        const desc=esc(title(x)+' · '+text(x));
        return '<td><button class="sg-'+tag+'" data-box="'+x.id+'" aria-label="'+desc+'" title="'+desc+'"><bdi dir="rtl">'+symbol+'</bdi></button></td>';
      }
      $('sgAll').hidden=o.decile==='all';
      $('sgMatrixKey').innerHTML='<span class="sg-rise">اول بیشتر، دوم کمتر</span><span class="sg-fall">اول کمتر، دوم بیشتر</span><span class="sg-other">بدون انطباق</span><span class="sg-missing">— دادهٔ ناکافی</span><span class="sg-excluded">× حذف کم‌نمونه</span>';
      const table=$('sgMatrix');
      table.innerHTML='<table><thead><tr><th scope="col">استان</th>'+deciles.map(k=>'<th scope="col">دهک '+fa(k)+'</th>').join('')+
        '<th scope="col">منطبق از معتبر</th></tr></thead><tbody>'+geoNames.map(([id,label])=>{
          const cells=deciles.map(k=>byId.get(id+':'+k)),n=cells.filter(allowed).length;
          return '<tr class="'+(o.province===id?'sg-highlight':'')+'"><th scope="row"><button data-locate="'+id+'">'+esc(label)+'</button></th>'+
            cells.map(square).join('')+'<td>'+(n?fmt(cells.filter(matches).length)+' از '+fmt(n):'—')+'</td></tr>';
        }).join('')+'</tbody></table>';
      inspect(analysis.pool.find(x=>x.id===cell));
      table.onclick=e=>{
        const target=e.target.closest('button');
        if(!target)return;
        if(target.dataset.locate){
          update({province:target.dataset.locate});showRank();return;
        }
        inspect(byId.get(target.dataset.box));
        if(info.getBoundingClientRect().top<$('gridPanes').getBoundingClientRect().bottom)info.scrollIntoView({block:'start'});
      };
    }
    function showRank(){
      setPane('rank',true);
      $('sgRankTitle').focus({preventScroll:true});
    }
    function update(values){
      Object.assign(state.scan,{page:1},values);
      cell=null;render();
    }
    for(const [k,id] of Object.entries(controls))$(id).onchange=e=>{
      const value=k==='safe'?e.target.checked:e.target.value;
      const patch={[k]:value};
      if(k==='decile'&&value!=='all')patch.mode='intensity';
      if(k==='axis')patch.mode='intensity';
      update(patch);
    };
    $('sgAll').onclick=()=>update({decile:'all'});
    $('gridPanes').onclick=e=>{
      const b=e.target.closest('button[data-grid]');
      if(b)setPane(b.dataset.grid,true);
    };
    $('sgRows').onclick=e=>{
      const id=e.target.closest('button')?.dataset.cell;
      if(id)openDetail(rows.find(x=>x.id===id));
    };
    for(const el of document.querySelectorAll('[data-sort]'))el.onclick=()=>update({axis:el.dataset.sort,mode:'intensity'});
    for(const k of ['sgPrev','sgNext'])$(k).onclick=()=>{
      state.scan.page+=k==='sgPrev'?-1:1;
      save();drawList();showRank();
    };
    $('sgCsv').onclick=()=>{
      const s=state;
      const fields=['کد استان','استان','دهک هزینه','محل سکونت','مبنا','سال آغاز','سال پایان','قیمت','سنجه','واحد اختلاف','جهت','نمونه کوچک',
        ...['اول','دوم'].flatMap(label=>['کدهای سبد','نام سبد','آغاز','پایان','اختلاف','نرخ تغییر درصد','هشدار آغاز','هشدار پایان'].map(col=>col+' '+label))];
      const data=analysis.list.map(x=>[x.province,x.label,x.decile,s.areas,s.basis,s.from,s.to,s.price||'current',metricName(),unit(),
        x.kind==='rise'?'اول بیشتر و دوم کمتر':'اول کمتر و دوم بیشتر',+x.small,
        ...['a','b'].flatMap(k=>[s[k].join(','),name(s[k]),x[k].x,x[k].y,x[k].d,s.metric===2?null:x[k].r,...(k==='a'?x.first:x.other).points.map(p=>p.note)])]);
      const text=[fields,...data].map(line=>line.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));
      link.download='hbsir-pairs-'+s.from+'-'+s.to+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
    };
    return {load,params,restore};
  }
  return {create,defaults,compare,evaluate};
})();
