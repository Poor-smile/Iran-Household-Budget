"""One-machine smoke test. Not a production capacity estimate."""
import ctypes
import urllib.request as web
import http.cookiejar as jar
import json
import time
import sys
import statistics
import math
import tempfile
from pathlib import Path
from threading import Thread
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from dashkit.service import Installation, Server


def one_cpu():
    if sys.platform=="win32":
        k=ctypes.windll.kernel32
        a,b=ctypes.c_size_t(),ctypes.c_size_t()
        h=ctypes.c_void_p(-1)
        if k.GetProcessAffinityMask(h,ctypes.byref(a),ctypes.byref(b)):
            return bool(k.SetProcessAffinityMask(h,ctypes.c_size_t(a.value & -a.value)))
    else:
        import os
        if hasattr(os,"sched_setaffinity"):
            os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
            return True
    return False


def main():
    pinned=one_cpu()
    with tempfile.TemporaryDirectory() as work:
        projects=ROOT/"projects"
        apps=[Installation(projects/name,Path(work)) for name in ("power","budget","hourly","starter")]
        with Server(apps,0) as server:
            Thread(target=server.serve_forever,daemon=True).start()
            base="http://127.0.0.1:"+str(server.server_port)+"/p/"
            def session(i):
                op=web.build_opener(web.ProxyHandler({}),web.HTTPCookieProcessor(jar.CookieJar()))
                jobs=base+"power/api/jobs"
                params={"metric":"peak","unit":"GW","regions":"ir","start":"1400","end":"1404"}
                body=json.dumps({"report":"summary","params":params}).encode()
                job=json.load(op.open(web.Request(jobs,body,{"Content-Type":"application/json"})))["id"]
                timings=[]
                for j in range(40):
                    endpoint=["power/api/query?metric=sales&start="+str(1346+(j+i)%50),
                              "budget/api/query?metric=net&regions="+",".join(map(str,range(31))),
                              "hourly/api/query?regions=a,b","starter/api/query"][j%4]
                    t=time.perf_counter()
                    data=json.load(op.open(base+endpoint,timeout=10))
                    assert data["coverage"]["valid"]>0
                    timings.append(1000*(time.perf_counter()-t))
                for _ in range(100):
                    own=json.load(op.open(jobs))
                    assert len(own)==1 and own[0]["id"]==job
                    if own[0]["status"]=="ready":break
                    time.sleep(.1)
                assert op.open(jobs+"/"+job).read().startswith(b"%PDF")
                return timings
            try:
                begin=time.perf_counter()
                with ThreadPoolExecutor(4) as pool:
                    results=sorted(sum(pool.map(session,range(4)),[]))
                print(json.dumps(dict(pinned=pinned,clients=4,pdfs=4,queries=len(results),
                      seconds=round(time.perf_counter()-begin,3),median_ms=round(statistics.median(results),2),
                      p95_ms=round(results[math.ceil(.95*len(results))-1],2),errors=sum(a.health()["errors"] for a in apps))))
            finally:
                server.shutdown()


if __name__=="__main__":
    main()