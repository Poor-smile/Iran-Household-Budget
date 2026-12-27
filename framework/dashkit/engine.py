"""Validated, source-independent aggregate snapshot. No row is an API object.

The loader is trusted application code and receives a project directory.
The query interface accepts only a metric, regions, a closed period range and
a display unit. Time intervals in the response are half-open ISO instants.
"""
import json
import math
import re
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def _check(condition, detail="قرارداد داده معتبر نیست."):
    if not condition:
        raise ValueError(detail)


def _number(x):
    return type(x) in (float, int) and abs(x) < 1e150


def _text(x):
    return isinstance(x, str) and bool(x.strip())


def _catalog(items):
    _check(isinstance(items, list) and items)
    index = {}
    for item in items:
        _check(isinstance(item, dict))
        key = item.get("id")
        _check(_text(key) and re.fullmatch("[a-z0-9_-]+", key) and key not in index)
        _check(_text(item.get("label")))
        index[key] = item
    return index


def _read(file):
    def unique(entries):
        obj = dict(entries)
        _check(len(entries) == len(obj), "کلید تکراری در سند داده یافت شد.")
        return obj

    def invalid_number(_):
        raise ValueError("در داده باید عدد متناهی یا مقدار تهی ثبت شود.")

    return json.loads(file.read_text(encoding="utf-8-sig"), object_pairs_hook=unique,
                      parse_constant=invalid_number)


def json_rows(folder):
    return _read(folder / "rows.json")


def _upgrade(config):
    """The annual preview contract used 'years' and did not declare frequency."""
    _check(isinstance(config, dict) and type(config.get("schema")) is int)
    if config["schema"] == 0:
        _check("periods" not in config and isinstance(config.get("years"), list))
        _check(config.get("frequency", "year") == "year")
        config.update(schema=1, frequency="year", periods=[str(y) for y in config.pop("years")])
    _check(config["schema"] == 1, "نسخهٔ قرارداد داده پشتیبانی نمی‌شود.")
    return config


def _validate_public(c, metrics):
    """Reject accidental private keys at every public metadata boundary."""
    def fields(item, allowed):
        _check(isinstance(item, dict) and item.keys() <= set(allowed.split()),
               "تنظیمات عمومی حاوی فیلد تعریف‌نشده است.")

    def entries(group, key):
        items = group.get(key, [])
        _check(isinstance(items, list))
        return items

    def strings(item, required, optional=""):
        _check(all(_text(item.get(k)) for k in required.split()))
        _check(all(isinstance(item[k], str) for k in optional.split() if k in item))

    fields(c, "schema id version title subtitle source accent frequency calendar timezone periods "
              "regions metrics pages tour reports font minSample warnBelow map mapCredit cards limits empty mapRanges mark changelog illustration")
    strings(c, "id version title source", "font mapCredit empty subtitle")
    _check(isinstance(c.get("map", False), bool))
    _check(_text(c.get("accent", "#000000")) and re.fullmatch("#[0-9A-Fa-f]{6}", c.get("accent", "#000000")))
    _check(c.get("mark","bars") in ("bars","bolt","home"))
    _check(c.get("illustration","tour") in ("tour","budget"))
    for release in entries(c,"changelog"):
        fields(release,"version text")
        strings(release,"version text")
    ranges = c.get("mapRanges", {})
    _check(isinstance(ranges, dict))
    for mid, by_unit in ranges.items():
        _check(mid in metrics and isinstance(by_unit, dict))
        for unit, bounds in by_unit.items():
            _check(unit in metrics[mid]["units"] and isinstance(bounds, list)
                   and len(bounds)==2 and all(map(_number,bounds)) and bounds[0]<bounds[1])
    limits = c.get("limits", {})
    fields(limits, "parallel cache timeout jobs perOwner")
    for k, v in limits.items():
        if k == "timeout":
            _check(_number(v) and v > 0)
        else:
            _check(type(v) is int and (v >= 0 if k == "cache" else v > 0))
    for r in c["regions"]:
        fields(r, "id label group start end total")
        strings(r, "id label", "group")
        _check(isinstance(r.get("total", False), bool))
    for m in c["metrics"]:
        fields(m, "id label description unit units digits space time regions source start end")
    pages = set()
    for page in entries(c, "pages"):
        fields(page, "id kind title metric")
        strings(page, "id kind title", "metric")
        _check(re.fullmatch("[a-z0-9_-]+", page["id"]) and page["id"] not in pages)
        _check(page["kind"] in ("home", "explore"))
        _check("metric" not in page or page["metric"] in metrics)
        pages.add(page["id"])
    for card in entries(c, "cards"):
        fields(card, "label page metric")
        strings(card, "label page", "metric")
        _check(card["page"] in pages and ("metric" not in card or card["metric"] in metrics))
    for step in entries(c, "tour"):
        fields(step, "title text")
        strings(step, "title text")
    reports = entries(c, "reports")
    for report in _catalog(reports).values() if reports else ():
        fields(report, "id label calculator fields")
        strings(report, "calculator")
        controls = entries(report, "fields")
        for control in _catalog(controls).values() if controls else ():
            fields(control, "id label")
            _check(control["id"] in ("metric", "regions", "unit", "start", "end"))


def _month_start(year, month, calendar):
    _check(1 <= month <= 12 and 1 <= year < 9999)
    if calendar == "gregorian":
        return datetime(year, month, 1)
    # Contemporary Jalali calendar. In this interval (between the 1210 and
    # 1635 breaks), leap years follow a single 33-year cycle. Count elapsed
    # days from 1400/01/01 = 2021-03-21 without relying on a timezone offset.
    _check(1210 <= year < 1635, "سال خارج از دامنهٔ تقویم شمسی است.")

    def leap_days(y):
        cycles, rest = divmod(y - 1210, 33)
        return 8 * cycles + (rest + 3) // 4

    days = 365 * (year - 1400) + leap_days(year) - leap_days(1400)
    days += 31 * min(6, month - 1) + 30 * max(0, month - 7)
    return datetime(2021, 3, 21) + timedelta(days=days)


def _interval(period, frequency, calendar, tz):
    if frequency == "hour":
        _check(calendar == "gregorian" and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:00", period))
        start = datetime.fromisoformat(period).replace(tzinfo=tz)
        # A local timestamp without an offset cannot express a repeated hour.
        _check(start.utcoffset() == start.replace(fold=1).utcoffset(),
               "این ساعت محلی مبهم یا ناموجود است. از زمان جهانی استفاده کنید.")
        end = (start.astimezone(timezone.utc) + timedelta(hours=1)).astimezone(tz)
    else:
        pattern = r"[0-9]{4}" if frequency == "year" else r"[0-9]{4}-[0-9]{2}"
        _check(re.fullmatch(pattern, period))
        year, month = int(period[:4]), int(period[5:] or 1)
        next_year = frequency == "year" or month == 12
        start = _month_start(year, month, calendar).replace(tzinfo=tz)
        end = _month_start(year + int(next_year), 1 if next_year else month + 1, calendar).replace(tzinfo=tz)
        # Normalize dates that start with a civil-time gap.
        start = start.astimezone(timezone.utc).astimezone(tz)
        end = end.astimezone(timezone.utc).astimezone(tz)
    return dict(start=start.isoformat(), end=end.isoformat(), calendar=calendar, timezone=tz.key)


def _point(value=None, status="missing"):
    return {"value": value, "status": status}


def _reduce(points, operation, weights=()):
    statuses = {p["status"] for p in points}
    for invalid in ("suppressed", "missing"):
        if invalid in statuses:
            return _point(None, invalid)
    values = [p["value"] for p in points]
    if operation == "weighted_mean":
        value = math.fsum(v * w for v, w in zip(values, weights)) / math.fsum(weights)
    elif operation == "last":
        value = values[-1]
    elif operation == "max":
        value = max(values)
    else:
        value = math.fsum(values)
    return _point(value, "qualified" if "qualified" in statuses else "ok")


class Project:
    """Read, validate and index a whole snapshot before making it available."""

    def __init__(self, path, loader=json_rows):
        path = Path(path)
        c = self.config = _upgrade(_read(path / "project.json"))
        for field in ("version", "title", "source", "id", "timezone"):
            _check(_text(c.get(field)))
        _check(re.fullmatch("[a-z0-9_-]+", c["id"]))
        _check(c.get("frequency") in ("year", "month", "hour"))
        _check(c.get("calendar") in ("jalali", "gregorian"))
        try:
            tz = ZoneInfo(c["timezone"])
        except ZoneInfoNotFoundError:
            raise ValueError("منطقهٔ زمانی ناشناخته است. نصب tzdata را کنترل کنید.") from None
        periods = c.get("periods")
        _check(isinstance(periods, list) and periods and all(map(_text, periods)))
        _check(sorted(set(periods)) == periods)
        try:
            self.axes = {p: _interval(p, c["frequency"], c["calendar"], tz) for p in periods}
        except OverflowError:
            raise ValueError("بازهٔ زمانی معتبر نیست.") from None
        self.regions = _catalog(c.get("regions"))
        self.metrics = _catalog(c.get("metrics"))
        _validate_public(c, self.metrics)
        for obj in [*self.regions.values(), *self.metrics.values()]:
            start, end = obj.get("start", periods[0]), obj.get("end", periods[-1])
            _check(_text(start) and _text(end) and start in self.axes and end in self.axes and start <= end)
        for metric in self.metrics.values():
            _check(_text(metric.get("description")) and _text(metric.get("source", c["source"])))
            _check(metric.get("space") in ("sum", "weighted_mean"))
            _check(metric.get("time") in ("sum", "max", "last"))
            units = metric.get("units")
            _check(isinstance(units, dict) and _text(metric.get("unit")))
            _check(units.get(metric["unit"]) == 1 and all(
                _text(k) and _number(v) and 1e-30 <= v <= 1e30 for k, v in units.items()))
            _check(type(metric.get("digits")) is int and 0 <= metric["digits"] <= 12)
            allowed = metric.get("regions")
            _check(isinstance(allowed, list) and allowed and all(_text(r) and r in self.regions for r in allowed))
            _check(len(set(allowed)) == len(allowed))
            for r in allowed:
                self._range(metric, [r])
        limit = c.get("minSample", 0)
        warning = c.get("warnBelow", limit)
        _check(type(limit) is int and type(warning) is int and 0 <= limit <= warning)
        self._data = {}
        rows = loader(path)
        _check(hasattr(rows, "__iter__") and not isinstance(rows, (dict, str)))
        for row in rows:
            _check(isinstance(row, dict) and "value" in row)
            m, r, p = (row.get(k) for k in ("metric", "region", "period"))
            _check(all(map(_text, (m, r, p))) and m in self.metrics and p in self.axes)
            metric = self.metrics[m]
            _check(r in metric["regions"])
            a, b = self._range(metric, [r])
            _check(a <= p <= b)
            key = m, r, p
            _check(key not in self._data, "برای یک شاخص، منطقه و دوره دو مقدار ثبت شده است.")
            value = row["value"]
            status = row.get("status", "missing" if value is None else "ok")
            _check(status in ("ok", "missing", "suppressed", "qualified"))
            _check(value is None or _number(value))
            _check(status == "suppressed" or (value is None) == (status == "missing"))
            if warning and value is not None and status != "suppressed":
                n = row.get("sample")
                _check(type(n) is int and n >= 0)
                if n < limit:
                    status = "suppressed"
                elif n < warning:
                    status = "qualified"
            if status == "suppressed":
                value = None
            weight = 1
            if metric["space"] == "weighted_mean" and value is not None:
                weight = row.get("weight")
                _check(_number(weight) and 1e-30 <= weight <= 1e90, "وزن معتبر نیست.")
            self._data[key] = (_point(value, status), weight)

    def assert_compatible(self, previous):
        """Check stable query semantics before replacing a live project.

        Time coverage may expand, and existing metrics may gain regions or
        display units. A new interpretation of an existing id needs a separate
        id. This comparison does not imply equality of the observations.
        """
        incompatible = "قرارداد تازه با پرس‌وجوهای نسخهٔ قبلی سازگار نیست."
        for field in ("id", "schema", "frequency", "timezone", "calendar"):
            _check(previous.config[field] == self.config[field], incompatible)
        _check(previous.axes.keys() <= self.axes.keys(), incompatible)
        _check(previous.metrics.keys() <= self.metrics.keys(), incompatible)
        for mid, old in previous.metrics.items():
            new = self.metrics[mid]
            for key in ("unit", "space", "time"):
                _check(new[key] == old[key], incompatible)
            _check(old["units"].items() <= new["units"].items(), incompatible)
            _check(set(old["regions"]) <= set(new["regions"]), incompatible)
            for r in old["regions"]:
                _check(previous.regions[r].get("total", False) == self.regions[r].get("total", False),
                       incompatible)
                a, b = previous._range(old, [r])
                x, y = self._range(new, [r])
                _check(x <= a <= b <= y, incompatible)

    def _range(self, metric, regions):
        items = [metric] + [self.regions[r] for r in regions]
        periods = self.config["periods"]
        start = max(item.get("start", periods[0]) for item in items)
        end = min(item.get("end", periods[-1]) for item in items)
        _check(start <= end, "این محدوده‌ها دورهٔ مشترک ندارند.")
        return start, end

    def query(self, params, *, check=lambda: None):
        _check(isinstance(params, dict) and set(params) <= {"metric", "regions", "unit", "start", "end"}
               and all(map(_text, params.values())), "پارامتر پرس‌وجو معتبر نیست.")
        mid = params.get("metric", next(iter(self.metrics)))
        _check(mid in self.metrics, "شاخص ناشناخته است.")
        metric = self.metrics[mid]
        unit = params.get("unit", metric["unit"])
        _check(unit in metric["units"], "این واحد برای شاخص مجاز نیست.")
        factor = metric["units"][unit]
        selected = params.get("regions", metric["regions"][0]).split(",")
        _check(len(selected) == len(set(selected)) and set(selected) <= set(metric["regions"]),
               "محدودهٔ انتخابی معتبر نیست.")
        _check(len(selected) == 1 or not any(self.regions[r].get("total") for r in selected),
               "مجموع را جدا از اجزای آن انتخاب کنید.")
        low, high = self._range(metric, selected)
        start, end = params.get("start", low), params.get("end", high)
        _check(start in self.axes and end in self.axes and low <= start <= end <= high,
               "بازهٔ زمانی خارج از پوشش است.")
        periods = [p for p in self.axes if start <= p <= end]
        axis = [self.axes[p].copy() for p in periods]
        continuous = all(a["end"] == b["start"] for a, b in zip(axis, axis[1:]))

        def pack(key, label, points):
            summary = _reduce(points, metric["time"])
            if not continuous and summary["status"] != "suppressed":
                summary = _point()
            return dict(id=key, label=label, points=points, summary=summary)

        series, weights = [], []
        valid = 0
        for r in selected:
            points, ws = [], []
            for i, p in enumerate(periods):
                if i % 128 == 0:
                    check()
                point, w = self._data.get((mid, r, p), (_point(), 1))
                v = point["value"]
                valid += v is not None
                points.append(_point(None if v is None else v * factor, point["status"]))
                ws.append(w)
            series.append(pack(r, self.regions[r]["label"], points))
            weights.append(ws)
        combined = [_reduce([s["points"][i] for s in series], metric["space"], [w[i] for w in weights])
                    for i in range(len(periods))]
        names = "، ".join(s["label"] for s in series)
        total = pack("total", "جمع" if metric["space"] == "sum" else "میانگین وزنی", combined)
        return dict(schema=1, version=self.config["version"], metric=deepcopy(metric),
                    periods=periods, series=series, total=total, unit=unit,
                    source=metric.get("source", self.config["source"]),
                    scope=f"{names} · از {start} تا {end}",
                    coverage=dict(valid=valid, expected=len(periods) * len(selected)), axis=axis)
