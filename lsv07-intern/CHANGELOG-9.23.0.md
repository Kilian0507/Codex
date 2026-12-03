# Interner Bereich 9.23.0: Tabelle und Zusammenführen auch bei Trainer und Sportler

## Personen → Trainer / Sportler

Über der Liste stehen jetzt die Knöpfe **„Tabelle“** und **„Doppelte
zusammenführen“**, wie unter „Personen“.

* **Dieselbe Tabelle, gefiltert** auf die gewählte Sportart und Rolle,
  z. B. „Schwimmen · Trainer“ oder „Fitness · Sportler“. Es zählt, wer
  einen solchen Datensatz hat oder die Rolle trägt. Bearbeiten,
  Speichern, Abgleich und Massenaktionen funktionieren genau wie unter
  „Personen“ (9.21.0).
* **Sportart wechseln:** Die Tabelle filtert sofort neu. Sind Änderungen
  offen, wird vorher gefragt.
* **Massenaktion:** Sparte und Rolle sind vorgewählt.
* Eigene **Suche** im Reiter. **„Liste“** bringt die gewohnte Liste
  zurück.
* **„Doppelte zusammenführen“** zeigt im Reiter nur Vorschläge und
  Personen dieser Sportart und Rolle. Unter „Personen“ bleibt es
  ungefiltert.
* Es ist immer nur eine Tabelle offen. Wer in einen anderen Reiter
  wechselt und dort die Tabelle öffnet, schliesst die vorige (mit
  Rückfrage bei offenen Änderungen).

## Fehlende Personen werden automatisch verknüpft

Wer nach der Umstellung direkt in Schwimmen, Triathlon oder Fitness
angelegt wurde, hatte keinen Eintrag in der Personenverwaltung. Beim
Öffnen der Tabelle oder der Vorschläge wird das nachgeholt, vorsichtig,
lieber eine Person zu viel als eine falsche Verknüpfung:

* **An eine bestehende Person** wird nur gehängt, wenn genau eine passt
  und sie noch keinen Datensatz dieser Art hat:
  * gleiches **WordPress-Konto**,
  * oder **gleicher Name und gleicher Geburtstag**,
  * oder **gleicher Name und gleiche E-Mail**.
* Nur gleicher Name reicht **nicht** (Namensvetter). Passen zwei
  Personen, wird nicht geraten.
* **Sonst wird eine neue Person angelegt**, mit Sparte/Rolle. Steckt eine
  Doppelung dahinter, schlägt „Doppelte zusammenführen“ sie vor.
* Ein schon verknüpfter Datensatz wird nie überschrieben.
* Ein WordPress-Konto, das schon einer Person gehört, wird nicht ein
  zweites Mal vergeben.
* Steht ein Name in einem einzigen Feld („Tina Muster“ oder „Muster,
  Tina“), wird er in Vor- und Nachname geteilt.
* Das Protokoll nennt, wie viele verknüpft und wie viele neu angelegt
  wurden.

## Vor- und Nachname vertauscht

**Doppelte werden am Namen erkannt, egal in welcher Reihenfolge:** „Max
Muster“ = „Muster Max“, auch wenn Vor- und Nachname in den Feldern
vertauscht stehen. Bindestriche, Umlaute, Akzente sowie Gross- und
Kleinschreibung spielen keine Rolle. Das gilt für die Vorschläge
(Hinweis „Vor-/Nachname vertauscht“) und für das automatische
Verknüpfen. Namensvetter mit verschiedenem Geburtstag gelten weiter
nicht als doppelt.

## Fitness angebunden

Fitness-Sportler und -Trainer sind jetzt wie Schwimmen und Triathlon mit
der Personenverwaltung verbunden:

* **Tabelle:** Spalte „Notizen (Fitness)“, Spaltengruppe „Fitness“. Name,
  Geburtstag, E-Mail und Aktiv werden in den Fitness-Datensatz
  mitgeschrieben, beim Fitness-Trainer der Name als „Vorname Nachname“.
* **Massenaktionen:** aktiv/inaktiv, Fitness-Gruppe zuweisen/entfernen
  (Sportler und Trainer).
* **Zusammenführen:** Fitness-Datensätze werden vereinigt, samt Gruppen
  und Anwesenheiten (Doppelte: der Eintrag der bleibenden Person). Auch
  das ist 30 Tage rückgängig machbar.
* **Datenschutz:** Auskunft und Löschung erfassen die verknüpften
  Fitness-Daten der Person.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Server gegen echtes WordPress 6.8.3: Fitness-Spalten werden angelegt, Verknüpfen (vertauschte Namen, Namensvetter, zwei Treffer, WordPress-Konto, E-Mail, schon verknüpft, Konto nicht doppelt, Namen teilen, Rolle, Protokoll, zweiter Lauf ohne Arbeit, Namensvetterin ohne Datensatz), nur Admin, Fitness in Tabelle und Massenaktionen, Vorschläge mit vertauschten Namen und je Sparte/Rolle, Zusammenführen mit Fitness samt Zurücknehmen, Datenschutz | 36 |
| Browser: Knöpfe über der Liste, Tabelle je Sportart und Rolle, Suche, Sportart wechseln (mit Rückfrage), Vorwahl der Massenaktion, Zusammenführen gefiltert, nur eine Tabelle offen, „Liste“, Fitness-Spalten, Personen-Reiter unverändert | 22 |

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **38 von 38 rot**, nach dem Zurücksetzen wieder
grün. Im ersten Lauf waren zwei Prüfungen zu schwach. Der Namensvetter-
Fall wurde schon von einer anderen Regel abgefangen, die Protokoll-
Prüfung las einen alten Eintrag. Dazu kollidierte ein zufälliges Datum
mit Testdaten früherer Läufe. Alles ist verschärft, danach lief die ganze
Gegenprobe erneut.

Bisherige Prüfungen grün: Personen-Tabelle 51 + 32, Zusammenführen
55 + 23, Oberfläche 210, Meldungstexte 79, DSV8, Abschnitte, „Wir starten“.
Der alte Datenschutz-Test zeigt unverändert dieselben 5 Fehler zu den
früher gelöschten Nachrichten.
