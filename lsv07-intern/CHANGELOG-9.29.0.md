# Interner Bereich 9.29.0: Export für die Power App

Neuer Admin-Punkt **Admin → Daten einlesen → Power-App-Export**, nur für
die WordPress-Administration. Er erstellt eine Datei mit allen Daten des
internen Bereichs, schon umgerechnet auf die Listen der neuen Power App
(siehe `powerapp/KONZEPT.md`). Eingespielt wird die Datei mit dem
Browser-Skript auf der SharePoint-Site.

## Umrechnung

* **Personen aller Sparten zusammengeführt:**
  * Grundlage ist die zentrale Personen-Tabelle. Über die Verknüpfungen
    der Migration 6.6.0 kommen die Angaben aus den alten Tabellen dazu:
    Notizen, Datenschutz-Einwilligung, Attest-Datum.
  * Was nicht verknüpft ist, wird eine eigene Person.
  * Fitness-Personen haben keine Verknüpfung. Sie werden nur bei exakt
    gleichem Vor- und Nachnamen und Geburtsdatum (Sportler) bzw. gleichem
    WordPress-Konto (Trainer) zusammengeführt. Jede Zusammenführung steht
    in der Vorschau.
* **Ein Modell für alle Sparten:** Gruppen, Trainingszeiten und
  Anwesenheit von Schwimmen, Triathlon und Fitness kommen in je eine
  Liste.
* **Status:** Die Anwesenheit kennt anwesend, abwesend und entschuldigt
  („krank“ und „beurlaubt“ werden zu entschuldigt). Das Mannschaftsbuch
  behält seine sechs Zustände.
* **Verknüpfungen bleiben erhalten.** Konten erscheinen als WordPress-Konto
  und werden beim Einspielen den Microsoft-365-Konten zugeordnet.
  Abrechnungen, Bankdaten, Tickets und Trainingspläne gehören danach der
  richtigen Person.
* **Trainingspläne:** Die Gliederung steht als Ganzes in einem Feld,
  Intensitäten und Umfang zusätzlich für die Filter.
* **Tickets:** Die Kommentare werden zum Verlauf, Anhänge werden
  mitgenommen.
* **Abrechnung:** Genehmigung und Zahlung kommen als Einträge ins
  Prüfprotokoll.

## Nicht enthalten (Entscheid des Vereins)

* Reflexionsbögen
* Attest-Scans: nur das Ablaufdatum wird übernommen. Meldungen bekommen
  nur „Attest gültig zum Wettkampf ja/nein“.
* Profilbilder
* IP-Adressen im Protokoll
* Migrations- und Fusionsprotokolle

## Sicherheit

* Nur die WordPress-Administration darf exportieren, und nur mit dem
  eigenen WordPress-Passwort. Nach 5 Fehlversuchen sind 15 Minuten Pause.
* Die Datei ist mit einem eigenen Export-Passwort verschlüsselt
  (mindestens 12 Zeichen):
  * AES-256-GCM
  * Schlüssel per PBKDF2-SHA256 mit 310.000 Runden
* Die Datei entsteht nur für den Download, auf dem Server bleibt nichts
  liegen.
* Der Export wird protokolliert.
* Vorschau: Zahl der Einträge je Liste, Zahl der Dateien und der
  zuzuordnenden Konten, dazu Hinweise.

## Geprüft

* **Export gegen das Listenschema** (30 Prüfungen):
  * jede Zeile mit Typ, Pflichtfeld und Wahlwerten;
  * jeder Verweis zeigt auf einen vorhandenen Eintrag;
  * Sonderfälle der Personenzusammenführung;
  * kein Klartext in der Datei, falsches Passwort.
* **Oberfläche:** 6 Prüfungen.
* **Trainingsplan-Suiten unverändert grün:** 74 + 84 + 76 + 85.
