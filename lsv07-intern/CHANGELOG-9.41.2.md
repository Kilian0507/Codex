# Interner Bereich 9.41.2: Triathlon-Gruppen beim manuellen Training

## Behoben
* Unter Abrechnung → „Training manuell hinzufügen“ fehlten Triathlon-Gruppen.
* Ursache: Die Auswahl zeigte nur Gruppen mit „aktiv = 1“. Triathlon und
  Fitness selbst werten dieses Feld bei Gruppen nirgends aus. Gruppen, die
  unter Triathlon → Gruppen ganz normal zu sehen sind, konnten deshalb in der
  Auswahl fehlen.
* Jetzt stehen in der Auswahl **alle Gruppen**, genau wie unter Triathlon bzw.
  Fitness → Gruppen.
* Kommt ein Gruppenname doppelt vor, erscheint er nur einmal.

## Geprüft
* Servertest Fitness/Triathlon: 30/30. Darin neu: Eine Triathlon-Gruppe mit
  „aktiv = 0“ ist wählbar, und es gibt keine doppelten Einträge.
* Server gesamt: 142/142.
* Browser: 12/12, Gesamtprüfung 67/67.
* Gegenproben: 2/2 rot.
