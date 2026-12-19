// Static template. All names, numeric runs, chart markup and copy are data.
#let doc = json(bytes(sys.inputs.report))
#set document(title: doc.front.at(1).at(1))
#set page(paper: "a4", margin: (x: 17mm, y: 14mm))
#set text(font: "IRNazanin", lang: "fa", dir: rtl, size: 13pt)
#set par(leading: 0.66em, justify: false)
#set block(spacing: 0pt)
#let rule(th: 0.5pt) = line(length: 100%, stroke: th)
#let label(s, size: 13.5pt, bold: false, gap: 2.5mm) = block(width: 100%, above: gap, below: 0.5mm)[
  #text(size: size, weight: if bold {"bold"} else {"regular"}, s)
]
#let strip(a) = grid(columns: (1fr,auto), column-gutter: 3mm,
  text(size: 11pt,a.first()), text(size: 11pt,weight:"bold",a.last()))
#let graph(v) = if v != none {
  set text(dir:ltr)
  block(width:100%,height:4pt,above:1.2mm,fill:luma(236))[
    #place(left,dx:v.at(1) * 1%,rect(width:v.at(2) * 1%,height:4pt,fill:black))
    #place(left,dx:v.first() * 1%,dy:-1pt,line(angle:90deg,length:6pt,stroke:0.5pt))
  ]
}
#let data-table(kind,rows) = {
  let n = rows.first().len()
  let rank = kind == "rank-table"
  let cols = if rank { (9%,25%,25%,25%,16%) } else if kind.contains("re-double") {
    (44%,28%,28%)
  } else if n == 2 { (34%,66%) } else { (24%,) + (1fr,) * (n - 1) }
  block(above: 3mm,below: 2mm,width:100%)[
    #set par(leading: 0.42em)
    #set text(size: if n > 6 {10.5pt} else {11.6pt})
    #table(columns:cols, align:(x,y)=>if x == 0 and not rank {right+horizon} else {center+horizon},
      stroke:(x,y)=>(bottom:if y==0 {0.8pt} else {0.35pt + luma(130)}),
      inset:(x:1.2mm,y:if rank {2.7mm} else {2.1mm}),
      ..rows.enumerate().map(((i,row))=>row.enumerate().map(((j,c))=>[
        #text(weight:if i==0 or (rank and (j==0 or j==4)) {"bold"} else {"regular"},c.first())
        #graph(c.last())
      ])).flatten())
  ]
}
#let component(x) = {
  let k=x.first()
  let a=x.at(1)
  if k=="kicker" {label(a,size:11pt,bold:true)}
  else if k=="h2" {label(a,size:20pt,bold:true,gap:2mm)}
  else if k=="h3" {label(a,size:15pt,bold:true,gap:5mm)}
  else if k=="intro" {label(a,size:14pt,bold:true,gap:3mm)}
  else if k=="small" or k=="warning" {label(a,size:11.2pt,bold:k=="warning",gap:2.5mm)}
  else if k=="table" {data-table(a,x.last())}
  else if k=="score" {
    block(width:100%,above:4mm,below:3mm,inset:(y:3mm),stroke:(top:0.7pt,bottom:0.7pt))[
      #grid(columns:(1fr,)*a.len(),gutter:2mm,..a.map(c=>[
        #text(size:11pt,c.first()) #linebreak()
        #text(size:16pt,weight:"bold",c.last())
      ]))
    ]
  } else if k=="note" {
    block(width:100%,above:4mm,below:2mm,inset:(y:2mm),stroke:(top:0.5pt,bottom:0.5pt))[
      #let parts=a.split("\n")
      #text(weight:"bold",parts.first())
      #label(parts.slice(1).join("\n"),gap:1mm)
    ]
  } else if k=="figure" {
    for sub in a {component(sub)}
  } else if k=="chart" or k=="map" {
    block(width:100%,above:3mm,below:2mm)[
      #align(center,image(bytes(a),format:"svg",width:if k=="map" {76%} else {100%}))
    ]
  } else if k=="re-pair" {
    block(width:100%,above:2mm,inset:(bottom:2mm),stroke:(bottom:0.35pt + luma(140)))[
      #grid(columns:(33%,1fr,24%),align:horizon,column-gutter:3mm,text(size:12pt,a),
        graph(x.at(2)),align(left,text(size:12pt,dir:ltr,x.last())))
    ]
  } else if k=="re-key" {
    v(3mm)
    grid(columns:(1fr,)*a.len(),..a.map(c=>align(center,[
      #rect(fill:rgb(c.first()),width:6mm,height:3mm,stroke:0.25pt) #linebreak()
      #text(size:10pt,c.last())
    ])))
  } else { label(a) }
}
#let fit(body,height) = context {
  let boxbody=block(width:176mm,breakable:false,align(right,body))
  let sz=measure(boxbody)
  let ratio=calc.min(1,height/sz.height)
  align(top+center,scale(x:ratio*100%,y:ratio*100%,origin:top+center,reflow:true,boxbody))
}
#block(width:100%,height:268mm,stroke:1.2pt,inset:1.3mm)[
  #block(width:100%,height:100%,stroke:0.45pt,inset:(x:11mm,y:16mm))[
    #align(center,text(size:20pt,weight:"bold",doc.series))
    #v(1fr)
    #align(center)[
      #for entry in doc.front {
        let k=entry.first()
        let s=entry.last()
        if k=="strong" {v(6mm);line(length:46%,stroke:0.5pt);v(2mm)}
        label(s,size:if k=="h1" {27pt} else if k=="strong" {19pt} else {14pt},
              bold:k=="h1" or k=="strong",gap:6mm)
      }
    ]
    #v(1fr)
    #align(center,text(size:12pt,doc.source))
  ]
]
#for p in doc.pages {
  pagebreak()
  rule(th:1.6pt)
  v(2mm)
  strip(p.top)
  v(5mm)
  fit({for s in p.body {component(s)}},231mm)
  v(1fr)
  rule()
  v(2mm)
  strip(p.foot)
}
