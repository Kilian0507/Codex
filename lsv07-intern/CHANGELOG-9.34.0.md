# Interner Bereich 9.34.0: Training absagen, Trainingszeiten ohne Anwesenheit

## Training absagen (Schwimmen)
Mit 9.14.1 war der Knopf „Ausgefallen“ zusammen mit der alten
Anwesenheits-Kachel verschwunden. Seitdem ließ sich ein Schwimmtraining
nicht mehr absagen. Das geht jetzt wieder, im **Mannschaftsbuch → Heute**:
* Knopf **„Training absagen“**, mit einem Grund, den man angeben kann,
  aber nicht muss.
* Danach steht oben „Training abgesagt“ samt Grund, mit dem Knopf
  **„Absage zurücknehmen“**.
* Das Recht bleibt wie bisher: „Training als Ausfall markieren“, nur für
  die eigenen Mannschaften. Admin und Schwimmwart dürfen immer.
* Die Absage wirkt wie früher:
  * Springer können sich nicht eintragen.
  * Die Erinnerung „Anwesenheit fehlt“ entfällt.
  * In der Abrechnung gilt das Training als ausgefallen.
* Neu: Abgesagte Tage zählen auch in der Statistik des Mannschaftsbuchs
  nicht mehr mit. Was schon eingetragen war, bleibt gespeichert.

## Trainingszeiten „Zählt nicht in der Anwesenheit“
Beim Anlegen oder Bearbeiten einer Trainingszeit (Verwaltung → Verein →
Trainingszeiten) gibt es das Häkchen **„Zählt nicht in der Anwesenheit“**,
z. B. für ein freiwilliges Zusatztraining.
* Im Mannschaftsbuch steht an so einem Tag ein Hinweis. Die Anwesenheit
  kann trotzdem eingetragen werden.
* Gezählt wird sie **nie**: nicht in der Statistik des Mannschaftsbuchs,
  nicht in der Anwesenheitsstatistik und Quote, nicht in der Akte, nicht im
  Schwimmer-Profil und nicht bei den letzten Trainings auf der Startseite.
* Die Trainer rechnen diesen Termin normal ab.
* Für diese Termine geht keine Erinnerung „Anwesenheit fehlt“ raus.
* Ein verlegtes Training an einem anderen Wochentag zählt normal.
* In der Liste der Trainingszeiten ist ein solcher Termin mit „ohne
  Anwesenheit“ markiert.
* Die Statistik im Mannschaftsbuch nennt, wie viele Tage nicht gezählt
  wurden (abgesagt bzw. ohne Anwesenheit).

## Datenbank
Neue Spalte `ohne_anwesenheit` in `lsv07i_training_slots`, Standard 0.
Sie wird beim Update automatisch angelegt.
