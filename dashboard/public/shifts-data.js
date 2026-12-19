// Annual, aggregate-only data for the basket-change view.
(() => {
  'use strict';

  // The production server admits one large query at a time. An HTTP abort
  // cannot stop an SQLite query already running there, so drain that response
  // before starting the next one, even if its last viewer has moved on.
  let heavyTail = Promise.resolve();
  let busyUntil = 0;
  const cancelled = () => new DOMException('درخواست لغو شد.', 'AbortError');

  function subscribe(promise, signal, release = () => {}) {
    return new Promise((resolve, reject) => {
      function stop() {
        release();
        reject(cancelled());
      }
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop, {once:true});
      promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', stop));
    });
  }

  async function load(url, job) {
    const {signal} = job.controller;
    for (let attempt = 0; ; attempt++) {
      if (job.heavy && busyUntil > Date.now()) {
        await new Promise(resolve => setTimeout(resolve, busyUntil - Date.now()));
      }
      if (signal.aborted) throw cancelled();
      const timer = setTimeout(() => job.controller.abort(), 30000);
      job.running = true;
      try {
        const response = await fetch(url, {signal});
        const data = await Promise.resolve(response.json()).catch(() => null);
        if (response.ok && data) return data;
        const retry = response.headers?.get?.('Retry-After');
        if (job.heavy && response.status === 503 && retry != null) {
          const seconds = Number(retry);
          busyUntil = Date.now() + (Number.isFinite(seconds) ? Math.max(0, seconds) : 5) * 1000;
          if (!attempt && job.users) continue;
        }
        throw Object.assign(new Error(data?.error || 'دریافت داده‌های تجمیعی ممکن نشد.'),
          {status:response.status});
      } catch (error) {
        if (signal.aborted && job.users) throw new Error('زمان دریافت داده‌ها به پایان رسید. دوباره تلاش کنید.');
        throw error;
      } finally {
        clearTimeout(timer);
        job.running = false;
      }
    }
  }

  async function loadGrid(url, job) {
    try {
      return await load(url, job);
    } catch (error) {
      // Only the original local process lacks split=grid. Never fan out a
      // production request or retry a basket validation failure.
      if (window.location?.hostname !== '127.0.0.1' || window.location.port !== '8741' ||
          error.status !== 400 || error.message !== 'نوع مقایسه، شاخص یا مبنا معتبر نیست.') throw error;
    }
    const series = [];
    for (let d=1; d<=10; d++) {
      if (!job.users) throw cancelled();
      const part = url.replace('split=grid','split=province').replace('deciles=all','deciles='+d);
      const result = await load(part, job);
      if (!Array.isArray(result.series)) throw new Error('پاسخ داده‌های تجمیعی کامل نیست.');
      for (const row of result.series) {
        series.push({...row, id:row.id+':'+d, label:row.label+'، دهک '+d.toLocaleString('fa-IR')});
      }
    }
    series.sort((a,b) => Number(a.id.split(':')[0]) - Number(b.id.split(':')[0]));
    return {series};
  }

  function completeGrid(series) {
    const keys = new Set(series.map(row => row.id));
    if (keys.size !== 310 || keys.size !== series.length) return false;
    for (let p=0; p<31; p++) {
      for (let d=1; d<=10; d++) if (!keys.has(p+':'+d)) return false;
    }
    return true;
  }

  function create(catalog) {
    const {validate} = window.CategoryData.create(catalog);
    const index = new Map(catalog.items.map(item => [item.id, item]));
    const years = [...catalog.years].sort((a,b) => a-b);
    const pending = new Map();
    const caches = {none:new Map(), item:new Map(), grid:new Map()};

    // The category validator already resolves nested leaves, gross/net
    // aliases and the original 1404 income fields. Separate income from
    // expenses: incompatibility between them is not double counting.
    function overlap(idsA, idsB) {
      for (const income of [false, true]) {
        const group = ids => [...new Set(ids)].filter(k =>
          index.has(k) && (index.get(k).kind === 'income') === income);
        const a = group(idsA), b = group(idsB);
        if (!a.length || !b.length) continue;
        if (validate(a) || validate(b)) {
          // A selection being edited may already have internal overlap.
          if (a.some(x => b.some(y => validate([x,y])))) return true;
        } else if (validate([...a,...b])) return true;
      }
      return false;
    }

    function request(url, selected, split, heavy, signal) {
      const cache = caches[split];
      if (cache.has(url)) {
        const hit = cache.get(url);
        cache.delete(url);
        cache.set(url, hit);
        return Promise.resolve(hit);
      }
      let job = pending.get(url);
      if (!job) {
        job = {controller:new AbortController(), users:0, running:false, heavy};
        const run = () => split === 'grid' ? loadGrid(url, job) : load(url, job);
        const work = heavy ? heavyTail.then(run) : Promise.resolve().then(run);
        if (heavy) heavyTail = work.then(() => {}, () => {});
        job.promise = work.then(data => {
          if (!Array.isArray(data.series) || !data.series.length ||
              (split === 'grid' && !completeGrid(data.series)) ||
              !data.series.every(s => Array.isArray(s.points) && s.points.length === selected.length &&
                s.points.every((p,i) => p.year === selected[i] && Array.isArray(p.values) &&
                  p.values.length === 6 && p.values.every(x => x === null || Number.isFinite(x))))) {
            throw new Error('پاسخ داده‌های تجمیعی کامل نیست.');
          }
          if (!job.controller.signal.aborted) {
            cache.set(url, data.series);
            if (cache.size > (split === 'none' ? 8 : 2)) cache.delete(cache.keys().next().value);
          }
          return data.series;
        }).finally(() => {
          if (pending.get(url) === job) pending.delete(url);
        });
        pending.set(url, job);
      }
      job.users++;
      return subscribe(job.promise, signal, () => {
        if (--job.users === 0 && !(heavy && job.running)) {
          if (pending.get(url) === job) pending.delete(url);
          job.controller.abort();
        }
      });
    }

    async function read(ids, s, signal, split) {
      if (signal?.aborted) throw cancelled();
      const search = split === 'item', grid = split === 'grid';
      const {from, to, price, areas, basis} = s;
      if (!years.includes(from) || !years.includes(to) || from > to || (split !== 'none' && from === to)) {
        throw new Error('بازهٔ سال‌های مقایسه معتبر نیست.');
      }
      if (!search) {
        const message = validate(ids);
        if (message) throw new Error(message);
      }
      const selected = split === 'none' ? years.filter(y => y >= from && y <= to) : [from, to];
      const list = values => values.length ? [...values].sort((a,b) => a-b).join(',') : 'all';
      const params = new URLSearchParams({
        items:search ? 'all' : ids.join(','), years:selected.join(','), areas, basis,
        provinces:grid ? 'all' : list(s.provinces), deciles:grid ? 'all' : list(s.deciles), split
      });
      const url = '/api/combined?' + params.toString().replaceAll('%2C', ',');
      const data = await request(url, selected, split, split !== 'none' || ids.length > 32, signal);
      if (signal?.aborted) throw cancelled();
      const factors = new Map();
      if (price) {
        try {
          await subscribe(Promise.resolve(window.Inflation.ready), signal);
          for (const year of selected) {
            const factor = window.Inflation.factor(year, price);
            if (!Number.isFinite(factor) || factor <= 0) throw new Error();
            factors.set(year, factor);
          }
        } catch {
          if (signal?.aborted) throw cancelled();
          throw new Error('شاخص قیمت این بازه در دسترس نیست. قیمت جاری را انتخاب کنید.');
        }
      }
      if (signal?.aborted) throw cancelled();
      // Cache only current-price data. Never adjust a cached series in place.
      return data.map(r => ({...r, points:r.points.map(p => ({
        ...p, values:p.values.map((x, i) =>
          x === null || i === 2 || i === 3 || !price ? x : x * factors.get(p.year))
      }))}));
    }

    return {
      series:async (ids, s, signal) => (await read([...ids], s, signal, 'none'))[0],
      discover:(s, signal) => read(null, s, signal, 'item'),
      grid:(ids, s, signal) => read([...ids], s, signal, 'grid'),
      overlap
    };
  }
  window.ShiftsData = {create};
})();
