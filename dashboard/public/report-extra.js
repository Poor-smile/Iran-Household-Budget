// Print supplementary aggregate reports. No data are inferred from absent cells.
window.extraPages=(()=>{
'use strict';
const valid=Number.isFinite;
const fa=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3});
const money=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0});
const tiny=new Intl.NumberFormat('fa-IR',{maximumSignificantDigits:4});
function x(v){
 return String(v??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]));
}
// The form has already escaped some display labels. Canonicalize once.
const fromForm=s=>x(String(s||'').replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
const yr=s=>String(s).replace(/[0-9]/g,k=>'۰۱۲۳۴۵۶۷۸۹'[+k]);
const time=ys=>ys.length===1?yr(ys[0]):yr(ys[0])+' تا '+yr(ys.at(-1));
const endOnly=new Set([2,3,102,103,104,105,107,108,109,110,111,112,113,114,133,139]);
const number=(n,u='',signed=false)=>{
 if(!valid(n))return '—';
 const a=Math.abs(n);
 const f=a&&a<.001?tiny:u.includes('تومان')&&a>=100&&!/هزار|میلیون|میلیارد/.test(u)?money:fa;
 return (n<0?'−':signed&&n>0?'+':'')+f.format(a);
};
const num=(n,u='',signed=false)=>'<bdi dir="ltr">'+number(n,u,signed)+'</bdi>';
const unitDiff=u=>/درصد|٪|%/.test(u)?'واحد درصد':u;
const show=(n,u)=>valid(n)?num(n,u)+' '+x(u):'قابل گزارش نیست';
const head=(k,h)=>'<div class="kicker">'+k+'</div><h2>'+h+'</h2>';
const sm=(s,c='')=>s?'<small class="'+c+'">'+s+'</small>':'';
const p=s=>s?'<p>'+s+'</p>':'';
const section=(label,s)=>s?'<h3>'+label+'</h3>'+p(s):'';
const note=(title,s)=>s?'<div class="note"><b>'+title+'</b>'+p(s)+'</div>':'';
const score=arr=>'<div class="score">'+arr.map(([k,v])=>'<div>'+sm(k)+'<strong>'+v+'</strong></div>').join('')+'</div>';
function pack(list,size,weight){
 const out=[];let group=[],total=0;
 for(const v of list){
  const n=weight(v);
  if(group.length&&total+n>size){out.push(group);group=[];total=0}
  group.push(v);total+=n;
 }
 if(group.length)out.push(group);
 return out;
}
function series(data,years){
 return (data.rows||[]).map(([label,unit,values],index)=>{
  const vs=Array(years.length).fill(null);
  if(values.length===1)vs[years.length-1]=values[0];
  else if(values.length===2&&years.length>2){vs[0]=values[0];vs[years.length-1]=values[1]}
  else if(values.length!==0&&values.length!==years.length)throw Error('تعداد مقادیر با سال‌های انتخابی سازگار نیست.');
  else values.forEach((v,i)=>vs[i]=v);
  const pts=vs.flatMap((v,i)=>valid(v)?[{v,i,y:years[i]}]:[]);
  return {label:String(label),unit:String(unit||''),index,vs,pts};
 });
}
function narrative(r,years){
 const {pts,unit:u,label,vs}=r;
 if(!pts.length)return 'برای «'+x(label)+'» در این دامنه مقدار قابل نمایش وجود ندارد. ردیف‌های مکمل در پیوست آمده‌اند.';
 const a=pts[0],b=pts.at(-1);
 if(r.period)return 'برای دورهٔ '+time(years)+'، «'+x(label)+'» برابر '+show(a.v,u)+' بود.';
 if(pts.length===1)return 'در سال '+yr(a.y)+'، «'+x(label)+'» برابر '+show(a.v,u)+' بود.'+
  (years.length>1?' فقط برای همین سال مقدار معتبر داریم.':'');
 if(!valid(vs[0])||!valid(vs.at(-1)))return 'نخستین مقدار قابل گزارش در سال '+yr(a.y)+' برابر '+show(a.v,u)+' بود. آخرین رقم معتبر در سال '+yr(b.y)+' به '+show(b.v,u)+' رسید. مقایسهٔ دو سر بازهٔ انتخابی ممکن نیست.';
 const d=b.v-a.v;
 if(d===0)return 'مقدار «'+x(label)+'» در سال‌های '+yr(a.y)+' و '+yr(b.y)+' یکسان و برابر '+show(b.v,u)+' بود.';
 const amount=show(Math.abs(d),unitDiff(u));
 return 'مقدار «'+x(label)+'» در سال '+yr(b.y)+'، '+amount+(d>0?' بیشتر':' کمتر')+' از سال '+yr(a.y)+' بود.';
}
function pathText(row){
 const {pts,unit}=row;
 if(pts.length<3)return '';
 const changes=[];
 for(let i=1;i<pts.length;i++)if(pts[i].y-pts[i-1].y===1&&pts[i].i===pts[i-1].i+1)changes.push(pts[i].v-pts[i-1].v);
 const low=Math.min(...pts.map(p=>p.v)),high=Math.max(...pts.map(p=>p.v));
 const locations=n=>pts.filter(p=>p.v===n).map(p=>yr(p.y)).join('، ');
 if(low===high)return 'همهٔ '+num(pts.length)+' مقدار قابل گزارش برابر '+show(low,unit)+' بودند.';
 const up=changes.filter(d=>d>0).length,down=changes.filter(d=>d<0).length;
 return 'در سال‌های دارای داده، کمترین مقدار '+show(low,unit)+' ('+locations(low)+') و بیشترین مقدار '+show(high,unit)+' ('+locations(high)+') بود.'+
 (changes.length?' در '+num(changes.length)+' جفت سال پیاپی، '+num(up)+' افزایش، '+num(down)+' کاهش و '+num(changes.length-up-down)+' مورد ثبات ثبت شد.':'');
}
function path(years,series,peer){
 const vs=series.vs,values=(peer&&peer.unit===series.unit?[...vs,...peer.vs]:vs).filter(valid);
 const max=Math.max(...values),min=Math.min(...values);
 const span=max-min||Math.abs(min)*.1||1;
 const rank=series.unit==='رتبه',top=rank?max:max<=0?Math.min(0,max+span*.1):max+span*.1,bottom=rank?min:min>=0?Math.max(0,min-span*.1):min-span*.1;
 const xx=i=>120+515*(years[i]-years[0])/(years.at(-1)-years[0]);
 const yy=v=>top===bottom?99:15+169*(rank?v-bottom:top-v)/(top-bottom);
 const digits=Math.min(14,Math.max(0,Math.ceil(-Math.log10(span/6))+1));
 const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:digits});
 let s='<svg viewBox="0 0 660 220" role="img" aria-label="'+x(series.label+'، '+series.unit)+'">';
 const ticks=rank?Math.min(4,top-bottom):4;for(let i=0;i<=ticks;i++){
  const raw=bottom+(top-bottom)*i/(ticks||1),v=rank?Math.round(raw):raw,y=yy(v);
  const label=fmt.format(Math.abs(v)<.5*10**(-digits)?0:v);
  s+='<path stroke="#b7cacc" d="M110 '+y+'H643"/><text x="104" y="'+(y+5)+'" text-anchor="end"'+(label.length>12?' textLength="98" lengthAdjust="spacingAndGlyphs"':'')+'>'+label+'</text>';
 }
 if(bottom<0&&top>0)s+='<path stroke="#415972" d="M110 '+yy(0)+'H643"/>';
 let last=-100;
 vs.forEach((v,i)=>{
  const a=xx(i),end=i===vs.length-1;
  if(end||a-last>=46&&635-a>=46){
   s+='<text x="'+a+'" y="208" text-anchor="middle">'+yr(years[i])+'</text>';last=a;
  }
  if(!valid(v))return;
  const b=yy(v);
  if(i&&valid(vs[i-1])&&years[i]-years[i-1]===1)s+='<path stroke="#00645e" stroke-width="2.8" d="M'+xx(i-1)+' '+yy(vs[i-1])+'L'+a+' '+b+'"/>';
  s+='<circle cx="'+a+'" cy="'+b+'" r="4.3" fill="#00645e"/>';
 });
 return '<figure>'+sm(x(series.label)+' • '+x(series.unit)) +s+'</svg></figure>';
}
// Each mark is accompanied by its value. Positive and negative bars extend in opposite directions.
// Distinguish percentages of a common base from growth and percentage points.
function shareRow(row){
 return row.unit==='درصد'&&/سهم|خانوارهای دارای|برخوردار|دسترسی|نرخ پوشش/.test(row.label)
   && !/تغییر|رشد|اختلاف|فاصله/.test(row.label);
}
function barBounds(values,share=false){
 const decision=globalThis.DashkitCharts?.select({values,goal:share?'share':'comparison'});
 if(decision?.domain)return {lo:decision.domain[0],hi:decision.domain[1],rtl:true};
 return {lo:Math.min(0,...values),hi:Math.max(0,...values)};
}
function bar(v,bounds){
 if(!valid(v))return '';
 const {lo,hi}=bounds,scale=100/(hi-lo||1);
 const zero=bounds.rtl?100:-lo*scale;
 const left=bounds.rtl?Math.max(0,100-v*scale):(Math.min(0,v)-lo)*scale;
 return '<span class="re-range" aria-hidden="true"><i style="left:'+zero+'%"></i><em style="left:'+left+'%;width:'+Math.abs(v)*scale+'%;background:'+(v<0?'#994325':'#00645e')+'"></em></span>';
}
function featureChart(years,row,rows,peer){
 const {pts,unit:u}=row;
 if(pts.length>1)return path(years,row,peer);
 const idx=pts.at(-1).i;
 const same=rows.filter(q=>q.unit===u&&q.period===row.period&&valid(q.vs[idx]));
 const limit=same.some(r=>r.label.length>32)?6:8;
 const set=same.slice(0,limit);
 const bounds=barBounds(same.map(r=>r.vs[idx]),same.every(shareRow));
 return '<figure>'+sm((row.period?time(years):yr(years[idx]))+' • '+x(u)+(same.length>limit?' • '+yr(limit)+' ردیف نخست از '+yr(same.length)+' ردیف هم‌واحد':''))
 +set.map(r=>'<div class="re-pair"><span>'+x(r.label)+'</span>'+bar(r.vs[idx],bounds)+num(r.vs[idx],u)+'</div>').join('')+'</figure>';
}
function makeTable(rows,idxs,years,bounds,count){
 const titles=['ردیف و واحد',...idxs.map(i=>yr(years[i]))];
 const body=rows.map(({label,vs,index,unit,period})=>[
  '<span class="re-rowid">'+yr(index+1)+' · </span>'+x(label)+sm(x(unit)+(period&&idxs.length>1?' • کل دوره':'')),
  ...idxs.map(i=>num(vs[i],unit)+bar(vs[i],bounds.get(unit)))
 ]);
 return '<div class="re-grid" style="--re-table:'+Math.ceil(26+74*idxs.length/count)+'%;--re-first:'+(26/(26+74*idxs.length/count)*100)+'%" tabindex="0" role="region" aria-label="جدول مقادیر سالانه">'+window.ReportPages.table(titles,body)+'</div>';
}
function summary(primary,ys){
 const {pts,unit:u}=primary;
 if(!pts.length)return '';
 const a=pts[0],b=pts.at(-1),d=b.v-a.v;
 if(pts.length===1)return score([[(primary.period?'کل دوره':yr(a.y))+' • '+x(u),num(a.v,u)]]);
 const complete=a.i===0&&b.i===ys.length-1;
 const cells=[[yr(a.y)+' • '+x(u),num(a.v,u)],[yr(b.y)+' • '+x(u),num(b.v,u)]];
 if(complete)cells.push(['اختلاف • '+x(unitDiff(u)),num(d,unitDiff(u),true)]);
 return score(cells);
}
function rowText(rows,years){
 const list=rows.slice(1).filter(r=>r.pts.length);
 if(!list.length)return '';
 const visible=list.slice(0,list.some(q=>q.label.length>35)?2:3);
 const full=years.length>1&&!visible.some(q=>q.period)&&visible.some(v=>valid(v.vs[0])&&valid(v.vs.at(-1)));
 const body=visible.map(r=>[
  x(r.label)+sm(x(r.unit)),
  ...(full?[num(r.vs[0],r.unit),num(r.vs.at(-1),r.unit),valid(r.vs[0])&&valid(r.vs.at(-1))?num(r.vs.at(-1)-r.vs[0],unitDiff(r.unit),true):'—']:
   [r.period?'کل دوره':yr(r.pts.at(-1).y),num(r.pts.at(-1).v,r.unit)])
 ]);
 return '<h3>شاخص‌های همراه'+(list.length>visible.length?' • '+yr(visible.length)+' ردیف نخست دارای داده':'')+'</h3>'+
 window.ReportPages.table(full?['عنوان و واحد',yr(years[0]),yr(years.at(-1)),'اختلاف']:['عنوان و واحد','دورهٔ نتیجه','مقدار'],body)+
 (full?sm('اختلاف درصدها به واحد درصد است. خط تیره یعنی مقدار یا مقایسه در دسترس نیست.'):'');
}
function provinceMap(geo,rows,years){
 if(!geo?.features?.length)return '';
 const normalize=t=>t.replace(/[‌\s]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
 const byName=new Map(rows.map(q=>[normalize(q.label),q]));
 const places=geo.features.map(f=>({f,q:byName.get(normalize(f.properties.name))}));
 const values=places.map(p=>p.q?.vs.at(-1)).filter(valid);
 if(!values.length)return '';
 const min=Math.min(...values),max=Math.max(...values);
 const shades=['#ecf5f2','#b1dfd0','#72bdac','#26786c','#004e47'];
 const anchor=[
 [141,136],[142,71],[200,86],[79,51],[60,79],[88,134],[127,190],[214,260],
 [280,225],[321,107],[187,154],[351,284],[92,104],[122,115],[161,184],[110,150],
 [94,164],[162,209],[168,252],[116,82],[240,108],[236,183],[234,300],[176,107],
 [114,48],[167,122],[143,94],[242,69],[275,62],[315,167],[161,96]];
 const xy=([x,y])=>((x-53.7)*Math.cos(32.4*Math.PI/180)*22+215).toFixed(1)+','+((32.4-y)*22+175).toFixed(1);
 const paths=[],labels=[];
 for(const {f,q} of places){
  const g=f.geometry,code=+f.properties.code,name=f.properties.name;
  const [a,b]=anchor[code],size=[14,17,30,26,4].includes(code)?5.8:[0,1,5,13,16,19,23,24,25,27].includes(code)?6.9:8;
  const v=q?.vs.at(-1),k=max===min?2:Math.min(4,Math.floor((v-min)/(max-min)*5));
  const color=!q?'#fff':!valid(v)?'url(#re-hatch)':shades[k];
  const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
  const d=polys.flatMap(p=>p.map(ring=>'M'+ring.map(xy).join('L')+'Z')).join('');
  paths.push('<path fill="'+color+'" fill-rule="evenodd" stroke="#79918e" stroke-width=".5" d="'+d+'"/>');
  const split={3:['آذربایجان','شرقی'],4:['آذربایجان','غربی'],9:['خراسان','رضوی'],11:['سیستان و','بلوچستان'],14:['چهارمحال','و بختیاری'],17:['کهگیلویه','و بویراحمد'],28:['خراسان','شمالی'],29:['خراسان','جنوبی']};
  const lines=split[code]||[name];
  lines.forEach((s,j)=>labels.push('<text x="'+a+'" y="'+(b+size*(.32+j-(lines.length-1)/2))+'" text-anchor="middle" style="direction:rtl;font-size:'+size+'px;font-weight:650;fill:'+(!q?'#63767e':!valid(v)||k<3?'#172e42':'#fff')+'">'+x(s)+'</text>'));
 }
 const legend=(max===min?[2]:[0,1,2,3,4]).map(k=>{
  const step=(max-min)/5,range=max===min?num(min/1e6):num((min+k*step)/1e6)+' تا '+num((min+(k+1)*step)/1e6);
  return '<span><i style="background:'+shades[k]+'"></i>'+range+'</span>';
 }).join('');
 return '<h3>هزینهٔ خالص سالانهٔ هر خانوار در '+yr(years.at(-1))+'</h3>'+
 '<svg role="img" aria-label="مقایسهٔ استانی هزینهٔ خانوار" class="re-map" viewBox="29 6 372 342"><defs><pattern id="re-hatch" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#9eabad" stroke-width="1"/></pattern></defs>'+paths.join('')+labels.join('')+'</svg>'+
 sm('راهنما به میلیون تومان • سفید، خارج از انتخاب • هاشور، بدون مقدار قابل گزارش')+
 '<div class="re-key">'+legend+'</div>'+sm('رقم هر استان در پیوست آماری آمده است. مرز استان‌ها © مشارکت‌کنندگان OpenStreetMap، مجوز ODbL 1.0');
}
// Pair adjacent basket rows in the existing order from report_compare.
// The ranking is by |change in basket 1|, not by whether signs differ.
function pairHighlights(rows,years){
 const top=[];
 for(let i=2;i+1<rows.length&&top.length<4;i+=2){
  const a=rows[i],b=rows[i+1];
  if(!a.period||!b.period||a.unit!==b.unit||!a.label.endsWith('، تغییر اول')||
     b.label!==a.label.replace(/اول$/,'دوم')||![a,b].every(q=>valid(q.vs.at(-1))))break;
  top.push(a,b);
 }
 if(!top.length)return null;
 const cell=q=>num(q.vs.at(-1),q.unit,true);
 const unit=x(top[0].unit);
 const table=window.ReportPages.table(['استان و دهک','تغییر سبد اول','تغییر سبد دوم'],
  top.flatMap((a,i)=>i%2?[]:[[x(a.label.replace(/، تغییر اول$/,'')),cell(a),cell(top[i+1])]]));
 const caution=top.some(a=>a.label.includes('نمونهٔ کوچک'))?
   sm('در ردیف‌های کم‌نمونه، شمار خانوارها یا گزارش‌دهندگان دست‌کم یک قلم در یکی از دو سال کمتر از ۳۰ است. تغییرها را با احتیاط بخوانید.','warning'):'';
 const title='<h3>بیشترین تغییر سبد اول، بدون توجه به جهت تغییر</h3>';
 const basis=sm('اختلاف مقدار تأمین سالانه در '+yr(years.at(-1))+' نسبت به '+yr(years[0])+' • '+unit);
 const values=top.map(q=>q.vs.at(-1));
 const bounds={lo:Math.min(0,...values),hi:Math.max(0,...values)};
 const chart='<figure>'+top.map(a=>'<div class="re-pair"><span>'+x(a.label.replace('، تغییر اول','، سبد اول').replace('، تغییر دوم','، سبد دوم'))+
  '</span>'+bar(a.vs.at(-1),bounds)+cell(a)+'</div>').join('')+'</figure>';
 return {summary:title+basis+table+caution,figure:title+basis+chart+caution+
  sm('مقیاس همهٔ میله‌ها یکسان است. عدد منفی کاهش و عدد مثبت افزایش مقدار تأمین را نشان می‌دهد.')};
}
function pairTables(rows,bounds,years){
 if(rows.length<4||rows.length%2!==0)return [];
 const pairs=[];
 for(let i=2;i<rows.length;i+=2){
  const a=rows[i],b=rows[i+1];
  if(!a.period||!b.period||a.unit!==b.unit||!a.label.endsWith('، تغییر اول')||b.label!==a.label.replace(/اول$/,'دوم'))return [];
  const label=a.label.replace(/، تغییر اول$/,'');
  const cell=r=>num(r.vs.at(-1),r.unit,true)+bar(r.vs.at(-1),bounds.get(r.unit));
  pairs.push([x(label),cell(a),cell(b)]);
 }
 return pack(pairs,15,a=>a[0].length>33?1.45:1).map(group=>{
  const i=pairs.indexOf(group[0]);
  return sm('تغییر سبدها در '+time(years)+' • '+x(rows[2].unit)+' • رتبه‌های '+yr(i+1)+' تا '+yr(i+group.length))+
   '<div class="re-grid re-double">'+window.ReportPages.table(['استان و دهک','تغییر سبد اول','تغییر سبد دوم'],group)+'</div>';
 });
}
function rankTable(list,detail){
 const pct=v=>'<bdi dir="ltr">'+number(v)+'٪</bdi>';
 const rows=list.map(d=>[yr(d.year),...[0,1,2].map(i=>{
   const e=d.entries[i];
   return e?x(e.label)+'<strong>'+pct(e.share)+'</strong>'+
    (detail?'<small>کد '+yr(x(e.code.slice(1).padStart(6,'0')))+'</small>':''):'—';
 }),valid(d.total)?pct(d.total):'—']);
 const ties=list.flatMap(d=>d.ties.map(t=>sm(yr(d.year)+'، '+x(t))));
 return '<div class="rank-table">'+window.ReportPages.table(['سال','رتبهٔ اول','رتبهٔ دوم','رتبهٔ سوم','جمع سهم‌ها'],rows)+'</div>'+ties.join('');
}
function rankChange(list,detail){
 const a=list[0],b=list.at(-1);
 if(a===b||!valid(a.total)||!valid(b.total))return '';
 const label=detail?'قلم':'گروه',codes=new Set(a.entries.map(e=>e.code));
 const newcomers=b.entries.filter(e=>!codes.has(e.code));
 const compare='در مقایسهٔ سال‌های '+yr(a.year)+' و '+yr(b.year)+'، ';
 if(newcomers.length){
   const names=es=>es.map(e=>'«'+x(e.label)+'»').join(' و ');
   return p(compare+names(newcomers)+' به جای '+names(a.entries.filter(e=>!b.entries.some(k=>k.code===e.code)))+
    ' در سه رتبهٔ نخست قرار گرفت'+(newcomers.length>1?'ند':'')+'.');
 }
 const biggest=b.entries.map(e=>({...e,d:e.share-a.entries.find(k=>k.code===e.code).share})).sort((l,r)=>Math.abs(r.d)-Math.abs(l.d))[0];
 return p(compare+'هر سه '+label+' یکسان بودند.'+(Math.abs(biggest.d)<.001?'':
   ' بیشترین تغییر سهم مربوط به «'+x(biggest.label)+'» بود. سهم آن '+num(Math.abs(biggest.d))+' واحد درصد '+(biggest.d>0?'افزایش':'کاهش')+' یافت.'));
}
function rankChart(list,detail){
 const last=list.filter(d=>valid(d.total)).at(-1);
 const scale=barBounds(last.entries.map(e=>e.share),true);
 const bars=last.entries.map(e=>'<div class="re-pair"><span>'+x(e.label)+'</span>'+
   bar(e.share,scale)+'<bdi dir="ltr">'+number(e.share)+'٪</bdi></div>').join('');
 return '<h3>سهم هر '+(detail?'قلم':'گروه')+' از کل هزینهٔ خالص در سال '+yr(last.year)+'</h3>'+
   '<figure>'+bars+'</figure>'+sm('میله‌ها از صفر آغاز می‌شوند. جمع سه سهم در سال '+yr(last.year)+' برابر '+num(last.total)+' درصد بود.');
}
function render(r,data,opt){
 const ranks=data.rankings,detail=r.id===32;
 if(ranks)data={...data,insight:''};
 const years=opt.years,rows=series(data,years),primary=rows[0],focus=rows.find(q=>q.pts.length);
 if(endOnly.has(r.id)&&years.length>1)for(const row of rows){
  row.period=row.pts.length===1&&row.pts[0].y===years.at(-1)&&
   (r.id===2?row.index<2:[102,105,133].includes(r.id)?row.index===0:r.id===113?row.index%2===0:true);
 }
 const warnings=[...new Set((data.warnings||[]).filter(Boolean).map(s=>String(s).trim()).filter(Boolean))];
 if(!focus)throw Error('برای «'+r.title+'» در دامنهٔ انتخابی هیچ مقدار قابل گزارشی وجود ندارد. '+warnings.slice(0,2).join(' '));
 const price=r.id===26?'یارانه به قیمت جاری و قیمت ثابت '+yr(opt.price):([3,112].includes(r.id)||rows.some(q=>q.unit.includes('تومان')))&&![7,71,72,73,74,131,134].includes(r.id)?
   opt.price?'مبالغ به قیمت ثابت '+yr(opt.price):'مبالغ به قیمت جاری':'';
 const scope=[fromForm(opt.scope),price].filter(Boolean).join(' • ');
 const basket=[opt.basket2?'سبد اول، ':'',fromForm(opt.basket),opt.basket2?' • سبد دوم، '+fromForm(opt.basket2):''].join('');
 const title=x(r.id===141?'تورم سالانهٔ گروه منتخب در کشور، شهر و روستا':r.title),when=time(years),bodies=[];
 const warn=warnings.length?sm(warnings.length===1&&warnings[0].length<=175?x(warnings[0]):
  'این گزارش '+num(warnings.length)+' هشدار دارد. پیش از مقایسه، پیوست محدودیت‌ها را ببینید.','warning'):'';
 const extraWarn=warnings.length>1||warnings.some(w=>w.length>175);
 const noteLong=(data.note?.length||0)>400,insightLong=(data.insight?.length||0)>300;
 const append=scope=>sm(scope);
 const source=[71,72,73,74,141].includes(r.id)?'شاخص قیمت مصرف‌کننده • مرکز آمار ایران':
  r.source&&!r.source.includes('[')?r.source:'طرح هزینه و درآمد خانوار • مرکز آمار ایران';
 const pathInfo=pathText(primary),shortBasket=basket.length<=155?basket:'کدهای سبد، '+x(yr(opt.items?.join('، ')||''))+(opt.items2?' • کدهای سبد دوم، '+x(yr(opt.items2.join('، '))):'')+' • نام کامل در صفحهٔ نخست';
 const missing=primary.vs.map((v,i)=>valid(v)?'':yr(years[i])).filter(Boolean);
 const availability=missing.length&&primary.pts.length&&!primary.period?sm('سال‌های بدون رقم معتبر برای «'+x(primary.label)+'» عبارت‌اند از '+missing.join('، ')+'.','warning'):'';
 const text=narrative(primary,years);
 const highlights=r.id===104?pairHighlights(rows,years):null;
 const lead=primary.pts.length?(r.id===141?'نرخ تغییر میانگین سالانهٔ شاخص قیمت گروه منتخب را در کشور، شهر و روستا مقایسه می‌کنیم.':x(r.lead)):'برای شاخص اصلی دادهٔ کافی نداریم. فقط شاخص‌های همراه قابل بررسی هستند.';
 bodies.push(head('جمع‌بندی مدیریتی  /  '+when,title)+append(scope)+sm(basket)+
   '<p class="intro">'+lead+'</p>'+warn+
   '<h3>'+x(primary.label)+'</h3>'+summary(primary,years)+
   p(highlights?(primary.vs.at(-1)===0?'در هیچ‌یک از '+num(rows[1].vs.at(-1))+' ترکیب قابل مقایسهٔ استان و دهک، دو سبد در جهت مخالف تغییر نکردند.':
    'در '+num(primary.vs.at(-1))+' مورد از '+num(rows[1].vs.at(-1))+' ترکیب قابل مقایسهٔ استان و دهک، مقدار تأمین یک سبد بیشتر و سبد دیگر کمتر شد. این مقایسه به‌تنهایی جایگزینی دو سبد را نشان نمی‌دهد.'):text)+availability+
   (ranks?rankTable([ranks.filter(d=>valid(d.total)).at(-1)],detail):
    data.insight&&!insightLong?note('نتیجهٔ محاسبه',x(data.insight)):
   data.note&&!noteLong?note('مبنای محاسبه',x(data.note)):section('راهنمای تفسیر',x(r.reading)))+
   (ranks?sm('درصدها سهم از کل هزینهٔ خالص همان سال‌اند. '+(detail?'ارزش اجاری مسکن شخصی برآوردی است و پرداخت نقدی خانوار نیست.':'مسکن، آب و انرژی در این طبقه‌بندی یک گروه‌اند.'))+rankChange(ranks,detail):
    highlights?highlights.summary:basket.length>260?sm('مقادیر همراه را در پیوست آماری ببینید.'):rowText(rows,years)));
 if(ranks&&ranks.length>1){
   const batches=Math.ceil(ranks.length/(detail?6:7)),size=Math.ceil(ranks.length/batches);
   for(let start=0;start<ranks.length;start+=size){
     const set=ranks.slice(start,start+size);
     bodies.push(head('رتبه‌بندی سالانه  /  '+time(set.map(d=>d.year)),title)+append(scope)+
       p('سهم هر '+(detail?'قلم':'گروه')+' از کل هزینهٔ خالص همان سال محاسبه شده است. رتبه‌ها هر سال از نو تعیین می‌شوند.')+
       rankTable(set,detail)+sm('جمع سهم‌ها پیش از گرد کردن محاسبه شده است. خط تیره یعنی دادهٔ کافی برای رتبه‌بندی در دسترس نیست.'));
   }
 }
 bodies.push(head('تحلیل تفصیلی  /  '+when,title)+append(scope)+
   (highlights?sm(shortBasket)+highlights.figure:'')+
   (pathInfo?section('مسیر شاخص اصلی',pathInfo):'')+
   section('برداشت از مقایسه',r.id===99?'سهم بالاتر از مخارج می‌تواند با تعداد بیشتر خانوارهای یک گروه همراه باشد. سهم از مبلغ کل را کنار سهم از تعداد خانوارها بخوانید.':x(r.analysis))+
   (data.note&&!noteLong&&!data.insight&&!ranks?section('نکتهٔ تحلیلی',x(r.reading)):
   section('روش محاسبه',noteLong?'شرح کامل محاسبه در پیوست روش آمده است.':x(data.note||r.method)))+
   section('حدود تفسیر',x(r.limit))+note('بررسی پیشنهادی',x(r.follow_up))+
   sm(x(r.test)));
 const picture=r.id===104&&rows[2]?.period?rows[2]:[102,105].includes(r.id)&&rows[1]?.pts.length>1?rows[1]:focus;const complete=picture.pts.length===years.length;
 const compared=picture.pts.length>1;
 const peer=rows.find(q=>q!==picture&&q.pts.length>1&&q.unit===picture.unit)||rows.find(q=>q!==picture&&q.pts.length>1);
 const chartTitle=compared?'مقادیر سالانهٔ '+x(picture.label):picture.period?'نتیجهٔ محاسبه برای کل دوره':'مقادیر ثبت‌شده در '+yr(picture.pts[0].y);
 const chartDescription=compared?
  (complete&&years.every((y,i)=>!i||y===years[i-1]+1)?'نقاط، مقادیر مشاهده‌شده در سال‌های متوالی هستند.':'هر نقطه یک مشاهدهٔ معتبر است. بین سال‌های ناپیوسته خطی رسم نشده است.'):
  'میله‌ها از صفر آغاز می‌شوند. مقدار هر ردیف در پیوست آماری آمده است.';
 const first=focus.pts[0],last=focus.pts.at(-1);
 const growth=compared&&picture===focus&&first.i===0&&last.i===years.length-1&&first.v>0&&last.v>=0&&
   /تومان|کیلوگرم/.test(focus.unit)&&!fiscalDifference(focus.label)&&r.id!==7?
   'تغییر نسبی «'+x(focus.label)+'» از '+yr(first.y)+' تا '+yr(last.y)+' برابر '+num(100*(last.v-first.v)/first.v,'',true)+' درصد بود.':'';
 bodies.push(head('پیوست تصویری  /  '+when,chartTitle)+append(scope)+sm(shortBasket)+
   (focus!==primary?sm('نمودار به نخستین ردیف مکمل دارای داده مربوط است.','warning'):'')+
   (ranks&&!compared?'':featureChart(years,picture,rows,peer)+sm(picture.unit==='رتبه'?'رتبهٔ اول بالای محور است. کاهش شمارهٔ رتبه به معنای صعود است.':chartDescription))+
   section('مقایسه با سال آغاز',growth)+
   (ranks?rankChart(ranks,detail):compared&&peer?
    '<h3>سنجهٔ همراه</h3>'+path(years,peer,picture):
    section('روش خواندن پیوست آماری','برای هر ردیف، مقدار و واحد را کنار هم بخوانید. میله‌های جدول فقط برای ردیف‌های دارای واحد و دورهٔ همسان قابل مقایسه‌اند.'))+warn);
 const notes=[];
 if(insightLong)notes.push(String(data.insight));
 if(noteLong)notes.push(String(data.note));
 if(extraWarn)notes.push(...warnings);
 if(notes.length){
  const blocks=notes.flatMap(s=>s.match(/[\s\S]{1,360}(?:\s|$)|[\s\S]{1,360}/gu)||[]);
  for(const set of pack(blocks,22,s=>Math.ceil(s.length/63)+.7)){
   bodies.push(head('پیوست روش و محدودیت‌ها  /  '+when,title)+append(scope)+set.map(s=>p(x(s))).join(''));
  }
 }
 if(r.id===83&&opt.geo){
  const map=provinceMap(opt.geo,rows,years);
  if(map)bodies.push(head('پیوست جغرافیایی  /  '+when,title)+append(scope)+map+warn);
 }
 const bounds=new Map();
 for(const {unit,vs} of rows){
  const b=bounds.get(unit)||{lo:0,hi:0};
  for(const v of vs)if(valid(v)){b.lo=Math.min(b.lo,v);b.hi=Math.max(b.hi,v)}
  bounds.set(unit,b);
 }
 for(const [unit,b] of bounds){
  if(unit==='درصد'&&rows.filter(r=>r.unit===unit).every(shareRow)){
   bounds.set(unit,barBounds([b.lo,b.hi],true));
  }
 }
 const digits=Math.max(...rows.map(q=>Math.max(1,...q.pts.map(({v})=>number(v,q.unit).length))));
 const cols=years.map((_,i)=>i).filter(i=>rows.some(q=>valid(q.vs[i])));
 const omitted=years.filter((_,i)=>!cols.includes(i));
 const maxCount=Math.max(1,Math.min(7,Math.floor(467/(digits*7.5+14))));
 const count=Math.ceil(cols.length/Math.ceil(cols.length/maxCount));
 // The named ranking tables already contain every annual value and total.
 const groups=ranks?[]:pack(cols,count,()=>1);
 const allPeriod=rows.every(q=>q.period||!q.pts.length);
 const hasPeriod=rows.some(q=>q.period);
 const pairs=r.id===104?pairTables(rows,bounds,years):[];
 const parts=pack(pairs.length?rows.slice(0,2):rows,14,q=>1+.47*(Math.ceil(q.label.length/18)-1)+.46*Math.floor((q.unit.length+(q.period?10:0))/18));
 for(const set of parts)for(const indices of groups){
  const lo=set[0].index+1,hi=set.at(-1).index+1;
  const pageYears=indices.map(k=>years[k]);
  bodies.push(head('پیوست آماری  /  '+time(allPeriod?years:pageYears)+'  •  '+(lo===hi?'ردیف '+yr(lo):'ردیف‌های '+yr(lo)+' تا '+yr(hi))+' از '+yr(rows.length),title)+
   append(scope)+sm(shortBasket)+(hasPeriod?sm('نتایج کل دورهٔ '+when+' در ستون سال پایان درج شده‌اند.'):
    omitted.length?sm('سال‌های بدون رقم قابل گزارش در تمام ردیف‌ها عبارت‌اند از '+omitted.map(yr).join('، ')+'.'):'')+makeTable(set,indices,years,bounds,count)+
   sm('میله‌های هر واحد در تمام صفحه‌ها مقیاس مشترک دارند. راستِ صفر مثبت و چپِ آن منفی است. خط تیره یعنی مقدار قابل گزارش نیست. ارقام پس از محاسبه گرد شده‌اند.')+
   (warnings.length?sm(extraWarn?'هشدارهای این ارقام در پیوست روش و محدودیت‌ها آمده‌اند.':'هشدار این ارقام را در صفحهٔ نخست ببینید.','warning'):''));
 }
 for(const pair of pairs)bodies.push(head('پیوست مقایسهٔ سبدها  /  '+when,title)+append(scope)+sm(shortBasket)+pair+
   sm('ترتیب بر اساس قدر مطلق تغییر سبد اول است. میله‌های دو سبد در همهٔ صفحه‌ها مقیاس مشترک دارند. نتایج نمونه‌های کوچک را با احتیاط بخوانید.'));
 return bodies.map((content,i)=>'<article class="sheet re-sheet"><div class="ruler"><b>بودجهٔ خانوار ایران</b><span>گزارش مدیریتی　/　'+yr(r.id)+'　/　'+x(r.id===141?'شاخص قیمت مصرف‌کننده':r.family)+'</span></div><div class="content">'+content+'</div><div class="foot"><span>'+x(source)+'</span><strong>'+yr(i+1)+' از '+yr(bodies.length)+'</strong></div></article>').join('');
}
function fiscalDifference(label){
 return /شکاف|افت|کاهش|تغییر|اختلاف|افزایش|کسری|فاصله|خالص تغییر/.test(label);
}
return render;
})();
