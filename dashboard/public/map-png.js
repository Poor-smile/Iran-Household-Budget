// Render the selected frame locally. Coordinates match the live map's 430 × 350 viewBox.
(() => {
  'use strict';
  const ink = '#142e31', muted = '#4d6866', green = '#00675e', accent = '#b65329';
  const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const finite = Number.isFinite;
  const missing = fill => !fill || fill.startsWith('url(');
  const caution = row => finite(row.display) && (
    (row.n != null && row.n < 30) || (row.reporters != null && row.reporters < 30) ||
    row.reason?.includes('۳۰ خانوار')
  );

  function amount(value, unit, signed) {
    if (!finite(value)) return '—';
    const digits = unit.includes('تومان') ? 0 : unit === 'کیلوگرم' ? 5 : 2;
    const precision = value && Math.abs(value) < 10 ** -digits
      ? {maximumSignificantDigits: 2} : {maximumFractionDigits: digits};
    return value.toLocaleString('fa-IR', {...precision, signDisplay: signed ? 'exceptZero' : 'auto'});
  }

  function comparison(frame, mode) {
    if (mode === 'level') return 'مقدار در سال ' + fa(frame.year);
    if (frame.baseYear == null) return 'تغییر سالانه در دسترس نیست، سال قبل انتخاب نشده است';
    const basis = mode === 'previous' ? 'تغییر سالانه' : 'تغییر از سال آغاز';
    return basis + '، ' + fa(frame.year) + ' منهای ' + fa(frame.baseYear);
  }

  // Only the legend uses a shortened monetary unit. Match the live scale
  // across all years, even when the displayed year is below the threshold.
  function colorUnit(response, frame, mode, unit) {
    if (!unit.includes('تومان') || !window.MapData) return unit;
    const {min, max} = window.MapData.prepare(response, frame.rows, mode);
    const extent = Math.max(Math.abs(min ?? 0), Math.abs(max ?? 0));
    return (extent >= 1e6 ? 'میلیون ' : extent >= 1e3 ? 'هزار ' : '') + unit;
  }

  window.exportMapPNG = async ({response, frame, mode, unit, regions, legend, focus, legendUnit}) => {
    await document.fonts.ready;
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d');
    const rows = frame.rows.filter(r => r.selected).sort((a, b) =>
      Number(finite(b.display)) - Number(finite(a.display)) ||
      b.display - a.display || a.label.localeCompare(b.label, 'fa')
    );
    const byId = new Map(regions.map(r => [Number(r.id), r]));
    const isFocus = id => focus != null && Number(focus) === Number(id);
    const ranked = rows.filter(r => finite(r.display)).length;
    const side = rows.length > 16;
    const pad = 46, mapW = 972, mapH = mapW * 350 / 430, listW = 428;
    const mapX = pad + (side ? listW + 54 : 0), right = mapX + mapW;
    const width = right + pad;
    const signed = mode !== 'level';
    const keys = [...legend];
    if (regions.some(r => missing(r.fill)) && !keys.some(([fill]) => missing(fill))) {
      keys.push(['url(#mapMissing)', 'بدون داده']);
    }

    function font(size, weight) {
      c.font = weight + ' ' + size + 'px Vazirmatn, Tahoma, sans-serif';
    }
    function text(value, x, y, size, weight, color, align = 'right', limit = width, direction = 'rtl') {
      font(size, weight);
      c.direction = direction;
      c.textBaseline = 'middle';
      c.textAlign = align;
      c.fillStyle = color;
      c.fillText(value, x, y, limit);
    }
    function rect(x, y, w, h, color) {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    }
    function wrap(value, size, weight, limit) {
      font(size, weight);
      const lines = [];
      let line = '';
      for (const word of value.split(/\s+/)) {
        const next = line ? line + ' ' + word : word;
        if (line && c.measureText(next).width > limit) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      if (line) lines.push(line);
      return lines;
    }

    // Measure titles and legend before allocating the final export surface.
    const title = wrap(response.title, 33, 820, width - 2 * pad);
    const scope = wrap(response.scope, 18, 480, width - 2 * pad);
    const basis = response.subtitle.split(' · ')[0];
    const detail = wrap([comparison(frame, mode), basis, unit].join('   •   '), 21, 650, width - 2 * pad);
    const top = 108 + title.length * 52 + detail.length * 37 + scope.length * 31;
    const legends = [];
    font(16, 540);
    let legendX = right, legendY = top + mapH + 58;
    for (const [fill, label] of keys) {
      const w = Math.min(mapW, c.measureText(label).width + 31);
      if (legendX - w < mapX) {
        legendX = right;
        legendY += 34;
      }
      legends.push({fill, label, x: legendX, y: legendY});
      legendX -= w + 23;
    }
    const mapBottom = legendY + 27;
    const columns = side || rows.length < 2 ? 1 : 2;
    const perColumn = Math.ceil(rows.length / columns);
    const rowH = side ? Math.max(29, Math.min(48, (mapBottom - top - 48) / perColumn)) : 35;
    const listTop = side ? top : mapBottom + 14;
    const listBottom = listTop + 48 + perColumn * rowH;
    const footer = Math.max(listBottom, mapBottom) + 22;
    const notes = [];
    if (rows.some(caution)) notes.push('ستاره نشان می‌دهد نمونه یا تعداد گزارش‌دهندگان در یکی از سال‌های مورد بررسی کم است. در مقایسه احتیاط کنید.');
    if (rows.some(r => finite(r.display) && r.reason?.includes('کد'))) {
      notes.push('ترکیب کدهای دارای مشاهده ممکن است بین سال‌ها متفاوت باشد.');
    }
    if (ranked < rows.length) {
      const reasons = new Set(rows.filter(r => !finite(r.display)).map(r => r.reason));
      const explanation = reasons.size === 1 && [...reasons][0] ? [...reasons][0] :
        'دادهٔ کافی برای نمایش این مقدار در دسترس نیست.';
      notes.push('خط تیره به معنی صفر نیست. ' + explanation);
    }
    if (unit.includes('ثابت')) notes.push('تعدیل قیمت بر پایهٔ میانگین سالانهٔ شاخص کل قیمت مصرف‌کنندهٔ کشور انجام شده است.');
    const footerLines = notes.flatMap(note => wrap(note, 16, 500, width - 2 * pad));
    const height = Math.ceil(footer + footerLines.length * 28 + 102);
    const scale = Math.min(2, Math.sqrt(14000000 / (width * height)), 16000 / height);
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    c.scale(scale, scale);
    rect(0, 0, width + 1, height + 1, '#fff');

    // The local brand mark, redrawn as vectors so the PNG has no external assets.
    c.save();
    c.translate(right - 42, 27);
    c.fillStyle = green;
    c.fill(new Path2D('M3 17 21 3l18 14v7L21 10 3 24ZM5 26h8v12H5zM17 17h8v21h-8z'));
    rect(29, 26, 8, 12, '#cd6b40');
    c.restore();
    text('بودجهٔ خانوار ایران    /    نقشهٔ استان‌ها', right - 54, 51, 20, 700, green);
    text(fa(frame.year), pad, 53, 42, 850, green, 'left');
    let y = 110;
    for (const line of title) {
      text(line, right, y, 33, 820, ink, 'right', width - 2 * pad);
      y += 52;
    }
    y -= 7;
    for (const line of detail) {
      text(line, right, y, 21, 650, green, 'right', width - 2 * pad);
      y += 37;
    }
    for (const line of scope) {
      text(line, right, y, 18, 480, muted, 'right', width - 2 * pad);
      y += 31;
    }
    rect(pad, top - 13, width - 2 * pad, 1.5, '#d7e3df');

    // Pattern works for both the province polygons and the legend swatches.
    const tile = document.createElement('canvas');
    tile.width = tile.height = 14;
    const tc = tile.getContext('2d');
    tc.fillStyle = '#eef1f0';
    tc.fillRect(0, 0, 14, 14);
    tc.strokeStyle = '#c9d4d0';
    tc.lineWidth = 2;
    tc.stroke(new Path2D('M-1 15L15 -1M-1 1L1 -1M13 15L15 13'));
    const hatch = c.createPattern(tile, 'repeat');
    function swatch(fill, x, y, size) {
      rect(x, y, size, size, missing(fill) ? hatch : fill);
      c.strokeStyle = '#153f3925';
      c.lineWidth = 1;
      c.strokeRect(x, y, size, size);
    }
    c.save();
    c.translate(mapX, top + 8);
    c.scale(mapW / 430, mapW / 430);
    hatch.setTransform(new DOMMatrix().scale(0.33));
    c.lineJoin = 'round';
    let highlighted;
    for (const region of regions) {
      const path = new Path2D(region.d);
      c.fillStyle = missing(region.fill) ? hatch : region.fill;
      c.fill(path, 'evenodd');
      c.strokeStyle = '#fff';
      c.lineWidth = 0.68;
      c.stroke(path);
      if (isFocus(region.id)) highlighted = path;
    }
    if (highlighted) {
      c.lineWidth = 2.8;
      c.strokeStyle = '#fff';
      c.stroke(highlighted);
      c.lineWidth = 1.55;
      c.strokeStyle = accent;
      c.stroke(highlighted);
    }
    for (const {id, x, y, lines, ink: color, fill} of regions) {
      const size = [4, 14, 17, 26, 30].includes(id) ? 5.3 :
        [0, 1, 5, 13, 16, 19, 23, 24, 25, 27].includes(id) ? 6 : 7.3;
      font(size, 680);
      c.direction = 'rtl';
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.lineWidth = 1.15;
      c.strokeStyle = missing(fill) ? '#eef1f0' : fill;
      c.fillStyle = color;
      lines.forEach((line, i) => {
        const cy = y + (i - (lines.length - 1) / 2) * size * 1.13;
        c.strokeText(line, x, cy);
        c.fillText(line, x, cy);
      });
    }
    c.restore();
    hatch.setTransform(new DOMMatrix().scale(0.65));
    const legendTitle = 'راهنمای رنگ‌ها   ·   ' + (legendUnit || colorUnit(response, frame, mode, unit));
    text(legendTitle, right, top + mapH + 24, 17, 740, ink);
    for (const key of legends) {
      swatch(key.fill, key.x - 19, key.y - 10, 19);
      text(key.label, key.x - 28, key.y, 16, 540, ink, 'right', mapW - 31);
    }

    // Only selected provinces enter the ordered list. Missing rows have no rank.
    if (side) rect(pad + listW + 25, top + 6, 1, footer - top - 20, '#d7e3df');
    const colW = side ? listW : (mapW - 26 * (columns - 1)) / columns;
    const caption = signed ? 'تغییر' : 'مقدار';
    for (let col = 0; col < columns; col++) {
      const x = side ? pad : right - colW - col * (colW + 26);
      rect(x, listTop + 2, colW, 40, '#123e3b');
      text('استان', x + colW - 43, listTop + 23, 17, 680, '#fff');
      text(caption + ' (' + unit + ')', x + 12, listTop + 23, 16, 600, '#fff', 'left', colW - 145);
    }
    let rank = 0;
    rows.forEach((row, i) => {
      const col = Math.floor(i / perColumn), pos = i % perColumn;
      const x = side ? pad : right - colW - col * (colW + 26);
      const y = listTop + 48 + pos * rowH;
      const center = y + rowH / 2 + 1;
      const active = isFocus(row.id);
      if (active || pos % 2) rect(x, y, colW, rowH, active ? '#fceee4' : '#f2f6f5');
      if (active) rect(x + colW - 4, y, 4, rowH, accent);
      if (i === 0 || row.display !== rows[i - 1].display) rank = i + 1;
      if (finite(row.display)) text(fa(rank), x + colW - 21, center, 15, 520, muted, 'center');
      swatch(byId.get(row.id)?.fill, x + colW - 54, center - 7, 13);
      text(row.label + (caution(row) ? ' *' : ''), x + colW - 64, center, 16, active ? 800 : 540,
        active ? accent : ink, 'right', colW - 236);
      text(amount(row.display, unit, signed), x + 12, center, 17, 675, finite(row.display) ? ink : muted,
        'left', 146, 'ltr');
    });

    rect(pad, footer, width - 2 * pad, 1.5, '#d7e3df');
    y = footer + 28;
    for (const line of footerLines) {
      text(line, right, y, 16, 500, muted, 'right', width - 2 * pad);
      y += 28;
    }
    text('منبع داده‌ها، طرح هزینه و درآمد خانوار مرکز آمار ایران', right, y + 5, 17, 700, green);
    text('© OpenStreetMap contributors  ·  https://www.openstreetmap.org/copyright',
      pad, y + 40, 15, 500, muted, 'left', width - 2 * pad, 'ltr');
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('ساخت تصویر نقشه ممکن نشد.');
    const link = document.createElement('a');
    const titlePart = response.title.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 64);
    link.download = 'HBSIR-map-' + titlePart + '-' + frame.year + '-' + mode + '.png';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
})();
