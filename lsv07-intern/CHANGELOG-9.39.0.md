# Interner Bereich 9.39.0: Meldungen freigeben, Ansicht für den Meldungs-Empfänger

## Einrichten (Admin)
Unter **Admin → Mails → Meldungs-Export** wählt man das **Empfänger-Konto**
(z. B. Kampfrichterobmann oder Meldewart). Name und E-Mail kommen aus dem
Konto. Freie Eingabe von Name und Adresse gibt es nicht mehr.

**Wichtig nach dem Update:** Den Empfänger dort **einmal neu auswählen**. Die
alte Angabe (Name + E-Mail) gilt nicht mehr.

Der Empfänger braucht **keine** weiteren Rechte. Mit dem Konto sieht er nur:
* **Schwimmen → Wettkämpfe → Freigaben**,
* die **Glocke** (Benachrichtigungen),
* sein Profil und die Tickets, wie jedes Konto.

## Mannschaft: „Freigeben & Mail an …“
* Im Export-Fenster der Meldung heißt der Knopf jetzt **„Freigeben & Mail an
  [Name]“**.
* Ein Klick **gibt die Meldung frei**:
  * Sie ist danach **gesperrt**. Es lässt sich nichts mehr ändern, speichern
    oder löschen.
  * Der Empfänger bekommt eine **Benachrichtigung** (Glocke) und eine **Mail
    mit Link** in seine Ansicht, ohne Dateien und ohne Namen.
  * Sind Mails abgeschaltet oder verschickt der Server keine Mails, ist die
    Meldung trotzdem freigegeben, und die Benachrichtigung kommt an. Das
    Fenster sagt dann, warum keine Mail ging.
* Über der Meldetabelle steht „**Freigegeben** am … von …“ mit dem Knopf
  **„Freigabe zurückziehen“**. Danach ist die Meldung wieder änderbar, und der
  Empfänger bekommt eine Benachrichtigung „Freigabe zurückgezogen“. Nach dem
  Ändern erneut freigeben.
* Solange eine Mannschaft freigegeben hat, bleibt die **gemeinsame
  Wettkampfliste** des Wettkampfs unverändert. Das gilt für „Bearbeiten“ und
  für das Einlesen einer DSV-Datei mit „Wettkampfliste ersetzen“. Die
  Ausschreibung allein (Bahn, Zeitmessung, Abschnitte) lässt sich weiter
  einlesen.

## Empfänger: Ansicht „Freigaben“
* Je Wettkampf stehen alle gemeldeten Mannschaften, jeweils mit „✓
  freigegeben am … · von …“ oder grau „noch nicht freigegeben“.
* **„Dateien für alle freigegebenen (n)“** erstellt DSV7, DSV8z, Lenex, DSV
  Form 101 und 102 aus **allen freigegebenen** Meldungen. Im Fenster steht,
  welche Mannschaften noch fehlen.
* **„Dateien“** je Mannschaft erstellt die Dateien einer einzelnen
  freigegebenen Meldung.
* Der Link aus der Mail öffnet die Ansicht direkt beim Wettkampf.
* Nicht freigegebene Meldungen kann der Empfänger nicht öffnen.

## Wer darf was
| | Mannschaft (Recht „Exportieren“) | Empfänger | Admin |
|---|---|---|---|
| PDF, Excel, CSV, DSV7, DSV8z, Lenex, Form 102 der eigenen Mannschaft | ✓ | ✓ (freigegebene) | ✓ |
| **DSV Form 101** | – | ✓ | ✓ |
| **Dateien für alle Mannschaften** (nur freigegebene) | – | ✓ | ✓ |
| Freigeben / zurückziehen | ✓ | – | ✓ |
| Ansicht „Freigaben“ | – | ✓ | ✓ |

Alles wird **auf dem Server** geprüft, nicht nur in der Oberfläche.

## DSV-ID direkt in der Meldetabelle eintragen
* Fehlt die DSV-ID, steht beim Namen ein Feld „DSV-ID“ mit „OK“ (oder Enter).
* Die DSV-ID hat sechs Ziffern. Eingetragen wird nur, wenn noch keine da ist.
  Ändern geht weiter in der Personenverwaltung.
* Ist die Nummer schon bei einer anderen Person eingetragen, wird sie
  abgelehnt. Wem sie gehört, wird nicht verraten.
* Eintragen geht nur für Schwimmer der eigenen Mannschaft und nur mit dem
  Recht „Meldungen bearbeiten“.

## Geprüft
* Server-Prüfung: 121/121.
* Browser-Prüfung mit zwei Konten (Admin als Mannschaft und Empfänger ganz
  ohne Rechte): 55/55. Geprüft sind Freigeben, Sperre, Zurückziehen, die
  Benachrichtigung beim Anmelden, die Ansicht „Freigaben“, Dateien für alle,
  der Mail-Link und das Eintragen der DSV-ID.
* DSV7/DSV8z: 0 Befunde. Lenex ist schemagültig, auch für alle Mannschaften.
* Gegenproben: 11/11 rot (jede neue Regel absichtlich gebrochen).
