# Interner Bereich 9.27.0: Trainingsplan mit Gliederung, Bibliothek, Plan des Tages und Saisonplanung

Schritte 2 und 3 für den Trainingsplan, in einer Version zusammen.
SwimPlan bleibt unverändert.

## Gliederung: Abschnitte und Serien

* **Abschnitte:** Ein neuer Plan beginnt mit Einschwimmen, Hauptteil und
  Ausschwimmen. Eigene Abschnitte sind möglich, mit Vorschlägen
  (Technik, Sprint, Beine, …). Jeder Abschnitt zeigt seine Meter.
* **Serien** wie „3× ( 4×50 Beine, 100 Rücken )“:
  * „+ Serie“ setzt Beginn und Ende. Die Sessions dazwischen sind
    eingerückt.
  * Die Serie hat Wiederholungen (1–99) und optional einen Namen.
  * Der Umfang rechnet die Serie mal ihre Wiederholungen.
* **Hinzufügen und entfernen:**
  * „+“ an einem Abschnitt bzw. einer Serie fügt dort am Ende eine
    Session ein.
  * ✕ an einer Überschrift entfernt nur die Überschrift. Bei einer Serie
    verschwinden Beginn und Ende; die Sessions bleiben.
* **Verschieben mit ↑ ↓:**
  * Sessions wandern in Serien hinein und heraus und zwischen den
    Abschnitten.
  * Serien stehen nie ineinander, ein Abschnitt nie in einer Serie. Diese
    Zeilen springen deshalb nicht übereinander.
* **Rückgängig/Wiederholen** gilt auch für Abschnitte und Serien.
* **Beim Speichern:**
  * Leere Abschnitte und leere Serien fallen weg.
  * Der Server bringt die Zeilen in diese Form: Eine offene Serie
    schließt, ein Ende ohne Beginn fällt weg.
* **Anzeige:** Ansicht, PDF und Vollbild zeigen Abschnitte (mit Metern)
  und Serien (eingerückt). Die Einzelansicht im Vollbild nennt den
  Abschnitt und die Serie, z. B. „Hauptteil · 3× Serie „Block““.
* Höchstens 100 Sessions und 200 Zeilen je Plan.

## Bibliothek

* **Schlagworte** je Plan:
  * Durch Komma getrennt, höchstens 10 zu je 30 Zeichen.
  * Doppelte fallen weg, auch bei anderer Groß-/Kleinschreibung.
  * Schon benutzte Schlagworte stehen als Vorschläge unter dem Feld; ein
    Tipp hängt eins an.
* **Suche und Filter** über Meine Pläne, Vorlagen und Freigegeben:
  * Suchtext durchsucht Titel, Schlagworte und Namen.
  * Filter nach Schlagwort, Umfang und Intensität.
  * „Filter zurücksetzen“ leert alle Filter.
* **Kopieren:** Eigene und freigegebene Pläne lassen sich kopieren:
  * Mitkopiert werden Gliederung, Sessions, Schlagworte und PDFs. Die PDFs
    werden im Speicher umgeschlüsselt; Klartext landet nie auf der Platte.
  * Die Kopie ist privat und öffnet sich gleich im Editor.
* **Ganze Pläne als Vorlage:**
  * Neuer Reiter „Vorlagen“.
  * Vorlagen entstehen über „Als Vorlage speichern“ in der Ansicht oder
    über „+ Neue Vorlage“.
  * „Plan daraus erstellen“ legt einen normalen Plan an und öffnet ihn.
  * Vorlagen lassen sich bearbeiten und freigeben. Freigegebene Vorlagen
    anderer stehen unter „Von anderen Trainern“.
* Die Session-Vorlagen bleiben wie bisher.

## Plan des Tages im Mannschaftsbuch

* Unter **Mannschaftsbuch → Anwesenheit → Training** steht oben die
  Karte **„Trainingsplan des Tages“**: Titel, Ersteller, Umfang und die
  Meter je Abschnitt.
* **Vollbild** und **Ansehen** direkt aus der Karte.
* **In die Dokumentation:** hängt „Trainingsplan: Titel (Umfang)“ an die
  Dokumentation an und speichert sie. Doppelt wird die Zeile nicht
  eingetragen.
* **Plan wählen / Anderer Plan / Entfernen** mit Trainingsplan-Recht.
  Zur Wahl stehen eigene und freigegebene Pläne, keine Vorlagen, mit
  Suche.
* **Sichtbarkeit:**
  * Alle Trainer der Mannschaft sehen den Plan des Tages, auch wenn er
    nicht freigegeben ist. Das gilt auch für seine PDFs.
  * Bearbeiten, Kopieren und „Als Vorlage“ bleiben dem Ersteller
    vorbehalten, bzw. allen, wenn der Plan freigegeben ist.
  * Die Sicht gilt nur über die Zuordnung. In der Planliste erscheint
    ein fremder privater Plan nicht.
  * Trainer anderer Mannschaften sehen nichts.
* Unter „Wettkampf“ ist die Karte ausgeblendet.
* Ein Plan je Mannschaft und Tag. Neu legen ersetzt.

## Wochen- und Saisonplanung

* Neuer Reiter **„Planung“**: Kalender je Mannschaft über die Saison.
  * Zur Auswahl stehen die eigenen Mannschaften (Admin und Schwimmwart:
    alle) und die Saison (vorgewählt die laufende).
  * Die Trainingstage kommen aus den Trainingszeiten dieser Saison.
  * Tage, die über das Mannschaftsbuch belegt wurden, stehen als
    Extra-Tag dabei.
* **Je Woche:**
  * KW und Datum, die Trainingstage mit „+ Plan“ bzw. dem gelegten Plan
    (Tipp öffnet die Ansicht, ⇄ wechselt, ✕ nimmt ihn vom Tag).
  * Rechts der geplante Umfang gegen das **Wochenziel** in Metern, mit
    Balken: grau unter 75 %, gelb ab 75 %, grün ab 100 %.
* **Ziel:**
  * Das Ziel wird beim Verlassen des Feldes oder mit Enter gespeichert.
  * ↧ übernimmt es für alle folgenden Wochen der Saison (mit Rückfrage).
  * Leer bzw. 0 nimmt das Ziel weg, höchstens 200.000 m je Woche.
* **Oben:** die Saison mit Ziel und geplantem Umfang gesamt.
* Die laufende Woche ist markiert. Die Wochenliste scrollt für sich zu
  ihr; Mannschaft, Saison und Summe bleiben stehen.
* Ohne Saisonverwaltung zeigt der Kalender vier Wochen zurück und 20
  voraus.

## Datenschutz und Technik

* **Neue Tabellen:**
  * `lsv07i_tp_zuordnung`: Plan je Mannschaft und Tag.
  * `lsv07i_tp_ziel`: Wochenziele.
* **Neue Spalten**, beim ersten Aufruf nachgerüstet:
  * Pläne: `schlagworte`, `ist_vorlage`.
  * Sessions: `art`, `titel`, `wdh` für die Gliederung.
* **Auskunft und Löschung:** Beide Tabellen sind in Auskunft und
  Löschung eingebunden. Bei der Löschung wird nur der Name entfernt; die
  Zuordnung bleibt für die Mannschaft.
* **Papierkorb:** Ein Plan im Papierkorb verschwindet aus Mannschaftsbuch
  und Kalender. Beim Wiederherstellen kommt er mit seinen Zuordnungen
  zurück. Endgültig gelöscht, nimmt er sie mit.
* **Protokoll:**
  * trainingsplan.copy, trainingsplan.als_vorlage
  * trainingsplan.zuordnung, trainingsplan.zuordnung_weg
* Bestehender Fehler behoben: Ein neuer Plan wurde als
  „trainingsplan.update“ statt „create“ protokolliert.

## Geprüft

Gegen ein echtes WordPress 6.8.3 mit MariaDB:

| Prüfung | Zusicherungen |
|---|---|
| Server: Gliederung in die gültige Form bringen, Umfang mit Serien, Schlagworte, Speichern/Laden mit Gliederung, Grenzen, Protokoll, Kopieren mit PDFs (verschlüsselt), Vorlagen, Zuordnung mit Rechten, Plan des Tages für alle Trainer der Mannschaft, PDFs über die Zuordnung, Kalender (Saison, Trainingstage, Extra-Tage, Summen), Wochenziele, Papierkorb, Auskunft und Löschung | 76 |
| Browser: Gliederung im Editor (Hinzufügen, Verschieben mit Regeln, Auflösen, Rückgängig), Schlagworte, Speichern, Suche und Filter, Kopieren, Vorlagen, Ansicht/PDF/Vollbild mit Gliederung, Planung (Wahl, Legen, Ziel, Ziel übernehmen, Entfernen), Mannschaftsbuch als zweiter Trainer (Karte, Ansicht ohne Kopieren, Vollbild, PDF, Dokumentation, anderer Plan, Entfernen, Wettkampf), andere Mannschaft gesperrt, Handy | 85 |
| 9.26 weiterhin grün: Server 74, Editor 84, Werkzeuge/Handy 13 | 171 |

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf musste genau beim erwarteten Test rot werden: **65 von 65 rot**
(31 Server, 34 Oberfläche). Nach dem Zurücksetzen war alles wieder grün.
Drei Proben blieben im ersten Lauf grün. Zwei davon brachen Regeln, die
doppelt abgesichert sind; die Proben brechen jetzt die wirksame Stelle.
Ein Test prüfte nur die Antwort statt des gespeicherten Plans und wurde
verschärft.
