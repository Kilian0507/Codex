# Interner Bereich 9.42.1: Geburtstag in „Excel EasyClub“ als echtes Datum

## Behoben
* In der Datei **Excel EasyClub** stand der Geburtstag als Text
  („04.03.2012“). EasyClub konnte ihn nicht als Datum lesen.
* Jetzt ist der Geburtstag eine echte **Excel-Datumszelle**:
  * intern eine Datumszahl, mit dem eingebauten Excel-Datumsformat,
  * in deutschem Excel steht 04.03.2012 da,
  * jedes Leseprogramm erkennt die Zelle als Datum.
* Fehlt das Geburtsdatum, bleibt die Zelle leer.
* Die Formatvorlage der erzeugten Excel-Dateien ist jetzt vollständig
  (Standardformat „Normal“). Strengere Leseprogramme nehmen die Datei so ohne
  Warnung an. Das gilt auch für die Excel-Meldeliste des Empfängers.
* Die übrigen Spalten bleiben unverändert: Wk-Nummer als Zahl, Meldezeit im
  DSV-Format.

## Geprüft
* Server gesamt: 156/156. Darin neu:
  * Der Geburtstag ist eine Datumszelle (kein Text).
  * Ein unabhängiges Excel-Leseprogramm (openpyxl) liest 04.03.2012 als Datum,
    ohne Warnung.
* Browser: 72/72.
* Gegenproben: 2/2 rot.
