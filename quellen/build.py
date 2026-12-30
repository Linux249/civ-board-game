#!/usr/bin/env python3
"""Fügt Seite, Engine und Oberfläche unverändert zu einer Datei zusammen."""
import pathlib
src = pathlib.Path(__file__).parent / "src"
page = (src / "page.html").read_text(encoding="utf-8")
page = page.replace("/*STYLE*/", (src / "style.css").read_text(encoding="utf-8"))
page = page.replace("<!--ART-->", (src / "art.html").read_text(encoding="utf-8"))
page = page.replace("<!--CLANS-->", (src / "clans.html").read_text(encoding="utf-8"))      # Bilder der Clans
page = page.replace("<!--SZENEN-->", (src / "szenen.html").read_text(encoding="utf-8"))      # Bilder der Clan-Geschichten
page = page.replace("/*ENGINE*/", (src / "engine.js").read_text(encoding="utf-8").replace("if (typeof module !== 'undefined') module.exports = Eiland;\n", ""))
ruhm = (src / "erfolge.js").read_text(encoding="utf-8").replace("if (typeof module !== 'undefined') module.exports = EilandRuhm;\n", "")
rules = ruhm + (src / "tische.js").read_text(encoding="utf-8")      # Erfolge und Tischregeln laufen auch auf den Servern
page = page.replace("/*NET*/", rules.replace("if (typeof module !== 'undefined') module.exports = EilandTische;\n", "") + (src / "net.js").read_text(encoding="utf-8").replace("if (typeof module !== 'undefined') module.exports = EilandNet;\n", ""))
for mark, name, var in (("/*GESCHICHTEN*/", "geschichten.js", "EilandSagen"), ("/*CLANS*/", "clans.js", "EilandClans"), ("/*ZEITRAFFER*/", "zeitraffer.js", "EilandFilm"), ("/*STATISTIK*/", "statistik.js", "EilandStat"), ("/*TON*/", "ton.js", "EilandTon"), ("/*BEWEGUNG*/", "bewegung.js", "EilandBewegt"), ("/*EINFUEHRUNG*/", "einfuehrung.js", "EilandLehre")):
    page = page.replace(mark, (src / name).read_text(encoding="utf-8").replace(f"if (typeof module !== 'undefined') module.exports = {var};\n", ""))
ki = src / "ki.js"          # KI-Gegner, sobald es die Datei gibt
page = page.replace("/*KI*/", ki.read_text(encoding="utf-8").replace("if (typeof module !== 'undefined') module.exports = EilandKI;\n", "") if ki.exists() else "")
page = page.replace("/*DREI*/", (src / "three.min.js").read_text(encoding="utf-8") + (src / "brett3d.js").read_text(encoding="utf-8"))      # Spielbrett in 3D
page = page.replace("/*UI*/", (src / "ui.js").read_text(encoding="utf-8").replace("/*BEGRIFFE*/", (src / "begriffe.js").read_text(encoding="utf-8")).replace("/*SZENARIEN*/", (src / "szenarien.js").read_text(encoding="utf-8")).replace("/*REGELN*/", (src / "regeln.js").read_text(encoding="utf-8")).replace("/*HALLE*/", (src / "ruhmeshalle.js").read_text(encoding="utf-8")).replace("/*PARTIEN*/", (src / "partien.js").read_text(encoding="utf-8")).replace("/*MENUE*/", (src / "menue.js").read_text(encoding="utf-8")).replace("/*MELDEN*/", (src / "melden.js").read_text(encoding="utf-8")).replace("/*MELDUNGEN*/", (src / "meldungen.js").read_text(encoding="utf-8")))
root = pathlib.Path(__file__).resolve().parent.parent
# Dieselbe Seite für statischen Webspace, Node-Server und Cloudflare-Worker
for out in (root / "index.html", root / "node" / "index.html", root / "cloudflare" / "public" / "index.html"):
    out.write_text(page, encoding="utf-8")
    print(out, len(page), "Zeichen")
# Die Tischregeln laufen auch auf beiden Servern
for out in (root / "node" / "tische.js", root / "cloudflare" / "src" / "tische.js"):
    out.write_text("/* Erzeugt von quellen/build.py. Bitte nur quellen/src/erfolge.js und tische.js ändern. */\n" + rules, encoding="utf-8")
    print(out)
# Push-Nachrichten: der Teil für beide Server und die Dateien neben der Seite (Service Worker, Manifest, Icons)
for out in (root / "node" / "push.js", root / "cloudflare" / "src" / "push.js"):
    out.write_text("/* Erzeugt von quellen/build.py. Bitte nur quellen/src/push.js ändern. */\n" + (src / "push.js").read_text(encoding="utf-8"), encoding="utf-8")
    print(out)
for ziel in (root / "node" / "app", root / "cloudflare" / "public"):
    ziel.mkdir(exist_ok=True)
    for f in sorted((src.parent / "app").iterdir()):
        if f.suffix != ".svg":
            (ziel / f.name).write_bytes(f.read_bytes())
