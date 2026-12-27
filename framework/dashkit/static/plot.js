// All plot state belongs to the canvas. No global current-series reference.
export const num = (x,d=0) => new Intl.NumberFormat('fa-IR',{maximumFractionDigits:d,signDisplay:'negative'}).format(x);
export const date = t => String(t).replace(/(\d)T(?=\d)/g,'$1 ').replace(/\d/g,n=>'۰۱۲۳۴۵۶۷۸۹'[n]);
export const reason = {ok:'معتبر',missing:'بدون داده',suppressed:'پنهان به دلیل نمونهٔ کم',qualified:'با احتیاط',incomplete:'پوشش ناقص'};
export const point = (p,d) => p.value==null ? reason[p.status]||'بدون داده' : num(p.value,d)+(p.status==='qualified'?' *':'');
export const css = key => getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim();
const font = ' Vazirmatn,sans-serif';
export class Plot {
  constructor(canvas,project,result,mini=false) {
    this.canvas=canvas; this.project=project; this.result=result; this.mini=mini;
    this.lines=result.series.length<=5 ? result.series : [result.total];
    this.decision=globalThis.DashkitCharts.select({periods:result.periods,unit:result.unit,
      values:this.lines.map(s=>s.points.map(pt=>pt.value)),goal:'trend',seriesCount:this.lines.length});
    canvas.dataset.chart=this.decision.type;
    this.index=result.periods.length-1;
    this.resize=new ResizeObserver(()=>this.draw());
    this.resize.observe(canvas);
    if(!mini&&this.decision.type==='line') {
      canvas.onpointermove=e=>this.select(Math.round((e.clientX-canvas.getBoundingClientRect().left-this.left)/this.step));
      canvas.onkeydown=e=>{
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
          e.preventDefault();this.select(this.index+(e.key==='ArrowRight'?1:-1));
        }
      };
    }
    this.draw();
  }
  select(i){this.index=Math.min(this.result.periods.length-1,Math.max(0,i));this.draw()}
  dispose(){this.resize.disconnect();this.canvas.onpointermove=this.canvas.onkeydown=null}
  draw(){
    const {canvas,result:r,mini,index}=this, d=r.metric.digits??2;
    const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.max(2,devicePixelRatio);
    if(!w||!h)return;
    canvas.width=w*scale;canvas.height=h*scale;
    const c=canvas.getContext('2d'); c.scale(scale,scale);
    c.font='13px'+font;c.fillStyle=css('surface');c.fillRect(0,0,w,h);
    const values=this.lines.flatMap(s=>s.points.map(p=>p.value)).filter(Number.isFinite);
    if(!values.length){c.fillStyle=css('muted');c.fillText('داده‌ای برای رسم نیست',12,48);return}
    if(this.decision.type.startsWith('bar-')){
      const single=this.lines.map(s=>Math.max(0,s.points.findIndex(pt=>pt.value!=null)));
      // A single observation has no trend. Use bars with a common zero baseline.
      const lo=Math.min(0,...values), hi=Math.max(0,...values), slot=(h-24)/this.lines.length;
      const x=v=>14+(w-28)*(v-lo)/(hi-lo||1);
      const size=Math.min(26,slot*.34);
      c.direction='rtl';c.textAlign='right';c.font='15px'+font;
      this.lines.forEach((s,i)=>{
        const y=slot*(i+.5)+13, pt=s.points[single[i]];
        c.fillStyle=css('fg');c.fillText(s.label+(r.periods.length>1?' '+date(r.periods[single[i]]):'')+'  ·  '+point(pt,d)+' '+r.unit,w-14,y-7,w-28);
        if(pt.value==null)return;
        c.fillStyle=css('active');c.fillRect(14,y,w-28,size);
        c.fillStyle=css(pt.status==='qualified'?'warn':'accent');
        c.fillRect(x(0),y,x(pt.value)-x(0),size);
        c.fillStyle=css('fg');c.fillRect(x(0),y-2,1.4,size+4);
      });
      if(!mini)canvas.nextElementSibling.textContent='مبدأ میله‌ها صفر است.';
      return;
    }
    const min=values.reduce((a,b)=>Math.min(a,b)),max=values.reduce((a,b)=>Math.max(a,b));
    const gap=max===min?Math.max(10**(-d),Math.abs(max)*.1):(max-min)*.015;
    const raw=(max-min+2*gap)/5, power=10**Math.floor(Math.log10(raw));
    const delta=power*[1,2,2.5,5,10].find(a=>a*power>=raw*.9999999);
    const lo=Math.floor((min-gap)/delta)*delta,hi=Math.ceil((max+gap)/delta)*delta,n=r.periods.length;
    const count=Math.round((hi-lo)/delta);
    const axisDigits=Math.min(8,Math.max(0,Math.ceil(-Math.log10(delta))+1));
    const marks=Array.from({length:count+1},(_,i)=>num(lo+i*delta,axisDigits));
    const left=mini?12:Math.min(w*.46,Math.max(...marks.map(v=>c.measureText(v).width))+20);
    const right=w-14,top=16,bottom=h-38;
    this.left=left; this.step=(right-left)/Math.max(n-1,1);
    const x=i=>n===1?(left+right)/2:left+i*this.step,y=v=>top+(hi-v)/(hi-lo)*(bottom-top);
    c.textAlign='right';c.fillStyle=css('muted');c.strokeStyle=css('grid');
    for(let i=0;i<=count;i++){
      const v=lo+delta*i;
      if(!mini)c.fillText(marks[i],left-10,y(v)+4,left-13);
      c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();
    }
    const labelWidth=c.measureText(date(r.periods[0])).width+14;
    const ticks=Math.min(n,Math.max(2,Math.floor((right-left)/labelWidth)));
    for(let t=0;t<ticks;t++){
      const i=Math.round(t*(n-1)/Math.max(ticks-1,1));
      c.textAlign=n===1?'center':i===0?'left':i===n-1?'right':'center';
      c.fillText(date(r.periods[i]),x(i),h-10,(right-left)/ticks);
    }
    if(!mini){c.beginPath();c.moveTo(x(index),top);c.lineTo(x(index),bottom);c.stroke()}
    this.lines.forEach((s,k)=>{
      c.lineWidth=2.3;c.lineJoin='round';c.strokeStyle=c.fillStyle=css(['accent','secondary','fg','muted','warn'][k]);
      c.setLineDash([[],[7,4],[2,3],[8,3,2,3],[12,4]][k]);c.beginPath();
      let linked=false;
      s.points.forEach(({value:v},i)=>{
        if(v==null){linked=false;return}
        if(linked)c.lineTo(x(i),y(v));else c.moveTo(x(i),y(v));
        linked=true;
      });
      c.stroke(); c.setLineDash([]);
      s.points.forEach(({value:v,status},i)=>{
        if(v==null)return;
        if(status==='qualified'){
          const radius=i===index?6:4, px=x(i),py=y(v);
          c.save();c.fillStyle=css('warn');c.strokeStyle=css('surface');c.lineWidth=1;
          c.beginPath();c.moveTo(px,py-radius-1);c.lineTo(px+radius+1,py+radius);c.lineTo(px-radius-1,py+radius);c.closePath();
          c.fill();c.stroke();c.restore();return;
        }
        if(n>40&&index!==i&&s.points[i-1]?.value!=null)return;
        c.beginPath();c.arc(x(i),y(v),i===index?4.7:2.5,0,Math.PI*2);c.fill();
      });
    });
    if(!mini)canvas.nextElementSibling.textContent='\u2066'+date(r.periods[index])+'\u2069   ·   '+this.lines.map(s=>s.label+'  '+point(s.points[index],d)+' '+r.unit).join('   /   ');
  }
  png(){
    const {canvas,result:r,project:p}=this, image=document.createElement('canvas');
    image.width=Math.max(canvas.width,1400);
    const factor=Math.min(image.width/canvas.width,2);
    image.height=canvas.height*factor+445;
    const c=image.getContext('2d');c.fillStyle=css('surface');c.fillRect(0,0,image.width,image.height);
    c.drawImage(canvas,(image.width-canvas.width*factor)/2,155,canvas.width*factor,canvas.height*factor);
    c.textAlign='right';c.direction='rtl';c.fillStyle=css('fg');
    const text=(s,y,size=26)=>{c.font=size+'px'+font;c.fillText(s,image.width-50,y,image.width-100)};
    text(p.title+'  /  '+r.metric.label+'  ('+r.unit+')',60,36);
    text(date(r.scope).replace(/[۰-۹][۰-۹: -]*/g,t=>'\u2066'+t+'\u2069'),117);
    text(r.metric.description,image.height-228);
    if(this.lines.some(s=>s.points.some(a=>a.status==='qualified'))){c.fillStyle=css('warn');text((r.periods.length===1?'*':'▲')+' دادهٔ مشروط، با احتیاط تفسیر شود',image.height-186);c.fillStyle=css('fg')}
    text(this.lines.map((s,i)=>r.periods.length===1?s.label:s.label+' ('+['پیوسته','خط‌چین','نقطه‌چین','خط و نقطه','خط بلند'][i]+')').join('   |   '),image.height-140);
    text('منبع  '+r.source,image.height-86);
    text(p.timezone+'   ·   '+p.calendar+'   ·   '+p.version+'   ·   '+num(r.coverage.valid)+' از '+num(r.coverage.expected)+' مشاهده',image.height-38,22);
    image.toBlob(b=>download(b,p.id+'-'+r.metric.id+'.png'));
  }
}
export function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}