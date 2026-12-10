"""
Vorbereitung der Typprüfung (werkzeug/fxtyp): Die Power-Fx-Bibliothek kennt die Canvas-Funktionen
(Navigate, Notify, Abläufe …) nicht. Diese Aufrufe werden für die Prüfung so umgeschrieben, dass ihre
Argumente im selben Zusammenhang geprüft werden, das Ergebnis aber neutral ist:
    Notify(a, b)            → With({_a1: a, _a2: b}, true)
    UpdateContext({x: 1})   → With({__ctx: {x: 1}}, true)        (fxtyp legt daraus Kontextvariablen an)
    LSV07X.Run(a)           → With({_a1: a}, gFluss_LSV07X)      (Antwort: Datensatz mit Textfeldern)
Die eigentlichen App-Formeln bleiben unverändert.
"""
import re
from pa import _schluss

ZAHL = {'ISOWeekNum'}   # Canvas kennt sie, die Bibliothek nicht
NEUTRAL = {'Navigate', 'Back', 'Notify', 'Reset', 'Select', 'SetFocus', 'Launch', 'Copy', 'Print', 'Exit', 'Refresh', 'Download',
           'Office365Outlook.SendEmailV2', 'Revert', 'Concurrent'}


def _argumente(txt, start, ende):
    """Argumente zwischen start (nach '(') und ende (Index der ')') auf oberster Ebene trennen."""
    teile, tiefe, i, a = [], 0, start, start
    while i < ende:
        c = txt[i]
        if c == '"':
            i += 1
            while i < ende and not (txt[i] == '"' and (i + 1 >= ende or txt[i + 1] != '"')):
                i += 2 if txt[i] == '"' else 1
        elif c in '([{':
            tiefe += 1
        elif c in ')]}':
            tiefe -= 1
        elif c == ',' and tiefe == 0:
            teile.append(txt[a:i]); a = i + 1
        i += 1
    if txt[a:ende].strip():
        teile.append(txt[a:ende])
    return [x.strip() for x in teile]


def _schluesselworte(f):
    """Parent und Self sind in der Bibliothek eigene Knoten ohne Typ — für die Prüfung als Namen ParentX/SelfX."""
    aus, i, n = [], 0, len(f)
    while i < n:
        if f[i] == '"':
            j = i + 1
            while j < n and not (f[j] == '"' and (j + 1 >= n or f[j + 1] != '"')):
                j += 2 if f[j] == '"' else 1
            aus.append(f[i:j + 1]); i = j + 1; continue
        m = re.match(r'(?<![\w.])(Parent|Self)\b', f[i:]) if (i == 0 or not (f[i - 1].isalnum() or f[i - 1] in '_.')) else None
        if m:
            aus.append(m.group(1) + 'X'); i += len(m.group(1)); continue
        aus.append(f[i]); i += 1
    return ''.join(aus)


def _mit(args, ergebnis):
    if not args:
        return ergebnis
    return 'With({' + ', '.join(f'_a{i + 1}: {a}' for i, a in enumerate(args)) + '}, ' + ergebnis + ')'


def umschreiben(f, fluesse):
    f = _schluesselworte(f)
    muster = re.compile(r'(?<![\w.])((?:[A-Za-z_]\w*\.)?[A-Za-z_]\w*)\s*\(')
    pos = 0
    while True:
        m = None
        for k in muster.finditer(f, pos):
            # Treffer in Zeichenketten überspringen
            if f[:k.start()].count('"') % 2:
                continue
            name = k.group(1)
            if name in NEUTRAL or name in ZAHL or (name == 'Remove' and f[k.end():].lstrip().split(',', 1)[1:2] and f[k.end():].split(',', 1)[1].lstrip().startswith('Filter(')) or name in ('UpdateContext', 'RemoveIf', 'UpdateIf', 'Defaults', 'Choices', 'ParseJSON', 'JSON', 'Errors', 'User',
                                           'Office365Users.SearchUser') or (name.endswith('.Run') and name[:-4] in fluesse):
                m = k
                break
        if not m:
            return f
        name = m.group(1)
        ende = _schluss(f, m.end())
        args = _argumente(f, m.end(), ende)
        if name in NEUTRAL:
            neu = _mit(args, 'true')
        elif name in ZAHL:
            neu = _mit(args, '1')
        elif name == 'UpdateContext':
            neu = 'With({__ctx: ' + args[0] + '}, true)'
        elif name == 'Remove' and len(args) == 2 and args[1].startswith('Filter('):
            neu = f'With({{_r: {args[1]}}}, true)'   # Remove(Liste, Tabelle) kennt die Bibliothek nicht
        elif name == 'RemoveIf':
            neu = f'With({{_r: Filter({", ".join(args)})}}, true)'
        elif name == 'UpdateIf':
            neu = f'With({{_r: ForAll(Filter({args[0]}, {args[1]}), {args[2]})}}, true)'
        elif name == 'Defaults':
            neu = f'First({args[0]})'
        elif name == 'Choices':
            neu = 'Table({Value: ""})'
        elif name == 'ParseJSON':
            neu = _mit(args, 'gUntyped')
        elif name == 'JSON':
            neu = _mit(args[:1], '""')
        elif name == 'Errors':
            neu = 'gFehlerListe'
        elif name == 'User':
            neu = 'gBenutzer'
        elif name == 'Office365Users.SearchUser':
            neu = _mit(args, 'gO365Liste')
        else:  # Ablauf
            neu = _mit(args, 'gFluss_' + name[:-4])
        if name == 'Navigate' and len(args) >= 3:
            neu = 'With({__ctx: ' + args[2] + '}, ' + _mit(args[:2], 'true') + ')'
        f = f[:m.start()] + neu + f[ende + 1:]
        pos = m.start()


# Erwarteter Ergebnistyp je Eigenschaft (für die Prüfung der Eigenschaftsformeln)
ERWARTET = {
    'Visible': 'b', 'Checked': 'b', 'Default@Toggle': 'b', 'Default@CheckBox': 'b', 'SelectMultiple': 'b', 'IsSearchable': 'b', 'AutoHeight': 'b',
    'AutoStart': 'b', 'Repeat': 'b', 'Start': 'b', 'BackEnabled': 'b', 'LayoutWrap': 'b',
    'Height': 'n', 'Width': 'n', 'X': 'n', 'Y': 'n', 'Size': 'n', 'TemplateSize': 'n', 'TemplatePadding': 'n', 'WrapCount': 'n', 'Duration': 'n',
    'PaddingLeft': 'n', 'PaddingRight': 'n', 'PaddingTop': 'n', 'PaddingBottom': 'n', 'LayoutGap': 'n', 'BorderThickness': 'n', 'FillPortions': 'n',
    'LayoutMinWidth': 'n', 'LayoutMinHeight': 'n', 'MaxLength': 'n',
    'RadiusTopLeft': 'n', 'RadiusTopRight': 'n', 'RadiusBottomLeft': 'n', 'RadiusBottomRight': 'n',
    'Text': 't', 'HintText': 't', 'Tooltip': 't', 'AccessibleLabel': 't', 'InputTextPlaceholder': 't', 'Default@TextInput': 't',
    'Fill': 'c', 'Color': 'c', 'BorderColor': 'c', 'HoverFill': 'c', 'TemplateFill': 'c',
    'Items': 'tab', 'DefaultSelectedItems': 'tab', 'DefaultDate': 'd',
}
