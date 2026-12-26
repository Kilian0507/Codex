# Interner Bereich 9.40.1: EasyClub ohne „Vor- und Nachname“, Zeiten überall im DSV-Format, Personen zusammenführen

## Excel EasyClub: neue Spaltennummern
„Vor- und Nachname“ fällt weg, eine AK gibt es nicht. In EasyClub eintragen:

| EasyClub-Feld | Spalte |
|---|---|
| Nachname | **1** |
| Vorname | **2** |
| Vor- und Nachname | **0** |
| Geburtstag | **3** |
| Jahrgang | **4** |
| Geschlecht | **5** |
| DSV-Id | **6** |
| Merker Staffel | **7** |
| Startrecht | **0** |
| Wk-Nummer | **8** |
| Meldezeit | **9** |

## Alle Meldezeiten im DSV-Format `HH:MM:SS,hh`
* **Gespeichert** wird jede Meldezeit jetzt als `00:01:32,40`.
* In der **Meldetabelle** stehen die Zeiten so. Kurz tippen geht weiter
  (`1:32,4` oder `32,1`), beim Verlassen des Feldes wird daraus
  `00:01:32,40` bzw. `00:00:32,10`.
* Auch die vorgeschlagene **Bestzeit**, die Pflichtzeiten in der
  DSV-Vorschau, die Vorschau beim Hochladen und die Zeiten in den
  Wettkampf-Übersichten stehen im DSV-Format.
* Dateien: wie seit 9.38.2 (DSV, Form 102, PDF, Excel, CSV, EasyClub). Lenex
  schreibt nach Norm einen Punkt: `00:01:32.40`.
* Bereits gespeicherte alte Zeiten werden in der Anzeige umgerechnet und beim
  nächsten Speichern im neuen Format abgelegt.
* Nicht geändert: die Anzeige im Bereich **Bestzeiten** selbst.

## „Freigeben & Mail an …“-Knopf passt sich an
Der Knopf wird so breit wie sein Text. Bei wenig Platz bricht der Text um,
statt abgeschnitten zu werden.

## Personen zusammenführen (Admin → Personen → „Doppelte zusammenführen“)
Die Zusammenführung gibt es seit 9.22, 30 Tage lang rückgängig zu machen. Neu
ist die strengere Regel. Zusammenführen geht nur noch, wenn
* **Vorname und Nachname exakt gleich** sind (Leerzeichen am Rand zählen
  nicht, Groß-/Kleinschreibung schon),
* das **Geburtsdatum gleich** ist **oder genau einen Tag abweicht**. Das
  deckt den bekannten Fehler ab, bei dem das Duplikat einen Tag früher
  steht.

Das heißt im Einzelnen:
* Ohne Geburtsdatum, bei vertauschtem Vor-/Nachnamen, mehr als einem Tag
  Abstand oder nur gleicher DSV-ID/E-Mail gibt es keinen Vorschlag, und der
  Server lehnt ab.
* Bei einem Tag Abweichung zeigt die Vorschau beide Daten zur Wahl.
  Vorgeschlagen ist das **spätere**, weil das frühere meist der Fehler ist.
  Ein drittes Datum ist nicht möglich.
* Der Name bleibt beim Zusammenführen, wie er ist.
* Zusammenführen darf weiterhin nur der Admin.

## Geprüft
* Server: 130/130. Zusammenführung: 17/17.
* Browser: 61/61, darunter Zeiteingabe, Knopfbreite bei 720 px, Trainer- und
  Empfänger-Sicht.
* DSV7/DSV8z: 0 Befunde. Lenex ist schemagültig.
* Gegenproben: 4/4 rot.
