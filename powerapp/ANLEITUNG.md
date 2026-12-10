# LSV07 Intern als Power App — Einrichtung Schritt für Schritt

Diese Anleitung führt durch alles, was der Verein in Microsoft 365 einmalig
tun muss. Die Einzelheiten zu Listen und Import stehen in
`einrichten/ANLEITUNG.md`, das Konzept in `KONZEPT.md`.

**Grundregeln für Datenschutz und Sicherheit**

* Kennwörter, App-Geheimnisse und Export-Passwörter werden **nur** in die
  jeweilige Oberfläche eingetippt (Microsoft-365-Admin, WordPress-Formular,
  Browser-Skript). Nie per Mail, nie im Chat, nie in eine Liste.
* Das Dienstkonto hat Zwei-Faktor-Anmeldung, das Kennwort liegt beim
  Vorstand.
* Die Export-Datei aus WordPress ist verschlüsselt. Nach dem Import löschen.
* Mitglieder der Site „LSV07 Öffentlich“: nur das Dienstkonto und die
  Besitzer.

---

## Schritt 1 — Konten, Lizenzen, Sites

1. **Lizenzen:** Alle Trainer und der Vorstand brauchen ein Konto mit
   Power Apps und Power Automate „für Microsoft 365“ (z. B. Business Basic).
   Premium ist nicht nötig.
2. **Dienstkonto** „LSV07 Dienst“ anlegen (mit Lizenz, Zwei-Faktor).
3. **Site „LSV07 Intern“** (`/sites/lsv07intern`) anlegen, wie in
   `einrichten/ANLEITUNG.md` Abschnitt 1 beschrieben.
4. **Site „LSV07 Öffentlich“** (`/sites/lsv07oeffentlich`) genauso anlegen:
   Teamwebsite ohne Microsoft-365-Gruppe, primärer Administrator das
   Dienstkonto, Freigabe „Nur Personen in Ihrer Organisation“. Keine
   weiteren Mitglieder.

## Schritt 2 — Listen anlegen und Gruppen füllen

Ohne Konsole: der Ablauf **LSV07Einrichten** (`ablaeufe/pakete/LSV07Einrichten.zip`).

1. Als **Dienstkonto** in Power Automate: **Meine Flows → Importieren →
   Paket importieren (Legacy)** → ZIP → „Als neu erstellen“, SharePoint-
   Verbindung des Dienstkontos → **Importieren**.
2. **Bearbeiten:** Variable **site** = Adresse von LSV07 Intern, Variable
   **oeffentlich** = Adresse von LSV07 Öffentlich → Speichern.
3. **Ausführen.** Er legt 51 Listen samt Spalten, Indizes, die Gruppen
   „LSV07 Vorstand“ und „LSV07 Trainer“ und die Rechte an, auf der
   öffentlichen Site die Liste „Wettkaempfe“. Wiederholbar.
4. Gruppen füllen:
   * **LSV07 Vorstand:** Vorsitz und alle, die Abrechnungen, Tickets,
     Kontakte, Atteste, Rechte oder das Protokoll anderer sehen sollen —
     also auch **Schwimmwart, Kassenwart und alle, die Tickets
     bearbeiten**. Die Rechte in der App reichen dafür nicht, weil
     SharePoint „nur eigene Einträge“ selbst durchsetzt.
   * **LSV07 Trainer:** alle Trainerinnen und Trainer.

Alternative ohne Ablauf: Browser-Skript „1. Einrichten“ bzw. „Öffentliche
Site“ (`einrichten/ANLEITUNG.md`). Beide legen genau dasselbe an
(`test/einrichten_ablauf_test.js`).

## Schritt 3 — Alte Daten einspielen

1. Zuerst im WordPress-Plugin **9.29.1** einspielen (bringt den Export mit
   Wettkampf-Listen und Meldungs-Abschnitten).
2. Export und Import wie in `einrichten/ANLEITUNG.md` Abschnitt 3.
3. Danach die Export-Datei löschen.

Der Import lässt sich wiederholen (schon Eingespieltes wird übersprungen).
Kurz vor der Umstellung (Schritt 8) einfach noch einmal ausführen, dann
kommen auch die Änderungen der letzten Tage mit.

## Schritt 4 — Übrige Abläufe (Power Automate) einspielen

Als **Dienstkonto** in Power Automate anmelden. Für jede der übrigen 9
Dateien in `ablaeufe/pakete/` (LSV07Einrichten ist schon da):

1. **Meine Flows → Importieren → Paket importieren (Legacy)** → ZIP wählen.
2. Bei „Einrichtung“ **Als neu erstellen** wählen; bei den Verbindungen
   SharePoint (und, wo gefragt, Office 365 Outlook) mit dem Dienstkonto
   verbinden → **Importieren**.
3. Ablauf öffnen → **Bearbeiten**. Gleich oben steht die Variable **site**:
   Adresse von LSV07 Intern eintragen
   (`https://<ihr-tenant>.sharepoint.com/sites/lsv07intern`). Beim Ablauf
   *LSV07WettkampfVeroeffentlichen* zusätzlich die Variable
   **oeffentlich** (`…/sites/lsv07oeffentlich`). Speichern.
4. Bei den fünf Abläufen, die die App aufruft (**LSV07MeineRechte,
   LSV07Protokoll, LSV07Attest, LSV07Kontakte, LSV07DateiHochladen**):
   Ablauf-Detailseite → **Nur-Ausführungsbenutzer → Bearbeiten** → bei
   SharePoint und Outlook **„Diese Verbindung verwenden (Dienstkonto)“**
   wählen. Sonst laufen sie mit den Rechten der Trainer und scheitern an
   den gesperrten Listen.
5. Ablauf **Aktivieren**.

| Ablauf | wann |
|---|---|
| LSV07MeineRechte, LSV07Protokoll, LSV07Attest, LSV07Kontakte, LSV07DateiHochladen | aus der App |
| LSV07AttestErinnerung | täglich 8:07 |
| LSV07AnwesenheitMahnung | täglich 10:07 |
| LSV07WettkampfMails | täglich 7:07 |
| LSV07WettkampfVeroeffentlichen | stündlich |

Die Abläufe prüfen selbst, wer aufruft (angemeldetes Konto), und
protokollieren Zugriffe auf Vertrauliches.

## Schritt 5 — Leere App anlegen und mir schicken

Ich fülle die App, die Verbindungen legt aber der Verein selbst an (so
bleiben alle Anmeldungen bei euch).

1. Power Apps (make.powerapps.com) → **Erstellen → Leere App →
   Leere Canvas-App**, Name „LSV07 Intern“, Format **Tablet**.
2. **Einstellungen → Anzeige:** „An Bildschirm anpassen“ **aus**,
   „Seitenverhältnis sperren“ **aus**, Ausrichtung sperren **aus**.
3. **Einstellungen → Allgemein:** Datenzeilenlimit auf **2000**.
4. **Daten → Daten hinzufügen:**
   * **SharePoint** → Site LSV07 Intern → **alle 51 Listen und
     Bibliotheken** auswählen.
   * **Office 365-Benutzer** und **Office 365 Outlook**.
5. **Power Automate** (Symbol links) → **Flow hinzufügen** → die fünf
   App-Abläufe aus Schritt 4.4 hinzufügen.
6. **Speichern**, dann **Datei → Speichern unter → Dieser Computer** →
   die `.msapp`-Datei herunterladen und mir hier schicken.

Die Datei enthält **keine Daten und keine Kennwörter**, nur die Namen der
Datenquellen. Ich packe die 45 Bildschirme hinein und schicke sie zurück.

## Schritt 6 — App öffnen, prüfen, veröffentlichen

1. Power Apps → **Apps → Importieren/Öffnen** bzw. in Studio
   **Datei → Öffnen → Durchsuchen** → die zurückgeschickte `.msapp`.
2. Studio prüft beim Öffnen jede Formel. Meldet es Fehler (rotes Symbol),
   bitte einen Screenshot der Fehlerliste schicken — wir korrigieren in
   Runden. (Das Packen aus Quelltext ist bei Microsoft noch „Vorschau“.)
3. **Speichern → Veröffentlichen**.
4. **Teilen:** mit allen Trainern und dem Vorstand (einzeln oder über eine
   Entra-Sicherheitsgruppe; SharePoint-Gruppen kann Power Apps nicht
   auswählen). **Nicht** „Miteigentümer“ ankreuzen.
5. In der App unter **Verwaltung → Konfiguration** die Einstellungen
   prüfen. Mails aus der App lassen sich einzeln abschalten (Wert `0`):
   `mail_springer_eintrag`, `mail_springer_austrag`, `mail_abr_trainer`,
   `mail_abr_schwimmwart`, `mail_abr_kassenwart`, `mail_tickets_neu`,
   `mail_tickets_kommentar`, `mail_tickets_zuweisung`.

## Schritt 7 — Öffentliche Wettkampfseite (WordPress)

1. Plugin **LSV07 Wettkämpfe 1.0.0** in WordPress installieren und
   aktivieren (läuft neben LSV07 Intern; es übernimmt den Shortcode der
   Wettkampfseite).
2. Einrichtung (App-Registrierung mit `Sites.Selected`, Freigabe **nur**
   der öffentlichen Site, nur lesen): siehe `lsv07-wettkaempfe/LIESMICH.md`.
3. Den Schlüssel **nur** in WordPress unter *Einstellungen → LSV07
   Wettkämpfe* eintragen → **Verbindung testen**.
4. In der App einen Wettkampf freigeben → spätestens nach einer Stunde
   steht er auf der Website.

## Schritt 8 — Parallelbetrieb und Umstellung

1. Ein bis zwei Wochen **parallel**: Ein paar Trainer testen die App mit
   den eingespielten Daten, das Plugin läuft weiter.
2. **Umstellungstag:** Import (Schritt 3) noch einmal ausführen, damit die
   letzten Änderungen drüben sind.
3. Danach allen den Link zur App schicken und das Plugin **LSV07 Intern
   deaktivieren** (Daten bleiben in der Datenbank, niemand kann mehr
   doppelt eintragen). Die öffentliche Wettkampfseite läuft über
   *LSV07 Wettkämpfe* weiter — es braucht LSV07 Intern nicht.
   Einen Nur-Lesen-Modus hat das Plugin nicht.
4. Nach einigen Wochen ohne Probleme: Daten des Plugins löschen
   (Datenschutz — keine doppelten Bestände). Vorher die Export-Datei aus
   Schritt 3 als Sicherung **verschlüsselt** beim Vorstand aufheben oder
   bewusst darauf verzichten.

## Was die App bewusst nicht kann

* Personen-Massenbearbeitung in der Tabelle, Meldungs-Import aus Excel,
  Rückgängig/Wiederholen im Trainingsplan-Editor, Start-Widgets und
  Mannschafts-Statistiken auf der Startseite.
* Tresor/Verschlüsselung einzelner Felder aus dem Plugin: In Microsoft 365
  übernehmen Berechtigungen der Listen und die Verschlüsselung durch
  Microsoft diese Aufgabe.
* PDF-Dateien in OneDrive: stattdessen Druckansicht („als PDF sichern“),
  Excel über die Zwischenablage.
