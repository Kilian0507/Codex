# Interner Bereich 9.30.1: Bestzeiten-Import mit dem Datum unter der Zeit

* Der DSV-Bestzeitenexport schreibt das Datum in die Zelle **unter** der
  Bestzeit. Der Import erkennt das jetzt:
  * als eigene Zeile unter dem Schwimmer (Namensfeld leer oder „Datum“) —
    jedes Datum gehört zur Zeit in derselben Spalte darüber;
  * als eine Excel-Zelle mit Zeilenumbruch (Zeit oben, Datum darunter).
    Beim Kopieren aus Excel steht so eine Zelle in Anführungszeichen; sie
    bleibt jetzt eine Zelle statt in zwei Zeilen zu zerfallen.
* Eine Zeile ohne Namen, in der eine Zeit steht, wird nie als Datumszeile
  gelesen. Fehlt unter einer Zeit das Datum, bleibt es leer.
* Hinweistext im Eingabefeld angepasst.

Sonst keine Änderung gegenüber 9.30.0.
