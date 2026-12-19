// Classic script. Values are already in the selected price year and basis.
(() => {
  'use strict';
  const signs = ['+', '-', '='];
  const movement = {'+':'بیشتر', '-':'کمتر', '=':'برابر'};
  const action = {'+':'افزایش', '-':'کاهش', '=':'ثبات'};
  const direction = (x, y) => y > x ? '+' : y < x ? '-' : '=';
  const quantityTitle = (s, q) => 'سهم ' + movement[s] + '، مقدار ' + movement[q];
  const follow = {
    '++':'آیا خانوارهای بیشتری این قلم را گزارش کرده‌اند یا مقدار تأمین هر گزارش‌دهنده بالا رفته است؟',
    '+-':'در همین دوره، مقدار تأمین کالاهای جایگزین چه تغییری کرده است؟',
    '+=':'با تأمین همان مقدار، سهم کدام هزینه‌های دیگر کمتر شده است؟',
    '-+':'آیا ترکیب یا شیوهٔ تأمین کالاها تغییر کرده است؟',
    '--':'کاهش مقدار به این قلم محدود است یا در کالاهای مشابه هم دیده می‌شود؟',
    '-=':'آیا سهم این قلم در همهٔ دهک‌ها کمتر شده است؟',
    '=+':'کدام گروه با همان سهم از بودجه مقدار بیشتری تأمین کرده است؟',
    '=-':'در کدام دهک‌ها سهم برابر با تأمین مقدار کمتر همراه بوده است؟',
    '==':'آیا تفاوت میان دهک‌ها در میانگین کل پنهان مانده است؟'
  };

  // The two products in scripts/combo_atlas.py are A = E × S / 100 = Q × U.
  // Opposite signs of the factors allow every direction for their product.
  const budget = {
    '++':'درآمد و کل هزینهٔ خالص هر دو بیشتر شده‌اند. تغییر فاصلهٔ آن‌ها به میزان افزایش هر یک بستگی دارد.',
    '+-':'درآمد بالا رفته و کل هزینهٔ خالص پایین آمده است. تفاضل این دو بیشتر شده، ولی ممکن است هنوز منفی باشد.',
    '+=':'کل هزینهٔ خالص تغییری نکرده و با افزایش درآمد، تفاضل درآمد و هزینه بیشتر شده است.',
    '-+':'درآمد کمتر و کل هزینهٔ خالص بیشتر شده است. تفاضل درآمد و هزینه کاهش یافته است.',
    '--':'درآمد و کل هزینهٔ خالص هر دو افت کرده‌اند. برای سنجش تغییر فاصلهٔ آن‌ها باید افت مبلغ هر دو را مقایسه کرد.',
    '-=':'درآمد کاهش یافته و کل هزینهٔ خالص تغییری نکرده است.',
    '=+':'با درآمد یکسان، کل هزینهٔ خالص بالاتر رفته است.',
    '=-':'با درآمد یکسان، کل هزینهٔ خالص پایین آمده است.',
    '==':'میانگین درآمد و کل هزینهٔ خالص در دو سال برابر است. ترکیب هزینه‌ها می‌تواند متفاوت باشد.'
  };
  const share = {
    '+++':'مبلغ قلم سریع‌تر از کل هزینهٔ خالص رشد کرده و سهمش بالا رفته است.',
    '+-+':'با وجود افزایش مبلغ قلم، کل هزینهٔ خالص سریع‌تر رشد کرده و سهم قلم کمتر شده است.',
    '+--':'مبلغ قلم کمتر و کل هزینهٔ خالص بیشتر شده است. هر دو تغییر سهم را کاهش داده‌اند.',
    '+-=':'مبلغ قلم یکسان است و افزایش کل هزینهٔ خالص سهم آن را کمتر کرده است.',
    '+=+':'مبلغ قلم و کل هزینهٔ خالص هم‌نرخ رشد کرده‌اند و سهم یکسان است.',
    '-++':'مبلغ قلم بیشتر و کل هزینهٔ خالص کمتر شده است. هر دو تغییر سهم را بالا برده‌اند.',
    '-+-':'با وجود افت مبلغ قلم، کل هزینهٔ خالص سریع‌تر کاهش یافته و سهم قلم بیشتر شده است.',
    '-+=':'مبلغ قلم یکسان است و کاهش کل هزینهٔ خالص سهم آن را بالا برده است.',
    '---':'مبلغ قلم سریع‌تر از کل هزینهٔ خالص افت کرده و سهم کمتری از بودجه گرفته است.',
    '-=-':'مبلغ قلم و کل هزینهٔ خالص هم‌نرخ افت کرده‌اند و سهم یکسان است.',
    '=++':'با کل هزینهٔ خالص یکسان، افزایش مبلغ قلم با کاهش هم‌اندازهٔ مجموع سایر هزینه‌ها همراه است.',
    '=--':'با کل هزینهٔ خالص یکسان، کاهش مبلغ قلم با افزایش هم‌اندازهٔ مجموع سایر هزینه‌ها همراه است.',
    '===':'کل هزینهٔ خالص، سهم و مبلغ قلم در دو سال برابرند.'
  };
  const unit = {
    '+++':'مقدار تأمین و ارزش هر کیلو هر دو بالا رفته‌اند و مبلغ قلم بیشتر شده است.',
    '+-+':'رشد مقدار بیش از آن بوده که افت ارزش هر کیلو آن را جبران کند. مبلغ بالاتر رفته است.',
    '+--':'مقدار بیشتری با مبلغ کمتر تأمین شده است. ارزش هر کیلو کاهش یافته است.',
    '+-=':'با همان مبلغ، مقدار بیشتری تأمین شده و ارزش هر کیلو پایین آمده است.',
    '+=+':'ارزش هر کیلو یکسان است و مبلغ هم‌نرخ با مقدار رشد کرده است.',
    '-++':'در پایان دوره برای مقدار کمتری از این قلم، مبلغ بیشتری ثبت شده است.',
    '-+-':'با وجود افزایش ارزش هر کیلو، افت مقدار به اندازه‌ای بوده که مبلغ هم کم شده است.',
    '-+=':'با همان مبلغ، مقدار کمتری تأمین شده و ارزش هر کیلو بالا رفته است.',
    '---':'مقدار تأمین و ارزش هر کیلو هر دو کمتر شده‌اند و مبلغ قلم پایین آمده است.',
    '-=-':'ارزش هر کیلو یکسان است و مبلغ هم‌نرخ با مقدار کاهش یافته است.',
    '=++':'مقدار تأمین یکسان است و مبلغ هم‌نرخ با ارزش هر کیلو افزایش یافته است.',
    '=--':'مقدار تأمین یکسان است و مبلغ هم‌نرخ با ارزش هر کیلو کاهش یافته است.',
    '===':'مقدار تأمین، ارزش هر کیلو و مبلغ قلم در دو سال برابرند.'
  };
  function explain(key) {
    const [i,e,s,q,a,u] = key;
    const lines = [];
    for (const [table,pair,label] of [[share,e+s,'کل هزینهٔ خالص و سهم'],[unit,q+u,'مقدار تأمین و ارزش هر کیلو']]) {
      if (!table[pair+a]) {
        const required = signs.find(d => table[pair+d]);
        lines.push('جهت تغییر ' + label + ' مستلزم ' + action[required] + ' مبلغ قلم است.');
      }
    }
    if (lines.length) return {
      key, possible:false, title:'ناسازگار با تعریف شاخص‌ها', lines,
      question:'آیا مبلغ، سهم و مقدار برای یک قلم، یک جمعیت و یک دوره محاسبه شده‌اند؟'
    };
    return {key, possible:true, title:quantityTitle(s,q),
      lines:[budget[i+e],share[e+s+a],unit[q+u+a]], question:follow[s+q]};
  }
  function cases() {
    let keys = [''];
    for (let n=0; n<6; n++) keys = keys.flatMap(k => signs.map(d => k+d));
    return keys.map(explain);
  }

  const finite = Number.isFinite;
  const numerals = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:2});
  const number = x => numerals.format(Math.abs(x));
  const year = y => String(Number(y)).replace(/\d/g, d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  function absolute(x) {
    return Math.abs(x) > 0 && Math.abs(x) < .005 ? 'کمتر از ۰٫۰۱' : number(x);
  }
  function amount(x) {
    return (x < 0 ? 'منفی ' : '') + absolute(x);
  }
  function change(name,x,y,isShare=false) {
    if (x===y) return name+' در دو سال برابر است';
    const verb = y>x ? 'بیشتر شده است' : 'کمتر شده است';
    if (isShare) return name+' '+absolute(y-x)+' واحد درصد '+verb;
    // For a nonpositive base or a sign reversal, report levels, never a rate.
    const pct = x>0 && y>=0 ? 100*((y-x)/x) : null;
    if (!finite(pct)) return name+' از '+amount(x)+' به '+amount(y)+' تومان رسیده است';
    return name+' '+absolute(pct)+' درصد '+verb;
  }

  // A reversal outside the endpoints is more informative than two local slopes.
  // Only compare growth rates across consecutive years on a positive scale.
  function path(points,indices) {
    if (points.length<3) return '';
    const names = ['درآمد','کل هزینهٔ خالص','سهم','مقدار تأمین','مبلغ قلم','ارزش هر کیلو'];
    const units = ['تومان','تومان','درصد','کیلوگرم','تومان','تومان'];
    const consecutive = points.every((p,j)=>!j || p.year===points[j-1].year+1);
    let acceleration = '';
    for (const i of indices) {
      const xs = points.map(p=>p.values[i]);
      if (!xs.every(finite)) continue;
      const first=xs[0], last=xs.at(-1), max=Math.max(...xs), min=Math.min(...xs);
      const above=max-Math.max(first,last), below=Math.min(first,last)-min;
      if (above>0 || below>0) {
        const top=above>=below, peak=top ? max : min;
        const when=year(points[xs.indexOf(peak)].year);
        return names[i]+' در '+when+' به '+amount(peak)+' '+units[i]+' رسید و تا '+year(points.at(-1).year)+' '+(top?'کاهش':'افزایش')+' یافت.';
      }
      if (acceleration || !consecutive) continue;
      const [a,b,c]=xs.slice(-3);
      if (i!==2 && Math.min(a,b,c)<=0) continue;
      const rate=(x,y)=>i===2 ? y-x : 100*((y-x)/x);
      const prev=rate(a,b), now=rate(b,c);
      // Editorial threshold for mentioning the last two changes, never for signs.
      if (!finite(prev) || !finite(now) || prev*now<=0 || Math.abs(now-prev)<(i===2 ? 1 : 5)) continue;
      const measure=i===2?' واحد درصد':' درصد';
      acceleration='میزان '+(now>0?'رشد':'افت')+' '+names[i]+' از '+absolute(prev)+measure+' در '+
        year(points.at(-2).year)+' به '+absolute(now)+measure+' در '+year(points.at(-1).year)+' رسید.';
    }
    return acceleration;
  }

  function read(series,{price=0,basis='household'}={}) {
    const points=[...series.points].sort((a,b)=>a.year-b.year);
    const first=points[0], last=points.at(-1), income=series.income;
    const small=points.some(p=>p.small);
    const warnings=[];
    if (small) warnings.push('نمونه در بخشی از دوره کوچک است. تغییرها را با احتیاط بخوانید.');
    if (!first || first.year===last.year) return {
      title:'برای مقایسه دو سال لازم است',lines:warnings,
      question:'کدام سال دیگر برای این قلم داده دارد؟'
    };
    const x=first.values, y=last.values;
    const usable=i=>finite(x[i]) && finite(y[i]);
    const denominator=income ? 0 : 1;
    const withShare=usable(2) && [x,y].every(v=>v[denominator]>0);
    const withQty=!income && usable(3) && Math.min(x[3],y[3])>=0;
    const withUnit=withQty && Math.min(x[3],y[3])>0 && usable(5) && usable(4);
    const span='از '+year(first.year)+' تا '+year(last.year);
    const scope=(basis==='person'?'هر نفر':'هر خانوار')+(price?' به قیمت ثابت '+year(price):' به قیمت جاری');
    const lines=[];
    if (!usable(4)) {
      const gap=[first,last].filter(p=>!finite(p.values[4])).map(p=>year(p.year)).join(' و ');
      return {title:'مقایسهٔ مبلغ قلم ممکن نیست',lines:['برای '+gap+' مبلغ قابل نمایش نیست. سال دیگری جایگزین نشده است.',...warnings],
        question:'در کدام دو سال این قلم با پوشش یکسان گزارش شده است؟'};
    }
    const summary=[];
    if (usable(0)) summary.push(change('درآمد',x[0],y[0]));
    if (usable(1)) summary.push(change('کل هزینهٔ خالص',x[1],y[1]));
    if (summary.length<2) warnings.push('برای بخشی از بودجه، مقایسهٔ دو سال ممکن نیست.');
    lines.push(span+'، برای '+scope+'، '+(summary.join(' و ') || change('مبلغ قلم',x[4],y[4]))+'.');
    const s=withShare?direction(x[2],y[2]):null, q=withQty?direction(x[3],y[3]):null, a=direction(x[4],y[4]);
    const title=withShare && withQty ? quantityTitle(s,q)
      : 'مبلغ '+movement[a]+(withShare?'، سهم '+movement[s]:withQty?'، مقدار '+movement[q]:'');
    const shareName=income?'سهم از کل درآمد':'سهم از کل هزینهٔ خالص';
    let comparison=withShare ? change(shareName,x[2],y[2],true) : '';
    if (!withShare) warnings.push('سهم این قلم از '+(income?'درآمد':'هزینهٔ خالص')+' در دو سال قابل مقایسه نیست.');
    if (withQty) {
      if (comparison) comparison+=s+q==='+-' || s+q==='-+' ? '، اما ' : ' و ';
      const quantity='مقدار تأمین سالانهٔ '+(basis==='person'?'هر نفر':'هر خانوار');
      if (q==='=') comparison+=quantity+' در هر دو سال '+absolute(x[3])+' کیلوگرم بود';
      else if (absolute(x[3])===absolute(y[3])) comparison+=quantity+' '+absolute(y[3]-x[3])+' کیلوگرم '+movement[q]+' شد';
      else comparison+=quantity+' از '+absolute(x[3])+' به '+absolute(y[3])+' کیلوگرم رسید';
    } else if (!income && (finite(x[3]) || finite(y[3]))) {
      warnings.push('مقدار تأمین در یکی از دو سال قابل نمایش نیست.');
    }
    if (comparison) lines.push(comparison+'.');
    const total=series.id==='income' || series.id==='net';
    if (summary.length && !total) {
      let spending=change('مبلغ قلم',x[4],y[4]);
      if (withUnit) spending+=' و '+change('ارزش هر کیلو',x[5],y[5]);
      lines.push(spending+'.');
    }
    if (withQty && !withUnit) warnings.push('ارزش هر کیلو برای مقایسهٔ دو سال در دسترس نیست.');
    const selected=[...(withQty?[3]:[]),...(withShare?[2]:[]),4,...(withUnit?[5]:[]),0,1].filter(usable);
    const middle=points.slice(1,-1);
    if (middle.some(p=>selected.some(i=>!finite(p.values[i])))) warnings.push('برای بعضی سال‌های میانی دادهٔ کامل نداریم.');
    let question=total?'کدام اجزا بیشترین تغییر را در این دوره داشته‌اند؟'
      :income?'سهم سایر منابع درآمد در همین دوره چه تغییری کرده است؟'
      :withQty && withShare?follow[s+q]:'آیا تغییر مبلغ این قلم در دهک‌های دیگر هم دیده می‌شود؟';
    if (!income && withShare && withUnit && [x,y].every(v=>[1,2,3,4,5].every(i=>v[i]>0))) {
      const key=x.map((v,i)=>usable(i)?direction(v,y[i]):'=').join('');
      const result=explain(key);
      if (!result.possible) {
        warnings.push('جهت تغییرها با روابط سهم و ارزش واحد سازگار نیست. دقت اعداد و پوشش را بررسی کنید.');
        question=result.question;
      } else if (s!==a || q!==a) {
        // Explain an apparent contradiction. A change in share alone says
        // nothing about the direction of expenditure or physical quantity.
        lines.push(result.lines[s!==a?1:2]);
      }
    }
    const detail=path(points,selected);
    if (detail) lines.push(detail);
    return {title,lines:[...lines,...warnings],question};
  }
  window.ComboReading = {read,cases};
})();
