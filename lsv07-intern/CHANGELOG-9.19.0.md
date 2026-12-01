# Interner Bereich 9.19.0: Abschnitte je Schwimmer, Prüfung nur mit DSV7

## Abschnitte je Schwimmer

Ist die Wettkampfliste aus einer **DSV7-Ausschreibung** übernommen, stehen
im Melderaster neben jedem Namen Knöpfe für die Abschnitte („1 2 3“).

* **Blau heisst: startet.** Anfangs sind alle Abschnitte an. Ein Tipp
  schaltet einen Abschnitt aus oder wieder ein.
* Wer einen Abschnitt **nicht schwimmt, lässt sich dort nicht melden**.
  Die Wettkämpfe dieses Abschnitts sind in seiner Zeile gesperrt („–“ mit
  dem Grund).
* Ist jemand dort **schon gemeldet**, wird die Zelle **rot**: „Startet
  nicht in Abschnitt 2 — bitte Häkchen entfernen“. Nichts verschwindet
  still. **Speichern ist gesperrt**, bis das Häkchen entfernt ist.
* Die Auswahl wird mit der Meldung gespeichert und beim Öffnen wieder
  angezeigt.
* Ohne Melderecht sind die Knöpfe gesperrt.

Der Server prüft dasselbe: Ein Start in einem abgewählten Abschnitt wird
abgelehnt. Gespeichert werden nur Abschnitte aus der DSV7 und nur für
Schwimmer der eigenen Mannschaft. Unlesbares wird abgelehnt.

## Geprüft wird nur noch mit DSV7

Entscheid des Vereins: Die Regeln zum Melden gelten nur für Wettkämpfe aus
einer DSV7-Ausschreibung. Dort gilt weiter:

* Weibliche lassen sich für alles melden außer „nur männlich“,
  männliche für alles außer „nur weiblich“. Mixed und „alle“ sind für
  beide offen.
* Dazu kommen die Wertungen (Jahrgänge), die Pflichtzeit-Warnung und die
  neuen Abschnitte.

Bei einer **von Hand angelegten Wettkampfliste** wird **nichts mehr
geprüft**, weder Geschlecht noch Jahrgang. Die Angaben dort sind nur noch
Information. Das steht auch als Hinweis im Raster und im Editor. Wird ein
DSV7-Eintrag später von Hand geändert, gilt er als Hand-Angabe und wird
nicht mehr geprüft.

Weiter gilt für alle Listen: kein doppelter Start im selben Wettkampf,
keine Einzelmeldung in einer Staffel-Nummer, Abschnitt und Strecke aus
der Liste, Meldezeit im richtigen Format.

## DSV8

Noch nicht enthalten. Ein „Format 8“ des DSV-Standards ist mir nicht
sicher bekannt, und bei einem Datenformat rate ich nicht. Sobald die
Spezifikation (und möglichst eine echte Ausschreibung) vorliegt, wird der
Leser darauf geprüft erweitert.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Server gegen echtes WordPress 6.8.3: Abschnitte speichern und lesen, nur DSV7-Abschnitte, nur eigene Schwimmer, Start in abgewähltem Abschnitt abgelehnt (auch mitgeschickt), Hand-Abschnitte ohne Sperre, Grenzen, gespeicherte Daten geprüft gelesen (Zahlen als Text, ohne Doppelte) | 14 |
| Browser: Knöpfe je Schwimmer, Sperren je Abschnitt, Fokus, rote Zelle bei gemeldetem Start, Speichern gesperrt, gesendete Abschnitte, Öffnen, nur lesen, Hand-Liste ohne Knöpfe und ohne Prüfung | 17 |
| Meldung (angepasst an „nur mit DSV7“): Server und Browser | 44 + 50 |

Der Test fand einen echten Fehler: Beim Lesen der Abschnitte wurde
dieselbe Variable wie für die Startliste benutzt. Die Starts wären beim
Speichern mit Abschnitten verloren gegangen. Behoben, bevor es
ausgeliefert wurde.

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **20 von 20 rot**, nach dem Zurücksetzen wieder
grün. Im ersten Lauf blieb ein Bruch grün („Zahl beim Lesen verworfen“):
Die Testdaten enthielten neben der Zahl 2 auch den Text „2“, der die
Lücke verdeckte. Der Test ist verschärft, danach lief die ganze
Gegenprobe erneut. Weil sich die Prüfregeln geändert haben, liefen auch
die Gegenproben der Meldung (**52 von 52 rot**) und von „Wir starten“
(**22 von 22 rot**) erneut.

Bisherige Prüfungen grün: „Wir starten“ 16 + 29, DSV7 51 + 33 + 31,
Trainingsplan 37 + 98, Oberfläche 210, Abzeichen, Mannschaftsbuch,
9.12.0, 9.16.0, Zuständigkeit 59, Meldungstexte 79.
