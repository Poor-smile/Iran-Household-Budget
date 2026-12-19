// From the workspace root with the loopback dashboard running on port 8751.
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');
global.window = {};
require('../public/report-source.js');
const {load,supported} = window.reportSource;
const real = fetch;
const origin = 'http://127.0.0.1:8751';
let active = 0, calls = 0;
global.fetch = async (url,options) => {
  const target = new URL(url,origin);
  assert.equal(target.origin,origin);
  assert(['/api/combined','/cpi.json'].includes(target.pathname));
  calls++;
  assert.equal(++active,1);
  try { return await real(target,{...options,redirect:'error'}); }
  finally { active--; }
};
const q = {
  id:61, items:['c11211','c11212'], years:Array.from({length:11},(_,i) => 1393+i),
  provinces:[5,12,15,16],areas:[],deciles:[],basis:'person',price:1403
};

function reference(options,basis) {
  const py = path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  const script = `
from dashboard import trends
from contextlib import closing
from pathlib import Path
import json,sys
q=json.loads(sys.argv[1])
cpi={r['year']:r['index'] for r in json.loads(Path('dashboard/public/cpi.json').read_text('utf8'))['annual']}
def calc(y,provinces):
    where='year=?'
    params=[y]
    for column,vals in [('province',provinces),('area',q['areas']),('decile',q['deciles'])]:
        if vals:
            where+=' and '+column+' in ('+','.join(['?']*len(vals))+')'
            params.extend(vals)
    inc,net,w,wi,pop=db.execute('select sum(income*wi),sum(net*w),sum(w),sum(wi),sum(w*members) from cells where '+where,params).fetchone()
    if q['basis']=='person':
        w=pop
        wi=earnings.execute('select sum(people_i) from earnings where '+where,params).fetchone()[0]
    cost,qty=items.execute('select sum(cost),sum(qty) from items where code in (11211,11212) and '+where,params).fetchone()
    f=cpi[q['price']]/cpi[y]/10
    return [inc/wi*f,net/w*f,cost/net*100,qty/w,cost/w*f,cost/qty*f]
with closing(trends.connect('survey')) as db,closing(trends.connect('items')) as items,closing(trends.connect('earnings')) as earnings:
    out={k:[calc(y,ps) for y in q['years']] for k,ps in [('series',q['provinces']),('country',[])]}
    out.update({str(p):[calc(y,[p]) for y in [q['years'][0],q['years'][-1]]] for p in q['provinces']})
    print(json.dumps(out))
`;
  return JSON.parse(execFileSync(py,['-B','-c',script,JSON.stringify({...options,basis})],{cwd:root,encoding:'utf8'}));
}
function compare(series,reference) {
  assert.equal(series.points.length,reference.length);
  series.points.forEach((point,i) => reference[i].forEach((expected,k) => {
    const v = point.values[k];
    assert(Number.isFinite(v) && Math.abs(v-expected) < Math.max(1,Math.abs(expected))*1e-12,
      [series.id,point.year,k,v,expected].join(' '));
  }));
}

test('all supported reports use weighted aggregate SQL and price year, serialize and reuse responses',async () => {
  const expected = {1:0,61:3,62:3,66:5,67:4,68:4,69:4,70:4,75:0,76:3,77:3,78:3,79:3,80:3,106:4,138:3};
  assert.deepEqual(supported,Object.keys(expected).map(Number));
  const data = await Promise.all(supported.map(id => load({...q,id})));
  assert.equal(calls,13);
  const references = {person:reference(q,'person'), household:reference(q,'household')};
  data.forEach((r,i) => {
    const id=supported[i];
    assert.equal(r.metric,expected[id]);
    assert.equal(r.basis,[1,62].includes(id)?'household':'person');
    assert(r.cpi[1393]>0 && r.cpi[1403]>0);
    assert.deepEqual(r.provs.map(p=>Number(p.id)),q.provinces);
    assert.deepEqual(r.series.points.map(p=>p.year),q.years);
    const ref=references[r.basis];
    for (const [k,s] of [['series',r.series],['country',r.country],...r.provs.map(s=>[s.id,s])]) {
      if (r.metric===0) compare(s,ref[k].map(a=>a.slice(0,2)));
      else compare(s,ref[k]);
    }
  });
  const result = data[supported.indexOf(61)];
  console.log(result.series.points.map(p=>[p.year,p.values[3]]));
  result.series.points[0].values[3] = 1234;
  const other = await load({...q,basis:'household',price:1404});
  assert.equal(other.basis,'person');
  compare(other.series,reference({...q,price:1404},'person').series);
  assert.equal(calls,13);
});

test('national benchmark keeps residence and deciles, regions are endpoints', async () => {
  const opts={...q,areas:['Urban'],deciles:[1,2,3,4,5,6,7],years:[1394,1400,1403]};
  const r=await load(opts);
  const ref=reference(opts,'person');
  compare(r.series,ref.series);
  compare(r.country,ref.country);
  for (const row of r.provs) compare(row,ref[row.id]);
});

test('preserve hidden values and warnings, one-year report, guard invalid selections', async () => {
  const missing=await load({...q,years:[1403,1404],provinces:[]});
  assert.equal(missing.provs.length,31);
  assert.deepEqual(missing.series.points[1].values.slice(2),[null,null,null,null]);
  assert(missing.series.points[1].note);
  const hidden=await load({...q,years:[1403],deciles:[10],areas:['Urban'],provinces:[20]});
  assert.deepEqual(hidden.provs,[]);
  assert.deepEqual(hidden.series.points[0].values,Array(6).fill(null));
  assert(hidden.series.points[0].small && hidden.series.points[0].note);
  const badCoverage=await load({...q,items:['c11652'],years:[1395],id:66,provinces:[]});
  assert.equal(badCoverage.series.points[0].values[5],null);
  assert(badCoverage.series.points[0].note);
  for (const invalid of [{id:63},{items:[]},{price:1405},{years:[]},{years:[1394,1394]},{items:['income']}])
    await assert.rejects(load({...q,...invalid}));
});

