# Interner Bereich 9.33.0: Bester Schwimmer je Mannschaft

Die Kachel auf der Startseite heißt jetzt **„Beste Schwimmer je
Mannschaft“** und zeigt für jede eigene Mannschaft eine Zeile mit:
* der Mannschaft,
* dem besten Schwimmer,
* der Anzahl seiner Strecken mit Bestzeit,
* der Summe seiner Bestzeiten.

Gewertet wird innerhalb der Mannschaft, live wie im Mannschaftsbuch:
1. Mehr Strecken mit Bestzeit sind besser.
2. Bei gleicher Anzahl gewinnt die kleinere Summe der Bestzeiten. Je
   Strecke zählt nur die schnellste Zeit.
3. Ist auch die Summe gleich, entscheidet der Name.

Weitere Regeln:
* Wer in zwei Mannschaften ist, wird in beiden gewertet und kann in beiden
  vorne stehen.
* Mannschaften ohne Bestzeiten erscheinen nicht.
* Ausgetretene und alte Zeilen ohne zugeordneten Schwimmer zählen nicht.
* Trainerinnen und Trainer sehen nur ihre eigenen Mannschaften.

Datenbank unverändert. Die Atteste bleiben wie in 9.32.0.
