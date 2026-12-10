# LSV07 Wettkämpfe (aus Microsoft 365)

Zeigt mit dem Shortcode `[lsv07_wettkaempfe]` die freigegebenen Wettkämpfe der
LSV07-Power-App — im selben Aussehen wie bisher. Ist das Plugin aktiv, übernimmt
es den Shortcode vom internen Bereich.

## Woher die Daten kommen

Der Ablauf **LSV07WettkampfVeroeffentlichen** (Power Automate) spiegelt stündlich
alle freigegebenen Wettkämpfe auf die Site **LSV07 Öffentlich**: Name, Ort,
Zeitraum, Meldeschluss, Mannschaftsnamen, Links, Dokumente. **Keine Personendaten.**
Wird eine Freigabe zurückgezogen, verschwindet der Wettkampf auch hier.

## Einrichtung (einmalig, durch die M365-Administration)

1. **App-Registrierung** in Microsoft Entra anlegen („LSV07 Website“), unter
   *API-Berechtigungen* das **Anwendungsrecht** `Sites.Selected` (Microsoft Graph)
   hinzufügen und die Administratorzustimmung erteilen.
2. Der App **nur die öffentliche Site** freigeben, nur lesen — z. B. im Graph-Explorer
   (als Administrator angemeldet):
   `POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions`
   mit `{"roles": ["read"], "grantedToIdentities": [{"application": {"id": "<Client-ID>", "displayName": "LSV07 Website"}}]}`.
   Die Site-ID liefert `GET https://graph.microsoft.com/v1.0/sites/<tenant>.sharepoint.com:/sites/lsv07oeffentlich`.
3. Einen **geheimen Clientschlüssel** erzeugen (Gültigkeit notieren, rechtzeitig erneuern).
4. In WordPress: *Einstellungen → LSV07 Wettkämpfe* — Verzeichnis-ID, Anwendungs-ID,
   Schlüssel, Site-Adresse eintragen, **Verbindung testen**.

Der Schlüssel wird verschlüsselt gespeichert und nie wieder angezeigt. Er wird nur
in diesem Formular eingegeben — nirgends sonst (nicht per Mail, nicht im Chat).

## Sicherheit

* Die App darf nur diese eine Site lesen; selbst ein gestohlener Schlüssel
  erreicht keine internen Daten.
* Dokumente werden über `/wp-json/lsv07-wk/v1/datei` ausgeliefert — nur, wenn sie
  zu einem gerade veröffentlichten Wettkampf gehören; mit `nosniff` und Sandbox.
* Nur `http(s)`-Links, alle Ausgaben escaped, Zwischenspeicher (Standard 15 Min.).
