# Interner Bereich 9.36.1: Sicherheitsprüfung Kassen-App-Export

Nach einer zweiten, vollständigen Sicherheitsprüfung des Exports für die
Kassen-App (9.36.0). Gegenstück: Kassen-App 1.0.1.

## Was sich ändert
* **Tresor-Schlüssel außerhalb der Datenbank ist Pflicht.** Liegt der
  Hauptschlüssel des Tresors in der Datenbank, verweigert der Reiter
  „Kassen-App“ den Dienst und sagt, was zu tun ist (Schlüsseldatei oder
  `LSV07I_SCHLUESSEL` in wp-config.php). Grund: Sonst wäre der
  Unterschriftsschlüssel des Vereins bei einem Datenbank-Leck mit offen,
  und gefälschte Dateien mit fremden IBANs wären möglich.
* **Liste der Computer im Tresor.** Sie liegt jetzt verschlüsselt und gegen
  Veränderung geschützt. Wer nur die Datenbank ändern kann, kann keinen
  eigenen Computer einschmuggeln. Ist die Liste nicht lesbar oder
  ungeschützt, gibt es keinen Export, sondern den Knopf **„Liste
  zurücksetzen“** (protokolliert).
  * **Einmalig nach dem Update:** Wer unter 9.36.0 schon Computer
    hinterlegt hat, muss auf „Liste zurücksetzen“ tippen und die Computer
    neu hinterlegen. Eine ungeschützte Liste wird absichtlich nicht
    übernommen — sie könnte manipuliert sein.
* **Prüfschlüssel nie aus der Datenbank geglaubt.** Der angezeigte
  Prüfschlüssel wird aus dem (geschützten) geheimen Teil abgeleitet.
* **Erster Schlüssel atomar.** Zwei gleichzeitige erste Aufrufe erzeugen
  nicht mehr zwei verschiedene Unterschriftsschlüssel.
* **Datensparsam:** Die Export-Datei enthält **keine E-Mail und keine
  Anschrift** mehr. Für den IBAN-Vergleich in der App genügt ein
  pseudonymes Kürzel je Person (nicht auf das Konto zurückzurechnen).

## Geprüft
* Server: 53 Prüfungen (neu: CSRF ohne Nonce, untergeschobene und
  veränderte Liste, untergeschobener Prüfschlüssel, Tresor-Schlüssel in der
  DB, keine E-Mail/Anschrift, Zurücksetzen nur bei kaputter Liste).
* Browser: 17 Prüfungen (neu: manipulierte Liste → Meldung + Zurücksetzen).
* Gegenproben: 6 neue Regeln absichtlich gebrochen — jede Prüfung wurde rot.
