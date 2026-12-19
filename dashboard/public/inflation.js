'use strict';
window.Inflation = (() => {
  const indices = new Map();
  const yearText = year => year.toLocaleString('fa-IR', {useGrouping:false});
  // Share one load between consumers, and skip it for shares and quantities.
  let pending;
  const load = () => fetch('/cpi.json', {signal:AbortSignal.timeout?.(10000)})
    .then(r => {
      if (!r.ok) throw new Error('CPI unavailable');
      return r.json();
    }).then(data => {
      for (const {year,index} of data.annual) {
        if (!Number.isInteger(year) || !Number.isFinite(index) || index <= 0 || indices.has(year))
          throw new Error('Invalid annual CPI');
        indices.set(year,index);
      }
      if (!indices.size) throw new Error('Empty annual CPI');
      return data;
    });
  function factor(year,price) {
    if (!price) return 1;
    if (!indices.has(price) || !indices.has(year)) throw new Error('Missing annual CPI');
    return indices.get(price)/indices.get(year);
  }
  const scale = (value,k) => Number.isFinite(value) ? value*k : value;
  function adjust(data,price) {
    if (!price || data.unit !== 'تومان جاری') return data;
    const unit='تومان ثابت '+yearText(price);
    const series=data.series.map(s=>({...s,points:s.points.map(p=>({
      ...p, value:scale(p.value,factor(p.year,price))
    }))}));
    return {...data, unit, series, subtitle:data.subtitle.replace(data.unit,unit),
      notes:[...data.notes,'تعدیل به قیمت سال '+yearText(price)+' با میانگین ۱۲ ماه شاخص کل قیمت مصرف‌کنندهٔ کشور انجام شده است. شاخص مرکز آمار ایران برای همهٔ استان‌ها، دهک‌ها و اقلام یکسان به کار رفته است.']};
  }
  function row(raw,price) {
    if (!price) return raw;
    const k=factor(raw.year,price);
    const convert=x=>scale(x,k);
    const result={...raw};
    for (const key of ['net','gross','income','housing','energy','water_services','energy_fees']) {
      if (key in raw) result[key]=convert(raw[key]);
    }
    for (const key of ['expense','sources']) if (raw[key]) result[key]=raw[key].map(convert);
    return result;
  }
  return {get ready(){return pending ??= load();},get years(){return [...indices.keys()]},factor,adjust,row};
})();
