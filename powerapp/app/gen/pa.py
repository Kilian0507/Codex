"""
Bausteine für die Power App als pa.yaml (Quelltext-Format von Power Apps).

Jedes Steuerelement ist ein C(name, typ, props, kinder). Eigenschaften sind
Power-Fx-Formeln OHNE führendes „=“ (kommt beim Schreiben dazu). Für feste
Texte gibt es t("…") — das setzt Anführungszeichen und verdoppelt innere.

Namen müssen app-weit eindeutig sein (Power Apps verlangt das); das Register
prüft es. Alle Formeln werden mit Ort gesammelt — für die Prüfung mit der
Power-Fx-Bibliothek (werkzeug/fxpruef).
"""
import yaml

NAMEN = {}          # Name → Ort (Bildschirm)
FORMELN = []        # {ort, formel, art, galerie}
FELDER = {}         # Steuerelement → Typ (für die Namensprüfung)


def t(s):
    """Fester Text als Power-Fx-Zeichenkette."""
    return '"' + str(s).replace('"', '""') + '"'


class C:
    def __init__(self, name, typ, props=None, kinder=None, variant=None):
        self.name, self.typ, self.props, self.kinder, self.variant = name, typ, dict(props or {}), list(kinder or []), variant

    def __repr__(self):
        return f'C({self.name}:{self.typ})'


class Bildschirm:
    def __init__(self, name, props=None, kinder=None):
        self.name, self.props, self.kinder = name, dict(props or {}), list(kinder or [])


# ── Steuerelemente (klassisch; Version weglassen = aktuelle) ─────────────

def lbl(name, text, **p):
    return C(name, 'Label', {'Text': text, **p})

def btn(name, text, onselect, **p):
    return C(name, 'Button', {'Text': text, 'OnSelect': onselect, **p})

def txt(name, default='""', **p):
    return C(name, 'TextInput', {'Default': default, **p})

def dd(name, items, **p):
    return C(name, 'DropDown', {'Items': items, **p})

def cbx(name, items, **p):
    return C(name, 'ComboBox', {'Items': items, **p})

def datum(name, default='Today()', **p):
    return C(name, 'DatePicker', {'DefaultDate': default, **p})

def tog(name, default='false', **p):
    return C(name, 'Toggle', {'Default': default, **p})

def chk(name, text, default='false', **p):
    return C(name, 'CheckBox', {'Text': text, 'Default': default, **p})

def rect(name, **p):
    return C(name, 'Rectangle', p)

def icon(name, ic, **p):
    return C(name, 'Classic/Icon', {'Icon': 'Icon.' + ic, **p})

def bild(name, image, **p):
    return C(name, 'Image', {'Image': image, **p})

def timer(name, **p):
    return C(name, 'Timer', p)

def medien(name, **p):
    """Datei auswählen (Knopf „Datei hinzufügen“); Ergebnis in .Media und .FileName."""
    return C(name, 'AddMedia', p)

def galerie(name, items, kinder, **p):
    return C(name, 'Gallery', {'Items': items, **p}, kinder, variant='BrowseLayout_Vertical_OneTextVariant_ver5.0')

def box(name, kinder, richtung='Vertical', **p):
    """Container mit automatischem Layout."""
    q = {'LayoutDirection': 'LayoutDirection.' + richtung, **p}
    return C(name, 'GroupContainer', q, kinder, variant='AutoLayout')

def flaeche(name, kinder, **p):
    """Container mit freiem Layout."""
    return C(name, 'GroupContainer', p, kinder, variant='ManualLayout')


# ── Schreiben ───────────────────────────────────────────────────────────

class _Formel(str):
    pass

def _darsteller(dumper, data):
    if '\n' in data:
        return dumper.represent_scalar('tag:yaml.org,2002:str', data, style='|')
    return dumper.represent_scalar('tag:yaml.org,2002:str', data)

class _Dumper(yaml.SafeDumper):
    pass

_Dumper.add_representer(_Formel, _darsteller)


def _merken(name, ort):
    if name in NAMEN:
        raise ValueError(f'Name doppelt: {name} ({NAMEN[name]} und {ort})')
    NAMEN[name] = ort


LISTEN_NAMEN = set()   # von bau.py gesetzt


def _schluss(txt, i):
    """Index der schließenden Klammer zur offenen bei txt[i-1]; Zeichenketten werden übersprungen."""
    tiefe, n = 1, len(txt)
    while i < n:
        c = txt[i]
        if c == '"':
            i += 1
            while i < n and not (txt[i] == '"' and (i + 1 >= n or txt[i + 1] != '"')):
                i += 2 if txt[i] == '"' else 1
        elif c == '(':
            tiefe += 1
        elif c == ')':
            tiefe -= 1
            if tiefe == 0:
                return i
        i += 1
    raise ValueError('Klammer offen: ' + txt[:80])


def delegierbar(f):
    """RemoveIf(Liste, Bedingung) → Remove(Liste, Filter(Liste, Bedingung)): RemoveIf ist bei SharePoint nicht
    delegierbar (prüft nur die ersten 2000 Einträge), Filter mit einfachen Vergleichen schon."""
    import re
    while True:
        m = next((m for m in re.finditer(r'\bRemoveIf\(\s*([A-Za-z]\w*)\s*,', f) if m.group(1) in LISTEN_NAMEN), None)
        if not m:
            return f
        ende = _schluss(f, m.end())
        f = f[:m.start()] + f'Remove({m.group(1)}, Filter({m.group(1)},' + f[m.end():ende] + '))' + f[ende + 1:]


STEUER = {}          # Name → {typ, galerie, bildschirm, eltern}


def _props(props, ort, galerie=None, steuer=None, typ=None):
    aus = {}
    for k, v in props.items():
        if v is None:
            continue
        f = delegierbar(str(v))
        FORMELN.append({'ort': ort + '.' + k, 'formel': f, 'galerie': galerie, 'steuer': steuer, 'typ': typ, 'eigenschaft': k,
                        'verhalten': k.startswith('On') or k in ('OnSelect', 'OnChange', 'OnVisible', 'OnStart', 'OnTimerEnd', 'OnHidden')})
        aus[k] = _Formel('=' + f)
    return aus


def _kind(c, ort, galerie=None, eltern=None):
    _merken(c.name, ort)
    FELDER[c.name] = c.typ
    STEUER[c.name] = {'typ': c.typ, 'galerie': galerie, 'bildschirm': ort, 'eltern': eltern}
    d = {'Control': c.typ}
    if c.variant:
        d['Variant'] = c.variant
    gal = c.name if c.typ == 'Gallery' else galerie
    d['Properties'] = _props(c.props, f'{ort}/{c.name}', galerie, c.name, c.typ)
    if c.kinder:
        d['Children'] = [_kind(k, ort, gal, c.name) for k in c.kinder]
    return {c.name: d}


def bildschirm_yaml(b):
    _merken(b.name, b.name)
    FELDER[b.name] = 'Screen'
    d = {'Screens': {b.name: {'Properties': _props(b.props, b.name, None, b.name, 'Screen'), 'Children': [_kind(k, b.name, None, b.name) for k in b.kinder]}}}
    return KOPF + yaml.dump(d, Dumper=_Dumper, sort_keys=False, allow_unicode=True, width=100000)


def app_yaml(props):
    d = {'App': {'Properties': _props(props, 'App', None, 'App', 'App')}}
    return KOPF + yaml.dump(d, Dumper=_Dumper, sort_keys=False, allow_unicode=True, width=100000)


KOPF = '# Erzeugt von powerapp/app/gen — nicht von Hand ändern.\n'
