// Dashkit's multi-page profile reserves the layout before styles load.
// The product owns its analytical state. The shell owns the rail, dialogs,
// filter summaries, focus restoration, animation and theme synchronization.
(() => {
  'use strict';
  const config=globalThis.DashkitConfig;
  const byId=new Map(config.pages.map(page=>[page.id,page]));
  const pages=config.pages.filter(page=>page.group!=='action');
  const storage=name=>(config.namespace||config.id)+'.'+name;
  const route=id=>byId.get(id).route;
  const labels=new Map(pages.map(page=>[page.key||page.id,page.title]));
  function prepare(){
    const root=document.documentElement;
    let pref,compact=matchMedia('(max-width:80rem)').matches;
    try {
      pref=localStorage.getItem(storage('theme'));
      const saved=localStorage.getItem(storage('navCompact'));
      if(saved!==null)compact=saved==='1';
    } catch {}
    root.dataset.theme=['dark','light'].includes(pref)?pref:
      (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
    // Reserve the rail before the first layout, even on a cold navigation.
    if(!config.pages.some(page=>page.group==='action'&&location.pathname===page.route)){
      root.dataset.rail=matchMedia('(max-width:68.75rem)').matches?'drawer':compact?'compact':'full';
    }
    root.classList.add('with-guide');
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    function navigate(event){
      const swap=event.viewTransition;
      if(!swap)return;
      // History restores, interrupted navigations and non-participating targets
      // can all skip a snapshot. Let the browser complete normal navigation.
      swap.ready.catch(()=>{});
      if(reduce.matches)swap.skipTransition();
    }
    window.addEventListener('pageswap',navigate);
    window.addEventListener('pagereveal',navigate);
    const reveals=new WeakMap();
    window.revealPanel=node=>{
      if(!node?.animate||reduce.matches)return;
      reveals.get(node)?.cancel();
      reveals.set(node,node.animate([{opacity:.34},{opacity:1}],{
        duration:170,easing:'cubic-bezier(.2,.7,.25,1)'
      }));
    };
  }
  function mountRail(){
    const nav=document.getElementById('dashboardNav');
    const links=new Map();
    const currentLabel=document.createElement('span');
    currentLabel.className='nav-current';
    document.querySelector('.dashboard-brand').after(currentLabel);
    const symbol=name=>'<svg aria-hidden="true" viewBox="0 0 24 24"><use href="'+config.icons+'#'+name+'"/></svg>';
    nav.replaceChildren();
    for (const page of pages) {
      const {title:label,icon}=page,id=page.key||page.id;
      if (page.group==='secondary') {
        const heading=document.createElement('span');
        heading.className='nav-section';
        heading.setAttribute('aria-hidden','true');
        nav.append(heading);
      }
      const link=document.createElement('a');
      link.dataset.destination=id;
      if (page.linkId) link.id=page.linkId;
      if (page.linkClass) link.className=page.linkClass;
      link.setAttribute('aria-label',label);
      link.innerHTML=symbol(icon)+'<span></span>';
      link.lastElementChild.textContent=label;
      links.set(id,link);
      nav.append(link);
    }
    // Keep the same anchors and listeners when switching between a rail and a native modal.
    const header=document.querySelector('.dashboard-header');
    const tools=header.querySelector('.dashboard-tools');
    const report=tools.querySelector('.dashboard-report');
    const action=config.pages.find(page=>page.group==='action');
    if (report&&action) {
      if (report.getAttribute('href')!==action.route)report.setAttribute('href',action.route);
      const last=report.lastChild;
      if (last?.nodeType===Node.TEXT_NODE&&action.action&&last.nodeValue!==action.action)last.nodeValue=action.action;
    }
    const toggle=document.getElementById('navToggle');
    const drawer=document.createElement('dialog');
    drawer.id='navDrawer';
    drawer.setAttribute('aria-label','بخش‌های داشبورد');
    drawer.innerHTML='<div class="nav-drawer-head"><button type="button" aria-label="بستن فهرست">'+symbol('close')+
      '</button><strong>بخش‌ها</strong></div>';
    const drawerHead=drawer.firstElementChild;
    const close=drawerHead.firstElementChild;
    const tip=document.createElement('span');
    tip.className='nav-tip';
    tip.setAttribute('aria-hidden','true');
    tip.hidden=true;
    header.after(drawer,tip);
    const mobile=matchMedia('(max-width:68.75rem)');
    const pref=storage('navCompact');
    let compact=matchMedia('(max-width:80rem)').matches;
    try {
      const saved=localStorage.getItem(pref);
      if (saved!==null) compact=saved==='1';
    } catch { /* Private browsing can disable storage. */ }
    function showTip(link) {
      if (!link || mobile.matches || !compact) return;
      const box=link.getBoundingClientRect();
      tip.textContent=link.getAttribute('aria-label');
      tip.style.top=(box.top+box.height/2)+'px';
      tip.hidden=false;
    }
    function hideTip(){tip.hidden=true}
    nav.addEventListener('mouseover',event=>showTip(event.target.closest('a')));
    nav.addEventListener('focusin',event=>showTip(event.target.closest('a')));
    nav.addEventListener('mouseleave',hideTip);
    nav.addEventListener('focusout',hideTip);
    nav.addEventListener('scroll',hideTip);
    document.addEventListener('keydown',event=>{if(event.key==='Escape')hideTip()});
    function updateToggle() {
      const narrow=mobile.matches;
      const label=narrow?'باز کردن فهرست بخش‌ها':compact?'گسترش فهرست بخش‌ها':'جمع کردن فهرست بخش‌ها';
      toggle.title=label;
      toggle.setAttribute('aria-label',label);
      toggle.setAttribute('aria-controls',narrow?'navDrawer':'dashboardNav');
      toggle.setAttribute('aria-expanded',String(narrow?drawer.open:!compact));
      toggle.querySelector('use').setAttribute('href',config.icons+'#'+(narrow?'menu':compact?'left_panel_open':'left_panel_close'));
      document.documentElement.dataset.rail=narrow?'drawer':compact?'compact':'full';
    }
    function restoreHeader() {
      if (drawer.open) return;
      if (report&&report.parentElement!==tools) tools.append(report);
      updateToggle();
    }
    function dismiss() {
      if (!drawer.open) return;
      drawer.close();
      restoreHeader();
      toggle.focus({preventScroll:true});
    }
    function layout() {
      hideTip();
      dismiss();
      if (mobile.matches) {
        if (nav.contains(document.activeElement)) toggle.focus({preventScroll:true});
        drawer.append(nav);
        toggle.setAttribute('aria-haspopup','dialog');
      } else {
        header.after(nav);
        toggle.removeAttribute('aria-haspopup');
      }
      restoreHeader();
    }
    toggle.hidden=false;
    layout();
    // A short viewport may have a scrolled rail. Restore its own scroll,
    // independently of the destination page or browser history.
    const railKey=storage('railY');
    if(!mobile.matches)try{nav.scrollTop=Number(sessionStorage.getItem(railKey))||0}catch{}
    mobile.addEventListener('change',layout);
    toggle.addEventListener('click',()=>{
      if (!mobile.matches) {
        compact=!compact;
        try {localStorage.setItem(pref,compact?'1':'0')} catch {}
        updateToggle();
        return;
      }
      // Reuse the one report action so that it remains operable inside a modal.
      if(report)drawerHead.append(report);
      drawer.showModal();
      close.focus({preventScroll:true});
      drawer.scrollTop=0;
      updateToggle();
    });
    close.addEventListener('click',dismiss);
    drawer.addEventListener('cancel',event=>{
      event.preventDefault();
      dismiss();
    });
    drawer.addEventListener('close',restoreHeader);
    drawer.addEventListener('click',event=>{
      if (event.target===drawer && event.clientX<drawer.getBoundingClientRect().left) dismiss();
    });
    window.addEventListener('pagehide',()=>{
      if(!mobile.matches)try{sessionStorage.setItem(railKey,String(nav.scrollTop))}catch{}
      if (drawer.open) drawer.close();
      restoreHeader();
      hideTip();
    });
    nav.addEventListener('click',event=>{
      if (event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.button!==0) return;
      const link=event.target.closest('a');
      if(!link)return;
      if (link.matches('[aria-current="page"]')) {
        event.preventDefault();
        dismiss();
        return;
      }
      if(!mobile.matches)try{sessionStorage.setItem(railKey,String(nav.scrollTop))}catch{}
    });
    document.querySelector('.skip')?.addEventListener('click',event=>{
      const target=document.getElementById(event.currentTarget.hash.slice(1));
      if (!target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
    });
    function select(current,label,href){
      currentLabel.textContent=label||labels.get(current)||'';
      for(const page of pages){
        const id=page.key||page.id,link=links.get(id),active=id===current;
        if(active)link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
        link.href=href?.(id,active)||page.route;
      }
    }
    return {links,labels,select};
  }
  // Put the two working tiers in the open. Rare controls stay in native
  // disclosure elements, and summary chips open their containing ancestors.
  function identifyPage(){
    if(document.body.dataset.page==='landing')return config.pages[0];
    const byPath=config.pages.find(p=>p.route!=='/'&&p.route===location.pathname);
    if(byPath)return byPath;
    return config.pages.find(p=>document.querySelector('[data-portal="'+p.id+'"]'));
  }
  function connectFilters(){
    const current=identifyPage();
    if(current){
      document.body.dataset.portalPage=current.id;
      const tiers=config.tiers?.[current.id]||[];
      for(const [index,selectors] of tiers.entries()){
        for(const node of document.querySelectorAll(selectors.join(','))){
          node.dataset.tier=String(index+1);
          if(index>=2&&node.tagName==='DETAILS')node.open=false;
        }
      }
    }
    const $=id=>document.getElementById(id);
    const el=(tag,html='')=>{const node=document.createElement(tag);node.innerHTML=html;return node};
    for(const toggle of document.querySelectorAll('.desk-tune')){
      const panel=$(toggle.getAttribute('aria-controls'));
      const mobile=matchMedia('(max-width:870px)');
      function show(open,animate=true){
        panel.classList.toggle('open',open);
        toggle.setAttribute('aria-expanded',String(open));
        panel.classList.toggle('closed',!open&&!mobile.matches);
        if(animate)window.revealPanel(open?panel:panel.parentElement.querySelector('.desk-main'));
      }
      show(!mobile.matches,false);
      toggle.onclick=()=>show(!panel.classList.contains('open'));
      const close=()=>{show(false);toggle.focus({preventScroll:true})};
      panel.querySelector('.desk-done').onclick=close;
      panel.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
      mobile.addEventListener('change',()=>show(!mobile.matches));
      toggle.closest('.desk-head').addEventListener('click',event=>{
        if(mobile.matches&&event.target.closest('a,button')!==toggle&&panel.classList.contains('open'))show(false);
      });
    }
    // Bind once per page. Reopening from a chip must follow the same path as the title button.
    let recap;
    window.filterRecap=(selector,groups)=>{
      const toggle=document.querySelector(selector), rail=document.querySelector('.filter-recap');
      if(!toggle||!rail)return;
      const entries=groups.filter(g=>g&&g.label);
      // Changed groups stay visible at the start of the scrollable mobile strip.
      if(matchMedia('(max-width:870px)').matches)entries.sort((a,b)=>Number(!!b.active)-Number(!!a.active));
      if(!recap || recap.toggle!==toggle || recap.rail!==rail){
        recap?.observer.disconnect();
        const sync=()=>{
          const open=toggle.getAttribute('aria-expanded')!=='false';
          rail.hidden=open||!rail.childElementCount;
          if(!open)recap.target=null;
        };
        const observer=new MutationObserver(sync);
        observer.observe(toggle,{attributes:true,attributeFilter:['aria-expanded']});
        recap={toggle,rail,observer,sync};
        const id=toggle.getAttribute('aria-controls');
        // When a response replaces a segmented control, recover the original focus
        // only if the user hasn't moved to a different control.
        document.addEventListener('focusin',event=>{
          if(recap.target&&!event.target.matches(recap.target))recap.target=null;
        });
        document.addEventListener('keydown',event=>{
          if(event.key!=='Escape'||event.defaultPrevented||event.target!==document.body||!toggle.getClientRects().length)return;
          if(toggle.getAttribute('aria-expanded')==='true'&&!document.querySelector('dialog[open]')){
            toggle.click(); toggle.focus({preventScroll:true});
          }
        });
        const panel=id&&$(id);
        // A focused summary must not be stranded when its target is hidden.
        rail.addEventListener('keydown',e=>{if(e.key==='Escape')toggle.focus({preventScroll:true})});
        panel?.addEventListener('keydown',e=>{
          if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return;
          if(toggle.getAttribute('aria-expanded')==='true'){
            e.stopPropagation();
            toggle.click();toggle.focus({preventScroll:true});
          }
        });
      }
      const count=entries.filter(g=>g.active).length;
      const digits=count.toLocaleString('fa-IR');
      if(count)toggle.dataset.filterCount=digits;else delete toggle.dataset.filterCount;
      let hint=$('filterCountHint');
      if(!hint){
        hint=el('span');hint.id='filterCountHint';hint.hidden=true;document.body.append(hint);
        const old=toggle.getAttribute('aria-describedby');
        toggle.setAttribute('aria-describedby',[old,hint.id].filter(Boolean).join(' '));
      }
      hint.textContent=count?digits+' گروه تغییر کرده است.':'دامنهٔ پیش‌فرض';
      rail.setAttribute('role','group');rail.setAttribute('aria-label','خلاصه و ویرایش فیلترها');
      const before=rail.scrollLeft;
      const focused=rail.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null;
      const fragment=document.createDocumentFragment();
      for(const g of entries){
        const chip=el('span');chip.className='filter-chip';chip.classList.toggle('changed',!!g.active);
        const edit=el('button');
        edit.type='button';edit.textContent=g.label;edit.title='ویرایش '+g.label;
        edit.setAttribute('aria-label',edit.title);
        edit.onclick=()=>{
          if(toggle.getAttribute('aria-expanded')==='false')toggle.click();
          queueMicrotask(()=>{
            if(typeof g.target==='function'){g.target();return}
            const node=g.target&&document.querySelector(g.target);
            if(!node){toggle.focus({preventScroll:true});return}
            for(let a=node.parentElement;a;a=a.parentElement)if(a.tagName==='DETAILS')a.open=true;
            const control=node.matches('button,input,select,[tabindex]')?node:node.querySelector('button:not(:disabled),input:not(:disabled),select:not(:disabled)')||node;
            control.scrollIntoView({block:'nearest',inline:'nearest'});
            recap.target=typeof g.target==='string'&&node===control?g.target:null;
            control.focus({preventScroll:true});
            if(!control.matches(':focus')&&document.activeElement===document.body)toggle.focus({preventScroll:true});
          });
        };
        chip.append(edit);
        if(g.active&&typeof g.clear==='function'){
          const clear=el('button','<svg class="ms ms-remove" aria-hidden="true" viewBox="0 0 24 24"><use href="'+config.icons+'#close"/></svg>');clear.type='button';
          clear.setAttribute('aria-label','برداشتن شرط '+g.label);
          clear.onclick=()=>{g.clear();toggle.focus({preventScroll:true})};
          chip.append(clear);
        }
        fragment.append(chip);
      }
      rail.replaceChildren(fragment);rail.scrollLeft=before;
      if(focused)([...rail.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===focused)||toggle).focus({preventScroll:true});
      recap.sync();
      if(recap.target&&document.activeElement===document.body&&toggle.getAttribute('aria-expanded')==='true'){
        document.querySelector(recap.target)?.focus({preventScroll:true});
      }
    };
  }
  function connectTheme(){
    'use strict';
    const root=document.documentElement;
    const key=storage('theme');
    const system=matchMedia('(prefers-color-scheme: dark)');
    const menu=document.getElementById('dashboardNav');
    const reports=document.querySelector('#mast .bar');
    if(!menu&&!reports)return;
    const button=document.createElement('button');
    button.id='themeToggle';
    button.type='button';
    button.setAttribute('role','switch');
    button.setAttribute('aria-label','حالت تیره');
    button.innerHTML='<svg class="ms" viewBox="0 0 24 24" aria-hidden="true">'+
      '<use class="day" href="'+config.icons+'#light_mode"/><use class="night" href="'+config.icons+'#dark_mode"/></svg>'+
      '<span>حالت تیره</span><i aria-hidden="true"></i>';
    if(menu)menu.append(button);
    else reports.querySelector('#pageInfo').after(button);
    const meta=document.querySelector('meta[name=theme-color]')||document.head.appendChild(document.createElement('meta'));
    meta.name='theme-color';
    function apply(value){
      const dark=value==='dark';
      const changed=root.dataset.theme!==value;
      root.dataset.theme=value;
      button.setAttribute('aria-checked',String(dark));
      button.title=dark?'تغییر به حالت روشن':'تغییر به حالت تیره';
      meta.content=dark?'#10191e':'#f4f6f3';
      if(changed)window.dispatchEvent(new CustomEvent('themechange',{detail:{theme:value}}));
    }
    let explicit=false;
    try{explicit=['dark','light'].includes(localStorage.getItem(key))}catch{}
    apply(root.dataset.theme||'light');
    let transition;
    function finish(){
      delete root.dataset.switching;
      for(const key of ['--switch-x','--switch-y','--switch-radius'])root.style.removeProperty(key);
      transition=null;
    }
    button.addEventListener('click',()=>{
      const value=button.getAttribute('aria-checked')==='true'?'light':'dark';
      explicit=true;
      try{localStorage.setItem(key,value)}catch{}
      button.setAttribute('aria-checked',String(value==='dark'));
      transition?.skipTransition();
      if(!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches){
        finish();
        apply(value);
        return;
      }
      // Reveal the new palette from the switch. Blending dark and light text
      // with the opposite background would make labels vanish mid-transition.
      const box=button.querySelector('svg').getBoundingClientRect();
      const x=box.x+box.width/2,y=box.y+box.height/2;
      const radius=Math.ceil(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)));
      root.style.setProperty('--switch-x',x+'px');
      root.style.setProperty('--switch-y',y+'px');
      root.style.setProperty('--switch-radius',radius+'px');
      root.dataset.switching='';
      const flip=document.startViewTransition(()=>{
        if(transition===flip)apply(value);
      });
      transition=flip;
      flip.ready.catch(()=>{}); // Rapid toggles intentionally skip the earlier snapshot.
      flip.finished.finally(()=>{if(transition===flip)finish()});
    });
    const follow=()=>{if(!explicit)apply(system.matches?'dark':'light')};
    system.addEventListener('change',follow);
    function sync(value){
      if(transition){transition.skipTransition();finish()}
      explicit=['dark','light'].includes(value);
      if(explicit)apply(value);else follow();
    }
    window.addEventListener('storage',e=>{if(e.key===key||e.key===null)sync(e.newValue)});
    window.addEventListener('pageshow',e=>{
      if(e.persisted)try{sync(localStorage.getItem(key))}catch{}
    });
  }
  prepare();
  globalThis.DashkitPortal=Object.freeze({
    config,byId,route,storage,mountRail,connectFilters,connectTheme
  });
})();
