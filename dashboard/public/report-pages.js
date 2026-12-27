window.ReportPages = (() => {
'use strict';
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const valid=Number.isFinite;
const fa=(x,d=2)=>valid(x)?(Math.abs(x)<0.5*10**(-d)?0:x).toLocaleString('fa-IR',{maximumFractionDigits:d}):'—';
const year=x=>String(x).replace(/\d/g,c=>'۰۱۲۳۴۵۶۷۸۹'[c]);
const num=(v,d=2)=>'<bdi dir="ltr">'+fa(v,d)+'</bdi>';
const p=s=>'<p>'+s+'</p>';
const head=(k,t)=>'<div class="kicker">'+k+'</div><h2>'+t+'</h2>';
const block=(title,...body)=>'<h3>'+title+'</h3>'+body.filter(Boolean).map(p).join('');
const note=(title,s)=>'<div class="note"><b>'+title+'</b>'+p(s)+'</div>';
const table=(heads,rows)=>'<table><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+r[0]+'</th>'+r.slice(1).map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const names=['درآمد','هزینهٔ خالص','سهم از هزینه','مقدار تأمین','مبلغ سبد','ارزش هر کیلوگرم'];
const units=['تومان','تومان','درصد','کیلوگرم','تومان','تومان'];
const precision=i=>i===3?3:i===2?3:0;
const rate=(a,b)=>a>0&&valid(b)?100*(b-a)/a:null;
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const change=(v,u,d=2)=>{
  if(!valid(v))return 'قابل محاسبه نیست';
  if(!v)return 'بدون تغییر';
  return (Math.abs(v)<0.5*10**(-d)?'کمتر از '+num(10**(-d),d):num(Math.abs(v),d))+' '+u+(v>0?' افزایش':' کاهش');
};
const growth=(a,b,i)=>i===2?change(b-a,'واحد درصد'):a>0&&b>=0?change(rate(a,b),'درصد'):change(b-a,units[i],precision(i));
const join=xs=>xs.length<2?xs.join(''):xs.slice(0,-1).join('، ')+' و '+xs.at(-1);
function pages(r,content,guide=false){
 return content.map((body,i)=>'<article class="sheet"><div class="ruler"><b>بودجهٔ خانوار ایران</b><span>'+(guide?'راهنمای تحلیل و چاپ':'گزارش مدیریتی')+'　/　'+year(r.id)+'　/　'+r.family+'</span></div><div class="content">'+body+'</div><div class="foot"><span>'+(guide?'راهنمای تدوین گزارش • فاقد نتیجهٔ آماری': 'طرح هزینه و درآمد خانوار و شاخص قیمت مصرف‌کننده • مرکز آمار ایران')+'</span><strong>'+year(i+1)+' از '+year(content.length)+'</strong></div></article>').join('');
}
function guide(r,modes){
 const [first,second,read]=r.visual;
 const labels=r.direction_basis.startsWith('علامت تغییر')?['مثبت','منفی','صفر']:
  r.id===84?['افزایش شمارهٔ رتبه','کاهش شمارهٔ رتبه','رتبهٔ برابر']:
  r.id===95?['استانی بالاتر','استانی پایین‌تر','برآورد برابر']:
  r.direction_basis.startsWith('مقایسهٔ دو برآورد')?['بالاتر از مرجع','پایین‌تر از مرجع','برابر با مرجع']:
  ['افزایش','کاهش','بدون تغییر'];
 const dirs=['up','down','flat'].map((k,i)=>[r.invalid_directions?.includes(k)?'خطای محاسبه':labels[i],r[k]]);
 const result=[
  head('پرسش تصمیم‌گیری',r.title)+'<p class="intro">'+r.question+'</p>'+
  note('دامنهٔ پاسخ',r.lead+' سنجهٔ اصلی «'+r.focus+'» است.')+
  block('این شاخص چه چیزی را روشن می‌کند؟',r.reading,r.analysis)+
  block('روش سنجش',r.method)+block('مرز تفسیر',r.limit)+
  '<small>'+(r.source.includes('[')?'برای محاسبه، منبع تکمیلی و دورهٔ پوشش آن باید مشخص باشد.':r.source)+' '+r.condition.replace(/\.$/,'')+'.</small>',
  head('تفسیر مشروط  /  '+r.title,'نتیجه را چگونه بخوانیم؟')+
  p('مبنای انتخاب متن، «'+r.direction_basis+'» است. از میان حالت‌های زیر فقط عبارت سازگار با نتیجهٔ محاسبه وارد گزارش می‌شود.')+
  table(['وضعیت سنجه','تفسیر متناسب با نتیجه'],dirs)+
  block('آزمون حساسیت',r.test)+note('پرسش بعدی',r.follow_up)+
  block('اگر شواهد کافی نباشد',r.unavailable,'دلیل را کنار همان مقطع بنویسید. در مقایسهٔ ناقص، عدد مجاز هر مقطع را جداگانه بیاورید و از بیان جهت تغییر خودداری کنید.'),
  head('پیوست تصویری  /  '+r.title,'طرح نمایش در نسخهٔ چاپی')+
  note('شکل اصلی',first)+block('نمای مکمل',second)+block('راهنمای خواندن شکل',read)+
  block('اطلاعات لازم زیر شکل','دامنه، دوره، واحد، مبنای مقایسه و منبع را در همان صفحه بنویسید. در گزارش پولی، سال قیمت را هم بیاورید. برچسب مستقیم و تفاوت شکل یا نوع خط باید در چاپ سیاه‌وسفید خوانا بماند.')+
  table(['وضعیت داده','قاعدهٔ ارائه'],[0,6,76,79].map(i=>modes[i]))
 ];
 return pages(r,result,true);
}
// The horizontal axis always runs from the earliest year at left to latest at right.
function plot(years,lines,unit){
 const vals=lines.flatMap(l=>l.values).filter(valid);
 if(!vals.length)return '';
 const high=Math.max(...vals),low=Math.min(...vals);
 const span=high-low||Math.abs(high)*0.1||1;
 const policy=globalThis.DashkitCharts?.select({goal:'trend',periods:years,values:vals,unit,share:unit.startsWith('درصد از ')});
 const [bottom,top]=policy?.domain||[low-span*.12,high+span*.12];
 const x=i=>years.length===1?372:108+523*i/(years.length-1);
 const y=v=>22+158*(top-v)/(top-bottom);
 const t=(a,b,s,align='middle')=>'<text x="'+a+'" y="'+b+'" text-anchor="'+align+'">'+s+'</text>';
 let svg='<svg role="img" aria-label="'+esc(unit)+'" viewBox="0 0 660 220">';
 for(let j=0;j<=4;j++){
  const v=bottom+(top-bottom)*j/4;
  svg+='<path d="M99 '+y(v)+'H642" stroke="#c6d3d9"/>'+t(92,y(v)+5,fa(v,span<.1?4:span<100?2:0),'end');
 }
 years.forEach((v,i)=>{if(years.length<13||i%2===0||i===years.length-1)svg+=t(x(i),205,year(v))});
 lines.forEach(({values},j)=>{
  const color=j?'#974016':'#00645e';
  values.forEach((v,i)=>{
   if(!valid(v))return;
   if(i&&valid(values[i-1]))svg+='<path d="M'+x(i-1)+' '+y(values[i-1])+' L'+x(i)+' '+y(v)+'" stroke="'+color+'" stroke-width="2.6" '+(j?'stroke-dasharray="6 4"':'')+'/>';
   svg+=j?'<rect x="'+(x(i)-4)+'" y="'+(y(v)-4)+'" width="8" height="8" fill="white" stroke="'+color+'" stroke-width="2"/>':'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="4" fill="'+color+'"/>';
  });
 });
 return '<figure><small>'+unit+'　 •  '+lines.map((l,j)=>l.name+(j?' (خط‌چین، مربع)':' (پیوسته، دایره)')).join('　')+'</small>'+svg+'</svg></figure>';
}
function bars(rows,suffix='٪',digits=2){
 const max=Math.max(...rows.map(o=>Math.abs(o.diff)),.001);
 const h=rows.length*32+15;
 let s='<svg viewBox="0 0 660 '+h+'" role="img" aria-label="تغییر درصدی استان‌ها"><path d="M281 3V'+(h-5)+'" stroke="#364b60"/>';
 rows.forEach(({label,diff},i)=>{
  const w=Math.abs(diff)*172/max, y=8+32*i, left=diff<0;
  s+='<rect x="'+(left?281-w:281)+'" y="'+y+'" width="'+w+'" height="16" fill="'+(left?'#994325':'#00645e')+'"/><text x="650" y="'+(y+13)+'" text-anchor="end">'+esc(label)+'</text><text x="'+(left?273-w:289+w)+'" y="'+(y+13)+'" text-anchor="'+(left?'end':'start')+'">'+(diff>0?'+':'')+fa(diff,digits)+suffix+'</text>';
 });
 return s+'</svg>';
}
function live(r,data,opt){
 const {metric:m,unit,basis,series,country,provs,cpi}=data;
 const pts=series.points, yrs=pts.map(p=>p.year),start=yrs[0],end=yrs.at(-1),n=yrs.length;
 const {id}=r;
 const xs=pts.map(p=>p.values[m]),ref=country.points.map(p=>p.values[m]);
 const A=pts[0].values,B=pts.at(-1).values;
 const a=A[m],b=B[m],d=precision(m),numM=x=>num(x,d);
 const income=m===0, national=!opt.provinces.length||opt.provinces.length===31;
 const den=basis==='person'?'هر نفر':'هر خانوار';
 const base=m===5?'':' برای '+den;
 const target=names[m]+base;
 const when=year(start)+' تا '+year(end);
 const warning=p=>(p.note||'').replace('این انتخاب مقدار قابل مقایسه به کیلوگرم ندارد.','').replace('مخرج درآمد فقط خانوارهای دارای درآمد ثبت‌شده است.','').trim();
 const notes=[...new Set(pts.map(warning).filter(Boolean))];
 function stop(s){throw new Error(s+' '+notes.join(' '))}
 if(n<2)stop('برای این نسخهٔ مقایسه‌ای دست‌کم دو سال انتخاب کنید.');
 if(!income&&end===1404&&!valid(b))throw new Error('برای سال ۱۴۰۴ فقط دادهٔ خلاصه داریم. برای گزارش اقلام، سال پایان را تا ۱۴۰۳ انتخاب کنید.');
 if(!valid(a)||!valid(b))stop('در یکی از دو سال آغاز یا پایان، شاخص اصلی قابل گزارش نیست. بازه را تغییر دهید.');
 const full=xs.every(valid);
 if(!full&&[76,78,79,80].includes(id))stop('این تحلیل به سال‌های پیوسته با مقدار معتبر نیاز دارد.');
 const six=[66,67,68,69,70,106].includes(id);
 if(six&&[A,B].some(row=>![3,4,5].every(i=>valid(row[i]))))stop('مقایسه به مقدار، مبلغ و ارزش واحد معتبر در هر دو سال نیاز دارد.');
 if(id===106&&[A,B].some(row=>!row.every(valid)))stop('برای تحلیل هم‌زمان هر شش شاخص باید در دو سال قابل سنجش باشند.');
 if(income&&(!valid(A[1])||!valid(B[1])))stop('هزینهٔ خالص برای این مقایسه در دسترس نیست.');
 const diff=xs.slice(1).map((v,i)=>valid(v)&&valid(xs[i])?v-xs[i]:null);
 const rates=xs.slice(1).map((v,i)=>rate(xs[i],v));
 const edge=growth(a,b,m);
 const toAnnual=()=>n>=6&&xs.slice(0,3).every(valid)&&xs.slice(-3).every(valid);
 const smooth=toAnnual()?[avg(xs.slice(0,3)),avg(xs.slice(-3))]:null;
 if(id===138&&!smooth)stop('برای دو میانگین مستقل، سه سال آغاز و سه سال پایان باید کامل باشند. حداقل شش سال انتخاب کنید.');
 const local=opt.region, basket=opt.basket;
 const multiple=id===106&&opt.items.length>1;
 const intro=target+' در '+local+' از '+numM(a)+' '+unit+' در سال '+year(start)+' به '+numM(b)+' '+unit+' در سال '+year(end)+' رسید. '+(b===a?'مقدار دو سال برابر بود.':'این رقم در سال پایانی '+(Math.abs(b-a)<.5*10**(-d)?'کمتر از '+num(10**(-d),d):numM(Math.abs(b-a)))+' '+unit+(b>a?' بیشتر':' کمتر')+' از سال آغاز بود.');
 const yOf=x=>join(yrs.filter((_,i)=>xs[i]===x).map(year));
 const lo=Math.min(...xs.filter(valid)),hi=Math.max(...xs.filter(valid));
 const recovery=()=>{
  const drop=diff.findIndex(x=>x<0);
  if(drop<0)return 'در این بازه افت سالانه‌ای ثبت نشد که بتوان زمان بازگشت از آن را سنجید.';
  const i=xs.findIndex((v,i)=>i>drop&&v>=xs[drop]);
  return 'پیش از نخستین افت، سطح شاخص در '+year(yrs[drop])+' برابر '+numM(xs[drop])+' '+unit+' بود. '+(i<0?'تا پایان بازه بازگشت به این سطح مشاهده نشد.':'شاخص در '+year(yrs[i])+'، پس از '+fa(i-drop)+' سال، دوباره به این سطح رسید یا از آن گذشت.');
 };
 const streak=()=>{
  let begin=0,l=0,k=0;
  diff.forEach((v,i)=>{if(!i||Math.sign(v)!==Math.sign(diff[i-1]))begin=i;if(i-begin+1>l){k=begin;l=i-k+1;}});
  return 'طولانی‌ترین توالی با جهت یکسان، '+fa(l)+' فاصلهٔ سالانه بود. نخستین نمونه از '+year(yrs[k])+' تا '+year(yrs[k+l])+' با '+(diff[k]>0?'افزایش':diff[k]<0?'کاهش':'ثبات')+' شاخص ثبت شد.';
 };
 const sensitivity=smooth?('میانگین سال‌های '+year(start)+' تا '+year(start+2)+' برابر '+num(smooth[0],m===3?4:0)+' و میانگین سال‌های '+year(end-2)+' تا '+year(end)+' برابر '+num(smooth[1],m===3?4:0)+' '+unit+' بود. با وزن برابر برای هر سال، حاصل این مقایسه '+growth(smooth[0],smooth[1],m)+' است. '+
  (Math.sign(smooth[1]-smooth[0])!==Math.sign(b-a)?'با تغییر مبنای مقایسه، جهت نتیجه هم عوض می‌شود.':Math.abs(smooth[1]-smooth[0])<Math.abs(b-a)/2?'فاصلهٔ میانگین‌ها کمتر از نصف فاصلهٔ دو سر بازه است. برای ارزیابی تغییر پایدار، اتکا به سال اول و آخر کافی نیست.':'جهت نتیجه با این تغییر در انتخاب سال‌ها ثابت می‌ماند.')):
  'برای مقایسهٔ دو میانگین سه‌سالهٔ مستقل، شش مشاهدهٔ معتبر در ابتدا و انتهای بازه لازم است. در این انتخاب چنین مقایسه‌ای ممکن نیست.';
 const inc=diff.filter(v=>v>0).length,dec=diff.filter(v=>v<0).length,flat=diff.filter(v=>v===0).length;
 const movements=join([[inc,'افزایش'],[dec,'کاهش'],[flat,'ثبات']].filter(([k])=>k).map(([k,label])=>fa(k)+' بار '+label));
 const recent=smooth&&xs.at(-3)!==b&&Math.abs(xs.at(-3)-b)>Math.abs(smooth[1]-smooth[0])?
  ' در سه سال پایانی، شاخص از '+numM(xs.at(-3))+' در '+year(end-2)+' به '+numM(b)+' '+unit+' در '+year(end)+' رسید. میانگین سه‌ساله این حرکت اخیر را به‌تنهایی نشان نمی‌دهد.':'';
 const path=n===2?'تنها یک فاصلهٔ سالانه داریم. از این دو نقطه نمی‌توان دربارهٔ تداوم حرکت یا زمان بازگشت نتیجه گرفت.':
  (lo===hi?'در همهٔ سال‌های قابل مقایسه، سطح شاخص یکسان بود.':'کمترین مقدار در '+yOf(lo)+' با '+numM(lo)+' و بیشترین مقدار در '+yOf(hi)+' با '+numM(hi)+' '+unit+' ثبت شد.')+
  (movements?' در فاصله‌های یک‌سالهٔ معتبر، '+movements+' دیده می‌شود.':' هیچ دو سال پیاپی با مقدار معتبر در دسترس نیست.')+(inc&&dec?' بنابراین مسیر سالانه یک‌جهت نبوده است.':'');
 const parts=[(B[3]-A[3])*A[5],(B[5]-A[5])*A[3],(B[3]-A[3])*(B[5]-A[5])];
 const special=()=>{
  if(id===75){
   const f=cpi[end]/cpi[start];
   return 'شاخص عمومی قیمت‌ها در این فاصله '+change((f-1)*100,'درصد')+' داشت. '+(a>0&&b>=0?'رشد درآمد به قیمت جاری برابر '+num(rate(a,b*f))+' درصد بود. ':'به دلیل درآمد صفر یا منفی، نرخ رشد نسبی گزارش نمی‌شود. ')+'پس از تعدیل، فاصلهٔ درآمد دو سال برابر '+num(b-a,0)+' تومان است.';
  }
  if(id===76)return 'در آخرین فاصله، از '+year(end-1)+' تا '+year(end)+'، تغییر سالانه برابر '+change(diff.at(-1),unit,d)+' بود. تغییر هر سال از تفاضل آن با سال بلافاصله پیش از آن به دست آمده است.';
  if(id===77){
   if(!(a>0&&b>0))stop('نرخ مرکب به مقدار مثبت در ابتدا و انتهای دوره نیاز دارد.');
   return 'برای رسیدن از مقدار آغاز به پایان طی '+fa(end-start)+' فاصلهٔ سالانه، نرخ ثابت معادل '+num(100*((b/a)**(1/(end-start))-1))+' درصد در سال است. نرخ واقعی هر سال می‌تواند متفاوت باشد.';
  }
  if(id===78)return recovery();
  if(id===79)return streak();
  if(id===80){
   if(n<3||!rates.every(valid))stop('برای محاسبهٔ شتاب، دست‌کم دو نرخ رشد سالانهٔ پیاپی با مبنای مثبت لازم است.');
   const sd=Math.sqrt(avg(rates.map(x=>(x-avg(rates))**2)));
   return 'نرخ تغییر سالانه از '+num(rates.at(-2))+' درصد در '+year(end-1)+' به '+num(rates.at(-1))+' درصد در '+year(end)+' رسید. اختلاف دو نرخ '+change(rates.at(-1)-rates.at(-2),'واحد درصد')+' بود. انحراف معیار نرخ‌ها در کل دوره '+num(sd)+' واحد درصد است.';
  }
  if(id===138)return sensitivity+recent;
  if([68,69,70].includes(id))return 'از تغییر '+num(B[4]-A[4],0)+' تومانی مبلغ سبد، سهم تغییر مقدار '+num(parts[0],0)+'، سهم تغییر ارزش هر کیلو '+num(parts[1],0)+' و جزء مشترک '+num(parts[2],0)+' تومان است. '+r[parts[id-68]>0?'up':parts[id-68]<0?'down':'flat'];
  if(income)return 'در همین مدت، هزینهٔ خالص '+growth(A[1],B[1],1)+' داشت. در مقایسهٔ قدرت خرید، تغییر هزینه را باید در کنار درآمد خواند. مخرج این دو میانگین ممکن است متفاوت باشد.';
  return (id===106?'درآمد '+growth(A[0],B[0],0)+' و هزینهٔ خالص '+growth(A[1],B[1],1)+' داشت. ':'')+[3,4,5].filter(i=>i!==m).map(i=>valid(A[i])&&valid(B[i])?names[i]+(B[i]===A[i]?' ثابت ماند. ':' '+growth(A[i],B[i],i)+' داشت. '):'').join('')+
    (valid(A[2])&&valid(B[2])?'سهم سبد از هزینهٔ خالص از '+num(A[2],3)+' به '+num(B[2],3)+' درصد رسید. '+(A[2]===B[2]?'سهم سبد ثابت ماند.':'این سهم '+growth(A[2],B[2],2)+' یافت.'):'')+
    ([A[3],B[3],A[2],B[2]].every(valid)&&B[3]<A[3]&&B[2]>A[2]?' سبد با وجود وزن کمتر، بخش بیشتری از بودجه را به خود اختصاص داد.':'');
 };
 const provsValid=provs.filter(o=>o.points.every(t=>valid(t.values[m])));
 const usable=provsValid.filter(o=>o.points.every(t=>!t.small&&!warning(t)));
 const score=o=>rate(o.points[0].values[m],o.points[1].values[m]);
 const rows=usable.filter(o=>o.points[0].values[m]>0&&o.points[1].values[m]>=0).map(o=>({label:o.label,diff:score(o)})).sort((a,b)=>b.diff-a.diff);
 const counts=join([[1,'افزایش'],[-1,'کاهش'],[0,'ثبات']].map(([sign,label])=>[rows.filter(o=>Math.sign(o.diff)===sign).length,label]).filter(([count])=>count).map(([count,label])=>fa(count)+' استان با '+label));
 const contrast=(!national&&valid(ref[0])&&valid(ref.at(-1))?'در کل کشور با همین انتخاب دهک و محل سکونت، '+target+' از '+numM(ref[0])+' به '+numM(ref.at(-1))+' '+unit+' رسید. حاصل مقایسه در سطح کشور '+growth(ref[0],ref.at(-1),m)+' است. ':'')+
 (rows.length>1?'در میان '+fa(rows.length)+' استان قابل مقایسه، '+counts+' روبه‌رو بودند. '+(rows[0].diff>rows.at(-1).diff?'بالاترین نرخ تغییر متعلق به '+esc(rows[0].label)+' ('+num(rows[0].diff)+' درصد) و پایین‌ترین متعلق به '+esc(rows.at(-1).label)+' ('+num(rows.at(-1).diff)+' درصد) بود.':'نرخ تغییر در همهٔ این استان‌ها یکسان بود.'):'برای مقایسهٔ استانی دست‌کم دو استان با پایهٔ مثبت و اطلاعات کافی لازم است.');
 const scope=when+'  •  '+opt.scope+'  •  '+den+' در سال  •  مبالغ به قیمت ثابت '+year(opt.price);
 const warn=(!full?'در سال‌های '+join(yrs.filter((_,i)=>!valid(xs[i])).map(year))+' مقدار معتبر نداریم. ':'')+notes.join(' ')+(!national&&country.points.some(p=>p.small||warning(p))?' در مقایسه با کشور محدودیت پوشش یا نمونه وجود دارد.':'');
 const headline=names[m]+base;
 const lead=income?'درآمد ثبت‌شده و هزینهٔ خالص':basket;
 const divergence=!national&&valid(ref[0])&&valid(ref.at(-1))&&valid(rate(a,b))&&valid(rate(ref[0],ref.at(-1)))&&b>=0&&ref.at(-1)>=0?
  'نرخ تغییر در محدودهٔ منتخب '+(rate(a,b)===rate(ref[0],ref.at(-1))?'با کشور برابر بود.':num(Math.abs(rate(a,b)-rate(ref[0],ref.at(-1))))+' واحد درصد '+(rate(a,b)>rate(ref[0],ref.at(-1))?'بالاتر':'پایین‌تر')+' از نرخ کشور بود.')+
  (a<ref[0]&&b>ref.at(-1)?' مقدار منطقه که در آغاز کمتر از میانگین کشور بود، در پایان از آن فراتر رفت.':a>ref[0]&&b<ref.at(-1)?' مقدار منطقه که در آغاز بالاتر از میانگین کشور بود، در پایان به زیر آن رسید.':''):'';
 const result=[
  head('جمع‌بندی مدیریتی  /  '+when,multiple?'جایگاه سبد منتخب در بودجهٔ خانوار':r.title)+'<p class="intro">'+lead+'</p><small>'+scope+'</small>'+
  (warn?'<small class="warning">'+esc(warn)+'</small>':'')+
  '<div class="score">'+[[year(start)+' • '+unit,numM(a)],[year(end)+' • '+unit,numM(b)],['تغییر دوره',edge]].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+
  p(intro)+note(id===138?'اثر انتخاب بازه':'نتیجهٔ محاسبه',special())+block('مسیر سالانه',path)+
  block(id===138?'معنای مقایسه':'آیا نتیجه به انتخاب سال‌ها حساس است؟',id===138?r.analysis:sensitivity+recent),
  head('تحلیل تفصیلی  /  '+when,headline+' در مقایسهٔ منطقه‌ای')+p(contrast)+
  block('برداشت از نتیجه',divergence,id===138?r.reading:multiple?r.analysis.replaceAll('یک قلم','یک سبد').replaceAll('آن قلم','آن سبد').replaceAll('سهم قلم','سهم سبد'):r.analysis)+
  block('محدودیت تفسیر',r.limit,income?'میانگین درآمد فقط به خانوارهایی مربوط است که رکورد درآمد دارند. درآمد منفی در محاسبه باقی می‌ماند.':'مقدار ثبت‌شده شامل روش‌های مختلف تأمین است و در برخی رکوردها از مبلغ و قیمت برآورد می‌شود. تغییر ترکیب سبد می‌تواند ارزش متوسط هر کیلو را جابه‌جا کند.')+
  note('اولویت بررسی بعدی',r.follow_up+' '+r.test)+block('روش محاسبه',r.method)+
  '<small>وزن هر خانوار از طرح نمونه‌گیری می‌آید. '+(basis==='person'?'مخرج سرانه، جمع وزنی اعضای خانوار است.':'مخرج میانگین خانوار، جمع وزن خانوارهای معتبر است.')+' برای تبدیل مبلغ جاری به تومان ثابت، مبلغ را در نسبت شاخص ملی سال '+year(opt.price)+' به شاخص سال مشاهده ضرب کردیم. دهک‌ها بر اساس هزینهٔ خالص در سطح کشور برای شهر و روستا جداگانه تعیین می‌شوند.</small>'
 ];
 const chart=(i,arr,compare)=>plot(yrs,[{name:national?'کشور':'محدودهٔ انتخابی',values:arr},...compare],[units[i],i===5?'برای هر کیلوگرم':i===2?'از هزینهٔ خالص':base].join(' '));
 const lines=national?[]:[{name:'کشور',values:ref}];
 const second=income?1:m===3?4:3;
 const regional=rows.length>1&&!([1,67,68,69,70,75,76,79,80,138].includes(id));
 const topRows=rows.length>7?[...rows.slice(0,3),...rows.slice(-3)]:rows;
 const axes=income?[0,1]:[0,1,2,3,4,5];
 const figure2=()=>{
   const title=t=>'<h3>'+t+'</h3>';
   if(id===1)return title('درآمد و هزینهٔ خالص به قیمت ثابت')+plot(yrs,[{name:'درآمد',values:xs},{name:'هزینهٔ خالص',values:pts.map(p=>p.values[1])}],'تومان برای هر خانوار');
   if(id===75&&a>0&&b>=0){
    const f=cpi[end]/cpi[start];
    return title('درصد تغییر در کل دوره')+bars([{label:'درآمد جاری',diff:rate(a,b*f)},{label:'شاخص قیمت',diff:(f-1)*100},{label:'درآمد واقعی',diff:rate(a,b)}]);
   }
   if(id===138)return title('تغییر مقدار تأمین با دو مبنای مقایسه (کیلوگرم)')+bars([{label:'دو سر دوره',diff:b-a},{label:'میانگین‌های سه‌ساله',diff:smooth[1]-smooth[0]}],'',4);
   if([68,69,70].includes(id))return title('اجزای تغییر مبلغ به تومان ثابت')+bars(parts.map((diff,i)=>({label:['تغییر مقدار','تغییر ارزش واحد','اثر مشترک'][i],diff})),'',0)+'<small>جمع سه جزء، تغییر کل مبلغ را تشکیل می‌دهد. اعداد پس از محاسبه گرد شده‌اند.</small>';
   if(id===80)return title('نرخ تغییر مقدار نسبت به سال قبل')+plot(yrs.slice(1),[{name:'رشد سالانه',values:rates},{name:'صفر',values:rates.map(()=>0)}],'درصد');
   if(id===76||id===79){
    const max=Math.max(...diff.map(Math.abs))||1,step=614/diff.length;
    return title('تغییر سالانهٔ مقدار به کیلوگرم')+'<svg viewBox="0 0 660 182" role="img" aria-label="تغییرهای سالانه"><path d="M12 80H648" stroke="#1b3646"/>'+diff.map((v,i)=>{
     const x=22+step*(i+.5),h=Math.abs(v)*53/max,y=v>=0?80-h:80;
     return '<rect x="'+(x-12)+'" y="'+y+'" width="24" height="'+h+'" fill="'+(v>=0?'#00645e':'#994325')+'"/><text x="'+x+'" y="'+(v>=0?y-5:96+h)+'" text-anchor="middle">'+fa(v)+'</text><text x="'+x+'" y="173" text-anchor="middle">'+year(yrs[i+1])+'</text>';
    }).join('')+'</svg>';
   }
   return title(names[second])+chart(second,pts.map(p=>p.values[second]),[]);
 };
 const compareTable=table(['شاخص','واحد',year(start),year(end),'تغییر'],axes.map(i=>[names[i],units[i],num(A[i],precision(i)),num(B[i],precision(i)),valid(A[i])&&valid(B[i])?growth(A[i],B[i],i):'—']));
 result.push(head('پیوست تصویری  /  '+when,'روند '+target)+'<small>'+lead+'  •  '+scope+'</small>'+
 chart(m,xs,lines)+
 (regional?'<h3>تغییر استانی '+names[m]+' از '+year(start)+' تا '+year(end)+' (درصد)</h3>'+bars(topRows)+
 '<small>راستِ صفر افزایش و چپِ صفر کاهش را نشان می‌دهد. '+(rows.length>7?'سه نرخ بالاتر و سه نرخ پایین‌تر نمایش داده شده‌اند. ':'')+(rows.length<provs.length?'استان‌های فاقد مقایسهٔ معتبر، دارای هشدار یا مبنای نامناسب در رتبه‌بندی نیامده‌اند.':'')+'</small>':
 figure2())+
 compareTable+'<small>مقدارها سالانه‌اند. '+(income?'مخرج درآمد فقط خانوارهای دارای رکورد درآمد است.':'مخرج سهم، هزینهٔ خالص وزنی است.')+' خط تیره یعنی مقدار قابل گزارش نیست. ارقام نمایشی گرد شده‌اند.</small>');
 if(id===106){
  for(const indices of [[0,1,2],[3,4,5]]){
   result.push(head('پیوست مقایسه‌ای  /  '+when,indices.map(i=>names[i]).join('، '))+'<small>'+lead+'  •  '+scope+'</small>'+indices.map(i=>'<b>'+names[i]+'</b>'+chart(i,pts.map(p=>p.values[i]),[])).join(''));
  }
 }
 if(rows.length>7||provs.length>rows.length||n>2){
  const yearsTable=table(['سال',names[m], ...(national?[]:['کشور']),'تغییر سالانه','نرخ تغییر',names[second]],pts.map((o,i)=>[year(o.year),numM(xs[i]),...(national?[]:[numM(ref[i])]),numM(diff[i-1]),valid(rates[i-1])?'<bdi dir="ltr">'+fa(rates[i-1])+'٪</bdi>':'—',num(o.values[second],precision(second))]));
  result.push(head('پیوست آماری  /  '+when,'مقادیر سالانه و تغییر نسبت به سال قبل')+
   '<small>'+lead+'  •  '+scope+'</small>'+
   block('مبنای خواندن جدول','ستون «'+names[m]+'» و اختلاف سالانهٔ آن بر حسب '+unit+' است. ستون آخر '+names[second]+' را بر حسب '+units[second]+' نشان می‌دهد. نرخ تغییر برای سال پایهٔ غیرمثبت محاسبه نمی‌شود.')+
   yearsTable+'<small>'+(national?'':'ستون کشور همان شاخص را با فیلترهای یکسان دهک و سکونت برای کل کشور نشان می‌دهد. ')+'خط تیره به معنی نبود مقایسه یا دادهٔ قابل گزارش است.</small>'+
   (warn?'<small class="warning">'+esc(warn)+'</small>':''));
 }
 if(provs.length>7||provs.length>rows.length||(!regional&&provs.length>1)){
  for(let i=0;i<provs.length;i+=16){
    result.push(head('پیوست استانی  /  '+when,target+' به تفکیک استان')+'<small>'+lead+'  •  '+unit+'  •  '+scope+'</small>'+
     table(['استان',year(start),year(end),'تغییر','وضعیت'],provs.slice(i,i+16).map(o=>{
      const [x,y]=o.points.map(p=>p.values[m]);
      return [esc(o.label),numM(x),numM(y),valid(x)&&valid(y)?growth(x,y,m):'—',!valid(x)||!valid(y)?'دادهٔ ناکافی':o.points.some(p=>p.small)?'نمونهٔ کوچک':o.points.some(warning)?'محدودیت پوشش':'قابل مقایسه'];
     }))+'<small>استان دارای هشدار را با احتیاط بخوانید. میانگین کل مستقیماً از داده‌های وزنی همان محدوده محاسبه شده است. خط تیره جای مقدار ناموجود یا پنهان‌شده است.</small>');
  }
 }
 return pages(r,result);
}
function fit(root,forPrint=false){
 if(!forPrint&&!matchMedia('print').matches&&innerWidth<795)return;
 const sheets=[...root.querySelectorAll('.sheet')];
 for(const sheet of sheets)sheet.classList.remove('tight','compact','dense');
 for(const cls of ['tight','compact','dense']){
  const tall=sheets.filter(sheet=>sheet.offsetHeight>1120);
  if(!tall.length)break;
  for(const sheet of tall)sheet.classList.add(cls);
 }
}
return {guide,live,fit,esc,year,table};
})();
