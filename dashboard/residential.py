"""Split the four H04 components at the same levels as survey rollups."""

from collections import defaultdict
from contextlib import closing
from functools import lru_cache
from itertools import groupby

if __package__:
    from . import trends
else:
    import trends

COMPONENTS = ("housing", "energy", "water_services", "energy_fees")


def attach(rows, catalog):
    """Use the household denominator even when no purchase was reported."""
    by_id = {item["id"]: item for item in catalog["items"]}
    codes = tuple(
        (int(child[1:]), key)
        for key in COMPONENTS
        for child in by_id[key]["children"]
    )
    if len(dict(codes)) != len(codes) or set(dict(codes)) != {
        int(child[1:]) for child in by_id["h04"]["children"]
    }:
        raise ValueError("Incomplete or overlapping H04 definitions")
    stamp = (trends.DIR / "items.sqlite").stat().st_mtime_ns
    values = _weighted_costs(codes, stamp)
    for row in rows:
        key = (row["year"], row["area"], row["province"], row["decile"])
        for component in COMPONENTS:
            amount = values.get((key, component))
            row[component] = (
                amount / row["w"]
                if amount is not None and row["w"] > 0 and row["n"] >= 5
                else None
            )


@lru_cache(maxsize=1)
def _weighted_costs(codes, stamp):
    # A household can report multiple codes. Require five reports for at
    # least one individual code, exactly as in the trends endpoint.
    lookup = dict(codes)
    sums = defaultdict(float)
    eligible = set()
    with closing(trends.connect("items")) as db:
        records = db.execute(
            "SELECT code, year, area, province, decile, cost, reporters "
            "FROM items WHERE code BETWEEN 40000 AND 49999 ORDER BY code"
        )
        for code, rows in groupby(records, lambda row: row[0]):
            component = lookup[code]
            reports = defaultdict(int)
            for _, year, area, province, decile, cost, n in rows:
                for a in (area, "all"):
                    for p in (province, "all"):
                        for d in (decile, "all"):
                            key = (year, a, p, d)
                            sums[key, component] += cost
                            reports[key] += n
            eligible.update((key, component) for key, n in reports.items() if n >= 5)
    return {key: sums[key] for key in eligible}
