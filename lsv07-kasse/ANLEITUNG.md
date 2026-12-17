# LSV07 Kasse — Anleitung

Die Kassen-App bekommt die genehmigten Abrechnungen aus dem internen Bereich
als verschlüsselte Datei. In der App wird überwiesen (QR-Code), abgeheftet
und nach Jahren archiviert. Rechnungen mit Foto oder PDF lassen sich dazu
erfassen. Die App hat **keine Verbindung ins Internet**. Alles bleibt
verschlüsselt auf dem Computer.

---

## 1. Installieren

Die App ist nicht bei Apple oder Microsoft registriert. Darum warnt der
Computer beim **ersten** Start einmal. Das ist normal.

### Windows
1. `LSV07-Kasse-Setup-1.1.0.exe` starten.
2. Falls „Der Computer wurde durch Windows geschützt“ erscheint:
   **Weitere Informationen** → **Trotzdem ausführen**.
3. Installieren. Administratorrechte sind nicht nötig.
4. Danach öffnet ein Doppelklick auf eine `.lsv07kasse`-Datei die App.

### Mac
1. Das ZIP passend zum Mac entpacken:
   * **Apple-Chip (M1, M2, M3, M4 …)**: `…-mac-arm64.zip`
   * **Intel**: `…-mac-x64.zip`
   * Welcher Chip? Apfel-Menü → *Über diesen Mac* → „Chip“ bzw.
     „Prozessor“.
2. **LSV07 Kasse** in den Ordner *Programme* ziehen.
3. Beim ersten Start: **Rechtsklick** (oder Ctrl-Klick) auf die App →
   **Öffnen** → **Öffnen**.
   Ab macOS 15: Erscheint „kann nicht geöffnet werden“, dann
   *Systemeinstellungen → Datenschutz & Sicherheit* → ganz unten
   **Dennoch öffnen**.
4. Für den Doppelklick: Rechtsklick auf eine `.lsv07kasse`-Datei →
   *Informationen* → *Öffnen mit:* **LSV07 Kasse** → **Alle ändern …**.

Export-Dateien (`.lsv07kasse`) zeigen unter Windows und Mac das blaue
LSV-Ordner-Symbol. (Unter Linux erscheint das Standard-Symbol.)

### Linux
* **Debian/Ubuntu**: `sudo apt install ./LSV07-Kasse-1.1.0.deb`. Der
  Doppelklick auf `.lsv07kasse` ist danach eingerichtet.
* **Andere**: `LSV07-Kasse-1.1.0.AppImage` ausführbar machen
  (`chmod +x`) und starten.

---

## 2. Einrichten (einmal je Computer)

1. **Neu einrichten**.
2. **Passwort** festlegen (mindestens 10 Zeichen). Gut merkbar und sicher
   ist ein Satz aus mehreren Wörtern, z. B. „Mein Fahrrad steht im Keller“.
   Zu leichte Passwörter (nur Ziffern, „Passwort123“, Vereinsname + Jahr …)
   lehnt die App ab.
3. **Prüfschlüssel des Vereins** einfügen.
   * Er steht im internen Bereich unter *Abrechnung → Kassenwart →
     Kassen-App*.
   * Die App zeigt einen **Fingerabdruck**. Er muss genau gleich im
     internen Bereich stehen. Erst dann bestätigen.
4. **Notfallcode** — nur jetzt sichtbar.
   * *Als PDF zum Drucken speichern* → ausdrucken → sicher verwahren
     (z. B. Vereinsordner, Tresor). Danach die PDF-Datei löschen.
   * Nicht fotografieren und nicht mailen.
   * Zur Kontrolle fragt die App die letzten fünf Zeichen ab.
5. **Speicherort für die Sicherung** wählen — am besten nicht derselbe
   Datenträger wie die App: USB-Stick, Netzlaufwerk oder ein Cloud-Ordner
   (OneDrive, Dropbox …). Dorthin legt die App ab jetzt **automatisch** eine
   Sicherung: vor jedem Sperren und vor dem Beenden. Es liegt dort immer nur
   die **neueste** (`LSV07-Kasse-Sicherung.lsv07sicherung`); die ältere
   wird ersetzt. Die Datei ist verschlüsselt.
6. **App-Schlüssel** kopieren und im internen Bereich unter *Kassenwart →
   Kassen-App → „Computer mit der Kassen-App“* mit einem Namen hinterlegen
   (z. B. „Laptop Kassenwart“).
   * Der interne Bereich braucht dafür einen Tresor-Schlüssel außerhalb der
     Datenbank (Schlüsseldatei oder wp-config.php). Fehlt er, sagt der
     Reiter das — dann zuerst im Admin-Bereich unter „Tresor“ einrichten.
   * Der Fingerabdruck dort muss mit dem in der App übereinstimmen.

**Mehrere Computer** (z. B. Kassenwart und Vertretung): auf jedem Computer
einrichten und jeden App-Schlüssel hinterlegen. Jeder Export ist dann auf
allen lesbar.

---

## 3. Der Ablauf

### Im internen Bereich (Kassenwart)
1. *Abrechnung → Kassenwart → Kassen-App* → **Export-Datei erstellen**.
2. Die heruntergeladene Datei `LSV07-Kasse-….lsv07kasse` per E-Mail an die
   Finanzabteilung schicken. Sie ist verschlüsselt — nur die hinterlegten
   Computer können sie öffnen.
3. Auch die eigene Abrechnung ist dabei. Wer seine eigene genehmigt oder
   bezahlt setzt, steht dafür ausdrücklich im Protokoll.

### In der App
1. Die Datei per **Doppelklick** öffnen (oder in die App ziehen, oder
   *Export-Datei öffnen*). Ist die App gesperrt, wird sie nach dem
   Entsperren eingelesen.
2. Unter **Offen** stehen alle zu zahlenden Vorgänge mit Summe.
3. Einen Vorgang anklicken. Die **Banking-App** scannt den **QR-Code**
   (Girocode): Empfänger, IBAN, Betrag und Zweck stehen dann schon in der
   Überweisung.
   * Ohne Handy: Neben jedem Feld steht **Kopieren**. Kopierte Angaben
     verschwinden nach 2 Minuten und beim Sperren wieder aus der
     Zwischenablage.
4. Nach dem Überweisen auf **Bezahlt** tippen → Datum bestätigen.
   * Der Vorgang bekommt eine **Belegnummer** (z. B. `2026-001`) und liegt
     im **Archiv** unter dem Jahr der Zahlung.
5. Danach im internen Bereich wie gewohnt **„bezahlt“** antippen.

### Warnungen — bitte ernst nehmen
* **„IBAN ungültig“**: kein QR-Code. Die Person muss ihre Stammdaten im
  internen Bereich berichtigen; danach neu exportieren.
* **„Achtung: neue IBAN“**: Die Person hat eine andere IBAN als bei der
  letzten Zahlung. Das kann echt sein — oder Betrug. **Bei der Person
  persönlich oder telefonisch nachfragen** (nicht per E-Mail). Dann
  eintragen, wie geprüft wurde, und **freigeben**. Erst danach gibt es einen
  QR-Code.
* **„fehlt im neuesten Export“**: Der Vorgang ist in der App noch offen,
  aber nicht mehr in der neuesten Datei. Vielleicht schon bezahlt oder
  zurückgenommen. Vor dem Überweisen prüfen.
* **Gefälschte oder veränderte Datei**: Die App öffnet sie nicht und sagt
  das.

---

## 4. Rechnungen erfassen

1. **Rechnung erfassen**.
2. Pflicht: **Betrag, Empfänger, IBAN, Zweck**. Das Datum steht schon auf
   heute.
   * Betrag z. B. `49,90` oder `1.234,50` (auch `49.90` geht). Unklare
     Eingaben lehnt die App ab, statt zu raten.
3. **Foto oder PDF** der Rechnung: *Datei wählen …* oder einfach in die App
   ziehen.
   * Erlaubt: PDF, JPG, PNG, HEIC (iPhone). Bis 25 MB je Datei.
4. **Speichern** → QR-Code → überweisen → **Bezahlt**.

Belege lassen sich auch später hinzufügen (z. B. eine Quittung) — auch nach
der Zahlung. Entfernen geht nur, solange der Vorgang offen ist.

---

## 5. Nachvollziehbar abheften

* **Bezahltes bleibt.** Es lässt sich nicht löschen, nur zurücknehmen.
  * Falsches wird **storniert** (mit Grund). Es erscheint links unter
    **Storniert** und bleibt dort, bis es endgültig gelöscht wird.
  * **Endgültig löschen** (bei einem stornierten Vorgang oder „Alle
    endgültig löschen“ unter *Storniert*): Der Vorgang samt Belegen ist weg.
    Im Protokoll bleibt nur ein Vermerk, dass gelöscht wurde.
  * **Erneut einlesen:** Solange eine Abrechnung storniert ist, bleibt sie
    das — auch wenn sie wieder in einer Export-Datei steht. Nach dem
    endgültigen Löschen bringt dieselbe (oder eine neue) Export-Datei sie
    wieder herein.
  * Eine Zahlung, die nicht ausgeführt wurde, wird **zurückgenommen**
    (mit Grund). Die alte Belegnummer bleibt im Verlauf, die neue Zahlung
    bekommt eine neue Nummer.
* Jeder Vorgang hat einen **Verlauf**.
* Das **Protokoll** zeigt alles, was in der App geschehen ist.

### Archiv und Jahresabschluss
* Links unter **Archiv** stehen die Jahre.
* **Jahr als ZIP exportieren** erzeugt für die Kassenprüfung:
  * `Uebersicht-<Jahr>.pdf` und `.csv` (für Tabellen),
  * je Zahlung einen Ordner `<Belegnummer>_<Empfänger>` mit `Blatt.pdf`
    (alle Angaben, Positionen, Verlauf) und den Belegen,
  * `Protokoll-<Jahr>.csv`.
* **Achtung:** Dieses ZIP ist **nicht verschlüsselt**. Sicher ablegen,
  nicht per E-Mail verschicken.

---

## 6. Sicherheit und Sicherung

* **Sperre**: nach 10 Minuten ohne Bedienung (einstellbar), beim Sperren des
  Bildschirms und im Ruhezustand. Zum Öffnen: Passwort.
* **Automatische Sicherung**: vor jedem Sperren (Knopf, nach Zeit,
  Bildschirmsperre, Ruhezustand) und vor dem Beenden — in den bei der
  Einrichtung gewählten Ordner, immer nur die neueste, verschlüsselt.
  * Ordner ändern, „Jetzt sichern“ und die Zeit der letzten Sicherung:
    *Einstellungen → Automatische Sicherung*.
  * Ist der Ordner nicht erreichbar (USB-Stick fehlt), sperrt die App
    trotzdem und meldet es. Beim Beenden fragt sie „Nicht beenden / Trotzdem
    beenden“.
  * Eine **zusätzliche** Sicherung an einen anderen Ort: *Einstellungen →
    Zusätzliche Sicherung woanders…*.
* **Passwort vergessen**: Im Sperrbildschirm *Passwort vergessen?* →
  Notfallcode + neues Passwort.
* **Neuer Computer / Festplatte kaputt**: App installieren → **Sicherung
  wiederherstellen** → mit Passwort oder Notfallcode öffnen. Der App-Schlüssel
  zieht mit um. Er muss im internen Bereich nicht neu hinterlegt werden.
* **Notfallcode verloren oder gesehen**: *Einstellungen → Neuer
  Notfallcode*. Die nächste automatische Sicherung trägt ihn schon (ältere Sicherungen
  öffnen weiter mit dem alten Code).
* **Computer weg (verloren, verkauft)**: im internen Bereich den Computer
  **entfernen**. Neue Exporte kann er dann nicht mehr öffnen.
* **Alle Daten löschen**: *Einstellungen → Alle Daten löschen* — mit
  Passwort und dem Wort `LÖSCHEN`. Löscht auf diesem Computer alles
  (Abrechnungen, Rechnungen, Belege, Archiv, Protokoll, Passwort,
  App-Schlüssel); danach ist die App wie neu. Vorher eine Sicherung
  erstellen, wenn die Daten noch gebraucht werden. Im internen Bereich den
  Computer danach entfernen.

## 7. Datenschutz

* In der App stehen Namen, IBANs und Beträge von Übungsleitern und
  Empfängern. Alles liegt verschlüsselt (AES-256) auf dem Computer.
* Die App sendet **nichts** ins Internet. Es gibt keine automatischen
  Updates und keine Statistik.
* Weitergegeben wird nur, was du selbst exportierst (PDF, ZIP).
* Deinstallieren lässt die verschlüsselten Kassendaten liegen. Zum
  Löschen vorher in der App *Einstellungen → Alle Daten löschen* — oder
  den Datenordner von Hand löschen. Vorher eine Sicherung aufheben
  (Aufbewahrungsfristen!).
  * Windows: `%APPDATA%\LSV07 Kasse`
  * Mac: `~/Library/Application Support/LSV07 Kasse`
  * Linux: `~/.config/LSV07 Kasse`
