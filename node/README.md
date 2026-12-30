# Eiland mit Node.js hosten

Ein Prozess, eine Datei, keine Abhängigkeiten. Er liefert die Seite aus und hält die Online-Tische synchron
(REST plus Server-Sent Events). Tische liegen als JSON-Dateien im Datenordner und überleben Neustarts.

## Starten

```
node server.js            # Node.js ab Version 18, danach http://localhost:8080
```

Mit Docker:

```
docker build -t eiland .
docker run -d -p 8080:8080 -v eiland-data:/data eiland
```

Hinweis zu Docker: Der Container läuft als Benutzer `node`. Ein benanntes Volume wie oben passt; bei einem
eingebundenen Ordner muss dieser für den Benutzer beschreibbar sein.

## Einstellungen (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `PORT` | `8080` | Port des Servers |
| `DATA_DIR` | `./data` | Ordner für die Tische |
| `ALLOW_ORIGIN` | leer | Adresse einer woanders gehosteten Seite, die diesen Server nutzen darf |

Liegt die Seite getrennt vom Server (zum Beispiel auf statischem Webspace), trägst du in `index.html`
die Serveradresse ein: `<meta name="eiland-server" content="https://dein-server.example">` und setzt
beim Server `ALLOW_ORIGIN` auf die Adresse der Seite.

## Hinter einem Reverse-Proxy

Server-Sent Events brauchen eine ungepufferte, langlebige Verbindung. Für nginx:

```
location / {
  proxy_pass http://127.0.0.1:8080;
  proxy_http_version 1.1;
  proxy_buffering off;
  proxy_read_timeout 1h;
}
```

## Sicherheit

Zum Mitspielen braucht es Benutzername und Passwort; gespeichert wird nur ein gesalzener Hash. Vor den Server gehört HTTPS. Zuschauen kann jeder, der die Adresse kennt; ändern kann
einen Tisch nur, wer daran sitzt. Offene Tische verschwinden nach 1 Tag ohne Änderung, laufende Partien nach 30 Tagen.
Beendete Partien bleiben im Unterordner `archiv` zum Nachschauen liegen, bis zu 500 je Person.
Die Schlüssel der Anmeldungen liegen in `nutzer.json` und `ruhm.json` (Bestenliste) im Datenordner, der deshalb nicht öffentlich sein darf.
