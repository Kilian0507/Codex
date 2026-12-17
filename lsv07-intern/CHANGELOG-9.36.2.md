# Interner Bereich 9.36.2: „Bezahlt“ zurücknehmen geht wieder

## Fehler
Im Reiter **Kassenwart → Genehmigte Abrechnungen** tat der Knopf
**„Bezahlt ↩“** bei manchen nichts: keine Rückfrage, keine Meldung.

**Ursache:** Die Rückfrage lief über den Dialog des Browsers
(„Bezahlt-Markierung entfernen?“). Diesen Dialog kann der Browser
abschalten — etwa nachdem man bei mehreren Rückfragen hintereinander
„Keine weiteren Dialoge dieser Seite“ angehakt hat, oder in manchen
App-/Startbildschirm-Ansichten am Handy. Dann antwortet der Browser stumm
mit „Abbrechen“, und es passierte nichts.

## Jetzt
* Die Rückfrage steht **im Knopf selbst**: Erster Tipp → der Knopf wird rot
  und zeigt „Zurücknehmen? Nochmal tippen“. Zweiter Tipp (innerhalb von
  4 Sekunden) → ausgeführt. Ohne zweiten Tipp setzt sich der Knopf zurück.
* Genauso bei **„Als bezahlt markieren“** („Bezahlt? Nochmal tippen“).
* Funktioniert unabhängig von Browser-Dialogen, am PC und am Handy.

## Geprüft
* 12 Browser-Prüfungen (PC und Handy mit Touch), mit abgeschalteten
  Browser-Dialogen: ein Tipp löst nichts aus, Zurücksetzen nach 4 s,
  zweimal tippen setzt bzw. entfernt „bezahlt“, keine JS-Fehler.
* Auch als Admin und als Finanzwart geprüft.
* Gegenprobe: alte Rückfrage eingesetzt → die Prüfung wurde rot.
