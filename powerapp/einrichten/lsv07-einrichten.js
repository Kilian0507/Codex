/* LSV07 Intern → SharePoint: Einrichten und alte Daten einspielen.
 *
 * So geht es:
 *   1. Die SharePoint-Site „LSV07 Intern“ im Browser öffnen (als Besitzer).
 *   2. F12 → „Konsole“ → dieses ganze Skript einfügen → Enter.
 *      (Fragt der Browser nach „allow pasting“: das eintippen.)
 *   3. Im Fenster oben rechts: erst „Einrichten“, später „Import“.
 *
 * Was es tut — nur auf DIESER Site, mit DEINER Anmeldung:
 *   Einrichten  Gruppen „LSV07 Vorstand“ und „LSV07 Trainer“, alle Listen
 *               mit Spalten und Indizes, Rechte je Liste, „nur eigene
 *               Einträge“. Wiederholbar: was es gibt, wird übersprungen.
 *   Import      Export-Datei des internen Bereichs entschlüsseln (bleibt im
 *               Browser), WordPress-Konten den Microsoft-365-Konten zuordnen,
 *               Einträge gebündelt anlegen, Verknüpfungen auflösen,
 *               Ersteller setzen, Dateien/Anhänge/Bilder hochladen.
 *               Wiederholbar: schon Eingespieltes (gleiche AltID) bleibt.
 *
 * Erzeugt aus powerapp/einrichten/lsv07-einrichten.src.js und
 * powerapp/schema/listen.json (werkzeug/baue_skript.py). Nicht von Hand
 * ändern.
 */
(async function LSV07Einrichten() {
  'use strict';
  const SCHEMA = {"version":1,"listen":[{"name":"Saisons","titel":"Saisons","rechte":"lesen","zweck":"Saisons mit Zeitraum; Trainingszeiten hängen an einer Saison.","title_heisst":"Name der Saison","bibliothek":false,"spalten":[{"intern":"Start","anzeige":"Beginn","typ":"datum","opt":{"pflicht":true}},{"intern":"Ende","anzeige":"Ende","typ":"datum","opt":{}},{"intern":"Aktiv","anzeige":"Aktiv","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Aktiv","AltID"]},{"name":"Gruppen","titel":"Mannschaften und Gruppen","rechte":"lesen","zweck":"Mannschaften (Schwimmen) und Gruppen (Triathlon, Fitness) in einer Liste.","title_heisst":"Name","bibliothek":false,"spalten":[{"intern":"Sparte","anzeige":"Sparte","typ":"wahl","opt":{"werte":["Schwimmen","Triathlon","Fitness"],"pflicht":true}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"Aktiv","anzeige":"Aktiv","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Sparte","AltID"]},{"name":"Konfiguration","titel":"Konfiguration","rechte":"lesen","zweck":"Einstellungen wie Kilometerpauschale, Mail-Vorlagen, Mahnfristen.","title_heisst":"Schlüssel","bibliothek":false,"spalten":[{"intern":"Wert","anzeige":"Wert","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["AltID"]},{"name":"Personen","titel":"Personen","rechte":"team","zweck":"Alle Sportler und Trainer aller Sparten (vorher mv_swimmers, lsv07i_trainer, tri_*, fit_*, lsv07i_personen).","title_heisst":"Anzeigename „Nachname, Vorname“","bibliothek":false,"spalten":[{"intern":"Vorname","anzeige":"Vorname","typ":"text","opt":{"pflicht":true}},{"intern":"Nachname","anzeige":"Nachname","typ":"text","opt":{"pflicht":true}},{"intern":"Geburtsdatum","anzeige":"Geburtsdatum","typ":"datum","opt":{}},{"intern":"Geschlecht","anzeige":"Geschlecht","typ":"wahl","opt":{"werte":["w","m","d"]}},{"intern":"DSVID","anzeige":"DSV-ID","typ":"text","opt":{}},{"intern":"Mitgliedsnummer","anzeige":"Mitgliedsnummer","typ":"text","opt":{}},{"intern":"Konto","anzeige":"M365-Konto (nur Trainer/Vorstand)","typ":"person","opt":{}},{"intern":"IstTrainer","anzeige":"Trainer","typ":"janein","opt":{}},{"intern":"Sparten","anzeige":"Sparten","typ":"wahl","opt":{"werte":["Schwimmen","Triathlon","Fitness"],"mehrfach":true}},{"intern":"Notizen","anzeige":"Notizen","typ":"note","opt":{}},{"intern":"Datenschutz","anzeige":"Datenschutz-Einwilligung liegt vor","typ":"janein","opt":{}},{"intern":"Aktiv","anzeige":"Aktiv","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Nachname","Aktiv","IstTrainer","DSVID","AltID"]},{"name":"PersonGruppe","titel":"Gruppenzugehörigkeit","rechte":"team","zweck":"Wer ist in welcher Mannschaft/Gruppe — als Sportler oder Trainer.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Person","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Gruppe","anzeige":"Gruppe","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Rolle","anzeige":"Rolle","typ":"wahl","opt":{"werte":["Sportler","Trainer"],"pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","Gruppe","Rolle","AltID"]},{"name":"Kontakte","titel":"Kontakte (vertraulich)","rechte":"vorstand","zweck":"Notfall-/Elternkontakte. Trainer sehen die Kontakte ihrer Mannschaft über einen Ablauf (protokolliert).","title_heisst":"Name des Kontakts","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Sportler","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Telefon","anzeige":"Telefon","typ":"text","opt":{}},{"intern":"EMail","anzeige":"E-Mail","typ":"text","opt":{}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","AltID"]},{"name":"Atteste","titel":"Atteste (vertraulich)","rechte":"vorstand","zweck":"Nur das Ablaufdatum des Attests (kein Scan). Status für Trainer über einen Ablauf.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Sportler","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"GueltigBis","anzeige":"Gültig bis","typ":"datum","opt":{"pflicht":true}},{"intern":"ErinnertAm","anzeige":"Zuletzt erinnert am","typ":"zeitpunkt","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","GueltigBis","AltID"]},{"name":"TrainerNachweise","titel":"Trainer-Nachweise (vertraulich)","rechte":"vorstand","zweck":"Vertrag, Führungszeugnis, Verhaltenskodex, Lizenz, Rettungsschwimmer.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Trainer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Trainervertrag","anzeige":"Trainervertrag","typ":"janein","opt":{}},{"intern":"Fuehrungszeugnis","anzeige":"Führungszeugnis vom","typ":"datum","opt":{}},{"intern":"Verhaltenskodex","anzeige":"Verhaltenskodex unterschrieben","typ":"janein","opt":{}},{"intern":"Datenschutz","anzeige":"Datenschutzerklärung unterschrieben","typ":"janein","opt":{}},{"intern":"Rettungsschwimmer","anzeige":"Rettungsschwimmer gültig bis","typ":"datum","opt":{}},{"intern":"Trainerlizenz","anzeige":"Trainerlizenz","typ":"janein","opt":{}},{"intern":"Lizenznummer","anzeige":"Lizenznummer","typ":"text","opt":{}},{"intern":"LizenzGueltig","anzeige":"Lizenz gültig bis","typ":"datum","opt":{}},{"intern":"EMailPrivat","anzeige":"E-Mail privat","typ":"text","opt":{}},{"intern":"Telefon","anzeige":"Telefon","typ":"text","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","AltID"]},{"name":"TrainerBank","titel":"Trainer-Bankdaten","rechte":"eigene","zweck":"IBAN, Anschrift, Stundensatz — jeder Trainer sieht nur seine eigenen, der Vorstand alle.","title_heisst":"Empfänger","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Trainer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"IBAN","anzeige":"IBAN","typ":"text","opt":{}},{"intern":"BIC","anzeige":"BIC","typ":"text","opt":{}},{"intern":"Strasse","anzeige":"Straße","typ":"text","opt":{}},{"intern":"PLZ","anzeige":"PLZ","typ":"text","opt":{}},{"intern":"Ort","anzeige":"Ort","typ":"text","opt":{}},{"intern":"Stundensatz","anzeige":"Stundensatz","typ":"waehrung","opt":{}},{"intern":"VorbereitungAktiv","anzeige":"Vorbereitungszeit abrechnen","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","AltID"]},{"name":"Trainingszeiten","titel":"Trainingszeiten","rechte":"lesen","zweck":"Wöchentliche Trainingszeiten je Gruppe und Saison (alle Sparten).","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Saison","anzeige":"Saison","typ":"lookup","opt":{"liste":"Saisons","pflicht":true}},{"intern":"Gruppe","anzeige":"Gruppe","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Wochentag","anzeige":"Wochentag (1 = Mo)","typ":"zahl","opt":{"pflicht":true}},{"intern":"Von","anzeige":"Von (HH:MM)","typ":"text","opt":{"pflicht":true}},{"intern":"Bis","anzeige":"Bis (HH:MM)","typ":"text","opt":{"pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Saison","Gruppe","AltID"]},{"name":"Trainingsausfall","titel":"Trainingsausfall","rechte":"team","zweck":"Ausfall eines Trainings an einem Tag.","title_heisst":"Grund","bibliothek":false,"spalten":[{"intern":"Trainingszeit","anzeige":"Trainingszeit","typ":"lookup","opt":{"liste":"Trainingszeiten","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Datum","Trainingszeit","AltID"]},{"name":"Anwesenheit","titel":"Anwesenheit","rechte":"team","zweck":"Ein erfasstes Training (alle Sparten).","title_heisst":"Kommentar","bibliothek":false,"spalten":[{"intern":"Gruppe","anzeige":"Gruppe","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Trainingszeit","anzeige":"Trainingszeit","typ":"lookup","opt":{"liste":"Trainingszeiten"}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"Ausgefallen","anzeige":"Ausgefallen","typ":"janein","opt":{}},{"intern":"Ausfallgrund","anzeige":"Ausfallgrund","typ":"text","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Datum","Gruppe","Trainingszeit","AltID"]},{"name":"AnwesenheitEintrag","titel":"Anwesenheit – Einträge","rechte":"team","zweck":"Status je Person und Training.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Anwesenheit","anzeige":"Training","typ":"lookup","opt":{"liste":"Anwesenheit","pflicht":true}},{"intern":"Person","anzeige":"Person","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Rolle","anzeige":"Rolle","typ":"wahl","opt":{"werte":["Sportler","Trainer"]}},{"intern":"Status","anzeige":"Status","typ":"wahl","opt":{"werte":["anwesend","abwesend","entschuldigt"]}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Anwesenheit","Person","AltID"]},{"name":"AnwesenheitAusschluss","titel":"Anwesenheit – Ausschlüsse","rechte":"lesen","zweck":"Trainer, die bei einer Trainingszeit nicht in der Anwesenheit erscheinen sollen.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Trainingszeit","anzeige":"Trainingszeit","typ":"lookup","opt":{"liste":"Trainingszeiten","pflicht":true}},{"intern":"Person","anzeige":"Trainer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Trainingszeit","AltID"]},{"name":"Springer","titel":"Springer","rechte":"team","zweck":"Springer-Einträge: Trainer übernimmt ein Training.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Trainingszeit","anzeige":"Trainingszeit","typ":"lookup","opt":{"liste":"Trainingszeiten","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"Person","anzeige":"Trainer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Datum","Person","AltID"]},{"name":"MBTag","titel":"Mannschaftsbuch – Tage","rechte":"team","zweck":"Ein Trainingstag im Mannschaftsbuch mit Dokumentation und Bahnbelegung.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"Anwesenheit","anzeige":"Training","typ":"lookup","opt":{"liste":"Anwesenheit"}},{"intern":"Dokumentation","anzeige":"Dokumentation","typ":"note","opt":{}},{"intern":"Bahnen","anzeige":"Bahnen (JSON)","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Gruppe","Datum","AltID"]},{"name":"MBAnwesenheit","titel":"Mannschaftsbuch – Anwesenheit","rechte":"team","zweck":"Anwesenheit mit Verspätung je Schwimmer und Tag.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Tag","anzeige":"Tag","typ":"lookup","opt":{"liste":"MBTag","pflicht":true}},{"intern":"Person","anzeige":"Schwimmer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Status","anzeige":"Status","typ":"wahl","opt":{"werte":["anwesend","abwesend","krank","entschuldigt","beurlaubt","unentschuldigt"]}},{"intern":"Verspaetung","anzeige":"Verspätung (Min.)","typ":"zahl","opt":{}},{"intern":"VerspaetungGrund","anzeige":"Grund der Verspätung","typ":"text","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Tag","Person","AltID"]},{"name":"MBEintrag","titel":"Mannschaftsbuch – Vermerke","rechte":"team","zweck":"Vermerke und Aufgaben zu Schwimmern.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Tag","anzeige":"Tag","typ":"lookup","opt":{"liste":"MBTag"}},{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Person","anzeige":"Schwimmer","typ":"lookup","opt":{"liste":"Personen"}},{"intern":"Art","anzeige":"Art","typ":"wahl","opt":{"werte":["vermerk","aufgabe"]}},{"intern":"Kategorie","anzeige":"Kategorie","typ":"text","opt":{}},{"intern":"Text","anzeige":"Text","typ":"note","opt":{}},{"intern":"Erledigt","anzeige":"Erledigt","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Gruppe","Person","Tag","AltID"]},{"name":"Wettkaempfe","titel":"Wettkämpfe","rechte":"team","zweck":"Wettkämpfe; freigegebene erscheinen (ohne Personendaten) auf der Website.","title_heisst":"Name","bibliothek":false,"spalten":[{"intern":"Ort","anzeige":"Ort","typ":"text","opt":{}},{"intern":"Von","anzeige":"Von","typ":"datum","opt":{"pflicht":true}},{"intern":"Bis","anzeige":"Bis","typ":"datum","opt":{"pflicht":true}},{"intern":"Meldeschluss","anzeige":"Meldeschluss","typ":"zeitpunkt","opt":{}},{"intern":"Pauschale","anzeige":"Pauschale je Abschnitt","typ":"waehrung","opt":{}},{"intern":"Gruppen","anzeige":"Mannschaften","typ":"lookup","opt":{"liste":"Gruppen","mehrfach":true}},{"intern":"Freigegeben","anzeige":"Freigegeben","typ":"janein","opt":{}},{"intern":"OhneAusschreibung","anzeige":"Ohne Ausschreibung","typ":"janein","opt":{}},{"intern":"FreigegebenVon","anzeige":"Freigegeben von","typ":"person","opt":{}},{"intern":"FreigegebenAm","anzeige":"Freigegeben am","typ":"zeitpunkt","opt":{}},{"intern":"MailFreigabe","anzeige":"Mail Freigabe gesendet","typ":"janein","opt":{}},{"intern":"MailMeldeergebnis","anzeige":"Mail Meldeergebnis gesendet","typ":"janein","opt":{}},{"intern":"MailProtokoll","anzeige":"Mail Protokoll gesendet","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Von","Freigegeben","AltID"]},{"name":"WettkampfTage","titel":"Wettkampf – Tage","rechte":"team","zweck":"Tage eines Wettkampfs mit geplanten Abschnitten.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Wettkampf","anzeige":"Wettkampf","typ":"lookup","opt":{"liste":"Wettkaempfe","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"AbschnittePlan","anzeige":"Abschnitte geplant","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Wettkampf","AltID"]},{"name":"WettkampfAnwesenheit","titel":"Wettkampf – Anwesenheit","rechte":"team","zweck":"Erfasste Teilnahme je Wettkampftag und Mannschaft.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Tag","anzeige":"Wettkampftag","typ":"lookup","opt":{"liste":"WettkampfTage","pflicht":true}},{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Tag","AltID"]},{"name":"WettkampfAnwEintrag","titel":"Wettkampf – Anwesenheit Einträge","rechte":"team","zweck":"Teilnahme je Person mit Abschnitten.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"WkAnwesenheit","anzeige":"Wettkampf-Anwesenheit","typ":"lookup","opt":{"liste":"WettkampfAnwesenheit","pflicht":true}},{"intern":"Person","anzeige":"Person","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Rolle","anzeige":"Rolle","typ":"wahl","opt":{"werte":["Sportler","Trainer"]}},{"intern":"Status","anzeige":"Status","typ":"wahl","opt":{"werte":["anwesend","abwesend","entschuldigt"]}},{"intern":"Abschnitte","anzeige":"Abschnitte","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["WkAnwesenheit","Person","AltID"]},{"name":"WettkampfLinks","titel":"Wettkampf – Links","rechte":"team","zweck":"Frei benannte Links (erscheinen öffentlich bei freigegebenen Wettkämpfen).","title_heisst":"Titel","bibliothek":false,"spalten":[{"intern":"Wettkampf","anzeige":"Wettkampf","typ":"lookup","opt":{"liste":"Wettkaempfe","pflicht":true}},{"intern":"Adresse","anzeige":"Adresse","typ":"url","opt":{"pflicht":true}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Wettkampf","AltID"]},{"name":"WettkampfErinnerung","titel":"Wettkampf – Erinnerungen","rechte":"team","zweck":"Wer zu einem Wettkampf erinnert werden will.","title_heisst":"E-Mail","bibliothek":false,"spalten":[{"intern":"Wettkampf","anzeige":"Wettkampf","typ":"lookup","opt":{"liste":"Wettkaempfe","pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Wettkampf","AltID"]},{"name":"WettkampfMailEmpfaenger","titel":"Wettkampf – Mail-Empfänger (vertraulich)","rechte":"vorstand","zweck":"Feste Empfänger für Freigabe-Anfragen und Erinnerungen.","title_heisst":"E-Mail","bibliothek":false,"spalten":[{"intern":"Freigabeanfrage","anzeige":"Freigabe-Anfrage","typ":"janein","opt":{}},{"intern":"ErinnerungMeldeergebnis","anzeige":"Erinnerung Meldeergebnis","typ":"janein","opt":{}},{"intern":"ErinnerungProtokoll","anzeige":"Erinnerung Protokoll","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["AltID"]},{"name":"WettkampfDokumente","titel":"Wettkampf-Dokumente","rechte":"team","zweck":"Ausschreibung, Meldeergebnis, Protokoll (Bibliothek).","title_heisst":"Dateiname","bibliothek":true,"spalten":[{"intern":"Wettkampf","anzeige":"Wettkampf","typ":"lookup","opt":{"liste":"Wettkaempfe","pflicht":true}},{"intern":"Typ","anzeige":"Typ","typ":"wahl","opt":{"werte":["ausschreibung","meldeergebnis","protokoll","sonstiges"]}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Wettkampf","AltID"]},{"name":"WettkampfListe","titel":"Wettkampf – Wettkampfliste","rechte":"team","zweck":"Die einzelnen Wettkämpfe (Nr., Strecke, Jahrgänge, Pflichtzeiten) einer Veranstaltung — aus der DSV7-Ausschreibung oder von Hand.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Wettkampf","anzeige":"Veranstaltung","typ":"lookup","opt":{"liste":"Wettkaempfe","pflicht":true}},{"intern":"Nr","anzeige":"Nr.","typ":"text","opt":{}},{"intern":"Art","anzeige":"Art (V/Z/F/E)","typ":"text","opt":{}},{"intern":"Abschnitt","anzeige":"Abschnitt","typ":"text","opt":{}},{"intern":"Strecke","anzeige":"Strecke","typ":"text","opt":{}},{"intern":"IstStaffel","anzeige":"Staffel","typ":"janein","opt":{}},{"intern":"Geschlecht","anzeige":"Geschlecht (M/W/X/D)","typ":"text","opt":{}},{"intern":"JgVon","anzeige":"Jahrgang von","typ":"zahl","opt":{}},{"intern":"JgBis","anzeige":"Jahrgang bis","typ":"zahl","opt":{}},{"intern":"Wertungen","anzeige":"Wertungen (JSON)","typ":"note","opt":{}},{"intern":"Pflicht","anzeige":"Pflichtzeiten (JSON)","typ":"note","opt":{}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"Quelle","anzeige":"Quelle (dsv7/hand)","typ":"text","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Wettkampf","AltID"]},{"name":"Meldungen","titel":"Meldungen","rechte":"team","zweck":"Meldung einer Mannschaft zu einem Wettkampf.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Wettkampf","anzeige":"Wettkampf","typ":"lookup","opt":{"liste":"Wettkaempfe","pflicht":true}},{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Abschnitte","anzeige":"Abschnitte","typ":"zahl","opt":{}},{"intern":"Wettkampfnummern","anzeige":"Wettkampfnummern","typ":"zahl","opt":{}},{"intern":"OhneWk","anzeige":"Nicht gewählte Wettkämpfe (JSON)","typ":"note","opt":{}},{"intern":"AbschnitteAus","anzeige":"Abschnitte, in denen jemand nicht startet (JSON)","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Wettkampf","Gruppe","AltID"]},{"name":"MeldungStarts","titel":"Meldung – Starts","rechte":"team","zweck":"Einzelne Starts (auch Staffeln) einer Meldung.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Meldung","anzeige":"Meldung","typ":"lookup","opt":{"liste":"Meldungen","pflicht":true}},{"intern":"Person","anzeige":"Schwimmer","typ":"lookup","opt":{"liste":"Personen"}},{"intern":"IstStaffel","anzeige":"Staffel","typ":"janein","opt":{}},{"intern":"Name","anzeige":"Name (wie gemeldet)","typ":"text","opt":{}},{"intern":"Jahrgang","anzeige":"Jahrgang","typ":"zahl","opt":{}},{"intern":"Abschnitt","anzeige":"Abschnitt","typ":"text","opt":{}},{"intern":"WettkampfNr","anzeige":"Wettkampf-Nr.","typ":"text","opt":{}},{"intern":"Strecke","anzeige":"Strecke","typ":"text","opt":{}},{"intern":"Meldezeit","anzeige":"Meldezeit","typ":"text","opt":{}},{"intern":"AttestOk","anzeige":"Attest gültig zum Wettkampf","typ":"janein","opt":{}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Meldung","Person","AltID"]},{"name":"Bestzeiten","titel":"Bestzeiten","rechte":"team","zweck":"Bestzeiten je Schwimmer und Strecke.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Schwimmer","typ":"lookup","opt":{"liste":"Personen"}},{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen"}},{"intern":"Name","anzeige":"Name (wie importiert)","typ":"text","opt":{}},{"intern":"Strecke","anzeige":"Strecke","typ":"text","opt":{"pflicht":true}},{"intern":"Zeit","anzeige":"Zeit","typ":"text","opt":{}},{"intern":"Sekunden","anzeige":"Zeit in Sekunden","typ":"zahl","opt":{}},{"intern":"ImportiertAm","anzeige":"Importiert am","typ":"zeitpunkt","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","Gruppe","Strecke","AltID"]},{"name":"Abzeichen","titel":"Abzeichen","rechte":"team","zweck":"Abzeichen je Mannschaft mit Bild.","title_heisst":"Name","bibliothek":false,"spalten":[{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Bild","anzeige":"Bild","typ":"bild","opt":{}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Gruppe","AltID"]},{"name":"AbzeichenVergabe","titel":"Abzeichen – Vergabe","rechte":"team","zweck":"Wer hat welches Abzeichen wann bekommen.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Abzeichen","anzeige":"Abzeichen","typ":"lookup","opt":{"liste":"Abzeichen","pflicht":true}},{"intern":"Person","anzeige":"Schwimmer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"VergebenAm","anzeige":"Vergeben am","typ":"datum","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Abzeichen","Person","AltID"]},{"name":"SchwimmerDokumente","titel":"Schwimmer-Dokumente","rechte":"team","zweck":"Dokumente zu Schwimmern außer Attesten (Bibliothek).","title_heisst":"Dateiname","bibliothek":true,"spalten":[{"intern":"Person","anzeige":"Schwimmer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Art","anzeige":"Art","typ":"text","opt":{}},{"intern":"Kommentar","anzeige":"Kommentar","typ":"text","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","AltID"]},{"name":"Trainingsplaene","titel":"Trainingspläne","rechte":"team","zweck":"Pläne mit Gliederung; die Zeilen stehen als JSON im Feld „Inhalt“ (ein Speichern = ein Eintrag).","title_heisst":"Titel","bibliothek":false,"spalten":[{"intern":"Inhalt","anzeige":"Inhalt (JSON: Abschnitte, Serien, Sessions)","typ":"note","opt":{}},{"intern":"Freigegeben","anzeige":"Freigegeben","typ":"janein","opt":{}},{"intern":"IstVorlage","anzeige":"Als Vorlage","typ":"janein","opt":{}},{"intern":"Schlagworte","anzeige":"Schlagworte","typ":"text","opt":{}},{"intern":"Intensitaeten","anzeige":"Intensitäten (für den Filter)","typ":"text","opt":{}},{"intern":"UmfangM","anzeige":"Umfang (m)","typ":"zahl","opt":{}},{"intern":"GeloeschtAm","anzeige":"Im Papierkorb seit","typ":"zeitpunkt","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Freigegeben","IstVorlage","GeloeschtAm","AltID"]},{"name":"TPVorlagen","titel":"Trainingsplan – Session-Vorlagen","rechte":"team","zweck":"Wiederverwendbare Sessions.","title_heisst":"Strecke","bibliothek":false,"spalten":[{"intern":"Anzahl","anzeige":"Anzahl","typ":"text","opt":{}},{"intern":"Beschreibung","anzeige":"Beschreibung","typ":"note","opt":{}},{"intern":"Ausruestung","anzeige":"Ausrüstung","typ":"text","opt":{}},{"intern":"Kommentar","anzeige":"Kommentar","typ":"note","opt":{}},{"intern":"Videos","anzeige":"Videos","typ":"note","opt":{}},{"intern":"Werkzeuge","anzeige":"Werkzeuge","typ":"text","opt":{}},{"intern":"Abgang","anzeige":"Abgang (s)","typ":"zahl","opt":{}},{"intern":"Intensitaet","anzeige":"Intensität","typ":"text","opt":{}},{"intern":"Freigegeben","anzeige":"Freigegeben","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Freigegeben","AltID"]},{"name":"TPDateien","titel":"Trainingsplan-Dateien","rechte":"team","zweck":"PDFs zu Trainingsplänen (Bibliothek).","title_heisst":"Dateiname","bibliothek":true,"spalten":[{"intern":"Plan","anzeige":"Trainingsplan","typ":"lookup","opt":{"liste":"Trainingsplaene","pflicht":true}},{"intern":"Sortierung","anzeige":"Sortierung","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Plan","AltID"]},{"name":"TPZuordnung","titel":"Trainingsplan – Planung","rechte":"team","zweck":"Welcher Plan an welchem Tag für welche Mannschaft.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Plan","anzeige":"Trainingsplan","typ":"lookup","opt":{"liste":"Trainingsplaene","pflicht":true}},{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Gruppe","Datum","Plan","AltID"]},{"name":"TPZiel","titel":"Trainingsplan – Wochenziele","rechte":"team","zweck":"Soll-Umfang je Mannschaft und Woche.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen","pflicht":true}},{"intern":"Woche","anzeige":"Woche (Montag)","typ":"datum","opt":{"pflicht":true}},{"intern":"Meter","anzeige":"Meter","typ":"zahl","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Gruppe","Woche","AltID"]},{"name":"Abrechnungen","titel":"Abrechnungen","rechte":"eigene","zweck":"Quartalsabrechnung je Trainer und Bereich.","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Person","anzeige":"Trainer","typ":"lookup","opt":{"liste":"Personen","pflicht":true}},{"intern":"Bereich","anzeige":"Bereich","typ":"wahl","opt":{"werte":["Schwimmen","Triathlon","Fitness"]}},{"intern":"Quartal","anzeige":"Quartal","typ":"wahl","opt":{"werte":["Q1","Q2","Q3","Q4"],"pflicht":true}},{"intern":"Jahr","anzeige":"Jahr","typ":"zahl","opt":{"pflicht":true}},{"intern":"Status","anzeige":"Status","typ":"wahl","opt":{"werte":["entwurf","eingereicht","zurueckgegeben","genehmigt","bezahlt"]}},{"intern":"Kommentar","anzeige":"Kommentar","typ":"note","opt":{}},{"intern":"EingereichtAm","anzeige":"Eingereicht am","typ":"zeitpunkt","opt":{}},{"intern":"Rueckgabegrund","anzeige":"Rückgabegrund","typ":"note","opt":{}},{"intern":"SatzFest","anzeige":"Stundensatz (fest)","typ":"waehrung","opt":{}},{"intern":"GesamtFest","anzeige":"Gesamt (fest)","typ":"waehrung","opt":{}},{"intern":"Archiviert","anzeige":"Archiviert","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Person","Jahr","Status","AltID"]},{"name":"AbrTrainingstage","titel":"Abrechnung – Trainingstage","rechte":"eigene","zweck":"Trainingsstunden einer Abrechnung.","title_heisst":"Mannschaft","bibliothek":false,"spalten":[{"intern":"Abrechnung","anzeige":"Abrechnung","typ":"lookup","opt":{"liste":"Abrechnungen","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{"pflicht":true}},{"intern":"Stunden","anzeige":"Stunden","typ":"zahl","opt":{}},{"intern":"StundenPlan","anzeige":"Stunden laut Plan","typ":"zahl","opt":{}},{"intern":"Quelle","anzeige":"Quelle","typ":"wahl","opt":{"werte":["anwesenheit","springer","manuell"]}},{"intern":"Anwesenheit","anzeige":"Training","typ":"lookup","opt":{"liste":"Anwesenheit"}},{"intern":"Begruendung","anzeige":"Begründung","typ":"note","opt":{}},{"intern":"Vorbereitung","anzeige":"Vorbereitung","typ":"janein","opt":{}},{"intern":"Geloescht","anzeige":"Manuell entfernt","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Abrechnung","AltID"]},{"name":"AbrKilometer","titel":"Abrechnung – Fahrtkosten","rechte":"eigene","zweck":"Kilometer einer Abrechnung.","title_heisst":"Beschreibung","bibliothek":false,"spalten":[{"intern":"Abrechnung","anzeige":"Abrechnung","typ":"lookup","opt":{"liste":"Abrechnungen","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{}},{"intern":"Km","anzeige":"Kilometer","typ":"zahl","opt":{}},{"intern":"Tage","anzeige":"Tage","typ":"zahl","opt":{}},{"intern":"Satz","anzeige":"Satz je km","typ":"zahl","opt":{}},{"intern":"Betrag","anzeige":"Betrag","typ":"waehrung","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Abrechnung","AltID"]},{"name":"AbrSonder","titel":"Abrechnung – Sonstiges","rechte":"eigene","zweck":"Sonderstunden einer Abrechnung.","title_heisst":"Beschreibung","bibliothek":false,"spalten":[{"intern":"Abrechnung","anzeige":"Abrechnung","typ":"lookup","opt":{"liste":"Abrechnungen","pflicht":true}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{}},{"intern":"Stunden","anzeige":"Stunden","typ":"zahl","opt":{}},{"intern":"Geloescht","anzeige":"Manuell entfernt","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Abrechnung","AltID"]},{"name":"AbrWettkampf","titel":"Abrechnung – Wettkämpfe","rechte":"eigene","zweck":"Wettkampfpauschalen einer Abrechnung.","title_heisst":"Name","bibliothek":false,"spalten":[{"intern":"Abrechnung","anzeige":"Abrechnung","typ":"lookup","opt":{"liste":"Abrechnungen","pflicht":true}},{"intern":"WettkampfTag","anzeige":"Wettkampftag","typ":"lookup","opt":{"liste":"WettkampfTage"}},{"intern":"Gruppe","anzeige":"Mannschaft","typ":"lookup","opt":{"liste":"Gruppen"}},{"intern":"Datum","anzeige":"Datum","typ":"datum","opt":{}},{"intern":"Abschnitte","anzeige":"Abschnitte","typ":"zahl","opt":{}},{"intern":"Pauschale","anzeige":"Pauschale","typ":"waehrung","opt":{}},{"intern":"Betrag","anzeige":"Betrag","typ":"waehrung","opt":{}},{"intern":"Quelle","anzeige":"Quelle","typ":"text","opt":{}},{"intern":"Geloescht","anzeige":"Manuell entfernt","typ":"janein","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Abrechnung","AltID"]},{"name":"AbrPruefung","titel":"Abrechnung – Prüfprotokoll (vertraulich)","rechte":"vorstand","zweck":"Genehmigung, Rückgabe und Zahlung mit eingefrorenem Betrag (vom Ablauf geschrieben).","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"AbrechnungID","anzeige":"Abrechnung (ID)","typ":"zahl","opt":{"pflicht":true}},{"intern":"Person","anzeige":"Trainer","typ":"lookup","opt":{"liste":"Personen"}},{"intern":"Vorgang","anzeige":"Vorgang","typ":"wahl","opt":{"werte":["eingereicht","zurueckgegeben","genehmigt","bezahlt","archiviert"]}},{"intern":"Betrag","anzeige":"Betrag zum Zeitpunkt","typ":"waehrung","opt":{}},{"intern":"Durch","anzeige":"Durch","typ":"person","opt":{}},{"intern":"Grund","anzeige":"Grund","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["AbrechnungID","AltID"]},{"name":"Tickets","titel":"Tickets","rechte":"eigene","zweck":"Anliegen an die Verwaltung; Anhänge als Element-Anhänge, Verlauf im Feld „Verlauf“.","title_heisst":"Titel","bibliothek":false,"spalten":[{"intern":"Nummer","anzeige":"Nummer","typ":"text","opt":{}},{"intern":"Beschreibung","anzeige":"Beschreibung","typ":"note","opt":{}},{"intern":"Kategorie","anzeige":"Kategorie","typ":"text","opt":{}},{"intern":"Prioritaet","anzeige":"Priorität","typ":"wahl","opt":{"werte":["niedrig","normal","hoch"]}},{"intern":"Status","anzeige":"Status","typ":"wahl","opt":{"werte":["offen","in_arbeit","wartet","erledigt","geschlossen"]}},{"intern":"ZugewiesenAn","anzeige":"Zugewiesen an","typ":"person","opt":{}},{"intern":"GeschlossenAm","anzeige":"Geschlossen am","typ":"zeitpunkt","opt":{}},{"intern":"Verlauf","anzeige":"Verlauf","typ":"note","opt":{"anhaengen":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Status","AltID"]},{"name":"Benachrichtigungen","titel":"Benachrichtigungen","rechte":"lesen","zweck":"Mitteilungen der Verwaltung an alle.","title_heisst":"Titel","bibliothek":false,"spalten":[{"intern":"Text","anzeige":"Text","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["AltID"]},{"name":"BenachrichtigungGelesen","titel":"Benachrichtigungen – gelesen","rechte":"eigene","zweck":"Lesebestätigung (eigene).","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Benachrichtigung","anzeige":"Benachrichtigung","typ":"lookup","opt":{"liste":"Benachrichtigungen","pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Benachrichtigung","AltID"]},{"name":"Einstellungen","titel":"Persönliche Einstellungen","rechte":"eigene","zweck":"Je Konto: Standardmannschaft und weitere Vorlieben (eigene).","title_heisst":"leer","bibliothek":false,"spalten":[{"intern":"Standardgruppe","anzeige":"Standardmannschaft","typ":"lookup","opt":{"liste":"Gruppen"}},{"intern":"Weitere","anzeige":"Weitere (JSON)","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["AltID"]},{"name":"Rechte","titel":"Rechte (vertraulich)","rechte":"vorstand","zweck":"Einzelrechte je Konto (wie im Plugin, z. B. schwimmen.anw.create). Die App liest die eigenen über einen Ablauf.","title_heisst":"Recht","bibliothek":false,"spalten":[{"intern":"Konto","anzeige":"Konto","typ":"person","opt":{"pflicht":true}},{"intern":"GewaehrtVon","anzeige":"Gewährt von","typ":"person","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Konto","AltID"]},{"name":"RechteVorlagen","titel":"Rechte-Vorlagen (vertraulich)","rechte":"vorstand","zweck":"Benannte Rechte-Sätze zum schnellen Zuweisen.","title_heisst":"Name","bibliothek":false,"spalten":[{"intern":"Beschreibung","anzeige":"Beschreibung","typ":"note","opt":{}},{"intern":"RechteJSON","anzeige":"Rechte (JSON)","typ":"note","opt":{}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["AltID"]},{"name":"Protokoll","titel":"Protokoll (vertraulich)","rechte":"vorstand","zweck":"Wer hat wann was getan — geschrieben vom Ablauf, für Trainer nicht änderbar.","title_heisst":"Aktion","bibliothek":false,"spalten":[{"intern":"Konto","anzeige":"Konto","typ":"person","opt":{}},{"intern":"KontoName","anzeige":"Name","typ":"text","opt":{}},{"intern":"Bereich","anzeige":"Bereich","typ":"text","opt":{}},{"intern":"ZielTyp","anzeige":"Ziel-Typ","typ":"text","opt":{}},{"intern":"ZielID","anzeige":"Ziel-ID","typ":"text","opt":{}},{"intern":"ZielName","anzeige":"Ziel","typ":"text","opt":{}},{"intern":"Erfolg","anzeige":"Erfolgreich","typ":"janein","opt":{}},{"intern":"Details","anzeige":"Details","typ":"note","opt":{}},{"intern":"Zeitpunkt","anzeige":"Zeitpunkt","typ":"zeitpunkt","opt":{"pflicht":true}},{"intern":"AltID","anzeige":"Herkunft (alte ID)","typ":"text","opt":{}}],"indizes":["Zeitpunkt","Bereich","AltID"]}]};
  const BATCH = 50;                 // Einträge je Sammelanfrage
  const GRUPPE_VORSTAND = 'LSV07 Vorstand', GRUPPE_TRAINER = 'LSV07 Trainer';
  const MAGIC = 'LSV07EXP1', RUNDEN = 310000;

  if (!SCHEMA) { alert('Schema fehlt — bitte das erzeugte Skript (lsv07-einrichten.js) verwenden.'); return; }
  const webUrl = (window._spPageContextInfo && _spPageContextInfo.webAbsoluteUrl) || (location.origin + location.pathname.replace(/\/(SitePages|Lists|_layouts|Shared%20Documents|Forms)\/.*$/i, '').replace(/\/$/, ''));
  const webRel = new URL(webUrl).pathname.replace(/\/$/, '');

  // ── Oberfläche ──────────────────────────────────────────────────────
  document.getElementById('lsv07-einrichten')?.remove();
  const box = document.createElement('div');
  box.id = 'lsv07-einrichten';
  box.setAttribute('role', 'dialog');
  box.innerHTML = `
    <style>
      #lsv07-einrichten{position:fixed;top:12px;right:12px;width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;z-index:2147483647;background:#fff;color:#1b1b1b;border:1px solid #888;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:14px/1.45 Segoe UI,system-ui,sans-serif;padding:14px 16px}
      #lsv07-einrichten h2{font-size:17px;margin:0 0 6px}
      #lsv07-einrichten button{font:inherit;padding:6px 12px;border-radius:6px;border:1px solid #0f6cbd;background:#0f6cbd;color:#fff;cursor:pointer;margin:4px 6px 4px 0}
      #lsv07-einrichten button.zweit{background:#fff;color:#0f6cbd}
      #lsv07-einrichten button:disabled{opacity:.5;cursor:default}
      #lsv07-einrichten input[type=password],#lsv07-einrichten input[type=email],#lsv07-einrichten input[type=text]{font:inherit;padding:4px 6px;border:1px solid #888;border-radius:4px;width:100%;box-sizing:border-box}
      #lsv07-einrichten .log{background:#f4f4f4;border-radius:6px;padding:6px 8px;font:12px/1.4 Consolas,monospace;max-height:220px;overflow:auto;white-space:pre-wrap;margin-top:8px}
      #lsv07-einrichten .balken{height:10px;background:#e5e5e5;border-radius:5px;overflow:hidden;margin-top:8px}
      #lsv07-einrichten .balken>span{display:block;height:100%;width:0;background:#0f6cbd;transition:width .2s}
      #lsv07-einrichten table{border-collapse:collapse;width:100%;font-size:13px}
      #lsv07-einrichten td{padding:3px 4px;border-bottom:1px solid #ddd;vertical-align:middle}
      #lsv07-einrichten .ok{color:#107c10}#lsv07-einrichten .fehler{color:#c50f1f}
      #lsv07-einrichten .x{position:absolute;top:6px;right:8px;background:none;border:0;color:#555;font-size:18px}
    </style>
    <button class="x" title="Schließen" data-a="zu">✕</button>
    <h2>LSV07 Intern → SharePoint</h2>
    <div data-a="site"></div>
    <div><button data-a="einrichten">1. Einrichten</button><button class="zweit" data-a="importwahl">2. Import …</button><button class="zweit" data-a="oeffentlich" title="Nur auf der Site „LSV07 Öffentlich“ ausführen">Öffentliche Site</button></div>
    <div data-a="import" hidden>
      <p>Export-Datei (<code>.lsv07exp</code>) aus „Admin → Daten einlesen → Power-App-Export“:</p>
      <input type="file" data-a="datei" accept=".lsv07exp">
      <p>Export-Passwort:</p><input type="password" data-a="pw" autocomplete="off">
      <button data-a="oeffnen">Datei öffnen</button>
      <div data-a="konten"></div>
    </div>
    <div class="balken"><span data-a="balken"></span></div>
    <div class="log" data-a="log" aria-live="polite"></div>`;
  document.body.appendChild(box);
  const $ = a => box.querySelector(`[data-a="${a}"]`);
  const log = (t, art) => { const z = document.createElement('div'); if (art) z.className = art; z.textContent = t; $('log').appendChild(z); $('log').scrollTop = 1e9; };
  const balken = (n, g) => { $('balken').style.width = (g ? Math.round(100 * n / g) : 0) + '%'; };
  $('zu').onclick = () => box.remove();
  $('site').textContent = 'Site: ' + webUrl;

  // ── SharePoint-REST ─────────────────────────────────────────────────
  let digest = '', digestBis = 0;
  async function neuerDigest() {
    if (digest && Date.now() < digestBis) return digest;
    const r = await fetch(webUrl + '/_api/contextinfo', { method: 'POST', headers: { Accept: 'application/json;odata=nometadata' }, credentials: 'include' });
    if (!r.ok) throw new Error('Anmeldung an SharePoint fehlt (contextinfo ' + r.status + ').');
    const j = await r.json();
    digest = j.FormDigestValue; digestBis = Date.now() + ((j.FormDigestTimeoutSeconds || 1800) - 120) * 1000;
    return digest;
  }
  async function sp(methode, pfad, body, extra = {}) {
    for (let versuch = 0; ; versuch++) {
      const h = { Accept: 'application/json;odata=nometadata', ...extra.kopf };
      if (methode !== 'GET') h['X-RequestDigest'] = await neuerDigest();
      let daten = body;
      if (body !== undefined && !(body instanceof ArrayBuffer) && !(body instanceof Uint8Array) && !(body instanceof Blob) && typeof body !== 'string') { daten = JSON.stringify(body); h['Content-Type'] = 'application/json;odata=nometadata'; }
      if (extra.merge) { h['X-HTTP-Method'] = 'MERGE'; h['IF-MATCH'] = '*'; }
      const r = await fetch(pfad.startsWith('http') ? pfad : webUrl + pfad, { method: methode, headers: h, body: daten, credentials: 'include' });
      if ((r.status === 429 || r.status === 503) && versuch < 6) { const w = +(r.headers.get('Retry-After') || 5); log(`SharePoint bremst — warte ${w} s …`); await new Promise(s => setTimeout(s, w * 1000)); continue; }
      if (r.status === 404 && extra.null404) return null;
      if (!r.ok) { let m = ''; try { const j = await r.json(); m = j['odata.error']?.message?.value || j.error?.message?.value || j.error?.message || ''; } catch (e) {} throw new Error(`${methode} ${pfad.split('?')[0]}: ${r.status} ${m}`); }
      if (r.status === 204) return null;
      const t = r.headers.get('Content-Type') || '';
      return t.includes('json') ? r.json() : r.text();
    }
  }
  const esc = s => String(s).replace(/'/g, "''");
  const listUrl = l => webRel + (l.bibliothek ? '/' : '/Lists/') + l.name;
  const L = l => `/_api/web/GetList(@u)`;
  const Q = l => `@u='${encodeURIComponent(esc(listUrl(l)))}'`;
  const api = (l, rest, q = '') => `${L(l)}${rest}?${Q(l)}${q ? '&' + q : ''}`;

  /* $batch: mehrere Anfragen in einer. anfragen = [{methode, pfad, body, merge}] → [{status, daten}] */
  async function batch(anfragen) {
    const b = 'batch_' + crypto.randomUUID(), c = 'changeset_' + crypto.randomUUID();
    let s = `--${b}\r\nContent-Type: multipart/mixed; boundary=${c}\r\n\r\n`;
    for (const a of anfragen) {
      s += `--${c}\r\nContent-Type: application/http\r\nContent-Transfer-Encoding: binary\r\n\r\n`;
      s += `${a.methode} ${webUrl}${a.pfad} HTTP/1.1\r\nAccept: application/json;odata=nometadata\r\nContent-Type: application/json;odata=nometadata\r\n`;
      if (a.merge) s += `X-HTTP-Method: MERGE\r\nIF-MATCH: *\r\n`;
      s += `\r\n${a.body !== undefined ? JSON.stringify(a.body) : ''}\r\n`;
    }
    s += `--${c}--\r\n--${b}--\r\n`;
    for (let versuch = 0; ; versuch++) {
      const r = await fetch(webUrl + '/_api/$batch', { method: 'POST', credentials: 'include', headers: { Accept: 'application/json;odata=nometadata', 'X-RequestDigest': await neuerDigest(), 'Content-Type': `multipart/mixed; boundary=${b}` }, body: s });
      if ((r.status === 429 || r.status === 503) && versuch < 6) { const w = +(r.headers.get('Retry-After') || 5); log(`SharePoint bremst — warte ${w} s …`); await new Promise(x => setTimeout(x, w * 1000)); continue; }
      if (!r.ok) throw new Error('Sammelanfrage: ' + r.status);
      const text = await r.text();
      const teile = text.split(/\r?\n--[^\r\n]+/).filter(t => /HTTP\/1\.1 \d{3}/.test(t));
      return teile.map(t => {
        const st = +(/HTTP\/1\.1 (\d{3})/.exec(t)[1]);
        const k = t.indexOf('{'); let daten = null;
        if (k >= 0) { try { daten = JSON.parse(t.slice(k, t.lastIndexOf('}') + 1)); } catch (e) {} }
        return { status: st, daten };
      });
    }
  }

  // ── Felder ──────────────────────────────────────────────────────────
  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function schemaXml(s, listIds) {
    // Anzeigename = interner Name: die Power App spricht Spalten über den Anzeigenamen an — schlicht hält die Formeln stabil
    const o = s.opt || {}, n = s.intern, a = `DisplayName="${n}" Name="${n}" StaticName="${n}"${o.pflicht ? ' Required="TRUE"' : ''}`;
    switch (s.typ) {
      case 'text': return `<Field Type="Text" ${a} MaxLength="255"/>`;
      case 'note': return `<Field Type="Note" ${a} NumLines="6" RichText="FALSE" UnlimitedLengthInDocumentLibrary="TRUE"${o.anhaengen ? ' AppendOnly="TRUE"' : ''}/>`;
      case 'zahl': return `<Field Type="Number" ${a}/>`;
      case 'waehrung': return `<Field Type="Currency" ${a} LCID="1031" Decimals="2"/>`;
      case 'janein': return `<Field Type="Boolean" ${a}><Default>0</Default></Field>`;
      case 'datum': return `<Field Type="DateTime" ${a} Format="DateOnly"/>`;
      case 'zeitpunkt': return `<Field Type="DateTime" ${a} Format="DateTime"/>`;
      case 'wahl': return `<Field Type="${o.mehrfach ? 'MultiChoice' : 'Choice'}" ${a} Format="Dropdown"><CHOICES>${o.werte.map(w => `<CHOICE>${xmlEsc(w)}</CHOICE>`).join('')}</CHOICES></Field>`;
      case 'lookup': return `<Field Type="${o.mehrfach ? 'LookupMulti' : 'Lookup'}" ${a} List="{${listIds[o.liste]}}" ShowField="Title"${o.mehrfach ? ' Mult="TRUE"' : ''}/>`;
      case 'person': return `<Field Type="User" ${a} UserSelectionMode="PeopleOnly" UserSelectionScope="0"/>`;
      case 'url': return `<Field Type="URL" ${a} Format="Hyperlink"/>`;
      case 'bild': return `<Field Type="Thumbnail" ${a}/>`;
    }
    throw new Error('Unbekannter Spaltentyp ' + s.typ);
  }

  // ── 1. Einrichten ───────────────────────────────────────────────────
  async function gruppe(titel, beschreibung) {
    const g = await sp('GET', `/_api/web/sitegroups?$filter=Title eq '${esc(titel)}'&$select=Id,Title`);
    if (g.value.length) return g.value[0].Id;
    const n = await sp('POST', '/_api/web/sitegroups', { Title: titel, Description: beschreibung });
    log('Gruppe angelegt: ' + titel, 'ok');
    return n.Id;
  }
  async function rolle(typ) { return (await sp('GET', `/_api/web/roledefinitions/getbytype(${typ})?$select=Id`)).Id; }

  async function einrichten() {
    const ich = await sp('GET', '/_api/web/currentuser?$select=Id,Title,IsSiteAdmin');
    log(`Angemeldet als ${ich.Title}.`);
    const vorstand = await gruppe(GRUPPE_VORSTAND, 'Vorstand: sieht und bearbeitet alles, auch Vertrauliches.');
    const trainer = await gruppe(GRUPPE_TRAINER, 'Trainerinnen und Trainer: Zugriff über die Power App.');
    const besitzer = (await sp('GET', '/_api/web/associatedownergroup?$select=Id')).Id;
    const R = { lesen: await rolle(2), beitragen: await rolle(3), voll: await rolle(5) };
    const listIds = {};
    const n = SCHEMA.listen.length; let i = 0;
    for (const l of SCHEMA.listen) {
      balken(++i, n);
      let info = await sp('GET', api(l, '', '$select=Id,Title'), undefined, { null404: true });
      if (!info) {
        await sp('POST', '/_api/web/lists', { Title: l.name, BaseTemplate: l.bibliothek ? 101 : 100, Description: l.zweck, AllowContentTypes: true, ContentTypesEnabled: false });
        info = await sp('GET', api(l, '', '$select=Id,Title'));
        log(`Liste angelegt: ${l.titel}`, 'ok');
      }
      listIds[l.name] = info.Id;
      const einst = { Description: l.titel + ' — ' + l.zweck, EnableVersioning: true, MajorVersionLimit: 50 };   // Titel bleibt der schlichte Name (Datenquelle der App)
      if (!l.bibliothek) einst.EnableAttachments = l.name === 'Tickets';          // Anhänge nur bei Tickets
      if (l.rechte === 'eigene') { einst.ReadSecurity = 2; einst.WriteSecurity = 2; }   // nur eigene Einträge
      await sp('POST', api(l, ''), einst, { merge: true });
      // Titel-Spalte
      if (!l.bibliothek) await sp('POST', api(l, "/fields/getbyinternalnameortitle('Title')"), { Required: false }, { merge: true });
      // Spalten
      const da = new Set((await sp('GET', api(l, '/fields', '$select=InternalName&$top=500'))).value.map(f => f.InternalName));
      for (const s of l.spalten) {
        if (!da.has(s.intern)) {
          await sp('POST', api(l, '/fields/CreateFieldAsXml'), { parameters: { SchemaXml: schemaXml(s, listIds), Options: 8 + 16 } });
        }
      }
      for (const ix of l.indizes) await sp('POST', api(l, `/fields/getbyinternalnameortitle('${ix}')`), { Indexed: true }, { merge: true });
      // Rechte: Vererbung trennen, Besitzer + Vorstand Vollzugriff, Trainer je nach Stufe
      await sp('POST', api(l, '/breakroleinheritance(copyRoleAssignments=false,clearSubscopes=true)'));
      for (const [p, r] of [[besitzer, R.voll], [vorstand, R.voll]]) await sp('POST', api(l, `/roleassignments/addroleassignment(principalid=${p},roledefid=${r})`));
      if (l.rechte === 'lesen') await sp('POST', api(l, `/roleassignments/addroleassignment(principalid=${trainer},roledefid=${R.lesen})`));
      if (l.rechte === 'team' || l.rechte === 'eigene') await sp('POST', api(l, `/roleassignments/addroleassignment(principalid=${trainer},roledefid=${R.beitragen})`));
      if (l.rechte === 'vorstand') { try { await sp('POST', api(l, `/roleassignments/removeroleassignment(principalid=${trainer},roledefid=${R.beitragen})`)); } catch (e) {} }
    }
    log(`Fertig: ${n} Listen eingerichtet. Jetzt in „Website-Einstellungen → Personen und Gruppen“ die Mitglieder von „${GRUPPE_VORSTAND}“ und „${GRUPPE_TRAINER}“ eintragen.`, 'ok');
  }

  // ── Öffentliche Site (nur freigegebene Wettkämpfe, keine Personendaten) ─
  // Auf der Site „LSV07 Öffentlich“ ausführen. Die Liste füllt der Ablauf „LSV07WettkampfVeroeffentlichen“,
  // die Website liest sie mit einer App-Registrierung, die nur diese Site lesen darf (Sites.Selected).
  const OEFFENTLICH = { name: 'Wettkaempfe', titel: 'Wettkämpfe (öffentlich)', bibliothek: false, zweck: 'Freigegebene Wettkämpfe für die Website — ohne Personendaten.',
    spalten: [['QuelleID', 'text'], ['Ort', 'text'], ['Von', 'datum'], ['Bis', 'datum'], ['Meldeschluss', 'zeitpunkt'], ['Mannschaften', 'note'], ['Links', 'note'], ['Dokumente', 'note']]
      .map(([intern, typ]) => ({ intern, typ, opt: {} })), indizes: ['QuelleID'] };
  async function oeffentlichEinrichten() {
    const web = await sp('GET', '/_api/web?$select=Title,Url');
    if (/intern/i.test(web.Url) && !confirm(`Diese Site heißt „${web.Title}“. Die öffentliche Liste gehört auf eine eigene Site (z. B. „LSV07 Öffentlich“). Trotzdem hier anlegen?`)) { log('Abgebrochen.', 'fehler'); return; }
    const l = OEFFENTLICH;
    let info = await sp('GET', api(l, '', '$select=Id,Title'), undefined, { null404: true });
    if (!info) { await sp('POST', '/_api/web/lists', { Title: l.name, BaseTemplate: 100, Description: l.zweck }); info = await sp('GET', api(l, '', '$select=Id,Title')); log('Liste angelegt: ' + l.titel, 'ok'); }
    await sp('POST', api(l, ''), { Description: l.titel + ' — ' + l.zweck, EnableAttachments: false }, { merge: true });
    const da = new Set((await sp('GET', api(l, '/fields', '$select=InternalName&$top=500'))).value.map(f => f.InternalName));
    for (const s of l.spalten) if (!da.has(s.intern)) await sp('POST', api(l, '/fields/CreateFieldAsXml'), { parameters: { SchemaXml: schemaXml(s, {}), Options: 8 + 16 } });
    for (const ix of l.indizes) await sp('POST', api(l, `/fields/getbyinternalnameortitle('${ix}')`), { Indexed: true }, { merge: true });
    log(`Fertig: Liste „${l.name}“ und die Bibliothek „Dokumente“ der Site sind bereit. Mitglieder dieser Site sollten nur das Dienstkonto und die Besitzer sein.`, 'ok');
  }

  // ── Export-Datei lesen ──────────────────────────────────────────────
  async function entschluesseln(buf, pw) {
    const u = new Uint8Array(buf), m = new TextEncoder().encode(MAGIC);
    if (u.length < m.length + 44 || new TextDecoder().decode(u.slice(0, m.length)) !== MAGIC) throw new Error('Das ist keine Export-Datei des internen Bereichs.');
    const salz = u.slice(m.length, m.length + 16), iv = u.slice(m.length + 16, m.length + 28), ct = u.slice(m.length + 28);
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: RUNDEN }, basis, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: m, tagLength: 128 }, key, ct)); }
    catch (e) { throw new Error('Passwort falsch (oder Datei beschädigt).'); }
  }
  /* ZIP ohne Kompression lesen: Zentralverzeichnis → Einträge. */
  function zipLesen(u) {
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('ZIP-Verzeichnis nicht gefunden.');
    const anzahl = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const td = new TextDecoder(), aus = {};
    for (let i = 0; i < anzahl; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP beschädigt.');
      const methode = dv.getUint16(p + 10, true), groesse = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), kl = dv.getUint16(p + 32, true), lh = dv.getUint32(p + 42, true);
      const name = td.decode(u.subarray(p + 46, p + 46 + nl));
      if (methode !== 0) throw new Error('ZIP-Eintrag komprimiert: ' + name);
      const start = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true);
      aus[name] = u.subarray(start, start + groesse);
      p += 46 + nl + xl + kl;
    }
    return aus;
  }

  // ── 2. Import ───────────────────────────────────────────────────────
  let EXPORT = null;
  async function oeffnen() {
    const f = $('datei').files[0]; const pw = $('pw').value;
    if (!f) { log('Bitte die Export-Datei wählen.', 'fehler'); return; }
    if (!pw) { log('Bitte das Export-Passwort eingeben.', 'fehler'); return; }
    log('Datei wird entschlüsselt …');
    const zip = zipLesen(await entschluesseln(await f.arrayBuffer(), pw));
    $('pw').value = '';
    const td = new TextDecoder();
    const man = JSON.parse(td.decode(zip['manifest.json']));
    if (man.version !== 1) throw new Error('Unbekannte Version der Export-Datei.');
    const daten = {}; for (const l of man.listen) daten[l.name] = JSON.parse(td.decode(zip['daten/' + l.name + '.json']));
    EXPORT = { man, daten, zip };
    log(`Geöffnet: ${man.listen.reduce((s, l) => s + l.anzahl, 0)} Einträge in ${man.listen.length} Listen, ${man.konten.length} Konten (Export vom ${man.erstellt.slice(0, 10)}).`, 'ok');
    for (const b of man.bericht || []) log('Hinweis: ' + b);
    kontenZeigen();
  }

  function kontenZeigen() {
    const k = EXPORT.man.konten;
    let h = '<p><b>Konten zuordnen:</b> Microsoft-365-Adresse je WordPress-Konto (vorausgefüllt mit der WordPress-Adresse; leer lassen = nicht zuordnen).</p><table>';
    for (const x of k) h += `<tr><td>${xmlEsc(x.name)}<br><small>${xmlEsc(x.login)}</small></td><td><input type="email" data-k="${xmlEsc(x.id)}" value="${xmlEsc(x.email)}"></td><td data-ks="${xmlEsc(x.id)}"></td></tr>`;
    h += '</table><button data-a="pruefen">Konten prüfen</button><button data-a="start" disabled>Import starten</button>';
    $('konten').innerHTML = h;
    $('pruefen').onclick = () => schritt(kontenPruefen);
    $('start').onclick = () => schritt(importieren);
  }

  const KONTO = {};   // wp:ID → {id, login}
  let kontenOk = false;
  async function kontenPruefen() {
    let ok = 0, fehl = 0;
    for (const inp of box.querySelectorAll('input[data-k]')) {
      const wp = inp.dataset.k, mail = inp.value.trim(), zelle = box.querySelector(`[data-ks="${CSS.escape(wp)}"]`);
      delete KONTO[wp];
      if (!mail) { zelle.textContent = '—'; continue; }
      try {
        const u = await sp('POST', '/_api/web/ensureuser', { logonName: 'i:0#.f|membership|' + mail });
        KONTO[wp] = { id: u.Id, login: u.LoginName, mail };
        zelle.innerHTML = '<span class="ok">✓</span>'; ok++;
      } catch (e) { zelle.innerHTML = '<span class="fehler">unbekannt</span>'; fehl++; }
    }
    log(`Konten: ${ok} zugeordnet${fehl ? `, ${fehl} unbekannt (bitte korrigieren oder leeren)` : ''}.`, fehl ? 'fehler' : 'ok');
    kontenOk = fehl === 0;
  }

  function wert(s, v) {
    switch (s.typ) {
      case 'datum': return v + 'T12:00:00Z';   // Mittag UTC: kein Tagessprung durch Zeitzonen
      case 'url': return { Url: v.url, Description: v.text || v.url };
      default: return v;
    }
  }

  async function bestehende(l) {
    const m = new Map();
    let url = api(l, '/items', `$select=Id,AltID&$top=5000`);
    while (url) {
      const r = await sp('GET', url);
      for (const x of r.value) if (x.AltID) m.set(x.AltID, x.Id);
      url = r['odata.nextLink'] || null;
    }
    return m;
  }

  async function importieren() {
    if (!EXPORT) return;
    const ID = {};   // Liste → Map(AltID → Id)
    const gesamt = SCHEMA.listen.reduce((s, l) => s + (EXPORT.daten[l.name] || []).length, 0);
    let fertig = 0, ohneKonto = new Set(), fehler = 0;
    const loginVon = wp => KONTO[wp]?.login;
    for (const l of SCHEMA.listen) {
      const zeilen = EXPORT.daten[l.name] || [];
      ID[l.name] = await bestehende(l);
      if (!zeilen.length) continue;
      const sp_ = Object.fromEntries(l.spalten.map(s => [s.intern, s]));
      const offen = zeilen.filter(z => !ID[l.name].has(z.alt));
      if (offen.length < zeilen.length) log(`${l.titel}: ${zeilen.length - offen.length} schon da, übersprungen.`);
      const body = z => {
        const b = { AltID: z.alt };
        for (const [k, v] of Object.entries(z.f || {})) b[k] = k === 'Title' ? v : wert(sp_[k], v);
        for (const [k, v] of Object.entries(z.r || {})) {
          const ziel = sp_[k].opt.liste, hol = ref => ID[ziel].get(ref.split('|').slice(1).join('|'));
          if (Array.isArray(v)) b[k + 'Id'] = v.map(hol).filter(Boolean);
          else { const id = hol(v); if (id) b[k + 'Id'] = id; }
        }
        for (const [k, v] of Object.entries(z.k || {})) { if (KONTO[v]) b[k + 'Id'] = KONTO[v].id; else ohneKonto.add(v); }
        for (const [k, v] of Object.entries(z.id_von || {})) { const [ziel, alt] = [v.split('|')[0], v.split('|').slice(1).join('|')]; const id = ID[ziel].get(alt); if (id) b[k] = id; }
        return b;
      };
      if (l.bibliothek) {
        for (const z of offen) {
          const inhalt = EXPORT.zip[z.datei];
          if (!inhalt) { log(`${l.titel}: Datei fehlt im Export: ${z.datei}`, 'fehler'); fehler++; continue; }
          const name = (z.alt.replace(/[^a-z0-9]+/gi, '-') + '-' + z.name).replace(/["*:<>?/\\|#%]/g, '_').slice(0, 200);
          const f = await sp('POST', `/_api/web/GetFolderByServerRelativeUrl(@f)/Files/add(url=@n,overwrite=true)?@f='${encodeURIComponent(esc(listUrl(l)))}'&@n='${encodeURIComponent(esc(name))}'`, inhalt);
          const it = await sp('GET', `/_api/web/GetFileByServerRelativeUrl(@f)/ListItemAllFields?@f='${encodeURIComponent(esc(f.ServerRelativeUrl))}'&$select=Id`);
          const b = body(z);
          await sp('POST', api(l, `/items(${it.Id})`), b, { merge: true });
          ID[l.name].set(z.alt, it.Id);
          if (z.autor && loginVon(z.autor)) await autorSetzen(l, it.Id, loginVon(z.autor)); else if (z.autor) ohneKonto.add(z.autor);
          balken(++fertig, gesamt);
        }
        log(`${l.titel}: ${offen.length} Dateien hochgeladen.`, 'ok');
        continue;
      }
      for (let i = 0; i < offen.length; i += BATCH) {
        const stueck = offen.slice(i, i + BATCH);
        const antw = await batch(stueck.map(z => ({ methode: 'POST', pfad: api(l, '/items'), body: body(z) })));
        const nach = [];
        antw.forEach((a, j) => {
          const z = stueck[j];
          if (a.status >= 200 && a.status < 300 && a.daten && a.daten.Id) {
            ID[l.name].set(z.alt, a.daten.Id);
            if (z.autor) { if (loginVon(z.autor)) nach.push({ methode: 'POST', pfad: api(l, `/items(${a.daten.Id})/ValidateUpdateListItem`), body: { formValues: [{ FieldName: 'Author', FieldValue: JSON.stringify([{ Key: loginVon(z.autor) }]) }, { FieldName: 'Editor', FieldValue: JSON.stringify([{ Key: loginVon(z.autor) }]) }], bNewDocumentUpdate: true } }); else ohneKonto.add(z.autor); }
          } else { fehler++; log(`${l.titel} ${z.alt}: ${a.status} ${a.daten?.['odata.error']?.message?.value || ''}`, 'fehler'); }
        });
        if (nach.length) { const r2 = await batch(nach); r2.forEach(a => { if (a.status >= 300) { fehler++; log(`${l.titel}: Ersteller nicht gesetzt (${a.status})`, 'fehler'); } }); }
        // Bilder und Anhänge (einzeln, Binärdaten)
        for (const z of stueck) {
          const id = ID[l.name].get(z.alt); if (!id) continue;
          for (const [k, pfad] of Object.entries(z.bild || {})) await bildSetzen(l, id, k, pfad);
          for (const a of z.anh || []) {
            const inhalt = EXPORT.zip[a.datei]; if (!inhalt) { fehler++; log(`Anhang fehlt: ${a.datei}`, 'fehler'); continue; }
            await sp('POST', api(l, `/items(${id})/AttachmentFiles/add(FileName=@n)`, `@n='${encodeURIComponent(esc(a.name.replace(/["*:<>?/\\|#%]/g, '_')))}'`), inhalt);
          }
        }
        fertig += stueck.length; balken(fertig, gesamt);
      }
      log(`${l.titel}: ${offen.length} eingespielt.`, 'ok');
    }
    // Nachzählen
    let abw = 0;
    for (const l of SCHEMA.listen) {
      const soll = (EXPORT.daten[l.name] || []).length; if (!soll) continue;
      const ist = (await bestehende(l)).size;
      if (ist < soll) { abw++; log(`${l.titel}: ${ist} von ${soll} — bitte Import wiederholen (setzt fort).`, 'fehler'); }
    }
    if (ohneKonto.size) log(`${ohneKonto.size} Konten ohne Zuordnung: deren Einträge gehören dir; „nur eigene“-Listen sieht dann nur der Vorstand.`, 'fehler');
    log(abw || fehler ? `Import mit ${fehler} Fehlern beendet.` : 'Import vollständig. Die Export-Datei jetzt bitte löschen.', abw || fehler ? 'fehler' : 'ok');
  }

  async function autorSetzen(l, id, login) {
    await sp('POST', api(l, `/items(${id})/ValidateUpdateListItem`), { formValues: [{ FieldName: 'Author', FieldValue: JSON.stringify([{ Key: login }]) }, { FieldName: 'Editor', FieldValue: JSON.stringify([{ Key: login }]) }], bNewDocumentUpdate: true });
  }

  let assetsListe = null;
  async function bildSetzen(l, id, feld, pfad) {
    const inhalt = EXPORT.zip[pfad]; if (!inhalt) { log('Bild fehlt: ' + pfad, 'fehler'); return; }
    if (!assetsListe) { await sp('POST', '/_api/web/lists/EnsureSiteAssetsLibrary'); assetsListe = true; }
    const info = await sp('GET', api(l, '', '$select=Id'));
    const ordner = `${webRel}/SiteAssets/Lists/${info.Id}`;
    for (const o of [`${webRel}/SiteAssets/Lists`, ordner]) { try { await sp('POST', `/_api/web/folders/add(@f)?@f='${encodeURIComponent(esc(o))}'`); } catch (e) {} }
    const name = pfad.split('/').pop().replace(/["*:<>?/\\|#%]/g, '_');
    const f = await sp('POST', `/_api/web/GetFolderByServerRelativeUrl(@f)/Files/add(url=@n,overwrite=true)?@f='${encodeURIComponent(esc(ordner))}'&@n='${encodeURIComponent(esc(name))}'`, inhalt);
    await sp('POST', api(l, `/items(${id})`), { [feld]: JSON.stringify({ type: 'thumbnail', fileName: name, serverRelativeUrl: f.ServerRelativeUrl }) }, { merge: true });
  }

  // ── Ablauf ──────────────────────────────────────────────────────────
  let laeuft = false;
  async function schritt(fn) {
    if (laeuft) return;
    laeuft = true; box.querySelectorAll('button:not(.x)').forEach(b => b.disabled = true);
    try { await fn(); }
    catch (e) { log('Abgebrochen: ' + e.message, 'fehler'); console.error(e); }
    finally { laeuft = false; box.querySelectorAll('button:not(.x)').forEach(b => b.disabled = false); if ($('start')) $('start').disabled = !kontenOk; }
  }
  $('einrichten').onclick = () => schritt(einrichten);
  $('importwahl').onclick = () => { $('import').hidden = !$('import').hidden; };
  $('oeffentlich').onclick = () => schritt(oeffentlichEinrichten);
  $('oeffnen').onclick = () => schritt(oeffnen);
  log('Bereit. „1. Einrichten“ legt Listen und Rechte an; danach „2. Import“.');
})();
