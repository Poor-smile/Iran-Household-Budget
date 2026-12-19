// The parent supplies the full filtered result in its final sort order.
// Count all matches in one pass, but format and insert only the visible page.
window.CrossResults=(()=>{
  'use strict';
  const pageSize=20;
  const metrics=['درآمد','کل هزینهٔ خالص','سهم','مقدار','مبلغ قلم','ارزش هر کیلو'];
  const orderNames={magnitude:'بیشترین قدر مطلق تغییر',desc:'بیشترین تغییر علامت‌دار',asc:'کمترین تغییر علامت‌دار'};
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fa=x=>String(x).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  const digits=s=>s.replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const count=new Intl.NumberFormat('fa-IR').format;
  const signed=options=>new Intl.NumberFormat('fa-IR',{signDisplay:'exceptZero',...options}).format;
  const normal=signed({maximumFractionDigits:2}), share=signed({maximumFractionDigits:3});
  const precise=signed({maximumSignificantDigits:15}), tiny=signed({maximumSignificantDigits:3});
  const arrows={'+':'↑','-':'↓','=':'=','?':'—'};
  const words={'+':'افزایش','-':'کاهش','=':'ثبات','?':'ناموجود'};

  function amount(value,m) {
    const a=Math.abs(value);
    // Keep an unusually small or large rate on a single line without turning
    // a nonzero change into zero. The full value remains in the cell title.
    if (a && (a<.0001 || a>=1e7)) {
      const [fraction,exponent]=value.toExponential(2).split('e');
      return normal(Number(fraction))+'×۱۰<sup>'+fa(String(Number(exponent)).replace('-','−'))+'</sup>';
    }
    return (a && a<(m===2 ? .001 : .01)?tiny:m===2?share:normal)(value);
  }

  function frequencies(rows) {
    const provinces=new Map(), deciles=new Map();
    let small=false, missing=false;
    for (const row of rows) {
      let p=provinces.get(row.province);
      if (!p) {
        p={key:row.province,label:row.place,n:0};
        provinces.set(row.province,p);
      }
      p.n++;
      let d=deciles.get(row.decile);
      if (!d) {
        d={key:row.decile,label:'دهک '+fa(row.decile),n:0};
        deciles.set(row.decile,d);
      }
      d.n++;
      if (row.small) small=true;
      if (!missing && row.delta.some(x=>!Number.isFinite(x))) missing=true;
    }
    const ordered=map=>[...map.values()].sort((a,b)=>b.n-a.n || Number(a.key)-Number(b.key));
    return {provinces:ordered(provinces),deciles:ordered(deciles),small,missing};
  }
  function facet(entries,key,expanded,max) {
    const title=key==='provinces'?'استان':'دهک';
    const buttons=entries.map(({key:id,label,n})=>
      '<button type="button" class="cr-facet" data-cr-filter="'+key+'" data-code="'+esc(id)+'">'+
      '<span>'+esc(label)+'</span> <bdi>'+count(n)+'</bdi><span class="cr-sr"> برش، محدود کردن نتایج به این انتخاب</span>'+
      '<span class="cr-track" aria-hidden="true"><i style="width:'+100*n/max+'%"></i></span></button>').join('');
    return '<div class="cr-facet-set"><h4>به تفکیک '+title+'</h4>'+
      '<div class="cr-facet-list" data-open="'+expanded+'">'+buttons+'</div>'+
      (entries.length>3 ? '<button type="button" class="cr-more" data-cr-more="'+key+'" aria-expanded="'+expanded+'">'+
        '<span>همهٔ '+count(entries.length)+' '+title+'</span><span>بستن فهرست</span></button>' : '')+'</div>';
  }
  function change(row,m,selected) {
    const value=row.delta[m], valid=Number.isFinite(value);
    const sign=row.sign?.[m]??(valid?value>0?'+':value<0?'-':'=':'?');
    const unit=m===2?' واحد درصد':'٪';
    const text=valid?'<bdi dir="ltr">'+amount(value,m)+(m===2?'':'٪')+'</bdi>'+(m===2?'<small>واحد درصد</small>':''):
      sign==='?'?'—':'<span>'+arrows[sign]+' بدون نرخ</span>';
    const description=metrics[m]+'، '+words[sign]+(valid?' '+precise(value)+unit:sign==='?'?'':' بدون نرخ');
    return '<span class="cr-metric'+(selected?' cr-sorted':'')+'" data-sign="'+esc(sign)+'" title="'+esc(description)+'">'+
      '<span class="cr-key">'+metrics[m]+'</span><strong>'+text+'</strong></span>';
  }
  function entry(row,index,metric) {
    const id=String(row.item);
    const code=/^c\d+$/.test(id)?fa(id.slice(1).padStart(6,'0')):esc(id);
    return '<button class="cr-entry" type="button" data-cr-row="'+index+'">'+
      '<span class="cr-item"><strong>'+esc(row.label)+(row.small?' <span class="cr-star">*</span><span class="cr-sr"> نمونهٔ کوچک</span>':'')+'</strong>'+
      '<small><bdi>'+code+'</bdi> · '+esc(row.place)+' · دهک '+fa(esc(row.decile))+'</small></span>'+
      metrics.map((_,m)=>change(row,m,metric===m)).join('')+'</button>';
  }
  function pager(page,pages) {
    if (pages===1) return '';
    return '<form class="cr-pager"><button type="button" data-step="-1" '+(page===1?'disabled':'')+'>قبلی</button>'+
      '<label>صفحه <input type="text" inputmode="numeric" autocomplete="off" dir="ltr" maxlength="7" '+
      'aria-label="شمارهٔ صفحه" value="'+fa(page)+'"> از '+count(pages)+'</label>'+
      '<button type="submit" class="cr-go">برو</button>'+
      '<button type="button" data-step="1" '+(page===pages?'disabled':'')+'>بعدی</button></form>';
  }
  function render(root,rows,opts) {
    if (!rows.length) {
      root.innerHTML='<p role="status">برش منطبقی پیدا نشد.</p>';
      return;
    }
    const pages=Math.ceil(rows.length/pageSize);
    const page=Math.max(1,Math.min(pages,Math.trunc(opts.page)||1)), from=(page-1)*pageSize;
    const limit=Math.min(from+pageSize,rows.length);
    const metric=Number(opts.metric), order=opts.order||'magnitude';
    const aggregate=frequencies(rows);
    // Both frequency panels use a common zero and a common upper bound.
    const maxCount=Math.max(aggregate.provinces[0].n,aggregate.deciles[0].n);
    const focus=root.contains(document.activeElement)?document.activeElement:null;
    const opened=key=>Boolean(root.querySelector('[data-cr-more="'+key+'"][aria-expanded="true"]'));
    const years=fa(opts.years[0])+' تا '+fa(opts.years.at(-1));
    const unit=opts.price?'قیمت ثابت '+fa(opts.price):'قیمت جاری';
    const heading=metrics.map((name,m)=>'<button type="button" data-cr-sort="'+m+'" aria-pressed="'+(metric===m)+'" '+
      'title="مرتب‌سازی بر اساس '+name+'">'+name+(metric===m?'<span aria-hidden="true">'+(order==='asc'?'↑':'↓')+'</span>':'')+'</button>').join('');
    const body=rows.slice(from,limit).map((row,i)=>entry(row,from+i,metric)).join('');
    const host=document.createElement('section');
    host.dir='rtl';
    host.className='cr';
    host.innerHTML='<p class="cr-meta">'+years+' · سالانه برای '+(opts.basis==='person'?'هر نفر':'هر خانوار')+
      ' · مبالغ به '+unit+' · تغییر سهم با واحد درصد، سایر تغییرها به درصد</p>'+
      '<div class="cr-layout"><aside class="cr-aside" aria-label="محدود کردن برش‌های منطبق">'+
      '<h3>فراوانی در '+count(rows.length)+' برش</h3>'+
      '<p>نوارها تعداد ترکیب‌های منطبق کالا، استان و دهک را نشان می‌دهند. برای فیلتر، نام استان یا دهک را بزنید.</p>'+
      '<div class="cr-facets">'+facet(aggregate.provinces,'provinces',opened('provinces'),maxCount)+facet(aggregate.deciles,'deciles',opened('deciles'),maxCount)+'</div>'+
      '</aside><div class="cr-main">'+
      '<div class="cr-top"><div><h3 tabindex="-1">'+count(from+1)+' تا '+count(limit)+' از '+count(rows.length)+' برش</h3>'+
      '<p>'+orderNames[order]+' · '+metrics[metric]+'</p></div>'+pager(page,pages)+'</div>'+
      '<p class="cr-hint">برای جزئیات، یک ردیف را بزنید.'+
      (aggregate.missing?' «—» ناموجود است. «بدون نرخ» فقط جهت تغییر را نشان می‌دهد.':'')+
      (aggregate.small?' <span class="cr-star">* نمونهٔ کوچک، مقایسه با احتیاط</span>':'')+'</p>'+
      '<div class="cr-head"><span>کالا، استان و دهک</span>'+heading+'</div>'+
      '<label class="cr-order">مرتب‌سازی بر اساس <select>'+metrics.map((name,m)=>'<option value="'+m+'" '+(m===metric?'selected':'')+'>'+name+'</option>').join('')+'</select></label>'+
      '<div class="cr-list">'+body+'</div><div class="cr-bottom">'+pager(page,pages)+'</div></div></div>';
    root.replaceChildren(host);
    function go(form,next) {
      const input=form.querySelector('input');
      if (!Number.isInteger(next) || next<1 || next>pages) {
        input.setCustomValidity('شمارهٔ صفحه باید بین ۱ و '+count(pages)+' باشد.');
        input.reportValidity();
      } else if (next!==page) opts.changePage(next);
      else input.value=fa(page);
    }
    host.oninput=e=>{if(e.target.tagName==='INPUT') e.target.setCustomValidity('');};
    host.onsubmit=e=>{
      e.preventDefault();
      const input=e.target.querySelector('input');
      const text=digits(input.value.trim());
      go(e.target,/^\d+$/.test(text)?Number(text):NaN);
    };
    host.onchange=e=>{if (e.target.tagName==='SELECT') opts.sort(Number(e.target.value));};
    host.onclick=e=>{
      const button=e.target.closest('button');
      if (!button) return;
      const {crRow,crSort,crFilter,crMore,code,step}=button.dataset;
      if (crRow!==undefined) opts.select(rows[Number(crRow)]);
      else if (crSort!==undefined) opts.sort(Number(crSort));
      else if (crFilter) opts.filter(crFilter,code);
      else if (step) go(button.form,page+Number(step));
      else if (crMore) {
        const open=button.getAttribute('aria-expanded')!=='true';
        button.setAttribute('aria-expanded',String(open));
        const list=button.previousElementSibling;
        list.dataset.open=String(open);
        list.scrollTop=0;
        if (open && e.detail===0) list.children[0]?.focus();
      }
    };
    // Toolbar actions rebuild the view synchronously or after a data update.
    // Keep keyboard focus near the user's operation, not on the document body.
    if (focus) {
      const previous=focus.dataset;
      let target;
      if (focus.closest('.cr-bottom')) target=host.querySelector('.cr-main h3');
      else if (focus.closest('.cr-pager')) target=host.querySelector('[data-step="'+previous.step+'"]:enabled')||host.querySelector('.cr-pager input');
      else if (focus.closest('.cr-order')) target=host.querySelector('.cr-order select');
      else if (previous.crSort!==undefined) target=host.querySelector('[data-cr-sort="'+metric+'"]');
      else if (previous.crFilter) target=host.querySelector('.cr-main h3');
      target?.focus();
    }
  }
  return {render,pageSize};
})();
