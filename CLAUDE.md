# Eiland: Regeln für Claude

Aufbau, Build und Veröffentlichung des Spiels stehen in der [README](README.md).

## Pull Requests

- Titel und Beschreibung sind auf Deutsch.
- Die Beschreibung stellt klar, was sich **im Spiel** ändert, aus Sicht der Spieler: was vorher war und was jetzt anders ist. Technisches kommt danach und kurz.
- Ändert sich im Spiel nichts, steht das ausdrücklich da.
- Zu jeder grafischen Änderung gehören Bilder, am besten vorher und nachher. Betrifft sie auch das Handy, gehört ein Bild davon dazu.
- Bewegung, Animationen und Abläufe zeigt, falls möglich, zusätzlich ein kurzes Video oder GIF.
- Die Gliederung steht in [.github/pull_request_template.md](.github/pull_request_template.md). Wer einen Pull Request über die API oder `gh` anlegt, übernimmt sie selbst, denn GitHub füllt sie nur auf der Webseite ein.

### Bilder und Videos einbinden

Im Browser lassen sich Bilder und Videos in die Beschreibung ziehen. Ohne Browser geht es so:

1. Die Dateien auf dem Branch des Pull Requests unter `pr-bilder/` committen und pushen.
2. Mit der vollen Commit-ID einbinden: `![Was zu sehen ist](https://raw.githubusercontent.com/Linux249/civ-board-game/<commit>/pr-bilder/<datei>.png)`
3. Den Ordner im nächsten Commit wieder löschen, damit er nicht auf `main` landet. Die Bilder bleiben über die Commit-ID sichtbar, solange der Branch danach nicht umgeschrieben wird.

Ein so eingebundenes GIF läuft direkt in der Beschreibung, ein MP4 oder WebM erscheint nur als Link. Dateien klein halten.
Das Repo ist öffentlich: Auf den Bildern dürfen keine echten Benutzernamen oder andere persönliche Daten zu sehen sein.
