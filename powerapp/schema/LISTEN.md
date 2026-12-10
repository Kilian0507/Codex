# Listen der LSV07-Power-App

51 Listen/Bibliotheken, erzeugt aus `listen.py`.

## Saisons (`Saisons`)

Saisons mit Zeitraum; Trainingszeiten hängen an einer Saison.

* Rechte: Trainer lesen, Vorstand bearbeitet
* Titel-Feld: Name der Saison

| Spalte | intern | Typ |
|---|---|---|
| Beginn | Start | datum Pflicht |
| Ende | Ende | datum |
| Aktiv | Aktiv | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Aktiv, AltID

## Mannschaften und Gruppen (`Gruppen`)

Mannschaften (Schwimmen) und Gruppen (Triathlon, Fitness) in einer Liste.

* Rechte: Trainer lesen, Vorstand bearbeitet
* Titel-Feld: Name

| Spalte | intern | Typ |
|---|---|---|
| Sparte | Sparte | wahl (Schwimmen, Triathlon, Fitness) Pflicht |
| Sortierung | Sortierung | zahl |
| Aktiv | Aktiv | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Sparte, AltID

## Konfiguration (`Konfiguration`)

Einstellungen wie Kilometerpauschale, Mail-Vorlagen, Mahnfristen.

* Rechte: Trainer lesen, Vorstand bearbeitet
* Titel-Feld: Schlüssel

| Spalte | intern | Typ |
|---|---|---|
| Wert | Wert | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: AltID

## Personen (`Personen`)

Alle Sportler und Trainer aller Sparten (vorher mv_swimmers, lsv07i_trainer, tri_*, fit_*, lsv07i_personen).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Anzeigename „Nachname, Vorname“

| Spalte | intern | Typ |
|---|---|---|
| Vorname | Vorname | text Pflicht |
| Nachname | Nachname | text Pflicht |
| Geburtsdatum | Geburtsdatum | datum |
| Geschlecht | Geschlecht | wahl (w, m, d) |
| DSV-ID | DSVID | text |
| Mitgliedsnummer | Mitgliedsnummer | text |
| M365-Konto (nur Trainer/Vorstand) | Konto | person |
| Trainer | IstTrainer | janein |
| Sparten | Sparten | wahl (Schwimmen, Triathlon, Fitness) mehrfach |
| Notizen | Notizen | note |
| Datenschutz-Einwilligung liegt vor | Datenschutz | janein |
| Aktiv | Aktiv | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Nachname, Aktiv, IstTrainer, DSVID, AltID

## Gruppenzugehörigkeit (`PersonGruppe`)

Wer ist in welcher Mannschaft/Gruppe — als Sportler oder Trainer.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Person | Person | lookup → Personen Pflicht |
| Gruppe | Gruppe | lookup → Gruppen Pflicht |
| Rolle | Rolle | wahl (Sportler, Trainer) Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, Gruppe, Rolle, AltID

## Kontakte (vertraulich) (`Kontakte`)

Notfall-/Elternkontakte. Trainer sehen die Kontakte ihrer Mannschaft über einen Ablauf (protokolliert).

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: Name des Kontakts

| Spalte | intern | Typ |
|---|---|---|
| Sportler | Person | lookup → Personen Pflicht |
| Telefon | Telefon | text |
| E-Mail | EMail | text |
| Sortierung | Sortierung | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, AltID

## Atteste (vertraulich) (`Atteste`)

Nur das Ablaufdatum des Attests (kein Scan). Status für Trainer über einen Ablauf.

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Sportler | Person | lookup → Personen Pflicht |
| Gültig bis | GueltigBis | datum Pflicht |
| Zuletzt erinnert am | ErinnertAm | zeitpunkt |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, GueltigBis, AltID

## Trainer-Nachweise (vertraulich) (`TrainerNachweise`)

Vertrag, Führungszeugnis, Verhaltenskodex, Lizenz, Rettungsschwimmer.

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Trainer | Person | lookup → Personen Pflicht |
| Trainervertrag | Trainervertrag | janein |
| Führungszeugnis vom | Fuehrungszeugnis | datum |
| Verhaltenskodex unterschrieben | Verhaltenskodex | janein |
| Datenschutzerklärung unterschrieben | Datenschutz | janein |
| Rettungsschwimmer gültig bis | Rettungsschwimmer | datum |
| Trainerlizenz | Trainerlizenz | janein |
| Lizenznummer | Lizenznummer | text |
| Lizenz gültig bis | LizenzGueltig | datum |
| E-Mail privat | EMailPrivat | text |
| Telefon | Telefon | text |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, AltID

## Trainer-Bankdaten (`TrainerBank`)

IBAN, Anschrift, Stundensatz — jeder Trainer sieht nur seine eigenen, der Vorstand alle.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: Empfänger

| Spalte | intern | Typ |
|---|---|---|
| Trainer | Person | lookup → Personen Pflicht |
| IBAN | IBAN | text |
| BIC | BIC | text |
| Straße | Strasse | text |
| PLZ | PLZ | text |
| Ort | Ort | text |
| Stundensatz | Stundensatz | waehrung |
| Vorbereitungszeit abrechnen | VorbereitungAktiv | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, AltID

## Trainingszeiten (`Trainingszeiten`)

Wöchentliche Trainingszeiten je Gruppe und Saison (alle Sparten).

* Rechte: Trainer lesen, Vorstand bearbeitet
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Saison | Saison | lookup → Saisons Pflicht |
| Gruppe | Gruppe | lookup → Gruppen Pflicht |
| Wochentag (1 = Mo) | Wochentag | zahl Pflicht |
| Von (HH:MM) | Von | text Pflicht |
| Bis (HH:MM) | Bis | text Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Saison, Gruppe, AltID

## Trainingsausfall (`Trainingsausfall`)

Ausfall eines Trainings an einem Tag.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Grund

| Spalte | intern | Typ |
|---|---|---|
| Trainingszeit | Trainingszeit | lookup → Trainingszeiten Pflicht |
| Datum | Datum | datum Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Datum, Trainingszeit, AltID

## Anwesenheit (`Anwesenheit`)

Ein erfasstes Training (alle Sparten).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Kommentar

| Spalte | intern | Typ |
|---|---|---|
| Gruppe | Gruppe | lookup → Gruppen Pflicht |
| Trainingszeit | Trainingszeit | lookup → Trainingszeiten |
| Datum | Datum | datum Pflicht |
| Ausgefallen | Ausgefallen | janein |
| Ausfallgrund | Ausfallgrund | text |
| Herkunft (alte ID) | AltID | text |

Indiziert: Datum, Gruppe, Trainingszeit, AltID

## Anwesenheit – Einträge (`AnwesenheitEintrag`)

Status je Person und Training.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Training | Anwesenheit | lookup → Anwesenheit Pflicht |
| Person | Person | lookup → Personen Pflicht |
| Rolle | Rolle | wahl (Sportler, Trainer) |
| Status | Status | wahl (anwesend, abwesend, entschuldigt) |
| Herkunft (alte ID) | AltID | text |

Indiziert: Anwesenheit, Person, AltID

## Anwesenheit – Ausschlüsse (`AnwesenheitAusschluss`)

Trainer, die bei einer Trainingszeit nicht in der Anwesenheit erscheinen sollen.

* Rechte: Trainer lesen, Vorstand bearbeitet
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Trainingszeit | Trainingszeit | lookup → Trainingszeiten Pflicht |
| Trainer | Person | lookup → Personen Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Trainingszeit, AltID

## Springer (`Springer`)

Springer-Einträge: Trainer übernimmt ein Training.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Trainingszeit | Trainingszeit | lookup → Trainingszeiten Pflicht |
| Datum | Datum | datum Pflicht |
| Trainer | Person | lookup → Personen Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Datum, Person, AltID

## Mannschaftsbuch – Tage (`MBTag`)

Ein Trainingstag im Mannschaftsbuch mit Dokumentation und Bahnbelegung.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Datum | Datum | datum Pflicht |
| Training | Anwesenheit | lookup → Anwesenheit |
| Dokumentation | Dokumentation | note |
| Bahnen (JSON) | Bahnen | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: Gruppe, Datum, AltID

## Mannschaftsbuch – Anwesenheit (`MBAnwesenheit`)

Anwesenheit mit Verspätung je Schwimmer und Tag.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Tag | Tag | lookup → MBTag Pflicht |
| Schwimmer | Person | lookup → Personen Pflicht |
| Status | Status | wahl (anwesend, abwesend, krank, entschuldigt, beurlaubt, unentschuldigt) |
| Verspätung (Min.) | Verspaetung | zahl |
| Grund der Verspätung | VerspaetungGrund | text |
| Herkunft (alte ID) | AltID | text |

Indiziert: Tag, Person, AltID

## Mannschaftsbuch – Vermerke (`MBEintrag`)

Vermerke und Aufgaben zu Schwimmern.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Tag | Tag | lookup → MBTag |
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Schwimmer | Person | lookup → Personen |
| Art | Art | wahl (vermerk, aufgabe) |
| Kategorie | Kategorie | text |
| Text | Text | note |
| Erledigt | Erledigt | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Gruppe, Person, Tag, AltID

## Wettkämpfe (`Wettkaempfe`)

Wettkämpfe; freigegebene erscheinen (ohne Personendaten) auf der Website.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Name

| Spalte | intern | Typ |
|---|---|---|
| Ort | Ort | text |
| Von | Von | datum Pflicht |
| Bis | Bis | datum Pflicht |
| Meldeschluss | Meldeschluss | zeitpunkt |
| Pauschale je Abschnitt | Pauschale | waehrung |
| Mannschaften | Gruppen | lookup → Gruppen mehrfach |
| Freigegeben | Freigegeben | janein |
| Ohne Ausschreibung | OhneAusschreibung | janein |
| Freigegeben von | FreigegebenVon | person |
| Freigegeben am | FreigegebenAm | zeitpunkt |
| Mail Freigabe gesendet | MailFreigabe | janein |
| Mail Meldeergebnis gesendet | MailMeldeergebnis | janein |
| Mail Protokoll gesendet | MailProtokoll | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Von, Freigegeben, AltID

## Wettkampf – Tage (`WettkampfTage`)

Tage eines Wettkampfs mit geplanten Abschnitten.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Wettkampf | Wettkampf | lookup → Wettkaempfe Pflicht |
| Datum | Datum | datum Pflicht |
| Abschnitte geplant | AbschnittePlan | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Wettkampf, AltID

## Wettkampf – Anwesenheit (`WettkampfAnwesenheit`)

Erfasste Teilnahme je Wettkampftag und Mannschaft.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Wettkampftag | Tag | lookup → WettkampfTage Pflicht |
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Tag, AltID

## Wettkampf – Anwesenheit Einträge (`WettkampfAnwEintrag`)

Teilnahme je Person mit Abschnitten.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Wettkampf-Anwesenheit | WkAnwesenheit | lookup → WettkampfAnwesenheit Pflicht |
| Person | Person | lookup → Personen Pflicht |
| Rolle | Rolle | wahl (Sportler, Trainer) |
| Status | Status | wahl (anwesend, abwesend, entschuldigt) |
| Abschnitte | Abschnitte | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: WkAnwesenheit, Person, AltID

## Wettkampf – Links (`WettkampfLinks`)

Frei benannte Links (erscheinen öffentlich bei freigegebenen Wettkämpfen).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Titel

| Spalte | intern | Typ |
|---|---|---|
| Wettkampf | Wettkampf | lookup → Wettkaempfe Pflicht |
| Adresse | Adresse | url Pflicht |
| Sortierung | Sortierung | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Wettkampf, AltID

## Wettkampf – Erinnerungen (`WettkampfErinnerung`)

Wer zu einem Wettkampf erinnert werden will.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: E-Mail

| Spalte | intern | Typ |
|---|---|---|
| Wettkampf | Wettkampf | lookup → Wettkaempfe Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Wettkampf, AltID

## Wettkampf – Mail-Empfänger (vertraulich) (`WettkampfMailEmpfaenger`)

Feste Empfänger für Freigabe-Anfragen und Erinnerungen.

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: E-Mail

| Spalte | intern | Typ |
|---|---|---|
| Freigabe-Anfrage | Freigabeanfrage | janein |
| Erinnerung Meldeergebnis | ErinnerungMeldeergebnis | janein |
| Erinnerung Protokoll | ErinnerungProtokoll | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: AltID

## Wettkampf-Dokumente (`WettkampfDokumente`) — Bibliothek

Ausschreibung, Meldeergebnis, Protokoll (Bibliothek).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Dateiname

| Spalte | intern | Typ |
|---|---|---|
| Wettkampf | Wettkampf | lookup → Wettkaempfe Pflicht |
| Typ | Typ | wahl (ausschreibung, meldeergebnis, protokoll, sonstiges) |
| Herkunft (alte ID) | AltID | text |

Indiziert: Wettkampf, AltID

## Wettkampf – Wettkampfliste (`WettkampfListe`)

Die einzelnen Wettkämpfe (Nr., Strecke, Jahrgänge, Pflichtzeiten) einer Veranstaltung — aus der DSV7-Ausschreibung oder von Hand.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Veranstaltung | Wettkampf | lookup → Wettkaempfe Pflicht |
| Nr. | Nr | text |
| Art (V/Z/F/E) | Art | text |
| Abschnitt | Abschnitt | text |
| Strecke | Strecke | text |
| Staffel | IstStaffel | janein |
| Geschlecht (M/W/X/D) | Geschlecht | text |
| Jahrgang von | JgVon | zahl |
| Jahrgang bis | JgBis | zahl |
| Wertungen (JSON) | Wertungen | note |
| Pflichtzeiten (JSON) | Pflicht | note |
| Sortierung | Sortierung | zahl |
| Quelle (dsv7/hand) | Quelle | text |
| Herkunft (alte ID) | AltID | text |

Indiziert: Wettkampf, AltID

## Meldungen (`Meldungen`)

Meldung einer Mannschaft zu einem Wettkampf.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Wettkampf | Wettkampf | lookup → Wettkaempfe Pflicht |
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Abschnitte | Abschnitte | zahl |
| Wettkampfnummern | Wettkampfnummern | zahl |
| Nicht gewählte Wettkämpfe (JSON) | OhneWk | note |
| Abschnitte, in denen jemand nicht startet (JSON) | AbschnitteAus | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: Wettkampf, Gruppe, AltID

## Meldung – Starts (`MeldungStarts`)

Einzelne Starts (auch Staffeln) einer Meldung.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Meldung | Meldung | lookup → Meldungen Pflicht |
| Schwimmer | Person | lookup → Personen |
| Staffel | IstStaffel | janein |
| Name (wie gemeldet) | Name | text |
| Jahrgang | Jahrgang | zahl |
| Abschnitt | Abschnitt | text |
| Wettkampf-Nr. | WettkampfNr | text |
| Strecke | Strecke | text |
| Meldezeit | Meldezeit | text |
| Attest gültig zum Wettkampf | AttestOk | janein |
| Sortierung | Sortierung | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Meldung, Person, AltID

## Bestzeiten (`Bestzeiten`)

Bestzeiten je Schwimmer und Strecke.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Schwimmer | Person | lookup → Personen |
| Mannschaft | Gruppe | lookup → Gruppen |
| Name (wie importiert) | Name | text |
| Strecke | Strecke | text Pflicht |
| Zeit | Zeit | text |
| Zeit in Sekunden | Sekunden | zahl |
| Importiert am | ImportiertAm | zeitpunkt |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, Gruppe, Strecke, AltID

## Abzeichen (`Abzeichen`)

Abzeichen je Mannschaft mit Bild.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Name

| Spalte | intern | Typ |
|---|---|---|
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Bild | Bild | bild |
| Sortierung | Sortierung | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Gruppe, AltID

## Abzeichen – Vergabe (`AbzeichenVergabe`)

Wer hat welches Abzeichen wann bekommen.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Abzeichen | Abzeichen | lookup → Abzeichen Pflicht |
| Schwimmer | Person | lookup → Personen Pflicht |
| Vergeben am | VergebenAm | datum |
| Herkunft (alte ID) | AltID | text |

Indiziert: Abzeichen, Person, AltID

## Schwimmer-Dokumente (`SchwimmerDokumente`) — Bibliothek

Dokumente zu Schwimmern außer Attesten (Bibliothek).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Dateiname

| Spalte | intern | Typ |
|---|---|---|
| Schwimmer | Person | lookup → Personen Pflicht |
| Art | Art | text |
| Kommentar | Kommentar | text |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, AltID

## Trainingspläne (`Trainingsplaene`)

Pläne mit Gliederung; die Zeilen stehen als JSON im Feld „Inhalt“ (ein Speichern = ein Eintrag).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Titel

| Spalte | intern | Typ |
|---|---|---|
| Inhalt (JSON: Abschnitte, Serien, Sessions) | Inhalt | note |
| Freigegeben | Freigegeben | janein |
| Als Vorlage | IstVorlage | janein |
| Schlagworte | Schlagworte | text |
| Intensitäten (für den Filter) | Intensitaeten | text |
| Umfang (m) | UmfangM | zahl |
| Im Papierkorb seit | GeloeschtAm | zeitpunkt |
| Herkunft (alte ID) | AltID | text |

Indiziert: Freigegeben, IstVorlage, GeloeschtAm, AltID

## Trainingsplan – Session-Vorlagen (`TPVorlagen`)

Wiederverwendbare Sessions.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Strecke

| Spalte | intern | Typ |
|---|---|---|
| Anzahl | Anzahl | text |
| Beschreibung | Beschreibung | note |
| Ausrüstung | Ausruestung | text |
| Kommentar | Kommentar | note |
| Videos | Videos | note |
| Werkzeuge | Werkzeuge | text |
| Abgang (s) | Abgang | zahl |
| Intensität | Intensitaet | text |
| Freigegeben | Freigegeben | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Freigegeben, AltID

## Trainingsplan-Dateien (`TPDateien`) — Bibliothek

PDFs zu Trainingsplänen (Bibliothek).

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: Dateiname

| Spalte | intern | Typ |
|---|---|---|
| Trainingsplan | Plan | lookup → Trainingsplaene Pflicht |
| Sortierung | Sortierung | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Plan, AltID

## Trainingsplan – Planung (`TPZuordnung`)

Welcher Plan an welchem Tag für welche Mannschaft.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Trainingsplan | Plan | lookup → Trainingsplaene Pflicht |
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Datum | Datum | datum Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Gruppe, Datum, Plan, AltID

## Trainingsplan – Wochenziele (`TPZiel`)

Soll-Umfang je Mannschaft und Woche.

* Rechte: Trainer + Vorstand bearbeiten
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Mannschaft | Gruppe | lookup → Gruppen Pflicht |
| Woche (Montag) | Woche | datum Pflicht |
| Meter | Meter | zahl |
| Herkunft (alte ID) | AltID | text |

Indiziert: Gruppe, Woche, AltID

## Abrechnungen (`Abrechnungen`)

Quartalsabrechnung je Trainer und Bereich.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Trainer | Person | lookup → Personen Pflicht |
| Bereich | Bereich | wahl (Schwimmen, Triathlon, Fitness) |
| Quartal | Quartal | wahl (Q1, Q2, Q3, Q4) Pflicht |
| Jahr | Jahr | zahl Pflicht |
| Status | Status | wahl (entwurf, eingereicht, zurueckgegeben, genehmigt, bezahlt) |
| Kommentar | Kommentar | note |
| Eingereicht am | EingereichtAm | zeitpunkt |
| Rückgabegrund | Rueckgabegrund | note |
| Stundensatz (fest) | SatzFest | waehrung |
| Gesamt (fest) | GesamtFest | waehrung |
| Archiviert | Archiviert | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Person, Jahr, Status, AltID

## Abrechnung – Trainingstage (`AbrTrainingstage`)

Trainingsstunden einer Abrechnung.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: Mannschaft

| Spalte | intern | Typ |
|---|---|---|
| Abrechnung | Abrechnung | lookup → Abrechnungen Pflicht |
| Datum | Datum | datum Pflicht |
| Stunden | Stunden | zahl |
| Stunden laut Plan | StundenPlan | zahl |
| Quelle | Quelle | wahl (anwesenheit, springer, manuell) |
| Training | Anwesenheit | lookup → Anwesenheit |
| Begründung | Begruendung | note |
| Vorbereitung | Vorbereitung | janein |
| Manuell entfernt | Geloescht | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Abrechnung, AltID

## Abrechnung – Fahrtkosten (`AbrKilometer`)

Kilometer einer Abrechnung.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: Beschreibung

| Spalte | intern | Typ |
|---|---|---|
| Abrechnung | Abrechnung | lookup → Abrechnungen Pflicht |
| Datum | Datum | datum |
| Kilometer | Km | zahl |
| Tage | Tage | zahl |
| Satz je km | Satz | zahl |
| Betrag | Betrag | waehrung |
| Herkunft (alte ID) | AltID | text |

Indiziert: Abrechnung, AltID

## Abrechnung – Sonstiges (`AbrSonder`)

Sonderstunden einer Abrechnung.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: Beschreibung

| Spalte | intern | Typ |
|---|---|---|
| Abrechnung | Abrechnung | lookup → Abrechnungen Pflicht |
| Datum | Datum | datum |
| Stunden | Stunden | zahl |
| Manuell entfernt | Geloescht | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Abrechnung, AltID

## Abrechnung – Wettkämpfe (`AbrWettkampf`)

Wettkampfpauschalen einer Abrechnung.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: Name

| Spalte | intern | Typ |
|---|---|---|
| Abrechnung | Abrechnung | lookup → Abrechnungen Pflicht |
| Wettkampftag | WettkampfTag | lookup → WettkampfTage |
| Mannschaft | Gruppe | lookup → Gruppen |
| Datum | Datum | datum |
| Abschnitte | Abschnitte | zahl |
| Pauschale | Pauschale | waehrung |
| Betrag | Betrag | waehrung |
| Quelle | Quelle | text |
| Manuell entfernt | Geloescht | janein |
| Herkunft (alte ID) | AltID | text |

Indiziert: Abrechnung, AltID

## Abrechnung – Prüfprotokoll (vertraulich) (`AbrPruefung`)

Genehmigung, Rückgabe und Zahlung mit eingefrorenem Betrag (vom Ablauf geschrieben).

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Abrechnung (ID) | AbrechnungID | zahl Pflicht |
| Trainer | Person | lookup → Personen |
| Vorgang | Vorgang | wahl (eingereicht, zurueckgegeben, genehmigt, bezahlt, archiviert) |
| Betrag zum Zeitpunkt | Betrag | waehrung |
| Durch | Durch | person |
| Grund | Grund | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: AbrechnungID, AltID

## Tickets (`Tickets`)

Anliegen an die Verwaltung; Anhänge als Element-Anhänge, Verlauf im Feld „Verlauf“.

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: Titel

| Spalte | intern | Typ |
|---|---|---|
| Nummer | Nummer | text |
| Beschreibung | Beschreibung | note |
| Kategorie | Kategorie | text |
| Priorität | Prioritaet | wahl (niedrig, normal, hoch) |
| Status | Status | wahl (offen, in_arbeit, wartet, erledigt, geschlossen) |
| Zugewiesen an | ZugewiesenAn | person |
| Geschlossen am | GeschlossenAm | zeitpunkt |
| Verlauf | Verlauf | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: Status, AltID

## Benachrichtigungen (`Benachrichtigungen`)

Mitteilungen der Verwaltung an alle.

* Rechte: Trainer lesen, Vorstand bearbeitet
* Titel-Feld: Titel

| Spalte | intern | Typ |
|---|---|---|
| Text | Text | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: AltID

## Benachrichtigungen – gelesen (`BenachrichtigungGelesen`)

Lesebestätigung (eigene).

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Benachrichtigung | Benachrichtigung | lookup → Benachrichtigungen Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Benachrichtigung, AltID

## Persönliche Einstellungen (`Einstellungen`)

Je Konto: Standardmannschaft und weitere Vorlieben (eigene).

* Rechte: nur eigene (Vorstand alle)
* Titel-Feld: leer

| Spalte | intern | Typ |
|---|---|---|
| Standardmannschaft | Standardgruppe | lookup → Gruppen |
| Weitere (JSON) | Weitere | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: AltID

## Rechte (vertraulich) (`Rechte`)

Einzelrechte je Konto (wie im Plugin, z. B. schwimmen.anw.create). Die App liest die eigenen über einen Ablauf.

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: Recht

| Spalte | intern | Typ |
|---|---|---|
| Konto | Konto | person Pflicht |
| Gewährt von | GewaehrtVon | person |
| Herkunft (alte ID) | AltID | text |

Indiziert: Konto, AltID

## Rechte-Vorlagen (vertraulich) (`RechteVorlagen`)

Benannte Rechte-Sätze zum schnellen Zuweisen.

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: Name

| Spalte | intern | Typ |
|---|---|---|
| Beschreibung | Beschreibung | note |
| Rechte (JSON) | RechteJSON | note |
| Herkunft (alte ID) | AltID | text |

Indiziert: AltID

## Protokoll (vertraulich) (`Protokoll`)

Wer hat wann was getan — geschrieben vom Ablauf, für Trainer nicht änderbar.

* Rechte: nur Vorstand + Dienstkonto
* Titel-Feld: Aktion

| Spalte | intern | Typ |
|---|---|---|
| Konto | Konto | person |
| Name | KontoName | text |
| Bereich | Bereich | text |
| Ziel-Typ | ZielTyp | text |
| Ziel-ID | ZielID | text |
| Ziel | ZielName | text |
| Erfolgreich | Erfolg | janein |
| Details | Details | note |
| Zeitpunkt | Zeitpunkt | zeitpunkt Pflicht |
| Herkunft (alte ID) | AltID | text |

Indiziert: Zeitpunkt, Bereich, AltID
