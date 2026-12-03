# Interner Bereich 9.24.0: Herkunft doppelter Personen

Beim Zusammenführen steht jetzt bei jeder Person, **woher sie stammt** und
**warum sie oder ihr Datensatz inaktiv ist**. So lässt sich bei jedem
Doppelpaar erkennen, wie es entstanden ist, und entscheiden, welche
Person bleibt.

## Wo es steht

* **Vorschläge:** je Person die wichtigste Herkunftszeile. Dazu ein rotes
  Kennzeichen „inaktiv“ oder „Datensatz stillgelegt“, das beim Zeigen
  die Gründe nennt.
* **Vorschau:** „Woher stammen die beiden?“ mit allen Angaben für beide
  Personen, die Inaktiv-Gründe in Rot.

## Was angezeigt wird

Aus den Spuren, die es gibt:

* **Umstellung 6.6.0** (Übernahme der alten Listen in die
  Personenverwaltung): wann, und aus welchem alten Datensatz, **mit dem
  damaligen Namen**. Bei Trainern stand der Name in einem einzigen Feld
  und wurde geteilt (letztes Wort = Nachname). Stand er dort als
  „Nachname Vorname“, sind Vor- und Nachname vertauscht. Die Anzeige sagt
  das.
* **Einlesen:** zeitlich passender Einlese-Vorgang mit Datum, wer, und
  was eingelesen wurde. Weil das nur zeitlich passt, steht „vermutlich“
  dabei.
* **Automatisch verknüpft oder angelegt** (seit 9.23): ab jetzt je Person
  festgehalten, mit dem ursprünglichen Namen des Datensatzes. Ältere
  Fälle aus 9.23 erscheinen als „vermutlich“.
* **Anlage des Schwimmer- oder Trainer-Datensatzes:** wann und von wem.
* **Ohne Spur** steht ehrlich: „der Weg ist nicht festgehalten“
  (Personen-Assistent, von Hand oder vor dem Protokoll).

**Warum inaktiv:**

* **„Löschen“ legt Schwimmer und Trainer nur still.** Gelöscht wurde am …
  von …. So entstehen inaktive Datensätze, die weiter an einer Person
  hängen.
* **Bei der Umstellung als „inaktiv“ übernommen**, wenn der Datensatz
  schon vorher stillgelegt war.
* In der Personen-Tabelle auf inaktiv gesetzt: wann und von wem.
* Sonst: „Grund nicht festgehalten“ (z. B. Massenaktion oder Einlesen
  mit Spalte „Aktiv“).

Das Protokoll reicht 180 Tage zurück. Was älter ist, erscheint ohne Wer
und Wann. Die Anzeige ist nur für Admins.

## Geprüft

| Prüfung | Zusicherungen |
|---|---|
| Server gegen echtes WordPress 6.8.3: Umstellung mit Originalname, geteilter Trainername, Anlage des Schwimmer-Datensatzes, stillgelegt („gelöscht“) mit Wann/Wer, aktive ohne Hinweis, Einlesen „vermutlich“, ohne Spur, inaktiv über die Tabelle und ohne Grund, automatisch angelegt/verknüpft jetzt festgehalten, Vorschläge und Vorschau, nur Admin | 14 |
| Browser: erste Zeile je Person, „…“, Kennzeichen mit Gründen, „Datensatz stillgelegt“, Texte nie als HTML, Vorschau mit allen Angaben, Gründe rot, Handy | 9 |

Der Test fand einen echten Fehler: Eine inaktive Person ohne
Tabellen-Eintrag im Protokoll hätte die Anzeige abbrechen lassen. Das ist
behoben.

**Gegenprobe:** Jede Regel wurde einmal im echten Plugin gebrochen, und
der Lauf muss rot werden: **23 von 23 rot**, nach dem Zurücksetzen wieder
grün.

Bisherige Prüfungen grün: Trainer/Sportler 36 + 22, Personen-Tabelle
51 + 32, Zusammenführen 55 + 23, Oberfläche 210.
