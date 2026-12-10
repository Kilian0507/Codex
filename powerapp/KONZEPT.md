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
| Alte Daten | Export im Plugin, Import über einen Bildschirm der Power App mit Ablauf dahinter. |
| WordPress-Plugin | Läuft bis zur Umstellung weiter (9.28.1, OneDrive zurückgenommen). |

## Voraussetzungen im Verein

* **Lizenzen:** Jede Person braucht ein Microsoft-365-Konto mit Power Apps
  und Power Automate „für Microsoft 365“. Das ist z. B. in Business Basic,
  Standard und Premium enthalten, für gemeinnützige Vereine teils
  kostenlos. Premium-Lizenzen sind nicht nötig, weil nur
  Standard-Konnektoren verwendet werden: SharePoint, Outlook, OneDrive,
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

| Ablauf | Auslöser | Aufgabe |
|---|---|---|
| Einrichtung | von Hand, einmal | Legt aus `listen.json` alle Listen, Spalten, Indizes, Rechte und die Element-Einstellung an |
| Import | Import-Bildschirm | Spielt die Export-Datei des Plugins ein und verknüpft per AltID; Dateien in die Bibliotheken |
| Meine Rechte | App-Start | Liefert die Rechte des angemeldeten Kontos |
| Protokollieren | App | Schreibt einen Protokolleintrag (als Dienstkonto) |
| Kontakte | App | Kontakte zu einem Sportler, wenn das Recht besteht; protokolliert |
| Attest | App | Status lesen (Trainer), Datum setzen (mit Recht `attest.edit`); protokolliert |
| Rechte setzen | App (Admin) | Rechte und Vorlagen zuweisen; protokolliert |
| Abrechnung | App | Einreichen, Rückgabe, Genehmigung, Zahlung; schreibt das Prüfprotokoll mit eingefrorenem Betrag |
| Attest-Erinnerung | täglich | Mails zu ablaufenden Attesten nach Vorlage |
| Anwesenheits-Mahnung | stündlich | Erinnert Trainer an nicht erfasste Trainings (Frist aus der Konfiguration) |
| Wettkampf-Mails | täglich und bei Änderung | Freigabe-Anfrage, Erinnerung Meldeergebnis und Protokoll, Erinnerungsliste |
| Benachrichtigung | App | Optional zusätzlich als Mail |
| PDF | App | Trainingsplan, Abrechnung, Meldung als PDF (HTML → OneDrive-Umwandlung) |
| Wettkampf veröffentlichen | bei Änderung eines Wettkampfs | Kopiert freigegebene Wettkämpfe ohne Personendaten in die Site „LSV07 Öffentlich“; entfernt zurückgezogene |
| Datenschutz | App (Admin) | Auskunft (Datei mit allen Daten einer Person) und Löschung bzw. Anonymisierung wie im Plugin |

**Grenze:** Aktionen in Power Automate sind je Konto und Tag begrenzt. Bei
Microsoft-365-Lizenzen liegt die Grenze im Bereich einiger Tausend. Für
einen Verein reicht das. Der Import schreibt gebündelt (SharePoint-`$batch`,
bis zu 100 Einträge je Aufruf) und kann bei sehr vielen Daten über mehrere
Läufe gehen.

## Die App

Eine Canvas-App für Tablet und Handy mit sich anpassendem Layout. Die
Bereiche entsprechen dem heutigen internen Bereich:

* **Start:** Übersicht, offene Anwesenheiten, Benachrichtigungen, Plan des
  Tages.
* **Schwimmen:** Mannschaftsbuch (Tage, Anwesenheit mit Verspätung,
  Vermerke und Aufgaben, Dokumentation, Bahnen, Bestzeiten), Anwesenheit,
  Wettkämpfe, Meldungen (mit DSV7-Export und -Import), Springer,
  Trainingsplan (Editor mit Gliederung, Bibliothek, Planung,
  Wochenziele), Akte, Abzeichen.
* **Triathlon, Fitness:** Anwesenheit, Gruppen, Trainer.
* **Abrechnung:** Trainingstage, Kilometer, Wettkämpfe, Sonstiges,
  Einreichen, Freigabe durch den Vorstand, PDF.
* **Tickets.**
* **Admin:** Personen, Trainer (mit Nachweisen), Sportler, Atteste, Rechte
  und Vorlagen, Saisons, Mannschaften, Trainingszeiten, Konfiguration,
  Benachrichtigungen, Mails, Protokoll, Datenschutz, Import.

Aufbau des Quelltexts: `app/Src/*.pa.yaml`, ein Bildschirm je Datei.
Gemeinsame Formeln stehen in `App.Formulas`. Gepackt wird mit Microsofts
`pac canvas pack` in die vom Verein gelieferte App-Datei. Jede Formel wird
vorher mit Microsofts Power-Fx-Bibliothek geprüft.

**Grenze:** Microsoft kennzeichnet das Packen aus YAML als Vorschau. Die
endgültige Prüfung macht Power Apps Studio beim Öffnen. Meldet Studio
Fehler, korrigieren wir sie in Runden.

## Alte Daten übernehmen

1. **Export im Plugin** (Admin, nur WordPress-Administration, mit
   Passwort):
   * eine Excel-Datei mit einer Tabelle je Zielliste, schon umgerechnet
     auf das neue Modell;
   * dazu die Dateien: Trainingsplan-PDFs, Wettkampf-Dokumente,
     Schwimmer-Dokumente ohne Atteste, Ticket-Anhänge, Abzeichen-Bilder.
   * Das Ganze ist eine passwortgeschützte ZIP-Datei (AES-256).
   * Atteste nur als Datum, keine Reflexionsbögen, keine IP-Adressen.
2. **Konten zuordnen:** Im Import-Bildschirm wird jedes WordPress-Konto
   einem Microsoft-365-Konto zugeordnet. Rechte, Abrechnungen und
   Bankdaten gehören danach der richtigen Person. „Nur eigene“ hängt am
   Ersteller, deshalb setzt der Import ihn passend.
3. **Import:** Der Ablauf spielt Liste für Liste ein, in der Reihenfolge
   der Verknüpfungen, und prüft am Ende die Zahl der Einträge je Liste.
   Er lässt sich wiederholen: Was es per AltID schon gibt, wird
   übersprungen.

## Öffentliche Wettkampfseite

* Der Ablauf „Wettkampf veröffentlichen“ hält in der Site „LSV07
  Öffentlich“ eine Liste der freigegebenen Wettkämpfe aktuell, samt
  Dokumenten und Links. Personen kommen dort nicht vor.
* Ein kleines WordPress-Plugin liest nur diese Site über eine
  App-Registrierung mit `Sites.Selected`, nur Lesen, nur diese Site.
  Es zeigt den Shortcode `[lsv07_wettkaempfe]` wie bisher.
* Selbst ein Einbruch in die Website käme an keine internen Daten.

## Reihenfolge

1. Der Verein legt die Sites, die Gruppen und das Dienstkonto an.
2. Der Einrichtungsablauf legt alle Listen an.
3. Der Verein legt in Studio eine leere App an, fügt alle Listen als
   Datenquellen hinzu, speichert die App als `.msapp` und gibt sie
   weiter.
4. Die App wird gebaut und kommt als `.msapp` zurück. Der Verein öffnet
   sie in Studio, meldet Fehler, wir korrigieren.
5. Die Abläufe werden importiert und mit dem Dienstkonto verbunden.
6. Export im Plugin, dann Import über den Import-Bildschirm.
7. Parallelbetrieb zum Testen, danach Umstellung. Das Plugin wird
   abgeschaltet und die Wettkampfseite auf das neue Plugin umgestellt.
