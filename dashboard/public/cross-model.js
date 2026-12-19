// Calculate once per pair of survey waves and price basis, then filter locally.
window.CrossModel=(()=>{
  'use strict';
  const money=(x,k)=>x===null?null:x*k;
  function point(i,e,a,q,u,k){
    return [money(i,k),money(e,k),e>0?a/e*100:null,q,money(a,k),money(u,k)];
  }
  function prepare(data,items,places,factors){
    return data.rows.map(([code,idx,small,a,q,u,b,r,v])=>{
      const [p,d,i0,e0,i1,e1]=data.contexts[idx];
      const start=point(i0,e0,a,q,u,factors[0]),end=point(i1,e1,b,r,v,factors[1]);
      let sign='';
      const delta=start.map((x,m)=>{
        const y=end[m];
        if(!Number.isFinite(x)||!Number.isFinite(y)){sign+='?';return null}
        sign+=x<y?'+':x>y?'-':'=';
        if(m===2)return y-x;
        const rate=x>0&&y>=0?(y-x)/x*100:null;
        return Number.isFinite(rate)?rate:null;
      });
      const item='c'+code,province=String(p),info=items.get(item);
      return {item,province,place:places.get(province),decile:String(d),label:info.label,key:info.key,
        small:!!small,start,end,sign,delta};
    });
  }
  function find(series,s,word){
    const provinces=new Set(s.provinces),deciles=new Set(s.deciles);
    const required=Array.from(s.sign,(_,i)=>i).filter(i=>s.sign[i]!=='*');
    let comparable=0,small=0,total=0;
    const rows=[];
    for(const row of series){
      if((provinces.size&&!provinces.has(row.province))||(deciles.size&&!deciles.has(row.decile))||
        (word&&!row.key.includes(word)))continue;
      if(required.some(i=>row.sign[i]==='?'))continue;
      comparable++;
      if(required.some(i=>row.sign[i]!==s.sign[i]))continue;
      total++;
      if(row.small)small++;
      if(!s.safe||!row.small)rows.push(row);
    }
    const score=row=>{
      const d=row.delta[s.sort];
      if(d===null)return -Infinity;
      return s.order==='asc'?-d:s.order==='desc'?d:Math.abs(d);
    };
    rows.sort((a,b)=>score(b)-score(a));
    return {rows,comparable,small,total};
  }
  function csv(rows,s,names){
    const units=['تومان','تومان','درصد','کیلوگرم','تومان','تومان برای هر کیلو'];
    const parts=['\uFEFF'];
    const line=arr=>arr.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',');
    parts.push(line(['کد کالا','عنوان','کد استان','استان','دهک هزینه','محل سکونت','مبنا','سال قیمت','هشدار نمونه کوچک در ابتدا یا انتها',
      ...names.flatMap((name,i)=>[s.from+' '+name+' '+units[i],s.to+' '+name+' '+units[i],
        'جهت '+name,'تغییر '+name+(i===2?' واحد درصد':' درصد')])]));
    const direction={'+':'افزایش','-':'کاهش','=':'برابر','?':''};
    for(let i=0;i<rows.length;i+=500){
      parts.push(rows.slice(i,i+500).map(row=>'\r\n'+line([row.item,row.label,row.province,row.place,row.decile,
        s.areas,s.basis,s.price||'current',Number(row.small),
        ...names.flatMap((_,j)=>[row.start[j],row.end[j],direction[row.sign[j]],row.delta[j]])])).join(''));
    }
    return new Blob(parts,{type:'text/csv;charset=utf-8'});
  }
  return {prepare,find,csv};
})();
