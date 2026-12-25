# Interner Bereich 9.38.0: Meldungs-Export vervollständigt

## Meldeliste (DSV Form 102) und PDF
* **Jede Zeile ist ein Start** und **jede Zelle ist ausgefüllt**.
* Die **laufende Nummer steigt je Zeile**, auch wenn derselbe Name zweimal
  vorkommt.
* Spalten: lfd. Nr · Name, Vorname · Nationalität **GER** · DSV-ID (ohne:
  „0“) · m/w · Jahrgang · **AK** · WK-Nr. · Strecke · Meldezeit (ohne: „NT“).
* **Staffeln** heißen **„1. Mannschaft“, „2. Mannschaft“ …**, gezählt je
  Wettkampf. In der Staffelzeile steht als DSV-ID „–“, als Geschlecht M, W
  oder X (mixed), dazu Jahrgang und AK („offen“ oder „von–bis“).
* Das DSV-Formular selbst bittet um „eine lfd. Nr. je Sportler*in mit allen
  Wettkämpfen“. Umgesetzt ist wie gewünscht **eine Nummer je Zeile**.

## Altersklasse (AK)
* Die AK wird **aus dem Geburtsjahr berechnet**: Jahr der Veranstaltung
  (erster Abschnitt) minus Geburtsjahr.
* **Ab 20** gelten die Masters-Gruppen in Fünferschritten (AK 20, 25, 30 …).

## Nationalität, Name, Mannschaft in DSV7/DSV8 und Lenex
* Bei jeder Person steht die Nationalität **GER** (DSV: PNMELDUNG, Lenex:
  ATHLETE nation).
* Der Name steht immer als „Nachname, Vorname“.
* Staffeln heißen „1. Mannschaft“, „2. Mannschaft“ … (DSV: STMELDUNG,
  Lenex: RELAY name).

## Meldezeit aus dem internen Bereich
* **Häkchen setzen** in der Meldetabelle trägt die **Bestzeit** als
  Meldezeit ein: auf der Bahnlänge der Ausschreibung (25 m oder 50 m), sonst
  die schnellste. Die Zeit lässt sich danach ändern.
* Fehlt in einer gespeicherten Meldung eine Zeit, nehmen die Dateien die
  Bestzeit. Im Export-Fenster steht dann ein Hinweis („… Meldezeit(en) aus den
  Bestzeiten“).

## Geschlecht ist Pflicht
* Fehlt bei Schwimmer*innen das Geschlecht, steht über der Meldetabelle ein
  Hinweis. **Sie lassen sich erst melden, wenn es eingetragen ist.** Das prüft
  auch der Server beim Speichern.
* **Eintragen direkt in der Meldetabelle:** links beim Namen „Geschlecht fehlt
  …“ → weiblich / männlich / divers. Das geht nur, solange noch keins
  hinterlegt ist. Ändern geht weiter in der Personenverwaltung.
* **„Trainer auffordern“** (in der Meldung) schickt den Trainer*innen dieser
  Mannschaft eine **Benachrichtigung** (Glocke) mit den Namen der Betroffenen.
* **Admin → Benachrichtigungen → „Geschlecht abfragen“** macht dasselbe für
  alle Mannschaften auf einmal.
* **Datenschutz:** Diese Benachrichtigungen sehen **nur die Empfänger**. Jeder
  Trainer sieht nur die Namen aus der eigenen Mannschaft. In der Admin-Liste
  steht, an wen sie ging („nur an Trainer von …“).

## Alle gemeldeten Mannschaften in einer Datei
* Im Export-Fenster gibt es einen Umschalter **„Diese Mannschaft / Alle
  gemeldeten Mannschaften (n)“**.
* Bei „alle“ werden DSV7, DSV8z, Lenex, Form 101 und Form 102 aus allen
  Meldungen dieses Wettkampfs erzeugt (ein Verein, eine Datei). Die Staffeln
  werden über alle Mannschaften durchgezählt.
* **Wer darf das:** wer exportieren darf **und jede gemeldete Mannschaft
  sehen darf** (Admin, Schwimmwart). Wer nur eine Mannschaft sieht, bekommt
  den Umschalter nicht. Die Namen fremder Mannschaften erfährt er auch nicht.
* Ist derselbe Start in zwei Mannschaften gemeldet, sind die Dateien
  gesperrt, mit Name und Wettkampf.
* PDF, Excel und CSV entstehen weiter aus der offenen Mannschaft.

## DSV-Ausschreibung einlesen
* Die Vorschau zeigt jetzt, was die Meldedateien brauchen: **Bahnlänge,
  Zeitmessung, Datum und Anfangszeit jedes Abschnitts**. Gespeichert wird es
  (wie seit 9.37.0) mit der Wettkampfliste.

## Geprüft
* Server-Prüfung gegen echtes WordPress: 76/76.
* DSV7/DSV8z (auch „alle Mannschaften“) mit dem Referenz-Leser
  `@schroeer-haren/dsv`: 0 Befunde, Zeile für Zeile gleich. Lenex gültig nach
  dem Lenex-3.0-Schema.
* Browser-Prüfung: 34/34.
* Gegenproben: jede neue Regel absichtlich gebrochen → Prüfung rot (14/14).
