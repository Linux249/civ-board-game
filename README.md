# Eiland

Ein rundenbasiertes Aufbauspiel für 2 bis 5 Clans auf einer Insel aus Hexfeldern.
Spielbar an einem Gerät (Hot-Seat), gegen KI-Gegner oder online an gemeinsamen Tischen.

**▶ Jetzt spielen: [eiland.julian-libor.workers.dev](https://eiland.julian-libor.workers.dev)**

Das Spiel läuft im Browser, am Rechner wie am Handy, zu installieren ist nichts. Ein Konto
braucht nur, wer online spielt: über Google, GitHub oder mit Benutzername und Passwort. Den Einstieg erklären Tutorial und Regelübersicht im Spiel.

| Was | Wo |
| --- | --- |
| Das Spiel, immer der Stand von `main` | <https://eiland.julian-libor.workers.dev> |
| Der Quellcode | <https://github.com/Linux249/civ-board-game> |
| Fehler melden, Ideen vorschlagen | [Issues](https://github.com/Linux249/civ-board-game/issues) |
| Selbst mitentwickeln | [Mitmachen](#mitmachen) |

## Mitmachen

Alle können mitmachen, auch ohne zu programmieren: Fehler und Ideen gehören in ein
[Issue](https://github.com/Linux249/civ-board-game/issues/new). Bei einem Fehler hilft es zu wissen, was du getan hast, was passiert ist
und auf welchem Gerät und in welchem Browser. Größere Änderungen am besten auch zuerst dort absprechen.

### Lokal starten

Du brauchst Git, Python 3 und Node.js ab Version 18. Weitere Pakete sind nicht nötig.

```
git clone https://github.com/Linux249/civ-board-game.git
cd civ-board-game
python3 quellen/build.py      # baut die Seite aus quellen/
node node/server.js           # danach http://localhost:8080 öffnen
```

Damit läuft auch das Online-Spiel, mit eigenen Konten und Tischen nur auf deinem Rechner (in `node/data/`).
Wer ohne Schreibrecht mitmacht, erstellt zuerst auf GitHub einen Fork und klont diesen.

### Etwas ändern

1. Einen Branch von `main` anlegen: `git switch -c mein-thema`
2. Nur in `quellen/` ändern. `index.html`, `tische.js` und `push.js` in den anderen Ordnern erzeugt der Build, Änderungen dort gehen verloren.
   Von Hand gepflegt sind außerdem die Server selbst: `node/server.js` sowie `worker.js` und `anbieter.js` in `cloudflare/src/`.
3. `python3 quellen/build.py` laufen lassen, die Seite neu laden und die Änderung ausprobieren, auch in Handybreite.
   Automatische Tests liegen nicht im Repo.
4. Quellen und erzeugte Dateien zusammen committen, pushen und einen Pull Request auf `main` öffnen.

Titel und Beschreibung des Pull Requests sind auf Deutsch und sagen zuerst, was sich im Spiel ändert. Zu grafischen Änderungen gehören
Bilder, bei Bewegung möglichst ein kurzes Video. Die Vorlage erscheint beim Anlegen von selbst. Wer mit Claude arbeitet: Dieselben Regeln
stehen in [CLAUDE.md](CLAUDE.md), Claude Code liest sie automatisch.

Nach dem Merge ist die Änderung von selbst live, siehe [Veröffentlichen](#veröffentlichen).

### Wo finde ich was?

| Ich möchte ändern | Datei in `quellen/src/` |
| --- | --- |
| Spielregeln | `engine.js`, dazu die Regelübersicht in `regeln.js` |
| Oberfläche und Aussehen | `ui.js`, `page.html`, `style.css` |
| Spielbrett in 3D | `brett3d.js` |
| KI-Gegner | `ki.js` |
| Clans und ihre Geschichten | `clans.js`, `clans.html`, `geschichten.js`, `szenen.html` |
| Tutorial | `einfuehrung.js` |
| Töne und Musik | `ton.js` |
| Online-Tische und Konten | `tische.js`, `net.js` |

Mehr zu den einzelnen Teilen steht unter [Aufbau](#aufbau) und [Weiterentwickeln](#weiterentwickeln).

## Aufbau

- **Eine Seite, eine Datei:** `index.html` enthält Regel-Engine, Sync-Schicht und Oberfläche.
  Kein Framework, zum Bauen genügt ein kleines Python-Skript; für das Brett ist three.js eingebettet, und nur zwei Google-Schriften werden nachgeladen.
- **Regel-Engine** (`quellen/src/engine.js`): ohne DOM. Der Spielzustand ist ein JSON-Objekt, jede Aktion
  ein kleines JSON-Objekt, der Zufall läuft über einen Seed im Zustand.
- **Inselformen und gemeinsame Partie**: `newGame({ form, sturm })`. Die Formen stehen in `FORMEN` in der Engine, ihre Wasserfelder rechnet `sounds()`;
  neue Formen auch in `FORMEN` in `tische.js` eintragen. Mit `sturm: true` spielen alle gegen die Plünderer: Stand und Ziel liegen in `g.sturm`, `g.winner` bleibt leer
  (`Eiland.won(g, platz)` fragt nach dem Sieg), und die Partie zählt nicht für die Bestenliste. Solche Spielstände tragen `v: 2`.
- **Szenarien** (`szene` in `newGame`, Liste `SZENEN` in der Engine und in `tische.js`): `vulkan` hält den nächsten Ausbruch in `g.vulkan`, Lava und Asche stehen als `lava`
  und `asche` am Feld. `krone` hält die Bruchstücke in `g.krone` und verlangt Neuland, weil sie im Nebel liegen; Siegkarten zählen dort nicht. Beide werten wie eine
  normale Partie, ihre Spielstände tragen `v: 3`. Auswahl, Stand und Texte liegen in `szenarien.js`, das in `ui.js` eingesetzt wird.
- **Tischregeln** (`quellen/src/tische.js`): Konten, Plätze, bis zu zehn Partien gleichzeitig pro Person (`MAX_PARTIEN`). Dieselbe Datei läuft auf
  beiden Servern und in der Seite; `build.py` kopiert sie nach `node/` und `cloudflare/src/`.
- **Bestenliste und Erfolge** (`quellen/src/erfolge.js`): liest aus dem Endstand, was eine Partie jedem gebracht hat. `build.py` setzt die
  Datei auf den Servern vor `tische.js`. Online-Partien zählen in die gemeinsame Liste auf dem Server, sobald am Ende mindestens zwei Personen
  am Tisch sitzen; Partien an einem Gerät stehen nur im Browser. Jede Bilanz führt ihre Zahlen
  zusätzlich je Monat (deutsche Zeit) und Partielänge, daraus entstehen die einzelnen Ranglisten. Die Anzeige liegt in `ruhmeshalle.js` und wird in `ui.js` eingesetzt.
- **Anmeldung über Google und GitHub** (`cloudflare/src/anbieter.js`, nur auf Cloudflare): [Auth.js](https://authjs.dev) führt die Anmeldung beim Anbieter durch,
  danach löst die Seite sie mit `POST /api/me/extern` gegen das Eiland-Konto ein. Die Regeln dazu (Name wählen, verbinden) stehen in `tische.js`.
  Einzurichten sind dafür Zugangsdaten beim Anbieter, siehe [cloudflare/README.md](cloudflare/README.md#anmeldung-über-google-und-github). Ohne sie bleiben die Knöpfe weg.
- **Sync-Schicht** (`quellen/src/net.js`): Ein Tisch besteht aus Kopfdaten (Plätze, Status) und dem gepackten
  Spielzustand. Wer am Zug ist, schreibt den neuen Stand; alle anderen bekommen ihn zugeschickt.
  Zwei Anschlüsse mit derselben Schnittstelle: die eingebaute Ablage von Claude oder ein eigener Server.
- **Zug-Countdown** (Regeln in `tische.js` unter „Bedenkzeit“, Anzeige in `ui.js`): beim Eröffnen eines Online-Tischs einschaltbar. Der Server
  stellt die Uhr und nimmt nach dem Ablauf einen Spielstand an, in dem die KI den Zug zu Ende gespielt hat. Gerechnet wird er auf einem Gerät am
  Tisch; ist keins da, geschieht es, sobald wieder jemand mit Platz an den Tisch kommt.
- **Push-Nachrichten** (`quellen/src/push.js` auf den Servern, `melden.js` in der Seite, `quellen/app/` mit Service Worker, Manifest und Icons):
  Wer am Zug ist, eine Rückfrage beantworten muss oder angegriffen wurde, bekommt nach zehn Sekunden eine Nachricht, wenn er sie auf dem Gerät eingeschaltet hat und den Tisch
  nicht gerade vor sich hat. Auf iPhone und iPad geht das nur, wenn Eiland auf dem Home-Bildschirm liegt und von dort geöffnet ist. Das Schlüsselpaar (VAPID)
  erzeugt der Server beim ersten Start und legt es in seine Ablage; ins Repo gehört es nicht, und einzurichten ist nichts.
- **Bewegung auf der Karte**: `bewegung.js` vergleicht den gezeigten mit dem neuen Spielstand und nennt, was sich geändert hat. `brett3d.js` und die flache Karte spielen das ab,
  gleich ob der Zug vom eigenen Gerät, von der KI oder vom Online-Tisch kommt. Wer im System weniger Bewegung eingestellt hat, sieht nur das Ergebnis.
- **Karten ausspielen**: Karte aus der Leiste auf die Insel ziehen (`ui.js`, „Karte aufs Brett ziehen“). Loslassen spielt die Karte nur aus, über der Leiste passiert nichts. Allein Karten in `SOFORT` (Kultur)
  wirken gleich auf dem Feld, über dem sie losgelassen werden; `kartenZiele()` rechnet dafür auf einer Kopie des Spielstands aus, was dort geschieht. Antippen öffnet die Karteninfo.
- **Auswahl über der Leiste**: `renderWahl()` zeigt in `#wahl` je Händler, Armee oder Möglichkeit der Karte ein Bild, bei Wissen das Forschungsfenster. `vorwahl()` wählt nach jedem Zug das Erste davon aus, nur in der Oberfläche,
  Engine und KI wissen davon nichts. Die Bilder rendert `EilandBrett.bild()` aus denselben Modellen wie das Brett; auf der flachen Karte stehen dort Symbole.
- **Hinweis bei Angriffen**: Die Engine schreibt jede Tat gegen einen Clan nach `g.taten` (Aufbau bei `tat()`). `meldungen.js` zeigt sie dem Betroffenen am Rand,
  gesammelt, wenn er zurückkommt; `tatSatz()` in `tische.js` liefert den Satz dazu, auch für die Push-Nachricht.
- **Meldungen am Rand** (`quellen/src/meldungen.js`, wird in `ui.js` eingesetzt): vergleicht nach jeder Aktion den Spielstand mit dem zuletzt gesehenen und zeigt Ereignisse, Kämpfe,
  neue Städte, Weltwunder und Siegkarten links auf der Karte. Zeilen mit Feld führen dorthin (`zeigeOrte()`). Was einen Spieler an diesem Gerät getroffen hat, bleibt stehen, bis er es antippt oder schließt.
  Einen Dialog bekommt nur noch, wer selbst angreift oder im Kampf etwas entscheiden muss.
- **KI-Gegner** (`quellen/src/ki.js`): ohne DOM und ohne eigenes Gedächtnis. `EilandKI.choose(g, stufe)` liefert die
  nächste erlaubte Aktion; die Stufen heißen leicht, normal und schwer.
  An Online-Tischen rechnen die Geräte der Mitspieler ihre Züge, zuerst das der Tischleitung.
- **Oberfläche** (`quellen/src/ui.js`, `page.html`, `style.css`): SVG-Karte, Fokusleiste, Dialoge, Hover-Infos.
- **Hauptmenü** (`quellen/src/menue.js`, wird in `ui.js` eingesetzt): Außerhalb einer Partie trägt `body` die Klasse `draussen`. Die Menüspalte ist `#haupt`, die Seiten daneben
  stehen in `SEITEN` und nutzen dasselbe Dialogfeld wie im Spiel. Wer die Seite öffnet, landet im Menü; Neuladen im selben Tab führt zurück in die Partie, eine Push-Nachricht direkt an den Tisch.
  „Meine Partien“ (`quellen/src/partien.js`) sammelt alle laufenden und beendeten Partien. Die an diesem Gerät liegen einzeln im Browser (`eiland.partie.…`), beendete gepackt; ist er voll, sagt das Spiel es.
  Beendete Online-Partien hebt der Server für alle auf, die am Ende am Tisch saßen (Abschnitt „Archiv“ in `tische.js`): bis zu 500 je Person und 20000 insgesamt, danach weicht die älteste.
  Im Menü steht eine Partie an diesem Gerät still. Hinter dem Menü liegt die eigene Insel, sonst eine, auf der KI-Clans zur Zierde spielen.
- **Zeitraffer** (`quellen/src/zeitraffer.js`): schreibt nach jeder Aktion die Änderungen am Brett als `g.film` in den Spielstand
  und spielt die Partie am Ende auf der Karte ab, in 3D wie in 2D.
- **Symbole und Bilder** (`quellen/src/art.html`): alle Zeichnungen als SVG-Symbole. Welche Begriffe im Text ein
  Symbol und eine Erklärung bekommen, steht in `ui.js` in `GLOSS` und `KW`.
- **Spielbrett in 3D** (`quellen/src/brett3d.js`): zeichnet die Insel mit WebGL aus einfachen Körpern, ohne Bild- oder Modelldateien.
  Es bekommt nur Spielzustand und Markierungen und meldet Tippen und Zeigen. Ohne WebGL oder über die Taste „2D“ erscheint die flache Karte aus `ui.js`.
  `quellen/src/three.min.js` ist die passende Auswahl aus [three.js](https://threejs.org) (MIT-Lizenz), siehe unten.

- **Töne und Musik** (`quellen/src/ton.js`): im Browser erzeugt, ohne Klangdateien. `EilandTon.sieh(g)` vergleicht nach jedem Zug
  den Spielstand mit dem letzten und spielt, was sich geändert hat. Wer den Stand auf anderem Weg austauscht (Laden, Zurücknehmen), ruft `EilandTon.merke(g)`.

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
Die Dateien dort sind erzeugt, ebenso `tische.js` und `push.js` in `node/` und `cloudflare/src/` sowie die Kopien aus `quellen/app/`.

Clan-Geschichten: Texte und Wirkungen stehen in `geschichten.js`, die Bilder in `szenen.html`. Sie laufen nur, wenn `newGame` mit `sagen: true` aufgerufen wird; angewendet werden die Wirkungen in `sageApply` in der Engine.

Bilder der Clans stehen in `clans.html`, ihre Geschichten in `clans.js`. `statistik.js` schreibt den Verlauf jeder Partie als `g.stat` in den Spielstand.

`einfuehrung.js` enthält Ablauf und Tipps der beiden Lektionen (Grundspiel und Neuland, je eine feste Insel, Stand in `g.tut`). `ui.js` zeigt sie samt Zeigern auf der Karte.

Die Regelübersicht steht in `regeln.js`: ein Abschnitt je Eintrag in `regelListe()`, Zahlen möglichst aus der Engine. Wer eine Spielregel ändert, prüft beide Dateien.

Nur wenn `brett3d.js` weitere Teile von three.js braucht: in `quellen/three-teil.js` ergänzen, `npm i three@0.188.0 esbuild` in einem
Ordner daneben und mit `npx esbuild three-teil.js --bundle --minify --format=iife --global-name=THREE` neu nach `quellen/src/three.min.js` packen.

## Veröffentlichen

Cloudflare ist mit diesem Repo verbunden (Workers Builds, Root directory `cloudflare`): Jeder Push auf `main` geht
von selbst live. Vor dem Push immer `python3 quellen/build.py` laufen lassen, denn ausgeliefert wird die erzeugte
Datei `cloudflare/public/index.html`.

Andere Branches lassen sich vorher ausprobieren: Mit [Worker Previews](https://developers.cloudflare.com/workers/previews/) bekommt jeder
gepushte Branch dieses Repos eine eigene Adresse mit eigenen, anfangs leeren Konten und Tischen (Abschnitt `previews` in `cloudflare/wrangler.jsonc`).
Die Live-Seite bleibt davon unberührt. Die Adresse ist `https://<branch>-eiland.julian-libor.workers.dev`, Schrägstriche im Namen werden zu
Bindestrichen; bei einem Pull Request verlinkt Cloudflare die Vorschau dort als Kommentar. Einzustellen ist dafür nichts, der Branch muss nur den
Abschnitt `previews` enthalten, also auf einem aktuellen `main` aufsetzen. Die Vorschau-Adressen sind öffentlich.

## Sicherheit

Zum Mitspielen braucht es ein Konto, entweder über Google oder GitHub oder mit Benutzername und Passwort. Von Google und GitHub wird nur die
Kennung des Kontos gespeichert, keine E-Mail-Adresse. Vom Passwort liegt nur ein gesalzener PBKDF2-Hash in der Ablage. Nach
8 Fehlversuchen ist ein Name für eine Minute gesperrt. Es gibt noch keine E-Mail-Adresse, kein Zurücksetzen und kein Ändern des
Passworts. Namen aus der Zeit davor gelten in ihrem Browser weiter, bis dort ein Passwort festgelegt ist; ohne Passwort werden sie
nach 7 Tagen ohne Besuch frei, wenn sie an keinem Tisch sitzen. Der Server prüft jede Änderung: Nur wer am Tisch
sitzt, schreibt Züge, und jeder sitzt höchstens an zehn Tischen gleichzeitig. Zuschauen kann jeder, der die Adresse kennt.
Ob ein Zug den Spielregeln entspricht, prüft der Server nicht; das tun die Geräte der Mitspieler. Wer am Tisch sitzt, könnte also
auch einen falschen Endstand für die Bestenliste schicken. Einträge dort hängen am Konto.

## Lizenz

Eiland steht unter der [MIT-Lizenz](LICENSE): Du darfst den Code nutzen, ändern und weitergeben, solange der Lizenztext dabei bleibt.
Das eingebettete [three.js](https://threejs.org) steht ebenfalls unter der MIT-Lizenz, die Rechte daran liegen bei den Three.js Authors.
