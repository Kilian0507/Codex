# Interner Bereich 9.35.0: Support-Modus

Im Admin-Bereich gibt es die neue Gruppe **Support → Support-Modus**. Damit
lässt sich der interne Bereich **genau so ansehen, wie eine bestimmte
Person ihn sieht**: mit ihren Rechten, ihren Mannschaften und ihren Daten.
Ändern lässt sich dabei nichts.

## Wer darf
* Administratoren.
* Alle mit dem neuen Recht **„Support-Modus“**. Es steht in der
  Rechteverwaltung unter Administration → Support-Modus.
* Nicht ausgewählt werden können man selbst und andere Administratoren.

## Ablauf (nur mit Zustimmung)
1. Person wählen und einen **Grund** angeben (5 bis 300 Zeichen), dann
   **Zugriff anfragen**.
2. Die Person sieht die Anfrage oben im internen Bereich, mit Grund. Sie
   bekommt außerdem eine Mail. Sie kann **erlauben** oder **ablehnen**.
   Ohne Antwort verfällt die Anfrage nach 24 Stunden.
3. Nach der Zustimmung erscheint **„Ansicht öffnen“**. Die Erlaubnis gilt
   24 Stunden.
4. Die Ansicht ist **höchstens 30 Minuten** offen. Unten steht immer die
   Leiste „Support-Ansicht: Name · nur lesen · endet in …“ mit dem Knopf
   **Ansicht beenden**.
5. Die Person sieht währenddessen „… sieht gerade deine Ansicht“ und kann
   mit **Zugriff beenden** jederzeit abbrechen. Der Support ist dann
   sofort wieder in der eigenen Ansicht.

## Sicherheit
* **Nur lesen, mehrfach gesichert:**
  * Aktionen, die etwas ändern, und alle Uploads werden schon vor dem
    Aufruf abgelehnt.
  * Zusätzlich wird **jede** schreibende Datenbankabfrage nicht
    ausgeführt. Bei Daten des internen Bereichs kommt die Meldung
    „Support-Ansicht: Hier wird nur angesehen – Änderungen sind gesperrt.“
  * Mails gehen nicht hinaus.
* Die Ansicht gilt nur in **diesem Browser** (gebunden an die Anmeldung).
  Auf anderen Geräten derselben Person bleibt alles normal.
* Gewechselt wird nur auf der Seite des internen Bereichs. wp-admin läuft
  weiter als man selbst.
* Aus der Ansicht heraus lässt sich keine Zustimmung erteilen.

## Protokoll und Datenschutz
* Im Aktivitätsprotokoll (Bereich „Support“) stehen:
  * die Anfrage samt Grund,
  * Zustimmung oder Ablehnung,
  * Beginn und Ende (beendet, abgelaufen oder von der Person beendet),
  * jeder abgelehnte Änderungsversuch.
* Einträge aus der Ansicht stehen immer unter dem Namen des Supports, nie
  unter dem der betrachteten Person.
* Die DSGVO-Auskunft einer Person enthält ihre Support-Zugriffe. Beim
  Löschen eines Kontos werden sie entfernt bzw. anonymisiert.

## Grenzen
Was die Ansicht der Person beim ersten Öffnen selbst anlegen würde (z. B.
eine neue Quartalsabrechnung), kann der Support nicht anlegen. Dann
erscheint die Sperr-Meldung. Hat die Person den Bereich schon einmal
geöffnet, sieht der Support ihn normal.

## Datenbank
Neue Tabelle `lsv07i_support` (Anfragen und Sitzungen). Sie wird beim
Update automatisch angelegt.
