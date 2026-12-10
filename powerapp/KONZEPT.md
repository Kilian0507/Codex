# LSV07 Intern als Power App — Konzept

Stand: 10.12.2026. Der interne Bereich des WordPress-Plugins wird zur Power
App. Diese Datei hält fest, was entschieden ist und wie es gebaut wird.

## Entscheidungen des Vereins

| Frage | Entscheidung |
|---|---|
| Datenablage | SharePoint-Listen. In Microsoft 365 enthalten, keine Premium-Lizenz. |
| Nutzer | Nur Trainer und Vorstand, jeweils mit eigenem Microsoft-365-Konto. |
| Umfang | Alles, was der interne Bereich heute kann, in einem Stück. |
| Zugriff | Vertrauliche Listen sind getrennt und nur für den Vorstand. „Nur meine Mannschaft“ regelt die App. |
| Öffentliche Wettkampfseite | Bleibt auf der Website und liest ihre Daten aus der Power App. |
| Reflexionsbögen | Fallen weg und werden nicht übernommen. |
| Atteste | Nur das Ablaufdatum, keine Scans. Alte Scans werden nicht übernommen. |
| LSV07 Abrechnung, SwimView, SwimPlan, SwimSys | Fallen weg. Rechnungen, Belege und QR-Zahlung werden nicht übernommen. |
| Lieferung der App | Als `.msapp`-Datei. Der Verein legt eine leere App mit den Listen an, der Rest wird hineingebaut. |
| Alte Daten | Export im Plugin (verschlüsselte Datei), Import mit dem Browser-Skript auf der SharePoint-Site (keine Tageslimits von Power Automate, Ersteller wird richtig gesetzt). |
| WordPress-Plugin | Läuft bis zur Umstellung weiter (9.28.1, OneDrive zurückgenommen). |

## Voraussetzungen im Verein

* **Lizenzen:** Jede Person braucht ein Microsoft-365-Konto mit Power Apps
  und Power Automate „für Microsoft 365“. Das ist z. B. in Business Basic,
  Standard und Premium enthalten, für gemeinnützige Vereine teils
  kostenlos. Premium-Lizenzen sind nicht nötig, weil nur
  Standard-Konnektoren verwendet werden: SharePoint, Outlook,
  Office 365 Users.
* **Dienstkonto** „LSV07 Dienst“: ein eigenes lizenziertes Konto.
  * Ihm gehören die Abläufe, und es hat Vollzugriff auf die Site.
  * Abläufe laufen mit seinen Rechten. So kommen Trainer nur über eine
    Prüfung an vertrauliche Daten.
  * Das Kennwort liegt beim Vorstand, mit Zwei-Faktor-Anmeldung.
* **Zwei Gruppen** in der Site: „LSV07 Vorstand“ und „LSV07 Trainer“.
* **Zwei Sites:**
  * „LSV07 Intern“ (privat): alle Listen.
  * „LSV07 Öffentlich“: nur freigegebene Wettkämpfe für die Website (siehe
    unten).

## Datenmodell

50 Listen und Bibliotheken, beschrieben in `schema/listen.py` (Übersicht:
`schema/LISTEN.md`). Die wichtigsten Punkte:

* **Ein Modell für alle Sparten:**
  * Personen, Gruppen, Gruppenzugehörigkeit, Trainingszeiten und
    Anwesenheit gibt es nur einmal, mit der Spalte „Sparte“.
  * Die alten Tabellen je Sparte werden beim Import zusammengeführt:
    `mv_swimmers`, `lsv07i_trainer`, `tri_*`, `fit_*`, `lsv07i_personen*`.
* **Herkunft:** Jede Liste hat die Spalte „AltID“ (z. B.
  `mv_swimmers:17`). Darüber setzt der Import die Verknüpfungen.
* **Trainingspläne:** Die Zeilen (Abschnitte, Serien, Sessions) stehen als
  JSON im Feld „Inhalt“. Ein Speichern ist damit ein einziger Eintrag. Für
  die Filter werden Umfang, Intensitäten und Schlagworte als eigene Spalten
  mitgeschrieben.
* **Tickets:** Kommentare stehen im Anhänge-Feld „Verlauf“, Dateien als
  Element-Anhänge.
* **Große Listen** (Anwesenheit, Einträge, Protokoll): Alle Spalten, nach
  denen gefiltert wird, sind indiziert. Die App filtert nur so, dass
  SharePoint selbst filtert („delegierbar“). Dadurch gibt es keine
  2.000-Zeilen-Grenze.

## Rechte

Es gibt drei Ebenen.

1. **SharePoint-Rechte je Liste.** Das ist die harte Grenze; Spalte
   „Rechte“ in `LISTEN.md`.

   | Stufe | Wer darf was |
   |---|---|
   | `team` | Trainer und Vorstand bearbeiten |
   | `lesen` | Trainer lesen, der Vorstand bearbeitet (z. B. Gruppen, Trainingszeiten, Konfiguration) |
   | `eigene` | SharePoint-Einstellung „Benutzer sehen und bearbeiten nur eigene Einträge“: Abrechnungen samt Positionen, Bankdaten, Tickets, Lesebestätigungen, Einstellungen. Der Vorstand sieht alles. |
   | `vorstand` | Nur Vorstand und Dienstkonto: Kontakte, Atteste, Trainer-Nachweise, Rechte, Rechte-Vorlagen, Protokoll, Mail-Empfänger, Prüfprotokoll der Abrechnung |

2. **Einzelrechte wie im Plugin.** Es sind 145 Rechte, z. B.
   `schwimmen.anw.create` oder `attest.read`. Sie stehen in der Liste
   „Rechte“ je Konto. Beim Start holt die App die eigenen Rechte über einen
   Ablauf, blendet danach Bereiche ein oder aus und schränkt auf die eigenen
   Mannschaften ein.
3. **Torwächter-Abläufe** für alles Vertrauliche. Der Ablauf prüft das
   Recht, liefert nur das Nötige und protokolliert, so wie heute das Plugin:
   * die Kontakte der eigenen Mannschaft;
   * der Attest-Status (gültig, läuft ab, abgelaufen) für Meldungen;
   * Rechte setzen;
   * Abrechnung einreichen, zurückgeben, genehmigen, bezahlen;
   * Protokolleinträge schreiben.

**Grenze, offen benannt:** „Nur meine Mannschaft“ setzt die App durch, nicht
SharePoint. Ein Trainer, der die Site direkt öffnet, sieht in den
`team`-Listen auch andere Mannschaften. Vertrauliches liegt deshalb nie in
`team`-Listen.

## Abläufe (Power Automate)

Gebaut als Importpakete in `ablaeufe/pakete/` (Generator `ablaeufe/gen.py`).
Alle gehören dem Dienstkonto und lesen den Aufrufer aus dem Kopf der Anfrage
(`x-ms-user-email`), nie aus einem Parameter der App.

| Ablauf | Auslöser | Aufgabe |
|---|---|---|
| LSV07MeineRechte | App-Start | Rechte des Kontos und ob es in „LSV07 Vorstand“ ist |
| LSV07Protokoll | App | Protokolleintrag (Konto = Aufrufer) |
| LSV07Attest | App | Ablaufdatum lesen/setzen/löschen, Gültigkeit für Meldungen, Liste für Akte und Atteste, Erinnerungen — Recht und Mannschaft geprüft, protokolliert |
| LSV07Kontakte | App | Erster Kontakt je Person für die Akte (Recht `schwimmen.akte.read`, nur eigene Mannschaften), protokolliert |
| LSV07DateiHochladen | App | Dateien in die Bibliotheken, Ticket-Anhänge, Abzeichen-Bilder — mit Rechteprüfung |
| LSV07AttestErinnerung | täglich 8 Uhr | Atteste, die in N Tagen ablaufen: Mail an Kontakt 1 und die Trainer |
| LSV07AnwesenheitMahnung | täglich 10 Uhr | Trainings von gestern ohne Anwesenheit und ohne Ausfall: Mail an die Trainer |
| LSV07WettkampfMails | täglich 7 Uhr | „Bitte freigeben“, Erinnerung Meldeergebnis (3 Tage vorher), Protokoll (1 Tag danach) |
| LSV07WettkampfVeroeffentlichen | stündlich | Freigegebene Wettkämpfe ohne Personendaten auf die Site „LSV07 Öffentlich“ |
| LSV07Einrichten | von Hand, einmalig | Listen, Spalten, Indizes, Gruppen und Rechte auf beiden Sites (wie „1. Einrichten“ im Browser-Skript) |

Nicht als Ablauf, sondern direkt in der App:

* **Abrechnung:** Trainer schreiben ihre eigenen Einträge. Beim Öffnen
  übernimmt die App die Trainingstage aus Anwesenheit, Springer-Einsätzen
  und Wettkampf-Anwesenheit (wie die Vorbelegung im Plugin). Genehmigen,
  Zurückgeben, Bezahlt und das Prüfprotokoll erledigt der Vorstand direkt.
* **Rechte setzen, Datenschutz-Auskunft:** Vorstand direkt in der App,
  protokolliert.
* **PDF:** Druckansicht der App („Drucken / als PDF sichern“), keine Datei
  in OneDrive. Excel: Tabelle in die Zwischenablage.
* **Mails aus der App** (Springer, Abrechnung, Tickets) gehen aus dem
  Postfach der handelnden Person (Outlook-Verbindung); abschaltbar über
  die Konfiguration (`mail_…` = 0).

**Grenze:** Aktionen in Power Automate sind je Konto und Tag begrenzt
(einige Tausend bei Microsoft-365-Lizenzen). Die App ruft Abläufe nur, wo
es nötig ist (Rechte beim Start, Vertrauliches, Protokoll, Dateien).

## Die App

Eine Canvas-App für Handy, Tablet und PC (Layout passt sich an), 45
Bildschirme. Das Menü zeigt nur, wofür das Konto ein Recht hat.

* **Start:** Heute (Trainings der eigenen Mannschaften), Bereiche, neueste Mitteilungen.
* **Training:** Anwesenheit (alle Sparten, Ausfall, Plan des Tages, Statistik), Springer, Trainingszeiten (mit Trainer-Ausschluss).
* **Schwimmen:** Mannschaftsbuch (6 Zustände, Verspätung, Dokumentation, Vermerke/Aufgaben, Bahnen, Trainer abrechnen, Statistik), Wettkämpfe (Tage, Links, Dokumente, Freigabe, DSV7-Ausschreibung, Anwesenheit, Statistik, Mail-Empfänger), Meldungen (Wettkampfauswahl, Abschnitte je Schwimmer, Prüfung von Jahrgang/Geschlecht/Doppelstarts, Attest-Abfrage, Excel/Druck), Bestzeiten (Einfügen aus der Tabelle), Akte (Druck), Abzeichen, Schwimmer-Dokumente, Trainingspläne (Editor mit Gliederung, Papierkorb, Ansicht/Druck, Beckenrand-Ansicht mit Uhr, Planung mit Wochenziel, Session-Vorlagen).
* **Abrechnung:** Trainer (Quartal, Übernahme, Fahrtkosten, Sonstiges, Bankdaten, Einreichen) und Verwaltung (Prüfen, Genehmigen, Zurückgeben, Bezahlt, Archiv, Jahresübersicht, Kosten je Mannschaft, Export).
* **Personen:** Liste, Bearbeiten (Mannschaften, Kontakte, Attest), Einfügen aus Excel, Zusammenführen.
* **Verwaltung:** Tickets, Atteste, Trainer (Nachweise, Stundensatz), Rechte und Vorlagen, Protokoll, Saisons, Mannschaften, Konfiguration, Benachrichtigungen, Datenschutz-Auskunft, Mein Profil.

**Wichtig für den Vorstand:** Wer Abrechnungen, Tickets oder vertrauliche
Listen anderer sehen soll (Schwimmwart, Kassenwart …), muss in der
SharePoint-Gruppe „LSV07 Vorstand“ sein — die Rechte in der App allein
reichen dafür nicht, weil SharePoint „nur eigene Einträge“ durchsetzt.

Aufbau des Quelltexts: `app/gen/*.py` erzeugt `app/Src/*.pa.yaml`
(`python3 app/gen/bau.py`). Geprüft wird jede Formel mit Microsofts
Power-Fx-Bibliothek: Syntax und Namen (`werkzeug/fxpruef`) und Typen
(`werkzeug/fxtyp`: Spalten, Steuerelemente, Variablen, Patch gegen das
Listenschema). Gepackt wird mit `pac canvas pack` in die vom Verein
gelieferte App-Datei.

**Grenze:** Microsoft kennzeichnet das Packen aus YAML als Vorschau. Die
endgültige Prüfung macht Power Apps Studio beim Öffnen. Meldet Studio
Fehler, korrigieren wir sie in Runden.

## Alte Daten übernehmen

1. **Export im Plugin** (Admin → Daten einlesen → Power-App-Export, nur
   WordPress-Administration, mit Passwort): eine verschlüsselte Datei
   (AES-256-GCM) mit allen Daten, schon umgerechnet auf die Listen, samt
   Dateien. Atteste nur als Datum, keine Reflexionsbögen, keine IP-Adressen.
2. **Browser-Skript** (`einrichten/lsv07-einrichten.js`) auf der Site:
   Datei öffnen, WordPress-Konten den Microsoft-365-Konten zuordnen,
   einspielen. Es setzt den Ersteller passend („nur eigene“), bündelt die
   Anfragen und lässt sich wiederholen (AltID). Anleitung:
   `einrichten/ANLEITUNG.md`.

## Öffentliche Wettkampfseite

* Der Ablauf „Wettkampf veröffentlichen“ hält in der Site „LSV07
  Öffentlich“ eine Liste der freigegebenen Wettkämpfe aktuell, samt
  Dokumenten und Links. Personen kommen dort nicht vor.
* Ein kleines WordPress-Plugin liest nur diese Site über eine
  App-Registrierung mit `Sites.Selected`, nur Lesen, nur diese Site.
  Es zeigt den Shortcode `[lsv07_wettkaempfe]` wie bisher.
* Selbst ein Einbruch in die Website käme an keine internen Daten.

## Reihenfolge

Siehe `ANLEITUNG.md` (Schritt für Schritt).
