# Interner Bereich 9.28.0: Daten in OneDrive statt auf dem Webserver

Alle Daten des internen Bereichs können jetzt in OneDrive for Business
liegen, genauer in einer eigenen SharePoint-Site. Auf dem Webserver
bleibt dann nur der Aufbau der Tabellen, aber keine Zeile und keine
Datei. Der Browser darf sich Antworten verschlüsselt merken, damit
nicht jeder Klick alles neu aus OneDrive lädt.

Der Umzug ist freiwillig. Ohne ihn läuft alles wie bisher in der
Datenbank. Die Backup-Funktion aus der Testfassung entfällt.

## Was wo liegt

* **In OneDrive** (Ordner „LSV07-Intern“ in der SharePoint-Site):
  * alle Tabellen des internen Bereichs, je Tabelle eine Datei;
  * das Protokoll, je Anfrage eine kleine Datei; stündlich werden
    die Teile zusammengeführt;
  * alle hochgeladenen Dateien: Atteste, PDFs, Dokumente,
    Profilbilder, Anhänge.
* **Alles verschlüsselt** mit dem Tresor-Schlüssel dieses Servers und
  an den Ablageort gebunden. Microsoft sieht nur verschlüsselte
  Dateien, keine Namen, keine Inhalte und keine Spaltennamen.
* **Auf dem Webserver** bleiben:
  * der Tresor-Schlüssel;
  * die Verbindungsdaten. Das App-Geheimnis liegt verschlüsselt, ein
    Anmeldetoken liegt höchstens eine Stunde verschlüsselt da;
  * der Aufbau der Tabellen, ohne Zeilen.
  * Es gibt keinen Zwischenspeicher auf dem Server.
* **Wichtig:** Ohne den Tresor-Schlüssel sind die Daten in OneDrive
  nicht lesbar. Vor dem Umzug deshalb die Notfallkopie des Schlüssels
  sichern (Admin → Verein → Konfiguration → Datensicherheit).

## Zugriff nur auf eine Site

* Die App meldet sich bei Microsoft Entra an (Client-Credentials) und
  hat nur `Sites.Selected`. Sie sieht damit genau die eine
  freigegebene SharePoint-Site: kein anderes OneDrive, keine Mails,
  keine anderen Sites.
* Der Token geht nur an Microsoft Graph, nie an eine Adresse aus einer
  Antwort. Downloads laufen über vorab signierte Links ohne Token.
* Außerhalb des Prüfstands ist nur HTTPS erlaubt.
* Bei Drosselung (429/503) wartet der Bereich so lange, wie Microsoft
  es verlangt, und versucht es dann erneut.

## Gleichzeitig speichern, ohne dass etwas verloren geht

* Lesen läuft parallel. Speichern läuft über eine Warteschlange, also
  immer nur eine Anfrage auf einmal.
* Hat sich eine Tabelle seit dem Laden geändert, wird sie vor dem
  Speichern frisch geladen.
* Gespeichert wird mit Versionsprüfung (eTag). Hat jemand außerhalb des
  Bereichs eine Datei geändert, z. B. von Hand in SharePoint, wird
  nichts überschrieben. Die Antwort lautet dann: „Jemand anderes hat
  gleichzeitig gespeichert …“.
* Ist OneDrive nicht erreichbar:
  * Speichern meldet „Die Änderung wurde NICHT gespeichert“
    (HTTP 503 bzw. 409). Eine Erfolgsmeldung ohne Speichern gibt es
    nicht.
  * Keine Abfrage weicht auf die leeren Tabellen des Webservers aus.
    Es wird also nichts am Ziel vorbei auf den Webserver geschrieben.
  * Die Seite zeigt „Die Daten sind gerade nicht erreichbar“ und nicht
    „Kein Zugriff“.

## Browser-Speicher

* Eine reine Lese-Antwort bekommt ein signiertes Kennzeichen. Es nennt
  die gelesenen Tabellen und deren Stand. Beim nächsten gleichen Aufruf
  prüft der Server nur diesen Stand (eine Sammelanfrage). Hat sich
  nichts geändert, antwortet er „unverändert“, und der Browser nimmt
  seine gemerkte Antwort.
* Das Kennzeichen gilt nur:
  * für dieselbe Aktion mit denselben Angaben;
  * für denselben Nutzer in derselben Login-Sitzung, mit denselben
    Rollen und Rechten;
  * am selben Tag und höchstens 15 Minuten lang.
* **Nie** gemerkt werden:
  * Antworten, die etwas geändert haben;
  * Antworten, die einen Protokolleintrag geschrieben haben (z. B.
    „Akte ansehen“). So bleibt jedes Ansehen im Protokoll;
  * Absagen und Fehler.
* **Verschlüsselt im Browser** (IndexedDB, AES-GCM):
  * Der Schlüssel hängt an der Login-Sitzung, kommt mit der Seite und
    wird nicht im Browser abgelegt.
  * Auch die Einträge sind nur Prüfsummen. Aktionsnamen oder Suchworte
    stehen nicht darin.
  * Beim Abmelden wird alles gelöscht. Was sich nicht mehr entschlüsseln
    lässt (andere Sitzung, anderer Nutzer), ebenso.
  * Die Seite mit dem Schlüssel wird als „nicht zwischenspeichern“
    ausgeliefert.

## Umzug mit Assistent und Rückweg

Admin → Verein → **Speicherort** (nur WordPress-Administration). Jeder
ernste Schritt verlangt das eigene WordPress-Passwort. Nach 5
Fehlversuchen ist 15 Minuten Pause.

1. **Verbinden und testen:** Anmeldung, Site, Schreiben, Lesen und
   Löschen werden geprüft, dazu ob die Datenbank geeignet ist. Das
   Geheimnis wird nur dort eingegeben und nie wieder angezeigt.
2. **Kopieren:** in Portionen von 20 Sekunden, mit Fortschritt.
   * Währenddessen ist Wartungsmodus.
   * Ein unterbrochenes Kopieren lässt sich fortsetzen oder abbrechen.
3. **Prüfen:** Jede Tabelle wird Zeile für Zeile verglichen. Alle
   Dateien werden nach Größe geprüft, 20 zufällige zusätzlich nach
   Inhalt.
4. **Umschalten:** nur nach bestandener Prüfung. Protokolleinträge, die
   nach dem Kopieren entstanden sind, werden nachgetragen.
5. **Webserver leeren:** Bestätigung mit dem Wort „LEEREN“. Danach
   liegen auf dem Webserver 0 Zeilen und 0 Dateien.
6. **Rückweg:** holt alles aus OneDrive zurück in die Datenbank und den
   privaten Ordner und schaltet dann um. Die Reihenfolge des Protokolls
   bleibt erhalten.

Die Anleitung zum Einrichten steht im Assistenten:
* eigene SharePoint-Site anlegen;
* App registrieren;
* `Sites.Selected` vergeben;
* nur diese Site freigeben;
* geheimen Clientschlüssel anlegen.

## Weitere Änderungen

* **Backup** (nur in der Testfassung): entfernt, samt Oberfläche.
* **Protokoll aus Teilen:**
  * Beim Zusammenführen bekommen die Einträge ihre IDs in zeitlicher
    Reihenfolge.
  * Ein abgebrochenes Zusammenführen zählt keine Zeile doppelt.
* **Spalten nachrüsten** (z. B. `umfang_m`) funktioniert auch, wenn die
  Tabelle erst nach dem Nachrüsten geladen wird.
* **Alter Nachrichten-Ordner:** Er lässt sich auch in OneDrive löschen.

## Datenbank des Hosters

Der Bereich arbeitet mit temporären Tabellen. Beim Verbinden prüft er,
ob die Datenbank sie so kann, wie er sie braucht (MariaDB ja; MySQL 8
kann eine temporäre Tabelle nicht zweimal in einer Abfrage öffnen).
Wenn nicht, sagt der Assistent das, bevor irgendetwas kopiert wird.

## Geprüft

Alles lief gegen einen Nachbau der Microsoft-Schnittstelle: Anmeldung,
Sites, Dateien, Sammelanfragen, Upload in Teilen, Drosselung,
Versionsprüfung.

* Bestehende Prüfungen, im Datenbank- **und** im OneDrive-Betrieb:
  * Trainingsplan 9.26: 74 auf dem Server, 84 + 13 im Browser;
  * Trainingsplan 9.27: 76 auf dem Server, 85 im Browser.
* Neue Prüfungen:

  | Bereich | Prüfungen |
  |---|---|
  | Microsoft-Graph-Anbindung | 25 |
  | Umzug hin und zurück | 29 |
  | Protokoll-Teile zusammenführen und Reihenfolge | 15 |
  | Gleichzeitiges Speichern (4 Trainer parallel), fremde Änderungen, nichts am Ziel vorbei | 10 |
  | Dateien (auch 6 MB, Umschlüsseln, Ordner löschen) | 15 |
  | Kennzeichen des Browser-Speichers | 15 |
  | Browser-Speicher im echten Browser | 20 |
  | Ausfall über HTTP | 5 |
  | Assistent über die Oberfläche | 24 |

* Gegenprobe: 18 Schutzregeln wurden je einmal im Plugin gebrochen. Die
  zugehörige Prüfung wurde jedes Mal rot. Danach war das Plugin
  nachweislich unverändert.
