"""Six comparable measures from the same weighted annual survey aggregates."""

from contextlib import closing
from urllib.parse import parse_qsl, urlencode

if __package__:
    from . import trends
else:
    import trends


PARAMETERS = {"items", "years", "areas", "deciles", "provinces", "basis", "split"}
GROSS = {"gross", "DARAMAD03", "DARAMAD06", "DARAMAD15"}
AXES = {"area", "province", "decile"}


def _parse(query_string, cat):
    raw = {}
    for key, value in parse_qsl(query_string, keep_blank_values=True):
        if key not in PARAMETERS or key in raw:
            raise ValueError("پارامتر ناشناخته یا تکراری است.")
        raw[key] = value
    everything = raw.get("items") == "all"
    if everything:
        if raw.get("split") != "item":
            raise ValueError("همهٔ اقلام فقط در مقایسهٔ جداگانهٔ شاخص‌ها مجاز است.")
        # Validate all other parameters with the same rules as the trends API.
        del raw["items"]
    grid = raw.get("split") == "grid"
    if grid:
        # A grid is one basket with the same validation as an unsplit series.
        raw["split"] = "none"
        if "items" not in raw or raw.get("areas", "all") not in ("all", *trends.AREAS):
            raise ValueError(
                "برای جست‌وجوی سراسری یک سبد و یک نوع سکونت یا هر دو را انتخاب کنید."
            )
    params, index = trends.parse(urlencode(raw), cat)
    if grid:
        if (
            len(params["years"]) != 2
            or len(params["provinces"]) != len(cat["provinces"])
            or len(params["deciles"]) != 10
        ):
            raise ValueError(
                "جست‌وجوی سراسری به دو سال متفاوت و همهٔ استان‌ها و دهک‌ها نیاز دارد."
            )
        params["split"] = "grid"
    if everything:
        params["items"] = list(index)
    if params["split"] != "none":
        years = params["years"]
        if len(years) < 2:
            raise ValueError("برای مقایسه دو سال متفاوت انتخاب کنید.")
        params["years"] = [years[0], years[-1]]
    return params, index


def _incomplete(params, keys, province_count):
    """A basket can have different reporters per code, never add their counts."""
    split = params["split"]
    axis = split if split in AXES else "'all'"
    dims = {"code": [int(k[1:]) for k in keys]}
    for dim in ("year", "area", "province", "decile"):
        dims[dim] = params[dim + "s"]
    # Match the leading columns of the item primary key. Don't enumerate
    # every province and decile for a countrywide coverage check.
    for dim, count in (
        ("decile", 10),
        ("province", province_count),
        ("area", len(trends.AREAS)),
    ):
        if len(dims[dim]) != count:
            break
        del dims[dim]
    where = " AND ".join(f"{d} IN ({trends.marks(v)})" for d, v in dims.items())
    args = [v for values in dims.values() for v in values]
    with closing(trends.connect("items")) as db:
        return {
            (str(group), year)
            for year, group in db.execute(
                f"SELECT DISTINCT year,{axis} FROM items WHERE {where} AND measured<reporters",
                args,
            )
        }


def _small(point):
    # Trends suppresses exact counts for small samples. A basket never has
    # a distinct household count, so retain its per-point caution as well.
    return (
        any(point[k] is not None and point[k] < 30 for k in ("n", "reporters"))
        or point["reason"] in ("کمتر از پنج خانوار", "نمونهٔ گزارش‌دهنده کافی نیست")
        or "به ۳۰ خانوار گزارش‌دهنده نمی‌رسد" in point["reason"]
    )


def _point(income, net, amount, quantity, is_income, gross, incomplete):
    notes = []

    def note(message):
        if message:
            sentence = message.rstrip(".") + "."
            if sentence not in notes:
                notes.append(sentence)

    for label, point in (("درآمد", income), ("هزینه", net)):
        if point["reason"] and point["reason"] != amount["reason"]:
            note(label + "، " + point["reason"])
    if income["n"] is not None and income["n"] != net["n"]:
        note("مخرج درآمد فقط خانوارهای دارای درآمد ثبت‌شده است.")
    note(amount["reason"])
    points = [income, net, amount]
    value = amount["value"]
    denominator = income["value"] if is_income else net["value"]
    share = kilos = unit = None
    if gross:
        note("سهم مبلغ ناخالص از جمع خالص تعریف نشده است.")
    elif denominator is not None and denominator <= 0:
        note("مخرج سهم مثبت نیست.")
    elif value is not None and denominator is not None:
        share = value / denominator * 100

    if quantity is None:
        if value is not None:
            note("این انتخاب مقدار قابل مقایسه به کیلوگرم ندارد.")
    else:
        points.append(quantity)
        kilos = quantity["value"]
        if quantity["reason"] != amount["reason"] and quantity["reason"]:
            note("مقدار، " + quantity["reason"])
        if kilos is not None and (
            incomplete or amount["reporters"] != quantity["reporters"]
        ):
            note("پوشش مبلغ و مقدار یکسان نیست. ارزش واحد محاسبه نشد.")
        elif value is not None and kilos is not None and kilos > 0:
            unit = value / kilos
    small = any(_small(p) for p in points)
    if small and any(p["value"] is not None for p in points):
        note("نمونهٔ کوچک، با احتیاط تفسیر کنید.")
    return dict(
        year=amount["year"],
        values=[income["value"], net["value"], share, kilos, value, unit],
        note=" ".join(notes),
        small=small,
    )


def query(query_string, cat):
    params, index = _parse(query_string, cat)
    if params["split"] == "grid":
        # Aggregate each decile directly in the survey engine. Never combine
        # published area means or reconstruct cells from suppressed results.
        series = []
        for decile in params["deciles"]:
            part = dict(params, split="province", deciles=[decile])
            for row in _series(part, index, cat):
                row["id"] += f":{decile}"
                row["label"] += "، دهک " + trends.f(decile)
                series.append(row)
        series.sort(key=lambda row: tuple(map(int, row["id"].split(":"))))
    else:
        series = _series(params, index, cat)
    return dict(years=params["years"], series=series)


def _series(params, index, cat):
    keys, years, split = (params[k] for k in ("items", "years", "split"))
    filters = {
        k: ",".join(map(str, params[k]))
        for k in ("years", "areas", "provinces", "deciles")
    }
    filters["basis"] = params["basis"]

    def fetch(ids, axis, metric="cost"):
        q = urlencode(dict(filters, items=",".join(ids), split=axis, metric=metric))
        return {s["id"]: s for s in trends.query(q, cat)["series"]}

    def by_item(ids, metric="cost"):
        # Use the same SQL, weighting, coverage and suppression as trends.
        # One batch per 100 codes rather than opening databases per indicator.
        data = {}
        for start in range(0, len(ids), 100):
            data.update(fetch(ids[start : start + 100], "item", metric))
        return data

    incomplete = set()
    if split == "item":
        amounts = by_item(list(dict.fromkeys(["income", "net", *keys])))
        quantities = by_item([k for k in keys if index[k]["unit"] == "kg"], "quantity")
        contexts = {"all": (amounts["income"], amounts["net"])}
        ids = keys
    else:
        amounts = fetch(keys, split)
        ids = list(amounts)
        quantities = {}
        if all(index[k]["unit"] == "kg" for k in keys):
            quantities = fetch(keys, split, "quantity")
            if len(keys) > 1 and any(
                p["value"] is not None for s in quantities.values() for p in s["points"]
            ):
                incomplete = _incomplete(params, keys, len(cat["provinces"]))
        if split == "none":
            pair = fetch(["income", "net"], "item")
            contexts = {"all": (pair["income"], pair["net"])}
        else:
            incomes = fetch(["income"], split)
            nets = fetch(["net"], split)
            contexts = {g: (incomes[g], nets[g]) for g in ids}

    series = []
    for group in ids:
        selected = [group] if split == "item" else keys
        is_income = index[selected[0]]["kind"] == "income"
        gross = bool(GROSS.intersection(selected))
        income, net = contexts[group if split in AXES else "all"]
        amount = amounts[group]
        quantity = quantities.get(group)
        points = [
            _point(
                income["points"][i],
                net["points"][i],
                amount["points"][i],
                quantity["points"][i] if quantity else None,
                is_income,
                gross,
                (group, year) in incomplete,
            )
            for i, year in enumerate(years)
        ]
        series.append(
            dict(id=group, label=amount["label"], income=is_income, points=points)
        )
    return series
