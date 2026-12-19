"""Local aggregate-only report dispatch. Every report has one computational owner."""

import json
from math import fsum, isclose, isfinite
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qsl, urlencode

if __package__:
    from . import trends, report_compare, report_economy, report_micro
else:
    import trends
    import report_compare
    import report_economy
    import report_micro

HERE = Path(__file__).parent
CPI = json.loads((HERE / "public/cpi.json").read_text("utf-8"))
ANNUAL = {r["year"]: r["index"] for r in CPI["annual"]}
GROUPS = json.loads((HERE / "report_cpi.json").read_text("utf-8"))
ORIGINAL = {1, 61, 62, 66, 67, 68, 69, 70, 75, 76, 77, 78, 79, 80, 106, 138}
MODULES = [report_economy, report_micro, report_compare]
MISSING = {
    140: "برای برآورد خطای تغییر، مشخصات طرح نمونه‌گیری هر موج، شناسهٔ طبقه و واحد اولیه، و میزان هم‌پوشانی نمونه‌ها یا وزن‌های تکراری معتبر لازم است. وزن نهایی خانوار به‌تنهایی کافی نیست.",
    142: "قیمت مشاهده‌شدهٔ یک واحد استاندارد با برند، کیفیت و بسته‌بندی یکسان، تاریخ و مکان فروش و وزن فروشگاه‌های قابل مقایسه لازم است. ارزش ضمنی خرید خانوار جای آن را نمی‌گیرد.",
    143: "مقدار خوراک مصرف‌شدهٔ هر فرد، ضایعات و سهم خوراکی، جدول ترکیب مواد غذایی و نیاز مرجع هر فرد بر حسب سن، جنس و وضعیت فیزیولوژیک لازم است.",
    144: "کلید طولی معتبر برای پیوند همان خانوارها در دو موج، قواعد ورود و خروج و وزن اصلاح ریزش نمونه لازم است. تکرار نشانی به معنای تکرار خانوار نیست.",
    145: "زمان و دامنهٔ اجرای سیاست، میزان مواجهه با آن، گروه مقایسهٔ معتبر و داده‌های پیش و پس از اجرا با قیمت نسبی و مشخصات کالاها لازم است. طرح شناسایی اثر هم باید قابل دفاع باشد.",
}
for module in MODULES:
    MISSING.update(module.MISSING)
OWNERS = {i: m for m in MODULES for i in m.IDS}
CPI_IDS = {71, 72, 73, 74, 141}
SUPPORTED = ORIGINAL | set(OWNERS) | CPI_IDS
SINGLE = {95: 1404, **{i: 1403 for i in report_micro.HOME}}
BASKETS = {
    8,
    28,
    33,
    34,
    63,
    64,
    65,
    94,
    101,
    102,
    103,
    104,
    105,
    109,
    110,
    113,
    114,
    116,
    132,
    133,
    136,
    137,
}
SECOND = {33, 101, 102, 104, 105}
EXPENSE_ITEMS = {8, 28, 33, 34, 113, 114, 116, 132}
LOCK = Lock()


def manifest():
    return dict(
        supported=sorted(SUPPORTED),
        missing=MISSING,
        single=SINGLE,
        baskets=sorted(BASKETS),
        second=sorted(SECOND),
        groups=list(GROUPS["total"]),
        expenseItems=sorted(EXPENSE_ITEMS),
    )


def parse(query, cat, *, allow_current=False, original=False):
    params = dict(parse_qsl(query, keep_blank_values=True, max_num_fields=24))
    keys = {
        "years",
        "areas",
        "provinces",
        "deciles",
        "items",
        "items2",
        "id",
        "price",
        "threshold",
        "payment",
        "rounds",
        "shock",
        "month",
        "pattern",
        "group",
    }
    if params.keys() - keys or len(params) != len(
        parse_qsl(query, keep_blank_values=True)
    ):
        raise ValueError("پارامتر گزارش ناشناخته یا تکراری است.")

    def param(key, default, low, high, kind=int):
        try:
            v = kind(params.get(key, default))
            if isfinite(v) and low <= v <= high:
                return v
        except (ValueError, OverflowError):
            pass
        raise ValueError("یکی از پارامترهای عددی گزارش خارج از محدوده است.")

    i = param("id", 0, 1, 145)
    if i not in (SUPPORTED if original else set(OWNERS) | CPI_IDS):
        raise ValueError(MISSING.get(i, "این عنوان از مسیر دیگری محاسبه می‌شود."))
    filters = {
        k: params.get(k, "all") for k in ("years", "areas", "provinces", "deciles")
    }
    filters["items"] = params.get("items", "c11211,c11212")
    q, index = trends.parse(urlencode(filters), cat)
    years = q["years"]
    if years != list(range(years[0], years[-1] + 1)):
        raise ValueError("سال‌های گزارش باید پیوسته باشند.")
    if i in SINGLE and years != [SINGLE[i]]:
        raise ValueError(
            "این گزارش تنها برای سال " + trends.f(SINGLE[i]) + " قابل محاسبه است."
        )
    q["items2"] = params.get("items2", "c11117,c11118").split(",")
    for items in (q["items"], q["items2"]):
        if (
            len(set(items)) != len(items)
            or not 1 <= len(items) <= 6
            or any(
                x not in index
                or index[x]["kind"] != "item"
                or (i not in EXPENSE_ITEMS and index[x]["unit"] != "kg")
                for x in items
            )
        ):
            raise ValueError(
                "برای هر سبد یک تا شش قلم متفاوت با واحد سازگار انتخاب کنید."
            )
    if i in SECOND and set(q["items"]) & set(q["items2"]):
        raise ValueError("برای این مقایسه دو سبد بدون قلم مشترک انتخاب کنید.")
    price = (
        0
        if allow_current and params.get("price") == "0"
        else param("price", 1403, min(ANNUAL), max(ANNUAL))
    )
    pattern = params.get("pattern", "***-**")
    if len(pattern) != 6 or set(pattern) - set("+-0*") or pattern == "******":
        raise ValueError("دست‌کم یک جهت برای الگوی جست‌وجو انتخاب کنید.")
    q.update(
        id=i,
        price=price,
        pattern=pattern,
        month=param("month", 12, 1, 12),
        group=param("group", 0, 0, len(GROUPS["total"]) - 1),
        payment=param("payment", 300000, 1, 10**11),
        rounds=param("rounds", 12, 1, 365),
        threshold=param("threshold", 10, 0, 100, float),
        shock=param("shock", 10, -100, 10000, float),
        factors={
            y: (ANNUAL[price] / v / 10 if price else 0.1) for y, v in ANNUAL.items()
        },
        cpi=ANNUAL,
        cat=cat,
    )
    return q


def cpi_result(q):
    i = q["id"]
    years = q["years"]
    if i == 141:
        key = list(GROUPS["total"])[q["group"]]
        rows = []
        for area, name in [("total", "کل کشور"), ("urban", "شهر"), ("rural", "روستا")]:
            data = GROUPS[area].get(key, {})

            def rate(y):
                x, b = data.get(str(y)), data.get(str(y - 1))
                if x and b:
                    return 100 * (x / b - 1)

            rows.append(
                ["تورم «" + key + "» در " + name, "درصد", [rate(y) for y in years]]
            )
            rows.append(
                [
                    "سطح «" + key + "» در " + name,
                    "عدد شاخص",
                    [data.get(str(y)) for y in years],
                ]
            )
        return dict(
            rows=rows,
            note="گروه «"
            + key
            + "». درصد تغییر میانگین دوازده شاخص ماهانه نسبت به سال قبل، به تفکیک کل کشور، خانوارهای شهری و روستایی. مبنا ۱۴۰۰ برابر ۱۰۰ است. دادهٔ شاخص استان و دهک در این مجموعه وجود ندارد.",
            warnings=[
                "برای سالی که میانگین کامل سال قبل در مجموعه نیست، نرخ محاسبه نمی‌شود."
            ]
            if any(None in r[2] for r in rows)
            else [],
        )
    field = {71: "mom", 72: "yoy", 73: "rate", 74: "index"}[i]
    months = (
        "فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند".split()
    )
    data = {(r["year"], r["month"]): r[field] for r in CPI["monthly"]}
    order = [q["month"]] + [m for m in range(1, 13) if m != q["month"]]
    rows = [
        [
            months[m - 1],
            "عدد شاخص" if i == 74 else "درصد",
            [data.get((y, m)) for y in years],
        ]
        for m in order
    ]
    return dict(
        rows=rows,
        note="شاخص کل خانوارهای کشور با پایهٔ ۱۴۰۰ برابر ۱۰۰. ماه مرجع "
        + months[q["month"] - 1]
        + " است. هر ستون همان ماه را در سال متفاوت نشان می‌دهد. منبع، سری ماهانهٔ مرکز آمار ایران در بانک شاخص قیمت سامانه است.",
        warnings=["نرخ‌هایی که دورهٔ مبنای کامل ندارند، خالی مانده‌اند."]
        if any(None in r[2] for r in rows)
        else [],
    )


def _rankings(q, rankings, totals):
    """Keep annual public codes, display labels and shares, never source rows."""
    permitted = (
        {v["id"] for v in q["cat"]["items"] if v["kind"] == "item"}
        if q["id"] == 32
        else set(report_economy.H)
    )
    out = []
    for year, row, total in zip(q["years"], rankings, totals, strict=True):
        source = row["entries"]
        if (
            year != row["year"]
            or total != row["total"]
            or len(source) != (3 if total is not None else 0)
            or len({e["code"] for e in source}) != len(source)
            or not isinstance(row["ties"], list)
            or not all(isinstance(t, str) for t in row["ties"])
        ):
            raise RuntimeError("invalid annual ranking")
        entries = []
        for rank, e in enumerate(source, 1):
            if (
                e["rank"] != rank
                or e["code"] not in permitted
                or not isinstance(e["label"], str)
                or not e["label"]
                or not isfinite(e["share"])
            ):
                raise RuntimeError("invalid ranking entry")
            entries.append(
                dict(
                    rank=rank, code=e["code"], label=e["label"], share=float(e["share"])
                )
            )
        if total is not None and not isclose(
            fsum(e["share"] for e in entries), total, abs_tol=1e-10
        ):
            raise RuntimeError("inconsistent ranking shares")
        out.append(
            dict(year=year, total=total, entries=entries, ties=list(row["ties"]))
        )
    return out


def compute(q):
    i = q["id"]
    result = cpi_result(q) if i in CPI_IDS else OWNERS[i].compute(q)
    # Whitelist the aggregate protocol. Never serialize intermediate data frames.
    rows = []
    for label, unit, values in result["rows"]:
        if (
            len(values) != len(q["years"])
            or not isinstance(label, str)
            or not isinstance(unit, str)
        ):
            raise RuntimeError("invalid report series")
        rows.append(
            [
                label,
                unit,
                [float(v) if v is not None and isfinite(v) else None for v in values],
            ]
        )
    if not any(v is not None for _, _, vs in rows for v in vs):
        raise ValueError(
            "در این محدوده دادهٔ قابل نمایش نداریم. "
            + " ".join(result.get("warnings", [])[:2])
        )
    payload = dict(
        rows=rows,
        note=result["note"],
        warnings=list(dict.fromkeys(result.get("warnings", []))),
        insight=result.get("insight", ""),
    )
    if i in (32, 35):
        payload["rankings"] = _rankings(q, result["rankings"], rows[0][2])
    return payload


def request(query, cat):
    with LOCK:
        return compute(parse(query, cat))
