const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('./public/cross-model.js');
const {prepare,find}=window.CrossModel;
const data={contexts:[[1,2,-5,50,5,80],[2,1,1,50,2,100]],
  rows:[[10,0,1,5,2,2.5,8,1,8],[20,1,0,2,null,null,2,null,null]]};
const items=new Map([['c10',{label:'A',key:'a'}],['c20',{label:'B',key:'b'}]]);
const places=new Map([['1','P'],['2','Q']]);
const rows=prepare(data,items,places,[2,1]);
const opts={provinces:[],deciles:[],sign:'******',sort:2,order:'magnitude'};
test('deflates monetary endpoints, not shares or quantities, and keeps negative income direction',()=>{
  assert.deepEqual(rows[0].start,[-10,100,10,2,10,5]);
  assert.deepEqual(rows[0].delta,[null,-20,0,-50,-20,60]);
  assert.equal(rows[0].sign,'+-=--+');
  assert.equal(rows[1].delta[2],-2);
  assert.equal(rows[1].delta[3],null);
});
test('wildcards include missing values while explicit directions require data',()=>{
  assert.equal(find(rows,opts).rows[0].item,'c20');
  assert.equal(find(rows,{...opts,sign:'***=**'}).comparable,1);
  assert.equal(find(rows,{...opts,sign:'***=**'}).total,0);
  assert.deepEqual(find(rows,{...opts,sign:'***-**',safe:true}),{comparable:1,small:1,total:1,rows:[]});
  assert.equal(find(rows,{...opts,provinces:['1'],deciles:['1']}).total,0);
  assert.equal(find(rows,{...opts,order:'asc',sort:3}).rows[1].item,'c20');
});
