"""Regional comparisons, changes, baskets, and cross-section searches."""

from collections import defaultdict
from contextlib import closing
from statistics import correlation, StatisticsError
from urllib.parse import urlencode

if __package__:
    from . import trends, combined, cross_search
else:
    import trends
    import combined
    import cross_search

IDS = {
    *range(81, 95),
    *range(101, 106),
    *range(107, 111),
    *range(115, 121),
    136,
    137,
    139,
}
MISSING = {}
FA = trends.f
MONEY = "تومان برای هر خانوار"
KG = "کیلوگرم برای هر خانوار"
ALL = list(range(31))
TEN = list(range(1, 11))
BOTH = ["Urban", "Rural"]


def pairs(fn, *arrays):
    return [fn(*xs) if None not in xs else None for xs in zip(*arrays)]


def sub(a, b):
    return pairs(lambda x, y: x - y, a, b)


def delta(a):
    return None if a[0] is None or a[-1] is None else a[-1] - a[0]


def changes(a):
    return [None] + sub(a[1:], a[:-1])


def weights(q, by):
    # Only use these weights for cells with independently releasable means.
    assert by in ("area", "province,decile")
    parts = []
    args = []
    for key in ("year", "area", "province", "decile"):
        vals = q[key + "s"]
        parts.append(f"{key} in ({trends.marks(vals)})")
        args.extend(vals)
    with closing(trends.connect("survey")) as db:
        return {
            tuple(row[:-2]): tuple(row[-2:])
            for row in db.execute(
                f"SELECT year,{by},sum(w),sum(w*members) FROM cells WHERE "
                + " AND ".join(parts)
                + f" GROUP BY year,{by} HAVING sum(n)>=5",
                args,
            )
        }


def compute(q):
    i = q["id"]
    years = q["years"]
    y0, y1 = years[0], years[-1]
    n = len(years)
    cat = q["cat"]
    labels = {p["id"]: p["label"] for p in cat["provinces"]}
    index = {p["id"]: p for p in cat["items"]}
    ps = q["provinces"]
    factor = [q["factors"][y] * 10 for y in years]
    rows = []
    warnings = []
    answer = dict(rows=rows, warnings=warnings)

    def row(label, unit, vals):
        rows.append([label, unit, vals])

    def end(label, unit, v):
        row(label, unit, [None] * (n - 1) + [v])

    def done(note, insight=""):
        answer.update(note=note, insight=insight)
        return answer

    def warn(note):
        if note not in warnings:
            warnings.append(note)

    def query(keys, split="none", metric="cost", **filters):
        opts = {
            k: ",".join(map(str, filters.get(k, q[k])))
            for k in ("years", "provinces", "deciles", "areas")
        }
        opts.update(items=",".join(keys), basis="household", split=split, metric=metric)
        data = trends.query(urlencode(opts), cat)
        for msg in data["notes"]:
            if any(
                k in msg
                for k in (
                    "خانوار گزارش",
                    "پنهان",
                    "کمتر از",
                    "برآورد از",
                    "ثبت نشده",
                    "تغییر کرده",
                )
            ):
                warn(msg)
        out = {}
        for s in data["series"]:
            vals = []
            for p in s["points"]:
                v = p["value"]
                if v is not None and (
                    0 < (p["n"] or 0) < 30
                    or 0 < (p["reporters"] or 0) < 30
                    or "۳۰ خانوار" in p["reason"]
                ):
                    warn("برخی نتایج بر پایهٔ نمونهٔ کوچک‌اند. در تفسیر احتیاط کنید.")
                if v is not None and metric == "cost":
                    v *= q["factors"][p["year"]] * 10
                vals.append(v)
            out[s["id"]] = vals
        return out

    def net(**kw):
        return query(["net"], **kw)["all"]

    def qty(items, **kw):
        return query(items, metric="quantity", **kw)["all"]

    if i in (81, 83, 84, 85, 117, 118, 120):
        prov = {int(k): v for k, v in query(["net"], "province", provinces=ALL).items()}
        country = net(provinces=ALL)
        desc = "هزینهٔ خالص سالانهٔ خانوار به قیمت ثابت. مرجع کشور با همان دهک و سکونت از کل نمونه به دست آمده است. "
        if i == 85:
            for p in ps:
                other = net(provinces=[k for k in ALL if k != p])
                row("فاصلهٔ " + labels[p], MONEY, sub(prov[p], other))
                row(labels[p], MONEY, prov[p])
                row("کشور بدون " + labels[p], MONEY, other)
            return done(desc + "هر استان از مرجع خودش کنار گذاشته شده است.")
        if i == 117:
            for p in ps:
                streak = []
                for j, diff in enumerate(changes(prov[p])):
                    if diff is None:
                        streak.append(None)
                    elif diff < 0:
                        streak.append((streak[-1] or 0) + 1)
                    else:
                        streak.append(0)
                row(labels[p] + "، مدت افت", "سال", streak)
                row(labels[p], MONEY, prov[p])
            return done(
                desc
                + "طول افت در هر سال از آخرین رشتهٔ پیوستهٔ کاهش تا همان سال محاسبه شده است. سال فاقد مشاهده رشته را قطع می‌کند."
            )
        if i == 118:
            matched = [p for p in ps if delta(prov[p]) is not None]
            if delta(country) is None or not matched:
                raise ValueError("دو سر دوره برای مقایسه با کشور معتبر نیستند.")
            opposite = [p for p in matched if delta(country) * delta(prov[p]) < 0]
            row("کشور", MONEY, country)
            for p in ps:
                row(labels[p] + ("، خلاف جهت" if p in opposite else ""), MONEY, prov[p])
            return done(
                desc,
                "از "
                + FA(len(matched))
                + " استان قابل مقایسه، "
                + FA(len(opposite))
                + " استان در دو سر دوره خلاف جهت کشور حرکت کردند.",
            )
        if i == 120:
            for p in ps:
                row(
                    labels[p],
                    MONEY,
                    pairs(lambda c, v: max(c - v, 0), country, prov[p]),
                )
            rows.sort(
                key=lambda r: r[2][-1] if r[2][-1] is not None else -1, reverse=True
            )
            row("سطح مرجع کشور", MONEY, country)
            return done(
                desc
                + "هر ردیف فاصلهٔ رو به پایین با میانگین کشور را نشان می‌دهد. مقدار صفر یعنی هزینه کمتر از میانگین نبود."
            )
        pool = ALL if i == 81 else ps
        ranks = {}
        for p in pool:
            ranks[p] = []
            for j, x in enumerate(prov[p]):
                vals = [
                    prov[k][j]
                    for k in pool
                    if prov[k][j] is not None
                    and (i != 84 or delta(prov[k]) is not None)
                ]
                ranks[p].append(
                    1 + sum(v > x for v in vals)
                    if x is not None and (i != 84 or delta(prov[p]) is not None)
                    else None
                )
        order = sorted(ps, key=lambda p: ranks[p][-1] or 100)
        for p in order:
            if i == 84:
                row("رتبهٔ " + labels[p], "رتبه", ranks[p])
            row(labels[p], MONEY, prov[p])
            if i == 81:
                row("رتبهٔ " + labels[p], "رتبه", ranks[p])
        row("کشور", MONEY, country)
        row(
            "استان‌های مبنای مقایسه",
            "استان",
            [sum(ranks[p][j] is not None for p in pool) for j in range(n)],
        )
        eligible = [p for p in order if ranks[p][-1]]
        extrema = ""
        if eligible:
            lo, hi = prov[eligible[-1]][-1], prov[eligible[0]][-1]
            extrema = (
                "در سال "
                + FA(y1)
                + " در محدودهٔ انتخابی، بالاترین هزینه در "
                + "، ".join(labels[p] for p in eligible if prov[p][-1] == hi)
                + " و پایین‌ترین در "
                + "، ".join(labels[p] for p in eligible if prov[p][-1] == lo)
                + " ثبت شد."
            )
        return done(
            desc
            + (
                "رتبه در کل کشور محاسبه می‌شود."
                if i == 81
                else "مقایسه بین استان‌های منتخب است."
            )
            + (
                " فقط استان‌های حاضر در هر دو سر دوره وارد رتبه‌بندی شده‌اند."
                if i == 84
                else ""
            ),
            extrema,
        )
    if i == 82:
        if len(ps) == 31:
            a, b = ps[:1], ps[1:]
        else:
            a, b = ps, [p for p in ALL if p not in ps]
        row("منطقهٔ اول", MONEY, net(provinces=a))
        row("منطقهٔ دوم", MONEY, net(provinces=b))
        row("فاصلهٔ دو منطقه", MONEY, sub(rows[0][2], rows[1][2]))
        return done(
            "هزینهٔ خالص سالانهٔ خانوار در منطقهٔ اول شامل "
            + "، ".join(labels[p] for p in a)
            + " با سایر استان‌های کشور مقایسه شده است. در صورت انتخاب کل کشور، استان مرکزی مرجع نخست است."
        )
    if 86 <= i <= 90 or i == 115:
        area = query(["net"], "area", areas=BOTH)
        u, r = area["Urban"], area["Rural"]
        diff = sub(u, r)
        msg = "هزینهٔ خالص سالانهٔ خانوارهای شهری و روستایی در استان‌ها و دهک‌های یکسان. "
        intro = ""
        if i in (90, 115):
            w = weights(dict(q, areas=BOTH), "area")

            def share(y):
                if (y, "Urban") in w and (y, "Rural") in w:
                    a = w[y, "Urban"][0]
                    return a / (a + w[y, "Rural"][0])

            s = [share(y) for y in years]
            actual = pairs(lambda a, b, t: a * t + b * (1 - t), u, r, s)
            if actual[0] is None:
                raise ValueError("وزن یا برآورد یکی از دو گروه در سال پایه معتبر نیست.")
            if i == 90:
                std = pairs(lambda a, b: a * s[0] + b * (1 - s[0]), u, r)
                row("اثر تغییر ترکیب", MONEY, sub(actual, std))
                row("با وزن ثابت سال آغاز", MONEY, std)
                row("با وزن همان سال", MONEY, actual)
            else:
                mix = pairs(
                    lambda a, b, t: (t - s[0]) * (a + u[0] - b - r[0]) / 2, u, r, s
                )
                within = pairs(
                    lambda a, b, t: (
                        (s[0] + t) * (a - u[0]) + (2 - s[0] - t) * (b - r[0])
                    )
                    / 2,
                    u,
                    r,
                    s,
                )
                row("اثر ترکیب", MONEY, mix)
                row("اثر درون‌گروهی", MONEY, within)
                row("تغییر کل از سال مبنا", MONEY, sub(actual, [actual[0]] * n))
            row(
                "سهم خانوار شهری",
                "درصد",
                [100 * x if x is not None else None for x in s],
            )
            msg += (
                "وزن گروه سهم آن از تعداد وزنی خانوارهاست. مبنای مقایسه سال "
                + FA(y0)
                + " است."
            )
        elif i == 87:
            row(
                "نسبت شهر به روستا",
                "برابر",
                pairs(lambda a, b: a / b if b > 0 else None, u, r),
            )
        elif i == 88:
            row("اندازهٔ شکاف", MONEY, pairs(abs, diff))
        else:
            row("شهر منهای روستا", MONEY, diff)
            if i == 89 and delta(diff) is not None:
                intro = (
                    "ترتیب شهر و روستا در دو سر دوره وارونه شد."
                    if diff[0] * diff[-1] < 0
                    else "در مقایسهٔ آغاز و پایان، وارونگی کامل دیده نشد."
                )
        row("شهر", MONEY, u)
        row("روستا", MONEY, r)
        return done(msg, intro)
    if 91 <= i <= 94:
        d = query(["net"], "decile", deciles=TEN)
        if i == 92:
            row("دهم منهای اول", MONEY, sub(d["10"], d["1"]))
            row(
                "نسبت دهم به اول",
                "برابر",
                pairs(lambda a, b: a / b if b > 0 else None, d["10"], d["1"]),
            )
        if i == 93:
            for group in (TEN[:3], TEN[3:7], TEN[7:]):
                row(
                    "دهک‌های " + FA(group[0]) + " تا " + FA(group[-1]),
                    MONEY,
                    net(deciles=group),
                )
        else:
            for k in [1, 10] if i == 92 else TEN:
                vals = d[str(k)]
                if i == 94:
                    row(
                        "رشد هزینهٔ دهک " + FA(k),
                        "درصد",
                        pairs(
                            lambda a: a / vals[0] * 100 - 100
                            if vals[0] and vals[0] > 0
                            else None,
                            vals,
                        ),
                    )
                row("دهک " + FA(k), MONEY, vals)
        if i == 94:
            # Add the physical series separately, keeping all ten national deciles.
            for k, v in query(q["items"], "decile", "quantity", deciles=TEN).items():
                row("مقدار سبد در دهک " + FA(k), KG, v)
        return done(
            "هزینهٔ خالص سالانهٔ خانوار به قیمت ثابت. مرز دهک در هر سال در سطح کشور و جداگانه برای شهر و روستا تعیین می‌شود. در این مقایسه گروه‌های دهکی از پیش تعریف شده‌اند."
        )
    items = q["items"]
    items2 = q["items2"]
    if i == 116:
        vals = query(items, metric="share")["all"]
        limit = q["threshold"]
        distance = pairs(lambda x: x - limit, vals)
        row("فاصله از حد", "واحد درصد", distance)
        row("سهم سبد از کل هزینه", "درصد", vals)
        row("حد انتخابی", "درصد", [limit] * n)
        cross = next(
            (
                y
                for y, a, b in zip(years[1:], distance, distance[1:])
                if a is not None and b is not None and a <= 0 < b
            ),
            None,
        )
        if all(v is None for v in vals):
            raise ValueError("سهم سبد در این دامنه قابل محاسبه نیست.")
        return done(
            "حد هشدار از فرم گرفته شده است. عبور تنها میان دو سال متوالی معتبر سنجیده می‌شود.",
            "اولین عبور مشاهده‌شده در " + FA(cross) + " بود."
            if cross
            else "در فاصله‌های قابل بررسی گذار از زیر حد یا روی آن به بالای حد ثبت نشد.",
        )
    if i == 119:
        groups = {
            "برنج": ["c1111" + str(k) for k in range(1, 9)],
            "نان": ["c1114" + str(k) for k in range(1, 5)],
            "گوشت قرمز": ["c11211", "c11212"],
        }
        inc = query(["income"])["all"]
        baskets = {k: qty(v) for k, v in groups.items()}
        valid = [
            int(sum(v[0] is not None and v[t] is not None for v in baskets.values()))
            for t in range(n)
        ]
        falls = [
            sum(
                v[0] is not None and v[t] is not None and v[t] < v[0]
                for v in baskets.values()
            )
            if valid[t]
            else None
            for t in range(n)
        ]
        row("گروه‌های دارای افت از سال مبنا", "گروه", falls)
        row("گروه‌های دارای پوشش مشترک", "گروه", valid)
        row("درآمد واقعی", MONEY, inc)
        for k, v in baskets.items():
            row(k, KG, v)
        if not valid[-1] or delta(inc) is None:
            raise ValueError(
                "برای دو سر بازه، پوشش مشترک درآمد و مقدار ضروریات لازم است."
            )
        msg = (
            "افت هم‌زمان درآمد واقعی و مقدار دست‌کم یک گروه دیده شد."
            if delta(inc) < 0 and falls[-1]
            else "در مقایسهٔ معتبر دو سر بازه، شرط افت هم‌زمان برقرار نبود."
        )
        return done(
            "گروه‌های آزمون شامل هشت کد برنج، چهار نان سنتی و دو کد گوشت گوسفند و گاو هستند. مرجع هر سال ابتدای دوره است.",
            msg,
        )
    if i == 136:
        data = query(items, "item", "quantity")
        valid = [sum(v[j] is not None for v in data.values()) for j in range(n)]
        with closing(trends.connect("items")) as con:
            present = set(map(tuple, con.execute("select year,code from item_years")))
        absent = [sum((y, int(k[1:])) not in present for k in items) for y in years]
        row("نرخ پوشش", "درصد", [v * 100 / len(items) for v in valid])
        row("کد قابل گزارش", "قلم", valid)
        row("کد فاقد پوشش در سال", "قلم", absent)
        row(
            "کد دارای پوشش سال ولی فاقد رقم مجاز در برش",
            "قلم",
            [len(items) - v - a for v, a in zip(valid, absent)],
        )
        for k, v in data.items():
            row(index[k]["label"], KG, v)
        return done(
            "درصد پوشش، سهم کدهای قابل گزارش از فهرست ثابت است. پوشش صفر به معنای تأمین صفر نیست. نبود مشاهده در برش، فقدان مقدار معتبر و نمونهٔ ناکافی از نبود کد در کل سال جدا شده‌اند."
        )
    if i == 137:
        prefixes = {int(k[1:]) // 10 for k in items}
        full = [
            k
            for k, m in index.items()
            if m["kind"] == "item"
            and m["unit"] == "kg"
            and int(k[1:]) // 10 in prefixes
        ]
        if set(items) == set(full):
            raise ValueError(
                "انتخاب فعلی همهٔ اقلام خانواده را در بر دارد. زیرمجموعهٔ کوچک‌تری انتخاب کنید."
            )
        a, b = qty(items), qty(full)
        if delta(a) is None or delta(b) is None:
            raise ValueError(
                "برای سبد محدود و خانوادهٔ کامل، پوشش مشترک دو سر دوره نداریم."
            )
        row("خانوادهٔ کامل", KG, b)
        row("سبد محدود", KG, a)
        row("اختلاف دو تعریف", KG, sub(b, a))
        return done(
            "خانواده یعنی همهٔ اقلام کیلویی با پیشوند یکسان پس از کنار گذاشتن رقم آخر کد. فهرست کامل شامل "
            + FA(len(full))
            + " قلم است.",
            "جهت تغییر معکوس شد."
            if delta(a) * delta(b) < 0
            else "دو تعریف، جهت‌های معکوس نشان ندادند.",
        )
    if i in (101, 102, 105):
        a, b = qty(items), qty(items2)
        da, db = changes(a), changes(b)
        common = [(x, y) for x, y in zip(da, db) if x is not None and y is not None]
        if not common:
            raise ValueError("برای دو سبد هیچ فاصلهٔ سالانهٔ مشترکی نداریم.")
        msg = ""
        if i == 102:
            hits = sum(x * y < 0 for x, y in common)
            end("سهم جفت‌سال‌های خلاف جهت", "درصد", 100 * hits / len(common))
            msg = (
                FA(hits)
                + " فاصله از "
                + FA(len(common))
                + " فاصلهٔ مشترک حرکت خلاف جهت داشت."
            )
        if i == 105:
            if len(common) < 3:
                raise ValueError(
                    "حداقل سه تغییر سالانهٔ مشترک برای این گزارش انتخاب کنید."
                )
            try:
                coef = correlation(*zip(*common))
            except StatisticsError:
                raise ValueError(
                    "با تغییرات ثابت، همبستگی پیرسون قابل محاسبه نیست."
                ) from None
            end("همبستگی تغییرهای سالانه", "ضریب", coef)
            msg = (
                "ضریب بر مبنای "
                + FA(len(common))
                + " فاصلهٔ مشترک و فقط از اختلاف‌های پیاپی محاسبه شده است."
            )
        if i == 101:
            if delta(a) is None or delta(b) is None:
                raise ValueError("مقدار هر دو سبد در آغاز و پایان لازم است.")
            msg = "تغییر دو سبد در دو سر دوره " + (
                "خلاف جهت بود."
                if delta(a) * delta(b) < 0
                else "هم‌جهت بود."
                if delta(a) * delta(b) > 0
                else "دست‌کم برای یک سبد صفر بود."
            )
        row("سبد اول", KG, a)
        row("سبد دوم", KG, b)
        row("تغییر سالانهٔ اول", KG, da)
        row("تغییر سالانهٔ دوم", KG, db)
        return done(
            "دو سبد ثابت بدون اشتراک کد. مقایسه بر مبنای کیلوگرم سالانهٔ تأمین هر خانوار است. حرکت مخالف به‌تنهایی شاهد جانشینی نیست.",
            msg,
        )
    if y0 == y1 or y1 > 1403:
        raise ValueError(
            "برای جست‌وجوی کالایی دو سال تفصیلی متفاوت تا ۱۴۰۳ انتخاب کنید."
        )

    def endpoints(keys, split):
        params = dict(
            items=keys,
            years=[y0, y1],
            **{k: q[k] for k in ("areas", "deciles", "provinces")},
        )
        text = urlencode({k: ",".join(map(str, v)) for k, v in params.items()})
        return combined.query(text + "&split=" + split, cat)["series"]

    def points(s):
        return (
            [s["points"][0]["values"][3]]
            + [None] * (n - 2)
            + [s["points"][-1]["values"][3]]
        )

    if i == 104:
        results = []
        for d in q["deciles"]:
            a = endpoints_by_decile(q, d, items)
            b = endpoints_by_decile(q, d, items2)
            for x, y in zip(a, b):
                vals = points(x), points(y)
                if None in [delta(v) for v in vals]:
                    continue
                small = any(p["small"] for p in x["points"] + y["points"])
                results.append(
                    (
                        delta(vals[0]),
                        delta(vals[1]),
                        labels[int(x["id"])] + "، دهک " + FA(d),
                        small,
                    )
                )
        if not results:
            raise ValueError("هیچ برش مشترک معتبر برای دو سبد در این دامنه پیدا نشد.")
        ranked = sorted(results, key=lambda t: -abs(t[0]))
        hits = sum(x * y < 0 for x, y, _, _ in results)
        end("برش‌های خلاف جهت", "ترکیب", hits)
        end("برش‌های قابل مقایسه", "ترکیب", len(results))
        for x, y, label, small in ranked:
            label += ("، خلاف جهت" if x * y < 0 else "") + (
                "، نمونهٔ کوچک" if small else ""
            )
            end(label + "، تغییر اول", KG, x)
            end(label + "، تغییر دوم", KG, y)
        return done(
            "مقادیر در ستون پایان، اختلاف دو سر دوره هستند. ردیف‌ها به ترتیب قدر مطلق تغییر سبد اول در هر استان و دهک آمده‌اند. نتایج کم‌نمونه باید با احتیاط خوانده شوند."
        )
    pattern = q["pattern"]
    descr = "، ".join(
        k + " " + {"+": "افزایشی", "-": "کاهشی", "0": "ثابت"}[s]
        for k, s in zip(
            [
                "درآمد واقعی",
                "هزینهٔ واقعی",
                "سهم",
                "مقدار",
                "مبلغ واقعی",
                "ارزش واقعی هر کیلو",
            ],
            pattern,
        )
        if s != "*"
    )

    def match(a, b):
        if a[4] is None or b[4] is None:
            return None
        if any(s != "*" and (x is None or y is None) for s, x, y in zip(pattern, a, b)):
            return None
        return all(
            s == "*" or s == ("+" if y > x else "-" if y < x else "0")
            for s, x, y in zip(pattern, a, b)
        )

    def compare(series):
        a, b = series["points"]

        def real(t, f):
            return [
                x * f if j not in (2, 3) and x is not None else x
                for j, x in enumerate(t["values"])
            ]

        return match(real(a, factor[0]), real(b, factor[-1])), a["small"] or b["small"]

    if i in (103, 107, 139):
        data = [
            s for s in endpoints(["all"], "item") if index[s["id"]]["kind"] == "item"
        ]
        if i == 103:
            ref = delta(qty(items))
            if ref is None or ref == 0:
                raise ValueError("برای سبد مرجع دو سر معتبر و تغییر غیرصفر لازم است.")
            usable = [
                s for s in data if s["id"] not in items and delta(points(s)) is not None
            ]
            opposites = sum(delta(points(s)) * ref < 0 for s in usable)
            end("اقلام خلاف جهت", "قلم", opposites)
            end("اقلام هم‌جهت", "قلم", sum(delta(points(s)) * ref > 0 for s in usable))
            end("اقلام قابل بررسی", "قلم", len(usable))
            end("تغییر سبد مرجع", KG, ref)
            for s in sorted(usable, key=lambda s: -abs(delta(points(s)))):
                v = delta(points(s))
                mark = "خلاف جهت" if v * ref < 0 else "هم‌جهت" if v else "ثابت"
                if any(p["small"] for p in s["points"]):
                    mark += "، نمونهٔ کوچک"
                end(index[s["id"]]["label"] + "، " + mark, KG, v)
            return done(
                "اختلاف مقدار پایان و آغاز برای اقلام کیلویی خارج از سبد مرجع، به ترتیب بزرگی مطلق تغییر. مقدار هر قلم در ستون پایان، تغییر کل دوره است."
            )
        tests = [(s, *compare(s)) for s in data]
        valid = [t for t in tests if t[1] is not None]
        if not valid:
            raise ValueError("برای الگوی تعیین‌شده هیچ قلم با پوشش کافی پیدا نشد.")
        matched = [t for t in valid if t[1]]
        safe = [t for t in matched if not t[2]]
        if i == 139:
            end("منطبق پس از حذف نمونه‌های کوچک", "قلم", len(safe))
            end("قابل بررسی پس از حذف", "قلم", sum(not t[2] for t in valid))
        end("اقلام منطبق", "قلم", len(matched))
        end("اقلام با پوشش کافی", "قلم", len(valid))
        if i == 107:
            for s, _, small in matched:
                end(
                    index[s["id"]]["label"] + ("، نمونهٔ کوچک" if small else ""),
                    MONEY,
                    (
                        s["points"][1]["values"][4] * factor[-1]
                        - s["points"][0]["values"][4] * factor[0]
                    ),
                )
        return done(
            "شرط‌ها در دو سر بازه شامل "
            + descr
            + " است. ستون پایان شمار موارد کل دوره و برای اقلام منطبق، تغییر مبلغ واقعی در دوره را نشان می‌دهد. موارد بدون داده از مخرج خارج‌اند."
        )
    if i == 108:
        area = q["areas"][0] if len(q["areas"]) == 1 else "all"
        data = cross_search.query(
            urlencode(dict(years=f"{y0},{y1}", areas=area, basis="household")), cat
        )
        counts = defaultdict(lambda: [0, 0, 0])

        def six(inc, net, cost, qty, unit, f):
            return [
                inc * f if inc is not None else None,
                net * f,
                cost / net * 100 if net > 0 else None,
                qty,
                cost * f,
                unit * f if unit is not None else None,
            ]

        for code, idx, small, c0, k0, u0, c1, k1, u1 in data["rows"]:
            p, d, i0, e0, i1, e1 = data["contexts"][idx]
            if p not in ps or d not in q["deciles"]:
                continue
            ok = match(
                six(i0, e0, c0, k0, u0, factor[0]), six(i1, e1, c1, k1, u1, factor[-1])
            )
            if ok is not None:
                counts[p][0] += int(ok)
                counts[p][1] += 1
                counts[p][2] += small
        if not counts:
            raise ValueError("هیچ ترکیب دارای پوشش معتبر برای الگو وجود ندارد.")
        end("ترکیب‌های منطبق", "ترکیب", sum(t[0] for t in counts.values()))
        end("ترکیب‌های قابل بررسی", "ترکیب", sum(t[1] for t in counts.values()))
        end("استان‌های دارای انطباق", "استان", sum(t[0] > 0 for t in counts.values()))
        for p, (hits, total, small) in counts.items():
            end(labels[p] + "، منطبق", "ترکیب", hits)
            end(labels[p] + "، معتبر", "ترکیب", total)
            if small:
                warn("برخی ترکیب‌ها بر پایهٔ نمونهٔ کوچک‌اند.")
        return done(
            "هر ترکیب کالا، استان و دهک با شرط‌های "
            + descr
            + " در دو سر بازه یک بار شمرده شد. کل دوره در ستون پایان نمایش داده می‌شود."
        )
    if i in (109, 110):
        pop = weights(q, "province,decile")
        counts = defaultdict(list)
        for d in q["deciles"]:
            for s in endpoints_by_decile(q, d, items):
                p = int(s["id"])
                ok, small = compare(s)
                if ok is not None and (y1, p, d) in pop:
                    counts[p].append((d, ok, pop[y1, p, d][1]))
                    if small:
                        warn("برخی گروه‌ها نمونهٔ کوچک دارند.")
        flat = [t for ts in counts.values() for t in ts]
        if not flat:
            raise ValueError("گروه قابل مقایسه‌ای برای این سبد و الگو وجود ندارد.")
        if i == 110:
            end(
                "سهم جمعیت گروه‌های منطبق",
                "درصد",
                100
                * sum(v for d, hit, v in flat if hit)
                / sum(v for d, hit, v in flat),
            )
        for p, ts in counts.items():
            end(labels[p] + "، دهک‌های منطبق", "دهک", sum(t[1] for t in ts))
            end(labels[p] + "، دهک‌های قابل مقایسه", "دهک", len(ts))
            if i == 110:
                end(
                    labels[p] + "، سهم جمعیت",
                    "درصد",
                    100
                    * sum(v for d, hit, v in ts if hit)
                    / sum(v for d, hit, v in ts),
                )
        return done(
            "الگوی دو سر بازه شامل "
            + descr
            + " است. مبنای گروه، استان و دهک است. وزن جمعیت از مجموع اعضای وزنی سال پایانی در برش‌های دارای پوشش مشترک می‌آید."
        )
    raise ValueError("عنوان محاسبه نامعتبر است.")


def endpoints_by_decile(q, d, items):
    args = dict(
        years=str(q["years"][0]) + "," + str(q["years"][-1]),
        provinces=",".join(map(str, q["provinces"])),
        deciles=d,
        areas=",".join(q["areas"]),
        split="province",
        basis="household",
        items=",".join(items),
    )
    return combined.query(urlencode(args), q["cat"])["series"]
