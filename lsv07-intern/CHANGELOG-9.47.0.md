# Interner Bereich 9.47.0: Startseite: richtiger Abrechnungsbetrag, Kacheln führen weiter

## Abrechnungskachel zeigt den Betrag der Abrechnung
* Die Kachel nimmt den Betrag jetzt aus **derselben Rechnung wie die Seite
  „Meine Abrechnung"**. Darin stecken:
  * Trainingsstunden × Stundensatz,
  * Vorbereitung (+15 Min. je markiertem Training),
  * Wettkampf-Pauschalen,
  * Kilometer.
* Für eine eingereichte oder genehmigte Abrechnung gilt der
  **festgeschriebene Betrag**, wie in der Abrechnung selbst.
* Ist die Abrechnung noch offen, werden zuerst **neue Anwesenheiten und
  Wettkampftage** übernommen, wie beim Öffnen der Abrechnung. Noch offene
  Fitness- oder Triathlon-Abrechnungen des Quartals werden dabei in die
  gemeinsame Quartalsabrechnung übernommen.
* **Sonderabrechnungen** zählen nicht mit, sie haben einen eigenen Reiter.
* Die Startseite **legt keine Abrechnung an**. Gibt es noch keine, steht
  dort weiter „noch nicht angelegt".
* Die Ursache: Bisher rechnete die Kachel selbst. Sie ließ die Vorbereitung
  und den festgeschriebenen Betrag weg und suchte die Abrechnung unter den
  falschen Trainer-IDs.

## Kacheln der Startseite führen zu ihrer Seite
| Kachel | führt zu |
|---|---|
| Letzte 5 Trainings | Schwimmen → Mannschaftsbuch |
| Beste Schwimmer je Mannschaft | Schwimmen → Schwimmer → Bestzeiten |
| Abrechnung | Abrechnung → Meine Abrechnung |
| Nächster Wettkampf | Schwimmen → Wettkämpfe → Termine |
| Nächstes Training | Schwimmen → Trainingspläne |

* Bei der **Abrechnung** ist das Quartal der Kachel schon gewählt, und eine
  vorhandene Abrechnung wird gleich geladen. Eine neue wird erst angelegt,
  wenn man selbst auf „Laden / Erstellen" drückt.
* Klickbar ist eine Kachel nur, wenn der Nutzer die Zielseite sehen darf.
  Ohne Recht gibt es keinen Zeiger und keinen Sprung ins Leere.
* Die **Mannschaftsauswahl** in der Trainingskachel bleibt eine Auswahl.
  Ein Klick darauf wechselt nicht die Seite.
* Die Kacheln sind auch **per Tastatur** erreichbar: mit Tab hin, dann
  Enter oder Leertaste.

## Geprüft
* Server:
  * neue Startseiten-Prüfung 10/10 (Betrag = Abrechnung bei Entwurf, mit
    Vorbereitung, mit offener Triathlon-Abrechnung, genehmigt und
    festgeschrieben; Sonderabrechnung ausgeschlossen; nichts angelegt;
    fremde Abrechnungen unsichtbar),
  * Gesamtprüfung 173/173,
  * Sparten 30/30,
  * Zusammenführen 25/25,
  * Badeuhr 5/5.
* Browser:
  * Startseite 15/15 (alle fünf Ziele, Quartal und Laden der Abrechnung,
    Auswahl, Tastatur, keine JS-Fehler),
  * Meldungen 76/76,
  * Fokus 12/12,
  * Sparten 12/12,
  * Badeuhr 2/2.
* 7 Gegenproben: Jede Rückkehr zum alten Verhalten macht den passenden Test
  rot.
