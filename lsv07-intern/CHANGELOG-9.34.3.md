# Interner Bereich 9.34.3: Stammdaten auch für Nutzer mit nur „Sonderabrechnung“

Im internen Bereich trägt jede Person den eigenen Stundensatz selbst ein
(Abrechnung → Stammdaten). Eine Gruppe kam dort bisher nicht hinein:

* **Problem:** Wer nur das Recht **„Sonderabrechnung“** hatte (ohne
  Trainer-Profil und ohne „eigene Abrechnung“), sah den Reiter
  „Stammdaten“. Der Server lehnte aber Laden und Speichern ab. Das Feld
  blieb leer, und beim Speichern kam „keine Berechtigung“. Dabei rechnet
  die Sonderabrechnung mit genau diesem Stundensatz.
* **Jetzt:** Die eigenen Stammdaten (Stundensatz, Bankdaten) stehen
  allen offen, die den Reiter sehen:
  * Trainer,
  * Recht „eigene Abrechnung“,
  * Recht „Sonderabrechnung“.

  Fehlt noch ein Trainer-Profil, wird es angelegt, genauso wie es die
  Sonderabrechnung schon tut.
* Wer keines dieser Rechte hat, wird weiter abgelehnt, und für ihn wird
  kein Profil angelegt.
* Den Satz **anderer** Personen ändern weiterhin nur Admin, Finanzwart und
  Schwimmwart.

Sonst wie 9.34.2: Jede Änderung wird protokolliert, und eingereichte
Abrechnungen behalten ihren Satz. Datenbank unverändert.
