#set document(title: d.label, author: d.title)
#set text(font: d.font, lang: "fa", dir: rtl, size: 11pt)
#set page(paper: "a4", margin: 20mm, numbering: "۱", header: [#d.title #h(1fr) #d.report])
#set par(leading: 0.85em)
#let head(x) = text(weight: "bold", size: 18pt, x)
#head(d.label)
#line(length: 100%)
#d.scope · #d.unit

#d.description
#v(6mm)
#text(size: 14pt, weight: "bold", d.headline)
#v(6mm)
#d.comparison
#v(4mm)
#d.chart
#v(3mm)
#for row in d.bars {
  grid(columns: (1fr, 2fr, 1fr, 1fr), align: horizon,
    row.at(0), grid(columns: (1fr, 1fr), gutter: .5pt,
      align(left, rect(width: calc.max(0, row.at(2))*100%, height: 7pt, fill: black, stroke: none)),
      align(right, rect(width: calc.max(0, -row.at(2))*100%, height: 7pt, fill: gray, stroke: none))),
    align(center,row.at(1)), row.at(3))
  v(2mm)
}
#v(6mm)
#d.note
#if d.rows.len()>5 {
  [#d.source · #d.version]
  pagebreak()
  head(d.label)
  parbreak()
  d.scope
}
#table(columns: (1fr, 1fr, 1fr, 1fr), stroke: .4pt, inset: 5pt,
  table.header([دوره],[محدوده],[مقدار · #d.unit],[وضعیت]),
  ..d.rows.flatten()
)
#d.source