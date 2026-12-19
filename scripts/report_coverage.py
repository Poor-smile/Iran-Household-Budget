"""Make a Persian, searchable register from the same manifest as the local form."""

from pathlib import Path
from html import escape
import json
import csv
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dashboard import report_engine as e, trends  # noqa: E402

reports = json.loads((ROOT / "team/report-copy/library.fa.json").read_text("utf8"))[
    "reports"
]
dst = ROOT / "output/management"
dst.mkdir(parents=True, exist_ok=True)
fa = trends.f
detail = {
    8,
    *range(16, 21),
    25,
    28,
    32,
    33,
    34,
    37,
    38,
    39,
    40,
    41,
    42,
    43,
    44,
    46,
    47,
    48,
    49,
    52,
    55,
    56,
    57,
    *range(61, 71),
    *range(76, 81),
    *range(101, 111),
    113,
    114,
    116,
    119,
    *range(121, 126),
    129,
    132,
    133,
    137,
    138,
    139,
}
needs = {
    45: "نوع تصرف واحد مسکونی و تفکیک هزینهٔ اجاره، اجارهٔ احتسابی و نگهداری برای همان خانوارها در سال‌های دیگر.",
    95: "مرز یا کد دهک وزنی استانی قابل تطبیق با دهک کشوری و روش تعیین یکسان در سال‌های دیگر.",
    126: "زیربنا، تعداد اتاق و اعضای همان خانوار برای سال‌های دیگر.",
    127: "پاسخ معتبر دربارهٔ دسترسی به آب، برق، گاز و اینترنت برای سال‌های دیگر.",
    128: "اطلاعات مالکیت وسایل بادوام در هر خانوار برای سال‌های دیگر. مبلغ خرید سالانه کافی نیست.",
    130: "جدول خرید و فروش سرمایه‌گذاری به تفکیک کد و روش تأمین برای سال‌های دیگر.",
    54: "در ۱۴۰۴ سهم کل و سهم دهکی قابل محاسبه‌اند. برای تفکیک مقطع تحصیلی، ریز هزینهٔ آموزش لازم است.",
    59: "در ۱۴۰۴ گروه فرهنگ و تفریح موجود است. تفکیک اقامت به کدهای ریز خدمات اقامتی نیاز دارد.",
    94: "رشد هزینهٔ واقعی تا ۱۴۰۴ موجود است. مقدار سبد به ریزاقلام کیلویی نیاز دارد.",
    136: "در ۱۴۰۴ نبود کد قابل گزارش نشان‌دهندهٔ فقدان ریزاقلام است و به معنای تأمین صفر نیست.",
    141: "برای تورم اختصاصی استان یا دهک، شاخص ماهانه با سبد و وزن همان جمعیت، سال پایه و روش پیوند سری لازم است.",
}
for i in [*range(16, 21), 25]:
    needs[i] = (
        "برای ۱۴۰۴ اجزای درآمد غیرشغلی نقدی و غیرنقدی به تفکیک نوع لازم است. جمع کل کافی نیست."
    )
for i in [55, 121, 122, 123, 124]:
    needs[i] = (
        "برای ۱۴۰۴ فایل مشخصات اعضا، نسبت با سرپرست، سن و وضع فعالیت همراه با کلید پیوند همان سال لازم است."
    )
needs[125] = (
    "برای ۱۴۰۴ ثبت هم‌زمان ساعات و روزهای کار، مزد ماهانه و وضعیت شغلی هر عضو مزدبگیر لازم است."
)
needs[129] = (
    "برای ۱۴۰۴ مبلغ ودیعه و اجارهٔ ماهانهٔ مثبت در یک قرارداد منزل اصلی لازم است."
)
needs[64] = (
    "برای ۱۴۰۴ مقدار فیزیکی، واحد، کد و روش تأمین هر قلم شامل خرید، تولید خانگی و سایر روش‌ها لازم است."
)
for i in [
    8,
    28,
    33,
    34,
    113,
    114,
    116,
    132,
    32,
    40,
    41,
    42,
    43,
    44,
    46,
    47,
    48,
    49,
    52,
    56,
    57,
]:
    needs[i] = (
        "برای ۱۴۰۴ ریز هزینهٔ خانوار به تفکیک کد، مبلغ، دورهٔ ثبت و روش تأمین لازم است."
    )
specific = {
    27: "سهم یارانه از درآمد در هر دهک و کل جمعیت منتخب.",
    53: "حد سهم درمان را در فرم تعیین کنید. مقدار آغازین ۱۰ درصد است.",
    82: "استان‌های منتخب در برابر بقیهٔ کشور. در انتخاب کل کشور، استان مرکزی گروه اول است.",
    83: "نقشهٔ چاپی هزینهٔ خالص خانوار به تفکیک استان.",
    95: "برای یک استان و یک شمارهٔ دهک در هر بار اجرا.",
    98: "ضریب جینی هزینهٔ خالص نامنفی و نقاط منحنی لورنز، با وزن خانوار.",
    99: "اگر دهک خاصی انتخاب نشود، سه دهک پایین با کل جمعیت مقایسه می‌شوند.",
    104: "تغییر مقدار دو سبد در استان و دهک بین دو سر بازه.",
    110: "سهم جمعیت با وزن اعضای سال پایان و بدون دو بار شمردن گروه‌ها.",
    119: "گروه‌های ضروری این آزمون، برنج، نان سنتی و گوشت قرمز منتخب هستند.",
    125: "سرپرستان دارای یک ثبت مزدبگیری فعال و مقدار معتبر ساعات و مزد.",
    129: "اجاره و ودیعهٔ مثبت هم‌زمان. قرارداد رهن کامل در این برآورد نیست.",
    131: "مبلغ فرضی هر نوبت با میانگین شاخص سالانهٔ کشور تعدیل می‌شود.",
    132: "سناریوی تغییر قیمت با فرض مقدار ثابت. محاسبه بر کل ارزش سبد انجام می‌شود.",
    134: "بودجهٔ فرضی با تعداد وزنی خانوار، مبلغ هر نوبت و شمار نوبت‌ها. هزینهٔ اجرا لحاظ نمی‌شود.",
    141: "۴۳ سری شاخص برای کل کشور، شهر و روستا. نرخ هر سال از دو میانگین سالانهٔ کامل محاسبه می‌شود.",
}


def entry(r):
    i = r["id"]
    state = (
        "نیازمند داده"
        if i in e.MISSING
        else "تک‌سال"
        if i in e.SINGLE
        else "محدود"
        if i in (54, 59, 94, 136, 141)
        else "عددی"
    )
    period = (
        "—"
        if i in e.MISSING
        else fa(e.SINGLE[i])
        if i in e.SINGLE
        else "۱۳۹۰ تا ۱۴۰۳"
        if i in detail
        else "۱۳۹۰ تا ۱۴۰۴"
    )
    unit = (
        "پیشین"
        if i in e.ORIGINAL
        else "در انتظار داده"
        if i in e.MISSING
        else "تازه متصل‌شده"
    )
    note = specific.get(i, "")
    if not note and i in e.SECOND:
        note = "دو سبد مجزا و بدون کد مشترک لازم است."
    if not note and i in e.BASKETS:
        note = "کاربر اقلام سبد را در فرم انتخاب می‌کند."
    if not note and 71 <= i <= 74:
        note = "ماه مرجع را انتخاب کنید. نرخ‌ها به دورهٔ مقایسهٔ کامل نیاز دارند."
    if not note and 81 <= i <= 94:
        note = "شاخص مقایسه، هزینهٔ خالص سالانهٔ خانوار با قیمت ثابت است."
    if not note and i in (107, 108, 109, 139):
        note = "شرط تغییر را برای شش شاخص تعیین کنید. فقط مقایسه‌های معتبر وارد مخرج می‌شوند."
    requirement = e.MISSING.get(
        i,
        needs.get(
            i,
            "برای ۱۴۰۴ کد کالا، مبلغ، مقدار، واحد و دورهٔ ثبت هر قلم در فایل تفصیلی لازم است."
            if i in detail
            else "",
        ),
    )
    return [
        i,
        r["title"] if i != 141 else "تورم گروه‌های کالایی در کشور، شهر و روستا",
        unit,
        state,
        period,
        note,
        requirement,
    ]


entries = [entry(r) for r in reports]
headers = [
    "شماره",
    "عنوان",
    "اتصال",
    "وضعیت",
    "دامنهٔ منبع",
    "تعریف یا محدودیت",
    "دادهٔ مورد نیاز برای تکمیل",
]
with (dst / "report-coverage-fa.csv").open(
    "w", encoding="utf-8-sig", newline=""
) as stream:
    writer = csv.writer(stream)
    writer.writerow(headers)
    writer.writerows(entries)


def line(values):
    i, title, stage, state, period, definition, gap = values
    kind = "gap" if i in e.MISSING else "old" if i in e.ORIGINAL else "fresh"
    return f'<tr class="{kind}"><td>{fa(i)}</td><th><a href="http://127.0.0.1:8751/reports.html?id={i}">{escape(title)}</a></th><td>{state}</td><td>{period}</td><td>{escape(definition)} {escape(gap) or ("نیاز تکمیلی مشخص نشده است." if not definition else "")}</td></tr>'


body = """<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>پوشش گزارش‌های مدیریتی بودجهٔ خانوار</title>
<style>body{margin:2rem auto;max-width:1120px;padding-inline:1rem;color:#173044;font:16px/1.94 Tahoma,sans-serif}
h1{font-size:1.55rem;border-top:5px solid #073952;padding-top:1rem}a,strong{color:#006258}
div{overflow:auto}table{width:100%;border-collapse:collapse;font-size:.92rem}th,td{text-align:right;padding:.7rem;vertical-align:top;border-bottom:1px solid #ccc}
tbody th{width:24%}tbody td:nth-child(4){min-width:8rem}thead{background:#e2eeed}.gap{background:#ffF5e9}
input,select{font:inherit;padding:5px;max-width:100%;border:1px solid #688;border-radius:4px}label{display:inline-block;margin:1rem 0 1rem 1rem}
@media print{body{margin:0}table{font-size:9pt}div{overflow:visible}tr{break-inside:avoid}label,output{display:none}a{text-decoration:none;color:inherit}}</style>
<h1>وضعیت گزارش‌های مدیریتی بودجهٔ خانوار</h1>
<p>از ۱۲۹ عنوان باقیمانده، <strong>۱۲۲ گزارش به محاسبات محلی وصل شد</strong> و ۷ گزارش به مدرک یا دادهٔ تکمیلی نیاز دارد. با ۱۶ گزارش قبلی، ۱۳۸ عنوان عددی در دسترس است. برای باز کردن هر گزارش روی عنوان آن بزنید. پیوندها به سرویس محلی پورت ۸۷۵۱ می‌روند.</p>
<p>سال‌های جدول دامنهٔ منبع را نشان می‌دهند. امکان محاسبه در هر سال به وجود کد، پاسخ معتبر و اندازهٔ نمونه بستگی دارد. برای ۱۴۰۴ فقط خلاصهٔ خانوار در اختیار است. فایل تفصیلی هزینه و درآمد، اطلاعات اعضا و جداول مسکن و سرمایه‌گذاری باید کلید پیوند درون‌سال و وزن معتبر داشته باشند. دادهٔ سطری فقط در محیط خصوصی نگهداری می‌شود.</p>
<p>۶ عنوان در حال حاضر تک‌سال‌اند. برچسب «محدود» به معنی پوشش بخشی از تفکیک‌هاست. ۷ ردیف اول فعلاً فقط راهنما دارند. قیمت‌های ثابت بر اساس شاخص ملی محاسبه می‌شوند.</p>
<label>جست‌وجو <input id="query" type="search" placeholder="شماره یا عنوان"></label>
<label>نمایش <select id="mode"><option value="">همه</option><option value="gap">نیازمند داده</option><option value="fresh">تازه متصل‌شده</option><option value="old">پیشین</option><option value="single">تک‌سال</option><option value="limit">محدود</option></select></label>
<output id="count"></output><div><table><thead><tr><th>کد</th><th>گزارش</th><th>وضعیت</th><th>دامنهٔ منبع</th><th>محدودیت یا دادهٔ لازم</th></tr></thead><tbody>"""
body += "".join(
    line(vals) for vals in sorted(entries, key=lambda r: (r[0] not in e.MISSING, r[0]))
)
body += """
</tbody></table></div><script>
const q=document.getElementById('query'),m=document.getElementById('mode');
function filter(){
const k=q.value.trim().replace(/[0-9]/g,t=>'۰۱۲۳۴۵۶۷۸۹'[+t]);let count=0;
for(const r of document.querySelectorAll('tbody tr')){
 const ok=m.value==='single'?r.cells[2].textContent==='تک‌سال':m.value==='limit'?r.cells[2].textContent==='محدود':!m.value||r.classList.contains(m.value);
 r.hidden=!ok||!r.textContent.includes(k);if(!r.hidden)count++;
}
document.getElementById('count').textContent=count.toLocaleString('fa-IR')+' عنوان';}
q.oninput=m.onchange=filter;filter();</script></html>"""
(dst / "report-coverage-fa.html").write_text(body, encoding="utf8")
