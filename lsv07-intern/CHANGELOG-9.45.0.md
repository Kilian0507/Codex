# Interner Bereich 9.45.0: Badeuhr standardmäßig aus, Mannschaften beim Export abwählen

## Trainingsplan: Badeuhr nicht mehr standardmäßig an
* Bei **neuen Sessions** ist der Haken „Badeuhr“ unter „Im Vollbild
  anzeigen“ nicht gesetzt. Im Vollbild erscheint die Badeuhr nur, wenn er
  gesetzt ist.
* **Bestehende Pläne bleiben, wie sie sind:** Sessions, die bisher eine
  Badeuhr hatten, behalten sie. Abgeschaltete bleiben aus.
* Unter der Session steht „Im Vollbild: Badeuhr“, wenn sie an ist.
* Bei Plänen, die nur aus einer PDF bestehen, ist der Knopf „Badeuhr“ im
  Vollbild weiterhin da. Die Uhr erscheint aber erst nach dem Tippen darauf.
  Das Gerät merkt sich die Einstellung.

## Meldungen: Mannschaften aus „Alle freigegebenen Mannschaften“ abwählen
* Im Export-Fenster steht bei **„Alle freigegebenen Mannschaften“** jede
  freigegebene Mannschaft mit einem **Häkchen**.
* Häkchen weg heißt: Die Mannschaft ist **nicht im Export**, z. B. weil sie
  schon erledigt ist. Darunter steht „Nicht im Export: …“, und Anzahl und
  Liste oben passen sich an.
* Das gilt für alle Dateien: DSV7/DSV8z, Lenex, DSV Form 101/102, PDF, Excel,
  CSV und Excel EasyClub.
* Die **Staffel-Nummern bleiben**, wie sie sind. Ist die 1. Mannschaft schon
  erledigt, beginnt der Rest mit der 2. Mannschaft. Es wird also nichts
  doppelt vergeben.
* Die Auswahl gilt, solange das Fenster offen ist. Beim nächsten Öffnen sind
  wieder alle angehakt, damit nicht unbemerkt eine Mannschaft fehlt.
* Sind alle abgewählt, gibt es keinen Export.
* Bei „Diese Mannschaft“ hat das Abwählen keine Wirkung.
* Im Protokoll steht, welche Mannschaften nicht im Export waren.

## Geprüft
* Server: 170/170. Darin neu:
  * Liste mit Häkchen-Stand,
  * Export ohne abgewählte Mannschaft mit gleichbleibenden Staffel-Nummern,
  * alle abgewählt bedeutet kein Export,
  * „Diese Mannschaft“ unberührt.
* Badeuhr: 5/5 (alte Sessions an bzw. aus wie vorher, neue aus, mit Haken
  an).
* Browser: 76/76. Darin neu: Häkchen im Export-Fenster, abwählen, CSV ohne
  die Mannschaft.
* Browser Badeuhr: neue Session nicht angehakt.
* Gegenproben: 4/4 rot.
