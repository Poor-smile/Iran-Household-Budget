"""Rebuild aggregate examples from approved local sources. No household records."""
import argparse
import csv
import hashlib
import json
import math
import shutil
import sys
from pathlib import Path

FRAMEWORK = Path(__file__).resolve().parents[1]
ROOT = FRAMEWORK.parent
POWER = ROOT.parent / "energy" / "Iran-Power-v2" / "national_annual.csv"


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def project(dest, name, title, subtitle, source, accent, periods, regions, metrics,
            rows, note, **options):
    fields = [{"id": k, "label": v} for k, v in [
        ("metric", "شاخص"), ("regions", "محدوده"), ("start", "از"),
        ("end", "تا"), ("unit", "واحد")]]
    digest = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()[:16]
    config = dict(
        schema=1, id=name, version="v1-" + digest, title=title, subtitle=subtitle,
        source=source, accent=accent, frequency="year", calendar="jalali", timezone="Asia/Tehran",
        periods=periods, regions=regions, metrics=metrics, minSample=0, font="Vazirmatn",
        pages=[dict(id="home", kind="home", title="خانه"),
               dict(id="explore", kind="explore", title="کاوش")],
        tour=[dict(title=title, text=subtitle), dict(title="راهنمای خواندن نمودار", text=note)],
        reports=[dict(id="summary", label="گزارش شاخص", calculator="summary", fields=fields)],
    )
    config["mark"] = "home" if name=="budget" else "bolt"
    config.update(options)
    config["illustration"]="budget" if name=="budget" else "tour"
    config["changelog"]=[dict(version="1.1.0",text={
        "power":"مقایسهٔ چهار شاخص برق، تغییر واحد و دریافت گزارش همراه با وضعیت اعتبار هر مقدار.",
        "hourly":"مقایسهٔ بار دو ایستگاه و اندازه‌گیری انرژی در دو ساعت آزمایشی.",
        "budget":"مقایسهٔ میانگین وزنی درآمد و هزینهٔ ۳۱ استان روی نقشه و در جدول."
    }[name])]
    config["tour"].append(dict(title="گزارش با انتخاب‌های شما",
        text="در کاوش، محدوده و دوره را مشخص کنید. با «ساخت گزارش» می‌توانید انتخاب‌ها را بازبینی و نسخهٔ PDF نمودار و جدول را دریافت کنید."))
    save(dest / name / "rows.json", rows)
    save(dest / name / "project.json", config)


def power(dest, path):
    specs = {
        "peak": ("اوج تقاضای برق", "MW", "max", "بیشترین توان درخواستی شبکه در هر سال. ارقام پیش از ۱۴۰۳ مرجع تطبیق مستقیم ندارند."),
        "sales": ("فروش داخلی برق", "GWh", "sum", "مجموع فروش برق در داخل کشور. رقم ۱۴۰۴ مقدماتی است."),
        "generation_net": ("تولید خالص برق", "GWh", "sum", "برق تولیدشده پس از کسر مصرف داخلی نیروگاه‌ها. در ۱۳۹۵ فقط رقم کل قابل استفاده است و رقم ۱۴۰۳ مرجع تطبیق مستقیم ندارد."),
        "capacity_nominal": ("ظرفیت نامی نیروگاه‌ها", "MW", "last", "ظرفیت نامی با توان در دسترس در ساعت اوج تفاوت دارد. دو سال آخر مرجع تطبیق مستقیم ندارند."),
    }
    by_metric = {k: {} for k in specs}
    with path.open(encoding="utf-8-sig", newline="") as file:
        for record in csv.DictReader(file):
            key, year = record["metric"], record["year"]
            if key not in specs or record["category"] != "کل" or record["owner"] != "کل":
                continue
            if (year in by_metric[key] or record["frequency"] != "annual"
                    or record["calendar"] != "solar_hijri" or record["geo_level"] != "national"
                    or record["geo"] != "ایران" or record["unit"] != specs[key][1]
                    or year != record["period"]):
                raise ValueError(f"Unexpected annual record {key}, {year}")
            by_metric[key][year] = record
    rows, metrics, references = [], [], []
    source = "آمار برق ایران، ویرایش دوم"
    for key, (label, unit, rule, description) in specs.items():
        data = by_metric[key]
        first, last = min(data), max(data)
        if sorted(data) != [str(i) for i in range(int(first), int(last) + 1)]:
            raise ValueError(f"Gap in {key}, review the new source")
        units = {"MW": 1, "GW": 0.001} if unit == "MW" else {"GWh": 1, "TWh": 0.001}
        metrics.append(dict(id=key, label=label, description=description, unit=unit,
                            units=units, digits=3, space="sum", time=rule, regions=["ir"],
                            source=source, start=first, end=last))
        for year, record in sorted(data.items()):
            status = {"supported":"ok", "official":"ok", "corroborated":"ok",
                      "qualified":"qualified", "reported":"qualified", "missing":"missing"}[record["quality"]]
            value = None if status == "missing" else float(record["value"])
            if value is not None and (not math.isfinite(value) or value < 0):
                raise ValueError("Check power observation")
            rows.append(dict(metric=key, period=year, region="ir", value=value, status=status))
            references.append({field:record[field] for field in
                               ("metric", "year", "source", "sheet", "cell", "quality", "status",
                                "ref_source", "ref_location")})
    project(dest, "power", "برق ایران", "اوج تقاضا، فروش داخلی، تولید خالص و ظرفیت نامی در کل کشور",
            source, "#075A86", sorted({r["period"] for r in rows}),
            [dict(id="ir", label="ایران", group="کشور")], metrics, rows,
            "توان را با مگاوات و انرژی را با گیگاوات‌ساعت بسنجید. داده‌های مقدماتی یا فاقد مرجع تطبیق با هشدار مشخص شده‌اند.")
    save(dest / "power" / "references.json", references)

def budget(dest):
    sys.path.insert(0, str(ROOT))
    from dashboard.backend import payload

    query = "year=1403&area=Urban&decile=6"
    cells = payload(query)["rows"]
    boundary = ROOT / "dashboard" / "public"
    geo = json.loads((boundary / "iran.json").read_text(encoding="utf-8-sig"))
    labels = {f["properties"]["code"]: f["properties"]["name"] for f in geo["features"]}
    if sorted(x["province"] for x in cells) != sorted(labels) or len(labels) != 31:
        raise ValueError("A province is missing or duplicated, refusing partial national totals")
    if any((x["year"], x["area"], x["decile"]) != (1403, "Urban", 6)
           or x["n"] < 5 or x["w"] != x["wi"] for x in cells):
        raise ValueError("Recheck scope, suppression and valid income sample counts")
    regions = [dict(id=str(n), label=labels[n], group="استان‌های ایران") for n in sorted(labels)]
    metrics, rows = [], []
    source = "مرکز آمار ایران، طرح هزینه و درآمد خانوار ۱۴۰۳"
    for key, label, weight, description in [
            ("net", "هزینهٔ خالص", "w", "میانگین وزنی هزینهٔ خالص سالانهٔ هر خانوار به قیمت جاری."),
            ("income", "درآمد کل", "wi", "میانگین وزنی درآمد سالانهٔ هر خانوار با درآمد ثبت‌شده، به قیمت جاری. درآمد منفی حذف نشده است.")]:
        metrics.append(dict(id=key, label=label, description=description + " دهک ششم بر پایهٔ رتبهٔ وزنی هزینهٔ خالص خانوارهای شهری کشور است.",
                            unit="ریال", units={"ریال":1, "تومان":0.1, "میلیون تومان":1e-7}, digits=2,
                            space="weighted_mean", time="last", regions=[r["id"] for r in regions],
                            source=source))
        for cell in cells:
            rows.append(dict(metric=key, period="1403", region=str(cell["province"]),
                             value=cell[key], weight=cell[weight], sample=cell["n"]))
    project(dest, "budget", "بودجهٔ خانوار ایران",
            "میانگین سالانهٔ هر خانوار شهری در دهک ششم هزینهٔ کشور، قیمت جاری ۱۴۰۳",
            source, "#00604D", ["1403"], regions, metrics, rows,
            "برای مقایسه، استان‌ها را انتخاب کنید. نتیجهٔ کل با وزن خانوارها محاسبه می‌شود. در نمونه‌های کمتر از ۳۰ خانوار به هشدار توجه کنید.",
            minSample=5, warnBelow=30, map=True, mapCredit="© OpenStreetMap contributors · ODbL 1.0")
    for name in ("map-license.txt", "map-source.txt", "iran.json"):
        shutil.copyfile(boundary / name, dest / "budget" / ("map.json" if name == "iran.json" else name))


def hourly(dest):
    periods = ["2025-01-01T00:00", "2025-01-01T01:00"]
    source = "دادهٔ ساختگی برای آزمون محاسبات"
    regions = [dict(id="a", label="ایستگاه الف", group="ناحیهٔ شمالی"),
               dict(id="b", label="ایستگاه ب", group="ناحیهٔ جنوبی")]
    metrics, rows = [], []
    for key, unit, rule, label, description in [
            ("load", "MW", "max", "بار شبکه", "میانگین توان در هر ساعت. اوج هم‌زمان پس از جمع بار ایستگاه‌ها محاسبه می‌شود."),
            ("energy", "MWh", "sum", "انرژی", "میانگین توان در هر بازه ضرب در مدت آن به ساعت.")]:
        metrics.append(dict(id=key, label=label, description=description, unit=unit,
                            units={unit:1}, digits=1, space="sum", time=rule, regions=["a","b"],
                            source=source))
        for region, profile in [("a", (40,90)), ("b", (90,40))]:
            for period, mw in zip(periods, profile):
                rows.append(dict(metric=key, period=period, region=region, value=mw if key == "load" else mw * 1.0))
    project(dest, "hourly", "آزمایش شبکهٔ برق", "دو ایستگاه ساختگی در دو بازهٔ یک‌ساعته به وقت جهانی",
            source, "#66438F", periods, regions, metrics, rows,
            "هر دو ایستگاه را انتخاب کنید. اوج بار یک ایستگاه لزوماً با اوج ایستگاه دیگر هم‌زمان نیست.",
            frequency="hour", calendar="gregorian", timezone="UTC")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dest", type=Path, default=FRAMEWORK / "projects")
    parser.add_argument("--source", type=Path, default=POWER)
    parser.add_argument("--only", choices=["budget", "power", "hourly"])
    args = parser.parse_args()
    if args.only in (None, "power"):
        power(args.dest, args.source)
    if args.only in (None, "budget"):
        budget(args.dest)
    if args.only in (None, "hourly"):
        hourly(args.dest)
