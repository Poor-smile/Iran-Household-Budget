// Reuse the survey engine's weighted means, denominators and disclosure rules.
// Only monetary columns arrive in current tomans. Do not divide by ten again.
window.reportSource = (() => {
  'use strict';
  const metrics = {
    1:0, 61:3, 62:3, 66:5, 67:4, 68:4, 69:4, 70:4, 75:0,
    76:3, 77:3, 78:3, 79:3, 80:3, 106:4, 138:3
  };
  const units = {0:'تومان', 3:'کیلوگرم', 4:'تومان', 5:'تومان برای هر کیلوگرم'};
  const supported = Object.freeze(Object.keys(metrics).map(Number));
  const badResponse = 'داده‌های دریافتی با دامنهٔ گزارش سازگار نیستند.';
  const cache = new Map(), pending = new Map();
  let queue = Promise.resolve();

  async function fetchJSON(url) {
    for (let attempt=0; ; attempt++) {
      const response = await fetch(url, {signal:AbortSignal.timeout?.(30000)});
      if (!attempt && response.status === 503) {
        const delay = Number(response.headers?.get('Retry-After') || 1);
        if (Number.isFinite(delay) && delay >= 0 && delay <= 10) {
          await new Promise(resolve => setTimeout(resolve, delay*1000));
          continue;
        }
      }
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) throw new Error(data?.error || 'دریافت داده‌های گزارش ممکن نشد.');
      return data;
    }
  }

  // Related reports reuse the same unadjusted series. Serialize cache misses
  // so opening several reports does not flood the single-core service.
  function read(url, parse) {
    if (cache.has(url)) {
      const value = cache.get(url);
      cache.delete(url);
      cache.set(url,value);
      return Promise.resolve(value);
    }
    if (pending.has(url)) return pending.get(url);
    const task = queue.then(() => fetchJSON(url)).then(parse).then(value => {
      cache.set(url,value);
      if (cache.size > 16) cache.delete(cache.keys().next().value);
      return value;
    }).finally(() => pending.delete(url));
    pending.set(url,task);
    queue = task.catch(() => {});
    return task;
  }

  function indices(data) {
    const result = {};
    for (const {year,index} of data.annual || []) {
      if (!Number.isInteger(year) || !Number.isFinite(index) || index <= 0 || year in result)
        throw new Error('شاخص سالانهٔ قیمت معتبر نیست.');
      result[year] = index;
    }
    if (!Object.keys(result).length) throw new Error('شاخص سالانهٔ قیمت در دسترس نیست.');
    return Object.freeze(result);
  }

  function numbers(list) {
    if (!Array.isArray(list) || !list.every(Number.isInteger) || new Set(list).size !== list.length)
      throw new Error('سال، استان یا دهک گزارش معتبر نیست.');
    return [...list].sort((a,b) => a-b);
  }

  async function load({id,items,years,provinces=[],areas=[],deciles=[],basis,price}) {
    if (!supported.includes(id)) throw new Error('محاسبهٔ این گزارش با این منبع ممکن نیست.');
    if (id === 61) basis = 'person';
    if (id === 1 || id === 62) basis = 'household';
    const metric = metrics[id];
    if (metric === 0) items = ['income'];
    if (!Array.isArray(items) || !items.length || !items.every(x => typeof x === 'string' && /^[a-zA-Z0-9_]+$/.test(x)))
      throw new Error('برای گزارش یک قلم یا سبد معتبر انتخاب کنید.');
    years = numbers(years);
    provinces = numbers(provinces);
    deciles = numbers(deciles);
    if (!years.length || !['person','household'].includes(basis) || !Array.isArray(areas) ||
        !areas.every(a => a === 'Urban' || a === 'Rural') || new Set(areas).size !== areas.length)
      throw new Error('دوره، مبنای گزارش یا نوع سکونت معتبر نیست.');
    const cpi = await read('/cpi.json',indices);
    if (!Number.isInteger(price) || !cpi[price] || years.some(y => !cpi[y]))
      throw new Error('برای محاسبهٔ قیمت ثابت به شاخص سالانهٔ کامل نیاز است.');

    function request(places, period, split) {
      const query = new URLSearchParams({
        items:items.join(','), years:period.join(','), provinces:places.join(',') || 'all',
        areas:areas.length === 1 ? areas[0] : 'all', deciles:deciles.join(',') || 'all', basis, split
      });
      return read('/api/combined?' + query.toString().replaceAll('%2C',','), data => {
        const expected = split === 'none' ? ['all'] :
          (places.length ? places : Array.from({length:31},(_,i) => i)).map(String);
        if (!Array.isArray(data.series) || data.series.length !== expected.length ||
            !data.series.every((row,i) => row.id === expected[i] && Array.isArray(row.points) &&
              row.points.length === period.length && row.points.every((p,j) =>
                p.year === period[j] && Array.isArray(p.values) && p.values.length === 6 &&
                p.values.every(v => v === null || Number.isFinite(v))))) throw new Error(badResponse);
        if (metric !== 0 && data.series.some(row => row.income))
          throw new Error('این گزارش به اقلام هزینه نیاز دارد.');
        return data.series;
      });
    }

    function adjust(row) {
      return {...row,points:row.points.map(point => {
        const factor = cpi[price]/cpi[point.year];
        const values = point.values.map((v,i) =>
          v === null || i === 2 || i === 3 ? v : v*factor);
        return {...point,values};
      })};
    }

    const [selected] = await request(provinces,years,'none');
    const [national] = await request([],years,'none');
    const regions = years.length > 1 ?
      await request(provinces,[years[0],years.at(-1)],'province') : [];
    return {
      series:adjust(selected), country:adjust(national), provs:regions.map(adjust),
      metric, unit:units[metric], basis, cpi
    };
  }
  return Object.freeze({supported,load});
})();
