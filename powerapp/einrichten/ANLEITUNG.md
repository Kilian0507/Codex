# SharePoint einrichten und alte Daten einspielen

Du brauchst ein Microsoft-365-Konto, das Besitzer der neuen Site ist.
Am besten nimmst du das Dienstkonto oder ein Vorstandskonto. Alles läuft
in deinem Browser: Das Skript sendet nichts an Dritte, nur an deine
SharePoint-Site.

## 1. Site und Konten anlegen (einmalig)

1. **Dienstkonto** im Microsoft-365-Admin-Center anlegen, z. B.
   „lsv07-dienst@…“:
   * mit Lizenz, die Power Apps und Power Automate enthält, z. B. Business
     Basic;
   * mit Zwei-Faktor-Anmeldung.

   Ihm werden später die Abläufe gehören.
2. **Site** anlegen: SharePoint-Admin-Center → Websites → Aktive Websites
   → Erstellen.
   * Typ: „Teamwebsite ohne Microsoft 365-Gruppe“.
   * Name z. B. „LSV07 Intern“, Adresse `/sites/lsv07intern`.
   * Primärer Administrator: das Dienstkonto. Dich trägst du zusätzlich als
     Administrator ein.
3. **Freigabe** der Site: Aktive Websites → Site → Freigabe → „Nur
   Personen in Ihrer Organisation“.

## 2. Einrichten (Listen und Rechte)

Einfacher: der Ablauf **LSV07Einrichten** in Power Automate (siehe
`../ANLEITUNG.md`, Schritt 2) legt dasselbe an — ohne Konsole. Das Skript
brauchst du dann nur noch für den Import (Abschnitt 3).

1. Die Site im Browser öffnen, am besten mit Edge oder Chrome.
2. **F12** drücken → Reiter **Konsole**.
3. Die Datei `lsv07-einrichten.js` öffnen, alles markieren, kopieren und in
   die Konsole einfügen → **Enter**.
   * Meldet der Browser „Einfügen nicht erlaubt“, tippst du `allow pasting`
     ein und fügst noch einmal ein.
4. Rechts oben erscheint ein Fenster → **1. Einrichten**. Das dauert ein bis
   zwei Minuten.
5. Danach unter **Einstellungen (Zahnrad) → Website-Berechtigungen →
   Erweiterte Berechtigungseinstellungen** die Gruppen füllen:
   * **LSV07 Vorstand:** wer alles sehen darf, auch Kontakte, Atteste,
     Abrechnungen, Rechte und Protokoll.
   * **LSV07 Trainer:** alle Trainerinnen und Trainer.

Das Einrichten lässt sich jederzeit wiederholen, Vorhandenes bleibt, wie es
ist.

## 3. Alte Daten einspielen

1. Im internen Bereich (WordPress): **Admin → Daten einlesen →
   Power-App-Export**.
   * Erst „Vorschau“, dann Export-Passwort und WordPress-Passwort eingeben
     → Datei herunterladen.
2. Auf der SharePoint-Site das Skript wieder einfügen (wie oben) →
   **2. Import …**
3. Export-Datei wählen, Export-Passwort eingeben → **Datei öffnen**. Die
   Datei wird nur im Browser entschlüsselt.
4. **Konten zuordnen:**
   * Zu jedem WordPress-Konto die Microsoft-365-Adresse eintragen. Die
     WordPress-Adresse ist vorausgefüllt und muss eventuell angepasst
     werden.
   * Ein leeres Feld bedeutet: nicht zuordnen.
   * Danach **Konten prüfen**. Erst wenn alle eingetragenen Adressen
     bekannt sind, geht es weiter.
   * Warum das wichtig ist: Abrechnungen, Bankdaten und Tickets sieht jeder
     nur selbst. Sie gehören nach dem Import der zugeordneten Person.
5. **Import starten.** Bricht er ab, z. B. weil das Fenster zu ist, startest
   du ihn einfach noch einmal. Schon Eingespieltes wird übersprungen.
6. Am Ende zählt das Skript nach. Die Export-Datei danach löschen.

## Was nicht übernommen wird

Das hat der Verein so entschieden:
* Reflexionsbögen
* Attest-Scans (das Ablaufdatum wird übernommen)
* Profilbilder (die App nimmt das Microsoft-365-Profilfoto)
* IP-Adressen im Protokoll
