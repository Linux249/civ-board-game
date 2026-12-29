# Eiland auf Cloudflare hosten

Ein Worker liefert die Seite aus (`public/index.html`) und reicht alles unter `/api/` an ein Durable Object
weiter. Das hält die Online-Tische in seiner eingebauten SQLite-Ablage und meldet Änderungen per WebSocket
an alle verbundenen Geräte. Es braucht keine weitere Datenbank und keinen eigenen Server.

## Deployen

```
npm install               # holt wrangler, das Cloudflare-Werkzeug
npx wrangler login        # öffnet einmalig den Browser zur Anmeldung
npx wrangler deploy
```

Danach nennt wrangler die Adresse, in der Regel `https://eiland.<dein-name>.workers.dev`.
Der Name steht in `wrangler.jsonc` unter `name`.

## Lokal ausprobieren

```
npx wrangler dev          # http://localhost:8787, läuft in der Cloudflare-Laufzeit
```

## Was wo liegt

| Datei | Zweck |
| --- | --- |
| `public/index.html` | die Seite: Spiel, Regeln und Oberfläche in einer Datei |
| `src/worker.js` | Worker und Durable Object `Tables` |
| `src/push.js` | Push-Nachrichten (erzeugt aus `quellen/src/push.js`); den Schlüssel dafür legt das Durable Object selbst an |
| `public/sw.js`, Manifest, Icons | Anzeige der Nachrichten und Installation auf dem Home-Bildschirm (aus `quellen/app/`) |
| `src/tische.js` | Regeln für Namen und Tische (erzeugt aus `quellen/src/tische.js`) |
| `wrangler.jsonc` | Konfiguration: statische Dateien, Bindung `TABLES`, SQLite-Ablage |

## Gut zu wissen

- **Tarif:** Durable Objects mit SQLite-Ablage gibt es laut Cloudflare auch im kostenlosen Workers-Tarif.
  Die aktuellen Grenzen stehen in der Cloudflare-Dokumentation zu Durable Objects (Limits und Preise).
- **Anmeldung:** Benutzername und Passwort, gespeichert wird nur ein gesalzener Hash. Zuschauen kann jeder, der die Adresse kennt; ändern kann einen
  Tisch nur, wer daran sitzt.
- **Aufräumen:** Offene Tische verschwinden nach 1 Tag ohne Änderung, laufende Partien nach 30 Tagen ohne Zug.
- **Einmalig:** Beim ersten Start dieser Fassung werden Tische aus der Zeit vor den Benutzernamen gelöscht.
- **Geprüft** ist der Worker lokal in der Cloudflare-Laufzeit (`wrangler dev`, wrangler 4.177): zwei Spieler
  und ein Zuschauer über eine ganze Partie, Wiedereinstieg nach Neuladen, Weiterspielen nach einer Pause und
  nach einem Neustart.
  Live läuft er unter <https://eiland.julian-libor.workers.dev>.
