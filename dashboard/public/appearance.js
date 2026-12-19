// Run before styles and layout. No storage access is required for the system default.
(() => {
  const root=document.documentElement;
  let pref,compact=matchMedia('(max-width:80rem)').matches;
  try {
    pref=localStorage.getItem('hbsir.theme');
    const saved=localStorage.getItem('hbsir.navCompact');
    if(saved!==null)compact=saved==='1';
  } catch {}
  root.dataset.theme=['dark','light'].includes(pref)?pref:
    (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  // Reserve the rail before the first layout, even on a cold navigation.
  if(location.pathname!=='/reports.html'){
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
})();
