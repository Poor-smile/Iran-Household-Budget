// node --test dashboard/test_shifts_data.cjs
// With localhost:8741 running, set SHIFTS_LIVE=1 for the API / Python check.
// Set SHIFTS_PORT=8751 to check the second local instance instead.
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const {setImmediate: tick} = require('node:timers/promises');

global.window = {};
require('./public/category-data.js');
require('./public/shifts-data.js');
const create = window.ShiftsData.create;
const liveFetch = global.fetch;
const root = 'http://127.0.0.1:' + (['8751','8768','8794'].includes(process.env.SHIFTS_PORT)?process.env.SHIFTS_PORT:'8741');
const state = {
  from:1394, to:1396, areas:'all', basis:'household', price:0,
  provinces:['15'], deciles:[]
};
const rice = Array.from({length:34}, (_, i) => 'c'+(11111+i));
const item = (id,kind,children=[]) => ({id,kind,label:id,children});
const catalog = {years:[1394,1395,1396,1404], items:[
  item('net','total',['h01','h04']), item('gross','total'),
  item('h01','expense',rice), ...rice.map(k => item(k,'item')),
  item('h04','expense',['c45111']), item('energy','basket',['c45111']), item('c45111','item'),
  item('income','income',['s01','s04','s05']), item('s01','income',['Cash_Public']),
  item('Cash_Public','income'), item('s04','income'), item('s05','income',['Cash_Aid']),
  item('Cash_Aid','income'), item('DARAMAD03','income'), item('DARAMAD11','income'),
  item('DARAMAD16','income')
]};
function response(url) {
  const q = new URL(url,root).searchParams;
  const years = q.get('years').split(',').map(Number);
  const points = years.map(year => ({
    year, values:[-10,200,25,5,50,year === 1395 ? null : 10],
    note:year === 1395 ? 'پوشش ناقص' : '', small:year === 1395
  }));
  const row = {id:'all',label:'سبد',income:false,points};
  let series = [row];
  if (q.get('split') === 'province' || q.get('split') === 'grid') {
    series = Array.from({length:31},(_,i) => ({...row,id:String(i),label:'استان '+i}));
    if (q.get('split') === 'grid') series = series.flatMap(r =>
      Array.from({length:10},(_,i) => ({...r,id:r.id+':'+(i+1)})));
  }
  return Response.json({years,series});
}
test.afterEach(() => {
  global.fetch = liveFetch;
  delete window.Inflation;
  delete window.location;
});

test('all annual points, both discovery endpoints, and price-independent raw cache', async () => {
  const data = create(catalog);
  const calls = [];
  global.fetch = async url => { calls.push(new URL(url,root).searchParams); return response(url); };
  window.Inflation = {factor:(year,price) => price === 1404 ? year-1391 : NaN};
  const s = {...state, price:1404, provinces:['15','0'], deciles:['10','2'], areas:'Urban', basis:'person'};
  const series = await data.series(rice.slice(0,6),s);
  assert.deepEqual(series.points.map(p=>p.year),[1394,1395,1396]);
  assert.deepEqual(series.points[0].values,[-30,600,25,5,150,30]);
  assert.deepEqual(series.points[1],{year:1395,values:[-40,800,25,5,200,null],small:true,note:'پوشش ناقص'});
  series.points[0].values[0] = 999;
  const current = await data.series(rice.slice(0,6),{...s,price:0,deciles:['2','10']});
  assert.equal(current.points[0].values[0],-10);
  assert.deepEqual(Object.fromEntries(calls[0]),{
    items:rice.slice(0,6).join(','),years:'1394,1395,1396',areas:'Urban',
    basis:'person',provinces:'0,15',deciles:'2,10',split:'none'
  });
  const discovery = await data.discover(s);
  assert.deepEqual(discovery[0].points.map(p=>p.year),[1394,1396]);
  assert.deepEqual(discovery[0].points.at(-1).values,[-50,1000,25,5,250,50]);
  assert.equal(calls[1].get('items'),'all');
  assert.equal(calls[1].get('split'),'item');
  assert.equal(calls.length,2);
  await assert.rejects(data.discover({...s,price:1395}),/شاخص قیمت/);
});

test('grid covers all pairs, requests endpoints in sequence, caches current-price data', async () => {
  const data = create(catalog);
  const calls = [];
  let busy = false;
  global.fetch = async url => {
    assert(!busy);
    busy = true;
    calls.push(Object.fromEntries(new URL(url,root).searchParams));
    await tick();
    busy = false;
    return response(url);
  };
  window.Inflation = {factor:year => year-1391};
  const s = {...state,price:1404,deciles:['2'],areas:'Rural',basis:'person'};
  const [a,b] = await Promise.all([data.grid(rice.slice(0,6),s),data.grid([rice[6]],s)]);
  assert.equal(a.length,310);
  assert.equal(b.length,310);
  assert.deepEqual(calls[0],{items:rice.slice(0,6).join(','),years:'1394,1396',areas:'Rural',
    basis:'person',provinces:'all',deciles:'all',split:'grid'});
  assert.equal(a[151].id,'15:2');
  assert.deepEqual(a[151].points.map(p=>p.values),[[-30,600,25,5,150,30],[-50,1000,25,5,250,50]]);
  const raw = await data.grid(rice.slice(0,6),{...s,price:0,provinces:['1'],deciles:[]});
  assert.deepEqual(raw[151].points[0].values,[-10,200,25,5,50,10]);
  assert.equal(calls.length,2);
  await assert.rejects(data.grid([],s),/شاخص/);
  await assert.rejects(data.grid(['energy','h04'],s),/هم‌پوشانی/);
  await assert.rejects(data.grid([rice[0]],{...s,to:s.from}),/بازه/);
  global.fetch = async url => {
    const body = await response(url).json();
    body.series[1].id = body.series[0].id;
    return Response.json(body);
  };
  await assert.rejects(data.grid([rice[7]],s),/کامل نیست/);
});

test('legacy grid fallback runs ten serial calls only on the exact local API error', async () => {
  const message = 'نوع مقایسه، شاخص یا مبنا معتبر نیست.';
  let calls = [], busy = false, status = 400, error = message;
  global.fetch = async url => {
    assert(!busy);
    busy = true;
    const q = new URL(url,root).searchParams;
    calls.push(q.get('split')+':'+q.get('deciles'));
    await tick();
    busy = false;
    return q.get('split') === 'grid' ? Response.json({error},{status}) : response(url);
  };
  const data = create(catalog);
  const run = () => data.grid([rice[0]],state);
  for (const address of ['http://127.0.0.1:8751','http://localhost:8741']) {
    window.location = new URL(address);
    await assert.rejects(run(),{message});
  }
  window.location = new URL('http://127.0.0.1:8741');
  status = 500;
  await assert.rejects(run(),{message});
  status = 400;
  error = 'خطای اعتبارسنجی';
  await assert.rejects(run(),{message:error});
  assert.deepEqual(calls,Array(4).fill('grid:all'));
  error = message;
  calls = [];
  const result = await run();
  assert.deepEqual(calls,['grid:all',...Array.from({length:10},(_,i) => 'province:'+(i+1))]);
  assert.equal(result.length,310);
  assert.equal(result[151].id,'15:2');
  assert.equal(result[151].label,'استان 15، دهک ۲');
  assert.deepEqual(await run(),result);
  assert.equal(calls.length,11);
});

test('nested expenses, aliases, incompatible dimensions, invalid selections', async () => {
  const data = create(catalog);
  for (const [a,b] of [['gross','energy'],['net','c45111'],['s04','DARAMAD11'],
      ['DARAMAD16','income'],['DARAMAD11','Cash_Aid'],['DARAMAD03','s01'],['h04','energy']]) {
    assert(data.overlap([a],[b]));
    assert(data.overlap([b],[a]));
  }
  assert(!data.overlap(['net'],['income']));
  assert(!data.overlap(['s05'],['s04']));
  assert(!data.overlap(['net','h04'],['s04']));
  assert(!data.overlap(['h01',rice[0]],['energy']));
  assert(!data.overlap([],rice));
  assert(data.overlap(rice,[rice.at(-1)]));
  await assert.rejects(data.series(['h04','energy'],state),/هم‌پوشانی/);
  await assert.rejects(data.series([],state),/شاخص/);
  await assert.rejects(data.discover({...state,to:state.from}),/بازه/);
});

test('deduplicate identical work and cancel just one viewer', async () => {
  const data = create(catalog);
  const abort = new AbortController();
  let release, calls=0;
  global.fetch = (url,{signal}) => new Promise(resolve => {
    calls++;
    release = () => {assert(!signal.aborted); resolve(response(url));};
  });
  const a = data.series([rice[0]],state,abort.signal);
  const b = data.series([rice[0]],state);
  await tick();
  abort.abort();
  await assert.rejects(a,{name:'AbortError'});
  release();
  assert.equal((await b).points.length,3);
  await assert.rejects(data.discover(state,abort.signal),{name:'AbortError'});
  assert.equal(calls,1);
});

test('serial heavy work drains after cancellation and skips superseded jobs', async () => {
  const data = create(catalog);
  const first = new AbortController(), second = new AbortController();
  const started = [];
  let release;
  global.fetch = async (url,{signal}) => {
    started.push(new URL(url,root).searchParams.get('provinces'));
    if (started.length === 1) await new Promise(resolve => { release = resolve; });
    assert(!signal.aborted);
    return response(url);
  };
  const one = data.discover(state,first.signal);
  await tick();
  const two = data.discover({...state,provinces:['16']},second.signal);
  const three = data.series(rice,{...state,provinces:['17']});
  first.abort();
  second.abort();
  await Promise.all([one,two].map(p=>assert.rejects(p,{name:'AbortError'})));
  assert.deepEqual(started,['15']);
  release();
  assert.equal((await three).label,'سبد');
  assert.deepEqual(started,['15','17']);
});

test('one retry for a busy server, no failure caching, bounded discovery cache', async () => {
  const data = create(catalog);
  let count=0;
  global.fetch = async url => ++count < 3
    ? Response.json({error:'مشغول'},{status:503,headers:{'Retry-After':'0'}})
    : response(url);
  await assert.rejects(data.discover(state),/مشغول/);
  assert.equal(count,2);
  for (const id of ['15','15','16','17','15']) await data.discover({...state,provinces:[id]});
  assert.equal(count,6);
});

test('do not cache a response with missing years or invalid values', async () => {
  const data = create(catalog);
  let requests = 0;
  global.fetch = async url => {
    const body = await response(url).json();
    requests++;
    if (requests === 1) body.series[0].points.pop();
    if (requests === 2) body.series[0].points[0].values[1] = 'invalid';
    return Response.json(body);
  };
  for (let i=0;i<2;i++) await assert.rejects(data.series([rice[0]],state),/کامل نیست/);
  assert.equal((await data.series([rice[0]],state)).points.length,3);
  assert.equal(requests,3);
});

test('live local service and direct .venv computation agree for Lorestan rice', {skip:process.env.SHIFTS_LIVE!=='1'}, async () => {
  window.location = new URL(root);
  global.fetch = (url,options) => {
    const target = new URL(url,root);
    assert.equal(target.origin,root);
    return liveFetch(target,{...options,redirect:'error'});
  };
  const cat = await (await fetch('/api/catalog')).json();
  const data = create(cat);
  require('./public/inflation.js');
  const ids = ['c11112','c11111','c11115','c11113','c11114','c11116'];
  const s = {...state,to:1403,price:1404};
  const result = await data.series(ids,s);
  const discovery = await data.discover(s);
  assert.equal(discovery.length,cat.items.length);
  assert(discovery.every(x=>x.points.length===2));
  assert.equal(result.points.length,10);
  assert.equal(result.points.find(p=>p.year===1401).small,true);
  const python = path.resolve(__dirname,'..','.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  const script = `
from dashboard import backend as b, combined as c, trends as t
import json
cat=t.catalog(b.EXPENSE_LABELS,b.SOURCE_LABELS)
q="items=${ids.join(',')}&years="+','.join(map(str,range(1394,1404)))+"&provinces=15&areas=all&deciles=all&basis=household&split=none"
s=c.query(q,cat)['series'][0]
idx={r['year']:r['index'] for r in json.loads((t.ROOT/'public'/'cpi.json').read_text(encoding="utf-8"))['annual']}
for p in s['points']:
    for i in [0,1,4,5]:
        p['values'][i]*=idx[1404]/idx[p['year']]
print(json.dumps(s))
`;
  const expected = JSON.parse(execFileSync(python,['-B','-c',script],{
    cwd:path.resolve(__dirname,'..'), encoding:'utf8'
  }));
  assert.deepEqual(result,expected);
  const grid = await data.grid(ids,{...s,deciles:['7']});
  assert.equal(grid.length,310);
  for (const [province,decile] of [['0','1'],['15','5'],['15','7'],['30','10']]) {
    const local = await data.series(ids,{...s,provinces:[province],deciles:[decile]});
    const cell = grid.find(r => r.id === province+':'+decile);
    assert.deepEqual(cell.points,[local.points[0],local.points.at(-1)]);
  }
  const allRice = await data.series([...ids,'c11117','c11118'],s);
  assert(result.points.at(-1).values[3] > result.points[0].values[3]);
  assert(allRice.points.at(-1).values[3] < allRice.points[0].values[3]);
  const current = await data.series(ids,{...s,price:0});
  assert.equal(current.points[0].values[3],result.points[0].values[3]);
  assert.equal(current.points[0].values[2],result.points[0].values[2]);
  assert.equal((await data.series(ids,{...s,to:1404})).points.at(-1).values[4],null);
});
