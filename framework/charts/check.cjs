'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const skill=process.env.SHARIF_CHART_SELECTOR||path.join(os.homedir(),'.codex/skills/sharif-chart-selector');
const kit=path.join(skill,'assets/chart-kit');
const specs=JSON.parse(fs.readFileSync(path.join(root,'temp/allreports-specs.json'),'utf8'));
const records=JSON.parse(fs.readFileSync(path.join(__dirname,'data/chart-decisions.json'),'utf8')).entries;
const profiles=JSON.parse(fs.readFileSync(path.join(root,'temp/allreports-profile.json'),'utf8'));
const esbuild=require(path.join(kit,'node_modules/esbuild'));
const url=process.env.DASHBOARD_URL||'http://127.0.0.1:8791/';
assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url));
require('./chart-policy.js');
const {select}=global.DashkitCharts;
const test=(props,t)=>assert.equal(select(props).type,t);
test({periods:[1402,1403],values:[10,null]},'bar-horizontal');
test({periods:[1402,1403,1404],values:[10,null,15]},'line');
test({values:[1,3],goal:'comparison',seriesCount:2},'bar-grouped');
test({values:[0,1],goal:'change'},'diverging');
test({values:[0,1],goal:'map'},'table');
test({values:[0,1],goal:'map',geometry:true},'choropleth');
test({values:[null]},'table');
test({values:[1],reportId:50},'table');
test({values:[25,12],comparable:false},'table');
assert.deepEqual(select({values:[0,12,60],goal:'share'}).domain,[0,100]);
assert(!select({values:[-2,130],goal:'share'}).domain);
assert.equal(records.length,161);
assert.equal(records.filter(d=>d.primary==='none').length,7);
assert.equal(specs.length,153);
assert.equal(profiles.rows,specs.filter(s=>!s.id.startsWith('page-')).reduce((n,s)=>n+s.rows.length,0));
const code=esbuild.buildSync({
  stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';
      import {flushSync} from 'react-dom';import {ChartGraphic,ChartDataTable} from './Chart';
      const root=createRoot(document.querySelector('main'));
      window.show=(s,table)=>flushSync(()=>root.render(React.createElement(table?ChartDataTable:ChartGraphic,{spec:s,key:s.id})));
  `,resolveDir:kit,loader:'tsx'},jsx:'automatic',write:false,bundle:true,define:{'process.env.NODE_ENV':'"production"'}
}).outputFiles[0].text;
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']});
 try{
  const p=await browser.newPage({viewport:{width:360,height:800},hasTouch:true});
  p.setDefaultTimeout(12000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.setContent('<html lang="fa" dir="rtl"><meta charset="utf-8"><main style="width:100%;min-width:0"></main></html>');
  await p.addStyleTag({path:path.join(kit,'chart-kit.css')});
  await p.addScriptTag({content:code});
  const summary=await p.evaluate(ss=>{
    let rows=0,charts=0;
    for(const s of ss){
      window.show(s,false);
      const chart=document.querySelector('[data-chart-id]');
      if(!chart || !chart.querySelector('svg')||chart.dataset.chartId!==s.id)throw Error('chart '+s.id);
      if(document.documentElement.scrollWidth>361)throw Error('overflow '+s.id);
      charts++;
      window.show(s,true);
      const n=document.querySelectorAll('tbody tr').length;
      if(n!==s.rows.length)throw Error('table '+s.id);
      rows+=n;
    }
    return {charts,rows};
  },specs);
  console.log('Sharif 1.2 • 360px',summary);
  await p.evaluate(s=>window.show(s,false),specs.find(s=>s.id==='power-peak'));
  const mark=p.locator('.sck-plot [tabindex="0"]').first();
  await mark.focus();
  await p.waitForSelector('[role=tooltip]');
  await p.keyboard.press('Escape');
  await p.waitForSelector('[role=tooltip]',{state:'hidden'});
  const second=p.locator('.sck-plot [data-sck-mark]').nth(2);
  await second.scrollIntoViewIfNeeded();
  await second.tap({force:true});
  await p.waitForSelector('[role=tooltip]');
  console.log('ChartHover: keyboard, Escape, touch');
  await p.keyboard.press('Escape');
  for(const years of ['1403','1402,1403','1401,1402,1403']){
    const query=new URLSearchParams({years,items:'c11211',metric:'share',split:'item',areas:'Urban'});
    await p.goto(url+'trends.html?'+query.toString());
    const ch=p.locator('#plot canvas');
    await ch.waitFor();
    assert.equal(await ch.getAttribute('data-chart-type'),years==='1403'?'bar-vertical':'line');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=361));
  }
  console.log('local trends: 1/2/3 dates, no horizontal overflow');
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
