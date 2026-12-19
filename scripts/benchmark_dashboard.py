"""Time a disposable dashboard server on one logical CPU. No third-party deps.

Run python -B scripts/benchmark_dashboard.py from a checkout with the three
aggregate SQLite databases. Timings include local gzip HTTP transfer, excluding
client JSON decoding. RSS and peak RSS are server process figures, cumulative
since startup. Neither machine RAM nor the filesystem cache is restricted.
"""

import argparse
import ctypes
import gzip
import json
import os
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from http.client import HTTPConnection
from pathlib import Path
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
HOST = "127.0.0.1"


def pin_cpu():
    if sys.platform == "win32":
        kernel = ctypes.windll.kernel32
        process, system = ctypes.c_size_t(), ctypes.c_size_t()
        handle = ctypes.c_void_p(-1)
        if not kernel.GetProcessAffinityMask(
            handle, ctypes.byref(process), ctypes.byref(system)
        ):
            raise ctypes.WinError()
        mask = process.value & -process.value
        if not kernel.SetProcessAffinityMask(handle, ctypes.c_size_t(mask)):
            raise ctypes.WinError()
        return mask.bit_length() - 1
    if sys.platform.startswith("linux"):
        cpu = min(os.sched_getaffinity(0))
        os.sched_setaffinity(0, {cpu})
        return cpu
    raise RuntimeError("Run on Windows or Linux for CPU affinity and RSS support")


def memory_mib():
    if sys.platform == "win32":
        # PROCESS_MEMORY_COUNTERS (two DWORDs followed by eight SIZE_T).
        class Counters(ctypes.Structure):
            _fields_ = [
                ("cb", ctypes.c_uint32),
                ("faults", ctypes.c_uint32),
                ("peak", ctypes.c_size_t),
                ("working", ctypes.c_size_t),
                ("remaining", ctypes.c_size_t * 6),
            ]

        c = Counters()
        c.cb = ctypes.sizeof(c)
        if not ctypes.windll.psapi.GetProcessMemoryInfo(
            ctypes.c_void_p(-1), ctypes.byref(c), c.cb
        ):
            raise ctypes.WinError()
        return [round(x / 2**20, 2) for x in (c.working, c.peak)]
    fields = dict(
        line.split(":", 1)
        for line in Path("/proc/self/status").read_text().splitlines()
    )
    return [round(int(fields[k].split()[0]) / 1024, 2) for k in ("VmRSS", "VmHWM")]


def serve():
    cpu = pin_cpu()
    sys.path.insert(0, str(ROOT))
    from dashboard import backend

    class Quiet(backend.Handler):
        def log_message(self, *args):
            pass

    with backend.ThreadingHTTPServer((HOST, 0), Quiet) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            print(json.dumps([server.server_port, cpu, *memory_mib()]), flush=True)
            for _ in sys.stdin:
                print(json.dumps(memory_mib()), flush=True)
        finally:
            server.shutdown()
            thread.join()


def benchmark(child, full_basket):
    port, cpu, rss, peak = json.loads(child.stdout.readline())
    print(f"Server CPU {cpu}, startup RSS {rss} MiB, peak {peak} MiB", flush=True)

    def get(path):
        start = perf_counter()
        with closing(HTTPConnection(HOST, port, timeout=120)) as client:
            client.request("GET", path, headers={"Accept-Encoding": "gzip"})
            response = client.getresponse()
            data = response.read()
            elapsed = (perf_counter() - start) * 1000
            if (
                response.status != 200
                or response.getheader("Content-Encoding") != "gzip"
            ):
                raise RuntimeError(f"Unexpected response: HTTP {response.status}")
        return elapsed, data

    def measure(label, path, clients=1):
        if clients == 1:
            results = [get(path)]
        else:
            with ThreadPoolExecutor(max_workers=clients) as workers:
                results = list(workers.map(get, [path] * clients))
        child.stdin.write("stats\n")
        child.stdin.flush()
        rss, peak = json.loads(child.stdout.readline())
        times = ", ".join(f"{ms:.1f}" for ms, _ in results)
        print(
            f"{label}: {times} ms, gzip {len(results[0][1]) / 1024:.1f} KiB each, RSS {rss}, peak {peak} MiB",
            flush=True,
        )
        return json.loads(gzip.decompress(results[0][1]))

    cat = measure("catalog", "/api/catalog")
    measure("catalog repeat", "/api/catalog")
    measure("income by area", "/api/trends?items=income&split=area")
    measure("bird group", "/api/trends?items=c11233&metric=quantity")
    energy = "/api/trends?items=energy&split=province"
    measure("energy by province", energy)
    measure("rollups first", "/api/rollups")
    measure("rollups repeat", "/api/rollups")
    measure("energy by province x4", energy, 4)
    items = sorted(
        (i["id"] for i in cat["items"] if i["kind"] == "item"), key=lambda s: int(s[1:])
    )

    def basket(count):
        path = "/api/trends?split=province&coverage=available&items=" + ",".join(
            items[:count]
        )
        measure(f"{count} items by province", path)

    basket(100)
    if full_basket:
        basket(len(items))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--full-basket",
        action="store_true",
        help="also aggregate every item by province",
    )
    parser.add_argument("--serve", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.serve:
        serve()
    else:
        with subprocess.Popen(
            [sys.executable, "-B", str(Path(__file__).resolve()), "--serve"],
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        ) as child:
            try:
                benchmark(child, args.full_basket)
            finally:
                child.stdin.close()
                child.wait(timeout=10)
