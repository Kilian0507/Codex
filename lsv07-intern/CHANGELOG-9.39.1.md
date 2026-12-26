# Interner Bereich 9.39.1: DSV-ID und Geschlecht immer auch in den Personendaten

* Eine in der **Meldetabelle** eingetragene **DSV-ID** wird jetzt **immer auch
  in den Personendaten** (Admin → Personen) gespeichert.
* Bisher passierte das nur, wenn der Schwimmer dort schon als Person
  verknüpft war. Sonst landete die ID nur in der Schwimmerliste.
* Ist der Schwimmer noch nicht verknüpft, verknüpft das Programm ihn mit einer
  passenden Person oder legt ihn neu an. Dafür nutzt es **denselben Abgleich
  wie die Personenverwaltung**: gleicher Name und gleiches Geburtsdatum, oder
  gleicher Name und gleiche E-Mail, sonst neu. Es werden also keine Personen
  geraten.
* Dasselbe gilt fürs **Geschlecht** aus der Meldetabelle. Statt „Der Schwimmer
  steht nicht in der Personenverwaltung“ wird die Person jetzt verknüpft bzw.
  angelegt und das Geschlecht dort gespeichert.
* Nach dem Speichern liest der Server nach. Klappt es in den Personendaten
  nicht, kommt eine klare Fehlermeldung statt „gespeichert“.
* Hinweis: Der Abgleich verknüpft dabei auch andere noch fehlende Personen,
  genau wie beim Öffnen der Personenverwaltung. Das steht im Protokoll.

## Geprüft
* Server: 124/124, darunter ein Schwimmer ohne Personen-Datensatz (DSV-ID und
  Geschlecht landen in den Personendaten).
* Browser: 55/55.
* Gegenproben: 2/2 rot.
