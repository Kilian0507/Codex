# Interner Bereich 9.25.0: Umschalter „Training | Wettkampf“ im Mannschaftsbuch

Unter **Mannschaftsbuch → Anwesenheit** steht oben wieder der Umschalter
**„Training | Wettkampf“**.

* **Training:** wie bisher, mit Trainer-Kachel und Anwesenheit des
  Trainingstags.
* **Wettkampf:** An ihrer Stelle steht die Wettkampf-Anwesenheit der
  Mannschaft am gewählten Tag: Trainer mit Abschnitten, Schwimmer mit
  anwesend / abwesend / entschuldigt. Gespeichert wird bei jedem Tipp.
  Hat die Mannschaft an dem Tag zwei Wettkämpfe, stehen oben zwei Knöpfe
  zum Wählen.
* **Vorgewählt:** Hat die Mannschaft am gewählten Tag einen Wettkampf,
  steht der Umschalter schon auf „Wettkampf“. Sonst auf „Training“. Das
  gilt bei jedem neuen Tag und jeder neuen Mannschaft.
* **Kein Wettkampf an dem Tag:** „Wettkampf“ zeigt einen Hinweis, wo
  Wettkämpfe und ihre Mannschaften eingetragen werden (Schwimmen →
  Wettkämpfe).
* **Das Training bleibt unverändert.** Training und Wettkampf sind zwei
  getrennte Listen. Umschalten speichert nichts und legt nichts an. Die
  Wettkampf-Session entsteht wie bisher erst mit dem ersten Eintrag.
* Dokumentation, Vermerke und Aufgaben des Tages bleiben in beiden
  Ansichten stehen.
* Der Umschalter erscheint nur mit dem Recht für Wettkämpfe bzw.
  Anwesenheit, wie bisher die Wettkampf-Kachel.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Browser: Umschalter in der Anwesenheit, Training ohne Wettkampf, Umschalten mit Hinweis, Doku/Vermerke/Aufgaben bleiben, Umschalten legt nichts an und ändert nichts, Wettkampftag vorgewählt, Liste statt Trainingskacheln, hin und zurück ohne Neuladen, neuer Tag zurück auf Training, alte Liste geleert, Handy | 19 |
| Vorlage mit sechs Rechte-Kombinationen (neue Reihenfolge, Umschalter, Hinweis, kein Umschalter ohne Recht) | 30 |
| Mannschaftsbuch wie bisher (Wettkampftag, zwei schnelle Tipps, zwei Wettkämpfe, Tag lädt nicht) | 39 |

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **13 von 13 rot**, nach dem Zurücksetzen wieder
grün.

Bisherige Prüfungen grün: Oberfläche 210, Abzeichen/PDF/Uhr 52 + 101,
Trainingsplan-Werkzeuge.
