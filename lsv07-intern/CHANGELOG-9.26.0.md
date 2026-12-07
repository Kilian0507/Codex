# Interner Bereich 9.26.0: Trainingsplan übersichtlicher, mit Rückgängig, Abgang, Intensität und Umfang

Erster von drei Schritten für den Trainingsplan. In diesem Schritt geht es
um den Editor und die Liste. Plan ↔ Mannschaftsbuch, die
Wochen-/Saisonplanung, die Gliederung und die Bibliothek folgen später.

## Editor: eine Zeile je Session

* **Eingeklappt:** Je Session steht nur noch eine Zeile da: Nummer,
  „8x 100m Freistil“, Abgang, Intensität und Meter. Weitere Angaben
  (Kommentar, Videos, Vollbild-Werkzeuge) zeigt „+2“ an.
* **Antippen klappt auf.** Es ist immer nur eine Session offen. Eine neue,
  kopierte oder eingefügte Session ist gleich offen.
* **Selten Gebrauchtes ist eingeklappt.** Kommentar, Videos und
  Vollbild-Werkzeuge (Countdown, Stoppuhr, Startsignal, Badeuhr) liegen
  unter „Kommentar, Videos, Vollbild“. Daneben steht, was gesetzt ist.
* **Neu: Duplizieren** (⧉) neben ↑ ↓ ✕.
* **Fehler beim Speichern:** Liegt das Feld in einer eingeklappten
  Session, klappt sie auf und das Feld wird rot markiert.
* Am Handy zwei Spalten. Der Knopf „Duplizieren“ und der Pfeil entfallen
  dort, damit die Zeile nicht zu voll wird.

## Rückgängig und Wiederholen

* Oben im Editor gibt es die Knöpfe **↶ Rückgängig** und **↷ Wiederholen**.
* Jeder Schritt wird gemerkt: Tippen, Hinzufügen, Entfernen, Verschieben,
  Duplizieren und Vorlage einfügen. Höchstens 100 Schritte. Der Verlauf
  beginnt bei jedem Öffnen des Editors neu.
* **Tastatur:** Strg/⌘+Z und Strg+Umschalt+Z bzw. Strg+Y. Innerhalb eines
  Textfelds bleibt das gewohnte Rückgängig des Browsers.
* **Session entfernen fragt nicht mehr nach.** Mit „Rückgängig“ kommt sie
  samt allen Feldern an ihre alte Stelle zurück.

## Abgang und Intensität je Session

* **Abgang** als m:ss, z. B. 1:45 (höchstens 99:59).
* **Intensität:** REKOM (Kompensation), GA1, GA2, EB
  (Entwicklungsbereich), SA (Schnelligkeitsausdauer), S (Schnelligkeit)
  und Technik. Jede hat eine eigene Farbe, von Grün (locker) bis Rot
  (Sprint).
* **Startsignal:** Abgang und Anzahl stellen es vor. Bei „8x“ und „1:45“
  stehen Runden auf 8 und der Abstand der Runden auf 1:45. Beides lässt
  sich danach anpassen.
* Abgang und Intensität erscheinen in der Ansicht, im PDF, im Vollbild
  (groß unter der Übung) und bei den Vorlagen.

## Umfang

* Der Umfang wird aus Anzahl und Strecke berechnet:
  * „8x“ + „100m Freistil“ = 800 m.
  * „3x“ + „4x50m Beine“ = 600 m.
  * „100 Freistil“ ohne „m“ zählt auch.
  * „3 min“ oder „15 Minuten“ zählen nicht.
* **Lage:** Sie wird aus der Strecke erkannt: Freistil/Kraul, Rücken,
  Brust, Schmetterling/Delfin, Lagen, Beine, Arme/Pull. Kürzel wie F, R,
  B, S, L, IM, Br, Rü werden verstanden. „im Wechsel“ zählt nicht als
  Lagen.
* Im Editor rechnet eine Leiste beim Tippen mit: gesamt, je Lage und wie
  viele Sessions keine Meterangabe haben. In der Ansicht und im PDF steht
  der Umfang oben, je Session als „800 m“.
* Gespeichert wird der Umfang am Plan. Die Liste zeigt ihn. Bei
  bestehenden Plänen wird er beim Update einmal nachgerechnet.

## Liste und Papierkorb

* **Eine Zeile je Plan** statt einer Karte: Titel, Sessions, Umfang und
  Datum. Ein Tipp auf den Titel öffnet die Ansicht.
* **Löschen mit Rückgängig:** Ein gelöschter Plan geht in den
  Papierkorb. Oben steht sofort „„…“ liegt im Papierkorb. [Rückgängig]“.
* **Reiter „Papierkorb“:** Er erscheint nur, wenn etwas darin liegt.
  Dort gibt es „Wiederherstellen“ und „Endgültig löschen“ (mit
  Rückfrage). Nach **30 Tagen** löscht ein täglicher Lauf den Plan samt
  Sessions und PDFs.
* Ein Plan im Papierkorb ist sofort überall weg, auch bei anderen
  Trainern unter „Freigegeben“. Niemand kann ihn öffnen, bearbeiten oder
  seine PDFs laden. Beim Wiederherstellen kommt er mit seinem alten
  Freigabe-Stand zurück.
* Nur der Ersteller (oder ein Admin) kann wiederherstellen oder
  endgültig löschen. Alles wird protokolliert
  (trainingsplan.delete/restore/purge).

## Technik

* Neue Spalten werden beim ersten Aufruf nachgerüstet:
  * Sessions und Vorlagen: `abgang` (Sekunden) und `intensitaet`.
  * Pläne: `umfang_m` und `geloescht_am`.
* Der Server prüft Abgang (1 bis 5999 s) und Intensität (nur bekannte
  Kürzel). Alles andere fällt weg.
* Der Server und die Oberfläche rechnen den Umfang nach denselben
  Regeln. Beide werden gegen dieselben 25 Beispiele geprüft.
* Neuer täglicher Lauf `lsv07i_tp_papierkorb_leeren`. Er wird beim
  Deaktivieren ausgetragen.
* SwimPlan bleibt unverändert.

## Geprüft

Alles wurde gegen ein echtes WordPress 6.8.3 mit MariaDB geprüft:

| Prüfung | Zusicherungen |
|---|---|
| Server: 25 Umfang-Beispiele, Nachrüsten der Spalten, Umfang alter Pläne, Abgang/Intensität prüfen, Papierkorb (sichtbar für wen, Öffnen/Speichern/Freigeben gesperrt, Wiederherstellen mit Freigabe, nur Ersteller/Admin, endgültig nur aus dem Papierkorb, Protokoll), täglicher Lauf (31 Tage weg, 29 Tage bleibt), Vorlagen | 74 |
| Browser: dieselben 25 Umfang-Beispiele im echten Quelltext, Liste, eingeklappter Editor, immer nur eine offen, Tippen/Rückgängig/Wiederholen, Entfernen und Zurückholen mit allen Feldern, Verschieben, Duplizieren, Hinzufügen, Abgang → Startsignal, Strg+Z, Prüfung beim Speichern, Ansicht/PDF/Vollbild, Löschen mit Rückgängig, Papierkorb-Reiter, Vorlage mit Abgang | 84 |
| Browser, Bestehendes im neuen Editor: Vollbild-Werkzeuge (Countdown, Startsignal) speichern und im Vollbild, Prüfung des Rundenabstands, Strg+Z im Textfeld, Handy ohne seitliches Scrollen | 13 |

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss genau beim erwarteten Test rot werden: **42 von 42 rot**
(17 Server, 25 Oberfläche). Nach dem Zurücksetzen war alles wieder grün.

Hinweis: Die früheren Prüfstände (Oberfläche 210 usw.) gingen mit der
alten Testumgebung verloren. Die Testumgebung wurde neu aufgebaut. Für
9.26.0 laufen die Prüfungen oben.
