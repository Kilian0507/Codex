"""Datenmodell der App aus powerapp/schema/listen.json, dazu Bausteine für Patch-Werte."""
import json, os

HIER = os.path.dirname(os.path.abspath(__file__))
SCHEMA = json.load(open(os.path.join(HIER, '..', '..', 'schema', 'listen.json'), encoding='utf-8'))
LISTEN = {l['name']: l for l in SCHEMA['listen']}

# Namen, die jede SharePoint-Liste in Power Apps mitbringt
STANDARD_SPALTEN = ['ID', 'Title', 'Created', 'Modified', 'Created By', 'Modified By', 'Attachments', 'Name', '{Name}', '{Link}', 'Link to item', 'File name with extension']


def spalten(liste):
    return [s['intern'] for s in LISTEN[liste]['spalten']]


def alle_spalten():
    s = set(STANDARD_SPALTEN)
    for l in LISTEN.values():
        s.update(x['intern'] for x in l['spalten'])
    return s


def lk(id_ausdruck):
    """Wert für eine Verweis-Spalte (Lookup)."""
    return f'{{Id: {id_ausdruck}, Value: ""}}'


def wahl(wert):
    """Wert für eine Auswahl-Spalte (Choice)."""
    return f'{{Value: {wert}}}'


def konto(mail):
    """Wert für eine Personen-Spalte."""
    return (f'{{Claims: "i:0#.f|membership|" & Lower({mail}), DisplayName: "", Email: {mail}, '
            f'Department: "", JobTitle: "", Picture: ""}}')
