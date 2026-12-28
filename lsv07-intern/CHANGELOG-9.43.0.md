# Interner Bereich 9.43.0: Staffeln in Excel EasyClub, Nummern über alle Mannschaften

## Staffeln in „Excel EasyClub“
* Die Datei enthält jetzt auch die **Staffeln**, so wie es die EasyClub-Hilfe
  verlangt: das Wort „Mannschaft“ im Namen und Merker Staffel = **J**.
* Eine Staffelzeile sieht so aus:

| Spalte | Inhalt | Beispiel |
|---|---|---|
| 1 Nachname | Mannschaft | 2. Mannschaft |
| 2 Vorname | Verein (Admin → Meldungs-Export) | LSV 07 … |
| 3 Geburtstag | leer | |
| 4 Geschlecht | M, W oder X (mixed) | X |
| 5 DSV-Id | 0 | 0 |
| 6 Merker Staffel | J | J |
| 7 Wk-Nummer | Wettkampf | 4 |
| 8 Meldezeit | DSV-Format | 00:02:10,50 |
| 9 Jahrgang | Staffeljahrgang, 0 = offen | 0 |

* **Neue Spalte 9 „Jahrgang“.** EasyClub braucht den Jahrgang für Staffeln.
  Die Spalte steht hinten, damit die Spalten 1–8 gleich bleiben. Bei
  Schwimmern steht dort das Geburtsjahr.
* Hat eine Staffel in der Ausschreibung einen Jahrgangsbereich (z. B.
  2010–2013), geht sie als Jahrgang 0 (offen) in die Datei. EasyClub kennt
  keinen Bereich. Das Export-Fenster weist darauf hin.
* Die frühere Sperre „Die Meldung hat nur Staffeln“ entfällt.

**In EasyClub zusätzlich einstellen:** Jahrgang = **9**. Alles andere bleibt:
* Nachname 1, Vorname 2, Geburtstag 3, Geschlecht 4, DSV-Id 5, Merker
  Staffel 6, Wk-Nummer 7, Meldezeit 8,
* Tabellenname „Meldung“, Daten ab Zeile 2.

## Staffel-Nummern über alle Mannschaften
* Pro Wettkampf gibt es nur noch **eine „1. Mannschaft“**. Melden mehrere
  Mannschaften des Vereins eine Staffel im selben Wettkampf, wird
  weitergezählt: 1., 2., 3. Mannschaft …
* Die Reihenfolge entspricht der Reihenfolge der Mannschaften in der Liste,
  innerhalb einer Mannschaft der Reihenfolge in der Meldung.
* Das gilt in allen Dateien, für eine Mannschaft genauso wie für alle
  Mannschaften: DSV7/DSV8z, Lenex, DSV Form 102, PDF, Excel, CSV und Excel
  EasyClub.
* Auch die **Meldetabelle** zeigt die geltende Nummer. Bei der zweiten
  Mannschaft steht also z. B. „2.“ statt „1.“.
* In anderen Wettkämpfen beginnt die Zählung jeweils wieder bei 1.

## Geprüft
* Server gesamt: 166/166. Darin neu:
  * EasyClub-Staffelzeile,
  * Datei einer Mannschaft mit „2.“/„3. Mannschaft“,
  * Startnummer in der Meldetabelle,
  * EasyClub für alle Mannschaften mit 1., 2., 3. Mannschaft.
* Browser: 73/73. Darin neu: Die Meldetabelle der zweiten Mannschaft zählt
  weiter.
* Gegenproben: 4/4 rot.
* Mit EasyClub selbst konnte nicht getestet werden.
