"""CLI for independent local installations."""
import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from . import __version__
from .engine import Project
from .service import ID, Installation, Server, STATIC, WEB, validate, encode


def init(path, title):
    key = path.name
    if not ID.fullmatch(key):
        raise ValueError("نام پوشه باید یک شناسهٔ لاتین معتبر باشد.")
    source = "نمونهٔ ساختگی برای شروع"
    c = dict(id=key, schema=1, title=title, subtitle=source, source=source,
             version="demo-1", calendar="jalali", frequency="month", timezone="Asia/Tehran",
             accent="#0A6558", periods=["1403-01","1403-02","1403-03"],
             regions=[dict(id="r", label="منطقهٔ نمونه",group="آزمایشی")],
             metrics=[dict(id="visits",label="مراجعه",description="تعداد مراجعه در هر ماه",
                           unit="بار",units={"بار":1},digits=0,space="sum",time="sum",regions=["r"],source=source)],
             pages=[dict(id="home",kind="home",title="خانه"),dict(id="explore",kind="explore",title="کاوش")],
             illustration="tour",
             tour=[dict(title=title,text="این نمونه با داده‌های ساختگی نشان می‌دهد چطور می‌توانید یک شاخص ماهانه را پیگیری کنید."),
                   dict(title="مقایسهٔ ماه‌ها", text="بازه را در کاوش انتخاب کنید. در نمودار، مسیر تغییر و در جدول، مقدار هر ماه را ببینید."),
                   dict(title="دریافت گزارش",text="با انتخاب «ساخت گزارش»، برای بازهٔ انتخابی خود فایل PDF بگیرید.")],
             changelog=[dict(version="1.1.0", text="مقایسهٔ ماهانهٔ شاخص، جدول و خروجی گزارش برای دورهٔ انتخابی.")],
             reports=[dict(id="summary",label="گزارش ماهانه",calculator="summary",
                           fields=[dict(id=k,label=t) for k,t in zip(
                               ["metric","start","end"],["شاخص","از ماه","تا ماه"])])],
             font="Vazirmatn")
    rows = [dict(metric="visits",region="r",period=p,value=v) for p,v in zip(c["periods"],[12,19,17])]
    path.mkdir(parents=True,exist_ok=False)
    for name,obj in (("project",c),("rows",rows)):
        (path/(name+".json")).write_text(json.dumps(obj,ensure_ascii=False,indent=2),"utf-8")
    validate(Project(path).config)


def pack(path, target):
    """Build a *private* deployment archive. The web allowlist excludes the dataset."""
    c = Project(path).config
    validate(c)
    files = {"project.json":path/"project.json","rows.json":path/"rows.json"}
    web = ["/","api/config","api/query","api/jobs","api/jobs/{id}"]
    if c.get("map"):
        files["map.json"]=path/"map.json"
        web.append("api/map")
        for doc in ("map-source.txt","map-license.txt"):
            if (path/doc).is_file():
                files[doc]=path/doc
    web += ["static/"+f for f in WEB if f!="index.html"]
    manifest = dict(core=__version__,project=c["id"],pages=[p["id"] for p in c["pages"]],
                    web=web,sha256={})
    with ZipFile(target,"x",compression=ZIP_DEFLATED) as z:
        for name,f in files.items():
            if f.is_symlink() or f.resolve().parent!=path.resolve():
                raise ValueError("مسیر بسته معتبر نیست.")
            data=f.read_bytes()
            z.writestr(name,data)
            manifest["sha256"][name]=hashlib.sha256(data).hexdigest()
        z.writestr("manifest.json",encode(manifest))


def main():
    parser=argparse.ArgumentParser(prog="dashkit")
    parser.add_argument("--version",action="version",version=__version__)
    cmds=parser.add_subparsers(dest="cmd",required=True)
    new=cmds.add_parser("init")
    new.add_argument("project",type=Path)
    new.add_argument("--title",default="داشبورد تازه")
    check=cmds.add_parser("check")
    check.add_argument("project",type=Path)
    check.add_argument("--previous",type=Path)
    bundle=cmds.add_parser("pack")
    bundle.add_argument("project",type=Path)
    bundle.add_argument("archive",type=Path)
    serve=cmds.add_parser("serve")
    serve.add_argument("projects",type=Path,nargs="+")
    serve.add_argument("--port",type=int,default=8775)
    serve.add_argument("--state",type=Path,default=Path(os.environ.get("LOCALAPPDATA",Path.home()))/".dashkit")
    args=parser.parse_args()
    if args.cmd=="init":
        init(args.project,args.title)
    elif args.cmd=="check":
        with tempfile.TemporaryDirectory() as work:
            app=Installation(args.project,Path(work))
            try:
                if args.previous:
                    app.project.assert_compatible(Project(args.previous))
                for metric in app.project.metrics:
                    app.project.query({"metric":metric})
                print("OK",app.id,app.config["version"])
            finally:
                app.queue.close()
    elif args.cmd=="pack":
        pack(args.project,args.archive)
    else:
        apps=[]
        try:
            for path in args.projects:
                apps.append(Installation(path,args.state))
            host=Server(apps,args.port)
        except Exception:
            for app in apps:
                app.queue.close()
            raise
        with host:
            for a in apps:
                print(f"http://127.0.0.1:{host.server_port}/p/{a.id}/",flush=True)
            try:
                host.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__=="__main__":
    main()