// Run with node --test dashboard/test_categories.cjs from the repository root.
const assert = require('node:assert/strict');
const test = require('node:test');
const {execFileSync} = require('node:child_process');
const {existsSync} = require('node:fs');
const path = require('node:path');

global.window = {};
require('./public/category-data.js');
const {create} = window.CategoryData;

// Keep the unit tests independent of the local aggregate files.
const item = (id, kind, children = [], unit = '') => ({id, kind, label: id, children, unit});
const food = Array.from({length: 101}, (_, i) => 'c' + (11101 + i));
const catalog = {items: [
  item('net', 'total', ['h01', 'h04']), item('gross', 'total'),
  item('h01', 'expense', food), ...food.map(id => item(id, 'item', [], 'kg')),
  item('h04', 'expense', ['c45111', 'c45113', 'c45211']),
  item('c45111', 'item'), item('c45113', 'item'), item('c45211', 'item'),
  item('energy', 'basket', ['c45111', 'c45211']),
  item('income', 'income', ['s01', 's04', 's05']),
  item('s01', 'income', ['Cash_Public']), item('Cash_Public', 'income'),
  item('s04', 'income'), item('s05', 'income', ['Cash_Aid']), item('Cash_Aid', 'income'),
  item('DARAMAD03', 'income'), item('DARAMAD11', 'income', ['s05', 's04']),
  item('DARAMAD16', 'income')
]};
const {sections, validate} = create(catalog);

function checkGrouping(input, result) {
  const index = new Map(input.items.map(x => [x.id, x]));
  const groups = result.flatMap(s => s.groups);
  assert.equal(new Set(groups.map(g => g.id)).size, groups.length);
  assert.deepEqual(groups.flatMap(g => g.ids).sort(), [...index.keys()].sort());
  for (const g of groups) {
    assert.ok(g.label && g.ids.length);
    if (g.parent !== null) {
      assert.ok(!g.ids.includes(g.parent));
      assert.deepEqual(g.ids, index.get(g.parent).children);
      assert.notEqual(g.ids, index.get(g.parent).children);
    }
  }
}

test('all items are selectable, with parents separate from their children', () => {
  checkGrouping(catalog, sections);
  assert.deepEqual(sections.find(s => s.id === 'items').groups.map(g => g.id), ['h01', 'h04']);
  assert.deepEqual(sections.find(s => s.id === 'sources').groups.map(g => g.id), ['s01', 's05']);
});

test('validate rejects invalid IDs, metrics, and oversized item comparisons', () => {
  for (const ids of [[], ['missing'], ['energy', 'energy']]) assert.ok(validate(ids, 'item'));
  assert.ok(validate(['energy'], 'invalid'));
  assert.ok(validate(['net'], 'none', 'invalid'));
  assert.equal(validate(food.slice(0, 100), 'item', 'quantity'), '');
  assert.match(validate(food, 'item'), /۱۰۰/);
  assert.equal(validate(new Set(food), 'province', 'quantity'), '');
  assert.match(validate([food[0], 'c45111'], 'item', 'quantity'), /کیلوگرم/);
  for (const id of ['gross', 'DARAMAD03']) assert.match(validate([id], 'item', 'share'), /ناخالص/);
});

test('sums exclude duplicate components while comparisons allow them', () => {
  for (const pair of [
    ['net', 'income'], ['net', 'gross'], ['h01', food[0]], ['gross', 'energy'],
    ['h04', 'energy'], ['energy', 'c45111'], ['s04', 'DARAMAD16'],
    ['DARAMAD11', 'DARAMAD16'], ['DARAMAD11', 'Cash_Aid'], ['DARAMAD03', 's01']
  ]) {
    assert.ok(validate(pair, 'area'));
    assert.equal(validate(pair, 'item'), '');
  }
  assert.equal(validate(['energy', 'c45113', 'h01']), '');
  assert.equal(validate(['DARAMAD16', 's05', 'Cash_Public']), '');
});

const root = path.resolve(__dirname, '..');
const python = path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const local = existsSync(python) && ['survey', 'items'].every(name =>
  existsSync(path.join(root, 'Data', 'dashboard', name + '.sqlite')));

test('local catalog and trends.parse agree with the modal', {skip: !local}, () => {
  // Compare directly with the read-only backend, including all pairs of income
  // aliases. No HTTP service or external resources are required.
  const script = `
from dashboard import backend as b
from itertools import combinations
import json
cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
rows = cat["items"]
cases = []
def check(ids, split="none", metric="cost"):
    try:
        b.trends.parse(f"items={','.join(ids)}&split={split}&metric={metric}", cat)
        error = ""
    except ValueError as exc:
        error = str(exc)
    cases.append((ids, split, metric, error))
for pair in combinations([r["id"] for r in rows if r["kind"]=="income"], 2):
    check(pair)
for row in rows:
    key = row["id"]
    check([key], "item", "quantity")
    check([key], "decile", "share")
    if row["children"]:
        check([key, row["children"][0]])
        check(row["children"], "item")
        check(row["children"], "province")
print(json.dumps([cat, cases], ensure_ascii=False))
`;
  const [cat, cases] = JSON.parse(execFileSync(python, ['-B', '-X', 'utf8', '-c', script],
    {cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024}));
  const data = create(cat);
  checkGrouping(cat, data.sections);
  const counts = Object.fromEntries(data.sections.map(s => [s.id, s.groups.flatMap(g => g.ids).length]));
  assert.deepEqual(counts, {totals: 3, expenses: 16, items: 1074, income: 6, sources: 20, raw: 16, original: 1});
  const families=data.sections.find(s=>s.id==='items').groups;
  assert.equal(families.length,16);
  assert.deepEqual(families.filter(g=>['housing','energy','water_services','energy_fees'].includes(g.id)).map(g=>g.ids.length),[42,11,10,2]);
  assert.equal(data.validate(['housing','energy']),'');
  assert.ok(data.validate(['housing','h04']));
  for (const [ids, split, metric, error] of cases) {
    assert.equal(data.validate(ids, split, metric), error, [ids, split, metric].join(' '));
  }
});
