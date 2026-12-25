# Interner Bereich 9.38.1: DSV-Ausschreibung bleibt gespeichert, Mail-Diagnose, Meldezeit 0

## DSV-Ausschreibung wird erkannt und gespeichert
**Fehler bis 9.38.0:** Wer die DSV-Datei bei einem Wettkampf mit vorhandener
Wettkampfliste eingelesen hat, ließ das Häkchen „Wettkampfliste übernehmen“
aus (so ist es voreingestellt). Dann wurde beim Speichern **gar nichts**
gemerkt, auch nicht Bahnlänge, Zeitmessung und Abschnitte. Der Export meldete
deshalb „Ausschreibung nicht eingelesen“, obwohl die Daten da waren.

Jetzt gilt:
* Die **DSV-Datei wird beim Wettkampf gespeichert**, immer, auch ohne die
  Wettkampfliste zu ersetzen.
* **Wettkampf bearbeiten** zeigt: „Gespeichert: Dateiname (Format) · Datum“.
  Daneben stehen **„Erneut einlesen“** (ohne Hochladen) und **„Herunterladen“**.
* **Ältere Wettkampflisten** (vor 9.37) werden ergänzt. Stimmen Nummer,
  Abschnitt und Strecke mit der Ausschreibung überein, wird die genaue DSV-Art
  nachgetragen. Von Hand geänderte Wettkämpfe bleiben unangetastet, es wird
  nichts geraten.
* Fehlen die Eckdaten, liegt aber die Datei vor, ergänzt der Export sie
  selbst.
* **Einmal nötig:** Bei Wettkämpfen, die vor diesem Update eingelesen wurden,
  die DSV-Datei **ein letztes Mal** einlesen und speichern. Danach liegt sie
  beim Wettkampf.
* **Datenschutz:** Herunterladen und erneut einlesen kann nur, wer den
  Wettkampf bearbeiten darf. Wird der Wettkampf gelöscht, wird die Datei
  mitgelöscht. Die Datei steht in der Datenauskunft und wird bei der Löschung
  einer Person anonymisiert (wie die Wettkampflisten).

## Ohne Meldezeit und ohne Bestzeit: 0
* DSV7/DSV8: `00:00:00,00`
* Lenex: `00:00:00.00`
* DSV Form 102 und PDF: `00:00:00,00`

Der Referenz-Leser des DSV-Formats liest das fehlerfrei als Zeit 0.

## „Mail an …“
* Gründe stehen **vorher** im Export-Fenster, der Knopf ist dann
  ausgegraut: kein Empfänger hinterlegt, oder **alle Mails abgeschaltet**
  (Admin → Konfiguration → „Alle Mails komplett deaktivieren“).
* Scheitert der Versand am Server, sieht der **Admin den genauen Grund**,
  z. B. „Could not instantiate mail function“ oder einen SMTP-Fehler, mit
  dem Hinweis auf Admin → Mails → „Testmail“. Andere sehen nur, dass es am
  Mailversand liegt. Der Fehler wird im Protokoll festgehalten.
* Kommt auch die Testmail nicht an, verschickt der Webserver selbst keine
  Mails. Dann braucht WordPress einen Mailversand, z. B. ein SMTP-Plugin mit
  dem Postfach des Vereins.

## Geprüft
* Server-Prüfung: 92/92.
* DSV7/DSV8z: 0 Befunde. Lenex ist schemagültig, auch für „alle Mannschaften“.
* Browser-Prüfung: 39/39, darunter genau der gemeldete Ablauf: Datei
  einlesen, Liste nicht übernehmen, Speichern → gespeichert.
* Gegenproben: 10/10 rot.
