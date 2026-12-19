'use strict';
  window.openBasketSubset=function(k,{state,subs,fmt,norm,esc,refresh}){
    const $=id=>document.getElementById(id);
    const isGeo=k==='provinces', list=$('subsetList');
    $('subsetTitle').textContent=isGeo?'انتخاب استان‌ها':'انتخاب دهک‌های هزینه';
    $('geoSearch').hidden=!isGeo;$('allSubset').textContent=isGeo?'همهٔ استان‌ها':'همهٔ دهک‌ها';list.classList.toggle('ten-deciles',!isGeo);$('geoSearch').value='';
    const selected=new Set(state[k].length?state[k]:[...subs[k].keys()]);
    $('decileRange')?.remove();
    let range=null,first=null;
    const stopRange=()=>{
      first=null;
      if(range){range.textContent='انتخاب بازه';range.setAttribute('aria-pressed','false')}
    };
    if(!isGeo){
      range=document.createElement('button');range.id='decileRange';range.type='button';
      range.setAttribute('aria-describedby','subsetCount');
      stopRange();$('clearSubset').after(range);
      range.onclick=()=>{
        if(range.getAttribute('aria-pressed')==='true'){stopRange();draw();return}
        range.setAttribute('aria-pressed','true');range.textContent='لغو انتخاب بازه';
        $('subsetCount').textContent='دهک آغاز بازه را انتخاب کنید.';
        $('saveSubset').disabled=true;
      };
    }
    const update=()=>{
      $('subsetCount').textContent=fmt(selected.size)+' از '+fmt(subs[k].size);
      const hidden=[...selected].filter(id=>!norm(subs[k].get(id)).includes(norm($('geoSearch').value))).length;
      if(hidden)$('subsetCount').textContent+=' · '+fmt(hidden)+' بیرون از نتایج';
      $('saveSubset').disabled=!selected.size;
      if(!selected.size)$('subsetCount').textContent='دست‌کم یک مورد را انتخاب کنید.';
    };
    const draw=()=>{
      const q=norm($('geoSearch').value);
      list.innerHTML=[...subs[k]].filter(([,label])=>norm(label).includes(q)).map(([id,label])=>
        '<label><input type="checkbox" value="'+id+'" '+(selected.has(id)?'checked':'')+'>'+(isGeo?esc(label):fmt(+id))+'</label>').join('')||'استانی پیدا نشد.';
      update();
    };
    $('subsetCount').setAttribute('role','status');
    list.onchange=e=>{
      const id=e.target.value;
      if(range?.getAttribute('aria-pressed')==='true'){
        if(first===null){
          first=Number(id);
          for(const input of list.querySelectorAll('input'))input.checked=input===e.target;
          $('subsetCount').textContent='از دهک '+fmt(first)+' تا کدام دهک؟';
          return;
        }
        selected.clear();
        for(const n of subs[k].keys())if(+n>=Math.min(first,+id)&&+n<=Math.max(first,+id))selected.add(n);
        stopRange();draw();$('saveSubset').focus();return;
      }
      if(e.target.checked)selected.add(id);else selected.delete(id);update();
    };
    $('geoSearch').oninput=draw;
    $('allSubset').onclick=()=>{stopRange();subs[k].forEach((v,id)=>selected.add(id));draw()};
    $('clearSubset').onclick=()=>{stopRange();selected.clear();draw()};
    $('saveSubset').onclick=()=>{
      state[k]=selected.size===subs[k].size?[]:[...selected].sort((a,b)=>a-b);
      $('subset').close();refresh();
    };
    draw();$('subset').showModal();
  };

/* Native controls remain the source of truth for links, validation and exports.
   Short, mutually exclusive lists have a single set of visible buttons. */
window.basketFields=function(panel,done){
  const $=id=>document.getElementById(id);
  const fields=new Map();
  function segment(id,labels){
    const select=$(id),label=select.parentElement;
    const field=document.createElement('div'),row=document.createElement('div');
    field.className='basket-field';
    field.dataset.field=id;
    field.textContent=label.firstChild.textContent.trim();
    row.setAttribute('role','group');row.setAttribute('aria-label',field.textContent);
    row.className='filter-segments';
    field.append(row);label.after(field);
    if(id==='prices'){
      for(const [text,value] of [['جاری','0'],['ثابت','fixed']])button(value,text);
      label.firstChild.textContent='سال مرجع قیمت ثابت';
      label.className='price-year';
      select.querySelector('[value="0"]').hidden=true;label.before(field);
    }else{
      label.classList.add('basket-source');
      Array.from(select.options).forEach((opt,i)=>button(opt.value,labels?.[i]||opt.text));
    }
    function button(value,text){
      const b=document.createElement('button');b.type='button';b.dataset.value=value;b.textContent=text;
      if(value==='fixed')b.disabled=select.options.length<2;
      b.onclick=()=>{
        if(b.getAttribute('aria-pressed')==='true')return;
        select.value=value==='fixed'?(select.dataset.last||select.options[0].value):value;
        select.dispatchEvent(new Event('change',{bubbles:true})); sync();
      };
      row.append(b);
    }
    fields.set(select,row);
  }
  function sync(){
    for(const [select,row] of fields){
      row.parentElement.hidden=select.disabled||select.parentElement.hidden;
      if(select.id==='prices'){
        if(+select.value)select.dataset.last=select.value;
        select.parentElement.hidden=!+select.value||select.disabled;
        row.parentElement.hidden=select.disabled;
      }
      for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.value==='fixed'?!!+select.value:select.value===b.dataset.value));
    }
    const a=+$('from').value,b=+$('to').value;
    for(const o of $('from').options)o.disabled=+o.value>=b;
    for(const o of $('to').options)o.disabled=+o.value<=a;
  }
  const action=$(done),hint=$('draftNotice');
  $(panel).addEventListener('keydown',e=>{
    if(e.key==='Escape'&&e.target.type==='search'&&e.target.value)e.stopImmediatePropagation();
  },true);
  function status(mode){
    const dirty=mode==='dirty',pending=mode==='pending';
    action.classList.toggle('apply-once',dirty||pending);
    action.disabled=pending;
    action.textContent=dirty?'اعمال و نمایش':pending?'در حال بررسی…':'نمایش نتیجه';
    hint.hidden=!dirty;
    $('discardDraft').hidden=!dirty;
  }
  function watch(heavy,apply){
    let draft={};
    const values=()=>Object.entries(draft);
    function paint(){
      for(const [id,value] of values())if(['from','to','areas','basis','prices'].includes(id))$(id).value=value;
      sync();
    }
    function clear(){
      draft={}; status('');
    }
    function stage(id,value,current){
      if(current===value)delete draft[id];else draft[id]=value;
      status(values().length?'dirty':'');paint();
    }
    for(const id of ['from','to','areas','basis','prices']){
      const key=id==='prices'?'price':id;
      $(id).onchange=e=>{
        const value=['areas','basis'].includes(id)?e.target.value:+e.target.value;
        const s=heavy();
        if(s)stage(id,value,s[key]);else apply({[key]:value},false);
      };
    }
    return {paint,clear,stage,get:key=>draft[key],dirty:()=>!!values().length,apply(){
      const patch=Object.fromEntries(values().map(([id,v])=>[id==='prices'?'price':id,v]));
      clear();status('pending');apply(patch,true);
    }};
  }
  for(const id of ['areas','basis','prices'])segment(id,id==='areas'?['هر دو','شهری','روستایی']:null);
  return {segment,sync,status,watch};
};
