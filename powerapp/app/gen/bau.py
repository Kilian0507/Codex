"""
Baut die Quelltexte der Power App:
  app/Src/*.pa.yaml           — Bildschirme und App (für pac canvas pack)
  app/pruefung/formeln.json   — alle Formeln mit Ort
  app/pruefung/namen.json     — bekannte Namen/Funktionen
Aufruf: python3 bau.py
"""
import json, os, re, shutil, sys

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HIER)

import pa, app, namen
from modell import LISTEN, alle_spalten
from stil import MENUE

# Bereiche (Reihenfolge = Menü-Reihenfolge)
import bs_start, bs_personen, bs_training, bs_mb, bs_wettkampf, bs_meldung, bs_schwimmer, bs_tp, bs_abrechnung, bs_verwaltung, bs_verein

BEREICHE = [bs_start, bs_training, bs_mb, bs_wettkampf, bs_meldung, bs_schwimmer, bs_tp, bs_abrechnung, bs_personen, bs_verein, bs_verwaltung]

ZIEL = os.path.join(HIER, '..', 'Src')
PRUEF = os.path.join(HIER, '..', 'pruefung')

EDITOR_KOPF = '''# ************************************************************************************************
# Warning: YAML source code for Canvas Apps should only be used to review changes made within Power Apps Studio and for minor edits (Preview).
# Use the maker portal to create and edit your Power Apps.
#
# The schema file for Canvas Apps is available at https://go.microsoft.com/fwlink/?linkid=2304907
#
# For more information, visit https://go.microsoft.com/fwlink/?linkid=2292623
# ************************************************************************************************
'''


def variablen(formeln):
    """Namen, die Formeln selbst anlegen (Set, UpdateContext, Sammlungen, With, As, Datensatzfelder)."""
    v = set()
    for f in formeln:
        v.update(re.findall(r'\b(?:Set|ClearCollect|Collect|Clear)\(\s*([A-Za-z_]\w*)', f))
        v.update(re.findall(r'\bAs\s+([A-Za-z_]\w*)', f))
        # Felder in Datensatz-Literalen {a: …, b: …} (UpdateContext, With, Navigate, ForAll …)
        v.update(re.findall(r'[{,]\s*([A-Za-z_]\w*)\s*:', f))
    return v


def selbstbezug(formeln):
    """Sammlungen, die sich beim Füllen selbst als Quelle nennen, lehnt Power Apps ab — hier als Fehler melden."""
    fehler = []
    for f in formeln:
        txt = re.sub(r'"(?:[^"]|"")*"', '""', f['formel'])   # Zeichenketten zählen nicht
        for m in re.finditer(r'\b(ClearCollect|Collect|RemoveIf|UpdateIf)\(\s*(col\w+)\s*,', txt):
            name, i, tiefe = m.group(2), m.end(), 1
            while i < len(txt) and tiefe:
                tiefe += {'(': 1, ')': -1}.get(txt[i], 0); i += 1
            rest = txt[m.end():i - 1]
            if m.group(1) in ('ClearCollect', 'Collect') and re.search(r'\b' + name + r'\b', rest):
                fehler.append(f"SELBSTBEZUG {f['ort']}: {m.group(1)}({name}, … {name} …)")
        # ForAll über eine Sammlung, die im Rumpf verändert wird
        for m in re.finditer(r'ForAll\(\s*(?:Filter\(|Sort\()?\s*(col\w+|' + '|'.join(LISTEN) + r')\b', txt):
            name, i, tiefe = m.group(1), m.end(), 1
            start = txt.index('(', m.start()) + 1; i = start
            while i < len(txt) and tiefe:
                tiefe += {'(': 1, ')': -1}.get(txt[i], 0); i += 1
            rumpf = txt[start:i - 1]
            if re.search(r'\b(Collect|ClearCollect|Patch|Remove|RemoveIf|UpdateIf|Clear)\(\s*' + name + r'\b', rumpf):
                fehler.append(f"SELBSTBEZUG {f['ort']}: ForAll über {name} verändert {name}")
    return fehler


def main():
    if os.path.isdir(ZIEL):
        shutil.rmtree(ZIEL)
    os.makedirs(ZIEL)
    os.makedirs(PRUEF, exist_ok=True)

    pa.LISTEN_NAMEN.update(LISTEN)
    bildschirme = []
    for b in BEREICHE:
        bildschirme += b.bauen()
    start = bildschirme[0].name

    # Menü steht erst nach dem Bauen aller Bildschirme fest
    with open(os.path.join(ZIEL, 'App.pa.yaml'), 'w', encoding='utf-8') as f:
        props = app.props(start)
        formeln = props.pop('Formulas')
        f.write(pa.app_yaml(props))
    for b in bildschirme:
        with open(os.path.join(ZIEL, b.name + '.pa.yaml'), 'w', encoding='utf-8') as f:
            f.write(pa.bildschirm_yaml(b))
    # Benannte Formeln: als App.Formulas (gesammelt zusätzlich einzeln prüfen)
    _formeln_einsetzen(formeln)

    with open(os.path.join(ZIEL, '_EditorState.pa.yaml'), 'w', encoding='utf-8') as f:
        f.write(EDITOR_KOPF + 'EditorState:\n  ScreensOrder:\n' + ''.join(f'    - {b.name}\n' for b in bildschirme))

    # Prüfdaten
    texte = [x['formel'] for x in pa.FORMELN]
    bekannte = set(pa.NAMEN) | set(LISTEN) | alle_spalten() | variablen(texte) | set(namen.STICHWORTE)
    bekannte |= set(namen.AUFZAEHLUNGEN) | {'Farbe', 'Menue'}
    bekannte |= {f.split('.')[0] for f in namen.FUNKTIONEN if '.' in f}
    punkt = {'.' + n for n in bekannte}
    for a, mitglieder in namen.AUFZAEHLUNGEN.items():
        punkt |= {'.' + m for m in mitglieder}
    punkt |= {'.' + k for k in __import__('stil').FARBEN}
    punkt |= {'.' + p for p in STEUER_EIGENSCHAFTEN}
    punkt |= {'.' + p for p in DATENSATZ_FELDER}
    punkt |= {'.' + a for f in namen.FLUESSE.values() for a in f['aus']}
    alle = sorted(bekannte | punkt)
    typen_schreiben(bildschirme)
    json.dump([{'ort': x['ort'], 'formel': x['formel'], 'verhalten': x['verhalten']} for x in pa.FORMELN],
              open(os.path.join(PRUEF, 'formeln.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    json.dump({'namen': alle, 'funktionen': sorted(set(namen.FUNKTIONEN))},
              open(os.path.join(PRUEF, 'namen.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(f'{len(bildschirme)} Bildschirme, {len(pa.NAMEN)} Namen, {len(pa.FORMELN)} Formeln')
    fehler = selbstbezug(pa.FORMELN)
    for f in fehler:
        print(f)
    if fehler:
        sys.exit(1)


def typen_schreiben(bildschirme):
    """Eingabe für die Typprüfung (werkzeug/fxtyp)."""
    import typen
    from modell import STANDARD_SPALTEN
    listen = {}
    for n, l in LISTEN.items():
        sp = {s['intern']: (s['typ'] + ('*' if s.get('opt', {}).get('mehrfach') else '')) for s in l['spalten']}
        sp.update({'ID': 'zahl', 'Title': 'text', 'Created': 'zeitpunkt', 'Modified': 'zeitpunkt', 'Created By': 'person', 'Modified By': 'person'})
        if n == 'Tickets':
            sp['Attachments'] = 'anhaenge'
        if l['bibliothek']:
            sp.update({'Name': 'text', '{Name}': 'text', '{Link}': 'text', 'Link to item': 'text', 'File name with extension': 'text'})
        listen[n] = sp
    formeln = []
    for x in pa.FORMELN:
        formeln.append({'ort': x['ort'], 'formel': typen.umschreiben(x['formel'], namen.FLUESSE), 'verhalten': x['verhalten'],
                        'galerie': x.get('galerie'), 'steuer': x.get('steuer'), 'typ': x.get('typ'), 'eigenschaft': x.get('eigenschaft'),
                        'erwartet': typen.ERWARTET.get(f"{x.get('eigenschaft')}@{x.get('typ')}", typen.ERWARTET.get(x.get('eigenschaft')))})
    daten = {'listen': listen, 'steuer': pa.STEUER, 'bildschirme': [b.name for b in bildschirme], 'formeln': formeln,
             'variablen': sorted(variablen([x['formel'] for x in pa.FORMELN]) - set(pa.NAMEN)),
             'aufzaehlungen': namen.AUFZAEHLUNGEN, 'farben': list(__import__('stil').FARBEN),
             'fluesse': {k: v['aus'] for k, v in namen.FLUESSE.items()}}
    json.dump(daten, open(os.path.join(PRUEF, 'typen.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)


def _formeln_einsetzen(text):
    """App.Formulas in App.pa.yaml ergänzen; jede benannte Formel einzeln in die Prüfung."""
    for teil in [x.strip() for x in text.split(';\n') if x.strip()]:
        name, ausdruck = teil.split('=', 1)
        pa.FORMELN.append({'ort': 'App.Formulas.' + name.strip(), 'formel': ausdruck.strip().rstrip(';'), 'galerie': None, 'verhalten': False})
    pfad = os.path.join(ZIEL, 'App.pa.yaml')
    inhalt = open(pfad, encoding='utf-8').read()
    eingerueckt = '\n'.join('      ' + z for z in ('=' + text).split('\n'))
    inhalt = inhalt.replace('  Properties:\n', '  Properties:\n    Formulas: |-\n' + eingerueckt + '\n', 1)
    open(pfad, 'w', encoding='utf-8').write(inhalt)


# Eigenschaften von Steuerelementen und Objekten, die in Formeln hinter einem Punkt stehen dürfen
STEUER_EIGENSCHAFTEN = '''Text Value Selected SelectedItems SelectedDate SelectedText SearchText Default AllItems Visible Height Width X Y Fill Color
TemplateWidth TemplateHeight ActiveScreen Size Checked Media FileName Image AllItemsCount IsSelected Pressed Id Email DisplayName Claims Mail
FullName Picture Department JobTitle Message Kind Count Result Value Vorstand Rechte WrapCount TemplateHeight SelectedItems'''.split()

# Felder von Ergebnissen, die keine Liste kennt (Fehler, Benutzer, Abläufe)
DATENSATZ_FELDER = '''Message Kind Source Observed Details HttpResponse HttpStatusCode Mail DisplayName FullName Email vorstand rechte ok fehler
daten url text Name Value Id Language Image p a bis name telefon email AbsoluteUri DisplayName'''.split()

if __name__ == '__main__':
    main()
