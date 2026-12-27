(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,html='')=>{const node=document.createElement(tag);node.innerHTML=html;return node};
  const symbol=id=>'<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/report-icons.svg?v=portal110#'+id+'"/></svg>';
  const toolbar=document.querySelector('.dashboard-tools,#mast .bar');
  if(!toolbar)return;
  globalThis.DashkitPortal.connectFilters();
  for(const summary of document.querySelectorAll('details.filter-more>summary'))summary.insertAdjacentHTML('beforeend',symbol('expand_more'));
  const trigger=el('button',symbol('info'));
  trigger.id='pageInfo';
  trigger.type='button';
  trigger.title='راهنما و اطلاعات این صفحه';
  trigger.setAttribute('aria-label',trigger.title);
  trigger.setAttribute('aria-haspopup','dialog');
  if($('mast'))$('appIdentity').after(trigger);
  else toolbar.prepend(trigger);
  const dialog=(id,title,html)=>{
    const d=el('dialog',html);
    d.id=id;
    d.setAttribute('aria-labelledby',title);
    d.querySelector('[data-dismiss]').onclick=()=>d.close();
    document.body.append(d);
    return d;
  };
  const dismiss='<button type="button" aria-label="بستن" data-dismiss>'+symbol('close')+'</button>';
  // This is the dashboard version, independent of the upstream Python package.
  const identity=$('appIdentity');
  const version=globalThis.DashkitPortal.config.version;
  const displayVersion=version.replace(/\d/g,n=>'۰۱۲۳۴۵۶۷۸۹'[n]);
  const milestones=[
    ['dashboard','نسخهٔ '+displayVersion+' · دسترسی یکپارچه','خلاصهٔ هر بخش را در خانه ببینید. از صفحهٔ معرفی می‌توانید پیوند معرفی، سازندگان و تاریخچه را به اشتراک بگذارید.'],
    ['tune','فیلترهای دو سطح نخست','انتخاب‌های اصلی کنار نتیجه‌اند. با بازکردن «بیشتر»، گزینه‌های تکمیلی را می‌بینید.'],
    ['show_chart','نمایش داده‌ها','شیوهٔ نمایش با تعداد دوره‌ها و نوع شاخص هماهنگ شده است. انتخاب دستی شما در اولویت است.'],
    ['tune','نسخهٔ ۱.۰.۳ · دسترسی به فیلترها','پس از بستن فیلترها، انتخاب‌ها کنار نتیجه می‌مانند. روی هر مورد بزنید تا همان گزینه را تغییر دهید.'],
    ['show_chart','کاوش و مقایسه','زمان و محدوده را در پنل کاوش انتخاب کنید. در تورم، سال را از بالای جدول ماهانه تغییر دهید.'],
    ['description','پیداکردن گزارش','در دستهٔ انتخابی جست‌وجو کنید یا با یک دکمه جست‌وجو را به همهٔ دسته‌ها گسترش دهید.'],
    ['analytics','نسخهٔ ۱.۰.۲ · اولویت با نتیجه','در تحلیل ترکیبی، خلاصهٔ تغییرات را یکجا ببینید و برای مرور روند هر شاخص، آن را انتخاب کنید. اگر وزن اقلام قابل مقایسه نباشد، علت کنار شاخص می‌آید.'],
    ['map','روندها، بودجه و تغییر سبد','دامنهٔ مقایسه و محدودیت داده کنار نتیجه آمده است. در نقشهٔ دو سبد، شمار دهک‌ها و بزرگ‌ترین تغییر هر استان از هم متمایزند.'],
    ['description','ساخت و دریافت گزارش','دستهٔ گزارش و شرایط انتخاب روشن‌تر شده است. در دانلودها، وضعیت سفارش و مهلت دریافت فایل در دسترس‌اند.'],
    ['show_chart','نسخهٔ ۱.۰.۱ · خواندن و مقایسهٔ اعداد','در موبایل، مبلغ، تعداد نمونه و علت نبود داده کنار سال می‌آیند. در مقایسهٔ دوساله، مقدار و درصد تغییر هر شاخص روی نمودار آمده است.'],
    ['map','نقشه و سبدها','راهنمای رنگ کنار نقشه است. درآمد و هزینه در خانه و مقایسهٔ دو سبد رنگ یکسان دارند.'],
    ['description','فیلترها و گزارش‌ها','جست‌وجوی گزارش در موبایل در دسترس است. تعداد اقلام هر دسته با شرایط گزارش هماهنگ شده و انتخاب‌ها پشت نوار پایین نمی‌مانند.'],
    ['home','نسخهٔ ۱.۰.۰ · خانه و راهنمای هر صفحه','خانه جای نمای کلی را گرفت و راهنمای هر صفحه به دکمهٔ اطلاعات منتقل شد.'],
    ['description','گزارش‌های مدیریتی','گزارش‌ها در صف ساخته می‌شوند و خروجی از HTML به PDF با قلم فارسی تغییر کرد.'],
    ['compare_arrows','تغییر سبد','جست‌وجوی دو سبد با تغییرات خلاف جهت روی نقشهٔ استان‌ها و دهک‌ها ممکن شد.'],
    ['analytics','تحلیل ترکیبی','جست‌وجوی الگوها در کالاها، استان‌ها و دهک‌ها به تحلیل شش شاخص اضافه شد.'],
    ['show_chart','کاوش روندها','تعدیل تورم، دسته‌های شخصی و نقشهٔ متحرک به نمودارهای سالانه اضافه شدند.'],
    ['dashboard','بودجهٔ سالانه','مقایسهٔ درآمد و هزینهٔ خانوار در شهر و روستا با داده‌های سالانه آغاز شد.']
  ];
  const about=dialog('aboutApp','appTitle',`
    <div class="app-top">
      <svg class="app-logo" viewBox="0 0 42 42" aria-hidden="true">
        <path d="M3 17 21 3l18 14v7L21 10 3 24Z M5 26h8v12H5zM17 17h8v21h-8z"/>
        <path fill="#cd6b40" d="M29 26h8v12h-8z"/>
      </svg>
      <h2 id="appTitle"><small>دربارهٔ نرم‌افزار</small>بودجهٔ خانوار ایران</h2>
      <span class="app-version">نسخهٔ <bdi dir="ltr" data-version="${version}">${displayVersion}</bdi></span>
      ${dismiss}
    </div>
    <div role="tablist" aria-label="دربارهٔ نرم‌افزار">
      <button role="tab" id="appIntro" aria-controls="appSummary" autofocus title="معرفی" aria-label="معرفی"><svg class="desk-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#info"/></svg><span>معرفی</span></button>
      <button role="tab" id="appPeople" aria-controls="appCredits" title="سازندگان و منابع" aria-label="سازندگان و منابع"><svg class="desk-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#groups"/></svg><span>سازندگان و منابع</span></button>
      <button role="tab" id="appLog" aria-controls="appChanges" title="تغییرات" aria-label="تغییرات"><svg class="desk-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#event_repeat"/></svg><span>تغییرات</span></button>
    </div>
    <div id="appSummary" role="tabpanel" aria-labelledby="appIntro" tabindex="0">
      <div class="app-intro">
        <div>
          <h3>درآمد خانوارها چقدر است و کجا خرج می‌شود؟</h3>
          <p>در «بودجهٔ خانوار ایران» می‌توانید درآمد و هزینهٔ خانوارها را در سال‌های مختلف مقایسه کنید، سهم هر کالا را از بودجه ببینید و برای استان‌ها و دهک‌های مختلف گزارش بگیرید.</p>
          <p>مبنای این تحلیل‌ها داده‌های طرح هزینه و درآمد خانوار مرکز آمار ایران است.</p>
        </div>
        <div class="app-art"></div>
      </div>
    </div>
    <div id="appCredits" role="tabpanel" aria-labelledby="appPeople" tabindex="0" hidden>
      <h3>سازندگان نرم‌افزار</h3>
      <div class="app-names"><strong>علی آخوندی</strong><a href="https://poorsmile.ir/" target="_blank" rel="noopener noreferrer">حسین پوراسمعیل <bdi dir="ltr">poorsmile.ir ${symbol('open_in_new')}</bdi></a></div>
      <div class="app-sources">
        <div><h3>منبع داده‌ها</h3>
        <p>آمار درآمد و هزینه از طرح هزینه و درآمد خانوار <a href="https://amar.org.ir/statistical-information/statid/58341" target="_blank" rel="noopener noreferrer">مرکز آمار ایران</a> است. برای تعدیل مبالغ از شاخص قیمت مصرف‌کنندهٔ همین مرکز استفاده می‌کنیم.</p></div>
        <div><h3>سپاسگزاری</h3>
        <p>از <a href="https://gptt.ir/" target="_blank" rel="noopener noreferrer">اندیشکدهٔ حکمرانی شریف</a> سپاسگزاریم. از <a href="https://github.com/m-amin-alavian" target="_blank" rel="noopener noreferrer">محمدامین علویان</a> نیز برای ساخت کتابخانهٔ <a href="https://github.com/Iran-Open-Data/HBSIR" target="_blank" rel="noopener noreferrer"><bdi dir="ltr">HBSIR</bdi></a> و آسان‌تر کردن کار با داده‌های بودجهٔ خانوار تشکر می‌کنیم.</p></div>
      </div>
    </div>
    <div id="appChanges" role="tabpanel" aria-labelledby="appLog" tabindex="0" hidden>
      <h3>تاریخچهٔ نسخه‌ها <small>تازه‌ترین تغییرات در ابتدا</small></h3>
      <ol>${milestones.map(([icon,name,copy])=>'<li>'+symbol(icon)+'<div><strong>'+name+'</strong><p>'+copy+'</p></div></li>').join('')}</ol>
    </div>`);
  about.setAttribute('closedby','any');
  const tabs=[...about.querySelectorAll('[role=tab]')];
  const routes=['intro','credits','changelog'];
  const aboutPath=()=>new URLSearchParams(location.search).get('about');
  const dedicated=document.body.dataset.page==='landing'&&routes.includes(aboutPath());
  const share=el('a',symbol('link'));
  share.id='aboutLink';
  share.title='پیوند مستقیم به این بخش';
  share.setAttribute('aria-label',share.title);
  about.querySelector('.app-top [data-dismiss]').before(share);
  function selectAppTab(tab){
    share.href='/?about='+routes[tabs.indexOf(tab)];
    if(dedicated&&about.open){
      history.replaceState(null,'',share.href);
      document.title=tab.title+' | '+globalThis.DashkitPortal.config.title;
    }
    for(const button of tabs){
      const on=tab===button;
      button.tabIndex=on?0:-1;
      button.setAttribute('aria-selected',String(on));
      const panel=$(button.getAttribute('aria-controls'));
      if(on&&panel.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        button.querySelector('svg').animate([{transform:'scale(.83)'},{transform:'scale(1)'}],{duration:160,easing:'ease-out'});
      panel.hidden=!on;
      if(on)panel.scrollTop=0;
    }
  }
  for(const [i,tab] of tabs.entries()){
    tab.onclick=()=>selectAppTab(tab);
    tab.onkeydown=event=>{
      const move={ArrowLeft:i+1,ArrowRight:i-1,Home:0,End:tabs.length-1};
      if(!Object.hasOwn(move,event.key))return;
      event.preventDefault();
      const next=tabs[(move[event.key]+tabs.length)%tabs.length];
      selectAppTab(next);
      next.focus();
    };
  }
  identity.onclick=()=>{
    selectAppTab(tabs[0]);
    about.showModal();
  };
  about.addEventListener('close',()=>{
    if(dedicated&&aboutPath()){
      history.replaceState(null,'','/');
      document.title='خانه | '+globalThis.DashkitPortal.config.title;
    }
    identity.focus({preventScroll:true});
  });
  const guide=dialog('pageGuide','guideTitle','<div class="guide-head"><h2 id="guideTitle">اطلاعات صفحه</h2>'+dismiss+'</div>'+
    '<nav class="guide-links" aria-label="معرفی سامانه"><button id="replayTour">'+symbol('auto_stories')+'معرفی سه‌مرحله‌ای سامانه</button>'+
    '<a href="/?about=intro">'+symbol('info')+'معرفی</a><a href="/?about=changelog">'+symbol('event_repeat')+'تاریخچهٔ نسخه‌ها</a></nav><div id="guideBody"></div>');
  const intro=globalThis.DashkitPortal.config.tour;
  const key=globalThis.DashkitPortal.storage('welcome.v1');
  const illustration=n=>'/tour-'+n+(document.documentElement.dataset.theme==='dark'?'-dark':'')+'.webp?v=madar110';
  function refreshArt(){
    for(const image of document.querySelectorAll('img[data-illustration]'))image.src=illustration(image.dataset.illustration);
  }
  refreshArt();
  window.addEventListener('themechange',refreshArt);
  let welcome,step=0;
  function slide(n){
    step=n;
    const [title,copy]=intro[n];
    const text=el('div','<h2 id="tourTitle">'+title+'</h2><p>'+copy+'</p>');
    $('tourCopy').replaceChildren(text);
    const img=el('img');
    img.dataset.illustration=n+1;img.src=illustration(n+1);img.alt='';
    $('tourArt').replaceChildren(img);
    $('tourBack').hidden=n===0;
    $('tourNext').textContent=n===intro.length-1?'ورود به سامانه':'بعدی';
    $('tourSkip').hidden=n===intro.length-1;
    [...$('tourSteps').children].forEach((b,i)=>b.setAttribute('aria-current',i===n?'step':'false'));
    if(welcome.open && !welcome.contains(document.activeElement))$('tourNext').focus();
  }
  function tour(){
    if(!welcome){
      welcome=dialog('welcomeTour','tourTitle','<div class="tour-layout"><div class="tour-main"><div class="tour-top">'+dismiss+
        '<div id="tourSteps" role="group" aria-label="مراحل معرفی"></div></div><div id="tourCopy" aria-live="polite"></div>'+
        '<div class="tour-actions"><button id="tourSkip">رد کردن</button><button id="tourBack">قبلی</button><button autofocus id="tourNext"></button></div></div>'+
        '<div id="tourArt"></div></div>');
      intro.forEach(([title],i)=>{
        const b=el('button');b.setAttribute('aria-label',title);b.onclick=()=>slide(i);$('tourSteps').append(b);
      });
      $('tourNext').onclick=()=>step===intro.length-1?welcome.close():slide(step+1);
      $('tourBack').onclick=()=>slide(step-1);
      $('tourSkip').onclick=()=>welcome.close();
      welcome.onclose=()=>{try{localStorage.setItem(key,'1')}catch{} trigger.focus({preventScroll:true})};
    }
    slide(0);welcome.showModal();
  }
  $('replayTour').onclick=()=>{guide.close();tour()};
  function refreshGuide(){
    const body=$('guideBody');
    body.replaceChildren();
    $('guideTitle').textContent='راهنمای '+(document.querySelector('main h1:not([hidden])')?.textContent||'این صفحه');
    const seen=new Set();
    function include(node){
      const label=node?.textContent.trim();
      if(!label||seen.has(label))return;
      seen.add(label);
      const part=node.cloneNode(true);
      for(const child of [part,...part.querySelectorAll('*')]){
        for(const attr of ['class','id','style','data-info','role','aria-live','aria-describedby','aria-labelledby'])child.removeAttribute(attr);
      }
      part.hidden=false;
      if(part.tagName==='DETAILS')part.open=true;
      body.append(part);
    }
    if(document.body.dataset.page==='landing'){
      body.append(el('div','<h3>دامنه و واحدها</h3><p>منبع ارقام، طرح هزینه و درآمد خانوار مرکز آمار ایران است. میانگین‌های سالانه با وزن نمونه‌گیری خانوار محاسبه شده‌اند. انتخاب شهر یا روستا فقط نمودار کاوش روندها را تغییر می‌دهد.</p>'+
        '<p>مبلغ هر سال با شاخص سالانهٔ قیمت مصرف‌کننده در کل کشور به قیمت سال ۱۴۰۴ تبدیل شده است. در سال ۱۴۰۴ فقط خلاصهٔ بودجه در دسترس است. نام گروه‌های هزینه از طبقه‌بندی سال‌های پیش گرفته شده است. برای تفکیک مسکن و انرژی، سال ۱۴۰۳ یا سال‌های پیش از آن را انتخاب کنید.</p>'+
        '<h3>تحلیل ترکیبی</h3><p>تغییر هر شاخص نسبت به سال آغاز دوره است. تغییر سهم را با تفاضل دو سهم به واحد درصد می‌سنجیم. مقدار، وزن سالانهٔ گوشت بر حسب کیلوگرم است. ارزش هر کیلو از تقسیم مبلغ بر مقدار به دست می‌آید و به نوع و کیفیت گوشت هم بستگی دارد.</p>'));
    }
    if($('mast')){
      $('guideTitle').textContent='راهنمای '+((document.querySelector('main>section:not([hidden]) #rTitle')||document.querySelector('#reportHead h1'))?.textContent||'گزارش‌ها');
      body.append(el('p','دسته یا نام گزارش را انتخاب کنید. در مرحلهٔ آخر، مشخصات را بررسی کنید و درخواست ساخت فایل را بفرستید. گزارش‌ها به ترتیب در صف قرار می‌گیرند.'));
    }
    for(const node of document.querySelectorAll('[data-info],body>footer')){
      const hidden=node.closest('[hidden]');
      if((hidden&&!hidden.matches('#detail,#what,#who,#years,#trendMap'))||node.parentElement.closest('[data-info]'))continue;
      if(node.id==='swipe')body.append(el('h3','خواندن جدول سالانه'));
      include(node);
    }
    if($('mast')&&$('queue').hidden)include(document.querySelector('#queue .hero p'));
    const method=document.querySelectorAll('#notes>*,#helpCombo>p,#helpCombo>ul');
    if(method.length)body.append(el('h3','منبع و روش محاسبه'));
    for(const node of method)include(node);
    if($('about')?.disabled&&$('method'))body.prepend(el('p','در حال دریافت توضیحات و روش محاسبه…'));
  }
  // Some pages receive their methodology and coverage after the first paint.
  // Observe their sources only while the dialog is open, never the cloned copy.
  let pending;
  const changes=new MutationObserver(()=>{
    cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>{
      if(guide.open)refreshGuide();
    });
  });
  guide.addEventListener('close',()=>{changes.disconnect();cancelAnimationFrame(pending)});
  trigger.onclick=()=>{
    window.refreshTrendNotes?.();
    refreshGuide();
    for(const node of document.querySelectorAll('main,body>footer,#notes,#trendTable,#about')){
      changes.observe(node,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','disabled','data-info']});
    }
    guide.showModal();guide.scrollTop=0;
  };
  document.documentElement.classList.add('with-guide');
  if($('viewValues')){
    const table=dialog('trendTable','tableHeading','<div class="guide-head"><h2 id="tableHeading">جدول سالانه</h2>'+dismiss+'</div>');
    table.append($('values'));
    $('viewValues').onclick=()=>table.showModal();
  }
  let first=true;
  try{first=localStorage.getItem(key)!=='1'}catch{}
  if(dedicated){
    about.classList.add('app-page');
    const pageTab=tabs[routes.indexOf(aboutPath())];
    selectAppTab(pageTab);about.showModal();
    pageTab.focus({preventScroll:true});
    document.title=pageTab.title+' | '+globalThis.DashkitPortal.config.title;
  }
  if(first&&!dedicated&&location.hash!=='#definitions'&&!document.querySelector('dialog[open]'))tour();
})();
