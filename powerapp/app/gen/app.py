"""App-weite Eigenschaften: Start (Rechte laden), benannte Formeln, Menü."""
from pa import t
from stil import darf

# Gruppenzugehörigkeiten (klein genug für eine Sammlung; nach Änderungen neu laden)
LADE_PG = ('ClearCollect(colPG, ForAll(PersonGruppe, {PgId: ID, PId: Person.Id, GId: Gruppe.Id, Rolle: Rolle.Value}));\n'
           'ClearCollect(colMeineGruppen, ForAll(Filter(colPG, PId = gIch.ID && Rolle = "Trainer"), {GruppeId: GId}))')
# Wer sieht alle Mannschaften (sonst nur die eigenen — wie im internen Bereich)
SICHT_ALLE = darf('schwimmen.mannschaft.read_all', 'personen.read')
from stil import FARBEN

# Beim Start: wer bin ich, welche Rechte, welche Gruppen, ungelesene Mitteilungen
ON_START = '''Set(gMenue, false);
Set(gIch, LookUp(Personen, Konto.Email = User().Email));
With({r: LSV07MeineRechte.Run()},
  Set(gIstVorstand, r.vorstand = "ja");
  ClearCollect(colRechte, ForAll(Table(ParseJSON(Coalesce(r.rechte, "[]"))), {Recht: Text(ThisRecord.Value)}))
);
LADE_PG;
ClearCollect(colGruppen, Sort(Filter(Gruppen, Aktiv = true), Sortierung, SortOrder.Ascending));
ClearCollect(colGruppenSicht, If(SICHT_ALLE, colGruppen, Filter(colGruppen, ID in colMeineGruppen.GruppeId)));
Set(gEinst, LookUp(Einstellungen, 'Created By'.Email = User().Email));
ClearCollect(colGelesen, ForAll(Filter(BenachrichtigungGelesen, 'Created By'.Email = User().Email), {BId: Benachrichtigung.Id}));
Set(gUngelesen, CountRows(Filter(Benachrichtigungen, !(ID in colGelesen.BId))));
Set(gKonfig, ForAll(Konfiguration, {Schluessel: Title, Wert: Wert}))'''


def formeln():
    farbe = 'Farbe = {' + ', '.join(f'{k}: {v}' for k, v in FARBEN.items()) + '};'
    return farbe


def props(start):
    return {'OnStart': ON_START.replace('LADE_PG', LADE_PG).replace('SICHT_ALLE', SICHT_ALLE), 'Formulas': formeln(), 'StartScreen': start, 'Theme': 'PowerAppsTheme', 'BackEnabled': 'true'}
