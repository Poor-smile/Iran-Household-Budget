// Reserve the result slot before paint. Neither cached nor slow responses wait
// for an animation. Only the application's own loading states trigger a swap.
(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const motion=matchMedia('(prefers-reduced-motion:no-preference)');
  const repeat=(n,markup)=>markup.repeat(n);
  const line='<i></i>';
  const bar='<div class="sk-bar">'+repeat(4,line)+'</div>';
  const rows='<div class="sk-rows">'+repeat(7,bar)+'</div>';
  const chart='<div class="sk-plot">'+repeat(5,line)+'</div>';
  const map='<div class="sk-map"><i></i></div>';
  const six='<div class="sk-six">'+repeat(6,line)+'</div>';
  const controls='<div class="sk-controls">'+repeat(5,line)+'</div>';
  const card=body=>'<div class="sk-card">'+body+'</div>';
  const charts=card(bar+chart);
  const list=card(bar+rows);
  const pair=content=>'<div class="sk-pair">'+card(controls)+content+'</div>';
  const reportCards='<div class="sk-cards">'+repeat(6,card(bar+line+line))+'</div>';
  const downloads=repeat(3,card(bar+line));
  const reportPane=()=>$('loading').dataset.panel;
  const reports=()=>reportPane()==='queue'?bar+downloads:reportPane()==='formPage'?bar+pair(card(bar+controls)):pair(reportCards);
  const overview=new Map([['geo',card(bar+map)],['trend',charts],['table',list]])
    .get(params.get('tab'))||card(six+rows);
  const scope=['geo','trend'].includes(params.get('tab'))?
    '<div class="sk-scope">'+bar+bar+'</div>':'<div class="sk-summary">'+bar+bar+'</div>';
  const visible=node=>!node.hidden&&!node.hasAttribute('data-error')&&!node.querySelector('button');

  // Fade only fresh results, never a copy of the previous data, the filters
  // or their hit targets. No overlay remains above the new view.
  const fades=new WeakMap();
  let firstPhaseEnded=false;
  function reveal(target){
    if(!motion.matches||!target||target.hidden||!target.animate)return;
    fades.get(target)?.cancel();
    const fade=target.animate([{opacity:.42},{opacity:1}],{
      duration:180,easing:'cubic-bezier(.22,.7,.25,1)'
    });
    fades.set(target,fade);
  }
  function watch(anchor,pending,layout,{also=[],once=false,after=anchor,result,show=()=>result}={}){
    let active=false,box=null;
    function clear(){
      if(!active)return;
      active=false;
      box?.remove();
      box=null;
      if(once){
        firstPhaseEnded=true;
        queueMicrotask(()=>{firstPhaseEnded=false});
      }
      anchor.removeAttribute('data-skeleton');
      result?.removeAttribute('aria-busy');
      const next=show();
      if(Array.isArray(next))next.forEach(reveal);
      else reveal(next);
    }
    function sync(){
      if(!pending(anchor)){
        clear();
        if(once)observer.disconnect();
        return;
      }
      if(!active){
        active=true;
        anchor.setAttribute('data-skeleton','');
        result?.setAttribute('aria-busy','true');
      }
      if(!layout)return;
      const markup=typeof layout==='function'?layout():layout;
      if(box){
        if(box.innerHTML!==markup)box.innerHTML=markup;
        return;
      }
      box=document.createElement('div');
      box.className=firstPhaseEnded?'sk-frame sk-continue':'sk-frame';
      box.setAttribute('aria-hidden','true');
      box.innerHTML=markup;
      after.after(box);
    }
    const observer=new MutationObserver(sync);
    for(const node of [anchor,...also])observer.observe(node,{
      childList:true,attributeFilter:['hidden','data-calculating','data-checking','data-error','aria-busy','data-panel']
    });
    sync();
  }
  const startup=(id,layout,result,show)=>watch($(id),visible,layout,{once:true,result:$(result),show});
  if($('homeError')){
    const main=document.querySelector('main');
    watch(main,()=>$('homeError').hidden&&!$('reportCount').childElementCount,null,{
      also:[$('reportCount'),$('homeError')],once:true,result:document.querySelector('.tiles'),
      show:()=>['historyLegend','spark','changes','shares','rate','reportCount'].map($)
    });
  }else if($('budgetTabs')){
    watch($('content'),node=>!!node.querySelector('.loading'),scope+overview,
      {once:true,show:()=>$('content')});
  }else if($('startup')){
    startup('startup',pair(card(bar+bar+chart)),'workbench',()=>null);
    watch($('chartStatus'),node=>node.hasAttribute('data-calculating'),
      ()=>new URLSearchParams(location.search).get('style')==='map'?map:chart,
      {result:$('plot'),show:()=>null});
  }else if($('comboApp')){
    startup('boot',pair(card(six+chart)),'comboApp',()=>null);
    watch($('loading'),visible,()=>{
      const mode=new URLSearchParams(location.search).get('mode');
      return mode==='province'?card(map):mode&&mode!=='none'?list:card(six+chart);
    },{result:$('comboResult')});
  }else if($('shApp')){
    startup('boot',pair(charts),'shApp',()=>null);
    const panel=()=>$('shApp').dataset.panel;
    watch($('progress'),node=>!!node.textContent&&visible(node),()=>{
      if($('sgGo').getAttribute('aria-pressed')==='true')return card(map);
      return panel()==='chart'?charts:list;
    },{also:[$('shApp')],show:()=>$('sgArea').hidden?$('contentGrid'):$('sgArea')});
    watch($('counts'),node=>panel()==='discover'&&!$('contentGrid').hidden&&
      visible(node)&&!$('list').hasChildNodes(),rows,
      {also:[$('contentGrid'),$('shApp'),$('list')],result:$('list')});
    watch($('family'),node=>panel()==='family'&&!node.hidden&&!node.children.length&&!!node.textContent,
      list,{also:[$('shApp')],show:()=>$('family')});
  }else if($('inflationTitle')){
    watch($('loading'),visible,list,{once:true,result:$('tables')});
  }else if($('jobs')){
    startup('loading',reports,'app',
      ()=>reportPane()==='queue'?null:reportPane()==='formPage'?$('fields'):$('cards'));
    watch($('jobs'),node=>!$('queue').hidden&&node.getAttribute('aria-busy')==='true'&&!node.children.length,
      downloads,{also:[$('queue')],show:()=>$('jobs')});
    watch($('feedback'),node=>!$('formPage').hidden&&node.hasAttribute('data-checking'),
      null,{also:[$('formPage')]});
  }
})();
