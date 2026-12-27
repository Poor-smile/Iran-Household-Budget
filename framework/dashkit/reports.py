"""Report extensions receive only presentation-safe aggregates."""
from pathlib import Path
import json
import typst

BASE = Path(__file__).parent
STATE = {"incomplete":"پوشش ناقص", "missing":"بدون داده", "suppressed":"محفوظ", "qualified":"با احتیاط", "ok":"ثبت‌شده"}
DIGITS = str.maketrans("0123456789,.", "۰۱۲۳۴۵۶۷۸۹٬٫")


def summary(c, r):
    metric = r["metric"]
    def fmt(p):
        if p["value"] is None:
            return "—"
        value = format(p["value"], f",.{metric['digits']}f")
        if "." in value:
            value = value.rstrip("0").rstrip(".")
        return value.translate(DIGITS)
    def row(period, series, p):
        return [period.translate(DIGITS), series["label"], fmt(p), STATE[p["status"]]]
    detail = [row(t,s,p) for s in r["series"] for t,p in zip(r["periods"],s["points"])]
    # For one timestamp, compare regions. Otherwise chart the spatial aggregate.
    if len(r["periods"]) == 1:
        points = [(s["label"],s["points"][0]) for s in r["series"]]
    else:
        points = list(zip(r["periods"], r["total"]["points"]))
    points = points[-10:]
    limit = max([abs(p["value"] or 0) for _,p in points]) or 1
    bars = [[t.translate(DIGITS),fmt(p), (p["value"] or 0)/limit, STATE[p["status"]]] for t,p in points]
    agg = {"last":"مقدار پایان دوره","sum":"مجموع دوره","max":"بیشترین مقدار دوره"}[metric["time"]]
    if metric["space"] == "weighted_mean":
        agg += " با میانگین وزنی منطقه‌ها"
    a = r["total"]["summary"]
    first,last = r["total"]["points"][0],r["total"]["points"][-1]
    dates = [s.translate(DIGITS) for s in r["periods"]]
    unit = r["unit"]
    if len(dates)==1:
        comparison = f"برای {dates[0]} یک دوره در دسترس است. از این انتخاب نمی‌توان روند زمانی به دست آورد."
    elif first["value"] is None or last["value"] is None:
        comparison = "برای مقایسهٔ ابتدا و انتهای بازه، هر دو مقدار باید در دسترس باشند."
    else:
        delta = last["value"] - first["value"]
        comparison = f"مقدار شاخص از {fmt(first)} {unit} در {dates[0]} به {fmt(last)} {unit} در {dates[-1]} رسید."
        if delta:
            direction = "افزایش" if delta>0 else "کاهش"
            diff = fmt({"value":abs(delta)})
            pct = ""
            if first["value"]>0:
                pct = "، معادل " + format(abs(delta)*100/first["value"],".2f").translate(DIGITS) + " درصد"
            comparison += f" نسبت به ابتدای دوره {diff} {unit}{pct} {direction} داشت."
        else:
            comparison += " مقدار شاخص در ابتدا و انتهای دوره یکسان بود."
    valid = r["coverage"]["valid"]
    expected = r["coverage"]["expected"]
    caution = sum(p["status"]=="qualified" for s in r["series"] for p in s["points"])
    note = f"از {expected} مشاهده، {valid} مقدار در دسترس است.".translate(DIGITS)
    if caution:
        note += f" در تفسیر {caution} مقدار علامت‌دار احتیاط کنید.".translate(DIGITS)
    if len(dates)>2:
        note += " مقایسهٔ دو سر بازه، تغییرات بین آن‌ها را نشان نمی‌دهد."
    return dict(comparison=comparison,note=note,title=c["title"], source=r["source"], scope=r["scope"].translate(DIGITS),
                label=metric["label"], unit=r["unit"], description=metric["description"],
                headline=f"{agg}  ·  {fmt(a)}  {r['unit']}  ·  {STATE[a['status']]}",
                chart=("ده دورهٔ آخر" if len(dates)>10 else "مقایسهٔ دوره‌ها") if len(dates)>1 else ("ده منطقهٔ پایانی انتخاب" if len(r["series"])>10 else "مقدار در محدودهٔ انتخابی"),
                bars=bars, rows=detail, font=c.get("font","Vazirmatn"), version=c["version"])


class Reports:
    def __init__(self, config, calculators=None, font_dir=None):
        self.config = config
        self.calculators = {"summary":summary, **(calculators or {})}
        self.specs = {s["id"]:s for s in config.get("reports",[])}
        self.font_dir = Path(font_dir) if font_dir else BASE
        self.fonts = typst.Fonts(include_system_fonts=False, font_paths=[str(self.font_dir)])
        if config.get("font","Vazirmatn") not in self.fonts.families():
            raise ValueError("قلم گزارش نصب نشده است.")
        for spec in self.specs.values():
            if spec["calculator"] not in self.calculators:
                raise ValueError("محاسبه‌گر گزارش ثبت نشده است.")

    def validate(self, job):
        if not isinstance(job,dict) or set(job) != {"report","params"} or not isinstance(job["params"],dict):
            raise ValueError("فرم گزارش معتبر نیست.")
        spec = self.specs.get(str(job["report"]))
        if not spec or set(job["params"]) != {f["id"] for f in spec["fields"]}:
            raise ValueError("انتخاب‌های فرم را کامل کنید.")
        return spec

    def render(self, spec, result):
        data = self.calculators[spec["calculator"]](self.config, result)
        data["report"] = spec["label"]
        # JSON string literal is data, never interpolate markup from config or queries.
        literal = json.dumps(json.dumps(data,ensure_ascii=False), ensure_ascii=False)
        source = "#let d = json(bytes(" + literal + "))\n" + (BASE/"print.typ").read_text("utf-8")
        return typst.compile(source.encode(), font_paths=[str(self.font_dir)], ignore_system_fonts=True, root=str(BASE))
