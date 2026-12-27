import json, tempfile, time, unittest, sys
from pathlib import Path
from threading import Thread, Event
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from zipfile import ZipFile
from io import BytesIO

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from dashkit.__main__ import init, pack
from dashkit.runtime import Runtime, Busy
from dashkit.service import Installation, Server
from dashkit.reports import summary, Reports
from dashkit.engine import Project
from dashkit.queue import ReportQueue


class Service(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        path=Path(cls.tmp.name)
        cls.path=path/"small"
        init(cls.path,"آزمون کوچک")
        def update(name, fn):
            f=cls.path/(name+".json")
            obj=json.loads(f.read_text("utf8"))
            fn(obj)
            f.write_text(json.dumps(obj),"utf8")
        update("project",lambda c:c.update(minSample=5))
        update("rows",lambda rows:[r.update(sample=9 if i else 1,value=i if i else 99998765) for i,r in enumerate(rows)])
        def fixture(key):
            project = ROOT / "projects" / key
            if (project / "rows.json").is_file():
                return project
            demo = path / key
            init(demo, key)
            if key == "power":
                for filename in ("project.json", "rows.json"):
                    file = demo / filename
                    file.write_text(file.read_text("utf8").replace('"visits"', '"peak"'), "utf8")
            return demo
        apps=[Installation(p,path/"state") for p in (cls.path, fixture("power"), fixture("budget"))]
        cls.server=Server(apps,0)
        cls.t=Thread(target=cls.server.serve_forever,daemon=True)
        cls.t.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmp.cleanup()

    def req(self,path,params=None,headers=None,code=200):
        h=HTTPConnection(*self.server.server_address,timeout=10)
        h.request("POST" if params is not None else "GET",path,json.dumps(params) if params is not None else None,
                  {"Content-Type":"application/json",**(headers or {})})
        r=h.getresponse()
        data=r.read()
        h.close()
        self.assertEqual(r.status,code,(path,data[:80]))
        return data,dict(r.getheaders())

    def test_isolation_and_conditional(self):
        for name in ("rows.json","project.json","references.json","static/../rows.json","static/queue.py","api/map","jobs.sqlite"):
            self.req("/p/power/"+name,code=404)
        self.req("/p/power/",headers={"Host":"invalid"},code=403)
        self.req("/p/power/api/query?metric=peak&metric=sales",code=400)
        self.req("/p/power/api/query?unit=GWh",code=400)
        _,h=self.req("/p/power/")
        self.assertIn("frame-ancestors 'none'",h["Content-Security-Policy"])
        self.assertIn("HttpOnly",h["Set-Cookie"])
        self.assertEqual(self.req("/p/power/",headers={"If-None-Match":h["ETag"]},code=304)[0],b"")
        self.req("/p/budget/api/config",headers={"If-None-Match":h["ETag"]})
        a=self.server.apps["small"]
        temp=self.path/"change.txt"
        a.web["test"]=(temp,"text/plain")
        temp.write_bytes(b"a")
        tag=self.req("/p/small/test")[1]["ETag"]
        temp.write_bytes(b"b")
        self.assertEqual(self.req("/p/small/test",headers={"If-None-Match":tag})[0],b"b")

    def test_redaction_queue_pdf_health(self):
        for _ in range(2):
            data,_=self.req("/p/small/api/query")
            self.assertNotIn(b"99998765",data)
            self.assertIn(b"suppressed",data)
            self.assertIsNone(json.loads(data)["total"]["summary"]["value"])
        job={"report":"summary","params":{"metric":"visits","start":"1403-01","end":"1403-01"}}
        self.req("/p/small/api/jobs",job,code=400)
        job["params"]["end"]="1403-03"
        data,headers=self.req("/p/small/api/jobs",job,code=202)
        cookie={"Cookie":headers["Set-Cookie"].split(";")[0]}
        key=json.loads(data)["id"]
        self.assertEqual(json.loads(self.req("/p/small/api/jobs",job,cookie,202)[0])["id"],key)
        for _ in range(100):
            row=json.loads(self.req("/p/small/api/jobs",headers=cookie)[0])[0]
            if row["status"] in ("ready","failed"): break
            time.sleep(.05)
        self.assertEqual(row["status"],"ready")
        url="/p/small/api/jobs/"+key
        self.req(url,code=404)
        self.req("/p/power/api/jobs/"+key,headers=cookie,code=404)
        pdf,h=self.req(url,headers=cookie)
        self.assertEqual(h["Cache-Control"],"no-store")
        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertIn(b"Vazirmatn",pdf)
        a=self.server.apps["small"]
        model=summary(a.config,a.project.query(job["params"]))
        self.assertNotIn("۹۹۹۹۸۷۶۵",str(model))
        self.assertEqual(model["rows"][0][2],"—")
        stats=json.loads(self.req("/health")[0])["projects"]["small"]
        self.assertGreaterEqual(stats["hits"],1)
        self.assertTrue(stats["queue"] and stats["source"])
        self.assertGreaterEqual(stats["errors"],1)
        self.assertIsNotNone(stats["wait_p95_ms"])
        self.assertIsNotNone(stats["p95_ms"])
        self.assertNotIn(key,str(stats))

    def test_new_calculator(self):
        a=self.server.apps["power"]
        replaced=dict(a.config,reports=[dict(id="new",calculator="custom",label="آزمون")])
        calls=[]
        def custom(c,r):
            calls.append(r["metric"]["id"])
            return summary(c,r)
        out=Reports(replaced,{"custom":custom})
        self.assertTrue(out.render(out.specs["new"],a.project.query({})).startswith(b"%PDF"))
        self.assertEqual(calls,["peak"])

    def test_create_pack_upgrade(self):
        with tempfile.TemporaryDirectory() as work:
            folder=Path(work)/"fresh"
            init(folder,"نمونهٔ مستقل")
            (folder/"secret.txt").write_text("private")
            z=Path(work)/"build.zip"
            pack(folder,z)
            with ZipFile(z) as f:
                self.assertEqual(set(f.namelist()),{"rows.json","project.json","manifest.json"})
                manifest=json.loads(f.read("manifest.json"))
                self.assertNotIn("rows.json",manifest["web"])
                self.assertEqual(manifest["pages"],["home","explore"])
            c=Project(folder)
            self.assertEqual(c.query({})["total"]["summary"]["value"],48)

    def test_coalescing_cache_scopes_and_cancel(self):
        start,finish=Event(),Event()
        calls=[]
        def run(q):
            calls.append(q);start.set()
            finish.wait(3)
            return len(calls)
        r=Runtime(run,("a","v1"),parallel=1)
        with ThreadPoolExecutor(2) as pool:
            a=pool.submit(r.query,{})
            self.assertTrue(start.wait(2))
            b=pool.submit(r.query,{})
            for _ in range(100):
                if r.stats()["merged"]: break
                time.sleep(.01)
            with self.assertRaises(Busy):
                r.query({"another":"1"})
            finish.set()
            self.assertEqual(a.result(),b.result())
        self.assertEqual(r.stats()["merged"],1)
        self.assertEqual(r.query({}),1)
        self.assertEqual(r.query({},scope="other"),2)
        r.namespace=("a","v2")
        self.assertEqual(r.query({}),3)
        with self.assertRaises(Busy):
            r.query({},lambda:True)
        count=iter([False,False,True])
        engine=Runtime(self.server.apps["power"].project.query,("b",),cooperative=True)
        with self.assertRaises(Busy):
            engine.query({},lambda:next(count))
        self.assertFalse(engine.cache)

    def test_queue_capacity_and_restart(self):
        entered,finish=Event(),Event()
        path=Path(self.tmp.name)/"restart"
        def build(q):
            entered.set();finish.wait(3)
            return b"result"
        q=ReportQueue(path,build,capacity=2,per_owner=1)
        try:
            q.submit("one","a")
            self.assertTrue(entered.wait(2))
            with self.assertRaises(ValueError):q.submit("one","b")
            key=q.submit("two","b")["id"]
            with self.assertRaises(ValueError):q.submit("three","c")
        finally:
            t=Thread(target=q.close)
            t.start();time.sleep(.05);finish.set();t.join()
        q=ReportQueue(path,build)
        try:
            for _ in range(100):
                if q.download("two",key):break
                time.sleep(.01)
            self.assertEqual(q.download("two",key),b"result")
            self.assertIsNone(q.download("one",key))
        finally:q.close()


if __name__=="__main__":
    unittest.main()