# Interner Bereich 9.40.3: Staffeln nach DSV-Standard

## Meldetabelle: Staffeln
* Neben der Anzahl der Staffeln steht **je Mannschaft** eine Zeile
  („1. Mannschaft“, „2. Mannschaft“ …) mit:
  * **Meldezeit** der Staffel. Kurz eingetippt (z. B. `2:10,5`) wird sie
    zu `00:02:10,50`.
  * Knopf **„Aufstellung x/n“**. Das Fenster hat eine Auswahl je Position
    (Startreihenfolge). Angeboten werden nur Schwimmer der eigenen
    Mannschaft, bei Männer- oder Frauenstaffeln nur das passende Geschlecht.
* Die Aufstellung ist **freiwillig**. Positionen können offen bleiben.
* Abgelehnt werden beim Speichern:
  * derselbe Schwimmer zweimal in einer Staffel,
  * Schwimmer einer anderen Mannschaft,
  * eine Schwimmerin in einer Männerstaffel bzw. ein Schwimmer in einer
    Frauenstaffel,
  * mehr Schwimmer als die Staffel hat (4 bei 4×50),
  * Schwimmer ohne Geschlecht.

## Dateien (Meldung und Freigaben)
* **DSV7/DSV8 Vereinsmeldeliste:**
  * `STARTST` hat die Staffel-Meldezeit.
  * Je besetzter Position folgt `STAFFELPERSON` (Staffel, Wettkampf, Person,
    Position).
  * Wer nur in einer Staffel schwimmt, steht als `PNMELDUNG` ohne
    Einzelstart in der Liste.
* **Lenex:**
  * Die Staffel-Meldung hat die Meldezeit.
  * Die Aufstellung steht in `RELAYPOSITIONS`/`RELAYPOSITION` (Position und
    Athlet).
  * Wer nur in einer Staffel schwimmt, steht als Athlet ohne Einzelmeldung in
    der Datei.
* **Form 102, PDF:** Die Staffelzeile hat die Nachnamen der Aufstellung, z. B.
  „1. Mannschaft (Müller, Groß, Schmidt, Staffel)“, und die Meldezeit.
* **CSV, Excel:** Die Staffelzeile hat die Meldezeit im DSV-Format.
* Ohne Meldezeit steht weiterhin `00:00:00,00` in der Datei.

## Geprüft
* Server gesamt: 142/142, mit diesen Staffel-Fällen:
  * Meldezeit und Aufstellung werden gespeichert.
  * Die vier Fehlerfälle werden abgelehnt.
  * Eine Person, die nur in der Staffel schwimmt, steht in der Liste.
  * DSV7 hat `STAFFELPERSON`, Lenex hat `RELAYPOSITION`.
  * Form 102 hat Namen und Zeit.
* Prüfwerkzeuge (DSV-Referenzbibliothek, Lenex-Schema): 11/11. Die Dateien
  werden ohne Fehler gelesen und Zeile für Zeile gleich wieder geschrieben.
* Browser: 67/67, darin neu Zeitfeld, Aufstellungsfenster (doppelt
  abgelehnt), Übernehmen und Speichern.
* Gegenproben: 7/7 rot.
