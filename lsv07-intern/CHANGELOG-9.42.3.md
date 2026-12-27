# Interner Bereich 9.42.3: Excel EasyClub nach der EasyClub-Hilfe

Grundlage ist die EasyClub-Hilfe „Meldungen importieren“ (Veranstaltung |
Bearbeiten | Import):
* Pflicht sind Nachname, Vorname, Jahrgang, Wettkampfnummer und Meldezeit.
* Der Jahrgang kann aus dem Geburtstag kommen.
* Geschlecht m oder w.
* Merker Staffel = J nur bei Staffeln.
* Ein Fehler in einer Zeile nimmt den ganzen Import zurück.

## Neue Spalten (Jahrgang entfällt)
| Spalte | Inhalt | Beispiel |
|---|---|---|
| 1 | Nachname | Müller |
| 2 | Vorname | Lea |
| 3 | Geburtstag (TT.MM.JJJJ wie im DSV-Standard) | 04.03.2012 |
| 4 | Geschlecht | W |
| 5 | DSV-Id (0, wenn unbekannt) | 123456 |
| 6 | Merker Staffel | N |
| 7 | Wk-Nummer | 3 |
| 8 | Meldezeit (DSV-Format) | 00:03:10,55 |

* **Alle Zellen sind Text.** Kein Leseweg (Excel, Bibliothek, Ländereinstellung)
  kann daraus eine Zahl oder ein anderes Datum machen.
* Merker Staffel ist „N“ (Einzelstart). Staffeln sind in dieser Datei
  weiterhin nicht enthalten.

## Einstellungen in EasyClub (einmal speichern)
* Nachname **1**, Vorname **2**, Geburtstag **3**, Geschlecht **4**,
  DSV-Id **5**, Merker Staffel **6**, Wettkampfnummer **7**, Meldezeit **8**.
* **Jahrgang 0**, Vor- und Nachname 0, Startrecht 0, alle übrigen 0.
* Tabellenname **Meldung**.
* Daten beginnen in Zeile **2**.
* Aufhören, wenn Spalte **1** leer ist.
* Tipp: die Spaltenaufteilung in EasyClub mit „Speichern unter“ ablegen und
  beim nächsten Mal mit „Laden“ holen.

## Was EasyClub ablehnen würde, sperrt jetzt vorher den Knopf
Mit Namen im Export-Fenster werden gemeldet:
* Geburtsdatum fehlt (EasyClub braucht es für den Jahrgang),
* Vor- oder Nachname fehlt,
* Geschlecht „divers“ (EasyClub kennt beim Schwimmer nur m/w),
* Geschlecht fehlt (wie bisher).

## Geprüft
* Server gesamt: 162/162. Darin:
  * Spalten und Inhalte,
  * alle Zellen Text,
  * ein unabhängiges Excel-Leseprogramm liest die Werte genau so,
  * Sperre bei fehlendem Geburtsdatum und bei divers.
* Browser: 72/72.
* Gegenproben: 3/3 rot.
* Mit EasyClub selbst konnte nicht getestet werden.
