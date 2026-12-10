#!/usr/bin/env python3
"""
Listenschema der LSV07-Power-App (SharePoint-Listen) — die eine Quelle.

Daraus entstehen:
  listen.json     für den Einrichtungsablauf (Listen, Spalten, Indizes,
                  Rechte) und den Import (Zuordnung alter IDs)
  LISTEN.md       die Übersicht für Menschen

Grundsätze
  * Ein einheitliches Modell für alle Sparten (Schwimmen, Triathlon,
    Fitness): eine Personenliste, eine Gruppenliste, eine Anwesenheit.
    Der Import führt die alten Tabellen je Sparte zusammen.
  * Jede Liste hat „AltID“ (indiziert): die Herkunft im alten System,
    z. B. "mv_swimmers:17". Daran hängt der Import die Verknüpfungen.
  * Rechte je Liste (Gruppen „LSV07 Vorstand“ und „LSV07 Trainer“, dazu
    das Dienstkonto, dem die Abläufe gehören):
      team      Trainer und Vorstand lesen und bearbeiten
      lesen     Trainer lesen, Vorstand bearbeitet
      eigene    Trainer sehen und bearbeiten nur EIGENE Einträge
                (SharePoint „Elementebene“), Vorstand alles
      vorstand  nur Vorstand und Dienstkonto; Trainer bekommen das Nötige
                über Abläufe, die das Recht prüfen und protokollieren
  * Atteste: nur noch das Ablaufdatum (kein Scan).
  * Nicht übernommen: Reflexionsbögen, Profilbilder (M365-Profilfoto
    statt eigenem Bild), Migrations- und Fusionsprotokolle.

Spaltentypen: text, note, zahl, waehrung, janein, datum (nur Datum),
zeitpunkt (Datum+Uhrzeit), wahl (choices), lookup (Zielliste),
person (M365-Konto), url, bild.
"""
import json, os, sys

L = []  # alle Listen

def liste(name, titel, rechte, zweck, title_heisst, spalten, indizes=(), bibliothek=False):
    L.append(dict(name=name, titel=titel, rechte=rechte, zweck=zweck, title_heisst=title_heisst,
                  bibliothek=bibliothek, spalten=[dict(zip(('intern', 'anzeige', 'typ', 'opt'), s + ((),) * (4 - len(s)))) for s in spalten],
                  indizes=list(indizes)))

SPARTEN = ['Schwimmen', 'Triathlon', 'Fitness']
WOCHENTAGE = ['1', '2', '3', '4', '5', '6', '7']  # 1 = Montag (wie im Plugin)
ANW_STATUS = ['anwesend', 'abwesend', 'entschuldigt']
MB_STATUS = ['anwesend', 'abwesend', 'krank', 'entschuldigt', 'beurlaubt', 'unentschuldigt']  # Mannschaftsbuch

# ── Verein ──────────────────────────────────────────────────────────────
liste('Saisons', 'Saisons', 'lesen', 'Saisons mit Zeitraum; Trainingszeiten hängen an einer Saison.', 'Name der Saison', [
    ('Start', 'Beginn', 'datum', {'pflicht': True}),
    ('Ende', 'Ende', 'datum'),
    ('Aktiv', 'Aktiv', 'janein'),
], ['Aktiv'])

liste('Gruppen', 'Mannschaften und Gruppen', 'lesen', 'Mannschaften (Schwimmen) und Gruppen (Triathlon, Fitness) in einer Liste.', 'Name', [
    ('Sparte', 'Sparte', 'wahl', {'werte': SPARTEN, 'pflicht': True}),
    ('Sortierung', 'Sortierung', 'zahl'),
    ('Aktiv', 'Aktiv', 'janein'),
], ['Sparte'])

liste('Konfiguration', 'Konfiguration', 'lesen', 'Einstellungen wie Kilometerpauschale, Mail-Vorlagen, Mahnfristen.', 'Schlüssel', [
    ('Wert', 'Wert', 'note'),
])

# ── Personen ────────────────────────────────────────────────────────────
liste('Personen', 'Personen', 'team', 'Alle Sportler und Trainer aller Sparten (vorher mv_swimmers, lsv07i_trainer, tri_*, fit_*, lsv07i_personen).', 'Anzeigename „Nachname, Vorname“', [
    ('Vorname', 'Vorname', 'text', {'pflicht': True}),
    ('Nachname', 'Nachname', 'text', {'pflicht': True}),
    ('Geburtsdatum', 'Geburtsdatum', 'datum'),
    ('Geschlecht', 'Geschlecht', 'wahl', {'werte': ['w', 'm', 'd']}),
    ('DSVID', 'DSV-ID', 'text'),
    ('Mitgliedsnummer', 'Mitgliedsnummer', 'text'),
    ('Konto', 'M365-Konto (nur Trainer/Vorstand)', 'person'),
    ('IstTrainer', 'Trainer', 'janein'),
    ('Sparten', 'Sparten', 'wahl', {'werte': SPARTEN, 'mehrfach': True}),
    ('Notizen', 'Notizen', 'note'),
    ('Datenschutz', 'Datenschutz-Einwilligung liegt vor', 'janein'),
    ('Aktiv', 'Aktiv', 'janein'),
], ['Nachname', 'Aktiv', 'IstTrainer', 'DSVID'])

liste('PersonGruppe', 'Gruppenzugehörigkeit', 'team', 'Wer ist in welcher Mannschaft/Gruppe — als Sportler oder Trainer.', 'leer', [
    ('Person', 'Person', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Gruppe', 'Gruppe', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Rolle', 'Rolle', 'wahl', {'werte': ['Sportler', 'Trainer'], 'pflicht': True}),
], ['Person', 'Gruppe', 'Rolle'])

liste('Kontakte', 'Kontakte (vertraulich)', 'vorstand', 'Notfall-/Elternkontakte. Trainer sehen die Kontakte ihrer Mannschaft über einen Ablauf (protokolliert).', 'Name des Kontakts', [
    ('Person', 'Sportler', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Telefon', 'Telefon', 'text'),
    ('EMail', 'E-Mail', 'text'),
    ('Sortierung', 'Sortierung', 'zahl'),
], ['Person'])

liste('Atteste', 'Atteste (vertraulich)', 'vorstand', 'Nur das Ablaufdatum des Attests (kein Scan). Status für Trainer über einen Ablauf.', 'leer', [
    ('Person', 'Sportler', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('GueltigBis', 'Gültig bis', 'datum', {'pflicht': True}),
    ('ErinnertAm', 'Zuletzt erinnert am', 'zeitpunkt'),
], ['Person', 'GueltigBis'])

liste('TrainerNachweise', 'Trainer-Nachweise (vertraulich)', 'vorstand', 'Vertrag, Führungszeugnis, Verhaltenskodex, Lizenz, Rettungsschwimmer.', 'leer', [
    ('Person', 'Trainer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Trainervertrag', 'Trainervertrag', 'janein'),
    ('Fuehrungszeugnis', 'Führungszeugnis vom', 'datum'),
    ('Verhaltenskodex', 'Verhaltenskodex unterschrieben', 'janein'),
    ('Datenschutz', 'Datenschutzerklärung unterschrieben', 'janein'),
    ('Rettungsschwimmer', 'Rettungsschwimmer gültig bis', 'datum'),
    ('Trainerlizenz', 'Trainerlizenz', 'janein'),
    ('Lizenznummer', 'Lizenznummer', 'text'),
    ('LizenzGueltig', 'Lizenz gültig bis', 'datum'),
    ('EMailPrivat', 'E-Mail privat', 'text'),
    ('Telefon', 'Telefon', 'text'),
], ['Person'])

liste('TrainerBank', 'Trainer-Bankdaten', 'eigene', 'IBAN, Anschrift, Stundensatz — jeder Trainer sieht nur seine eigenen, der Vorstand alle.', 'Empfänger', [
    ('Person', 'Trainer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('IBAN', 'IBAN', 'text'),
    ('BIC', 'BIC', 'text'),
    ('Strasse', 'Straße', 'text'),
    ('PLZ', 'PLZ', 'text'),
    ('Ort', 'Ort', 'text'),
    ('Stundensatz', 'Stundensatz', 'waehrung'),
    ('VorbereitungAktiv', 'Vorbereitungszeit abrechnen', 'janein'),
], ['Person'])

# ── Training ────────────────────────────────────────────────────────────
liste('Trainingszeiten', 'Trainingszeiten', 'lesen', 'Wöchentliche Trainingszeiten je Gruppe und Saison (alle Sparten).', 'leer', [
    ('Saison', 'Saison', 'lookup', {'liste': 'Saisons', 'pflicht': True}),
    ('Gruppe', 'Gruppe', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Wochentag', 'Wochentag (1 = Mo)', 'zahl', {'pflicht': True}),
    ('Von', 'Von (HH:MM)', 'text', {'pflicht': True}),
    ('Bis', 'Bis (HH:MM)', 'text', {'pflicht': True}),
], ['Saison', 'Gruppe'])

liste('Trainingsausfall', 'Trainingsausfall', 'team', 'Ausfall eines Trainings an einem Tag.', 'Grund', [
    ('Trainingszeit', 'Trainingszeit', 'lookup', {'liste': 'Trainingszeiten', 'pflicht': True}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
], ['Datum', 'Trainingszeit'])

liste('Anwesenheit', 'Anwesenheit', 'team', 'Ein erfasstes Training (alle Sparten).', 'Kommentar', [
    ('Gruppe', 'Gruppe', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Trainingszeit', 'Trainingszeit', 'lookup', {'liste': 'Trainingszeiten'}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
    ('Ausgefallen', 'Ausgefallen', 'janein'),
    ('Ausfallgrund', 'Ausfallgrund', 'text'),
], ['Datum', 'Gruppe', 'Trainingszeit'])

liste('AnwesenheitEintrag', 'Anwesenheit – Einträge', 'team', 'Status je Person und Training.', 'leer', [
    ('Anwesenheit', 'Training', 'lookup', {'liste': 'Anwesenheit', 'pflicht': True}),
    ('Person', 'Person', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Rolle', 'Rolle', 'wahl', {'werte': ['Sportler', 'Trainer']}),
    ('Status', 'Status', 'wahl', {'werte': ANW_STATUS}),
], ['Anwesenheit', 'Person'])

liste('AnwesenheitAusschluss', 'Anwesenheit – Ausschlüsse', 'lesen', 'Trainer, die bei einer Trainingszeit nicht in der Anwesenheit erscheinen sollen.', 'leer', [
    ('Trainingszeit', 'Trainingszeit', 'lookup', {'liste': 'Trainingszeiten', 'pflicht': True}),
    ('Person', 'Trainer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
], ['Trainingszeit'])

liste('Springer', 'Springer', 'team', 'Springer-Einträge: Trainer übernimmt ein Training.', 'leer', [
    ('Trainingszeit', 'Trainingszeit', 'lookup', {'liste': 'Trainingszeiten', 'pflicht': True}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
    ('Person', 'Trainer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
], ['Datum', 'Person'])

# ── Mannschaftsbuch ─────────────────────────────────────────────────────
liste('MBTag', 'Mannschaftsbuch – Tage', 'team', 'Ein Trainingstag im Mannschaftsbuch mit Dokumentation und Bahnbelegung.', 'leer', [
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
    ('Anwesenheit', 'Training', 'lookup', {'liste': 'Anwesenheit'}),
    ('Dokumentation', 'Dokumentation', 'note'),
    ('Bahnen', 'Bahnen (JSON)', 'note'),
], ['Gruppe', 'Datum'])

liste('MBAnwesenheit', 'Mannschaftsbuch – Anwesenheit', 'team', 'Anwesenheit mit Verspätung je Schwimmer und Tag.', 'leer', [
    ('Tag', 'Tag', 'lookup', {'liste': 'MBTag', 'pflicht': True}),
    ('Person', 'Schwimmer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Status', 'Status', 'wahl', {'werte': MB_STATUS}),
    ('Verspaetung', 'Verspätung (Min.)', 'zahl'),
    ('VerspaetungGrund', 'Grund der Verspätung', 'text'),
], ['Tag', 'Person'])

liste('MBEintrag', 'Mannschaftsbuch – Vermerke', 'team', 'Vermerke und Aufgaben zu Schwimmern.', 'leer', [
    ('Tag', 'Tag', 'lookup', {'liste': 'MBTag'}),
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Person', 'Schwimmer', 'lookup', {'liste': 'Personen'}),
    ('Art', 'Art', 'wahl', {'werte': ['vermerk', 'aufgabe']}),
    ('Kategorie', 'Kategorie', 'text'),
    ('Text', 'Text', 'note'),
    ('Erledigt', 'Erledigt', 'janein'),
], ['Gruppe', 'Person', 'Tag'])

# ── Wettkämpfe und Meldungen ────────────────────────────────────────────
liste('Wettkaempfe', 'Wettkämpfe', 'team', 'Wettkämpfe; freigegebene erscheinen (ohne Personendaten) auf der Website.', 'Name', [
    ('Ort', 'Ort', 'text'),
    ('Von', 'Von', 'datum', {'pflicht': True}),
    ('Bis', 'Bis', 'datum', {'pflicht': True}),
    ('Meldeschluss', 'Meldeschluss', 'zeitpunkt'),
    ('Pauschale', 'Pauschale je Abschnitt', 'waehrung'),
    ('Gruppen', 'Mannschaften', 'lookup', {'liste': 'Gruppen', 'mehrfach': True}),
    ('Freigegeben', 'Freigegeben', 'janein'),
    ('OhneAusschreibung', 'Ohne Ausschreibung', 'janein'),
    ('FreigegebenVon', 'Freigegeben von', 'person'),
    ('FreigegebenAm', 'Freigegeben am', 'zeitpunkt'),
    ('MailFreigabe', 'Mail Freigabe gesendet', 'janein'),
    ('MailMeldeergebnis', 'Mail Meldeergebnis gesendet', 'janein'),
    ('MailProtokoll', 'Mail Protokoll gesendet', 'janein'),
], ['Von', 'Freigegeben'])

liste('WettkampfTage', 'Wettkampf – Tage', 'team', 'Tage eines Wettkampfs mit geplanten Abschnitten.', 'leer', [
    ('Wettkampf', 'Wettkampf', 'lookup', {'liste': 'Wettkaempfe', 'pflicht': True}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
    ('AbschnittePlan', 'Abschnitte geplant', 'zahl'),
], ['Wettkampf'])

liste('WettkampfAnwesenheit', 'Wettkampf – Anwesenheit', 'team', 'Erfasste Teilnahme je Wettkampftag und Mannschaft.', 'leer', [
    ('Tag', 'Wettkampftag', 'lookup', {'liste': 'WettkampfTage', 'pflicht': True}),
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
], ['Tag'])

liste('WettkampfAnwEintrag', 'Wettkampf – Anwesenheit Einträge', 'team', 'Teilnahme je Person mit Abschnitten.', 'leer', [
    ('WkAnwesenheit', 'Wettkampf-Anwesenheit', 'lookup', {'liste': 'WettkampfAnwesenheit', 'pflicht': True}),
    ('Person', 'Person', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Rolle', 'Rolle', 'wahl', {'werte': ['Sportler', 'Trainer']}),
    ('Status', 'Status', 'wahl', {'werte': ANW_STATUS}),
    ('Abschnitte', 'Abschnitte', 'zahl'),
], ['WkAnwesenheit', 'Person'])

liste('WettkampfLinks', 'Wettkampf – Links', 'team', 'Frei benannte Links (erscheinen öffentlich bei freigegebenen Wettkämpfen).', 'Titel', [
    ('Wettkampf', 'Wettkampf', 'lookup', {'liste': 'Wettkaempfe', 'pflicht': True}),
    ('Adresse', 'Adresse', 'url', {'pflicht': True}),
    ('Sortierung', 'Sortierung', 'zahl'),
], ['Wettkampf'])

liste('WettkampfErinnerung', 'Wettkampf – Erinnerungen', 'team', 'Wer zu einem Wettkampf erinnert werden will.', 'E-Mail', [
    ('Wettkampf', 'Wettkampf', 'lookup', {'liste': 'Wettkaempfe', 'pflicht': True}),
], ['Wettkampf'])

liste('WettkampfMailEmpfaenger', 'Wettkampf – Mail-Empfänger (vertraulich)', 'vorstand', 'Feste Empfänger für Freigabe-Anfragen und Erinnerungen.', 'E-Mail', [
    ('Freigabeanfrage', 'Freigabe-Anfrage', 'janein'),
    ('ErinnerungMeldeergebnis', 'Erinnerung Meldeergebnis', 'janein'),
    ('ErinnerungProtokoll', 'Erinnerung Protokoll', 'janein'),
])

liste('WettkampfDokumente', 'Wettkampf-Dokumente', 'team', 'Ausschreibung, Meldeergebnis, Protokoll (Bibliothek).', 'Dateiname', [
    ('Wettkampf', 'Wettkampf', 'lookup', {'liste': 'Wettkaempfe', 'pflicht': True}),
    ('Typ', 'Typ', 'wahl', {'werte': ['ausschreibung', 'meldeergebnis', 'protokoll', 'sonstiges']}),
], ['Wettkampf'], bibliothek=True)

liste('WettkampfListe', 'Wettkampf – Wettkampfliste', 'team', 'Die einzelnen Wettkämpfe (Nr., Strecke, Jahrgänge, Pflichtzeiten) einer Veranstaltung — aus der DSV7-Ausschreibung oder von Hand.', 'leer', [
    ('Wettkampf', 'Veranstaltung', 'lookup', {'liste': 'Wettkaempfe', 'pflicht': True}),
    ('Nr', 'Nr.', 'text'),
    ('Art', 'Art (V/Z/F/E)', 'text'),
    ('Abschnitt', 'Abschnitt', 'text'),
    ('Strecke', 'Strecke', 'text'),
    ('IstStaffel', 'Staffel', 'janein'),
    ('Geschlecht', 'Geschlecht (M/W/X/D)', 'text'),
    ('JgVon', 'Jahrgang von', 'zahl'),
    ('JgBis', 'Jahrgang bis', 'zahl'),
    ('Wertungen', 'Wertungen (JSON)', 'note'),
    ('Pflicht', 'Pflichtzeiten (JSON)', 'note'),
    ('Sortierung', 'Sortierung', 'zahl'),
    ('Quelle', 'Quelle (dsv7/hand)', 'text'),
], ['Wettkampf'])

liste('Meldungen', 'Meldungen', 'team', 'Meldung einer Mannschaft zu einem Wettkampf.', 'leer', [
    ('Wettkampf', 'Wettkampf', 'lookup', {'liste': 'Wettkaempfe', 'pflicht': True}),
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Abschnitte', 'Abschnitte', 'zahl'),
    ('Wettkampfnummern', 'Wettkampfnummern', 'zahl'),
    ('OhneWk', 'Nicht gewählte Wettkämpfe (JSON)', 'note'),
    ('AbschnitteAus', 'Abschnitte, in denen jemand nicht startet (JSON)', 'note'),
], ['Wettkampf', 'Gruppe'])

liste('MeldungStarts', 'Meldung – Starts', 'team', 'Einzelne Starts (auch Staffeln) einer Meldung.', 'leer', [
    ('Meldung', 'Meldung', 'lookup', {'liste': 'Meldungen', 'pflicht': True}),
    ('Person', 'Schwimmer', 'lookup', {'liste': 'Personen'}),
    ('IstStaffel', 'Staffel', 'janein'),
    ('Name', 'Name (wie gemeldet)', 'text'),
    ('Jahrgang', 'Jahrgang', 'zahl'),
    ('Abschnitt', 'Abschnitt', 'text'),
    ('WettkampfNr', 'Wettkampf-Nr.', 'text'),
    ('Strecke', 'Strecke', 'text'),
    ('Meldezeit', 'Meldezeit', 'text'),
    ('AttestOk', 'Attest gültig zum Wettkampf', 'janein'),
    ('Sortierung', 'Sortierung', 'zahl'),
], ['Meldung', 'Person'])

liste('Bestzeiten', 'Bestzeiten', 'team', 'Bestzeiten je Schwimmer und Strecke.', 'leer', [
    ('Person', 'Schwimmer', 'lookup', {'liste': 'Personen'}),
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen'}),
    ('Name', 'Name (wie importiert)', 'text'),
    ('Strecke', 'Strecke', 'text', {'pflicht': True}),
    ('Zeit', 'Zeit', 'text'),
    ('Sekunden', 'Zeit in Sekunden', 'zahl'),
    ('ImportiertAm', 'Importiert am', 'zeitpunkt'),
], ['Person', 'Gruppe', 'Strecke'])

liste('Abzeichen', 'Abzeichen', 'team', 'Abzeichen je Mannschaft mit Bild.', 'Name', [
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Bild', 'Bild', 'bild'),
    ('Sortierung', 'Sortierung', 'zahl'),
], ['Gruppe'])

liste('AbzeichenVergabe', 'Abzeichen – Vergabe', 'team', 'Wer hat welches Abzeichen wann bekommen.', 'leer', [
    ('Abzeichen', 'Abzeichen', 'lookup', {'liste': 'Abzeichen', 'pflicht': True}),
    ('Person', 'Schwimmer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('VergebenAm', 'Vergeben am', 'datum'),
], ['Abzeichen', 'Person'])

liste('SchwimmerDokumente', 'Schwimmer-Dokumente', 'team', 'Dokumente zu Schwimmern außer Attesten (Bibliothek).', 'Dateiname', [
    ('Person', 'Schwimmer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Art', 'Art', 'text'),
    ('Kommentar', 'Kommentar', 'text'),
], ['Person'], bibliothek=True)

# ── Trainingsplan ───────────────────────────────────────────────────────
liste('Trainingsplaene', 'Trainingspläne', 'team', 'Pläne mit Gliederung; die Zeilen stehen als JSON im Feld „Inhalt“ (ein Speichern = ein Eintrag).', 'Titel', [
    ('Inhalt', 'Inhalt (JSON: Abschnitte, Serien, Sessions)', 'note'),
    ('Freigegeben', 'Freigegeben', 'janein'),
    ('IstVorlage', 'Als Vorlage', 'janein'),
    ('Schlagworte', 'Schlagworte', 'text'),
    ('Intensitaeten', 'Intensitäten (für den Filter)', 'text'),
    ('UmfangM', 'Umfang (m)', 'zahl'),
    ('GeloeschtAm', 'Im Papierkorb seit', 'zeitpunkt'),
], ['Freigegeben', 'IstVorlage', 'GeloeschtAm'])

liste('TPVorlagen', 'Trainingsplan – Session-Vorlagen', 'team', 'Wiederverwendbare Sessions.', 'Strecke', [
    ('Anzahl', 'Anzahl', 'text'),
    ('Beschreibung', 'Beschreibung', 'note'),
    ('Ausruestung', 'Ausrüstung', 'text'),
    ('Kommentar', 'Kommentar', 'note'),
    ('Videos', 'Videos', 'note'),
    ('Werkzeuge', 'Werkzeuge', 'text'),
    ('Abgang', 'Abgang (s)', 'zahl'),
    ('Intensitaet', 'Intensität', 'text'),
    ('Freigegeben', 'Freigegeben', 'janein'),
], ['Freigegeben'])

liste('TPDateien', 'Trainingsplan-Dateien', 'team', 'PDFs zu Trainingsplänen (Bibliothek).', 'Dateiname', [
    ('Plan', 'Trainingsplan', 'lookup', {'liste': 'Trainingsplaene', 'pflicht': True}),
    ('Sortierung', 'Sortierung', 'zahl'),
], ['Plan'], bibliothek=True)

liste('TPZuordnung', 'Trainingsplan – Planung', 'team', 'Welcher Plan an welchem Tag für welche Mannschaft.', 'leer', [
    ('Plan', 'Trainingsplan', 'lookup', {'liste': 'Trainingsplaene', 'pflicht': True}),
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
], ['Gruppe', 'Datum', 'Plan'])

liste('TPZiel', 'Trainingsplan – Wochenziele', 'team', 'Soll-Umfang je Mannschaft und Woche.', 'leer', [
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen', 'pflicht': True}),
    ('Woche', 'Woche (Montag)', 'datum', {'pflicht': True}),
    ('Meter', 'Meter', 'zahl'),
], ['Gruppe', 'Woche'])

# ── Abrechnung (jeder Trainer nur eigene) ───────────────────────────────
liste('Abrechnungen', 'Abrechnungen', 'eigene', 'Quartalsabrechnung je Trainer und Bereich.', 'leer', [
    ('Person', 'Trainer', 'lookup', {'liste': 'Personen', 'pflicht': True}),
    ('Bereich', 'Bereich', 'wahl', {'werte': SPARTEN}),
    ('Quartal', 'Quartal', 'wahl', {'werte': ['Q1', 'Q2', 'Q3', 'Q4'], 'pflicht': True}),
    ('Jahr', 'Jahr', 'zahl', {'pflicht': True}),
    ('Status', 'Status', 'wahl', {'werte': ['entwurf', 'eingereicht', 'zurueckgegeben', 'genehmigt', 'bezahlt']}),
    ('Kommentar', 'Kommentar', 'note'),
    ('EingereichtAm', 'Eingereicht am', 'zeitpunkt'),
    ('Rueckgabegrund', 'Rückgabegrund', 'note'),
    ('SatzFest', 'Stundensatz (fest)', 'waehrung'),
    ('GesamtFest', 'Gesamt (fest)', 'waehrung'),
    ('Archiviert', 'Archiviert', 'janein'),
], ['Person', 'Jahr', 'Status'])

liste('AbrTrainingstage', 'Abrechnung – Trainingstage', 'eigene', 'Trainingsstunden einer Abrechnung.', 'Mannschaft', [
    ('Abrechnung', 'Abrechnung', 'lookup', {'liste': 'Abrechnungen', 'pflicht': True}),
    ('Datum', 'Datum', 'datum', {'pflicht': True}),
    ('Stunden', 'Stunden', 'zahl'),
    ('StundenPlan', 'Stunden laut Plan', 'zahl'),
    ('Quelle', 'Quelle', 'wahl', {'werte': ['anwesenheit', 'springer', 'manuell']}),
    ('Anwesenheit', 'Training', 'lookup', {'liste': 'Anwesenheit'}),
    ('Begruendung', 'Begründung', 'note'),
    ('Vorbereitung', 'Vorbereitung', 'janein'),
    ('Geloescht', 'Manuell entfernt', 'janein'),
], ['Abrechnung'])

liste('AbrKilometer', 'Abrechnung – Fahrtkosten', 'eigene', 'Kilometer einer Abrechnung.', 'Beschreibung', [
    ('Abrechnung', 'Abrechnung', 'lookup', {'liste': 'Abrechnungen', 'pflicht': True}),
    ('Datum', 'Datum', 'datum'),
    ('Km', 'Kilometer', 'zahl'),
    ('Tage', 'Tage', 'zahl'),
    ('Satz', 'Satz je km', 'zahl'),
    ('Betrag', 'Betrag', 'waehrung'),
], ['Abrechnung'])

liste('AbrSonder', 'Abrechnung – Sonstiges', 'eigene', 'Sonderstunden einer Abrechnung.', 'Beschreibung', [
    ('Abrechnung', 'Abrechnung', 'lookup', {'liste': 'Abrechnungen', 'pflicht': True}),
    ('Datum', 'Datum', 'datum'),
    ('Stunden', 'Stunden', 'zahl'),
    ('Geloescht', 'Manuell entfernt', 'janein'),
], ['Abrechnung'])

liste('AbrWettkampf', 'Abrechnung – Wettkämpfe', 'eigene', 'Wettkampfpauschalen einer Abrechnung.', 'Name', [
    ('Abrechnung', 'Abrechnung', 'lookup', {'liste': 'Abrechnungen', 'pflicht': True}),
    ('WettkampfTag', 'Wettkampftag', 'lookup', {'liste': 'WettkampfTage'}),
    ('Gruppe', 'Mannschaft', 'lookup', {'liste': 'Gruppen'}),
    ('Datum', 'Datum', 'datum'),
    ('Abschnitte', 'Abschnitte', 'zahl'),
    ('Pauschale', 'Pauschale', 'waehrung'),
    ('Betrag', 'Betrag', 'waehrung'),
    ('Quelle', 'Quelle', 'text'),
    ('Geloescht', 'Manuell entfernt', 'janein'),
], ['Abrechnung'])

liste('AbrPruefung', 'Abrechnung – Prüfprotokoll (vertraulich)', 'vorstand', 'Genehmigung, Rückgabe und Zahlung mit eingefrorenem Betrag (vom Ablauf geschrieben).', 'leer', [
    ('AbrechnungID', 'Abrechnung (ID)', 'zahl', {'pflicht': True}),
    ('Person', 'Trainer', 'lookup', {'liste': 'Personen'}),
    ('Vorgang', 'Vorgang', 'wahl', {'werte': ['eingereicht', 'zurueckgegeben', 'genehmigt', 'bezahlt', 'archiviert']}),
    ('Betrag', 'Betrag zum Zeitpunkt', 'waehrung'),
    ('Durch', 'Durch', 'person'),
    ('Grund', 'Grund', 'note'),
], ['AbrechnungID'])

# ── Tickets, Benachrichtigungen ─────────────────────────────────────────
liste('Tickets', 'Tickets', 'eigene', 'Anliegen an die Verwaltung; Anhänge als Element-Anhänge, Verlauf im Feld „Verlauf“.', 'Titel', [
    ('Nummer', 'Nummer', 'text'),
    ('Beschreibung', 'Beschreibung', 'note'),
    ('Kategorie', 'Kategorie', 'text'),
    ('Prioritaet', 'Priorität', 'wahl', {'werte': ['niedrig', 'normal', 'hoch']}),
    ('Status', 'Status', 'wahl', {'werte': ['offen', 'in_arbeit', 'wartet', 'erledigt', 'geschlossen']}),
    ('ZugewiesenAn', 'Zugewiesen an', 'person'),
    ('GeschlossenAm', 'Geschlossen am', 'zeitpunkt'),
    ('Verlauf', 'Verlauf', 'note', {'anhaengen': True}),
], ['Status'])

liste('Benachrichtigungen', 'Benachrichtigungen', 'lesen', 'Mitteilungen der Verwaltung an alle.', 'Titel', [
    ('Text', 'Text', 'note'),
])

liste('BenachrichtigungGelesen', 'Benachrichtigungen – gelesen', 'eigene', 'Lesebestätigung (eigene).', 'leer', [
    ('Benachrichtigung', 'Benachrichtigung', 'lookup', {'liste': 'Benachrichtigungen', 'pflicht': True}),
], ['Benachrichtigung'])

liste('Einstellungen', 'Persönliche Einstellungen', 'eigene', 'Je Konto: Standardmannschaft und weitere Vorlieben (eigene).', 'leer', [
    ('Standardgruppe', 'Standardmannschaft', 'lookup', {'liste': 'Gruppen'}),
    ('Weitere', 'Weitere (JSON)', 'note'),
])

# ── Rechte, Protokoll ───────────────────────────────────────────────────
liste('Rechte', 'Rechte (vertraulich)', 'vorstand', 'Einzelrechte je Konto (wie im Plugin, z. B. schwimmen.anw.create). Die App liest die eigenen über einen Ablauf.', 'Recht', [
    ('Konto', 'Konto', 'person', {'pflicht': True}),
    ('GewaehrtVon', 'Gewährt von', 'person'),
], ['Konto'])

liste('RechteVorlagen', 'Rechte-Vorlagen (vertraulich)', 'vorstand', 'Benannte Rechte-Sätze zum schnellen Zuweisen.', 'Name', [
    ('Beschreibung', 'Beschreibung', 'note'),
    ('RechteJSON', 'Rechte (JSON)', 'note'),
])

liste('Protokoll', 'Protokoll (vertraulich)', 'vorstand', 'Wer hat wann was getan — geschrieben vom Ablauf, für Trainer nicht änderbar.', 'Aktion', [
    ('Konto', 'Konto', 'person'),
    ('KontoName', 'Name', 'text'),
    ('Bereich', 'Bereich', 'text'),
    ('ZielTyp', 'Ziel-Typ', 'text'),
    ('ZielID', 'Ziel-ID', 'text'),
    ('ZielName', 'Ziel', 'text'),
    ('Erfolg', 'Erfolgreich', 'janein'),
    ('Details', 'Details', 'note'),
    ('Zeitpunkt', 'Zeitpunkt', 'zeitpunkt', {'pflicht': True}),
], ['Zeitpunkt', 'Bereich'])

# ── Ausgabe ─────────────────────────────────────────────────────────────
NAMEN = {l['name'] for l in L}
def pruefen():
    fehler = []
    for l in L:
        intern = [s['intern'] for s in l['spalten']]
        if len(intern) != len(set(intern)): fehler.append(f"{l['name']}: doppelte Spalte")
        for s in l['spalten']:
            o = s['opt'] or {}
            if s['typ'] == 'lookup' and o.get('liste') not in NAMEN: fehler.append(f"{l['name']}.{s['intern']}: Ziel {o.get('liste')} fehlt")
            if s['typ'] == 'wahl' and not o.get('werte'): fehler.append(f"{l['name']}.{s['intern']}: keine Werte")
            if not s['intern'].isascii() or not s['intern'].isalnum(): fehler.append(f"{l['name']}.{s['intern']}: interner Name nur ASCII-Buchstaben/Ziffern")
        for i in l['indizes']:
            if i not in intern: fehler.append(f"{l['name']}: Index auf unbekannte Spalte {i}")
        if l['rechte'] not in ('team', 'lesen', 'eigene', 'vorstand'): fehler.append(f"{l['name']}: Rechte {l['rechte']}")
        if l['bibliothek'] and l['rechte'] == 'eigene': fehler.append(f"{l['name']}: Bibliotheken kennen kein „nur eigene“")
    # Lookups nur auf früher angelegte Listen (Reihenfolge der Einrichtung)
    gesehen = set()
    for l in L:
        for s in l['spalten']:
            if s['typ'] == 'lookup' and (s['opt'] or {}).get('liste') not in gesehen | {l['name']}:
                fehler.append(f"{l['name']}.{s['intern']}: Zielliste muss vorher stehen")
        gesehen.add(l['name'])
    return fehler

if __name__ == '__main__':
    f = pruefen()
    if f: print('\n'.join(f)); sys.exit(1)
    hier = os.path.dirname(os.path.abspath(__file__))
    for l in L:
        for s in l['spalten']: s['opt'] = s['opt'] or {}
        l['spalten'].append(dict(intern='AltID', anzeige='Herkunft (alte ID)', typ='text', opt={}))
        l['indizes'].append('AltID')
    json.dump({'version': 1, 'listen': L}, open(os.path.join(hier, 'listen.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    R = {'team': 'Trainer + Vorstand bearbeiten', 'lesen': 'Trainer lesen, Vorstand bearbeitet', 'eigene': 'nur eigene (Vorstand alle)', 'vorstand': 'nur Vorstand + Dienstkonto'}
    md = ['# Listen der LSV07-Power-App', '', f'{len(L)} Listen/Bibliotheken, erzeugt aus `listen.py`.', '']
    for l in L:
        md += [f"## {l['titel']} (`{l['name']}`){' — Bibliothek' if l['bibliothek'] else ''}", '', l['zweck'], '',
               f"* Rechte: {R[l['rechte']]}", f"* Titel-Feld: {l['title_heisst']}", '', '| Spalte | intern | Typ |', '|---|---|---|']
        for s in l['spalten']:
            o = s['opt']; t = s['typ'] + (f" → {o['liste']}" if o.get('liste') else '') + (f" ({', '.join(o['werte'])})" if o.get('werte') else '') + (' mehrfach' if o.get('mehrfach') else '') + (' Pflicht' if o.get('pflicht') else '')
            md.append(f"| {s['anzeige']} | {s['intern']} | {t} |")
        md += ['', f"Indiziert: {', '.join(l['indizes'])}", '']
    open(os.path.join(hier, 'LISTEN.md'), 'w', encoding='utf-8').write('\n'.join(md))
    print(f"{len(L)} Listen, {sum(len(l['spalten']) for l in L)} Spalten — listen.json und LISTEN.md geschrieben")
