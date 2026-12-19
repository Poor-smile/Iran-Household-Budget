// Run with node --test dashboard/test_map_data.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {existsSync} = require('node:fs');
const path = require('node:path');
global.window = {};
require('./public/map-data.js');
const {prepare} = window.MapData;
const provinces = Array.from({length: 31}, (_, id) => ({id, label: 'استان ' + id})).reverse();
const point = (year, value, n = 55, reporters = null, reason = '') =>
  ({year, value, n, reporters, reason});
const data = {
  unit: 'تومان ثابت ۱۴۰۴',
  years: [1400, 1401, 1403, 1404],
  series: [
    {id: '30', points: [point(1400, 0), point(1401, -5), point(1403, 15), point(1404, 9)]},
    {id: '0', points: [point(1404, 7), point(1400, -4), point(1401, 4), point(1403, 18)]}
  ]
};

test('all provinces retain their IDs and adjusted levels including negatives and zero', () => {
  const before = structuredClone([data, provinces]);
  const map = prepare(data, provinces, 'level');
  assert.deepEqual(map.years, data.years);
  assert.equal(map.unit, data.unit);
  assert.deepEqual([map.min, map.max], [-5, 18]);
  for (const {rows, baseYear} of map.frames) {
    assert.equal(baseYear, 1400);
    assert.deepEqual(rows.map(r => r.id), Array.from({length: 31}, (_, id) => id));
    assert.equal(rows[0].label, 'استان 0');
    assert.equal(rows[0].selected, true);
    assert.equal(rows[1].selected, false);
    assert.match(rows[1].reason, /انتخاب/);
    for (const k of ['value', 'base', 'delta', 'display', 'n', 'reporters']) {
      assert.equal(rows[1][k], null);
    }
  }
  assert.equal(map.frames[0].rows[30].display, 0);
  const last = map.frames.at(-1).rows[0];
  assert.deepEqual([last.value, last.base, last.delta, last.display], [7, -4, 11, 7]);
  assert.deepEqual([data, provinces], before);
});

test('first-year change uses signed differences, never relative growth', () => {
  const map = prepare(data, provinces, 'change');
  assert.equal(map.unit, data.unit);
  assert.deepEqual(map.frames.map(f => f.rows[0].display), [0, 8, 22, 11]);
  assert.deepEqual(map.frames.map(f => f.rows[30].display), [0, -5, 15, 9]);
  assert.deepEqual([map.min, map.max], [-5, 22]);
  const shares = {...data, unit: 'درصد'};
  assert.equal(prepare(shares, provinces, 'level').unit, 'درصد');
  assert.equal(prepare(shares, provinces, 'change').unit, 'واحد درصد');
  assert.equal(prepare(shares, provinces, 'previous').unit, 'واحد درصد');
});

test('previous requires the immediately preceding calendar year', () => {
  const map = prepare({...data, unit: 'کیلوگرم'}, provinces, 'previous');
  assert.equal(map.unit, 'کیلوگرم');
  assert.deepEqual(map.frames.map(f => f.baseYear), [null, 1400, null, 1403]);
  assert.deepEqual(map.frames.map(f => f.rows[0].display), [null, 8, null, -11]);
  const gap = map.frames[2].rows[30];
  assert.deepEqual([gap.value, gap.base, gap.delta, gap.display], [15, null, null, null]);
  assert.match(gap.reason, /۱۴۰۲/);
  assert.deepEqual([map.min, map.max], [-11, 8]);
});

test('missing years remain missing, including missing baseline observations', () => {
  const incomplete = {
    unit: 'درصد', years: [1400, 1401, 1402],
    series: [{id: '5', points: [point(1400, null, 60, null, 'فاقد تفکیک'), point(1402, 0)]}]
  };
  const map = prepare(incomplete, provinces, 'change');
  assert.equal(map.min, null);
  assert.equal(map.max, null);
  const rows = map.frames.map(f => f.rows[5]);
  assert.ok(rows.every(r => r.selected && r.display === null && r.delta === null));
  assert.match(rows[0].reason, /فاقد تفکیک/);
  assert.match(rows[1].reason, /داده/);
  assert.match(rows[2].reason, /مبنا.*۱۴۰۰.*فاقد تفکیک/);
  assert.equal(rows[2].value, 0);
  const levels = prepare(incomplete, provinces, 'level');
  assert.deepEqual([levels.min, levels.max], [0, 0]);
});

test('small cells and few reporters are hidden and cautions cover both years', () => {
  const sample = {
    years: [1399, 1400], unit: 'کیلوگرم',
    series: [
      {id: 4, points: [point(1399, 1, 5, 5, 'پوشش ناقص'), point(1400, 4, 31, 30)]},
      {id: 5, points: [point(1399, 1000, 4), point(1400, -1000, 80, 2)]},
      {id: 6, points: [point(1399, null, null, null, 'کمتر از پنج خانوار'), point(1400, 8, 29)]}
    ]
  };
  const map = prepare(sample, provinces, 'change');
  const [a, b] = map.frames.map(f => f.rows);
  assert.equal(a[4].reporters, 5);
  assert.match(a[4].reason, /پوشش ناقص.*۳۰.*گزارش/);
  assert.match(b[4].reason, /مبنا.*پوشش ناقص/);
  assert.equal(b[4].display, 3);
  assert.equal(a[5].n, null);
  assert.equal(a[5].value, null);
  assert.equal(b[5].reporters, null);
  assert.equal(b[5].value, null);
  assert.match(b[5].reason, /پنج.*گزارش/);
  assert.match(b[6].reason, /۳۰.*مبنا.*پنج/);
  assert.deepEqual([map.min, map.max], [0, 3]);
});

const root = path.resolve(__dirname, '..');
const python = path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const local = existsSync(python) && ['survey', 'items', 'earnings'].every(name =>
  existsSync(path.join(root, 'Data', 'dashboard', name + '.sqlite')));
test('actual housing shares keep the unavailable 1404 split blank', {skip: !local}, () => {
  const script = `
from dashboard import backend as b
import json
cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
response = b.trends.query("items=housing&split=province&metric=share&years=1402,1403,1404",cat)
print(json.dumps([response,cat["provinces"]],ensure_ascii=False))
`;
  const [response, labels] = JSON.parse(execFileSync(python, ['-B', '-X', 'utf8', '-c', script],
    {cwd: root, encoding: 'utf8'}));
  const map = prepare(response, labels, 'previous');
  assert.equal(map.unit, 'واحد درصد');
  assert.ok(map.frames[0].rows.every(r => r.display === null));
  for (const series of response.series) {
    const row = map.frames[1].rows[Number(series.id)];
    assert.equal(row.display, series.points[1].value - series.points[0].value);
    assert.equal(row.label, series.label);
  }
  assert.ok(map.frames[2].rows.every(r => r.display === null && r.value === null && r.reason));
});
