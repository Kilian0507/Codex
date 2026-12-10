"""App-weite Eigenschaften: Start (Rechte laden), benannte Formeln, Menü."""
from pa import t
from stil import FARBEN

# Beim Start: wer bin ich, welche Rechte, welche Gruppen, ungelesene Mitteilungen
ON_START = '''Set(gMenue, false);
Set(gIch, LookUp(Personen, Konto.Email = User().Email));
With({r: LSV07MeineRechte.Run()},
  Set(gIstVorstand, r.vorstand = "ja");
  ClearCollect(colRechte, ForAll(Table(ParseJSON(Coalesce(r.rechte, "[]"))), {Recht: Text(ThisRecord.Value)}))
);
ClearCollect(colMeineGruppen, ForAll(Filter(PersonGruppe, Person.Id = gIch.ID, Rolle.Value = "Trainer"), {GruppeId: Gruppe.Id}));
ClearCollect(colGruppen, Sort(Filter(Gruppen, Aktiv = true), Sortierung, SortOrder.Ascending));
Set(gEinst, LookUp(Einstellungen, 'Created By'.Email = User().Email));
ClearCollect(colGelesen, ForAll(Filter(BenachrichtigungGelesen, 'Created By'.Email = User().Email), {BId: Benachrichtigung.Id}));
Set(gUngelesen, CountRows(Filter(Benachrichtigungen, !(ID in colGelesen.BId))));
Set(gKonfig, ForAll(Konfiguration, {Schluessel: Title, Wert: Wert}))'''


def formeln():
    farbe = 'Farbe = {' + ', '.join(f'{k}: {v}' for k, v in FARBEN.items()) + '};'
    return farbe


def props(start):
    return {'OnStart': ON_START, 'Formulas': formeln(), 'StartScreen': start, 'Theme': 'PowerAppsTheme', 'BackEnabled': 'true'}
