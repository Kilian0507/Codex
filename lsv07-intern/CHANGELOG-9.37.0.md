# Interner Bereich 9.37.0: Meldungen exportieren

In der Meldung (Schwimmen → Wettkämpfe → Meldungen → Meldung öffnen) gibt es
jetzt **einen** Knopf **„Exportieren“**. Er öffnet ein Fenster mit:

| Knopf | Ergebnis |
|---|---|
| **PDF** | Meldeliste zum Ausdrucken (wie bisher) |
| **Excel** | Tabelle .xlsx (wie bisher) |
| **CSV** | Tabelle mit Semikolon, UTF-8 (öffnet in Excel mit Umlauten) |
| **DSV7** | Vereinsmeldeliste nach DSV-Standard Format 7 (`…-Me.DSV7`) |
| **DSV8z** | Vereinsmeldeliste nach DSV-Standard Format 8, gepackt (`…-Me.DSV8z`) |
| **DSV Form 101** | Meldebogen — das Word-Original des DSV (Stand 06.08.2025), ausgefüllt |
| **DSV Form 102** | Meldeliste — Word-Original, ausgefüllt; wächst um so viele Zeilen wie nötig |
| **Lenex** | Lenex 3.0 (`.lxf`) für Meldeprogramme |
| **Mail an [Name]** | Hinweis mit Link in den internen Bereich — **ohne Anhänge** |

Exportiert wird immer **diese Mannschaft** (die geöffnete Meldung) und immer
der **gespeicherte** Stand. Ist etwas ungespeichert, fragt das Programm und
speichert zuerst.

## Was nicht geht, steht da — mit Grund
Formate, für die Angaben fehlen, sind **ausgegraut**, darunter steht, was fehlt.
Es wird nichts geraten:

* **DSV7, DSV8z und Lenex** gibt es nur, wenn die **DSV-Ausschreibung**
  eingelesen ist (Wettkampf bearbeiten → DSV-Datei). Daraus kommen Bahnlänge,
  Zeitmessung, Datum und Beginn jedes Abschnitts und die genaue Art jedes
  Wettkampfs (Strecke, Technik, Ausübung, Geschlecht, Vorlauf/Entscheidung).
  **Wichtig:** Bei Wettkämpfen, deren Ausschreibung vor 9.37.0 eingelesen wurde,
  die DSV-Datei einmal **neu einlesen** — vorher wurden diese Angaben nicht
  aufbewahrt.
* Je Schwimmer braucht die DSV-Datei **Geschlecht** und **Jahrgang**, Lenex
  zusätzlich das **Geburtsdatum** (Lenex verlangt es). Fehlt etwas, nennt das
  Fenster die Namen.
* **Ohne DSV-ID** wird nach Norm „0“ gemeldet; das Fenster weist darauf hin.
* **Staffeln:** Die Wertungsklasse muss eindeutig sein (keine oder genau eine
  Jahrgangswertung). Bei mehreren Klassen in einem Wettkampf wird nicht
  geraten — die DSV-Datei ist dann gesperrt, die Formulare gehen.
* Lenex 3.0 kennt beim Schwimmer nur männlich/weiblich.
* Format 7 gilt laut DSV bis 31.12.2026; ab 2027 weist das Fenster darauf hin.

## Admin → Benachrichtigungen → „Meldungs-Export“
Neu einzutragen (stehen in jeder Datei und auf den Formularen):
Vereinsname, **Vereins-ID** (Vereinskennzahl des DSV, 4 Ziffern),
**Landesschwimmverband** (Kennzahl 1–18), **LSV-Kennziffer** (für Form
101/102), Nation, **Ansprechperson** (Name, E-Mail; Telefon, Mobil, Anschrift
freiwillig) und für „Mail an …“ **Name und E-Mail** des Empfängers.

## Normgerecht
* DSV7/DSV8: UTF-8 ohne BOM, CRLF, jedes Feld mit „;“ abgeschlossen,
  Elemente in der Reihenfolge der Norm, Dateiname
  `JJJJ-MM-TT-Ort-Verein-Me.DSV7` (Datum des letzten Abschnitts, Ort 8,
  Verein 16 Zeichen), `.DSV8z` = ZIP mit genau einer `.DSV8`. Nur die
  gemeldeten Wettkämpfe und ihre Abschnitte; Semikolons in Texten werden
  ersetzt.
* Geprüft mit einer unabhängigen Bibliothek, die DSV7/DSV8 nach der Norm liest
  (`@schroeer-haren/dsv`): 0 Befunde, Zeile für Zeile gleich mit deren
  Schreibweise, gleicher Dateiname.
* Lenex: gegen das Lenex-3.0-Schema geprüft (Pflichtattribute, Wertelisten).

## Datenschutz
* Keine Datei wird auf dem Server abgelegt; Zwischendateien (ZIP/Word) werden
  sofort gelöscht.
* In keiner Datei steht das **Attest-Datum**.
* „Mail an …“ verschickt **keine** Meldedaten und keine Anhänge, nur einen
  Link (nur auf die eigene Seite); zum Öffnen ist eine Anmeldung nötig.
* Jeder Export und jede Mail steht im Protokoll (Format, Anzahl Starts —
  keine Namen).
* Recht „Meldeliste exportieren“ (bisher „… als Excel exportieren“) gilt für
  alle Formate; dazu muss man die Mannschaft sehen dürfen.

## Geprüft
* Server: 46 Prüfungen (Rechte, Einstellungen, jede Datei, Lücken, Mail).
* Referenz-Bibliotheken: DSV7, DSV8z, Lenex (11 Prüfungen).
* Browser: 23 Prüfungen (Popup, alle Downloads, Speichern vor Export,
  ausgegraute Formate, Handy, Admin-Karte, Link aus der Mail).
* Word-Formulare in LibreOffice geöffnet und angesehen.
* Gegenproben: 8 Regeln einzeln gebrochen — jede Prüfung wurde rot.
