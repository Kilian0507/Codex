# LSV07 Kasse (Desktop-App)

Offline-App für den Kassenwart. Gegenstück zum Export im internen Bereich
(`lsv07-intern`, ab 9.36.0, *Kassenwart → Kassen-App*). Bedienung siehe
[ANLEITUNG.md](ANLEITUNG.md).

## Aufbau
| Datei | Aufgabe |
|---|---|
| `src/main.js` | Hauptprozess: Fenster, Netzsperre, Härtung, Aufrufe (IPC), PDF/ZIP-Ausgabe |
| `src/preload.js` | einzige Brücke zur Oberfläche, feste Liste von Aufrufen |
| `src/format.js` | `.lsv07kasse` öffnen (Gegenstück: `lsv07-intern/includes/class-kassenapp-format.php`) |
| `src/tresor.js` | verschlüsselte Ablage, Passwort, Notfallcode, Sicherung |
| `src/daten.js` | Fachlogik: Import, Warnungen, bezahlt, Storno, Belege, Archiv |
| `src/qr.js` | Girocode (EPC069-12) + QR-Kodierer, bitgleich mit `lsv07-abrechnung/includes/class-qr.php` |
| `src/zip.js` | ZIP schreiben/lesen (eigene Sicherungen, streng) |
| `src/kontoauszug.js` | Kontoauszug lesen (CSV, CAMT.053/052, ZIP) und offene Vorgänge zuordnen |
| `src/vendor/jsqr.js` | jsQR 1.4.0 (Apache-2.0) zum Lesen von QR-Codes auf Rechnungen, unverändert |
| `src/berichte.js` | Druckseiten (Blatt, Jahresübersicht, Notfallblatt), CSV |
| `ui/` | Oberfläche (ohne Framework, strenge CSP) |

Keine Laufzeit-Abhängigkeiten außer Electron und dem mitgelieferten jsQR (fest gepinnt — bei jeder neuen
Ausgabe auf die neueste stabile Version heben, weil die App fremde PDFs und
Fotos öffnet); Krypto nur aus Node/BoringSSL.

## Versionen
* **1.2.0** — Startseite (Kacheln + Diagramm Auszahlungen je Monat, auch als
  Tabelle); Suche über alles und alle Jahre; Filter/Sortierung; Mehrfachauswahl
  (bezahlt, stornieren, Blätter als eine PDF); Tastenkürzel; Design hell/dunkel/
  System und Schriftgröße (gemerkt, `oberflaeche.json` ohne Kassendaten);
  Zahlungsziel mit „überfällig“ oben; Notiz je Vorgang (nicht im PDF, Text nicht
  im Protokoll); Vorschaubilder (nur im Speicher); Foto drehen/zuschneiden
  (Neukodierung ohne Metadaten); mehrere Fotos zu einer PDF; Girocode von Foto
  oder PDF lesen (lokal, jsQR; PDF über den eingebauten Betrachter im
  unsichtbaren Fenster); mehrere Sicherungsorte; Sicherung prüfen
  (probeweise Entschlüsselung aller Daten und Belege); Sicherung in eine
  eingerichtete Kasse einspielen (mit geprüfter Sicherheitskopie),
  Doppelklick/Ziehen auf `.lsv07sicherung`, Wiederherstellen auch im ersten
  Einrichtungsschritt; Inhalt verdecken, wenn das Fenster nicht vorne ist;
  Kontoauszug-Abgleich (CSV/CAMT, nur Vorschläge, sichere Treffer = Betrag +
  IBAN bzw. Vorgangsnummer, Auszug wird nicht gespeichert). Windows-Installer
  zusätzlich als ZIP und als Fassung ohne Installation.
  *Nicht umgesetzt:* Entsperren per Fingerabdruck (Windows Hello / Touch ID) —
  braucht ein natives Zusatzmodul bzw. den Schlüsselbund und ist hier nicht
  prüfbar; ungetestete Sicherheitsfunktionen werden nicht ausgeliefert.
* **1.1.0** — Automatische Sicherung: Speicherort bei der Einrichtung
  (Einstellungen änderbar, nicht in den App-Daten), vor jedem Sperren und vor
  dem Beenden, immer nur die neueste (atomar ersetzt), verschlüsselt; ohne
  erreichbaren Ordner Meldung bzw. Rückfrage beim Beenden. Neues Logo
  (Finanzabteilung) als App-Symbol, in der App und auf den PDFs; Ordner-Logo
  als Symbol der Export-Dateien (Windows, Mac).
* **1.0.2** — Stornierte endgültig löschen (samt Belegen, Vermerk im
  Protokoll); eigene Ansicht „Storniert“; dieselbe Export-Datei lässt sich
  erneut einlesen (bringt endgültig Gelöschtes zurück, Storniertes bleibt
  storniert); „Alle Daten löschen“ (Passwort + LÖSCHEN, Schlüssel zuerst).
* **1.0.1** — Sicherheitsprüfung: Electron 45.8.1 (statt 33.2.1, viele
  Chromium-Lücken geschlossen); Betrag „12.50“ wurde als 1.250 € gelesen
  (behoben, unklare Beträge abgelehnt); zu leichte Passwörter abgelehnt;
  Schlüsselableitung im Tresor-Kopf auf Mindestwerte geprüft; Sicherungen nur
  ungepackt (keine Zip-Bombe); Zwischenablage nach 2 Min. und beim Sperren
  geleert; Zahlen auf Druckseiten nie roh; ältere Export-Datei setzt keine
  „fehlt“-Hinweise; nur selbst geschriebene Dateien im Ordner zeigen; zweite
  Instanz endet sofort; Absenderprüfung über den echten Dateipfad.
* **1.0.0** — erste Ausgabe.

## Sicherheit
* **Datei** `.lsv07kasse`: Ed25519-Unterschrift des Vereins (Prüfschlüssel
  bei der Einrichtung angeheftet) → erst dann X25519 + HKDF-SHA256 →
  AES-256-GCM. Je hinterlegtem Computer ein eingepackter Inhaltsschlüssel.
* **Tresor**: zufälliger 256-Bit-Datenschlüssel, eingepackt per scrypt
  (N=2^17, r=8) mit Passwort und mit Notfallcode (125 Bit). Alles mit
  AES-256-GCM, Belege einzeln und an ihre ID gebunden. Schreiben atomar.
  Bremse nach Fehlversuchen. Sperre nach Zeit, Bildschirmsperre, Ruhezustand.
* **Electron**: Sandbox, contextIsolation, kein Node in der Oberfläche,
  CSP `default-src 'none'`. Jede Netzanfrage wird abgebrochen (auch aus dem
  Hauptprozess). Keine neuen Fenster, keine Navigation, keine
  Berechtigungen, kein Rechtschreib-Download. PDFs in eigenem Fenster aus dem
  Speicher (`beleg://`), nie entschlüsselt auf der Platte. Auch das QR-Lesen
  aus PDFs (unsichtbares Fenster, gleiche Sandbox) und das Zusammenfassen
  von Fotos laufen nur im Speicher.
* **Kontoauszug**: wird nur im Speicher gelesen; XML mit DOCTYPE/ENTITY
  abgelehnt; ZIP mit Größen- und Anzahlgrenzen; übernommen werden nur
  Vorgänge aus dem zuletzt angezeigten Abgleich (Hauptprozess merkt sich die
  Zuordnung, die Oberfläche kann kein Datum unterschieben).
* **Paket**: Fuses (kein RunAsNode, keine NODE_OPTIONS, kein
  `--inspect`, nur aus `app.asar`). Fern-Debugging wird abgewiesen.
  DevTools aus. Mac: ATS ohne Ausnahmen.
* **Interner Bereich**: Unterschriftsschlüssel und Liste der Computer liegen im
  Tresor (verschlüsselt, gegen Veränderung geschützt); der Prüfschlüssel wird
  aus dem geheimen Teil abgeleitet, nicht aus der Datenbank gelesen; ohne
  Tresor-Schlüssel außerhalb der Datenbank kein Export. Die Datei enthält
  keine E-Mail und keine Anschrift, nur ein pseudonymes Personen-Kürzel.
* **Fachlich**: eigene Abrechnungen sind seit 9.36.3 erlaubt (im Protokoll vermerkt); IBAN-Wechsel
  gegenüber der letzten Zahlung sperrt den QR-Code bis zur dokumentierten
  Prüfung; Bezahltes wird nie gelöscht (Rücknahme mit Grund), Storniertes
  erst auf ausdrücklichen Wunsch (Vermerk im Protokoll).

## Testen
```
npm ci
node node_modules/electron/install.js   # Electron lädt sein Programm nicht mehr selbst; Prüfsumme wird geprüft
npm test                       # QR (gegen PHP + Decoder), Tresor, Fachlogik, Zusatzfunktionen 1.2
xvfb-run -a node test/e2e.test.js     # echte App, Playwright (als root: --no-sandbox ist eingebaut)
xvfb-run -a node test/sperre.test.js  # automatische Sperre (~75 s)
```
Die Tests bauen Export-Dateien mit der echten PHP-Klasse (`test/bauen.php`),
brauchen also PHP mit sodium + openssl.

## Bauen
```
RCODESIGN=/pfad/zu/rcodesign ./bauen.sh
```
Ergebnis in `dist/`: AppImage + .deb, Windows-Installer (NSIS, ohne
Admin-Rechte, Dateizuordnung) auch als ZIP, Windows ohne Installation (ZIP), Mac-ZIPs (x64, arm64; ad hoc signiert),
`SHA256SUMMEN.txt`. Alles unter Linux, ohne Wine. Unsigniert bei
Apple/Microsoft — beim ersten Start warnt das System (siehe Anleitung).
