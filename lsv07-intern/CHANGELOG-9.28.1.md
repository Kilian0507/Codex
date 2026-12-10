# Interner Bereich 9.28.1: Speicherort OneDrive zurückgenommen

Der Verein hat entschieden, die Daten nicht nach OneDrive zu verlegen.
Diese Version entspricht inhaltlich 9.27.0. Die höhere Nummer ist
nötig, damit WordPress das Update anbietet.

## Was entfernt ist

* Speicherort OneDrive mit Umzugs-Assistent (Admin → Verein → Speicherort)
* Browser-Speicher
* Die Backup-Funktion aus der Testfassung

## Aufräumen nach einer 9.28.0-Installation

War 9.28.0 eingespielt, entfernt 9.28.1 automatisch:

* die stündliche Hintergrund-Aufgabe;
* die Verbindungsdaten und das verschlüsselt gespeicherte App-Geheimnis;
* das Anmeldetoken und die Zwischenstände des Umzugs.

War der Speicherort unter 9.28.0 **schon auf OneDrive umgestellt**, bleibt
alles stehen und der interne Bereich ist gesperrt. Sonst sähe er leer aus,
und neue Einträge gingen an den echten Daten vorbei. Im WordPress-Backend
erscheint dann ein Hinweis. So geht es weiter:

1. 9.28.0 vorübergehend einspielen.
2. Unter Admin → Verein → Speicherort „Zurück in die Datenbank“
   ausführen.
3. 9.28.1 wieder einspielen.

## Geprüft

* Trainingsplan 9.26:
  * Server: 74
  * Browser: 84 + 13
* Trainingsplan 9.27:
  * Server: 76
  * Browser: 85
* Aufräumen: 3
* Sperre: 3
