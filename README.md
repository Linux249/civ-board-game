# Eiland

Ein rundenbasiertes Aufbauspiel für 2 bis 5 Clans auf einer Insel aus Hexfeldern.
Spielbar an einem Gerät (Hot-Seat) oder online an gemeinsamen Tischen.

## Aufbau

- **Eine Seite, eine Datei:** `index.html` enthält Regel-Engine, Sync-Schicht und Oberfläche.
  Kein Framework, kein Build-Werkzeug; nur zwei Google-Schriften werden nachgeladen.
- **Regel-Engine** (`quellen/src/engine.js`): ohne DOM. Der Spielzustand ist ein JSON-Objekt, jede Aktion
  ein kleines JSON-Objekt, der Zufall läuft über einen Seed im Zustand.
- **Sync-Schicht** (`quellen/src/net.js`): Ein Tisch besteht aus Kopfdaten (Plätze, Status) und dem gepackten
  Spielzustand. Wer am Zug ist, schreibt den neuen Stand; alle anderen bekommen ihn zugeschickt.
  Zwei Anschlüsse mit derselben Schnittstelle: die eingebaute Ablage von Claude oder ein eigener Server.
- **Oberfläche** (`quellen/src/ui.js`, `quellen/src/page.html`): SVG-Karte, Fokusleiste, Dialoge.

## Drei Wege, es zu hosten

| Weg | Ordner | Online-Spiel |
| --- | --- | --- |
| Cloudflare (Worker + Durable Object) | `cloudflare/` | ja, per WebSocket |
| Eigener Server mit Node.js oder Docker | `node/` | ja, per Server-Sent Events |
| Nur die Datei auf statischem Webspace | `index.html` | nein, nur an einem Gerät |

Die Seite erkennt selbst, wo sie läuft: Antwortet unter `./api/health` ein Eiland-Server, erscheint der
Reiter „Online“ mit Tischen. Sonst bleibt es beim Spiel an einem Gerät.

## Weiterentwickeln

`python3 quellen/build.py` baut aus `quellen/src/` die Seite und schreibt sie nach `index.html`, `node/` und `cloudflare/public/`.

## Sicherheit

Die Server kennen keine Anmeldung. Wer die Adresse kennt, kann Tische sehen und ändern.
# civ-board-game
