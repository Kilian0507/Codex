# Interner Bereich 9.22.0: Doppelte Personen zusammenführen

Unter **Admin → Personen** gibt es den Knopf **„Doppelte zusammenführen“**.
Nur für Admins.

## Vorschläge

Der Dialog schlägt mögliche Doppelungen vor, jeweils mit Grund:

* **gleicher Name und Geburtstag** (Umlaute, Akzente und Gross-/Klein-
  schreibung egal), oder gleicher Name, wenn einer kein Geburtsdatum hat;
* **gleiche DSV-ID**;
* **gleiche E-Mail**.

Namensvetter mit verschiedenem Geburtstag werden nicht vorgeschlagen. Zwei
Personen lassen sich auch von Hand wählen.

## Vorschau

Bevor etwas passiert, zeigt die Vorschau:

* **Feld für Feld, welche Angabe bleibt.** Vorbelegt ist der Wert der
  bleibenden Person, ist der leer, der der zweiten. Gleiche Werte stehen
  ohne Wahl.
* **WordPress-Konto:** Haben beide eins, wird gewählt, welches bleibt. Das
  andere Konto wird nie gelöscht, es ist danach nur keiner Person mehr
  zugeordnet.
* **Datensätze:** ob beide einen Schwimmer-, Trainer- oder Triathlon-
  Datensatz haben (sie werden vereinigt) oder nur die zweite (er geht
  über).
* **Was übernommen wird**, mit Anzahl, und wie Doppelungen gelöst werden.
* **„Tauschen“** dreht um, welche Person bleibt.

## Was beim Zusammenführen passiert

Alles läuft in **einer Transaktion**: ganz oder gar nicht. Die bleibende
Person übernimmt **alles** von der zweiten:

* Rollen und Mannschaften (Personenverwaltung und Schwimmer-Zusatz-
  Mannschaften). Die Hauptmannschaft der zweiten wird Zusatz-Mannschaft.
* Anwesenheiten im Training, bei Wettkämpfen und im Mannschaftsbuch,
  Mannschaftsbuch-Einträge, Wettkampf-Meldungen, Bestzeiten, Abzeichen,
  Notfallkontakte, Dateien (Atteste u. a.), Reflexionsbögen.
* Als Trainer: betreute Mannschaften, Anwesenheiten, Ausschlüsse,
  Springer-Einsätze, Abrechnungen, Bankdaten.
* Triathlon: Gruppen und Anwesenheiten.
* **SwimView** (falls installiert): persönliche Nachrichten, Gelesen-
  Vermerke, Zugangscode. Die Anmeldungen der zweiten Person enden, sie
  meldet sich neu an.

Bei zwei Schwimmer- oder Trainer-Datensätzen bleibt der der bleibenden
Person. Leere Felder werden aus dem anderen gefüllt. Bei Daten (Attest,
Führungszeugnis, Lizenz) gilt das **spätere**, bei Ja/Nein „ja“, wenn eins
„ja“ ist. **Notizen** werden zusammengefügt. Die gewählten Personendaten
werden überall eingetragen, wie in der Tabelle (9.21.0).

**Doppelungen** (beide haben denselben Eintrag):

* **Reine Zuordnungen** (Mannschaft, Rolle, Abzeichen, Ausschluss,
  Springer, Gelesen): einer reicht, es geht nichts verloren.
* **Anwesenheit** im selben Training, Wettkampf oder Mannschaftsbuch-Tag:
  der Eintrag der bleibenden Person gilt.
* **Bestzeit** auf derselben Strecke: die **schnellere** bleibt.
* **Start** im selben Wettkampf derselben Meldung: kein doppelter Start.
* **Atteste:** Nur eins bleibt „aktuell“, das der bleibenden Person.
* **Bankdaten** bei beiden: die der bleibenden Person.
* **Abrechnung im selben Quartal** oder **Reflexionsbogen in derselben
  Saison** **sperren** die Zusammenführung. Geld und Texte der Sportler
  werden nicht automatisch vereinigt, erst klären, dann zusammenführen.

**Schutz:**

* Hat sich zwischen Vorschau und Ausführen etwas geändert, wird
  abgelehnt.
* Jeder Wert wird geprüft. Schwimmer brauchen ein Geburtsdatum.
* Ein fremdes WordPress-Konto lässt sich nicht unterschieben.

## Rückgängig, 30 Tage

* Jeder einzelne Schritt (geänderte Spalte, gelöschte oder neue Zeile)
  steht in einer **Rückgängig-Sicherung**. Sie enthält Daten der
  gelöschten Person und liegt darum **verschlüsselt im Tresor**
  (AES-256-GCM, an die Zusammenführung gebunden). Kann der Tresor nicht
  verschlüsseln, wird **nicht** zusammengeführt.
* Unter **„Letzte Zusammenführungen“** steht bei jeder noch offenen
  **„Rückgängig“** mit Frist.
* **Zurücknehmen** stellt jede betroffene Zeile wieder her. Was seit der
  Zusammenführung an der bleibenden Person geändert wurde, bleibt
  erhalten. Die Meldung sagt, wie viele solche Änderungen beibehalten
  wurden.
* **Nach 30 Tagen, nach dem Zurücknehmen und bei einer
  Datenschutz-Löschung wird die Sicherung gelöscht.** Übrig bleibt nur
  der Vermerk, wer wann wen zusammengeführt hat. Aufgeräumt wird täglich.
* Zusammenführen und Zurücknehmen stehen im Protokoll.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Server gegen echtes WordPress 6.8.3: Vorschläge (Name+Geburtstag, E-Mail, kein Namensvetter), Vorschau mit Zählung und Regeln, Sperre (Abrechnung), alle Ablehnungen ohne Änderung, Zusammenführen mit jeder Doppelungs-Regel, Datensätze vereinigt, Trainer-Eintrag mit zufällig gleicher Nummer unberührt, SwimView, Sicherung verschlüsselt, **Zurücknehmen stellt jede betroffene Zeile genau wieder her**, spätere Änderungen bleiben, Frist, Trainer mit Bankdaten, Datenschutz-Löschung | 55 |
| Browser: Vorschläge, Liste mit Frist, dieselbe Person zweimal, Vorschau mit Vorbelegung, gleiche Werte, Hinweise, gesendete Wahl samt Konto und Stand, Fehler, Neuladen, Tauschen, gesperrt, ohne Tresor, Rückgängig, Handy | 23 |

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **42 von 42 rot**, nach dem Zurücksetzen wieder
grün. Im ersten Lauf zeigte das Prüfskript nur die letzten 20 Zeilen.
Kippte ein Bruch viele Prüfungen auf einmal, fiel die erwartete Zeile
heraus. Das Skript zeigt jetzt alle Fehlerzeilen, danach lief die ganze
Gegenprobe erneut.

Bisherige Prüfungen grün: Personen-Tabelle 51 + 32, Oberfläche 210,
Meldungstexte 79, DSV8, Abschnitte, „Wir starten“. Der alte
Datenschutz-Test zeigt mit und ohne diese Version dieselben 5 Fehler:
Sie betreffen die früher gelöschten Nachrichten, der Test ist dort
veraltet.
