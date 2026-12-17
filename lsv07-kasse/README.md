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
| `src/berichte.js` | Druckseiten (Blatt, Jahresübersicht, Notfallblatt), CSV |
| `ui/` | Oberfläche (ohne Framework, strenge CSP) |

Keine Laufzeit-Abhängigkeiten außer Electron; Krypto nur aus Node/BoringSSL.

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
  Speicher (`beleg://`), nie entschlüsselt auf der Platte.
* **Paket**: Fuses (kein RunAsNode, keine NODE_OPTIONS, kein
  `--inspect`, nur aus `app.asar`). Fern-Debugging wird abgewiesen.
  DevTools aus. Mac: ATS ohne Ausnahmen.
* **Fachlich**: Vier-Augen (eigene Abrechnung nie im Export); IBAN-Wechsel
  gegenüber der letzten Zahlung sperrt den QR-Code bis zur dokumentierten
  Prüfung; nichts wird gelöscht (Storno/Rücknahme mit Grund, Protokoll).

## Testen
```
npm ci
npm test                       # QR (gegen PHP + Decoder), Tresor, Fachlogik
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
Admin-Rechte, Dateizuordnung), Mac-ZIPs (x64, arm64; ad hoc signiert),
`SHA256SUMMEN.txt`. Alles unter Linux, ohne Wine. Unsigniert bei
Apple/Microsoft — beim ersten Start warnt das System (siehe Anleitung).
