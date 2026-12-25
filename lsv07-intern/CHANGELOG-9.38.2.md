# Interner Bereich 9.38.2: Ausschreibung-Diagnose, DSV-Zeitformat überall

## „DSV-Ausschreibung ist nicht eingelesen“ trotz Speichern
Ist die Ausschreibung zu einem Wettkampf nicht da, zeigt das **Export-Fenster**
jetzt unten genau, was vorliegt:
* welcher Wettkampf (Name, Datum, Nummer) zur Meldung gehört,
* ob Eckdaten (Bahn, Zeitmessung, Abschnitte) vorhanden sind,
* ob eine DSV-Datei gespeichert ist,
* wie viele Wettkämpfe der Liste DSV-Angaben haben,
* **Programmversion Server und Browser**. Läuft im Browser noch eine alte
  Programmdatei (Cache), steht rot da: Seite neu laden (Strg+F5).

Dazu kommt der Knopf **„DSV-Datei hier einlesen“**. Damit wird die
Ausschreibung direkt im Export-Fenster gespeichert, die Wettkampfliste bleibt,
wie sie ist. Der Umweg über „Wettkampf bearbeiten“ ist nicht mehr nötig.

**Speichern prüft sich selbst:** Nach dem Einlesen liest der Server Eckdaten
und Datei zurück. Kann die Datenbank sie nicht speichern, kommt eine
**Fehlermeldung** statt „gespeichert“. Der Admin sieht den Datenbankgrund,
und der Fehler steht im Protokoll.

## Alle Zeiten im DSV-Zeitformat `HH:MM:SS,hh`
| Datei | Beispiel |
|---|---|
| DSV7 / DSV8 | `00:01:32,40` |
| DSV Form 102 | `00:01:32,40` |
| PDF | `00:01:32,40` |
| Excel / CSV | `00:01:32,40` |
| ohne Zeit | `00:00:00,00` |
| Lenex | `00:01:32.40` (Lenex schreibt den Punkt vor, sonst ist die Datei ungültig) |

Fehlt die Meldezeit, nehmen auch PDF, Excel und CSV die Bestzeit, wie die
DSV-Dateien.

**Wieder einlesen:** Excel- und CSV-Dateien im DSV-Format lassen sich über
„Meldung hochladen“ wieder einlesen. Auch in der Meldetabelle darf man so
tippen. Gespeichert wird intern wie bisher (`1:32,40`), `00:00:00,00` heißt
„keine Zeit“.

## Geprüft
* Server: 95/95.
* DSV7/DSV8z: 0 Befunde. Lenex ist schemagültig.
* Browser: 42/42, darunter Diagnose, Einlesen im Export-Fenster und die
  Zeiten in der CSV-Datei.
* Gegenproben: 5/5 rot.
