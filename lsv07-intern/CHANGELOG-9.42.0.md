# Interner Bereich 9.42.0: Download-Knöpfe des Meldungs-Empfängers

## Admin: welche Knöpfe der Meldungs-Empfänger sieht
* Unter **Admin → Mails → Meldungs-Export** gibt es den neuen Abschnitt
  **„Download-Knöpfe des Meldungs-Empfängers“**. Er hat je Format ein Häkchen:
  PDF, Excel, CSV, DSV7, DSV8z, DSV Form 101, DSV Form 102, Lenex,
  Excel EasyClub.
* Ohne Häkchen fehlt der Knopf beim Empfänger ganz. Der Server sperrt das
  Format zusätzlich.
* Der Admin sieht immer alle Knöpfe.
* Standard: alle Knöpfe an. Bestehende Einstellungen bleiben erhalten.

## Export-Fenster ohne Beschreibungen
* Im Export-Fenster der Meldung stehen nur noch die Knöpfe nebeneinander.
* Entfallen sind:
  * die Texte zu den Formaten,
  * die Erklärung zu „Freigeben & Mail“,
  * der Satz „Die Meldung ist gesperrt …“,
  * der Hinweis für Trainer, wer die übrigen Dateien erstellt.
* Geblieben sind:
  * der Freigabe-Stand,
  * ein kurzer Grund unter den Knöpfen, wenn ein Knopf gesperrt ist,
  * die Diagnose zur DSV-Ausschreibung.

## Meldungs-Empfänger: auch PDF, Excel und CSV
* In der Ansicht **Freigaben** kann der Empfänger jetzt auch PDF, Excel und
  CSV erstellen. Das geht für eine Mannschaft oder für **alle freigegebenen
  Mannschaften**.
* Die Listen entstehen aus den gespeicherten, freigegebenen Meldungen.
  Spalten: Nr., (Mannschaft), Schwimmer/in, Jahrgang, Abschnitt,
  WettkampfNr., Strecke, Meldezeit. Die Meldezeit steht im DSV-Format.
* Die Spalte **Mannschaft** gibt es nur bei „alle Mannschaften“.
* Staffeln stehen mit der Aufstellung in der Liste.
* „Attest bis“ steht nicht in diesen Listen. Gesundheitsdaten gehen nicht an
  den Empfänger.
* Für Trainer bleibt alles wie bisher: PDF aus der Meldetabelle und
  Freigeben.

## Geprüft
* Server gesamt: 154/154. Darin neu:
  * Empfänger-CSV, -Excel und -PDF-Tabelle,
  * CSV „alle“ mit Spalte Mannschaft,
  * Trainer bekommt PDF/Excel/CSV nicht über den Server,
  * Knopf-Einstellung (versteckt, Server-Sperre, Admin sieht alles,
    unbekannte Formate, Speichern ohne Feld).
* Browser: 72/72. Darin neu:
  * Fenster ohne Beschreibungen,
  * Empfänger-PDF und -CSV für alle Mannschaften,
  * Häkchen im Admin.
* Gegenproben: 6/6 rot.
