'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
global.window={};
require('./public/shifts-grid.js');
const {compare,evaluate,defaults}=window.ShiftsGrid;
test('Opposite endpoints require finite values and two strict signs',()=>{
  assert.equal(compare(2,-1),'rise');
  assert.equal(compare(-2,1),'fall');
  for(const a of [null,NaN,undefined,Infinity]) assert.equal(compare(2,a),'missing');
  assert.equal(compare(0,-1),'flat');
  assert.equal(compare(-1,-1),'same');
});
test('Independent ranking axes, ties, suppression, province 0 and denominator',()=>{
  const rows=[[1,-8,0,1],[9,-1,1,2,true],[1,-10,0,3],[-6,4,0,4],[1,null,1,5],[1,1,1,1]]
    .map(([a,b,p,d,small])=>({a:{d:a},b:{d:b},province:String(p),decile:String(d),small,kind:compare(a,b)}));
  const opt=defaults();
  const ids=x=>x.map(v=>v.decile);
  const a=evaluate(rows,opt);
  assert.deepEqual(ids(a.hits),['2','4','1','3']);
  assert.equal(a.observed.length,5);
  const b=evaluate(rows,{...opt,axis:'b',safe:true,match:'rise',province:'0'});
  assert.deepEqual(ids(b.list),['3','1']);
  assert.equal(b.valid.length,4);
  assert.equal(evaluate(rows,{...opt,decile:'1'}).valid.length,2);
  assert.equal(evaluate(rows,{...opt,province:'1'}).list.length,1);
});
