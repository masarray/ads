#!/usr/bin/env python3
"""Convert one PDF or PPT/PPTX to an offline slide playlist. Run as desktop user."""
import json, os, pathlib, shutil, subprocess, sys, tempfile, time, uuid
if len(sys.argv) != 2:
    raise SystemExit("Usage: python3 /opt/scada-showroom/import-slides.py file.pdf|pptx")
source = pathlib.Path(sys.argv[1]).expanduser().resolve(strict=True)
root = pathlib.Path("/var/lib/scada-showroom/slides")
if source.suffix.lower() not in (".pdf", ".ppt", ".pptx"):
    raise SystemExit("Supported inputs: PDF, PPT, PPTX")
if not shutil.which("pdftoppm"):
    raise SystemExit("Install conversion tools once: sudo apt install poppler-utils libreoffice-impress")
with tempfile.TemporaryDirectory() as name:
    tmp = pathlib.Path(name)
    pdf = source
    if source.suffix.lower() != ".pdf":
        soffice = shutil.which("libreoffice") or shutil.which("soffice")
        if not soffice:
            raise SystemExit("Install LibreOffice Impress: sudo apt install libreoffice-impress")
        subprocess.run([soffice, "-env:UserInstallation="+(tmp/"profile").as_uri(), "--headless", "--convert-to", "pdf", "--outdir", str(tmp), str(source)], check=True, timeout=180)
        pdf = tmp / (source.stem+".pdf")
    deck = "deck-"+uuid.uuid4().hex[:12]
    out = root / deck
    out.mkdir()
    try:
        subprocess.run(["pdftoppm","-png","-scale-to","1920","-f","1","-l","200",str(pdf),str(out/"slide")],check=True,timeout=300)
        images=sorted(out.glob("slide-*.png"),key=lambda p:int(p.stem.split("-")[-1]))
        if not images:
            raise RuntimeError("No pages converted")
        current = root/"playlist.json"
        cfg = json.loads(current.read_text()) if current.exists() else {}
        cfg["idleSeconds"] = cfg.get("idleSeconds",120)
        cfg["slideSeconds"] = cfg.get("slideSeconds",12)
        cfg["slides"] = [deck+"/"+p.name for p in images]
        new = root/("playlist-"+uuid.uuid4().hex+".tmp")
        new.write_text(json.dumps(cfg,indent=2)+"\n")
        os.replace(new,current)
        print(f"Imported {len(images)} slides. Presentation refreshes on the next idle cycle.")
    except Exception:
        shutil.rmtree(out,ignore_errors=True)
        raise
