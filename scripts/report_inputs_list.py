"""Rebuild the single-file, offline list with the same rules as the wizard."""

import base64
from html import escape
from itertools import groupby
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dashboard.report_inputs import inputs  # noqa: E402

OUTPUT = ROOT / "output" / "management" / "report-inputs-fa.html"
FONT = ROOT / "dashboard" / "public" / "Vazirmatn.woff2"


def fa(n):
    return str(n).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


def bullets(items):
    return "<ul>" + "".join(f"<li>{escape(text)}</li>" for text in items) + "</ul>"


def card(row):
    rid = row["id"]
    missing = row["reason"]
    state = "missing" if missing else "live"
    basis = {
        "household": "مبنای خانوار",
        "person": "مبنای نفر",
        "both": "مبنای انتخابی",
        "none": "",
    }[row["basis"]]
    if rid == 5 or rid == 126:
        basis = "خانوار و سرانه"
    if rid == 125:
        basis = "سرپرست مزدبگیر"
    if rid == 131:
        basis = "پرداخت به هر خانوار"
    if rid == 134:
        basis = "کل خانوارهای منتخب"
    status = "نیازمند داده" if missing else basis or "شاخص ملی"
    head = f"""<div><h3><span>{fa(rid)}</span> {escape(row["title"])}</h3>
        <p>{escape(row["question"])}</p><small>{status}</small></div>"""
    if missing:
        body = f'<div class="gap"><h4>دادهٔ مورد نیاز</h4>{escape(missing)}</div>'
    else:
        detail = bullets(row["special"]) if row["special"] else "ورودی دیگری لازم نیست."
        body = f"""<div><h4>انتخاب‌های عمومی</h4>{bullets(row["general"])}</div>
            <div><h4>ورودی‌ها و شرایط اختصاصی</h4>{detail}</div>"""
    return f'<article id="r{rid}" data-status="{state}" data-items="{row["items"]}">{head}{body}</article>'


PAGE = r"""<!doctype html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>راهنمای ورودی گزارش‌های بودجهٔ خانوار</title>
<style>
@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,FONT_DATA) format("woff2");font-weight:100 900;font-display:swap}
*{box-sizing:border-box}body{margin:0;color:#153a43;background:#f4f7f6;font:15px/1.85 Vazirmatn,Tahoma,sans-serif}
main,header>div{width:min(1200px,94%);margin:auto}header{background:#123d44;color:white;padding:2rem 0}
header p{max-width:84ch;color:#dbf5ef}h1,h2,h3,h4,p{margin:0}h1{font-size:clamp(22px,3vw,32px)}
form{display:flex;align-items:end;flex-wrap:wrap;gap:.65rem;background:white;padding:1rem;margin:1.2rem 0;border-radius:12px}
label{display:grid;gap:.2rem;font-size:14px;min-width:0;flex:1 1 11rem}label:first-child{flex-grow:2}
input,select,button{font:inherit;color:inherit;background:#f7faf9;border:1px solid #b5c8c8;min-width:0;
  border-radius:8px;padding:.45rem .7rem;min-height:44px}button{cursor:pointer}button:last-child{background:#006559;color:white}
:focus-visible{outline:3px solid #187864;outline-offset:3px}output{color:#006559;font-weight:650}
aside{font-size:14px;margin:.4rem 0 1.4rem;max-width:95ch}
section{border:1px solid #d5e0df;border-radius:12px;overflow:hidden;background:white;margin:1rem 0 2rem}
h2{font-size:19px;background:#dceee9;color:#164b44;padding:.65rem 1rem}
article{display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:1.5rem;padding:1.25rem}
article+article{border-top:1px solid #e1e9e9}article p{margin-block:.4rem}h3{font-size:16px}
h3 span{color:#006559;margin-inline-end:.4rem}h4{font-size:13px;font-weight:650;color:#42635f;margin-bottom:.3rem}
small{font-size:13px;color:#07584d;background:#e9f5ef;padding:.12rem .5rem;border-radius:.35rem}
ul{margin:0;padding-inline-start:1.2rem}li::marker{color:#13776d}.gap{grid-column:span 2}
[data-status=missing] small,.gap h4{color:#823701;background:#fff2df;width:fit-content;padding-inline:.5rem}
[hidden]{display:none!important}
@media(max-width:750px){article{grid-template-columns:1fr;gap:.7rem}.gap{grid-column:auto}}
@page{size:A4;margin:13mm}
@media print{
 body{background:white;color:#111;font-size:9pt;line-height:1.6}header{display:none}main{width:100%}
 form,output,aside{display:none}section{border:none;border-radius:0;margin:0;break-before:page;overflow:visible}
 section:first-of-type{break-before:auto}h2{font-size:13pt;padding:2mm 0;border-bottom:1pt solid #346b60}
 h2:before{content:'ورودی گزارش‌های بودجهٔ خانوار  /  '}h3{font-size:10pt}small,h4{font-size:8pt}
 article{grid-template-columns:1.1fr 1fr 1fr;gap:4mm;padding:4mm 0;break-inside:avoid}.gap{grid-column:span 2}
}
</style></head>
<body>
<header><div><h1>ورودی گزارش‌های بودجهٔ خانوار</h1>
<p>در این فهرست، LIVE_COUNT گزارش قابل محاسبه و MISSING_COUNT گزارش نیازمند داده در FAMILY_COUNT خانواده آمده است. برای یافتن یک گزارش، عنوان، شماره یا بخشی از پرسش را جست‌وجو کنید.</p>
</div></header>
<main><form>
<label>جست‌وجو<input type="search" id="term" placeholder="مثلاً تأمین، دهک یا ۶۱"></label>
<label>خانوادهٔ گزارش<select id="family"><option value="">همهٔ خانواده‌ها</option>OPTIONS</select></label>
<label>نوع گزارش<select id="status"><option value="">همهٔ گزارش‌ها</option><option value="live">قابل محاسبه</option>
<option value="missing">نیازمند داده</option><option value="1">تک‌سبدی</option><option value="2">دوسبدی</option></select></label>
<button type="reset">بازنشانی</button><button type="button" id="print">چاپ فهرست</button>
</form><output aria-live="polite">ALL_COUNT گزارش</output>
<aside>سال مرجع قیمت ثابت می‌تواند با سال گزارش فرق داشته باشد. دادهٔ تفصیلی اقلام تا ۱۴۰۳ در دسترس است. در سال ۱۴۰۴ از فایل خلاصه استفاده می‌شود. در برخی برش‌ها، پوشش ناقص یا تعداد کم خانوارها محاسبه را محدود می‌کند.</aside>
SECTIONS
</main>
<script>
const $=id=>document.getElementById(id);
const form=document.querySelector('form');
const clean=s=>s.replace(/[0-9٠-٩]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d.charCodeAt(0)%16])
 .replaceAll('ي','ی').replaceAll('ك','ک').replace(/[\s\u200c\u064b-\u0654]/g,'');
function filter(){
 const term=clean($('term').value),family=$('family').value,status=$('status').value;
 let count=0;
 for(const section of document.querySelectorAll('section')){
   let active=0;
   for(const a of section.querySelectorAll('article')){
     const text=clean(a.querySelector('h3').textContent+a.querySelector('p').textContent);
     a.hidden=!!((family && section.id!==family)||
       (status&&a.dataset.status!==status&&a.dataset.items!==status)||
       (term&&(/^[۰-۹]+$/.test(term)?a.querySelector('span').textContent!==term:!text.includes(term))));
     if(!a.hidden)active++;
   }
   section.hidden=!active;count+=active;
 }
 document.querySelector('output').textContent=count?count.toLocaleString('fa-IR')+' گزارش':'گزارشی با این انتخاب پیدا نشد.';
 $('print').disabled=!count;
}
form.oninput=filter;form.onchange=filter;form.onreset=()=>requestAnimationFrame(filter);
form.onsubmit=e=>e.preventDefault();$('print').onclick=()=>window.print();filter();
</script></body></html>"""


def build():
    rows = inputs()
    options = []
    sections = []
    missing = sum(bool(r["reason"]) for r in rows)
    for j, (name, reports) in enumerate(groupby(rows, key=lambda x: x["family"]), 1):
        options.append(f'<option value="f{j}">{escape(name)}</option>')
        content = "".join(card(r) for r in reports)
        sections.append(
            f'<section id="f{j}"><h2>{escape(name)}</h2>{content}</section>'
        )
    html = PAGE
    for key, value in {
        "ALL_COUNT": fa(len(rows)),
        "LIVE_COUNT": fa(len(rows) - missing),
        "MISSING_COUNT": fa(missing),
        "FAMILY_COUNT": fa(len(options)),
        "OPTIONS": "".join(options),
        "SECTIONS": "\n".join(sections),
        "FONT_DATA": base64.b64encode(FONT.read_bytes()).decode("ascii"),
    }.items():
        html = html.replace(key, value)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    build()
