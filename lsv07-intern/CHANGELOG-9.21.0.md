# Interner Bereich 9.21.0: Personen als Tabelle, Massenbearbeitung

Unter **Admin → Personen** gibt es den Knopf **„Tabelle“**. Er zeigt alle
Personen mit ihren Daten in einer Tabelle, direkt bearbeitbar. Nur für
Admins.

## Was in der Tabelle steht

* **Person:** Vorname, Nachname, Geburtsdatum, Geschlecht, E-Mail, Telefon,
  DSV-ID, Mitgliedsnummer, Aktiv, Notizen.
* **Schwimmer:** Attest bis, Datenschutz, Notizen.
* **Trainer:** E-Mail geschäftlich, Trainervertrag, Führungszeugnis vom,
  Verhaltenskodex, Datenschutz, Rettungsschwimmer bis, Trainerlizenz,
  Lizenznummer, Lizenz gültig bis.
* **Triathlon:** Notizen.
* **Zuordnung (nur lesen):** Sparten/Rollen, Mannschaften (mit Haupt- und
  Zusatz-Mannschaft), WordPress-Konto, Notfallkontakte.
* Felder, zu denen die Person keinen Datensatz hat (z. B. Trainer-Felder
  bei einer Schwimmerin), stehen als „–“ mit Grund.
* **Bankdaten und Adresse stehen bewusst nicht in der Tabelle.** Sie
  werden dafür weder geladen noch geschrieben.
* Spaltengruppen lassen sich ein- und ausblenden. Die Wahl merkt sich
  der Browser.
* Suche und Filter (Sparte, Rolle) gelten auch für die Tabelle.
* **Handy:** Die Tabelle scrollt waagrecht in sich, die Seite nicht.

## Bearbeiten und speichern

* Geänderte Zellen werden **blau markiert**. Oben zählt „Speichern (n)“
  die Änderungen. Wer einen Wert zurücksetzt, hebt die Markierung auf.
* **„Speichern“ zeigt vorher eine Übersicht**, welche Felder bei wem
  geändert werden. **„Verwerfen“** nimmt alles zurück.
* **Alles oder nichts:** Der Server prüft jeden Wert (Pflichtfelder,
  E-Mail, echtes Datum, Geburtsdatum nicht in der Zukunft, Längen,
  Notizen ohne HTML). Ist etwas falsch, wird **nichts** gespeichert. Das
  Feld wird rot markiert und nennt den Grund, die Änderungen bleiben
  stehen.
* **Konflikt:** Hat jemand eine Person inzwischen anderswo geändert,
  wird nicht überschrieben. Die Zeile wird markiert mit der Bitte, neu zu
  laden.
* Wer die Tabelle mit ungespeicherten Änderungen verlässt (Ansicht
  wechseln oder Seite schliessen), wird gefragt.

## Überall dieselben Daten

Bisher lagen Name, Geburtsdatum usw. doppelt: in der Personenverwaltung und
im Schwimmer-, Trainer- oder Triathlon-Datensatz. Die Meldung las
z. B. das Geburtsdatum vom Schwimmer.

* **Name, Geburtsdatum, E-Mail, Telefon, DSV-ID und Aktiv werden beim
  Speichern überall mitgeschrieben.** Beim Trainer wird der Name wie im
  Trainer-Dialog als „Vorname Nachname“ geführt.
* **Weichen die Werte heute schon ab, ist die Zelle gelb umrandet** und
  nennt den anderen Wert. Der Knopf **⇄** trägt den Wert der Person
  überall ein.
* Schwimmer brauchen weiter ein Geburtsdatum. Leeren wird abgelehnt.

## Massenaktionen

Personen mit dem Häkchen vorn auswählen (oder „alle angezeigten“), dann:

* **Aktiv / inaktiv setzen.** Das gilt auch im Schwimmer-, Trainer- und
  Triathlon-Datensatz.
* **Mannschaft zuweisen / entfernen** (je Sparte und Rolle), auch in den
  Datensätzen, die der Rest des Plugins liest:
  * **Schwimmer:** Ohne Mannschaft wird sie Hauptmannschaft, sonst
    Zusatz-Mannschaft.
  * **Hauptmannschaft entfernen:** Eine Zusatz-Mannschaft rückt nach. Gibt
    es keine, wird die Person übersprungen und genannt. So bleibt niemand
    ohne Mannschaft.
  * **Trainer und Triathlon:** Die jeweiligen Zuordnungen werden
    eingetragen bzw. entfernt.
  * Hat eine Person keinen passenden Datensatz, steht sie nur in der
    Personenverwaltung. Die Meldung sagt das.
* **Sparte/Rolle zuweisen / entfernen.** Beim Entfernen gehen auch die
  Mannschaften dieser Rolle in der Personenverwaltung weg. Bestehende
  Schwimmer- oder Trainer-Datensätze bleiben, zum Stilllegen gibt es
  „inaktiv“.
* Vorher kommt eine Rückfrage mit Aktion und Anzahl. Ausgeführt wird
  alles oder nichts.
* Solange Änderungen in der Tabelle offen sind, ist die Massenaktion
  gesperrt (erst speichern oder verwerfen).

## Protokoll und Sicherheit

* Nur Admins, Nonce Pflicht. Jede Speicherung und jede Massenaktion steht
  im Protokoll. Das Protokoll nennt **nur die Felder, nicht die Werte**.
* Höchstens 500 Zeilen je Speichern, 2000 Personen je Massenaktion.
  Unbekannte Felder und Aktionen werden abgelehnt.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Server gegen echtes WordPress 6.8.3: nur Admin, Daten aus allen Datensätzen, Abweichungen, keine Bankdaten/Adresse, Speichern mit Abgleich (Schwimmer, Trainer), Protokoll ohne Werte, alle Prüfregeln, alles oder nichts, Konflikt, Grenzen, alle Massenaktionen inkl. Haupt-/Zusatz-Mannschaft, Trainer, Triathlon, „ohne Datensatz“ | 51 |
| Browser: Spalten, leere Felder, Markieren und Zurücksetzen, Abweichung und ⇄ (mit Fokus), Suche behält Änderungen, Übersicht, gesendete Daten, Fehler und Konflikt markiert, Erfolg, Auswahl und Massenaktion, Spaltenwahl bleibt, Rückfrage beim Verlassen, Handy | 32 |

Der Test fand einen echten Fehler: Stimmte der Wert in der
Personenverwaltung schon und wich nur der Schwimmer-Datensatz ab, wurde
beim Speichern nicht angeglichen. Das ist behoben.

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **37 von 37 rot**, nach dem Zurücksetzen wieder
grün. Im ersten Lauf zeigte sich eine zufällige Prüfung: Die Nummer der
Triathlon-Gruppe konnte zufällig auch als Schwimm-Mannschaft existieren.
Der Test erzwingt jetzt eine eindeutige Nummer, danach lief die ganze
Gegenprobe erneut.

Bisherige Prüfungen grün: Oberfläche 210, Meldungstexte 79, DSV8 36 + 51
+ 20 + 17, Abschnitte 14 + 44 + 17, „Wir starten“ 16 + 29.

Die Fusion doppelter Personen (mit Rückgängig für 30 Tage) folgt als
eigener Schritt in 9.22.0.
