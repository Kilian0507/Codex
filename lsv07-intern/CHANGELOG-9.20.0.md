# Interner Bereich 9.20.0: DSV-Standard 8 und divers

## DSV8-Ausschreibungen

Im Wettkampf-Editor lassen sich jetzt auch Ausschreibungen im
**DSV-Standard Format 8** einlesen (gültig ab 01.08.2026, Stand
14.03.2026). Format 7 bleibt lesbar, es gilt laut DSV noch bis
31.12.2026.

* Das Feld heisst jetzt **„DSV-Ausschreibung“** und nimmt **.dsv7**,
  **.dsv8** und gepackt **.dsv8z** an.
* **iPhone/iPad:** Bisher waren .dsv8-Dateien dort nicht auswählbar, weil
  das Feld nur bestimmte Endungen zuliess. Der Filter ist weg. Der Server
  prüft jede Datei ohnehin genau.
* Nach dem Lesen steht im Editor, welches Format erkannt wurde
  („DSV-Standard Format 8“).
* Neu in Format 8 und berücksichtigt:
  * **Wettkämpfe für divers** (Geschlecht D),
  * **Kicks** in Bauch- und Rückenlage (nur Schmetterling), z. B.
    „50m Schmetterling Kicks Bauchlage“.
* Was nur Format 8 kennt, ist in einer Format-7-Datei ein Fehler der Zeile
  und wird mit Hinweis übersprungen. Nichts wird geraten.
* Neue Angaben zu Bankverbindung (Kontoinhaber), Lastschrift und Meldegeld
  werden wie bisher **nicht gelesen und nirgends gespeichert**.

## Gepackte Datei (.DSV8z)

Format 8 erlaubt ein ZIP mit genau einer DSV8-Datei. Das geht jetzt auch,
mit strengen Grenzen:

* Im ZIP muss **genau eine** Datei mit der Endung **.dsv8** liegen, ohne
  Ordner und ohne Pfad.
* Darin muss **Format 8** stehen.
* Verschlüsselte ZIPs und unbekannte Packverfahren werden abgelehnt. Erlaubt
  sind nur „gespeichert“ und „Deflate“, die übliche ZIP-Packung.
* Entpackt wird **nur in den Speicher, nie auf die Platte**, und
  **höchstens 1 MB**. Die Grössenangabe im ZIP wird nicht geglaubt:
  gelesen wird mit Obergrenze. Das schützt vor ZIP-Bomben.
* Die hochgeladene Datei wird sofort gelöscht.
* Kann der Server keine ZIPs öffnen, sagt er das: „bitte die .dsv8 entpackt
  hochladen“.

## Divers beim Melden

Entscheid des Vereins (gilt für DSV7 und DSV8):

* **Wettkämpfe „divers“ sind für alle offen.** Das folgt der Regel
  „weiblich für alles ausser männlich, männlich für alles ausser weiblich“.
* **Als divers Hinterlegte lassen sich überall melden.** Bei „nur
  männlich“ oder „nur weiblich“ erscheint ein gelber Hinweis („Divers — der
  Wettkampf ist nur weiblich“), aber keine Sperre.
* **Wertungen:** Auch dort schliessen sich nur männlich und weiblich aus.
  Eine Divers-Wertung ist für alle offen, divers Gemeldete passen in jede
  Wertung (der Jahrgang muss weiter passen).
* Im Listen-Editor ist „divers“ wählbar. Spalten und Vorschau zeigen es an.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Leser: Beispiel der Spezifikation Format 8, Kicks und divers, Format 7 weiter streng, Format 9 und „08“ abgelehnt, Bankdaten nicht in den Daten. ZIP: eine Datei, Store/Deflate, mehrere Dateien, falsche Endung, Pfade (../ und \\), ZIP-Bombe, gefälschte Grössenangabe (mit Messung des Speichers), leer, verschlüsselt, bzip2, kaputt, genau 1 MB und 1 MB + 1 Byte | 36 |
| Server gegen echtes WordPress 6.8.3: DSV8 und DSV8z hochladen, Datei gelöscht, DSV8z mit Format 7, zwei Dateien, ZIP-Bombe, Binärdatei, Übernahme mit divers, Protokoll, keine Bankdaten, Liste mit divers speichern, Melden: divers-Wettkampf, divers überall, M/W weiter getrennt, Wertungen | 20 |
| Browser: Dateifeld ohne Filter, Beschriftung, DSV8 aus dem echten Leser in der Vorschau, Format-Anzeige, .DSV8z wird geschickt, Raster mit divers (Hinweis statt Sperre), Wertungen, Listen-Editor mit divers | 17 |

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **31 von 31 rot**, nach dem Zurücksetzen wieder
grün. Dazu gehören alle ZIP-Grenzen (Anzahl, Endung, Pfad, Verschlüsselung,
Verfahren, Lese-Grenze, Grösse nach dem Lesen), die Format-Regeln und die
divers-Regeln in Server und Browser. Einzig die Vorab-Prüfung der
Grössenangabe im ZIP ist nicht einzeln prüfbar. Sie ist eine zusätzliche
Sicherung, denn die Lese-Grenze dahinter greift ohnehin.

Bisherige Prüfungen grün: DSV7-Leser 51, DSV7 Server 33 + Browser 31,
Meldung 44 + 50 (Hinweistext an „DSV7 oder DSV8“ angepasst), Abschnitte
14 + 17, „Wir starten“ 16 + 29, Oberfläche 210, Meldungstexte 79.
