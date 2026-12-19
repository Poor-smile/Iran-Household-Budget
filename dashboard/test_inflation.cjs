// Run with node --test dashboard/test_inflation.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const cpi = require('./public/cpi.json');
global.window = {};
global.fetch = async path => {
  assert.equal(path, '/cpi.json');
  return {ok:true,json:async()=>cpi};
};
require('./public/inflation.js');
const prices = window.Inflation;
const current = {
  unit:'تومان جاری', subtitle:'مبلغ · تومان جاری', notes:[],
  series:[{label:'درآمد', points:[
    {year:1403,value:-100,n:12},{year:1404,value:50,n:30},
    {year:1390,value:null,n:0,reason:'فاقد داده'},{year:1395,value:0,n:100}
  ]}]
};
test('real values use the full-year national means without mutating survey values', async()=>{
  await prices.ready;
  assert.equal(prices.years.length,15);
  assert.throws(()=>prices.factor(1405,1404));
  assert.throws(()=>prices.factor(1404,1405));
  const result=prices.adjust(current,1404);
  const pts=result.series[0].points;
  assert.equal(result.unit,'تومان ثابت ۱۴۰۴');
  assert.equal(result.subtitle,'مبلغ · تومان ثابت ۱۴۰۴');
  assert.ok(Math.abs(pts[0].value+100*409.181775/271.672025)<1e-10);
  assert.equal(pts[1].value,50);
  assert.deepEqual(pts.slice(2),current.series[0].points.slice(2));
  assert.equal(current.series[0].points[0].value,-100);
  assert.equal(prices.adjust(current,0),current);
  for (const unit of ['درصد','کیلوگرم']) {
    const input={...current,unit};
    assert.equal(prices.adjust(input,1404),input);
  }
});
test('overview scales only money, preserving the sample, weights and missing entries', async()=>{
  await prices.ready;
  const row={year:1403,net:50,gross:55,income:null,expense:[20,30],sources:[null,-2],n:12,w:100,wi:90,members:2};
  const real=prices.row(row,1404);
  const k=prices.factor(1403,1404);
  assert.deepEqual(real,{...row,net:50*k,gross:55*k,expense:[20*k,30*k],sources:[null,-2*k]});
  assert.equal(prices.row(row,0),row);
});
