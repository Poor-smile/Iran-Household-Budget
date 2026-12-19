(() => {
  'use strict';
  const root=document.documentElement;
  const key='hbsir.theme';
  const system=matchMedia('(prefers-color-scheme: dark)');
  const menu=document.getElementById('dashboardNav');
  const reports=document.querySelector('#mast .bar');
  if(!menu&&!reports)return;
  const button=document.createElement('button');
  button.id='themeToggle';
  button.type='button';
  button.setAttribute('role','switch');
  button.setAttribute('aria-label','حالت تیره');
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><g class="day"><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></g>'+
    '<path class="night" d="M20.7 14.3A9 9 0 0 1 9.7 3.2a9 9 0 1 0 11 11.1Z"/></svg>'+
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
})();
