// The chart always uses explicit survey IDs. Private category names never enter a URL.
'use strict';
window.CategoryPicker = ({catalog,byId,search,normalize,metadata,esc,count,options,splits,apply}) => {
  const $=id=>document.getElementById(id);
  const dialog=$('categoryDialog'), nav=$('catNav'), list=$('catList');
  const input=$('catSearch'), filter=$('catFilter'), split=$('catSplit'), name=$('catName');
  // The host may request the legacy kg preset. Coverage and unit stay independent.
  const unit=document.createElement('label');
  unit.className='cat-weight';
  unit.innerHTML='<input id="catWeight" type="checkbox" aria-controls="catList"> کیلویی';
  filter.after(unit);
  const kg=$('catWeight');
  filter.setAttribute('aria-label','پوشش سال‌های انتخابی');
  filter.innerHTML='<option value="all">همهٔ دوره‌ها</option><option value="period">حداقل یک سال</option><option value="full">تمام سال‌ها</option><option hidden value="kg">همهٔ دوره‌ها</option>';
  const undo=document.createElement('button');
  undo.id='catUndo';
  undo.type='button';
  undo.hidden=true;
  undo.textContent='برگردان';
  $('catCount').after(undo);
  let draft;
  function remember(){
    draft={selected:new Set(selected),split:split.value,editing,name:name.value,preferred,lockedSplit};
    undo.hidden=false;
  }
  undo.onclick=()=>{
    if(!draft)return;
    selected=draft.selected;split.value=draft.split;editing=draft.editing;
    name.value=draft.name;preferred=draft.preferred;lockedSplit=draft.lockedSplit;
    undo.hidden=true;draft=null;
    refresh();
    input.focus({preventScroll:true});
  };
  const browse=$('catBrowse'), basket=$('catBasket'), mobile=matchMedia('(max-width: 899px)');
  const jumps=dialog.querySelector('.cat-jumps'), preview=$('catPreview');
  const {sections,validate}=window.CategoryData.create(catalog);
  const all={id:'all',label:'همهٔ شاخص‌ها و کالاها',ids:sections.flatMap(s=>s.groups.flatMap(g=>g.ids))};
  const groups=new Map(sections.flatMap(s=>s.groups.map(g=>[g.id,g])));
  const storageKey='hbsir.categories.v1';
  const savedHint='دسته‌ها فقط در این مرورگر ذخیره می‌شوند.';
  const signature=ids=>[...ids].sort().join(',');
  const status=text=>{$('catSavedStatus').textContent=text;};
  let saved=[], current=null, editing=null, removing=null, preferred=null;
  let section, group, state, selected, matches, limit, lockedSplit;
  split.innerHTML=options({...splits,item:'جداگانه برای هر شاخص'});
  const validEntry=x=>x && typeof x.name==='string' && x.name.trim() && x.name.length<=60 &&
    Array.isArray(x.ids) && x.ids.length && x.ids.every(id=>byId.has(id)) &&
    !validate(x.ids,x.split,'cost') && Object.hasOwn(splits,x.split);
  function loadSaved() {
    try {
      const records=JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(records) || !records.every(validEntry)) throw Error();
      saved=records;
      status(savedHint);
      return true;
    } catch {
      status('دسته‌های ذخیره‌شده خوانده نشدند. انتخاب موقت همچنان ممکن است.');
      return false;
    }
  }
  function persist(records) {
    try {
      const latest=JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (JSON.stringify(latest)!==JSON.stringify(saved)) {
        status('فهرست دسته‌ها تغییر کرده است. پنجره را ببندید و دوباره باز کنید.');
        return false;
      }
      localStorage.setItem(storageKey,JSON.stringify(records));
      saved=records;
      return true;
    } catch {
      status('ذخیره در مرورگر ممکن نشد. دسترسی یا فضای ذخیره‌سازی را بررسی کنید.');
      return false;
    }
  }
  function panels() {
    for (const element of [browse,basket]) {
      if (mobile.matches) element.setAttribute('name','catPanel');
      else element.removeAttribute('name');
      element.open=!mobile.matches;
      element.querySelector('summary').tabIndex=mobile.matches ? 0 : -1;
    }
  }
  mobile.addEventListener('change',panels);
  function navButton(id,label,n,active,sub=false) {
    const reason=sub&&!n&&state.unavailableReason;
    return '<button class="'+(sub?'cat-group':'cat-section')+'" data-'+(sub?'group':'section')+'="'+esc(id)+'" '+
      (id==='mine'?'id="catMine" ':'')+(reason?'disabled aria-describedby="catReason" ':'')+
      'aria-pressed="'+active+'"><span>'+esc(label)+'</span><small>'+count(n)+'</small></button>';
  }
  // Keep the original groups and saved baskets intact. List, badge and bulk
  // selection must all refer to the same set of currently eligible items.
  const allowed=x=>(!state.eligible||state.eligible(x))&&
    (!kg.checked||x.unit==='kg')&&(filter.value!=='period'||inPeriod(x))&&
    (filter.value!=='full'||state.years.every(y=>y>=x.first&&y<=x.last));
  const size=ids=>ids.filter(id=>allowed(byId.get(id))).length;
  function navigation() {
    const active=input.value.trim() ? 'all' : section;
    nav.innerHTML=navButton('mine','دسته‌های من',saved.length,active==='mine')+
      navButton('all','همهٔ شاخص‌ها',size(all.ids),active==='all')+
      sections.map(s=>{
        const head=navButton(s.id,s.label,s.groups.reduce((n,g)=>n+size(g.ids),0),active===s.id);
        if (s.id!==active || s.groups.length<2) return head;
        const available=[],empty=[];
        for(const g of s.groups){
          const n=size(g.ids);
          (n||!state.unavailableReason?available:empty).push(navButton(g.id,g.label,n,g.id===group.id,true));
        }
        return head+'<div class="cat-groups">'+available.join('')+
          (empty.length?'<p id="catReason">'+esc(state.unavailableReason)+'</p>'+empty.join(''):'')+'</div>';
      }).join('');
  }
  function navigate(id,child=null) {
    const s=sections.find(s=>s.id===id);
    input.value='';
    section=id;
    group=child ? groups.get(child) : !s ? all : s.groups.length===1 ? s.groups[0] :
      {id:s.id,label:s.label,ids:s.groups.flatMap(g=>g.ids)};
    removing=null;
    if (mobile.matches && (child || !s || s.groups.length===1)) browse.open=false;
    navigation();
    results();
    if (child) nav.querySelector('[data-group][aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  const inPeriod=x=>state.years.some(y=>y>=x.first && y<=x.last);
  const partial=x=>inPeriod(x)&&state.years.some(y=>y<x.first||y>x.last);
  const isMine=()=>section==='mine' && !input.value.trim();
  function row(x) {
    const checked=selected.has(x.id);
    const child=groups.get(x.id);
    const drill=child ? '<button data-drill="'+esc(x.id)+'">دیدن اجزا ('+count(child.ids.length)+')</button>' : '';
    const only=x.label.length<=10 ? 'فقط '+esc(x.label) : 'فقط این';
    return '<div class="cat-row"><label><input type="checkbox" value="'+esc(x.id)+'" '+(checked?'checked':'')+'>'+
      '<span><strong>'+esc(x.label)+'</strong> <span class="cat-add">'+(checked?'حذف':'افزودن')+'</span><small>'+esc(metadata(x))+
      (!inPeriod(x)?' · خارج از بازه':partial(x)?' · فقط بخشی از بازه':'')+'</small></span></label>'+
      '<button data-only="'+esc(x.id)+'" aria-label="'+(only==='فقط این'?'فقط این، ':'فقط ')+esc(x.label)+'" title="جایگزینی همهٔ انتخاب‌ها با '+esc(x.label)+'">'+only+'</button>'+
      '<details><summary>تعریف</summary><p>'+esc(x.note||x.label)+' '+drill+'</p></details></div>';
  }
  function savedCard(record,i) {
    const titles=record.ids.map(id=>byId.get(id).label);
    const actions=removing===record ? [['confirm','حذف «'+esc(record.name)+'»'],['keep','انصراف']] :
      [['use','جایگزینی'],['add','افزودن ('+count(record.ids.filter(id=>!selected.has(id)).length)+')'],['edit','ویرایش'],['delete','حذف']];
    return '<div class="cat-saved"><strong>'+esc(record.name)+'</strong><small>'+count(titles.length)+' مورد · '+
      esc(splits[record.split])+'</small><details><summary>مشاهدهٔ اقلام</summary><p>'+
      titles.map(esc).join('، ')+'</p></details><div>'+
      actions.map(([cmd,label])=>'<button data-cmd="'+cmd+'" data-index="'+i+'">'+label+'</button>').join('')+'</div></div>';
  }
  function appendRows() {
    list.querySelector('.cat-more')?.remove();
    const next=matches.slice(limit,limit+70);
    limit+=next.length;
    list.insertAdjacentHTML('beforeend',next.map(row).join('')+(limit<matches.length ?
      '<button class="cat-more">نمایش موارد بیشتر ('+count(matches.length-limit)+' مورد دیگر)</button>':''));
  }
  function results() {
    const mine=isMine(), term=input.value.trim();
    filter.disabled=kg.disabled=mine;
    $('catAll').hidden=mine || (group===all && !term && !kg.checked && filter.value==='all');
    $('catParent').hidden=mine || !group.parent || Boolean(term) || kg.checked || filter.value!=='all';
    $('catHeading').textContent=mine?'دسته‌های من':term?'نتایج جست‌وجو':group.label;
    list.before(jumps);
    list.innerHTML='';
    list.scrollTop=0;
    matches=[];
    if (mine) {
      list.innerHTML=saved.map(savedCard).join('') ||
        '<p class="cat-empty">هنوز دسته‌ای ندارید. اقلام را انتخاب کنید و در بخش «انتخاب‌ها» نام دسته را بنویسید و ذخیره کنید.</p>';
    } else {
      matches=term ? search(catalog.items,term) : group.ids.map(id=>byId.get(id));
      matches=matches.filter(allowed);
      limit=0;
      if (matches.length) appendRows();
      else list.innerHTML='<p class="cat-empty">موردی پیدا نشد. عبارت جست‌وجو یا فیلتر را تغییر دهید.</p>';
    }
    $('catCount').textContent=count(mine?saved.length:matches.length)+(mine?' دسته':' مورد');
    bulkButtons();
    check();
  }
  function bulkButtons() {
    const n=matches.filter(x=>selected.has(x.id)).length;
    $('catAll').disabled=!matches.length || (n!==matches.length && matches.length>100 &&
      Boolean(validate(matches.map(x=>x.id),'none','cost')));
    $('catAll').title=$('catAll').disabled&&matches.length?'این تعداد را نمی‌توان در یک سری جمع کرد. گروه کوچک‌تری انتخاب کنید.':'';
    const action=group.parent && !input.value.trim() ? 'انتخاب اجزا' : 'انتخاب همه';
    $('catAll').textContent=n && n===matches.length ? 'حذف همهٔ نتایج' :
      (n?'انتخاب بقیه':action)+' ('+count(matches.length-n)+')';
    if (group.parent) {
      const picked=selected.has(group.parent);
      $('catParent').textContent=picked?'حذف شاخص کل':'شاخص کل گروه';
      $('catParent').setAttribute('aria-pressed',String(picked));
      $('catParent').title=byId.get(group.parent).label+' · فقط شاخص کل، بدون افزودن اجزا';
    }
  }
  function effectiveMetric() {
    if (state.metric==='quantity' && [...selected].some(id=>byId.get(id).unit!=='kg')) return 'cost';
    if (state.metric==='share' && [...selected].some(id=>validate([id],'item','share'))) return 'cost';
    return state.metric;
  }
  function check() {
    if(state.aggregateOnly)split.value='none';
    const metric=effectiveMetric();
    const error=validate(selected,split.value,metric)||state.extraCheck?.([...selected]);
    const missing=[...selected].filter(id=>!inPeriod(byId.get(id))).length;
    const notes=[];
    const pair=selected.size===2 && new Set([...selected].map(id=>byId.get(id).kind==='income')).size===1 &&
      Boolean(validate(selected,'none','cost'));
    if (pair) {
      const labels=[...selected].map(id=>'«'+byId.get(id).label+'»').join(' و ');
      notes.push(labels+' هم‌پوشانی دارند. '+(state.aggregateOnly?'یکی را حذف کنید.':error?'یکی را حذف کنید یا جداگانه نمایش دهید.':'جداگانه رسم می‌شوند.'));
    }
    if (missing) notes.push(count(missing)+' مورد خارج از بازه است.');
    const incomplete=[...selected].filter(id=>partial(byId.get(id))).length;
    if(incomplete)notes.push(count(incomplete)+' مورد فقط در بخشی از بازه پوشش دارد.');
    if (metric!==state.metric) notes.push('برای این انتخاب مبلغ نمایش داده می‌شود.');
    if (!$('catParent').hidden) notes.push('کل گروه یک شاخص است. جمع اجزا در سال‌های فاقد ریزداده ممکن است خالی باشد.');
    else if (!error && split.value!=='item' && selected.size>1 && [...selected].every(id=>byId.get(id).kind==='item'))
      notes.push('اگر یک قلم در سالی ثبت نشده باشد، جمع آن سال خالی می‌ماند.');
    $('catMessage').textContent=(!pair && error) || notes.join(' ') || (selected.size>1 ?
      split.value==='item'?'هر مورد جداگانه رسم می‌شود.':'اقلام انتخابی با هم جمع می‌شوند.':'');
    $('catMessage').classList.toggle('warn',Boolean(error || notes.length));
    $('catApply').disabled=Boolean(error);
    $('catApply').dataset.count=count(selected.size);
    $('catApply').title=count(selected.size)+' قلم انتخاب شده است.';
    $('catSave').disabled=Boolean(error);
    $('catSave').textContent=editing?'ذخیرهٔ تغییرات':'ذخیرهٔ دسته';
  }
  function refresh(auto=false) {
    if (auto && !lockedSplit && selected.size>1) {
      if (selected.size===2 && selected.has('energy') && selected.has('housing')) split.value='item';
      else if (selected.size>100 && split.value==='item') split.value='none';
      else if (selected.size<=100 && validate(selected,split.value,'cost')) split.value='item';
    }
    $('catSelectedCount').textContent=count(selected.size)+' مورد';
    $('catClear').disabled=!selected.size;
    if(isMine())list.querySelectorAll('[data-cmd=add]').forEach(button=>{
      const n=saved[+button.dataset.index].ids.filter(id=>!selected.has(id)).length;
      button.textContent='افزودن ('+count(n)+')';
    });
    const choices=[...selected].map(id=>{
      const title=esc(byId.get(id).label);
      return '<button class="cat-remove" data-remove="'+esc(id)+'" aria-label="حذف '+title+'"><span>'+title+'</span><svg class="ms ms-remove" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#close"/></svg></button>';
    });
    $('catPicked').innerHTML=choices.join('') || '<p class="cat-empty">از فهرست، یک یا چند مورد را انتخاب کنید.</p>';
    preview.innerHTML=choices.length ? '<span>انتخاب فعلی</span>'+choices.slice(0,2).join('')+
      (choices.length>2 ? '<button data-more>+'+count(choices.length-2)+' مورد</button>' : '') : '';
    for (const box of list.querySelectorAll('input[type=checkbox]')) {
      box.checked=selected.has(box.value);
      box.closest('label').querySelector('.cat-add').textContent=box.checked?'حذف':'افزودن';
    }
    bulkButtons();
    check();
  }
  function resetName() {
    editing=null;
    name.value='';
    status(savedHint);
  }
  function savedAction(button) {
    const entry=saved[Number(button.dataset.index)], cmd=button.dataset.cmd;
    if (!entry) return;
    if(['edit','use','add'].includes(cmd))remember();
    if (cmd==='confirm' && removing===entry) {
      if (!persist(saved.filter(x=>x!==entry))) return;
      undo.hidden=true;draft=null;
      if (editing===entry) resetName();
      status('دسته حذف شد. انتخاب‌های فعلی باقی ماندند.');
      navigation();
    } else if (cmd==='edit' || cmd==='use') {
      selected=new Set(entry.ids);
      preferred=entry;
      split.value=entry.split;
      lockedSplit=false;
      resetName();
      if (cmd==='edit') {
        editing=entry;
        name.value=entry.name;
        filter.value='all';kg.checked=false;
        navigate('all');
        basket.open=true;
        name.focus();
        status('نام یا اقلام را تغییر دهید و «ذخیرهٔ تغییرات» را بزنید.');
      }
      refresh();
    } else if (cmd==='add') {
      entry.ids.forEach(id=>selected.add(id));
      refresh(true);
    }
    removing=cmd==='delete'?entry:null;
    if (isMine()) results();
  }
  function saveEntry() {
    const title=name.value.trim();
    if (!normalize(title)) {status('برای این دسته نامی بنویسید.');name.focus();return;}
    if (validate(selected,split.value,effectiveMetric())) return;
    if (saved.some(x=>x!==editing && normalize(x.name)===normalize(title))) {
      status('این نام قبلاً ذخیره شده است. نام دیگری بنویسید یا دسته را ویرایش کنید.');
      name.focus();
      return;
    }
    const record={name:title,ids:[...selected],split:split.value};
    if (!persist(editing?saved.map(x=>x===editing?record:x):[record,...saved])) return;
    undo.hidden=true;draft=null;
    preferred=record;
    editing=null;
    name.value='';
    status('«'+title+'» در دسته‌های من ذخیره شد.');
    navigation();
    if (isMine()) results();
    check();
  }
  nav.onclick=e=>{
    const button=e.target.closest('button');
    if (!button) return;
    const top=button.getBoundingClientRect().top;
    navigate(button.dataset.section || section,button.dataset.group);
    window.revealPanel(list);
    if (mobile.matches && !browse.open) list.focus({preventScroll:true});
    else {
      const active=nav.querySelector(button.dataset.group ? '[data-group][aria-pressed=true]' : '[data-section][aria-pressed=true]');
      if(!active)return;
      nav.scrollTop+=active.getBoundingClientRect().top-top;
      active.focus({preventScroll:true});
    }
  };
  input.oninput=()=>{
    if (mobile.matches) browse.open=basket.open=false;
    navigation();
    results();
  };
  function showPicked() {
    basket.open=true;
    ($('catPicked').querySelector('button') || name).focus();
  }
  $('catJumpPicked').onclick=showPicked;
  $('catJumpApply').onclick=()=>($('catApply').disabled ? split : $('catApply')).focus();
  dialog.addEventListener('keydown',e=>{
    if (e.isComposing || e.key!=='Enter' || !e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (!$('catApply').disabled) $('catApply').click();
    else if (!selected.size) input.focus();
    else split.focus();
  },true);
  input.onkeydown=e=>{
    if (e.isComposing || e.key!=='ArrowDown') return;
    e.preventDefault();
    if (mobile.matches) browse.open=basket.open=false;
    list.querySelector('input,button')?.focus();
  };
  // Place the two skip controls directly after the active checkbox in the tab order.
  list.addEventListener('focusin',e=>{
    if (e.target.type==='checkbox') e.target.closest('label').after(jumps);
  });
  list.onkeydown=e=>{
    if (e.target.type!=='checkbox' || !['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const row=e.target.closest('.cat-row');
    const next=e.key==='ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
    if (!next && e.key==='ArrowUp') input.focus();
    else if (next) (next.querySelector('input') || next).focus();
  };
  kg.onchange=()=>{
    if(filter.value==='kg')filter.value='all';
    filter.onchange();
  };
  filter.onchange=()=>{
    if(filter.value==='kg')kg.checked=true;
    if (mobile.matches) browse.open=basket.open=false;
    navigation();
    results();
  };
  list.onclick=e=>{
    const b=e.target.closest('button');
    if (!b) return;
    if (b.dataset.only) {
      remember();
      selected=new Set([b.dataset.only]);
      if (!lockedSplit) split.value=state.split;
      refresh();
    }
    else if (b.dataset.cmd) {
      savedAction(b);
      if (isMine()) {
        const cards=list.querySelectorAll('.cat-saved');
        const card=cards[Math.min(Number(b.dataset.index),cards.length-1)];
        (card?.querySelector('[data-cmd="'+b.dataset.cmd+'"]') || card?.querySelector('button') || list).focus();
      }
    }
    else if (b.classList.contains('cat-more')) {
      const first=limit;
      appendRows();
      list.children[first]?.querySelector('input')?.focus({preventScroll:true});
    } else if (b.dataset.drill) {
      const id=b.dataset.drill;
      navigate(sections.find(s=>s.groups.some(g=>g.id===id)).id,id);
      list.focus();
    }
  };
  list.onchange=e=>{
    const box=e.target;
    if (box.type!=='checkbox') return;
    remember();
    if (box.checked) selected.add(box.value); else selected.delete(box.value);
    if (!lockedSplit && split.value!=='none' && selected.size===2) split.value='item';
    refresh(true);
  };
  $('catPicked').onclick=preview.onclick=e=>{
    if (e.target.closest('[data-more]')) return showPicked();
    const button=e.target.closest('[data-remove]');
    if (!button) return;
    remember();
    selected.delete(button.dataset.remove);
    refresh();
    (e.currentTarget.querySelector('button') || (e.currentTarget===preview ? filter : $('catNew'))).focus({preventScroll:true});
  };
  $('catParent').onclick=()=>{
    remember();
    if (!group.parent) return;
    if (selected.has(group.parent)) selected.delete(group.parent);
    else selected.add(group.parent);
    refresh(true);
  };
  $('catAll').onclick=()=>{
    remember();
    const removingAll=matches.every(x=>selected.has(x.id));
    for (const x of matches) {
      if (removingAll) selected.delete(x.id); else selected.add(x.id);
    }
    refresh(true);
  };
  $('catClear').onclick=()=>{remember();selected.clear();refresh();$('catNew').focus();};
  $('catNew').onclick=()=>{
    remember();
    selected.clear();
    resetName();
    filter.value='all';kg.checked=false;
    split.value='none';
    lockedSplit=false;
    navigate('all');
    refresh();
    name.focus();
    status('اقلام دستهٔ جدید را از فهرست انتخاب کنید.');
  };
  $('catSave').onclick=saveEntry;
  name.onkeydown=e=>{if (e.key==='Enter') {e.preventDefault();saveEntry();}};
  split.onchange=()=>{lockedSplit=true;check();};
  $('catClose').onclick=$('catCancel').onclick=()=>dialog.close();
  $('catApply').onclick=()=>{
    const metric=effectiveMetric();
    if (validate(selected,split.value,metric)) return;
    const items=[...selected];
    const key=signature(items);
    current=(preferred && saved.includes(preferred) && signature(preferred.ids)===key) ?
      preferred : saved.find(r=>signature(r.ids)===key) || null;
    dialog.close();
    apply({items,metric,split:split.value});
  };
  function open(config) {
    state=config;draft=null;undo.hidden=true;
    selected=new Set(state.items);
    split.value=state.split;
    lockedSplit=false;
    filter.value='all';kg.checked=false;
    resetName();
    loadSaved();
    preferred=saved.find(r=>r.name===current?.name);
    panels();
    navigate('all');
    refresh();
    nav.scrollTop=$('catPicked').scrollTop=0;
    dialog.showModal();
    if (!mobile.matches) input.focus();
  }
  return {open,nameFor:ids=>current && signature(ids)===signature(current.ids)?current.name:''};
};
