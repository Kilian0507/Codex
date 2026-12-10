#!/usr/bin/env python3
"""
Spielt einen Power-Automate-Ablauf (definitionen/<Name>.json) gegen einen SharePoint-Nachbau ab —
nur zum Testen. Nachgebaut ist der Teil der Workflow-Sprache, den unsere Abläufe nutzen:

  Aktionen   InitializeVariable, SetVariable, AppendToArrayVariable, Compose, Select, Query,
             If, Foreach (der Reihe nach), Scope, OpenApiConnection/HttpRequest (SharePoint)
  runAfter   Succeeded / Failed / Skipped wie in Power Automate
  Ausdrücke  @ausdruck, @{…} im Text, Bedingungen als Objekt ({"equals": [...]} usw.)

Streng: unbekannte Funktionen oder Aktionstypen, Verweise auf nicht gelaufene Aktionen und
HTTP-Fehler lassen die Aktion scheitern, wie im Original.

  python3 wdl_lauf.py <definition.json> --site <URL> [--var name=wert]
Ausgabe: je Aktion mit Fehler eine Zeile, am Ende „LAUF Succeeded|Failed (n Aktionen)“.
"""
import json, sys, re, urllib.request, urllib.error, urllib.parse


class AusdruckFehler(Exception):
    pass


# ── Ausdrücke ───────────────────────────────────────────────────────────────
def zerlegen(t):
    tok, i, n = [], 0, len(t)
    while i < n:
        c = t[i]
        if c.isspace(): i += 1; continue
        if c == "'":
            j, s = i + 1, ''
            while True:
                if j >= n: raise AusdruckFehler('offenes Anführungszeichen: ' + t)
                if t[j] == "'":
                    if j + 1 < n and t[j + 1] == "'": s += "'"; j += 2; continue
                    break
                s += t[j]; j += 1
            tok.append(('s', s)); i = j + 1; continue
        if c.isdigit() or (c == '-' and i + 1 < n and t[i + 1].isdigit()):
            j = i + 1
            while j < n and (t[j].isdigit() or t[j] == '.'): j += 1
            z = t[i:j]; tok.append(('z', float(z) if '.' in z else int(z))); i = j; continue
        if c.isalpha() or c == '_' or c == '$':
            j = i
            while j < n and (t[j].isalnum() or t[j] in '_$'): j += 1
            tok.append(('n', t[i:j])); i = j; continue
        if c in '()[],.?': tok.append(('p', c)); i += 1; continue
        raise AusdruckFehler(f'unerwartetes Zeichen {c!r} in {t}')
    return tok


class Parser:
    def __init__(self, tok): self.t, self.i = tok, 0
    def sieh(self): return self.t[self.i] if self.i < len(self.t) else (None, None)
    def nimm(self, art=None, wert=None):
        a, w = self.sieh()
        if (art and a != art) or (wert is not None and w != wert): raise AusdruckFehler(f'erwartet {wert or art}, war {w}')
        self.i += 1; return w
    def ausdruck(self):
        a, w = self.sieh()
        if a == 's': self.i += 1; knoten = ('lit', w)
        elif a == 'z': self.i += 1; knoten = ('lit', w)
        elif a == 'n':
            self.i += 1
            if w in ('true', 'false', 'null') and self.sieh() != ('p', '('):
                knoten = ('lit', {'true': True, 'false': False, 'null': None}[w])
            else:
                self.nimm('p', '('); args = []
                if self.sieh() != ('p', ')'):
                    args.append(self.ausdruck())
                    while self.sieh() == ('p', ','): self.i += 1; args.append(self.ausdruck())
                self.nimm('p', ')'); knoten = ('f', w, args)
        else: raise AusdruckFehler(f'unerwartet {w}')
        while True:
            a, w = self.sieh()
            if (a, w) == ('p', '?'):
                self.i += 1; self.nimm('p', '['); k = self.ausdruck(); self.nimm('p', ']'); knoten = ('idx', knoten, k, True)
            elif (a, w) == ('p', '['):
                self.i += 1; k = self.ausdruck(); self.nimm('p', ']'); knoten = ('idx', knoten, k, False)
            elif (a, w) == ('p', '.'):
                self.i += 1; k = self.nimm('n'); knoten = ('idx', knoten, ('lit', k), False)
            else: break
        return knoten


def parse(t):
    p = Parser(zerlegen(t)); k = p.ausdruck()
    if p.i != len(p.t): raise AusdruckFehler('Rest nach Ausdruck: ' + t)
    return k


def als_text(v):
    if v is None: return ''
    if isinstance(v, bool): return 'True' if v else 'False'
    if isinstance(v, (dict, list)): return json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    return str(v)


class Lauf:
    def __init__(self, definition, site, extra_vars):
        self.d = definition['properties']['definition'] if 'properties' in definition else definition
        self.site, self.extra = site.rstrip('/'), extra_vars
        self.vars, self.ergebnis, self.status, self.schleifen = {}, {}, {}, {}
        self.aktionen_gelaufen, self.fehler, self.digest = 0, [], {}

    # Auswertung
    def wert(self, k, item=None):
        art = k[0]
        if art == 'lit': return k[1]
        if art == 'idx':
            basis, schl = self.wert(k[1], item), self.wert(k[2], item)
            if basis is None:
                if k[3]: return None
                raise AusdruckFehler(f'Zugriff [{schl}] auf null')
            if isinstance(basis, list):
                if not isinstance(schl, int): raise AusdruckFehler('Liste mit Text-Index')
                if schl >= len(basis): raise AusdruckFehler('Index außerhalb')
                return basis[schl]
            if isinstance(basis, dict):
                if schl in basis: return basis[schl]
                if k[3]: return None
                raise AusdruckFehler(f'Eigenschaft {schl} fehlt')
            raise AusdruckFehler(f'Zugriff [{schl}] auf {type(basis).__name__}')
        name, args = k[1], k[2]
        f = getattr(self, 'f_' + name, None)
        if not f: raise AusdruckFehler('unbekannte Funktion ' + name)
        return f(*[self.wert(a, item) for a in args]) if name not in ('if', 'and', 'or', 'item') else f(args, item)

    def aus(self, x, item=None):
        """Eingaben auswerten: Texte mit @, Objekte und Listen rekursiv."""
        if isinstance(x, dict): return {k: self.aus(v, item) for k, v in x.items()}
        if isinstance(x, list): return [self.aus(v, item) for v in x]
        if not isinstance(x, str): return x
        if x.startswith('@@'): return x[1:]
        if x.startswith('@') and not x.startswith('@{'):
            return self.wert(parse(x[1:]), item)
        if '@{' not in x: return x
        aus, i = '', 0
        while True:
            j = x.find('@{', i)
            if j < 0: aus += x[i:]; break
            aus += x[i:j]
            k, tiefe, q = j + 2, 1, False
            while k < len(x) and tiefe:
                if x[k] == "'": q = not q
                elif not q and x[k] == '{': tiefe += 1
                elif not q and x[k] == '}': tiefe -= 1
                k += 1
            aus += als_text(self.wert(parse(x[j + 2:k - 1]), item)); i = k
        return aus

    def bedingung(self, b, item=None):
        if isinstance(b, str): return bool(self.aus(b, item))
        (op, arg), = b.items()
        if op == 'and': return all(self.bedingung(x, item) for x in arg)
        if op == 'or': return any(self.bedingung(x, item) for x in arg)
        if op == 'not': return not self.bedingung(arg, item)
        v = [self.aus(x, item) for x in arg]
        return getattr(self, 'f_' + op)(*v)

    # Funktionen
    def f_variables(self, n):
        if n not in self.vars: raise AusdruckFehler('Variable fehlt: ' + n)
        return self.vars[n]
    def _gelaufen(self, n):
        if self.status.get(n) not in ('Succeeded', 'Failed'): raise AusdruckFehler(f"Aktion '{n}' ist nicht gelaufen")
        return self.ergebnis.get(n)
    def f_body(self, n):
        e = self._gelaufen(n); return e.get('body') if isinstance(e, dict) and 'body' in e else e
    def f_outputs(self, n): return self._gelaufen(n)
    def f_items(self, n):
        if n not in self.schleifen: raise AusdruckFehler('Schleife nicht aktiv: ' + n)
        return self.schleifen[n]
    def f_item(self, args, item):
        if item is None: raise AusdruckFehler('item() außerhalb von Select/Query')
        return item[0]
    def f_parameters(self, n): return {}
    def f_concat(self, *a): return ''.join(als_text(x) for x in a)
    def f_replace(self, s, a, b): return als_text(s).replace(als_text(a), als_text(b))
    def f_contains(self, c, x):
        if isinstance(c, (list, str)): return x in c
        if isinstance(c, dict): return x in c
        raise AusdruckFehler('contains auf ' + type(c).__name__)
    def f_empty(self, x): return x is None or len(x) == 0
    def f_equals(self, a, b): return a == b
    def f_greater(self, a, b): return a > b
    def f_less(self, a, b): return a < b
    def f_greaterOrEquals(self, a, b): return a >= b
    def f_lessOrEquals(self, a, b): return a <= b
    def f_not(self, a): return not a
    def f_and(self, args, item): return all(self.wert(a, item) for a in args)
    def f_or(self, args, item): return any(self.wert(a, item) for a in args)
    def f_if(self, args, item): return self.wert(args[1] if self.wert(args[0], item) else args[2], item)
    def f_first(self, x): return (x[0] if len(x) else None) if x is not None else None
    def f_last(self, x): return (x[-1] if len(x) else None) if x is not None else None
    def f_length(self, x):
        if x is None: raise AusdruckFehler('length(null)')
        return len(x)
    def f_string(self, x): return als_text(x)
    def f_int(self, x): return int(x)
    def f_json(self, x): return json.loads(x) if isinstance(x, str) else x
    def f_createArray(self, *a): return list(a)
    def f_coalesce(self, *a): return next((x for x in a if x is not None), None)
    def f_toLower(self, x): return als_text(x).lower()
    def f_join(self, x, s): return s.join(als_text(v) for v in x)
    def f_uriPath(self, u): return urllib.parse.urlparse(u).path or '/'

    # SharePoint-Verbindung: wie „HTTP-Anforderung an SharePoint senden“ (Digest selbst geholt)
    def sharepoint(self, p):
        site = p.get('dataset', '').rstrip('/')
        url = site + '/' + p['parameters/uri'].lstrip('/')
        url = urllib.parse.quote(url, safe=":/?&=@'(),$%*;+!~-_.")
        methode = p['parameters/method']
        kopf = dict(p.get('parameters/headers') or {})
        if methode != 'GET':
            if site not in self.digest:
                r = urllib.request.Request(site + '/_api/contextinfo', method='POST', data=b'', headers={'Accept': 'application/json;odata=nometadata'})
                self.digest[site] = json.load(urllib.request.urlopen(r))['FormDigestValue']
            kopf['X-RequestDigest'] = self.digest[site]
        daten = p.get('parameters/body')
        if daten is not None and not isinstance(daten, (bytes, str)): daten = json.dumps(daten)
        if isinstance(daten, str): daten = daten.encode('utf-8')
        r = urllib.request.Request(url, method=methode, data=daten if methode != 'GET' else None, headers=kopf)
        try:
            with urllib.request.urlopen(r) as a:
                roh = a.read(); st = a.status
        except urllib.error.HTTPError as e:
            return 'Failed', {'statusCode': e.code, 'body': e.read().decode('utf-8', 'replace')}
        try: body = json.loads(roh) if roh else None
        except ValueError: body = roh.decode('utf-8', 'replace')
        return 'Succeeded', {'statusCode': st, 'body': body}

    # Ausführung
    def aktion(self, name, a):
        self.aktionen_gelaufen += 1
        t = a['type']
        try:
            if t == 'InitializeVariable':
                v = a['inputs']['variables'][0]; self.vars[v['name']] = self.aus(v.get('value')); return 'Succeeded', None
            if t == 'SetVariable':
                self.vars[a['inputs']['name']] = self.aus(a['inputs']['value']); return 'Succeeded', None
            if t == 'AppendToArrayVariable':
                self.vars[a['inputs']['name']].append(self.aus(a['inputs']['value'])); return 'Succeeded', None
            if t == 'Compose': return 'Succeeded', self.aus(a['inputs'])
            if t == 'Select':
                von = self.aus(a['inputs']['from']); return 'Succeeded', {'body': [self.aus(a['inputs']['select'], (x,)) for x in von]}
            if t == 'Query':
                von = self.aus(a['inputs']['from']); return 'Succeeded', {'body': [x for x in von if self.aus(a['inputs']['where'], (x,))]}
            if t == 'If':
                zweig = a['actions'] if self.bedingung(a['expression']) else a.get('else', {}).get('actions', {})
                return self.ebene(zweig), None
            if t == 'Scope': return self.ebene(a['actions']), None
            if t == 'Foreach':
                st = 'Succeeded'
                for x in self.aus(a['foreach']):
                    self.schleifen[name] = x
                    if self.ebene(a['actions']) == 'Failed': st = 'Failed'
                self.schleifen.pop(name, None)
                return st, None
            if t == 'OpenApiConnection' and a['inputs']['host']['operationId'] == 'HttpRequest':
                st, erg = self.sharepoint(self.aus(a['inputs']['parameters']))
                if st == 'Failed': self.fehler.append(f'{name}: HTTP {erg["statusCode"]} {str(erg["body"])[:200]}')
                return st, erg
            raise AusdruckFehler('Aktionstyp nicht nachgebaut: ' + t)
        except AusdruckFehler as e:
            self.fehler.append(f'{name}: {e}')
            return 'Failed', None

    def ebene(self, akt):
        offen, erledigt = dict(akt), set()
        for n in akt: self.status.pop(n, None)
        while offen:
            bereit = [n for n, a in offen.items() if all(v in erledigt for v in a.get('runAfter', {}))]
            if not bereit: raise RuntimeError('runAfter-Zyklus: ' + ', '.join(offen))
            for n in bereit:
                a = offen.pop(n)
                ok = all(self.status[v] in s for v, s in a.get('runAfter', {}).items())
                if ok:
                    st, erg = self.aktion(n, a)
                    self.status[n], self.ergebnis[n] = st, erg
                else:
                    self.status[n] = 'Skipped'
                erledigt.add(n)
        # Status der Ebene: wie Power Automate nach den letzten Aktionen (ohne Nachfolger)
        nachfolger = {v for a in akt.values() for v in a.get('runAfter', {})}
        letzte = [n for n in akt if n not in nachfolger]
        return 'Failed' if any(self.status[n] == 'Failed' for n in letzte) else 'Succeeded'

    def start(self):
        for n, a in self.d['actions'].items():
            if a['type'] == 'InitializeVariable' and a['inputs']['variables'][0]['name'] in self.extra:
                a['inputs']['variables'][0]['value'] = self.extra[a['inputs']['variables'][0]['name']]
        return self.ebene(self.d['actions'])


def main():
    args = sys.argv[1:]
    datei, site, extra = args[0], None, {}
    i = 1
    while i < len(args):
        if args[i] == '--site': site = args[i + 1]; i += 2
        elif args[i] == '--var': k, v = args[i + 1].split('=', 1); extra[k] = v; i += 2
        else: raise SystemExit('unbekannt: ' + args[i])
    extra.setdefault('site', site)
    d = json.load(open(datei, encoding='utf-8'))
    l = Lauf(d, site, extra)
    st = l.start()
    for f in l.fehler: print('FEHLER', f)
    print(f'LAUF {st} ({l.aktionen_gelaufen} Aktionen)')
    for n in ('Fertig',):
        if l.status.get(n) == 'Succeeded': print('ERGEBNIS', als_text(l.ergebnis[n]))
    sys.exit(0 if st == 'Succeeded' and not l.fehler else 1)


if __name__ == '__main__':
    main()
