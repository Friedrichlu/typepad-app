# TypePad Web-App

Steuert den [ESP-TypePad](https://github.com/Friedrichlu/esp-typepad) per Bluetooth: Text und Tasten vom Handy landen als Tastatureingabe am PC.

**Öffnen:** https://friedrichlu.github.io/typepad-app/ in Chrome, Edge oder Brave (Android oder PC). Firefox und iPhone-Browser unterstützen Web Bluetooth nicht. Über „Zum Startbildschirm hinzufügen“ lässt sie sich installieren und läuft dann auch ohne Internet.

Benötigt Firmware ab Version 2.0.0.

## Funktionen
- **Text:** beliebig lange Texte mit Fortschritt und Stopp. Vor dem Senden steht da, welche Zeichen vereinfacht werden oder nicht tippbar sind.
- **Tasten:** Pfeile, F-Tasten, Kürzel und freie Kombinationen. Gedrückt halten wiederholt.
- **Bausteine:** gespeicherte Texte, unverschlüsselt im Browser. Keine Passwörter ablegen.
- **Mehr:** Tippgeschwindigkeit, Zeichentest, Hilfe zur Kopplung, Protokoll.

## Entwicklung
Kein Build-Schritt, keine Abhängigkeiten.

```bash
npm test                      # Logik und Protokoll gegen einen simulierten ESP
python3 -m http.server 8000   # http://localhost:8000
```

`js/charset.js` stammt aus der Firmware (`test/host/run.sh --charset`) und muss nach Änderungen an deren Zeichentabelle neu erzeugt werden.
