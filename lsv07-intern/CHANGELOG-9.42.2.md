# Interner Bereich 9.42.2: DSV-ID und Geburtsdatum aus den Personendaten

## Behoben
* EasyClub erkannte nicht alle Schwimmer aus der Datei „Excel EasyClub“.
* Wahrscheinliche Ursache: Für DSV-ID und Geburtsdatum gibt es zwei
  Speicherorte, den **Schwimmer-Kader** und die **Personendaten**.
  * Der Export nahm zuerst die Angabe aus dem Kader.
  * Admin → Personen und der Personen-Import ändern aber nur die
    Personendaten.
  * Wurde eine DSV-ID dort nachgetragen oder berichtigt, kam die alte aus dem
    Kader in die Datei.

## Jetzt
* **Personendaten haben Vorrang:** DSV-ID und Geburtsdatum kommen in allen
  Dateien zuerst aus den Personendaten, also in DSV7/DSV8z, Lenex, DSV Form
  102 und Excel EasyClub. Der Kader springt nur ein, wenn dort nichts Gültiges
  steht.
* Gibt es eine Person doppelt, zählt die erste gültige Angabe. Aktive Personen
  kommen zuerst.
* **Hinweis im Export-Fenster:** Weicht die DSV-ID im Kader von den
  Personendaten ab, steht das als Hinweis da, z. B. „Lea Müller (Kader
  123456, Personendaten 654321)“.
* **Admin → Personen:** Speichern schreibt die DSV-ID jetzt auch in den
  verknüpften Schwimmer (Kader). Beide Stellen bleiben so gleich.

## Geprüft
* Server gesamt: 160/160. Darin neu:
  * EasyClub nimmt DSV-ID und Geburtstag aus den Personendaten,
  * Hinweis bei Abweichung,
  * Admin → Personen schreibt die DSV-ID in den Kader.
* Browser: 72/72.
* Gegenproben: 4/4 rot.
