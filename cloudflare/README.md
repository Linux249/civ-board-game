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

## Anmeldung über Google und GitHub

Beide sind freiwillig und einzeln einschaltbar. Ein Knopf erscheint, sobald die zwei Geheimnisse des Anbieters am Worker hinterlegt sind;
ein neuer Build ist dafür nicht nötig. `https://DEINE-ADRESSE` steht für die Adresse der Seite, live also `https://eiland.julian-libor.workers.dev`.

1. **GitHub:** Unter <https://github.com/settings/applications/new> eine OAuth App anlegen. Homepage URL: `https://DEINE-ADRESSE`,
   Authorization callback URL: `https://DEINE-ADRESSE/api/auth/callback/github`. Danach „Generate a new client secret“.
2. **Google:** Unter <https://console.cloud.google.com/auth/clients> einen Client vom Typ „Webanwendung“ anlegen (beim ersten Mal fragt Google vorher
   nach App-Name und Kontaktadresse, Zielgruppe „Extern“). Autorisierte Weiterleitungs-URI: `https://DEINE-ADRESSE/api/auth/callback/google`.
   Unter „Zielgruppe“ die App veröffentlichen. Eiland fragt nur `openid` und `profile` ab.
3. **Cloudflare:** Beim Worker unter Settings, „Variables and Secrets“ vier Einträge vom Typ **Secret** anlegen und mit „Deploy“ übernehmen:
   `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`. Mit wrangler geht es auch: `npx wrangler secret put AUTH_GITHUB_ID`.

Die Geheimnisse gehören nie ins Repo. Vorschauen einzelner Branches haben sie nicht, dort bleibt es bei Name und Passwort.
Für `wrangler dev` stehen sie in `.dev.vars` (von Git ausgenommen); als Rücksprungadresse dann `http://localhost:8787/api/auth/callback/…` eintragen.

## Was wo liegt

| Datei | Zweck |
| --- | --- |
| `public/index.html` | die Seite: Spiel, Regeln und Oberfläche in einer Datei |
| `src/worker.js` | Worker und Durable Object `Tables` |
| `src/anbieter.js` | Anmeldung über Google und GitHub mit Auth.js |
| `src/push.js` | Push-Nachrichten (erzeugt aus `quellen/src/push.js`); den Schlüssel dafür legt das Durable Object selbst an |
| `public/sw.js`, Manifest, Icons | Anzeige der Nachrichten und Installation auf dem Home-Bildschirm (aus `quellen/app/`) |
| `src/tische.js` | Regeln für Namen und Tische (erzeugt aus `quellen/src/tische.js`) |
| `wrangler.jsonc` | Konfiguration: statische Dateien, Bindung `TABLES`, SQLite-Ablage |

## Gut zu wissen

- **Tarif:** Durable Objects mit SQLite-Ablage gibt es laut Cloudflare auch im kostenlosen Workers-Tarif.
  Die aktuellen Grenzen stehen in der Cloudflare-Dokumentation zu Durable Objects (Limits und Preise).
- **Anmeldung:** Google, GitHub oder Benutzername und Passwort (nur als gesalzener Hash gespeichert). Zuschauen kann jeder, der die Adresse kennt; ändern kann einen
  Tisch nur, wer daran sitzt.
- **Aufräumen:** Offene Tische verschwinden nach 1 Tag ohne Änderung, laufende Partien nach 30 Tagen ohne Zug. Beendete bleiben zum Nachschauen in der Ablage, bis zu 500 je Person.
- **Einmalig:** Beim ersten Start dieser Fassung werden Tische aus der Zeit vor den Benutzernamen gelöscht.
- **Geprüft** ist der Worker lokal in der Cloudflare-Laufzeit (`wrangler dev`, wrangler 4.177): zwei Spieler
  und ein Zuschauer über eine ganze Partie, Wiedereinstieg nach Neuladen, Weiterspielen nach einer Pause und
  nach einem Neustart.
  Live läuft er unter <https://eiland.julian-libor.workers.dev>.
