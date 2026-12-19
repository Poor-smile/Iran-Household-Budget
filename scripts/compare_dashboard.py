"""Compare two local, unpacked Waitress builds on identical aggregate queries.

Run .venv/Scripts/python -B scripts/compare_dashboard.py 18742 18743
after launching both on loopback. For reliable cold figures use new processes.
"""
import argparse
import gzip
import json
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from statistics import median
from time import perf_counter

ILAM = "items=c11211,c11212,c11231&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403&provinces=16&deciles=1,2,3,4,5,6,7&areas=Urban&split=item&metric=share&basis=household"


def get(port, endpoint, connection=None):
    client = connection or HTTPConnection("127.0.0.1", port, timeout=60)
    start = perf_counter()
    try:
        client.request("GET", "/api/" + endpoint, headers={"Accept-Encoding": "gzip"})
        response = client.getresponse()
        data = response.read()
        elapsed = (perf_counter() - start) * 1000
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}")
        return elapsed, json.loads(gzip.decompress(data))
    finally:
        if connection is None:
            client.close()


def compare(ports):
    catalogs = [get(port, "catalog")[1] for port in ports]
    assert catalogs[0] == catalogs[1]
    ids = [x["id"] for x in catalogs[0]["items"] if x["kind"] == "item"]
    queries = {
        "Ilam": ILAM,
        "National": ILAM.replace("provinces=16", "provinces=all").replace(
            "deciles=1,2,3,4,5,6,7&areas=Urban", "deciles=all&areas=all"
        ),
        "Energy map": "items=energy&split=province",
        "100 items": "split=item&items=" + ",".join(ids[:100]),
        "100 by province": "split=province&coverage=available&items=" + ",".join(ids[:100]),
        "Unavailable": "items=c11211,c11212,c11231&split=item&metric=share&years=1404",
    }
    for name, query in queries.items():
        expected = None
        for port in ports:
            url = "trends?" + query
            first, data = get(port, url)
            if expected is None:
                expected = data
            assert data == expected, name
            repeated = [get(port, url) for _ in range(5)]
            assert all(item == expected for _, item in repeated), name
            print(f"{port} {name:16} first {first:8.2f} ms  repeat median "
                  f"{median(t for t, _ in repeated):7.2f} ms", flush=True)
    def batch(port):
        client = HTTPConnection("127.0.0.1", port, timeout=60)
        try:
            return [get(port, "trends?" + ILAM, client) for _ in range(25)]
        finally:
            client.close()

    for port in ports:
        with ThreadPoolExecutor(4) as pool:
            jobs = [job for group in pool.map(batch, [port] * 4) for job in group]
        assert all(data == jobs[0][1] for _, data in jobs)
        times = sorted(t for t, _ in jobs)
        print(f"{port} Ilam 4 keep-alive clients / 100 requests "
              f"median {median(times):.2f} ms p95 {times[94]:.2f} ms")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ports", nargs=2, type=int)
    compare(parser.parse_args().ports)
