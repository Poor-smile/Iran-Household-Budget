// All means use the household weights. The income denominator excludes unreported incomes.
'use strict';
const $ = id => document.getElementById(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const rawNames = 'مرکزی|گیلان|مازندران|آذربایجان شرقی|آذربایجان غربی|کرمانشاه|خوزستان|فارس|کرمان|خراسان رضوی|اصفهان|سیستان و بلوچستان|کردستان|همدان|چهارمحال و بختیاری|لرستان|ایلام|کهگیلویه و بویراحمد|بوشهر|زنجان|سمنان|یزد|هرمزگان|تهران|اردبیل|قم|قزوین|گلستان|خراسان شمالی|خراسان جنوبی|البرز'.split('|');
const areas = {Urban:'شهری', Rural:'روستایی', all:'شهری و روستایی'};
const metrics = {net:'هزینهٔ خالص', income:'درآمد', housing:'سهم مسکن', energy:'سهم انرژی خانگی', food:'سهم خوراک'};
const components={housing:'مسکن',energy:'انرژی خانگی',water_services:'آب و خدمات ساختمان',energy_fees:'جریمه و وصل مجدد برق و گاز'};
const tabs = {home:'جمع‌بندی', mix:'هزینه و درآمد', geo:'استان‌ها', trend:'سال و دهک', table:'جدول داده‌ها'};
const groups = {expense:'هزینه‌ها', sources:'درآمدها'};
const units = 'میانگین سالانهٔ هر خانوار، میلیون تومان';
const finite = Number.isFinite;
const fmts = [0,1,2].map(n => new Intl.NumberFormat('fa-IR', {maximumFractionDigits:n}));
const fmt = (v, n=0) => finite(v) ? fmts[n].format(Math.abs(v)<0.5*10**(-n)?0:v) : '—';
const yearText = v => fmt(v).replaceAll('٬','');
const priceText = () => state.price ? 'به قیمت ثابت '+yearText(state.price) : 'به قیمت جاری';
const pct = v => finite(v) ? fmt(v,1) + '٪' : '—';
const money = v => finite(v) ? fmt(v / 1e7, 2) : '—';
const ratio = (x,total) => finite(x) && total > 0 ? x / total * 100 : null;
const delta = (x,y) => finite(x) && y > 0 ? (x-y) / y * 100 : null;
const asc = (a,b) => a - b;
const arrow = '<svg class="ms" aria-hidden="true" viewBox="0 0 24 24"><use href="/report-icons.svg?v=portal110#arrow_back"/></svg>';
const all = 'all';
let payload, years, paths, defaults, choices, state, customBase;
const cols={province:'استان',net:'هزینهٔ خالص',income:'درآمد',gross:'هزینهٔ ناخالص',n:'نمونه',members:'نفر در هر خانوار',food:'سهم خوراک',housingShare:'سهم مسکن',energyShare:'سهم انرژی خانگی'};
const deciles = Array.from({length:10}, (_,i)=>i+1);
const provinces = rawNames.map((_,i)=>i);
const tones = ['#d4eee5','#a0d9ca','#64bea9','#299890','#11746f','#064c4e'];
const shareKeys=['food','housing','energy'];
const metricValue = (row, metric) => shareKeys.includes(metric)
  ? ratio(metric==='food'?row?.expense[0]:row?.[metric], row?.net) : row?.[metric];
const shareView = () => shareKeys.includes(state.metric);
const noDetail = () => state.year===1404;
const metricText = value => shareView() ? pct(value) : money(value);
const title = province => province === all ? 'کل کشور' : rawNames[province];

// The server computes each level before suppression. Never reconstruct nationwide
// figures by summing visible provincial cells: small samples are hidden there.
const index = new Map();
const keyFor = r => [r.year,r.area,r.province,r.decile].join('/');
function getRow(overrides={}) {
  const row = index.get(keyFor({...state,...overrides}));
  if (!row || !(row.n>=5)) return null;
  return state.price ? Inflation.row(row,state.price) : row;
}

function options(obj,key,group) {
  return `<div class="options" role="group" aria-label="${group}">${Object.entries(obj).map(([v,label]) =>
    `<button data-${key}="${v}" aria-pressed="${state[key]===v}"><svg class="desk-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#${v==='expense'?'shopping_cart':'payments'}"/></svg>${label}</button>`).join('')}</div>`;
}
function change(value, prev) {
  const d=delta(value,prev);
  if (!finite(d)) return '<span class="muted">'+(!state.base?'نخستین سال موجود':!finite(value)||!finite(prev)?'دادهٔ مقایسه کافی نیست':'مبلغ مبنا صفر یا منفی است')+'</span>';
  if (d && Math.abs(d)<0.05) return '<span class="change">'+(d<0?'کاهش':'افزایش')+' کمتر از ۰٫۱٪ نسبت به '+yearText(state.base)+'</span>';
  return `<span class="change"><bdi dir="ltr">${d>0?'+':''}${pct(d)}</bdi> نسبت به ${yearText(state.base)}</span>`;
}
function pair(label,value,prev,key) {
  return `<div><div class="measure ${key}">${label}</div><bdi class="amount">${money(value)}</bdi>${change(value,prev)}</div>`;
}
function summary(row,prev) {
  const shares = [['مسکن','housing'],['انرژی خانگی','energy'],['خوراک بدون دخانیات','food']];
  const difference = delta(row.income,prev?.income) - delta(row.net,prev?.net);
  const valid = finite(delta(row.income,prev?.income)) && finite(delta(row.net,prev?.net));
  const period=yearText(state.base)+' تا '+yearText(state.year);
  const growth=state.price?'واقعی':'اسمی';
  const insight = !state.base ? 'برای محاسبهٔ تغییر، سالی پس از '+yearText(state.year)+' را انتخاب کنید.'
    : !prev ? 'نمونهٔ سال '+yearText(state.base)+' برای مقایسه کافی نیست. سال مبنا یا محدوده را تغییر دهید.'
    : !valid ? 'فاصلهٔ دو نرخ رشد محاسبه نمی‌شود. هر دو مبلغ مبنا باید مثبت و مبلغ‌های هر دو سال موجود باشند.'
    : Math.abs(difference)<0.05 ? 'از '+period+' فاصلهٔ نرخ رشد '+growth+' درآمد و هزینهٔ خالص کمتر از ۰٫۱ واحد درصد بود.'
    : `از ${period} رشد ${growth} درآمد <strong>${fmt(Math.abs(difference),1)} واحد درصد</strong> ${difference>0?'بیشتر':'کمتر'} از رشد هزینهٔ خالص بود.`;
  return `<section class="summary" aria-label="میانگین سالانهٔ هر خانوار">
    <div class="measures">
      ${pair('درآمد سالانه',row.income,prev?.income,'income')}
      ${pair('هزینهٔ خالص سالانه',row.net,prev?.net,'expense')}
    </div>
    <div class="insight"><span>${insight}</span><button data-tab="trend">مقایسهٔ سال‌ها ${arrow}</button></div>
    <h3 class="share-heading">سهم از هزینهٔ خالص ${yearText(state.year)}${prev?' و تغییر نسبت به '+yearText(state.base):''}</h3>
    <div class="shares">
      ${shares.map(([label,key]) => {
        const share=metricValue(row,key), old=metricValue(prev,key);
        const d = finite(share) && finite(old) ? share-old : null;
        const changeText=!finite(share)?(noDetail()&&key!=='food'?'فاقد تفکیک در ۱۴۰۴':row.net<=0?'هزینهٔ خالص نامعتبر':'نمونهٔ ناکافی'):
          !finite(d)?'از هزینهٔ خالص':
          d && Math.abs(d)<0.05?(d<0?'کاهش':'افزایش')+' کمتر از ۰٫۱ واحد درصد':
          `<bdi dir="ltr">${d>0?'+':''}${fmt(d,1)}</bdi> واحد درصد`;
        return `<div><div class="measure">سهم ${label}</div><bdi class="amount">${pct(share)}</bdi>
          <span class="change">${changeText}</span></div>`;
      }).join('')}
    </div>
  </section>`;
}
// Compare the same groups in both years. The 1404 summary has H04 only.
// In detailed years missing components may be suppressed, never infer them.
function categories(isIncome) {
  const labels=isIncome?payload.sourceLabels:payload.expenseLabels;
  return labels.flatMap((label,i)=>{
    if (!isIncome && i===3) {
      if (!noDetail()) return Object.entries(components).map(([id,label])=>({id,label}));
      label='مسکن، آب و خدمات، انرژی و اقلام مرتبط · فقط جمع گروه';
    }
    return [{id:(isIncome?'s':'h')+String(i+1).padStart(2,'0'),label,i}];
  });
}
function composition(row,prev,detail=false) {
  const key=state.group, isIncome=key==='sources', base=isIncome?'income':'net';
  const parts=categories(isIncome).map(({id,label,i})=>{
    const value=i===undefined?row[id]:row[key][i];
    const old=i===undefined?prev?.[id]:prev?.[key][i];
    return {id,label,value,old,share:ratio(value,row[base])};
  }).sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity));
  const shown=detail?parts:parts.slice(0,6);
  const policy=globalThis.DashkitCharts?.select({goal:detail&&prev?'comparison':'rank',
    seriesCount:detail&&prev?2:1,values:shown.flatMap(p=>detail&&prev?[p.value,p.old]:[p.value]),unit:'میلیون تومان'});
  const scale=Math.max(1,...shown.map(p=>Math.max(Math.abs(p.value||0),detail?Math.abs(p.old||0):0)));
  const bar=(v,old=false)=>`<i class="${old?'prior':''} ${v<0?'negative':''}" style="width:${Math.abs(v||0)/scale*100}%"></i>`;
  return `<section data-chart-type="${policy?.type||'ranked-bar'}" class="panel composition ${prev?'has-base':''} ${isIncome?'by-income':''} ${detail?'detailed':''}">
    <div class="head"><h3>${isIncome?'منابع درآمد':'ترکیب هزینهٔ خالص'}</h3>
      ${options(groups,'group','نوع ترکیب')}</div>
    <div class="description">${detail?'مقایسهٔ مبلغ سالانه، به میلیون تومان':'بزرگ‌ترین گروه‌ها، به میلیون تومان'}${isIncome?' • شامل درآمد غیرنقدی':''}</div>
    ${detail?`<div class="legend"><span>${yearText(state.year)}</span>${prev?`<span>${yearText(state.base)}</span>`:''}</div>`:''}
    <div class="part heading"><span>گروه</span><span>مبلغ ${yearText(state.year)}</span>${detail&&prev?'<span>مبلغ '+yearText(state.base)+'</span>':''}<span>سهم از ${isIncome?"درآمد":"هزینهٔ خالص"}</span>${detail&&prev?'<span>تغییر نسبت به '+yearText(state.base)+'</span>':''}</div>
    ${shown.map(p=>`<div class="part">
        <a class="category" title="کاوش روند این گروه" href="/trends.html?items=${p.id}&amp;years=all&amp;provinces=${state.province}&amp;deciles=${state.decile}&amp;areas=${state.area}&amp;price=${state.price}&amp;split=item">${escapeHTML(p.label)}</a>
      <bdi>${money(p.value)}</bdi>${detail&&prev?`<bdi>${money(p.old)}</bdi>`:''}<bdi>${pct(p.share)}</bdi>
      ${detail&&prev?`<bdi>${pct(delta(p.value,p.old))}</bdi>`:''}
      <div class="bar" aria-hidden="true">${bar(p.value)}${detail&&prev?bar(p.old,true):''}</div>
      ${!finite(p.value)||!finite(p.share)||detail&&prev&&!(p.old>0)?
        '<p class="detail-note">'+(!finite(p.value)?'مبلغ این گروه موجود نیست.':!finite(p.share)?'سهم به دلیل نبود مخرج مثبت محاسبه نشد.':
          !finite(p.old)?'برای مقایسه، مبلغ سال مبنا موجود نیست.':'نرخ تغییر برای مبنای صفر یا منفی محاسبه نمی‌شود.')+'</p>':''}
      ${p.id==='h04'?'<p class="detail-note">در ۱۴۰۴ فقط جمع گروه ثبت شده است. <button data-year="1403">تفکیک در ۱۴۰۳</button></p>':''}
    </div>`).join('')}
    ${detail?`<p class="description">${isIncome?'درآمد بعضی منابع می‌تواند منفی باشد.':'خط تیره یعنی تفکیک یا نمونهٔ کافی در دسترس نیست.'} برای مخرج صفر یا منفی، سهم و نرخ تغییر نمایش داده نمی‌شود.</p>
      <p class="description" data-info>${isIncome?'':'مسکن شامل اجارهٔ پرداختی، اجارهٔ احتسابی و تعمیرات است. انرژی خانگی شامل مصرف برق، گاز و سوخت است. '}سهم هر گروه از تقسیم میانگین آن بر میانگین کل به دست می‌آید.</p>`
      :`<button class="more" data-tab="mix">همهٔ گروه‌ها و جزئیات ${arrow}</button>`}
    </section>`;
}

function project(geo) {
  const scale=22, center=[53.7,32.4], factor=Math.cos(center[1]*Math.PI/180);
  function point([lon,lat]) {
    const x=(lon-center[0])*factor*scale+215, y=(center[1]-lat)*scale+175;
    return [x.toFixed(1),y.toFixed(1)].join(',');
  }
  return geo.features.map(({geometry:g,properties:{code}})=>{
    const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
    const d=polys.flatMap(poly=>poly.map(ring=>'M'+ring.map(point).join('L')+'Z')).join('');
    return {code,d};
  });
}
function provincePanel() {
  const data = provinces.map(province=>{
    const row=getRow({province});
    return {province,row,value:metricValue(row,state.metric)};
  });
  const ranked=data.slice().sort((a,b)=>(b.value??-Infinity)-(a.value??-Infinity));
  const values=data.map(x=>x.value).filter(finite);
  const policy=globalThis.DashkitCharts?.select({goal:'map',values,geometry:paths?.length,share:shareView()});
  const [min,max]=policy?.domain||[Math.min(...values),Math.max(...values)];
  const tone=value=>!finite(value)?'#d8dfdf':tones[Math.min(5,Math.floor((value-min)/((max-min)||1)*6))];
  const legend=values.length?`<div class="scale"><bdi>${metricText(min)}</bdi>
    <div>${tones.map(t=>`<i style="background:${t}"></i>`).join('')}</div>
    <bdi>${metricText(max)}</bdi></div>`:'';
  const label=({province,row,value}) => `${rawNames[province]}، ${metricText(value)}${shareView()||!finite(value)?'':' میلیون تومان'}، ${sample(row)}`;
  const entry=state.province===all?ranked[0].province:state.province;
  const chart=paths?`<div class="map-tools">
      <span id="map-help" data-info>با کلیدهای جهت روی نقشه حرکت کنید و با کلید ورود یا فاصله استان را انتخاب کنید.</span>
    </div>
    <svg id="map" viewBox="0 0 430 350" role="group" aria-label="انتخاب استان روی نقشه با کلیدهای جهت و انتخاب با ورود یا فاصله">
    ${paths.map(({code,d})=>`<path role="button" aria-label="${label(data[code])}" data-tip="${label(data[code])}"
        data-province="${code}" aria-pressed="${state.province===code}" tabindex="${entry===code?0:-1}"
        fill-rule="evenodd" fill="${tone(data[code].value)}" d="${d}"/>`).join('')}
    </svg>
    ${legend}
    ${values.length<data.length?'<div class="map-gap">خاکستری · بدون رقم قابل نمایش</div>':''}
    <div class="map-foot"><span>${state.province===all?'<span data-info>برای انتخاب استان روی آن کلیک کنید.</span>':`<button data-province="all">حذف انتخاب ${title(state.province)}</button>`}</span>
      <span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© مشارکت‌کنندگان OpenStreetMap</a>
      <a href="/map-source.txt" target="_blank" rel="noopener">منبع</a></span></div>`:'';
  const list=`<div class="ranking">${ranked.map((v,i)=>`<button data-province="${v.province}"
    aria-pressed="${state.province===v.province}" data-tip="${label(v)}">
    <span>${finite(v.value)?fmt(i+1):'—'}</span><span>${rawNames[v.province]}${v.row?.n<30?' *':''}</span>
    <span class="rank-bar"><i style="width:${v.value>0?v.value/max*100:0}%"></i></span>
    <bdi>${metricText(v.value)}</bdi></button>`).join('')}</div>`;
  const rankedView=!paths||state.geoView==='rank';
  return `<section class="panel map-panel expanded">
    <div class="head"><h3>مقایسهٔ استان‌ها</h3>
      <div class="geo-selection">
        <label for="metric">شاخص مقایسه
          <select aria-label="شاخص مقایسهٔ استان‌ها" id="metric">
          ${['مبلغ سالانه','سهم از هزینهٔ خالص'].map((name,i)=>`<optgroup label="${name}">${Object.entries(metrics)
            .filter(([k])=>shareKeys.includes(k)===Boolean(i))
            .map(([k,label])=>`<option value="${k}" ${noDetail()&&['energy','housing'].includes(k)?'disabled':''}>${label}${noDetail()&&['energy','housing'].includes(k)?' (بدون تفکیک)':''}</option>`).join('')}</optgroup>`).join('')}
          </select>
        </label>
        <div id="geoPlace"></div>
      </div>
    </div>
    <div class="description">${shareView()?'درصد از هزینهٔ خالص':'میانگین سالانهٔ هر خانوار به میلیون تومان'}، با فیلتر محل سکونت و دهک</div>
    ${noDetail() && ['housing','energy'].includes(state.metric)?'<p class="caution">در ۱۴۰۴ فاقد تفکیک است. <button data-year="1403">نمایش ۱۴۰۳</button></p>':''}
    ${noDetail()&&!['housing','energy'].includes(state.metric)?'<p class="description">مسکن و انرژی در ۱۴۰۴ تفکیک نشده‌اند. <button data-year="1403">مشاهدهٔ تفکیک ۱۴۰۳</button></p>':''}
    <p class="province-readout" id="provinceReadout">${state.province===all?'انتخاب استان آن را در مقایسه با کل استان‌ها برجسته می‌کند.':label(data[state.province])}</p>
    <div class="map-body">${!rankedView?`<div class="map-drawing">${chart}</div>`:''}
      ${rankedView?`<div class="rank-list">${!paths?'<p>نقشه در دسترس نیست. از فهرست استان‌ها استفاده کنید.</p>':''}${list}
      <p class="description">* کمتر از ۳۰ خانوار در نمونه</p></div>`:''}
    </div>
    </section>`;
}
function sample(r) {
  if (!r) return 'دادهٔ کافی نیست';
  return `${fmt(r.n)} خانوار در نمونه${r.n<30?'، نمونهٔ کوچک':''}`;
}
function timeline() {
  const yearRows=years.map(v=>[v,getRow({year:v})]);
  const decileRows=deciles.map(v=>[v,getRow({decile:v})]);
  function series(rows,key) {
    const high=Math.max(1,...rows.flatMap(([,r])=>[Math.abs(r?.net||0),Math.abs(r?.income||0)]));
    function lane(amount,cls,label) {
      return `<div class="lane ${cls} ${amount<0?'negative':''}"><span style="width:${Math.abs(amount||0)/high*100}%"></span>
        <bdi aria-label="${label} ${money(amount)}">${money(amount)}</bdi></div>`;
    }
    const policy=globalThis.DashkitCharts?.select({goal:'comparison',seriesCount:2,
      values:rows.flatMap(([,r])=>[r?.net,r?.income]),unit:units});
    const yearly=key==='year';
    return `<section class="panel series" data-chart-type="${policy?.type||'bar-grouped'}">
      <h3 id="${yearly?'annualYears':'annualDeciles'}" tabindex="-1">${yearly?'مقایسهٔ سال‌ها':'مقایسهٔ دهک‌های هزینهٔ خالص'}</h3>
      <p class="description">${units} ${priceText()}${yearly?(state.price?' با شاخص کل کشور':' همان سال'):' · سال '+yearText(state.year)}</p>
      <div class="series-tools">${yearly||state.decile!==all?
        `<button data-cross-axis="${yearly?'decile':'year'}">${yearly?'دهک‌های سال '+yearText(state.year):'سال‌های دهک '+fmt(state.decile)} ←</button>`:
        '<span>برای دیدن روند یک دهک، ردیف آن را انتخاب کنید.</span>'}</div>
      <div class="legend compare"><span>درآمد</span><span>هزینهٔ خالص</span></div>
      ${rows.map(([v,r])=>`<button class="series-row" data-${key}="${v}" aria-pressed="${state[key]===v}">
        <span class="series-label"><strong>${yearly?yearText(v):'دهک '+fmt(v)}${r?.n<30?' *':''}</strong>
        <small>${r?'نمونهٔ '+fmt(r.n)+' خانوار':'نمونهٔ ناکافی'}</small></span>
        <span class="lanes">${lane(r?.income,'income','درآمد')}${lane(r?.net,'expense','هزینه')}</span>
      </button>`).join('')}
      <p class="description">* نمونهٔ کمتر از ۳۰ خانوار</p>
      <p class="description" data-info>${yearly?'برای تغییر سال، ردیف آن را انتخاب کنید.':'دهک ۱ کم‌هزینه‌ترین گروه است. با انتخاب هر دهک، مقایسهٔ سال‌ها به‌روز می‌شود.'}</p>
    </section>`;
  }
  const byYear=state.trendView==='year';
  return byYear?series(yearRows,'year'):series(decileRows,'decile');
}

function tableRow(row,province) {
  return {...row,province,food:metricValue(row,'food'),housingShare:metricValue(row,'housing'),energyShare:metricValue(row,'energy')};
}
function provincialRows() {
  const {sort,order}=state;
  const list=provinces.filter(p=>state.province===all||state.province===p).map(p=>{
    const row=getRow({province:p});
    return tableRow(row,rawNames[p]);
  });
  list.sort((a,b)=>{
    const x=a[sort],y=b[sort];
    if (x==null||y==null) return (x==null)-(y==null);
    return (order==='desc'?-1:1)*(sort==='province'?x.localeCompare(y,'fa'):x-y);
  });
  return list;
}
function table() {
  const tableSort=state.sort, descending=state.order==='desc';
  const list=provincialRows();
  return `<section class="panel">
    <div class="head"><h3>جدول مقایسهٔ استان‌ها</h3></div>
    <p class="description" data-info>سهم‌ها بر اساس هزینهٔ خالص محاسبه شده‌اند.</p>
    <p class="description" data-info>با انتخاب عنوان هر ستون می‌توانید جدول را مرتب کنید.</p>
    <span class="mobile-hint" data-info>برای دیدن ستون‌های دیگر، جدول را افقی جابه‌جا کنید.</span>
    <div class="scroll" tabindex="0" role="region" aria-label="جدول استان‌ها، قابل پیمایش"><table><thead><tr class="table-groups"><th scope="col">محدوده</th><th colspan="3" scope="colgroup">میلیون تومان در سال</th><th colspan="2" scope="colgroup">خانوار</th><th colspan="3" scope="colgroup">درصد از هزینهٔ خالص</th></tr><tr>${Object.entries(cols).map(([key,title])=>
      `<th aria-sort="${key===tableSort?(descending?'descending':'ascending'):'none'}"><button data-sort="${key}">${title}
      <svg class="ms" viewBox="0 0 24 24" aria-hidden="true"><use href="/report-icons.svg?v=portal110#${key===tableSort?(descending?'expand_more':'expand_less'):'swap_vert'}"/></svg></button></th>`).join('')}</tr></thead>
    <tbody>${list.map(r=>`<tr>${Object.keys(cols).map(k=>
      `<td>${k==='province'?r[k]:k==='n'?fmt(r.n)+(r.n<30?' *':''):k==='members'?fmt(r.members,2):k.endsWith('Share')&&noDetail()?'فاقد تفکیک':k==='food'||k.endsWith('Share')?pct(r[k]):money(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="description">* کمتر از ۳۰ خانوار در نمونه. مقادیر ناموجود با خط تیره مشخص شده‌اند.
      ${list.some(r=>!r.n)?'برای استان‌های فاقد نمونهٔ کافی، ردیف جدول و فایل خروجی بدون رقم می‌ماند.':''}</p>
  </section>`;
}

let noticeTimer;
function download(summaryOnly=false) {
  const row=getRow();
  if(!row) return;
  const list=summaryOnly?[tableRow(row,title(state.province))]:provincialRows();
  const header=['سال','استان','محل سکونت','دهک هزینه خالص','تعداد خانوار نمونه','جمع وزن','جمع وزن درآمد','بعد خانوار','سهم خوراک (درصد)','سهم مسکن (درصد)','سهم انرژی خانگی (درصد)','هزینه خالص','هزینه ناخالص','درآمد',...payload.expenseLabels,...payload.sourceLabels,...Object.values(components).map(x=>x+' از H04')];
  const rows=list.map(r=>[state.year,r.province,areas[state.area],state.decile===all?'همه':state.decile,r.n,r.w,r.wi,r.members,r.food,r.housingShare,r.energyShare,r.net,r.gross,r.income,...(r.expense||Array(payload.expenseLabels.length)),...(r.sources||Array(payload.sourceLabels.length)),...Object.keys(components).map(k=>r[k])]);
  const currency=state.price?'ریال ثابت '+yearText(state.price):'ریال';
  const csv=[header.map((s,i)=>i>=11?s+' ('+currency+')':s), ...rows]
    .map(row=>row.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const missing=list.filter(r=>!r.n).length;
  $('notice').textContent=(summaryOnly?'خلاصهٔ انتخاب فعلی':'جدول استان‌ها')+' با مبالغ ریالی دریافت شد.'+(missing?' برای '+fmt(missing)+' استان با نمونهٔ ناکافی، اعداد حذف شده‌اند.':'');
  $('notice').hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>$('notice').hidden=true,5500);
  const a=document.createElement('a');
  a.download=`hbsir-${summaryOnly?'summary':'provinces'}-${state.year}-${state.area}-${state.province}-${state.decile}${state.price?'-price-'+state.price:''}.csv`;
  a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}

function selectOptions(items, getLabel=yearText) {
  return items.map(v=>`<option value="${v}">${getLabel(v)}</option>`).join('');
}
function exploreLink() {
  const {tab,group,province,decile,area}=state;
  const sources=group==='sources' && (tab==='home'||tab==='mix');
  const sortMetric=state.sort.replace(/Share$/,'');
  const selected=tab==='table' && (sortMetric in metrics || sortMetric==='gross') ? sortMetric : state.metric;
  const shares={food:'h01',housing:'housing',energy:'energy'};
  let items=shares[selected]||selected;
  let metric=shares[selected]?'share':'cost';
  if (sources || tab==='mix') {
    items=categories(sources).map(({id})=>id).join(',');
    metric='cost';
  } else if (tab==='trend') {
    items='net,income';
    metric='cost';
  }
  const params=new URLSearchParams({items,years:all,provinces:province,deciles:decile,areas:area,split:'item',metric,basis:'household'});
  if (state.price) params.set('price',state.price);
  return '/trends.html?'+params.toString().replaceAll('%2C',',');
}
// The URL is the source of truth for direct visits, reloads and Back/Forward.
// Only viewport details belong to an individual visit, even for identical URLs.
let visit=history.state?.overviewEntry??0;
const positions=new Map();
const paneSelector='#content .ranking, #content .scroll';
const controlSelector='#selectionScope select, #selectionScope a, #content button, #content select, #content a, #map path';
const tabSelector=tab=>tab==='home'&&$('budgetSubview').offsetWidth?'#budgetSubview':tab==='home'?'#budgetViews a[data-view="home"]':`#budgetTabs a[data-tab="${tab}"]`;
function syncBudgetTabs(tab=state.tab,ready=true){
  const first=tab==='home'||tab==='mix';
  $('budgetViews').hidden=!first;
  $('geoViews').hidden=!ready||tab!=='geo'||!paths;
  $('timeViews').hidden=!ready||tab!=='trend';
  if(ready){
    for(const button of $('geoViews').children)
      button.setAttribute('aria-pressed',String((state.geoView==='map')===(button.dataset.action==='map')));
    for(const button of $('timeViews').children)
      button.setAttribute('aria-pressed',String((state.trendView==='year')===(button.dataset.jump==='annualYears')));
  }
  for(const a of document.querySelectorAll('#budgetTabs a,#budgetViews a')){
    const target=a.dataset.view||a.dataset.tab;
    const url=new URL(location.href);
    if(target==='home')url.searchParams.delete('tab');else url.searchParams.set('tab',target);
    a.href=url.href;
    const selected=a.dataset.view?target===tab:target===(first?'mix':tab);
    if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  // The compact native menu mirrors the existing controls and their URL state.
  const group=document.querySelector('#extraViews > [role=group]:not([hidden])');
  $('compactView').hidden=!ready||!group;
  if(ready&&group){
    const select=$('budgetSubview');
    const current=group.querySelector('[aria-current],[aria-pressed=true]');
    if(select.dataset.group!==group.id){
      select.replaceChildren(...Array.from(group.children,(el,i)=>new Option(el.title,String(i))));
      select.dataset.group=group.id;
    }
    select.selectedIndex=Array.from(group.children).indexOf(current);
    select.setAttribute('aria-label',group.getAttribute('aria-label'));
    select.title=current.title;
    $('compactView').querySelector('use').setAttribute('href',current.querySelector('use').getAttribute('href'));
  }
}
function readLocation() {
  const params=new URLSearchParams(location.search);
  state={...defaults};
  for (const [key,allowed] of Object.entries(choices)) {
    state[key]=allowed.find(v=>String(v)===params.get(key))??defaults[key];
  }
  const earlier=years.filter(y=>y<state.year);
  const requested=earlier.find(y=>String(y)===params.get('base'));
  customBase=requested!==undefined;
  state.base=requested??earlier[0]??null;
  $('priceNotice').hidden=!$('price').disabled && (!params.has('price') || String(state.price)===params.get('price'));
}
function rememberPosition() {
  const pane=document.querySelector(paneSelector);
  const control=Array.from(document.querySelectorAll(controlSelector)).indexOf(document.activeElement);
  positions.set(visit,{y:window.scrollY, left:pane?.scrollLeft, top:pane?.scrollTop, control});
}
function restoreVisit(event) {
  if (event.state?.overviewEntry==null) return;
  rememberPosition();
  visit=event.state.overviewEntry;
  if ($('method').open) $('method').close();
  undoSelection=null;
  readLocation();
  render('restore');
  const pos=positions.get(visit);
  window.scrollTo(0,pos?.y??0);
  const pane=document.querySelector(paneSelector);
  if (pos && pane) pane.scrollTo(pos.left??0,pos.top??0);
  const control=pos && document.querySelectorAll(controlSelector)[pos.control];
  const target=control || document.querySelector(tabSelector(state.tab));
  const box=target?.getBoundingClientRect();
  (box && box.bottom>0 && box.top<innerHeight ? target : $('content')).focus({preventScroll:true});
}
let undoSelection, lastFixed;
const scopeKeys=['province','area','year','decile','base','price'];
const byAxis=k=>state.tab==='trend'&&state.trendView===k;
const showMoney=()=>!(state.tab==='geo'&&shareView());
const byProvince=()=>state.tab==='geo';
function closePlaces(){
  $('provinceSearch').hidden=true;
  $('searchPlace').setAttribute('aria-expanded','false');
  $('placeQuery').value='';
}
function findPlaces(){
  const normalize=s=>s.replace(/[أآإ]/g,'ا').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c]/g,'');
  const q=normalize($('placeQuery').value);
  const hits=[...$('province').options].filter(o=>normalize(o.text).includes(q));
  $('placeList').innerHTML=hits.map(o=>`<button type="button" data-place="${o.value}" aria-pressed="${String(state.province)===o.value}">${o.text}</button>`).join('')||
    '<p role="status">استانی با این نام پیدا نشد.</p>';
}
function budgetRecap(){
  const parts=[];
  const item=(k,label,target,clear)=>{
    const active=state[k]!==defaults[k];
    parts.push({label,target,active,clear:active&&clear?()=>set(k,defaults[k]):undefined});
  };
  if(!byAxis('year'))item('year','سال '+yearText(state.year),'#year');
  if($('base'))parts.push({label:'مقایسه با '+yearText(state.base),target:'#base',active:customBase});
  if(!byProvince())item('province',title(state.province),'#province',true);
  item('area',areas[state.area],'#areas [aria-pressed=true]',true);
  if(!byAxis('decile'))item('decile',state.decile===all?'همهٔ دهک‌ها':'دهک '+fmt(state.decile),'#decileField [aria-pressed=true]',true);
  if(showMoney())item('price',priceText(),'#moneyMode [aria-pressed=true]',true);
  window.filterRecap?.('#budgetFiltersToggle',parts);
}
function budgetFields(){
  $('observationYear').hidden=byAxis('year');
  $('decileField').hidden=byAxis('decile');
  $('moneyField').hidden=!showMoney();
  $('basePrice').hidden=!state.price;
  if(state.price)lastFixed=state.price;
  $('budgetPlace').hidden=byProvince();
  $('provinceLabel').textContent=byProvince()?'یافتن استان':'استان';
  if(byProvince())$('geoPlace').append($('provinceField'));
  for(const btn of document.querySelectorAll('[data-step-year]'))
    btn.disabled=!years.includes(state.year+Number(btn.dataset.stepYear));
  for(const btn of document.querySelectorAll('[data-pick-decile]'))
    btn.setAttribute('aria-pressed',String(state.decile)===btn.dataset.pickDecile);
  for(const btn of document.querySelectorAll('[data-money]')){
    btn.disabled=$('price').disabled&&btn.dataset.money==='fixed';
    btn.setAttribute('aria-pressed',(btn.dataset.money==='fixed')===Boolean(state.price));
  }
  $('undoBudget').hidden=!undoSelection;
  budgetRecap();
}
function render(mode='replace') {
  closePlaces();
  // Keep the search and its keyboard handlers intact while rebuilding the map.
  if(!$('budgetPlace').contains($('provinceField')))$('budgetPlace').append($('provinceField'));

  $('tip').hidden=true;
  $('notice').hidden=true;
  const row=getRow();
  const old=state.base?getRow({year:state.base}):null;
  const selected=[title(state.province),areas[state.area],state.decile===all?'همهٔ دهک‌ها':'دهک '+fmt(state.decile)];
  const scope=selected.join('، ');
  if(byProvince())selected[0]='همهٔ استان‌ها';
  if(byAxis('decile'))selected[2]='مقایسهٔ همهٔ دهک‌ها';
  const context=state.tab==='trend'
    ? (byAxis('year')?'سال برجسته '+yearText(state.year):'سال '+yearText(state.year)+(state.decile===all?'':' · دهک برجسته '+fmt(state.decile)))
    : yearText(state.year)+' · '+(byProvince()?(state.province===all?'کل کشور':'استان برجسته '+title(state.province))+'، ':'')+sample(row)+' · '+
      (showMoney()?units+' '+priceText():'درصد از هزینهٔ خالص');
  const compareBase=state.base&&['home','mix'].includes(state.tab)
    ? '<span class="sample-base">مقایسه با '+yearText(state.base)+' · '+sample(old)+'</span>' : '';
  const heading=`<div class="scope"><div><h2>${selected.join("، ")}</h2><p><span>${context}${compareBase}</span><a class="cpi-link" href="/inflation.html?year=${state.price||state.year}">جدول تورم</a></p></div></div>`;
  let body='';
  const warnings=[];
  if(row?.n<30) warnings.push(`نمونهٔ این گروه در سال ${yearText(state.year)} فقط ${fmt(row.n)} خانوار است. نتیجه را با احتیاط تفسیر کنید.`);
  if(old?.n<30 && ['home','mix'].includes(state.tab)) warnings.push(`در سال مبنای مقایسه (${yearText(state.base)}) نمونهٔ این گروه فقط ${fmt(old.n)} خانوار است. تغییرات را با احتیاط تفسیر کنید.`);
  if(row && state.province===all){
    const masked=provinces.filter(province=>!getRow({province})).length;
    if(masked) warnings.push(`اعداد ${fmt(masked)} استان به‌دلیل نمونهٔ ناکافی در جدول و فایل استان‌ها پنهان‌اند. جمع نمونه‌های قابل‌مشاهده می‌تواند با کل کشور متفاوت باشد. برای رقم کشوری، در «دریافت داده» خلاصهٔ وزنی انتخاب را بگیرید.`);
  }
  const warn=warnings.length?'<div class="caution" role="note">'+warnings.map(w=>'<p>'+w+'</p>').join('')+'</div>':'';
  if (!row) {
    const relax=['decile','area','province'].find(k=>state[k]!==all&&getRow({[k]:all}));
    const clear=relax?`<button data-relax="${relax}">${{decile:'همهٔ دهک‌ها',area:'شهر و روستا',province:'کل کشور'}[relax]}</button>`:
      '<button data-reset>بازنشانی این نما</button>';
    body=`<div class="empty">نمونهٔ کافی برای این انتخاب نداریم. ${clear}</div>`;
  }
  if (state.tab==='geo') body+=provincePanel();
  else if (state.tab==='trend') body+=timeline();
  else if (state.tab==='table') body+=table();
  else if (row && state.tab==='mix') body+=composition(row,old,true);
  else if (row) body+=summary(row,old);
  $('selectionScope').innerHTML=heading;
  $('contextChoice').innerHTML=state.base&&['home','mix'].includes(state.tab)?
    `<label class="basis">مقایسه با<select id="base">${selectOptions(years.filter(y=>y<state.year))}</select></label>`:'';
  $('contextChoice').hidden=!$('contextChoice').childElementCount;
  const brief=noDetail()&&['home','table'].includes(state.tab)
    ? '<p class="detail-note">در ۱۴۰۴ فقط جمع مسکن، آب و خدمات، انرژی و اقلام مرتبط در دسترس است. <button data-year="1403">نمایش ۱۴۰۳</button></p>':'';
  $('content').innerHTML=warn+brief+body;
  for (const id of ['year','province','decile','metric','base','price']) if ($(id)) $(id).value=state[id];
  document.querySelectorAll('[data-area]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.area===state.area));
  $('reset').disabled=scopeKeys.every(k=>state[k]===defaults[k]);
  budgetFields();
  $('export').disabled=!row;
  document.querySelectorAll('.exports button').forEach(button=>button.disabled=!row);
  $('status').textContent=[tabs[state.tab],selected.join('، '),context,
    $('base')?'مقایسه با '+yearText(state.base):'',byProvince()?metrics[state.metric]:''].filter(Boolean).join('، ');
  document.title=tabs[state.tab]+' | بودجه به تفکیک | بودجهٔ خانوار ایران';
  if (mode!=='restore') {
    const url=new URL(location.href);
    url.pathname='/overview';
    url.search=new URLSearchParams(Object.entries(state).filter(([k,v])=>k==='base'?customBase:v!==defaults[k]));
    if (mode==='push') history.pushState({overviewEntry:++visit},'',url);
    else history.replaceState({overviewEntry:visit},'',url);
  }
  window.AnalysisNav.syncOverview({tab:state.tab, explore:exploreLink(), year:state.price||state.year,
    scope, metricLabel:metrics[state.metric],edited:mode==='filter',tabChanged:mode==='push'});
  syncBudgetTabs();
  if(mode==='push'||mode==='restore')window.revealPanel($('content'));
}
function set(key,value,focus) {
  if (key==='tab') {
    if (value===state.tab) return;
    rememberPosition();
    if(!focus?.startsWith('#budgetViews')&&focus!=='#budgetSubview')focus=tabSelector(value);
  }
  const pane=focus && document.querySelector(focus)?.closest('.ranking,.scroll');
  const offset=pane && {left:pane.scrollLeft,top:pane.scrollTop};
  if(key==='reset') {
    undoSelection={values:Object.fromEntries(scopeKeys.map(k=>[k,state[k]])),customBase};
    for(const k of scopeKeys)state[k]=defaults[k];
    customBase=false;
    $('budgetMore').open=true;
    focus='#undoBudget';
  }
  else if(key==='undo'&&undoSelection){
    Object.assign(state,undoSelection.values);
    customBase=undoSelection.customBase;
    undoSelection=null;
    focus='#reset';
  }
  else if(key==='sort'){
    const ascending=state.sort===value?state.order==='desc':value==='province';
    state.sort=value;
    state.order=ascending?'asc':'desc';
  }
  else {
    if(scopeKeys.includes(key))undoSelection=null;
    state[key]=['year','base','province','decile','price'].includes(key)&&value!==all?Number(value):value;
    if (key==='base') customBase=true;
    if (key==='year' && (!customBase || state.base>=state.year)) {
      state.base=years.find(y=>y<state.year)??null;
      customBase=false;
    }
  }
  if ((key==='price'||key==='reset') && !$('price').disabled) $('priceNotice').hidden=true;
  render(key==='tab'?'push':'filter');
  const next=focus && document.querySelector(focus);
  if (next) {
    if (offset) next.closest('.ranking,.scroll')?.scrollTo(offset);
    next.focus({preventScroll:true});
    if (key==='sort' || key==='province') next.scrollIntoView({block:'nearest',inline:'nearest'});
  } else if (key==='province' && focus) {
    // The clear-selection button disappears after it is used.
    document.querySelector('#map path[tabindex="0"]')?.focus();
  }
  // Only reset a scrolled primary view under a pinned tab strip. Switching a
  // comparison, a map or a breakdown must never move its own controls.
  if(key==='tab' && !focus?.startsWith('#budgetViews') && focus!=='#budgetSubview' &&
     getComputedStyle(document.querySelector('.budget-head')).position==='sticky')
    window.scrollTo(0,0);
  if(key==='trendView'||key==='geoView')window.revealPanel(document.querySelector('#content .panel'));
  if(key==='group')document.querySelectorAll('.composition .part').forEach(window.revealPanel);
}
function moveOnMap(current,key) {
  const horizontal=key==='ArrowLeft'||key==='ArrowRight';
  const sign=key==='ArrowLeft'||key==='ArrowUp'?-1:1;
  const center=path=>{
    const {x,y,width,height}=path.getBBox();
    return [x+width/2,y+height/2];
  };
  const [x,y]=center(current);
  let best=Infinity, next;
  for (const path of $('map').querySelectorAll('path')) {
    const [px,py]=center(path);
    const forward=sign*(horizontal?px-x:py-y);
    if (forward<=0) continue;
    // Prefer nearby provinces in the physical arrow direction, also in RTL.
    const across=horizontal?py-y:px-x;
    const score=Math.hypot(forward,across)+Math.abs(across);
    if (score<best) { best=score; next=path; }
  }
  next?.focus();
}
function bind() {
  history.scrollRestoration='manual';
  window.addEventListener('popstate',restoreVisit);
  $('filters').addEventListener('submit',e=>e.preventDefault());
  $('placeQuery').oninput=findPlaces;
  $('provinceField').onkeydown=e=>{
    if($('provinceSearch').hidden)return;
    const items=[...$('placeList').querySelectorAll('button')];
    if(e.key==='Escape'){
      e.stopPropagation();
      e.preventDefault();
      closePlaces();
      $('searchPlace').focus();
    }else if(e.key==='Enter'&&e.target===$('placeQuery')){
      e.preventDefault();
      items[0]?.click();
    }else if(['ArrowDown','ArrowUp'].includes(e.key)&&items.length){
      e.preventDefault();
      (items[items.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)]||$('placeQuery')).focus();
    }
  };
  document.addEventListener('change',e=>{
    if(e.target.id==='budgetSubview'){
      const {group}=e.target.dataset;
      const view=$(group).children[e.target.selectedIndex].dataset;
      if(view.view)return set('tab',view.view,'#budgetSubview');
      if(view.action)return set('geoView',view.action==='ranking'?'rank':'map','#budgetSubview');
      return set('trendView',view.jump==='annualYears'?'year':'decile','#budgetSubview');
    }
    if (e.target.matches('select')) set(e.target.id,e.target.value,'#'+e.target.id);
  });
  document.addEventListener('click',e=>{
    const link=e.target.closest('#budgetTabs a[data-tab],#budgetViews a[data-view]');
    if (link) {
      if (e.defaultPrevented || e.button!==0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ||
          (link.target && link.target!=='_self') || link.hasAttribute('download')) return;
      const tab=link.dataset.view||link.dataset.tab;
      if (!Object.hasOwn(tabs,tab)) return;
      e.preventDefault();
      if (state.tab===tab) return;
      return set('tab',tab,link.dataset.view?'#budgetViews [data-view="'+tab+'"]':null);
    }
    const el=e.target.closest('button,path[data-province]');
    if (!el) return;
    if(el.id==='reset'||el.hasAttribute('data-reset'))return set('reset');
    if(el.id==='undoBudget')return set('undo');
    if(el.dataset.stepYear)return set('year',state.year+Number(el.dataset.stepYear),'#year');
    if(el.dataset.pickDecile)return set('decile',String(state.decile)===el.dataset.pickDecile?all:el.dataset.pickDecile);
    if(el.dataset.relax)return set(el.dataset.relax,all,'#content');
    if(el.dataset.crossAxis)return set('trendView',el.dataset.crossAxis,'#content');
    if(el.dataset.money)return set('price',el.dataset.money==='fixed'?(lastFixed||choices.price[1]):0);
    if(el.id==='searchPlace'){
      if(!$('provinceSearch').hidden)return closePlaces();
      $('provinceSearch').hidden=false;
      el.setAttribute('aria-expanded','true');
      findPlaces();
      return $('placeQuery').focus();
    }
    if(el.dataset.place)return set('province',el.dataset.place,'#province');
    if(el.id==='export'){
      const rows=provincialRows(),hidden=rows.filter(r=>!r.n).length;
      $('exportMeaning').open=false;
      $('exportScope').textContent=[title(state.province),areas[state.area],state.decile===all?'همهٔ دهک‌ها':'دهک '+fmt(state.decile),yearText(state.year),priceText()].join('، ');
      $('exportRows').textContent=fmt(rows.length)+' ردیف استانی'+(hidden?' · '+fmt(hidden)+' ردیف بدون رقم به دلیل نمونهٔ ناکافی':'');
      return $('budgetExport').showModal();
    }
    if(el.closest('#budgetExport')&&el.dataset.action){
      $('budgetExport').close();
      return download(el.dataset.action==='summary');
    }
    if(el.dataset.jump){
      return set('trendView',el.dataset.jump==='annualYears'?'year':'decile','[data-jump="'+el.dataset.jump+'"]');
    }
    if(el.dataset.action==='map')return set('geoView','map','[data-action=map]');
    if(el.dataset.action==='ranking'){
      set('geoView','rank','[data-action=ranking]');
      if(e.detail===0)document.querySelector('.ranking button')?.focus({preventScroll:true});
      return;
    }
    if(el.id==='about') return $('method').showModal();
    if(el.id==='close') return $('method').close();
    for(const k of ['tab','area','province','year','decile','group','sort']){
      const val=el.dataset[k];
      if(val==null) continue;
      const selection=['decile','province'].includes(k)&&val===String(state[k])?all:val;
      const container=el.closest('#map')?'#map ':el.closest('.ranking')?'.ranking ':'';
      return set(k,selection,container+'[data-'+k+'="'+val+'"]');
    }
  });
  document.addEventListener('keydown',e=>{
    if(e.target.matches('#budgetTabs a,#budgetViews a')&&['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
      e.preventDefault();
      const links=Array.from(e.target.parentElement.querySelectorAll('a'));
      const index=links.indexOf(e.target),count=links.length;
      const next=e.key==='Home'?0:e.key==='End'?count-1:(index+(e.key==='ArrowRight'?-1:1)+count)%count;
      links[next].focus();
      return;
    }
    if (e.target.matches('#map path') && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      moveOnMap(e.target,e.key);
      return;
    }
    if(e.target.matches('path[data-province]')&&['Enter',' '].includes(e.key)) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    }
    if(e.key==='Escape') $('tip').hidden=true;
  });
  const tip=$('tip');
  document.addEventListener('focusin',e=>{
    if (e.target.matches('#map path')) {
      $('map').querySelector('[tabindex="0"]').tabIndex=-1;
      e.target.tabIndex=0;
    }
    // Native tab scrolling can leave the sort button behind the sticky province.
    if (e.target.matches('button[data-sort]:not([data-sort="province"])')) {
      const pane=e.target.closest('.scroll');
      const left=pane.getBoundingClientRect().left+6;
      const right=pane.querySelector('th').getBoundingClientRect().left-6;
      const box=e.target.getBoundingClientRect();
      if (box.left<left) pane.scrollLeft+=box.left-left;
      else if (box.right>right) pane.scrollLeft+=box.right-right;
    }
  });
  function tooltip(e) {
    const target=e.target.closest('[data-tip]');
    const readout=$('provinceReadout');
    if(target&&readout&&readout.textContent!==target.dataset.tip) readout.textContent=target.dataset.tip;
    if (!target || e.pointerType==='touch') {tip.hidden=true;return;}
    const r=target.getBoundingClientRect();
    const [x,y]=e.type==='focusin'?[r.left+r.width/2,r.top]:[e.clientX,e.clientY];
    tip.textContent=target.dataset.tip;
    tip.hidden=false;
    tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,x-tip.offsetWidth/2))+'px';
    tip.style.top=(y<tip.offsetHeight+22?y+18:y-tip.offsetHeight-14)+'px';
  }
  function resetReadout(){
    const readout=$('provinceReadout');
    if(readout)readout.textContent=document.querySelector('.map-panel [data-tip][aria-pressed=true]')?.dataset.tip||'انتخاب استان آن را در مقایسه با کل استان‌ها برجسته می‌کند.';
  }
  document.addEventListener('pointerout',e=>{if(e.target.closest('[data-tip]')&&!e.relatedTarget?.closest?.('[data-tip]'))resetReadout()});
  document.addEventListener('focusout',e=>{if(e.target.closest('[data-tip]'))resetReadout()});
  document.addEventListener('pointermove',tooltip);
  document.addEventListener('focusin',tooltip);
  for(const name of ['scroll','focusout','pointerleave']) document.addEventListener(name,()=>tip.hidden=true,true);
}
async function load(url) {
  const res=await fetch(url);
  if (!res.ok) throw new Error(res.statusText);
  return res.json();
}
async function start() {
  const prices=window.Inflation?.ready.catch(()=>null);
  [payload,paths]=await Promise.all([load('/api/rollups'),load('/iran.json').then(project).catch(()=>null)]);
  for (const row of payload.rows) index.set(keyFor(row),row);
  years=[...new Set(payload.rows.map(r=>r.year))].sort((a,b)=>b-a);
  if (!years.length || !index.has([years[0],all,all,all].join('/'))) throw new Error('Empty survey');
  defaults={year:years[0],base:years[1]??null,price:0,area:all,province:all,decile:all,group:'expense',metric:'net',tab:'home',sort:'net',order:'desc'};
  defaults.geoView='map';defaults.trendView='year';
  let priceYears=[];
  if (await prices && years.every(y=>Inflation.years.includes(y))) priceYears=Inflation.years.sort((a,b)=>b-a);
  $('price').innerHTML=selectOptions([0,...priceYears],v=>v?'ثابت '+yearText(v):'قیمت جاری');
  $('price').disabled=!priceYears.length;
  $('priceNotice').textContent='شاخص قیمت برای تعدیل در دسترس نیست. مبلغ‌ها به قیمت جاری نمایش داده می‌شوند.';
  choices={year:years,price:[0,...priceYears],area:Object.keys(areas),province:[all,...provinces],
    decile:[all,...deciles],group:Object.keys(groups),metric:Object.keys(metrics),tab:Object.keys(tabs),
    sort:Object.keys(cols),order:['asc','desc'],geoView:['map','rank'],trendView:['year','decile']};
  readLocation();
  $('year').innerHTML=selectOptions(years);
  $('province').innerHTML=selectOptions([all,...provinces.slice().sort((a,b)=>rawNames[a].localeCompare(rawNames[b],'fa'))],title);
  $('decileButtons').innerHTML=deciles.map(v=>`<button type="button" data-pick-decile="${v}" aria-label="دهک ${fmt(v)}">${fmt(v)}</button>`).join('');
  $('price').options[0].hidden=true;
  $('notes').innerHTML=payload.notes.map(t=>`<p>${escapeHTML(t.replace('ارقام، میانگین','ارقام اولیه، میانگین'))}</p>`).join('')+
    '<p>در حالت قیمت ثابت، مبلغ هر سال در نسبت میانگین شاخص سال انتخابی به میانگین شاخص همان سال ضرب می‌شود. از شاخص کل قیمت مصرف‌کنندهٔ کشور برای همهٔ مناطق و اقلام استفاده می‌شود. سهم‌ها، دهک‌بندی و وزن نمونه تغییر نمی‌کنند. <a href="/inflation.html">جدول شاخص‌ها و نرخ‌های تورم</a></p>'+
    '<p>نمایش مبلغ‌ها به میلیون تومان است. هر میلیون تومان معادل ده میلیون ریال است. در CSV چهار جزء H04 جداگانه هم آمده‌اند و نباید با جمع اصلی دوباره جمع شوند. در هر جزء، اگر هیچ کدی دست‌کم پنج خانوار گزارش‌دهنده نداشته باشد، رقم پنهان است.</p>'+
    '<p>برای کمتر از ۵ خانوار، عدد نمایش داده نمی‌شود. علامت ستاره یعنی تعداد نمونه کمتر از ۳۰ خانوار است.</p>'+
    '<p>خروجی CSV جدول استان‌ها را برای سال، محل سکونت و دهک انتخابی به ریال نشان می‌دهد. در ردیف‌های با کمتر از ۵ نمونه، رقم‌ها نمایش داده نمی‌شوند. برای بازسازی میانگین‌ها، وزن درآمد را برای منابع درآمد و جمع وزن را برای سایر شاخص‌ها به کار ببرید.</p>';
  $('coverage').textContent='سال‌های در دسترس '+years.slice().reverse().map(yearText).join('، ');
  $('filters').hidden=false;
  $('budgetFilters').removeAttribute('aria-busy');
  $('about').disabled=false;
  bind();
  render();
}
const requestedTab=new URLSearchParams(location.search).get('tab');
syncBudgetTabs(Object.hasOwn(tabs,requestedTab)?requestedTab:'home',false);
start().catch(e=>{
  $('budgetFilters').removeAttribute('aria-busy');
  console.error(e);
  $('content').innerHTML='<div class="empty">داده‌ها بارگذاری نشدند. اتصال به سرویس را بررسی کنید. <button id="retry">تلاش دوباره</button></div>';
  $('retry').onclick=()=>location.reload();
});
