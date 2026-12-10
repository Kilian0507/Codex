"""Verein: Saisons, Mannschaften/Gruppen, Konfiguration (Verwaltung)."""
from pa import t
from stil import darf, menue_punkt
from crud import crud


def saisons():
    b, _ = crud('scrSaisons', 'Saisons', 'Saisons', [
        ['Title', 'Name', 'text', {'pflicht': True, 'hinweis': 'z. B. „2025/26“'}],
        ['Start', 'Beginn', 'datum', {'pflicht': True}],
        ['Ende', 'Ende', 'datum'],
        ['Aktiv', 'Aktiv (für neue Trainingszeiten)', 'janein'],
    ], schreiben=darf('admin.saison.manage'), sortierung='Start, SortOrder.Descending',
        nach_speichern='If(e.Aktiv, ClearCollect(colSaisonAndere, Filter(Saisons, Aktiv = true && ID <> e.ID)); ForAll(colSaisonAndere As a, Patch(Saisons, a, {Aktiv: false})))',
        zeile2='Text(ThisItem.Start, "dd.mm.yyyy") & " – " & Text(ThisItem.Ende, "dd.mm.yyyy") & If(ThisItem.Aktiv, " · aktiv", "")')
    menue_punkt(b.name, 'Saisons', darf('admin.saison.read', 'admin.saison.manage'))
    return b


def gruppen():
    b, _ = crud('scrGruppen', 'Mannschaften und Gruppen', 'Gruppen', [
        ['Title', 'Name', 'text', {'pflicht': True}],
        ['Sparte', 'Sparte', 'wahl', {'pflicht': True}],
        ['Sortierung', 'Sortierung', 'zahl', {'hinweis': 'Kleinere Zahl = weiter oben.'}],
        ['Aktiv', 'Aktiv', 'janein', {'standard': 'true'}],
    ], schreiben=darf('schwimmen.mannschaft.update', 'triathlon.gruppe.update', 'fitness.gruppe.update'),
        sortierung='Sortierung, SortOrder.Ascending',
        zeile2='ThisItem.Sparte.Value & If(ThisItem.Aktiv, "", " · inaktiv")',
        nach_speichern='ClearCollect(colGruppen, Sort(Filter(Gruppen, Aktiv = true), Sortierung, SortOrder.Ascending))',
        loeschen_erlaubt=darf('schwimmen.mannschaft.delete', 'triathlon.gruppe.delete', 'fitness.gruppe.delete'),
        erklaerung='Löschen nur, wenn keine Daten mehr daran hängen — sonst besser „inaktiv“ setzen.')
    menue_punkt(b.name, 'Mannschaften', darf('schwimmen.mannschaft.create', 'schwimmen.mannschaft.update', 'triathlon.gruppe.update', 'fitness.gruppe.update'))
    return b


def konfiguration():
    b, _ = crud('scrKonfiguration', 'Konfiguration', 'Konfiguration', [
        ['Title', 'Schlüssel', 'text', {'pflicht': True}],
        ['Wert', 'Wert', 'note'],
    ], schreiben=darf('admin.config.update'),
        zeile2='Left(Substitute(ThisItem.Wert, Char(10), " "), 80)',
        nach_speichern='Set(gKonfig, ForAll(Konfiguration, {Schluessel: Title, Wert: Wert}))',
        erklaerung='Schlüssel wie km_satz, attest_tage, mahn_tage, mail_* — siehe Anleitung.')
    menue_punkt(b.name, 'Konfiguration', darf('admin.config.read', 'admin.config.update'))
    return b


def bauen():
    return [saisons(), gruppen(), konfiguration()]
