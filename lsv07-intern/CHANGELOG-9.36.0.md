# Interner Bereich 9.36.0: Export für die Kassen-App

Neu im Kassenwart-Reiter: **Kassen-App**. Von hier gehen die genehmigten,
noch nicht bezahlten Abrechnungen als verschlüsselte Datei
(`.lsv07kasse`) an die neue Desktop-App **LSV07 Kasse** (Windows, Mac,
Linux; eigener Ordner `lsv07-kasse/`). Die Datei schickt der Kassenwart
selbst per E-Mail an die Finanzabteilung; dort öffnet ein Doppelklick sie
in der App.

## Wer darf
* Wer „bezahlt“ setzen darf: das Kassenrecht **„Als bezahlt markieren“**
  oder die Finanzwart-Rolle (wie beim Knopf „bezahlt“).
* Nur Kassen-**Leserecht** reicht nicht.
* In der **Support-Ansicht** ist der Reiter gesperrt.

## Einrichtung (einmalig)
1. **Prüfschlüssel des Vereins**: steht im Reiter, mit Fingerabdruck. Er
   wird in der App bei der Einrichtung eingefügt. Daran erkennt die App,
   dass eine Datei wirklich vom Verein kommt.
2. **Computer mit der Kassen-App**: Die App zeigt bei der Einrichtung ihren
   App-Schlüssel (`KASSE1:…`). Ihn hier mit einem Namen hinterlegen. Bis
   zu 10 Computer; jeder Export ist für alle hinterlegten lesbar. Entfernte
   Computer können neue Exporte nicht mehr öffnen.

## Export
* Enthält alle Abrechnungen mit Status **genehmigt**, **nicht bezahlt**,
  **nicht archiviert** — Quartals- und Sonderabrechnungen.
* **Nie die eigene** Abrechnung (Vier-Augen-Prinzip). Der Reiter sagt,
  wie viele eigene nicht dabei sind.
* Je Abrechnung: Empfänger, IBAN, BIC, Betrag (festgeschrieben), die
  Positionen (Training, Vorbereitung, Wettkämpfe, Fahrtkosten,
  Sonderstunden), Daten der Einreichung/Genehmigung, Kommentar. Keine
  internen Konto-Nummern.
* Der Export **ändert nichts**: „bezahlt“ wird wie bisher im Reiter
  „Genehmigte Abrechnungen“ angetippt.
* Protokoll: Hinterlegen/Entfernen von Computern und jeder Export (Anzahl,
  Summe, Vorgänge, Empfänger-Computer; keine IBAN).

## Sicherheit
* **Verschlüsselt** für genau die hinterlegten Computer (X25519 + HKDF,
  Inhalt AES-256-GCM). Wer die Mail abfängt, kann nichts lesen.
* **Unterschrieben** (Ed25519). Die App öffnet nur Dateien mit der
  Unterschrift des Vereins — eine untergeschobene Datei mit fremden IBANs
  wird abgewiesen, auch wenn jemand den (öffentlichen) App-Schlüssel kennt.
* Der geheime Unterschriftsschlüssel liegt nur **im Tresor verschlüsselt**
  (gebunden an seinen Zweck); nach einem Tresor-Schlüsselwechsel wird er
  automatisch neu eingepackt.
* Benötigt PHP **sodium** und **openssl** (bei üblichen Hostern vorhanden);
  fehlt etwas, sagt der Reiter es.

## Geprüft
* Server: 42 Prüfungen (Rechte, Vier-Augen, nur genehmigt/offen,
  Verschlüsselung für mehrere Computer, entfernter Computer, Protokoll,
  Support-Sperre, Schlüssel nur verschlüsselt gespeichert).
* Browser: 15 Prüfungen (Reiter, Hinterlegen/Entfernen, Download,
  Maskierung, Handybreite).
* Gegenstück in der App (Node/Electron) öffnet die PHP-Dateien; 17
  Kreuzprüfungen des Formats.
* Gegenproben: 8 Regeln absichtlich gebrochen — jede Prüfung wurde rot.
