# Interner Bereich 9.30.0: Presenter im Vollbild, Bestzeiten mit Datum und Verlauf, Mannschaften live

Baut auf 9.27.0 auf. Die Nummern 9.28 und 9.29 gehörten zu verworfenen
Ständen (OneDrive-Speicher, Power App) und sind bewusst übersprungen.

## Trainingsplan-Vollbild mit einem Presenter bedienen

Ein Presenter (Fernbedienung für Präsentationen) sendet nur wenige Tasten.
Sie sind im Vollbild so belegt:

| Taste am Presenter | Wirkung |
|---|---|
| Weiter (Bild ab, →) | nächste Übung; aus der Übersicht die erste; in PDFs die nächste Datei |
| Zurück (Bild auf, ←) | vorherige Übung; von der ersten zurück zur Übersicht |
| Bildschirm schwarz (B oder .) | gewähltes Werkzeug starten/stoppen: Stoppuhr, Countdown oder Startsignal |
| zweimal schnell schwarz | Stoppuhr/Countdown zurücksetzen, Startsignal abbrechen |
| Präsentation starten (F5) | nächstes Werkzeug der Übung wählen |

* Das gewählte Werkzeug ist blau umrandet („· Presenter“). Vorgewählt ist
  die Stoppuhr, wenn die Übung eine hat. Ein Tipp auf ein Werkzeug wählt es
  ebenfalls.
* Der erste Druck auf „schwarz“ wirkt sofort, die Stoppuhr hält also ohne
  Verzögerung an. Erst ein zweiter Druck innerhalb einer knappen halben
  Sekunde setzt zurück.
* Hat die Übung kein Werkzeug (oder ist die Übersicht offen), startet
  „schwarz“ eine freie Stoppuhr unten links.
* Jeder Tastendruck zeigt unten kurz, was passiert ist („Übung 2 von 5“,
  „Stoppuhr läuft“ …).
* F5 lädt die Seite nicht mehr neu, solange das Vollbild offen ist.
* Neuer Knopf **Presenter** in der Leiste: zeigt die Belegung. Dort lässt
  sich einstellen, dass auch **Esc** das Werkzeug wechselt — für Presenter,
  deren Start-Taste abwechselnd F5 und Esc sendet. Das Gerät merkt sich
  die Einstellung. Ohne sie bleibt Esc wie bisher (zurück zur Übersicht).
* Pfeiltasten der Tastatur gehen denselben Weg. Neu: Sie blättern nicht
  mehr im Kreis, sondern zwischen Übersicht und letzter Übung.

## Bestzeiten: Datum, Verlauf statt Überschreiben, Grafik

* **Nichts wird mehr überschrieben.** Jede eingelesene Zeit bleibt mit
  ihrem Datum stehen. Die Rangliste zeigt je Schwimmer und Strecke die
  schnellste Zeit, dazu das Datum und die Zahl der Zeiten im Verlauf.
* **Doppelt eingelesene Zeiten** (gleicher Schwimmer, Strecke, Zeit und
  Datum) werden übersprungen. Hat eine ältere Zeit noch kein Datum (Import
  vor 9.30.0), bekommt sie das Datum aus dem neuen Import.
* **Import aus dem DSV-Bestzeitenexport und anderen Listen.** Erkannt
  werden zwei Aufbauten, getrennt durch Tabulator, Semikolon oder Komma:
  * Liste je Zeit: Name (oder Nachname + Vorname), Jahrgang, Strecke (oder
    Strecke + Lage), Zeit, Datum; wahlweise Bahn (25/50 m, Kurz-/Langbahn)
    und Wettkampf/Ort.
  * Tabelle je Schwimmer wie bisher (Name, 50F, 100F, …); das Datum in
    einer Spalte „Datum“ rechts neben der Zeit, in einer Datumsspalte für
    die Zeile oder in der Zelle („1:05,20 (03.02.2025)“).
  * Strecken auch als „100m Freistil“, „100 Delphin“, „200 Lagen“ usw.
  * Die Kopfzeile darf weiter unten stehen (z. B. unter einem Titel).
  * Statt einzufügen lässt sich eine CSV- oder Excel-Datei wählen.
* **Verlauf als Grafik:** Knopf in der Rangliste („4 Zeiten“) und im
  Schwimmer-Profil („Verlauf als Grafik“). Je Strecke eine Linie über die
  Zeit, schneller steht oben, die Bestzeit ist beschriftet. Kurz- und
  Langbahn sind getrennte Linien. Zeiten ohne Datum stehen hohl am Tag
  des Einlesens. Darunter alle Zeiten als Tabelle; Admin und Schwimmwart
  können dort einzelne Zeiten löschen.
* Das ✕ in der Rangliste löscht nur noch die gezeigte Zeit; die
  nächstbeste aus dem Verlauf rückt nach.
* Akte, Schwimmer-Profil, Reflexionsbogen, Startseite, Statistik und
  Export nehmen je Strecke die schnellste Zeit.
* Beim Zusammenführen doppelter Personen bleiben alle Zeiten beider
  Personen erhalten; nur exakt gleiche fallen weg.

## Bestzeiten: Mannschaften wie im Mannschaftsbuch

* Die Mannschaft einer Bestzeit ergibt sich jetzt **jedes Mal neu** aus
  der Hauptmannschaft und den Zusatz-Mannschaften des Schwimmers —
  dieselbe Regel wie im Mannschaftsbuch. Bisher galt die Mannschaft vom
  Zeitpunkt des Imports, die nach einem Wechsel veraltet war.
* **Schwimmer in zwei Mannschaften** stehen mit denselben Zeiten in
  beiden Ranglisten und werden auf der Startseite in beiden gewertet. In
  der Liste steht „Mannschaft A, Mannschaft B“.
* Trainer sehen die Zeiten aller Schwimmer, die (auch zusätzlich) in einer
  ihrer Mannschaften sind.
* **Keine Doppelten in der Auswahl:**
  * Die Schwimmerauswahl beim Export zeigt jeden Schwimmer einmal, mit
    Jahrgang und allen Mannschaften. Alte Zeilen ohne Zuordnung erscheinen
    nur, wenn der Name nicht schon dabei ist.
  * Beim Import stehen nur aktive Schwimmer zur Auswahl. Ein alter,
    ausgetretener Datensatz derselben Person erscheint nicht mehr.
  * Steht dieselbe Person zweimal aktiv in den Stammdaten, bleibt das eine
    Aufgabe für „Personen zusammenführen“.

## Datenbank

* `lsv07i_bestzeiten` bekommt die Spalten `datum`, `bahn` und
  `wettkampf`. Der eindeutige Index „eine Zeit je Schwimmer und Strecke“
  entfällt (ersetzt durch einen normalen Index). Die Umstellung läuft
  einmal beim Update; vorhandene Zeiten bleiben unverändert.

## Datenschutz

* Neu gespeichert: Datum, Bahn und Wettkampfname je Bestzeit; ältere
  Zeiten bleiben als Verlauf erhalten. Keine neuen Empfänger. Das
  Verzeichnis von Verarbeitungstätigkeiten ist angepasst
  (`datenschutz/VVT-LSV07-Intern-9.30.0.docx`, Tätigkeit 9).
