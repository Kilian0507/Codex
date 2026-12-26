# Interner Bereich 9.40.0: Excel für EasyClub, Dateiformate nur beim Meldungs-Empfänger

## Neu: „Excel EasyClub“
Eine Excel-Tabelle (.xlsx) zum Einlesen in EasyClub, mit Überschrift in Zeile 1
und je Einzelstart einer Zeile. **Staffeln sind nicht enthalten.**

In EasyClub diese Spaltennummern eintragen:

| EasyClub-Feld | Spalte |
|---|---|
| Nachname | **1** |
| Vorname | **2** |
| Vor- und Nachname | **3** |
| Geburtstag (TT.MM.JJJJ) | **4** |
| Jahrgang | **5** |
| Geschlecht (M/W) | **6** |
| DSV-Id (ohne: 0) | **7** |
| Merker Staffel (immer 0) | **8** |
| Startrecht | **0** (nicht in der Datei) |
| Wk-Nummer | **9** |
| Meldezeit (DSV-Format, ohne Zeit 00:00:00,00) | **10** |

In EasyClub ggf. „erste Zeile überspringen“ einstellen, weil Zeile 1 die
Überschrift ist.

Die Tabelle gibt es für eine Meldung und, beim Empfänger, für **alle
freigegebenen Mannschaften**. Sie wird auf dem Server erzeugt und von
LibreOffice/Excel normal geöffnet.

## Geändert: Wer exportiert was
* **Trainer bzw. Mannschaft** sehen im Export-Fenster nur noch:
  * **PDF** (Meldeliste zum Ausdrucken),
  * **„Freigeben & Mail an …“** bzw. **„Freigabe zurückziehen“**.
* **Alle Dateiformate** erstellt nur der **Meldungs-Empfänger** (das unter
  Admin → Mails gewählte Konto) und der **Admin** als Vertretung: Excel, CSV,
  DSV7, DSV8z, Lenex, DSV Form 101/102 und Excel EasyClub.
* Das prüft der **Server**. Wer die Formate trotzdem direkt anfragt, wird
  abgelehnt, mit dem Hinweis, die Meldung freizugeben.
* Die Diagnose zur DSV-Ausschreibung sehen nur noch Empfänger und Admin, weil
  nur sie die DSV-Dateien erstellen.

## Geprüft
* Server: 129/129, darunter Inhalt der EasyClub-Datei und die Rechte je Format.
* Die EasyClub-Datei wurde mit LibreOffice geöffnet und gelesen.
* Browser: 58/58, darunter die Trainer-Sicht (nur PDF und Freigabe) und die
  Empfänger- und Admin-Sicht mit allen Formaten.
* Gegenproben: 2/2 rot.
