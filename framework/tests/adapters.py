"""Launch alternate sources with the same UI for a real browser check."""
import hashlib, json, os, subprocess, sys, tempfile, threading
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from dashkit.engine import Project
from dashkit.service import Installation, Server
from dashkit.__main__ import init


def fingerprint():
    return hashlib.sha256(b''.join(p.read_bytes() for p in sorted((ROOT/"dashkit").rglob("*"))
                    if p.is_file() and "__pycache__" not in p.parts)).hexdigest()


def main():
    before=fingerprint()
    with tempfile.TemporaryDirectory() as work:
        root=Path(work)
        apps=[]
        for name in ("local","buffer"):
            folder=root/name
            init(folder,name)
            spec=folder/"project.json"
            c=json.loads(spec.read_text("utf8"))
            c["pages"].append(dict(id="detail",kind="explore",title="جزئیات",metric="visits"))
            c["cards"]=[dict(label="بازدید",page="detail")]
            c["reports"]=[]
            c["minSample"]=5
            spec.write_text(json.dumps(c),"utf8")
            f=folder/"rows.json"
            rows=json.loads(f.read_text("utf8"))
            for row in rows:
                row.update(sample=9)
            if name=="buffer":
                rows[0].update(sample=2,value=12345678)
                rows[1].update(value=None)
                rows[2].update(value=77)
                f.unlink()
                app=Installation(folder,root/"db",project=Project(folder,loader=lambda _:rows))
            else:
                f.write_text(json.dumps(rows),"utf8")
                app=Installation(folder,root/"db")
            apps.append(app)
        with Server(apps,0) as server:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:
                subprocess.run(["node",str(ROOT/"tests"/"adapters.cjs"),str(server.server_port)],check=True)
            finally:server.shutdown()
    assert before==fingerprint()
    print("unchanged",before)


if __name__=="__main__":
    main()