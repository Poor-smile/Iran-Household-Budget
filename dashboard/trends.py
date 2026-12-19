"""Annual series over aggregate cells only. Never average unweighted cell means."""

import json
import sqlite3
from contextlib import closing
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qsl

if __package__:
    from .components import GROUPS, FIELDS, RAW
else:
    from components import GROUPS, FIELDS, RAW

ROOT = Path(__file__).resolve().parent
DIR = ROOT.parent / "Data" / "dashboard"
ENERGY = [45111, 45211, 45212, 45311, 45312, 45313, 45314, 45411, 45412, 45413, 45414]
AREAS = {"Urban": "شهری", "Rural": "روستایی"}
MAPPED = dict(zip(FIELDS[:11], [1, 2, 4, 5, 13, 14, 7, 8, 9, 10, 16]))
LABELS = dict(
    zip(
        FIELDS,
        [
            "مزد نقدی خالص دولتی",
            "مزد غیرنقدی دولتی",
            "مزد نقدی خالص خصوصی",
            "مزد غیرنقدی خصوصی",
            "مزد نقدی خالص تعاونی",
            "مزد غیرنقدی تعاونی",
            "درآمد نقدی مشاغل آزاد کشاورزی",
            "درآمد غیرنقدی مشاغل آزاد کشاورزی",
            "درآمد نقدی مشاغل آزاد غیرکشاورزی",
            "درآمد غیرنقدی مشاغل آزاد غیرکشاورزی",
            "یارانهٔ نقدی",
            "کمک‌هزینهٔ تحصیلی، نهادهای اجتماعی و خیریه",
            "سود سپرده، سهام و موارد مشابه",
            "اجاره و حق کسب‌وکار اموال",
            "بازنشستگی، مستمری و مزایای پایان خدمت",
            "انتقالات دریافتی از خانوارهای دیگر",
            "فروش مصنوعات خانوار و سایر درآمدها",
            "هدیه و کمک غیرنقدی",
            "تولید خانگی غیرنقدی",
            "اجارهٔ احتسابی رهن",
            "اجارهٔ احتسابی مالک‌نشین",
        ],
    )
)
OTHER = dict(
    zip(
        [
            "Cash_Retirement",
            "Cash_Rent",
            "Cash_Interest",
            "Cash_Aid",
            "Cash_Home_Production",
            "Cash_Transfer",
        ],
        range(3, 9),
    )
)
SPECIAL = {
    "s05": "این گروه را داشبورد ساخته است. تا ۱۴۰۳ جمع شش جزء نقدی زیر و در ۱۴۰۴ تفاضل DARAMAD11 و Daramad16 است. یارانه جدا حساب می‌شود. در خلاصهٔ ۱۴۰۴ تفکیک شش جزء وجود ندارد.",
    "s06": "جمع کمک و تولید خانگی غیرنقدی و دو نوع اجارهٔ احتسابی. در ۱۴۰۴ تنها جمع DARAMAD12 ثبت شده است.",
    "s04": "یارانهٔ نقدی خانوار از Cash_Subsidy و در ۱۴۰۴ از Daramad16 که در DARAMAD11 هم منظور شده است.",
}
BIRD = "کد ۰۱۱۲۳۳ گوشت پنج پرنده را یکجا ثبت می‌کند. سهم بوقلمون به‌تنهایی قابل استخراج نیست."
POWER = "جمع برق، گاز و سوخت‌های مصرفی منزل، بدون اجاره، آب، سوخت حمل‌ونقل، جریمه و هزینهٔ وصل مجدد."
H04_NOTE = (
    "جمع اصلی H04 در سال‌های تفصیلی شامل مسکن (اجارهٔ پرداختی و احتسابی، نگهداری و تعمیرات)، "
    "آب و خدمات ساختمان، انرژی خانگی و جریمه و وصل مجدد برق و گاز است. "
    "در خلاصهٔ ۱۴۰۴ فقط جمع H04 در دسترس است و تفکیک این چهار بخش ممکن نیست."
)
H04_BASKETS = {
    "housing": (
        "مسکن",
        "اجارهٔ پرداختی (۰۴۱)، اجارهٔ احتسابی از جمله مسکن شخصی و رهنی (۰۴۲) و نگهداری و تعمیرات مسکن (۰۴۳). "
        "آب، خدمات مشترک ساختمان و انرژی خانگی جدا محاسبه می‌شوند.",
    ),
    "water_services": (
        "آب و خدمات ساختمان",
        "کدهای ۰۴۴ شامل آب، جریمه و وصل مجدد آب، فاضلاب و خدمات مشترک ساختمان از جمله روشنایی و گرمای مشاعات است.",
    ),
    "energy": ("انرژی خانگی", POWER),
    "energy_fees": (
        "جریمه و وصل مجدد برق و گاز",
        "هزینهٔ جریمه و وصل مجدد برق (۰۴۵۱۱۳) و گاز (۰۴۵۲۱۳) جدا از هزینهٔ مصرف انرژی خانگی محاسبه می‌شود.",
    ),
}
fa = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def f(value):
    return str(value).translate(fa)


def connect(name):
    db = sqlite3.connect((DIR / (name + ".sqlite")).as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    return db


def h04_basket(code):
    """Partition the detailed H04 records without folding fees into consumption."""
    if code // 1000 in (41, 42, 43):
        return "housing"
    if code // 1000 == 44:
        return "water_services"
    if code in ENERGY:
        return "energy"
    if code in (45113, 45213):
        return "energy_fees"
    raise ValueError(f"Unmapped H04 item: {code}")


def catalog(expenses, sources):
    stamp = tuple(
        (DIR / (name + ".sqlite")).stat().st_mtime_ns for name in ("survey", "items")
    )
    return _catalog(stamp, tuple(expenses), tuple(sources))


@lru_cache(maxsize=2)
def _catalog(stamp, expenses, sources):
    geo = json.loads((ROOT / "public" / "iran.json").read_text(encoding="utf-8"))
    provinces = [
        dict(id=p["code"], label=p["name"])
        for p in (feature["properties"] for feature in geo["features"])
    ]
    provinces.sort(key=lambda p: p["id"])
    with closing(connect("survey")) as db:
        years = [r[0] for r in db.execute("select year from coverage order by year")]
    items = []

    def add(key, label, kind, group, note, children=(), first=1390, last=1404, unit=""):
        items.append(
            dict(
                id=key,
                label=label,
                kind=kind,
                group=group,
                note=note,
                children=list(children),
                first=first,
                last=last,
                unit=unit,
            )
        )

    with closing(connect("items")) as db:
        codes = db.execute("select * from catalog order by code").fetchall()
        observed = {}
        for year, code, label in db.execute(
            "select year,code,label from item_years order by year"
        ):
            observed.setdefault(code, {}).setdefault(label, []).append(year)
    h04 = {code: h04_basket(code) for code, *_ in codes if code // 10000 == 4}
    for key, (label, note) in H04_BASKETS.items():
        add(
            key,
            label,
            "basket",
            "اجزای H04",
            note,
            [f"c{code}" for code, basket in h04.items() if basket == key],
            last=1403,
        )
    hs = [f"h{i:02}" for i in range(1, 14)]
    add(
        "net",
        "کل هزینهٔ خالص",
        "total",
        "جمع هزینه",
        "جمع هزینه‌های سالانه پس از کسر فروش کالای دست‌دوم. در ۱۴۰۴ ستون NHazineh.",
        hs,
    )
    add(
        "gross",
        "کل هزینهٔ ناخالص",
        "total",
        "جمع هزینه",
        "جمع هزینه‌های سالانه پیش از کسر فروش کالای دست‌دوم. در ۱۴۰۴ ستون GHazineh.",
    )
    add(
        "income",
        "کل درآمد",
        "income",
        "جمع درآمد",
        "جمع شش گروه زیر با احتساب ارزش غیرنقدی و اجارهٔ احتسابی. در ۱۴۰۴ ستون Daramad. مزد ناخالص و یارانه دوباره جمع نمی‌شوند.",
        GROUPS,
    )
    for (key, children), label in zip(GROUPS.items(), sources):
        note = SPECIAL.get(key) or (
            "جمع اجزای نقدی و غیرنقدی زیر. ستون‌های خلاصهٔ ۱۴۰۴ برابرند با "
            + " + ".join(f"DARAMAD{MAPPED[c]:02}" for c in children)
        )
        add(
            key,
            label,
            "income",
            "گروه‌های درآمد",
            note,
            children if key != "s04" else (),
        )
    for (parent, children), label in zip(GROUPS.items(), sources):
        for key in children:
            if key == "Cash_Subsidy":
                continue
            note = f"در جدول Income_Breakdown مقدار Income با نوع {key}."
            if key.startswith("Cash_") and key in MAPPED:
                note += (
                    " سود سالانهٔ فعالیت مستقل از ستون Profit در جدول self_employed_income."
                    if "Agricultural" in key
                    else " مزد سالانهٔ خالص از ستون Annual_Net_Income در جدول employment_income."
                )
            elif key.startswith("NonCash_"):
                method = {
                    "NonCash_Agricultural": "Agricultural_Work",
                    "NonCash_NonAgricultural": "Non_Agricultural_Work",
                    "NonCash_Donation": "Donation",
                    "NonCash_HomeProduction": "Home_Production",
                }.get(key)
                if "ImputedRent" in key:
                    note += " اجارهٔ برآوردی ماهانه در جدول مسکن ضرب در ۱۲، برای ردیف‌های بدون روش تأمین یا با روش خرید."
                else:
                    method = method or "Instead_of_" + key.split("_")[1] + "_Service"
                    note += f" ارزش خالص سالانهٔ اقلام هزینه با روش تأمین {method}."
            if key in MAPPED:
                note += f" در ۱۴۰۴ ستون DARAMAD{MAPPED[key]:02}."
            elif key in OTHER:
                if key == "Cash_Home_Production":
                    note += " شامل خدمات، فعالیت بازرگانی و سایر درآمدها نیز می‌شود."
                note += f" مجموع مبالغ مثبت ستون DYCOL{OTHER[key]:02} در جدول سایر درآمدها. در ۱۴۰۴ تفکیک نشده است."
            else:
                note += " در ۱۴۰۴ تفکیک نشده است."
            add(
                key,
                LABELS[key],
                "income",
                label,
                note,
                last=1404 if key in MAPPED else 1403,
            )
    raw_labels = {v: LABELS[k] for k, v in MAPPED.items()}
    raw_labels.update(
        {
            3: "مزد نقدی ناخالص دولتی",
            6: "مزد نقدی ناخالص خصوصی",
            15: "مزد نقدی ناخالص تعاونی",
            11: "درآمد غیرشغلی نقدی با یارانه",
            12: "درآمد غیرشغلی غیرنقدی",
        }
    )
    for i, key in enumerate(RAW, 1):
        txt = (
            "در جمع درآمد کل، مزد خالص جایگزین این مبلغ است."
            if i in (3, 6, 15)
            else "در جمع درآمد کل منظور می‌شود."
        )
        if i in (11, 16):
            txt = "ستون ۱۱ شامل ستون ۱۶ (یارانه) است."
        add(
            key,
            raw_labels[i] + " · " + key,
            "income",
            "ستون‌های اصلی ۱۴۰۴",
            "ستون فایل خلاصهٔ خانوار سال ۱۴۰۴. " + txt,
            children=["s05", "s04"] if i == 11 else (),
            first=1404,
        )
    for i, (key, label) in enumerate(zip(hs, expenses), 1):
        text = f"هزینهٔ خالص کدهای با پیشوند {f(f'{i:02}')} در سال‌های تفصیلی. در خلاصهٔ ۱۴۰۴ ستون {key.upper()} است و عنوان از طبقه‌بندی گذشته استنباط شده است."
        if key == "h04":
            text = H04_NOTE
        if i == 12:
            text += " هفت ردیف فاقد کد معتبر در ۱۴۰۱ و ۱۴۰۲ هم در جمع این گروه آمده‌اند."
        add(
            key,
            label,
            "expense",
            "گروه‌های هزینه",
            text,
            ["c" + str(c[0]) for c in codes if c[0] // 10000 == i],
        )
    for code, label, unit, start, end in codes:
        note = (
            (BIRD if code == 11233 else f"کد {f(f'{code:06}')} در جدول Expenditures.")
            + " هزینهٔ خالص برابر است با مبلغ منهای فروش دست‌دوم، ضرب در ۳۶۰ و تقسیم بر تعداد روزهای دورهٔ ثبت."
        )
        if unit == "kg":
            note += (
                " مقدار تأمین از همهٔ روش‌ها بر اساس کیلو و گرم یا برآورد از مبلغ و قیمت."
            )
        if len(observed[code]) > 1:
            note += " عنوان در سال‌های مختلف تغییر کرده است. " + " / ".join(
                f"{'، '.join(map(f, ys))} «{name}»"
                for name, ys in observed[code].items()
            )
        unseen = sorted(
            set(range(start, end + 1))
            - {y for ys in observed[code].values() for y in ys}
        )
        if unseen:
            note += (
                " سال‌های بدون مشاهده در محدودهٔ ثبت این کد عبارت‌اند از "
                + "، ".join(map(f, unseen))
                + "."
            )
        add(
            "c" + str(code),
            label,
            "item",
            H04_BASKETS[h04[code]][0] if code in h04 else expenses[code // 10000 - 1],
            note,
            first=start,
            last=end,
            unit=unit,
        )
    return dict(years=years, provinces=provinces, items=items, turkey="c11233")


def parse(query, cat):
    params = {}
    for key, value in parse_qsl(query, keep_blank_values=True):
        if key in params or key not in (
            "items",
            "years",
            "areas",
            "provinces",
            "deciles",
            "metric",
            "basis",
            "split",
            "coverage",
        ):
            raise ValueError("پارامتر ناشناخته یا تکراری است.")
        params[key] = value
    for key, choices in {
        "metric": ["cost", "quantity", "share"],
        "basis": ["household", "person"],
        "split": ["none", "area", "province", "decile", "item"],
        "coverage": ["strict", "available"],
    }.items():
        if params.setdefault(key, choices[0]) not in choices:
            raise ValueError("نوع مقایسه، شاخص یا مبنا معتبر نیست.")
    for key, choices in {
        "years": cat["years"],
        "areas": AREAS,
        "provinces": [p["id"] for p in cat["provinces"]],
        "deciles": range(1, 11),
    }.items():
        value = params.get(key, "all")
        selection = (
            list(choices)
            if value == "all"
            else [s for s in choices if str(s) in value.split(",")]
        )
        if not selection or (
            value != "all" and len(selection) != len(value.split(","))
        ):
            raise ValueError("مقدار فیلتر نامعتبر یا تکراری است.")
        params[key] = selection
    keys = params.get("items", "energy").split(",")
    index = {x["id"]: x for x in cat["items"]}
    if len(set(keys)) != len(keys) or not all(k in index for k in keys):
        raise ValueError("یک یا چند شاخص ناشناخته یا تکراری است.")
    params["items"] = keys
    if params["split"] == "item" and len(keys) > 100:
        raise ValueError("برای مقایسهٔ جداگانه حداکثر ۱۰۰ قلم را انتخاب کنید.")
    if params["metric"] == "quantity" and any(index[k]["unit"] != "kg" for k in keys):
        raise ValueError(
            "برای همهٔ اقلام انتخابی مقدار قابل قیاس به کیلوگرم موجود نیست."
        )
    if params["metric"] == "share" and any(
        k in ("gross", "DARAMAD03", "DARAMAD06", "DARAMAD15") for k in keys
    ):
        raise ValueError("مبلغ ناخالص جزء جمع خالص نیست. نمایش مبلغ را انتخاب کنید.")
    if params["split"] != "item" and len(keys) > 1:
        if len({index[k]["kind"] == "income" for k in keys}) != 1:
            raise ValueError(
                "برای مقایسهٔ درآمد و هزینه، تفکیک بر اساس شاخص را انتخاب کنید."
            )
        aliases = {f"DARAMAD{i:02}": k for k, i in MAPPED.items()}
        aliases.update(
            DARAMAD12="s06",
            DARAMAD11="s05",
            DARAMAD03="Cash_Public",
            DARAMAD06="Cash_Private",
            DARAMAD15="Cash_Cooperative",
        )

        def leaves(k):
            if k in ("s04", "DARAMAD16"):
                return {"Cash_Subsidy"}
            if k == "DARAMAD11":
                return leaves("s05") | leaves("s04")
            k = aliases.get(k, k)
            if k == "gross":
                k = "net"
            return (
                set().union(*(leaves(v) for v in index[k]["children"]))
                if index[k]["children"]
                else {k}
            )

        used = set()
        for k in keys:
            group = leaves(k)
            if group & used:
                raise ValueError(
                    "اجزای انتخابی هم‌پوشانی دارند. برای جلوگیری از دوباره‌شماری، گروه یا جزء تکراری را بردارید یا بر اساس شاخص مقایسه کنید."
                )
            used.update(group)
    return params, index


def marks(values):
    return ",".join("?" for _ in values)


def query(query_string, cat):
    params, index = parse(query_string, cat)
    keys, split, metric, basis, years = (
        params[k] for k in ("items", "split", "metric", "basis", "years")
    )
    baskets = {
        k: [int(child[1:]) for child in index[k]["children"]]
        for k in keys
        if index[k]["kind"] == "basket"
    }
    codes = set()
    for k in keys:
        if k in baskets:
            codes.update(baskets[k])
        elif index[k]["kind"] == "item":
            codes.add(int(k[1:]))
    geo = {p["id"]: p["label"] for p in cat["provinces"]}
    groups = {
        "province": geo,
        "decile": {i: "دهک " + f(i) for i in range(1, 11)},
        "area": AREAS,
    }
    labels = [index[k]["label"] for k in keys]
    facets = (
        [(k, index[k]["label"], [k]) for k in keys]
        if split == "item"
        else (
            [(v, groups[split][v], keys) for v in params[split + "s"]]
            if split in groups
            else [("all", labels[0] if len(keys) == 1 else "جمع اقلام انتخابی", keys)]
        )
    )
    axis = split if split in groups else "'all'"
    # Both indexes start with (year,area,province,decile) after an item's
    # code. Keep the leading keys for selective lookups but avoid thousands
    # of redundant IN probes for a whole country or a whole year.
    dims = ["year", "area", "province", "decile"]
    sizes = dict(year=len(cat["years"]), area=len(AREAS), province=len(geo), decile=10)
    while dims and len(params[dims[-1] + "s"]) == sizes[dims[-1]]:
        dims.pop()
    where = " and ".join(f"{d} in ({marks(params[d + 's'])})" for d in dims)
    args = [v for d in dims for v in params[d + "s"]]
    group_by = "year," + axis if split in groups else "year"
    income = any(index[k]["kind"] == "income" for k in keys)
    cols = ["sum(n) n", "sum(net*w) net"]
    if metric != "share":
        cols.append("sum(w*members) people" if basis == "person" else "sum(w) w")
    if income:
        cols.extend(["sum(ni) ni", "sum(income*wi) income"])
        if metric != "share":
            cols.append("sum(people_i) people_i" if basis == "person" else "sum(wi) wi")
    for k in keys:
        if k in FIELDS:
            formula = (
                k
                if k not in MAPPED
                else f"case when year=1404 then DARAMAD{MAPPED[k]:02} else {k} end"
            )
        elif k in RAW:
            formula = k
        elif k in GROUPS:
            formula = k + "*wi"
        elif index[k]["kind"] == "expense" or k == "gross":
            formula = k + "*w"
        else:
            continue
        cols.append(f"sum({formula}) {k}")
    with closing(connect("survey")) as db:
        source = "cells"
        if income:
            db.execute(
                "attach database ? as inc",
                ((DIR / "earnings.sqlite").as_uri() + "?mode=ro",),
            )
            source += " join inc.earnings using(year,province,area,decile)"
        rows = {
            (r[0], r[1]): r
            for r in db.execute(
                f"select year,{axis},{','.join(cols)} from {source} "
                f"where {where or '1'} group by {group_by}",
                args,
            )
        }
    facts = {}
    availability = set()
    if codes:
        with closing(connect("items")) as db:
            selected = "code in (" + marks(codes) + ")"
            availability = {
                tuple(r)
                for r in db.execute(
                    "select year,code from item_years where " + selected, list(codes)
                )
            }
            # Group in primary-key order, omitting the constant 'all' so
            # SQLite can aggregate directly without a temporary sort.
            amounts = (
                "sum(qty) qty,sum(measured) measured"
                if metric == "quantity"
                else "sum(cost) cost"
            )
            sql = f"""select year,{axis},code,{amounts},sum(reporters) reporters
                from items where {selected} and {where or '1'} group by code,{group_by}"""
            facts = {(r[0], r[1], r[2]): r for r in db.execute(sql, list(codes) + args)}
    notes = []

    def warn(note):
        if note not in notes:
            notes.append(note)

    if "c11233" in keys:
        warn(BIRD)
    for k in baskets:
        warn(index[k]["note"])
    if "h04" in keys:
        warn(H04_NOTE)
    if "s05" in keys:
        warn(SPECIAL["s05"])
    if any("عنوان در سال‌های" in index[k]["note"] for k in keys):
        warn("عنوان بعضی کدها طی دوره تغییر کرده است. تعریف هر قلم را بررسی کنید.")
    if metric == "quantity":
        warn(
            "مقدار تأمین سالانهٔ برآوردی از همهٔ روش‌ها، شامل برآورد از مبلغ و قیمت در نبود وزن ثبت‌شده. مخرج شامل خانوارهای بدون خرید هم هست."
        )
    if metric == "share":
        warn(
            "سهم هزینه از کل هزینهٔ خالص و سهم درآمد از کل درآمد همان گروه با وزن نمونه محاسبه می‌شود."
        )
    if len(keys) > 1 and split != "item":
        available = params["coverage"] == "available" and all(
            index[k]["kind"] == "item" for k in keys
        )
        warn(
            "جمع انتخابی شما برابر است با "
            + " + ".join(labels)
            + (
                ". فقط کدهای موجود در هر سال جمع شده‌اند و ترکیب سبد ممکن است تغییر کند."
                if available
                else ". اگر دادهٔ یک قلم در سالی موجود نباشد، جمع آن سال نمایش داده نمی‌شود."
            )
        )
    else:
        available = False
    if 1404 in years and any(index[k]["last"] < 1404 for k in keys):
        warn(
            "خلاصهٔ ۱۴۰۴ تفکیک لازم برای بعضی اقلام انتخابی را ندارد. جای خالی به معنی صفر نیست."
        )
    if 1404 in years and any(index[k]["kind"] == "expense" for k in keys):
        warn("عنوان گروه‌های H در ۱۴۰۴ بر مبنای کدهای سال‌های قبل استنباط شده است.")

    def point(year, facet, selection):
        group = facet if split in groups else "all"
        row = rows.get((year, group))
        inc = index[selection[0]]["kind"] == "income"
        n = row["ni" if inc else "n"] if row else 0
        pt = dict(
            year=year, n=n if n >= 5 else None, reporters=None, value=None, reason=""
        )

        def missing(reason):
            return dict(pt, reason=reason)

        if not n:
            return missing("بدون مشاهده")
        if n < 5:
            warn("برش‌های دارای کمتر از پنج خانوار پنهان شده‌اند.")
            return missing("کمتر از پنج خانوار")
        if n < 30:
            warn("حداقل یک برش کمتر از ۳۰ خانوار نمونه دارد. در تفسیر احتیاط کنید.")
        amount = 0
        itemcodes = []
        if available:
            selection = [k for k in selection if (year, int(k[1:])) in availability]
            if not selection:
                return missing("در این سال هیچ‌یک از کدها موجود نیست")
            if len(selection) != len(keys):
                chosen = set(selection)
                omitted = [f(k[1:].zfill(6)) for k in keys if k not in chosen]
                pt["reason"] = (
                    "کدهای بدون مشاهده در این سال از سبد حذف شدند. "
                    + "، ".join(omitted)
                )
                warn(
                    f"{f(year)}، جمع {f(len(selection))} قلم از {f(len(keys))} قلم. کدهای حذف‌شده در جدول آمده‌اند."
                )
        for k in selection:
            if not index[k]["first"] <= year <= index[k]["last"]:
                return missing("فاقد تفکیک در این سال")
            if k in baskets:
                # Named baskets follow the observed items of each survey wave.
                # Strict coverage still applies to explicitly selected item IDs.
                active = [c for c in baskets[k] if (year, c) in availability]
                if not active:
                    return missing("در این سال هیچ‌یک از کدهای سبد موجود نیست")
                if len(active) != len(baskets[k]):
                    warn(
                        "در هر سال فقط کدهای مشاهده‌شدهٔ آن سال در جمع سبد منظور می‌شوند."
                    )
                    pt["reason"] = (
                        f"{index[k]['label']}، {f(len(active))} کد از {f(len(baskets[k]))} کد در این سال مشاهده شده است."
                    )
                itemcodes.extend(active)
            elif index[k]["kind"] == "item":
                itemcodes.append(int(k[1:]))
            elif row[k] is None:
                return missing("رقم ثبت نشده است")
            else:
                amount += row[k]
        if itemcodes:
            if any((year, c) not in availability for c in itemcodes):
                return missing("کد در این سال مشاهده نشده است")
            recorded = [
                facts[year, group, c] for c in itemcodes if (year, group, c) in facts
            ]
            if not recorded:
                return missing("بدون گزارش کالا در این برش")
            field = "measured" if metric == "quantity" else "reporters"
            count = sum(r[field] for r in recorded)
            # Different codes can refer to the same household. A sum of counts
            # cannot establish that five distinct households contributed.
            max_count = max(r[field] for r in recorded)
            if max_count < 5:
                if count:
                    warn(
                        "اگر هیچ قلمی دست‌کم پنج خانوار گزارش‌دهنده نداشته باشد، رقم آن برش پنهان می‌شود."
                    )
                return missing(
                    "نمونهٔ گزارش‌دهنده کافی نیست" if count else "بدون مقدار معتبر"
                )
            if metric == "quantity" and any(r["qty"] is None for r in recorded):
                return missing("بدون مقدار معتبر")
            if len(selection) == 1 and index[selection[0]]["kind"] == "item":
                pt["reporters"] = count
                if count < 30:
                    warn("حداقل یک مقدار بر پایهٔ کمتر از ۳۰ خانوار گزارش‌دهنده است.")
            elif max_count < 30:
                caution = "در این برش هیچ قلم سبد به ۳۰ خانوار گزارش‌دهنده نمی‌رسد."
                warn(caution)
                pt["reason"] = (pt["reason"] + " " + caution).strip()
            if metric == "quantity" and any(
                r["measured"] < r["reporters"] for r in recorded
            ):
                warn(
                    "برای بعضی خانوارهای گزارش‌دهنده وزن کالا ثبت نشده است. فقط مقادیر معتبر در صورت کسر آمده‌اند."
                )
            amount += sum(
                r["qty" if metric == "quantity" else "cost"] for r in recorded
            )
        if metric == "share":
            denom = row["income" if inc else "net"]
        elif basis == "person":
            denom = row["people_i" if inc else "people"]
        else:
            denom = row["wi" if inc else "w"]
        if denom <= 0:
            return missing("مخرج نامعتبر")
        pt["value"] = (
            amount / denom * {"share": 100, "cost": 0.1, "quantity": 1}[metric]
        )
        return pt

    series = [
        dict(id=str(v), label=label, points=[point(y, v, selection) for y in years])
        for v, label, selection in facets
    ]
    title = (
        labels[0]
        if len(keys) == 1
        else (
            "مقایسهٔ " + f(len(keys)) + " شاخص"
            if split == "item"
            else "جمع " + f(len(keys)) + " قلم انتخابی"
        )
    )
    if metric == "quantity":
        title = "مقدار تأمین " + title
    elif metric == "share":
        title = "سهم " + title
    elif len(keys) == 1 and (codes or index[keys[0]]["kind"] == "expense"):
        title = "هزینهٔ " + title
    elif len(keys) > 1 and split == "item" and set(keys) == set(GROUPS["s05"]):
        title = "اجزای درآمد غیرشغلی نقدی بدون یارانه"
    unit = {"share": "درصد", "cost": "تومان جاری", "quantity": "کیلوگرم"}[metric]
    scope = [
        "کل کشور"
        if len(params["provinces"]) == 31
        else "، ".join(geo[v] for v in params["provinces"]),
        " و ".join(AREAS[a] for a in params["areas"]),
        "همهٔ دهک‌ها"
        if len(params["deciles"]) == 10
        else "دهک " + "، ".join(map(f, params["deciles"])),
    ]
    subtitle = (
        (
            "سهم از کل گروه"
            if metric == "share"
            else "میانگین سالانهٔ " + ("هر خانوار" if basis == "household" else "هر نفر")
        )
        + " · "
        + unit
    )
    if years[-1] - years[0] + 1 != len(years):
        warn(
            "فقط سال‌های انتخاب‌شده نمایش داده می‌شوند. فاصلهٔ زمانی روی محور حفظ شده است."
        )
    return dict(
        years=years,
        title=title,
        subtitle=subtitle,
        scope=" · ".join(scope),
        unit=unit,
        notes=notes,
        series=series,
    )
