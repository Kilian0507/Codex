# Interner Bereich 9.46.0: Staffeln für EasyClub, feste Staffel-Nummern

## Excel EasyClub: Staffelzeile wie EasyClub sie erwartet
* **Nachname** = „Mannschaft“, **Vorname** = die Nummer der Staffel:

```
Mannschaft  1     X  0  J  25  00:00:00,00  0
Mannschaft  2     X  0  J  25  00:00:00,00  0
```

* Die übrigen Spalten bleiben gleich:
  * Geburtstag leer,
  * Geschlecht M, W oder X,
  * DSV-Id 0,
  * Merker Staffel J,
  * Wk-Nummer,
  * Meldezeit im DSV-Format,
  * Jahrgang (0 = offen).

## Staffel-Nummern vergibt das System, und sie bleiben fest
* Beim **Speichern der Meldung** bekommt jede neue Staffel die **kleinste
  Nummer, die im selben Wettkampf noch frei ist**, über alle Mannschaften.
  * Hat eine andere Mannschaft schon Nummer 1, geht es bei 2 weiter.
  * Hat sie 1 und 2, geht es bei 3 weiter.
* Einmal vergeben, **bleibt die Nummer**. Meldet später eine weitere
  Mannschaft eine Staffel, bekommt diese die nächste freie Nummer. Die
  Nummern der anderen ändern sich nicht. Bisher wurde nach der Reihenfolge
  der Mannschaften neu gezählt, und eine schon gemeldete „1. Mannschaft“
  konnte zur „2.“ werden.
* Meldet eine Mannschaft eine Staffel weniger, behalten die übrigen Staffeln
  ihre Nummer.
* Die **Meldetabelle** zeigt die Nummer. Eine neue Staffel zeigt schon vor
  dem Speichern die Nummer, die sie bekommen wird.
* Dieselbe Nummer steht in allen Dateien: DSV7/DSV8z, Lenex, Form 102, PDF,
  Excel, CSV und Excel EasyClub. Das gilt für eine Mannschaft genauso wie
  für alle Mannschaften.
* Bereits gespeicherte Staffeln bekommen beim ersten Öffnen oder Export
  einmalig eine Nummer (Reihenfolge der Mannschaften) und behalten sie dann.
* In anderen Wettkämpfen beginnt die Zählung wieder bei 1.

## Geprüft
* Server: 173/173. Darin neu:
  * EasyClub-Staffelzeile „Mannschaft“/Nummer,
  * feste Nummern (Delfine 1, Haie 2 und 3),
  * spät gemeldete Mannschaft bekommt 4, die anderen bleiben,
  * zweite Staffel 5,
  * eine weniger, Nummer bleibt.
* Browser: 76/76.
* Gegenproben: 3/3 rot.
