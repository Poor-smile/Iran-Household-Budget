'use strict';
window.QuickPick = ({catalog,byId,search,normalize,esc,selectOnly,selectProvinces,compareProvinces}) => {
  const $=id=>document.getElementById(id);
  const root=$('quickPick'), item=$('quickItem'), province=$('quickProvince');
  const menu=$('quickResults'), compare=$('quickCompare');
  const names=new Map(catalog.provinces.map(x=>[x.id,x.label]));
  let state, active=null, index=-1;

  function close() {
    if (active) {
      active.setAttribute('aria-expanded','false');
      active.removeAttribute('aria-activedescendant');
    }
    active=null;
    index=-1;
    menu.hidden=true;
    menu.replaceChildren();
  }
  function highlight(i) {
    const buttons=menu.querySelectorAll('button');
    if (!buttons.length) return;
    buttons[index]?.classList.remove('current');
    index=(i+buttons.length)%buttons.length;
    const button=buttons[index];
    active.setAttribute('aria-activedescendant',button.id);
    button.classList.add('current');
    if (button.offsetTop<menu.scrollTop) menu.scrollTop=button.offsetTop;
    if (button.offsetTop+button.offsetHeight>menu.scrollTop+menu.clientHeight)
      menu.scrollTop=button.offsetTop+button.offsetHeight-menu.clientHeight;
  }
  function show(field) {
    close();
    const isItem=field===item, term=normalize(field.value);
    if (isItem && !term) return;
    active=field;
    const results=isItem ? search(catalog.items,term).slice(0,20) : search(catalog.provinces,term).slice();
    if (!isItem && !term) results.sort((a,b)=>Number(state.provinces.includes(b.id))-Number(state.provinces.includes(a.id)));
    field.setAttribute('aria-expanded','true');
    menu.setAttribute('aria-label',isItem?'جایگزینی شاخص':'افزودن یا حذف استان');
    menu.setAttribute('aria-multiselectable',String(!isItem));
    menu.innerHTML=results.map((x,i)=>{
      const selected=(isItem?state.items:state.provinces).includes(x.id);
      const label=esc(x.label);
      const code=/^c\d+$/.test(x.id) ? x.id.slice(1).padStart(6,'0').replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]) : x.id;
      const hint=isItem ? esc(x.group)+' · '+esc(code) : selected?'حذف از انتخاب‌ها':'افزودن';
      return '<button id="quickOption'+i+'" data-quick-'+(isItem?'item':'province')+'="'+esc(x.id)+'" '+
        'role="option" aria-selected="'+selected+'" tabindex="-1" aria-label="'+(isItem?'فقط ':'')+label+'">'+
        '<span>'+(isItem?'فقط ':'')+label+'</span><small>'+hint+'</small></button>';
    }).join('') || '<p role="status">نتیجه‌ای پیدا نشد.</p>';
    menu.hidden=false;
    menu.scrollTop=0;
    if (term) highlight(0);
  }
  for (const field of [item,province]) {
    field.oninput=field.onfocus=()=>show(field);
    field.onblur=()=>{field.value='';};
    field.onclick=()=>{if (active!==field) show(field);};
    field.onkeydown=e=>{
      if (e.isComposing) return;
      if (['Tab','Escape'].includes(e.key)) close();
      else if (['ArrowDown','ArrowUp'].includes(e.key)) {
        e.preventDefault();
        if (active!==field) show(field);
        highlight(index<0 ? e.key==='ArrowDown'?0:-1 : index+(e.key==='ArrowDown'?1:-1));
      } else if (e.key==='Enter' && active===field) {
        e.preventDefault();
        menu.querySelector('.current')?.click();
      }
    };
  }
  // Keep the text cursor and mobile keyboard in place for another province.
  menu.onpointerdown=e=>{if (e.target.closest('button')) e.preventDefault();};
  menu.onclick=e=>{
    const button=e.target.closest('button');
    if (!button) return;
    close();
    if (button.dataset.quickItem) {
      item.value='';
      item.blur();
      selectOnly(button.dataset.quickItem);
    } else {
      const chosen=new Set(state.provinces), id=Number(button.dataset.quickProvince);
      if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
      province.value='';
      selectProvinces([...chosen]);
      province.focus({preventScroll:true});
      close();
    }
  };
  document.addEventListener('pointerdown',e=>{if (!root.contains(e.target)) close();});
  document.addEventListener('focusin',e=>{if (!root.contains(e.target)) close();});
  compare.onclick=()=>{close();compareProvinces();};
  return {render(next) {
    state=next;
    const labels=state.provinces.map(id=>names.get(id));
    province.placeholder=labels.length>2 ? labels.length.toLocaleString('fa-IR')+' استان' : labels.join('، ') || 'استان';
    province.title=labels.join('، ') || 'کل کشور';
    item.title=state.items.map(id=>byId.get(id)?.label).join('، ');
    compare.hidden=state.items.length!==1;
    compare.setAttribute('aria-pressed',String(state.split==='province' && state.style!=='map'));
  }};
};
