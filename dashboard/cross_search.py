"""Two-wave, matched public commodity × province × decile aggregates."""

from contextlib import closing
from urllib.parse import parse_qsl

if __package__:
    from . import trends
else:
    import trends


def _parse(query_string, cat):
    params = {}
    for key, value in parse_qsl(query_string, keep_blank_values=True):
        if key not in ("years", "areas", "basis") or key in params:
            raise ValueError("پارامتر ناشناخته یا تکراری است.")
        params[key] = value
    requested = params.get("years", "").split(",")
    years = sorted(y for y in cat["years"] if str(y) in requested)
    if len(requested) != 2 or len(years) != 2:
        raise ValueError("برای جست‌وجو دو سال متفاوت از سال‌های موجود انتخاب کنید.")
    area = params.get("areas", "all")
    if area != "all" and area not in trends.AREAS:
        raise ValueError("محل سکونت معتبر نیست.")
    basis = params.get("basis", "household")
    if basis not in ("person", "household"):
        raise ValueError("مبنای محاسبه معتبر نیست.")
    return years, area, basis


def _contexts(years, area, basis):
    # Keep the household population separate from the valid-income population.
    # In a pooled query, combine the two settlement types before suppression.
    weight, valid_weight = (
        ("w*members", "people_i") if basis == "person" else ("w", "wi")
    )
    args = years if area == "all" else [*years, area]
    area_filter = "" if area == "all" else "AND area=?"
    sql = f"""
        SELECT year,province,decile,SUM(n),SUM(ni),SUM({weight}),SUM({valid_weight}),
               SUM(income*wi),SUM(net*w)
        FROM cells JOIN inc.earnings USING(year,area,province,decile)
        WHERE year IN (?,?) {area_filter}
        GROUP BY year,province,decile HAVING SUM(n)>=5
    """
    annual = {}
    with closing(trends.connect("survey")) as db:
        db.execute(
            "ATTACH DATABASE ? AS inc",
            ((trends.DIR / "earnings.sqlite").as_uri() + "?mode=ro",),
        )
        for year, province, decile, n, ni, w, wi, income, net in db.execute(sql, args):
            if w <= 0:
                continue
            i = income / wi * 0.1 if ni >= 5 and wi > 0 else None
            annual[year, province, decile] = (
                i,
                net / w * 0.1,
                w,
                n < 30 or 0 < ni < 30,
            )

    contexts = []
    lookup = {}
    for year, province, decile in annual:
        if year != years[0] or (years[1], province, decile) not in annual:
            continue
        i0, e0, w0, small0 = annual[year, province, decile]
        i1, e1, w1, small1 = annual[years[1], province, decile]
        lookup[province, decile] = (len(contexts), w0, w1, small0 or small1)
        contexts.append([province, decile, i0, e0, i1, e1])
    return contexts, lookup


# The item primary key is (code,year,area,province,decile). Keep each sort
# bounded to a single code and two waves, even with no secondary index.
_POOLED = """
    SELECT province,decile,
           SUM(reporters) FILTER (WHERE year=:first) AS r0,
           SUM(measured) FILTER (WHERE year=:first),
           SUM(cost) FILTER (WHERE year=:first),
           SUM(qty) FILTER (WHERE year=:first),
           SUM(reporters) FILTER (WHERE year=:last) AS r1,
           SUM(measured) FILTER (WHERE year=:last),
           SUM(cost) FILTER (WHERE year=:last),
           SUM(qty) FILTER (WHERE year=:last)
    FROM items WHERE code=:code AND year IN (:first,:last)
    GROUP BY province,decile HAVING r0>=5 AND r1>=5
"""
_SINGLE_AREA = """
    SELECT a.province,a.decile,a.reporters,a.measured,a.cost,a.qty,
           b.reporters,b.measured,b.cost,b.qty
    FROM items a JOIN items b USING(code,area,province,decile)
    WHERE a.code=:code AND a.year=:first AND b.year=:last AND a.area=:area
      AND a.reporters>=5 AND b.reporters>=5
    ORDER BY a.province,a.decile
"""


def _values(weight, kg, reporters, measured, cost, qty):
    amount = cost / weight * 0.1
    quantity = qty / weight if kg and measured >= 5 and qty is not None else None
    unit = (
        amount / quantity
        if quantity and quantity > 0 and measured == reporters
        else None
    )
    small = reporters < 30 or (kg and 0 < measured < 30)
    return amount, quantity, unit, small


def query(query_string, cat):
    years, area, basis = _parse(query_string, cat)
    result = {"years": years, "contexts": [], "rows": []}
    codes = {
        int(item["id"][1:]): item["unit"] == "kg"
        for item in cat["items"]
        if item["kind"] == "item"
        and item["first"] <= years[0]
        and item["last"] >= years[1]
    }
    if not codes:  # The 1404 household summary has no commodity records.
        return result
    contexts, lookup = _contexts(years, area, basis)
    result["contexts"] = contexts
    rows = result["rows"]
    sql = _POOLED if area == "all" else _SINGLE_AREA
    args = dict(first=years[0], last=years[1], area=area)
    with closing(trends.connect("items")) as db:
        db.row_factory = None
        present = db.execute(
            """SELECT code FROM item_years WHERE year IN (?,?)
               GROUP BY code HAVING COUNT(*)=2 ORDER BY code""",
            years,
        )
        for (code,) in present:
            if code not in codes:
                continue
            kg = codes[code]
            args["code"] = code
            for p, d, r0, m0, c0, q0, r1, m1, c1, q1 in db.execute(sql, args):
                context = lookup.get((p, d))
                if context is None:
                    continue
                idx, w0, w1, small = context
                a0, k0, u0, s0 = _values(w0, kg, r0, m0, c0, q0)
                a1, k1, u1, s1 = _values(w1, kg, r1, m1, c1, q1)
                rows.append([code, idx, int(small or s0 or s1), a0, k0, u0, a1, k1, u1])
    return result
