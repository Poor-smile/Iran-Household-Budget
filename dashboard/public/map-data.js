// Transform a province-split trends response after any price adjustment.
window.MapData = (() => {
  'use strict';
  const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

  function observation(point) {
    const {value, n, reporters, reason} = point ?? {};
    const shortSample = Number.isFinite(n) && n < 5;
    const shortReports = Number.isFinite(reporters) && reporters < 5;
    const hidden = shortSample || shortReports || n === null;
    const level = !hidden && Number.isFinite(value) ? value : null;
    const notes = reason ? [reason] : [];
    if (level === null && !reason) {
      if (shortSample) notes.push('کمتر از پنج خانوار');
      else if (shortReports) notes.push('کمتر از پنج خانوار گزارش‌دهنده');
      else notes.push('داده‌ای برای این سال در دسترس نیست.');
    }
    if (n >= 5 && n < 30) notes.push('نمونه کمتر از ۳۰ خانوار است.');
    if (!hidden && reporters >= 5 && reporters < 30) {
      notes.push('کمتر از ۳۰ خانوار گزارش‌دهنده است.');
    }
    return {
      value: level,
      n: Number.isFinite(n) && !shortSample ? n : null,
      reporters: !hidden && Number.isFinite(reporters) ? reporters : null,
      reason: notes.join(' ')
    };
  }

  function prepare(response, provinces, mode = 'level') {
    if (!['level', 'change', 'previous'].includes(mode)) {
      throw new RangeError('حالت نمایش نقشه معتبر نیست.');
    }
    const years = [...response.years].sort((a, b) => a - b);
    const unit = mode !== 'level' && response.unit === 'درصد' ? 'واحد درصد' : response.unit;
    const labels = new Map(provinces.map(p => [Number(p.id), p.label]));
    const data = new Map(response.series.map(series => [
      Number(series.id), new Map(series.points.map(p => [p.year, observation(p)]))
    ]));
    let min = null, max = null;
    const frames = years.map(year => {
      const baseYear = mode === 'previous' ? (years.includes(year - 1) ? year - 1 : null) : years[0];
      const rows = Array.from({length: 31}, (_, id) => {
        const label = labels.get(id) ?? ('استان ' + fa(id));
        const points = data.get(id);
        const selected = points !== undefined;
        const current = points?.get(year) ?? observation(null);
        const {value, n, reporters} = current;
        const reference = points?.get(baseYear);
        const base = reference?.value ?? null;
        const delta = value !== null && base !== null ? value - base : null;
        const display = mode === 'level' ? value : delta;
        if (display !== null) {
          min = min === null ? display : Math.min(min, display);
          max = max === null ? display : Math.max(max, display);
        }
        let reason = selected ? current.reason : 'این استان انتخاب نشده است.';
        if (selected && value !== null && year !== baseYear) {
          let comparison = '';
          if (baseYear === null) {
            comparison = 'سال تقویمی قبل (' + fa(year - 1) + ') انتخاب نشده است.';
          } else if (reference?.reason || base === null) {
            comparison = 'سال مبنا (' + fa(baseYear) + ')، ' +
              (reference?.reason || 'داده‌ای در دسترس نیست.');
          }
          reason = [reason, comparison].filter(Boolean).join(' ');
        }
        return {id, label, value, base, delta, display, n, reporters, reason, selected};
      });
      return {year, baseYear, rows};
    });
    return {years, unit, min, max, frames};
  }

  return {prepare};
})();
