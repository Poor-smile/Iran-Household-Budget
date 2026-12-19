'use strict';
  window.openBasketSubset=function(k,{state,subs,fmt,norm,esc,refresh}){
    const $=id=>document.getElementById(id);
    const isGeo=k==='provinces', list=$('subsetList');
    $('subsetTitle').textContent=isGeo?'انتخاب استان‌ها':'انتخاب دهک‌های هزینه';
    $('geoSearch').hidden=!isGeo;$('lower').hidden=isGeo;$('geoSearch').value='';
    const selected=new Set(state[k].length?state[k]:[...subs[k].keys()]);
    const update=()=>{
      $('subsetCount').textContent=fmt(selected.size)+' از '+fmt(subs[k].size);
      $('saveSubset').disabled=!selected.size;
    };
    const draw=()=>{
      const q=norm($('geoSearch').value);
      list.innerHTML=[...subs[k]].filter(([,label])=>norm(label).includes(q)).map(([id,label])=>
        '<label><input type="checkbox" value="'+id+'" '+(selected.has(id)?'checked':'')+'>'+esc(label)+'</label>').join('')||'استانی پیدا نشد.';
      update();
    };
    list.onchange=e=>{if(e.target.checked)selected.add(e.target.value);else selected.delete(e.target.value);update()};
    $('geoSearch').oninput=draw;
    $('allSubset').onclick=()=>{subs[k].forEach((v,id)=>selected.add(id));draw()};
    $('clearSubset').onclick=()=>{selected.clear();draw()};
    $('lower').onclick=()=>{selected.clear();for(let i=1;i<=7;i++)selected.add(String(i));draw()};
    $('saveSubset').onclick=()=>{
      state[k]=selected.size===subs[k].size?[]:[...selected].sort((a,b)=>a-b);
      $('subset').close();refresh();
    };
    draw();$('subset').showModal();
  };
