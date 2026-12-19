// node --test dashboard/test_combo_reading.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('./public/combo-reading.js');
const {read,cases} = window.ComboReading;
const point=(year,values,extra={})=>({year,values,small:false,note:'',...extra});
const first=point(1394, [110,100,10,5,10,2]);
const last=point(1403, [120,80,20,4,16,4]);
const result=(points,options={},income=false)=>read({id:'c11211',label:'گوشت',income,points},options);
const text=r=>[r.title,...r.lines,r.question].join(' ');

test('all 729 signatures match an independent constructive model',()=>{
  const found=new Set();
  const sign=d=>d>0?'+':d<0?'-':'=';
  const exponents=[-3,-2,-1,0,1,2,3];
  // Multiplying by 2**k gives an admissible positive growth factor.
  for (const i of exponents) for (const e of exponents)
    for (const s of exponents) for (const q of exponents)
      found.add([i,e,s,q,e+s,e+s-q].map(sign).join(''));
  const atlas=cases();
  assert.equal(atlas.length,729);
  assert.equal(new Set(atlas.map(v=>v.key)).size,729);
  for (const row of atlas) {
    assert.match(row.key,/^[-+=]{6}$/);
    assert.equal(row.possible,found.has(row.key),row.key);
    if (row.possible) assert.equal(row.lines.length,3);
    else assert.ok(row.lines.length>0);
    assert.ok([row.title,...row.lines,row.question].every(s=>typeof s==='string' && s.trim()));
    assert.doesNotMatch(text(row),/[<>]|undefined|NaN/);
  }
  assert.equal(atlas.filter(c=>c.possible).length,177);
  assert.equal(atlas.filter(c=>c.possible&&!c.key.includes('=')).length,36);
  assert.equal(atlas.find(c=>c.key==='++++-+').lines.length,2);
});

test('real annual endpoints, raw sign despite rounding, current prices and person basis',()=>{
  const original=[last,first], r=result(original,{price:1404,basis:'person'});
  assert.equal(r.title,'سهم بیشتر، مقدار کمتر');
  assert.match(text(r),/۱۳۹۴ تا ۱۴۰۳.*هر نفر.*قیمت ثابت ۱۴۰۴/);
  assert.match(text(r),/۱۰ واحد درصد/);
  assert.match(text(r),/۵ به ۴ کیلوگرم/);
  assert.match(text(r),/ارزش هر کیلو ۱۰۰ درصد/);
  assert.equal(original[0],last);
  const tiny=result([first,point(1403,[110,100,10.00001,5,10.00001,2.000002])]);
  assert.equal(tiny.title,'سهم بیشتر، مقدار برابر');
  assert.match(text(tiny),/کمتر از ۰٫۰۱ واحد درصد/);
  assert.match(text(tiny),/هر خانوار.*قیمت جاری/);
});

test('missing endpoints, no interpolation, valid zero, hidden values and small samples',()=>{
  assert.match(result([]).title,/دو سال/);
  assert.match(result([first]).title,/دو سال/);
  const missing=point(1404,[100,80,null,null,null,null],{note:'فاقد تفکیک در این سال'});
  assert.match(text(result([first,last,missing])),/۱۴۰۴.*قابل نمایش نیست/);
  const r=result([first,point(1403,[110,100,0,0,0,null],{small:true})]);
  assert.equal(r.title,'سهم کمتر، مقدار کمتر');
  assert.match(text(r),/نمونه.*کوچک/);
  assert.match(text(r),/ارزش هر کیلو.*در دسترس نیست/);
  const noQty=result([first,point(1403,[110,100,0,null,0,null])]);
  assert.doesNotMatch(text(noQty),/کیلوگرم/);
  assert.doesNotMatch(text(noQty),/NaN|undefined|منفی ۰ /);
});

test('income components preserve negative signs and never use a quantity or a negative denominator',()=>{
  const r=result([point(1394,[100,90,-10,null,-10,null]),point(1403,[110,100,10,null,11,null])],{},true);
  assert.match(text(r),/سهم از کل درآمد ۲۰ واحد درصد/);
  assert.match(text(r),/منفی ۱۰ به ۱۱ تومان/);
  assert.doesNotMatch(text(r),/کیلو|تأمین|سهم از کل هزینه/);
  const noShare=result([point(1394,[-10,90,null,null,-10,null]),last],{},true);
  assert.match(text(noShare),/سهم.*درآمد.*قابل مقایسه نیست/);
  assert.doesNotMatch(text(noShare),/کیلو|واحد درصد/);
});

test('the trajectory distinguishes interim reversals, gaps and changing annual growth',()=>{
  const middle=point(1398,[115,100,21,7,21,3]);
  assert.match(text(result([first,middle,last])),/۱۳۹۸.*۷ کیلوگرم.*کاهش/);
  const partial=point(1398,[115,100,21,null,21,null]);
  assert.match(text(result([first,partial,last])),/سال‌های میانی/);
  const grow=(yr,q)=>point(yr,[110,100,2*q,q,2*q,2]);
  assert.match(text(result([grow(1401,10),grow(1402,11),grow(1403,22)])),/رشد مقدار تأمین.*۱۰ درصد.*۱۰۰ درصد/);
  assert.doesNotMatch(text(result([grow(1399,10),grow(1402,11),grow(1403,22)])),/رشد مقدار تأمین/);
});

test('only comparable positive item series are checked against the six directions',()=>{
  const inconsistent=point(1403,[120,120,20,7,9,3]);
  const reading=result([first,inconsistent]);
  assert.match(text(reading),/سازگار نیست/);
  assert.doesNotMatch(text(result([first,last])),/سازگار نیست/);
  const noUnit=result([first,point(1403,[120,120,null,null,9,null])]);
  assert.doesNotMatch(text(noUnit),/سازگار نیست|کیلو/);
  const noIncome=result([first,point(1403,[null,80,20,4,16,4])]);
  assert.match(text(noIncome),/مقایسهٔ دو سال ممکن نیست/);
  assert.doesNotMatch(text(noIncome),/درآمد.*درصد/);
  const noMarkup=read({income:false,id:'x',label:'<b>ناشناخته</b>',points:[first,{...last,note:'<br>'}]});
  assert.doesNotMatch(text(noMarkup),/[<>]/);
});
