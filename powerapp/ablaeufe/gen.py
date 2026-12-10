#!/usr/bin/env python3
"""
Erzeugt die Power-Automate-Abläufe der LSV07-App als Importpakete (Altformat „Paket (.zip)“,
in Power Automate: Meine Flows → Importieren → Paket importieren).

  python3 gen.py [SITE-URL]      →  pakete/<Name>.zip  und  definitionen/<Name>.json

Alle Zugriffe auf SharePoint laufen über „Eine HTTP-Anforderung an SharePoint senden“ mit der
Verbindung des Dienstkontos („LSV07 Dienst“, Besitzer der Abläufe). Wer aufruft, steht im Kopf
der Anfrage (x-ms-user-email) — nie in einem Parameter, den die App frei setzen könnte.
Die Site-Adresse steht in jedem Ablauf genau einmal oben in der Variable „site“.
"""
import json, os, sys, uuid, zipfile, io, copy

HIER = os.path.dirname(os.path.abspath(__file__))
SITE = sys.argv[1] if len(sys.argv) > 1 else 'https://IHR-TENANT.sharepoint.com/sites/lsv07intern'
OEFFENTLICH = 'https://IHR-TENANT.sharepoint.com/sites/lsv07oeffentlich'
SP = '/providers/Microsoft.PowerApps/apis/shared_sharepointonline'
OUTLOOK = '/providers/Microsoft.PowerApps/apis/shared_office365'


def q(s):
    """Text für einen OData-Filter: einfache Anführungszeichen verdoppeln (als Ausdruck)."""
    return f"replace({s}, '''', '''''')"


class Ablauf:
    def __init__(self, name, beschreibung):
        self.name, self.beschreibung = name, beschreibung
        self.aktionen = {}      # Name → Aktion (oberste Ebene, der Reihe nach)
        self.trigger = None
        self.verbindungen = {'shared_sharepointonline'}

    # ── Bausteine ───────────────────────────────────────────────────
    @staticmethod
    def kette(aktionen):
        """Aktionen der Reihe nach verketten (runAfter)."""
        vorher = None
        aus = {}
        for name, a in aktionen:
            a = dict(a)
            a['runAfter'] = {vorher: ['Succeeded']} if vorher else {}
            aus[name] = a
            vorher = name
        return aus

    def setze(self, aktionen):
        self.aktionen = self.kette(aktionen)


def var(name, typ, wert):
    return {'type': 'InitializeVariable', 'inputs': {'variables': [{'name': name, 'type': typ, 'value': wert}]}}


def setvar(name, wert):
    return {'type': 'SetVariable', 'inputs': {'name': name, 'value': wert}}


def anhaengen(name, wert):
    return {'type': 'AppendToArrayVariable', 'inputs': {'name': name, 'value': wert}}


def http(methode, uri, body=None, kopf=None):
    h = {'Accept': 'application/json;odata=nometadata', 'Content-Type': 'application/json;odata=nometadata'}
    h.update(kopf or {})
    p = {'dataset': "@variables('site')", 'parameters/method': methode, 'parameters/uri': uri, 'parameters/headers': h}
    if body is not None:
        p['parameters/body'] = body
    return {'type': 'OpenApiConnection',
            'inputs': {'host': {'apiId': SP, 'connectionName': 'shared_sharepointonline', 'operationId': 'HttpRequest'},
                       'parameters': p, 'authentication': "@parameters('$authentication')"}}


def mail(an, betreff, html):
    return {'type': 'OpenApiConnection',
            'inputs': {'host': {'apiId': OUTLOOK, 'connectionName': 'shared_office365', 'operationId': 'SendEmailV2'},
                       'parameters': {'emailMessage/To': an, 'emailMessage/Subject': betreff, 'emailMessage/Body': html, 'emailMessage/Importance': 'Normal'},
                       'authentication': "@parameters('$authentication')"}}


def compose(wert):
    return {'type': 'Compose', 'inputs': wert}


def select(von, wert):
    return {'type': 'Select', 'inputs': {'from': von, 'select': wert}}


def query(von, wo):
    return {'type': 'Query', 'inputs': {'from': von, 'where': wo}}


def wenn(bedingung, dann, sonst=()):
    return {'type': 'If', 'expression': bedingung, 'actions': Ablauf.kette(dann), 'else': {'actions': Ablauf.kette(sonst)}}


def schleife(ueber, aktionen):
    return {'type': 'Foreach', 'foreach': ueber, 'actions': Ablauf.kette(aktionen), 'runtimeConfiguration': {'concurrency': {'repetitions': 1}}}


def bereich(aktionen):
    return {'type': 'Scope', 'actions': Ablauf.kette(aktionen)}


def antwort(felder):
    return {'type': 'Response', 'kind': 'PowerApp',
            'inputs': {'statusCode': 200, 'body': felder,
                       'schema': {'type': 'object', 'properties': {k: {'title': k, 'x-ms-dynamically-added': True, 'type': 'string'} for k in felder}}}}


def ausloeser_app(eingaben, datei=False):
    props, req = {}, []
    for i, n in enumerate(eingaben):
        key = 'text' if i == 0 else f'text_{i}'
        props[key] = {'title': n, 'type': 'string', 'x-ms-dynamically-added': True, 'description': n, 'x-ms-content-hint': 'TEXT'}
        req.append(key)
    if datei:
        props['file'] = {'title': 'datei', 'type': 'object', 'x-ms-dynamically-added': True, 'description': 'Datei', 'x-ms-content-hint': 'FILE',
                         'properties': {'name': {'type': 'string'}, 'contentBytes': {'type': 'string', 'format': 'byte'}}}
        req.append('file')
    return {'manual': {'type': 'Request', 'kind': 'PowerAppV2', 'inputs': {'schema': {'type': 'object', 'properties': props, 'required': req}}}}


def ausloeser_zeit(frequenz, intervall, stunde=None):
    r = {'frequency': frequenz, 'interval': intervall, 'timeZone': 'W. Europe Standard Time'}
    if stunde is not None:
        r['schedule'] = {'hours': [str(stunde)], 'minutes': [7]}
    return {'Wiederholung': {'type': 'Recurrence', 'recurrence': r}}


def ein(i):
    """Eingabe Nr. i aus dem App-Auslöser."""
    return f"triggerBody()['{'text' if i == 0 else f'text_{i}'}']"


LISTE = "_api/web/lists/getbytitle('{l}')"


def items(l, abfrage):
    return LISTE.format(l=l) + '/items?' + abfrage


# ── Wer ruft auf? Rechte und Vorstand (für alle App-Abläufe gleich) ──────────
def kopf_aufrufer():
    return [
        ('site', var('site', 'string', SITE)),
        ('mail', var('mail', 'string', "@{toLower(triggerOutputs()['headers']['x-ms-user-email'])}")),
        ('name', var('name', 'string', "@{triggerOutputs()['headers']['x-ms-user-name']}")),
        ('Rechte_holen', http('GET', items('Rechte', "$select=Title,Konto/EMail&$expand=Konto&$top=500&$filter=Konto/EMail eq '@{" + q("variables('mail')") + "}'"))),
        ('Rechte', select("@body('Rechte_holen')?['value']", "@item()?['Title']")),
        ('Vorstand_holen', http('GET', "_api/web/sitegroups/getbyname('LSV07 Vorstand')/users?$select=Email")),
        ('Vorstand_filtern', query("@body('Vorstand_holen')?['value']", "@equals(toLower(item()?['Email']), variables('mail'))")),
        ('istVorstand', compose("@greater(length(body('Vorstand_filtern')), 0)")),
    ]


def recht(*codes):
    teile = ["outputs('istVorstand')"] + [f"contains(body('Rechte'), '{c}')" for c in codes]
    return '@or(' + ', '.join(teile) + ')'


def protokoll(aktion, bereich_, zieltyp, zielid, zielname, details, erfolg='true'):
    """Eintrag ins Protokoll (Konto = Aufrufer)."""
    return [
        (f'Konto_{aktion}', http('POST', '_api/web/ensureuser', "@{json(concat('{\"logonName\":\"i:0#.f|membership|', variables('mail'), '\"}'))}")),
        (f'Eintrag_{aktion}', compose({'Title': aktion, 'KontoId': f"@body('Konto_{aktion}')?['Id']", 'KontoName': "@variables('name')", 'Bereich': bereich_,
                                       'ZielTyp': zieltyp, 'ZielID': zielid, 'ZielName': zielname, 'Details': details, 'Erfolg': f'@{erfolg}', 'Zeitpunkt': '@utcNow()'})),
        (f'Protokoll_{aktion}', http('POST', LISTE.format(l='Protokoll') + '/items', f"@{{outputs('Eintrag_{aktion}')}}")),
    ]


def gruppen_des_aufrufers():
    """Personen-ID und Mannschaften (als Trainer) des Aufrufers."""
    return [
        ('Ich_holen', http('GET', items('Personen', "$select=ID,Konto/EMail&$expand=Konto&$top=1&$filter=Konto/EMail eq '@{" + q("variables('mail')") + "}'"))),
        ('ichId', var('ichId', 'integer', "@if(empty(body('Ich_holen')?['value']), 0, first(body('Ich_holen')?['value'])?['ID'])")),
        ('Meine_Gruppen_holen', http('GET', items('PersonGruppe', "$select=GruppeId&$top=500&$filter=PersonId eq @{variables('ichId')} and Rolle eq 'Trainer'"))),
        ('meineGruppen', select("@body('Meine_Gruppen_holen')?['value']", "@item()?['GruppeId']")),
    ]


def erlaubte_personen(ids_ausdruck, alle_recht):
    """Variable „erlaubt“: Personen-IDs, die der Aufrufer sehen darf (Vorstand/alle-Recht: alle; sonst nur eigene Mannschaften)."""
    return gruppen_des_aufrufers() + [
        ('erlaubt', var('erlaubt', 'array', '@createArray()')),
        ('Personen_pruefen', schleife(f"@split({ids_ausdruck}, ',')", [
            ('Gruppen_der_Person', http('GET', items('PersonGruppe', "$select=GruppeId&$top=50&$filter=PersonId eq @{int(item())}"))),
            ('Treffer', query("@body('Gruppen_der_Person')?['value']", "@contains(body('meineGruppen'), item()?['GruppeId'])")),
            ('Wenn_erlaubt', wenn({'or': [{'equals': ["@outputs('istVorstand')", True]}, {'equals': [f"@contains(body('Rechte'), '{alle_recht}')", True]},
                                          {'greater': ["@length(body('Treffer'))", 0]}]},
                                  [('Merken', anhaengen('erlaubt', '@int(items(\'Personen_pruefen\'))'))])),
        ])),
    ]


ABLAEUFE = []


def ablauf(f):
    ABLAEUFE.append(f)
    return f


# ── 1. Meine Rechte ──────────────────────────────────────────────────────────
@ablauf
def meine_rechte():
    a = Ablauf('LSV07MeineRechte', 'Liefert der App die Rechte des angemeldeten Kontos und ob es zum Vorstand gehört.')
    a.trigger = ausloeser_app([])
    a.setze(kopf_aufrufer() + [
        ('Antwort', antwort({'vorstand': "@{if(outputs('istVorstand'), 'ja', 'nein')}", 'rechte': "@{string(body('Rechte'))}"})),
    ])
    return a


# ── 2. Protokoll ─────────────────────────────────────────────────────────────
@ablauf
def protokoll_ablauf():
    a = Ablauf('LSV07Protokoll', 'Schreibt einen Eintrag ins Protokoll (Konto = Aufrufer, nicht änderbar in der App).')
    a.trigger = ausloeser_app(['aktion', 'bereich', 'zieltyp', 'zielid', 'zielname', 'details'])
    a.setze(kopf_aufrufer()[:3] + protokoll('app', f"@{{{ein(1)}}}", f"@{{{ein(2)}}}", f"@{{{ein(3)}}}", f"@{{{ein(4)}}}", f"@{{{ein(5)}}}")[:1] + [
        ('Eintrag_app', compose({'Title': f"@{{{ein(0)}}}", 'KontoId': "@body('Konto_app')?['Id']", 'KontoName': "@variables('name')", 'Bereich': f"@{{{ein(1)}}}",
                                 'ZielTyp': f"@{{{ein(2)}}}", 'ZielID': f"@{{{ein(3)}}}", 'ZielName': f"@{{{ein(4)}}}", 'Details': f"@{{{ein(5)}}}", 'Erfolg': True, 'Zeitpunkt': '@utcNow()'})),
        ('Protokoll_app', http('POST', LISTE.format(l='Protokoll') + '/items', "@{outputs('Eintrag_app')}")),
        ('Antwort', antwort({'ok': 'ja'})),
    ])
    return a


# ── 3. Attest ────────────────────────────────────────────────────────────────
@ablauf
def attest():
    a = Ablauf('LSV07Attest', 'Attest-Ablaufdaten lesen, setzen, löschen, prüfen und Erinnerungen senden — mit Rechteprüfung und Protokoll.')
    a.trigger = ausloeser_app(['aktion', 'personid', 'datum'])
    a.verbindungen.add('shared_office365')
    aktion, pid, datum = ein(0), ein(1), ein(2)
    lesen_recht = recht('attest.read', 'attest.edit', 'schwimmen.meldung.edit', 'schwimmen.akte.read')
    hole = lambda n, p: (n, http('GET', items('Atteste', f"$select=ID,GueltigBis&$top=1&$filter=PersonId eq {p}")))
    datum_von = lambda n: f"@{{if(empty(body('{n}')?['value']), '', formatDateTime(first(body('{n}')?['value'])?['GueltigBis'], 'yyyy-MM-dd'))}}"
    liste_bauen = [
        ('liste', var('liste', 'array', '@createArray()')),
        ('Je_Person', schleife("@variables('erlaubt')", [
            hole('Attest_der_Person', '@{item()}'),
            ('Wenn_vorhanden', wenn({'greater': ["@length(body('Attest_der_Person')?['value'])", 0]},
                                    [('Aufnehmen', anhaengen('liste', "@json(concat('{\"p\":', string(items('Je_Person')), ',\"bis\":\"', formatDateTime(first(body('Attest_der_Person')?['value'])?['GueltigBis'], 'yyyy-MM-dd'), '\"}'))"))])),
        ])),
    ]
    faelle = {
        'lesen': [hole('Attest_lesen', f"@{{int({pid})}}")] + protokoll('attest_lesen', 'Personen', 'Atteste', f"@{{{pid}}}", '', '') + [('Antwort_lesen', antwort({'ok': 'ja', 'gueltigbis': datum_von('Attest_lesen'), 'fehler': '', 'liste': ''}))],
        'setzen': [hole('Attest_alt', f"@{{int({pid})}}"),
                   ('Neu_oder_aendern', wenn({'greater': ["@length(body('Attest_alt')?['value'])", 0]},
                                             [('Aendern', http('POST', LISTE.format(l='Atteste') + "/items(@{first(body('Attest_alt')?['value'])?['ID']})",
                                                               f"@{{json(concat('{{\"GueltigBis\":\"', {datum}, 'T12:00:00Z\",\"ErinnertAm\":null}}'))}}", {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'}))],
                                             [('Anlegen', http('POST', LISTE.format(l='Atteste') + '/items',
                                                               f"@{{json(concat('{{\"Title\":\"\",\"PersonId\":', {pid}, ',\"GueltigBis\":\"', {datum}, 'T12:00:00Z\"}}'))}}"))])),
                   ] + protokoll('attest_setzen', 'Personen', 'Atteste', f"@{{{pid}}}", '', f"@{{{datum}}}") +
                  [('Antwort_setzen', antwort({'ok': 'ja', 'gueltigbis': f"@{{{datum}}}", 'fehler': '', 'liste': ''}))],
        'loeschen': [hole('Attest_weg', f"@{{int({pid})}}"),
                     ('Wenn_da', wenn({'greater': ["@length(body('Attest_weg')?['value'])", 0]},
                                      [('Loeschen', http('POST', LISTE.format(l='Atteste') + "/items(@{first(body('Attest_weg')?['value'])?['ID']})", None, {'X-HTTP-Method': 'DELETE', 'IF-MATCH': '*'}))])),
                     ] + protokoll('attest_loeschen', 'Personen', 'Atteste', f"@{{{pid}}}", '', '') +
                    [('Antwort_loeschen', antwort({'ok': 'ja', 'gueltigbis': '', 'fehler': '', 'liste': ''}))],
        'liste': copy.deepcopy(liste_bauen) + protokoll('attest_liste', 'Personen', 'Atteste', '', '', "@{length(variables('erlaubt'))} Personen") +
                 [('Antwort_liste', antwort({'ok': 'ja', 'gueltigbis': '', 'fehler': '', 'liste': "@{string(variables('liste'))}"}))],
        'gueltig': [('gueltige', var('gueltige', 'array', '@createArray()')),
                    ('Je_Person_g', schleife("@variables('erlaubt')", [
                        hole('Attest_g', '@{item()}'),
                        ('Wenn_gueltig', wenn({'and': [{'greater': ["@length(body('Attest_g')?['value'])", 0]},
                                                       {'greaterOrEquals': [f"@formatDateTime(first(body('Attest_g')?['value'])?['GueltigBis'], 'yyyy-MM-dd')", f"@{datum}"]}]},
                                              [('Gueltig_merken', anhaengen('gueltige', "@items('Je_Person_g')"))])),
                    ])),
                    ('Antwort_gueltig', antwort({'ok': 'ja', 'gueltigbis': '', 'fehler': '', 'liste': "@{string(variables('gueltige'))}"}))],
        'erinnern': [('Je_Person_e', schleife("@variables('erlaubt')", [
                        hole('Attest_e', '@{item()}'),
                        ('Person_e', http('GET', items('Personen', '$select=Title,Vorname,Nachname&$filter=ID eq @{items(\'Je_Person_e\')}'))),
                        ('Kontakt_e', http('GET', items('Kontakte', "$select=Title,EMail&$orderby=Sortierung&$top=5&$filter=PersonId eq @{items('Je_Person_e')} and EMail ne null"))),
                        ('Wenn_Mail', wenn({'greater': ["@length(body('Kontakt_e')?['value'])", 0]},
                                           [('Mail_e', mail("@{first(body('Kontakt_e')?['value'])?['EMail']}", "Attest – @{first(body('Person_e')?['value'])?['Vorname']} @{first(body('Person_e')?['value'])?['Nachname']}",
                                                            "<p>Hallo @{first(body('Kontakt_e')?['value'])?['Title']},</p><p>das Schwimmattest von @{first(body('Person_e')?['value'])?['Vorname']} "
                                                            "@{first(body('Person_e')?['value'])?['Nachname']} @{if(empty(body('Attest_e')?['value']), 'liegt dem Verein nicht vor', concat('läuft am ', formatDateTime(first(body('Attest_e')?['value'])?['GueltigBis'], 'dd.MM.yyyy'), ' ab'))}.</p>"
                                                            "<p>Bitte reichen Sie rechtzeitig ein neues Attest beim Verein ein.</p><p>LSV07</p>"))])),
                    ])),
                    ] + protokoll('attest_erinnern', 'Personen', 'Atteste', '', '', "@{length(variables('erlaubt'))} Personen") +
                    [('Antwort_erinnern', antwort({'ok': 'ja', 'gueltigbis': '', 'fehler': '', 'liste': ''}))],
    }
    rechte_je = {'lesen': lesen_recht, 'liste': lesen_recht, 'gueltig': lesen_recht, 'setzen': recht('attest.edit'), 'loeschen': recht('attest.edit'),
                 'erinnern': recht('attest.mail', 'admin.attest.mail')}
    switch = {'type': 'Switch', 'expression': f"@{aktion}", 'cases': {}, 'default': {'actions': Ablauf.kette([('Antwort_unbekannt', antwort({'ok': 'nein', 'gueltigbis': '', 'fehler': 'Unbekannte Aktion.', 'liste': ''}))])}}
    for k, akt in faelle.items():
        switch['cases'][f'Fall_{k}'] = {'case': k, 'actions': Ablauf.kette([
            (f'Recht_{k}', wenn({'equals': [rechte_je[k], True]}, akt,
                                protokoll(f'abgelehnt_{k}', 'Personen', 'Atteste', f"@{{{pid}}}", '', 'ohne Recht', 'false') +
                                [(f'Antwort_nein_{k}', antwort({'ok': 'nein', 'gueltigbis': '', 'fehler': 'Dafür fehlt das Recht.', 'liste': ''}))]))])}
    a.setze(kopf_aufrufer() + erlaubte_personen(pid, 'schwimmen.mannschaft.read_all') + [('Je_Aktion', switch)])
    return a


# ── 4. Kontakte ──────────────────────────────────────────────────────────────
@ablauf
def kontakte():
    a = Ablauf('LSV07Kontakte', 'Erster Kontakt je Person für Trainer mit Akte-Recht (nur eigene Mannschaften), protokolliert.')
    a.trigger = ausloeser_app(['personid'])
    pid = ein(0)
    a.setze(kopf_aufrufer() + erlaubte_personen(pid, 'schwimmen.mannschaft.read_all') + [
        ('Darf', wenn({'equals': [recht('schwimmen.akte.read'), True]}, [
            ('liste', var('liste', 'array', '@createArray()')),
            ('Je_Person', schleife("@variables('erlaubt')", [
                ('Kontakt', http('GET', items('Kontakte', "$select=Title,Telefon,EMail&$orderby=Sortierung&$top=1&$filter=PersonId eq @{items('Je_Person')}"))),
                ('Wenn_da', wenn({'greater': ["@length(body('Kontakt')?['value'])", 0]}, [
                    ('Aufnehmen', anhaengen('liste', "@json(concat('{\"p\":', string(items('Je_Person')), ',\"name\":', string(json(concat('\"', replace(coalesce(first(body('Kontakt')?['value'])?['Title'], ''), '\"', ''), '\"'))), "
                                                     "',\"telefon\":\"', replace(coalesce(first(body('Kontakt')?['value'])?['Telefon'], ''), '\"', ''), '\",\"email\":\"', replace(coalesce(first(body('Kontakt')?['value'])?['EMail'], ''), '\"', ''), '\"}'))")),
                ])),
            ])),
        ] + protokoll('kontakte_lesen', 'Personen', 'Kontakte', '', '', "@{length(variables('erlaubt'))} Personen") + [
            ('Antwort_ja', antwort({'ok': 'ja', 'fehler': '', 'kontakte': "@{string(variables('liste'))}"})),
        ], protokoll('kontakte_abgelehnt', 'Personen', 'Kontakte', '', '', 'ohne Recht', 'false') + [
            ('Antwort_nein', antwort({'ok': 'nein', 'fehler': 'Dafür fehlt das Recht.', 'kontakte': '[]'})),
        ])),
    ])
    return a


# ── 5. Datei hochladen ───────────────────────────────────────────────────────
@ablauf
def datei_hochladen():
    a = Ablauf('LSV07DateiHochladen', 'Legt eine Datei aus der App in die passende Bibliothek (oder als Anhang/Bild) — mit Rechteprüfung.')
    a.trigger = ausloeser_app(['ziel', 'verweis', 'typ'], datei=True)
    ziel, verweis, typ = ein(0), ein(1), ein(2)
    datei_name = "@{replace(replace(replace(triggerBody()?['file']?['name'], '/', '_'), '\\\\', '_'), '#', '_')}"
    inhalt = "@base64ToBinary(triggerBody()?['file']?['contentBytes'])"
    hoch = lambda bib, felder: [
        (f'Name_{bib}', compose(f"@{{concat(formatDateTime(utcNow(), 'yyyyMMdd-HHmmss'), '-', {datei_name[2:-1]})}}")),
        (f'Hochladen_{bib}', http('POST', f"_api/web/getfolderbyserverrelativeurl('{bib}')/files/add(url='@{{outputs('Name_{bib}')}}',overwrite=false)?$expand=ListItemAllFields", inhalt)),
        (f'Felder_{bib}', http('POST', LISTE.format(l=bib) + f"/items(@{{body('Hochladen_{bib}')?['ListItemAllFields']?['ID']}})", felder, {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'})),
    ]
    faelle = {
        'WettkampfDokumente': (recht('schwimmen.wettkampf.update', 'schwimmen.wettkampf.create'),
                               hoch('WettkampfDokumente', f"@{{json(concat('{{\"WettkampfId\":', {verweis}, ',\"TypId\":null,\"Typ\":\"', {typ}, '\"}}'))}}")),
        'SchwimmerDokumente': (recht('schwimmen.datei.upload'), hoch('SchwimmerDokumente', f"@{{json(concat('{{\"PersonId\":', {verweis}, ',\"Art\":\"', replace({typ}, '\"', ''), '\"}}'))}}")),
        'TPDateien': (recht('schwimmen.trainingsplan.read'), hoch('TPDateien', f"@{{json(concat('{{\"PlanId\":', {verweis}, '}}'))}}")),
        'Tickets': ('@true', [('Anhang', http('POST', LISTE.format(l='Tickets') + f"/items(@{{int({verweis})}})/AttachmentFiles/add(FileName='{datei_name[2:-1]}')", inhalt))]),
        'Abzeichen': (recht('schwimmen.abzeichen.verwalten'), [
            ('Liste_Abzeichen', http('GET', LISTE.format(l='Abzeichen') + '?$select=Id')),
            ('Bildname', compose(f"@{{concat(guid(), '-', {datei_name[2:-1]})}}")),
            ('Bild_ablegen', http('POST', "_api/web/getfolderbyserverrelativeurl('SiteAssets')/files/add(url='@{outputs('Bildname')}',overwrite=true)", inhalt)),
            ('Bild_setzen', http('POST', LISTE.format(l='Abzeichen') + f"/items(@{{int({verweis})}})",
                                 "@{json(concat('{\"Bild\":', string(string(json(concat('{\"serverRelativeUrl\":\"', body('Bild_ablegen')?['ServerRelativeUrl'], '\",\"fileName\":\"', outputs('Bildname'), '\"}')))), '}'))}",
                                 {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'})),
        ]),
    }
    switch = {'type': 'Switch', 'expression': f"@{ziel}", 'cases': {}, 'default': {'actions': Ablauf.kette([('Antwort_unbekannt', antwort({'ok': 'nein', 'fehler': 'Unbekanntes Ziel.', 'id': ''}))])}}
    for k, (bed, akt) in faelle.items():
        switch['cases'][f'Fall_{k}'] = {'case': k, 'actions': Ablauf.kette([
            (f'Recht_{k}', wenn({'equals': [bed, True]}, akt + protokoll(f'datei_{k}', 'Dateien', k, f"@{{{verweis}}}", datei_name, '') + [(f'Antwort_{k}', antwort({'ok': 'ja', 'fehler': '', 'id': ''}))],
                                [(f'Antwort_nein_{k}', antwort({'ok': 'nein', 'fehler': 'Dafür fehlt das Recht.', 'id': ''}))]))])}
    a.setze(kopf_aufrufer() + [
        ('Groesse', wenn({'greater': ["@length(string(triggerBody()?['file']?['contentBytes']))", 28000000]},
                         [('Zu_gross', antwort({'ok': 'nein', 'fehler': 'Die Datei ist zu groß (höchstens 20 MB).', 'id': ''})), ('Ende', {'type': 'Terminate', 'inputs': {'runStatus': 'Succeeded'}})])),
        ('Je_Ziel', switch),
    ])
    return a


# ── 6. Attest-Erinnerung (täglich) ───────────────────────────────────────────
@ablauf
def attest_erinnerung():
    a = Ablauf('LSV07AttestErinnerung', 'Täglich: Atteste, die in N Tagen ablaufen (Konfiguration attest_tage), an Kontakt 1 und die Trainer melden.')
    a.trigger = ausloeser_zeit('Day', 1, 8)
    a.verbindungen.add('shared_office365')
    a.setze([
        ('site', var('site', 'string', SITE)),
        ('Tage_holen', http('GET', items('Konfiguration', "$select=Wert&$top=1&$filter=Title eq 'attest_tage'"))),
        ('tage', var('tage', 'integer', "@if(empty(body('Tage_holen')?['value']), 21, int(first(body('Tage_holen')?['value'])?['Wert']))")),
        ('Stichtag', compose("@formatDateTime(addDays(utcNow(), variables('tage')), 'yyyy-MM-dd')")),
        ('Faellige', http('GET', items('Atteste', "$select=ID,PersonId,GueltigBis,ErinnertAm&$top=500&$filter=GueltigBis ge '@{outputs('Stichtag')}T00:00:00Z' and GueltigBis lt '@{formatDateTime(addDays(utcNow(), add(variables('tage'), 1)), 'yyyy-MM-dd')}T00:00:00Z'"))),
        ('Je_Attest', schleife("@body('Faellige')?['value']", [
            ('Person', http('GET', items('Personen', "$select=Vorname,Nachname,Aktiv&$filter=ID eq @{items('Je_Attest')?['PersonId']}"))),
            ('Kontakt', http('GET', items('Kontakte', "$select=Title,EMail&$orderby=Sortierung&$top=1&$filter=PersonId eq @{items('Je_Attest')?['PersonId']} and EMail ne null"))),
            ('Wenn_Kontakt', wenn({'greater': ["@length(body('Kontakt')?['value'])", 0]}, [
                ('Mail_Kontakt', mail("@{first(body('Kontakt')?['value'])?['EMail']}", "Attest läuft bald ab – @{first(body('Person')?['value'])?['Vorname']} @{first(body('Person')?['value'])?['Nachname']}",
                                      "<p>Hallo @{first(body('Kontakt')?['value'])?['Title']},</p><p>das Schwimmattest von @{first(body('Person')?['value'])?['Vorname']} @{first(body('Person')?['value'])?['Nachname']} "
                                      "läuft am @{formatDateTime(items('Je_Attest')?['GueltigBis'], 'dd.MM.yyyy')} ab (in @{variables('tage')} Tagen).</p><p>Bitte reichen Sie rechtzeitig ein neues Attest beim Verein ein.</p><p>LSV07</p>")),
            ])),
            ('Gruppen', http('GET', items('PersonGruppe', "$select=GruppeId&$filter=PersonId eq @{items('Je_Attest')?['PersonId']} and Rolle eq 'Sportler'"))),
            ('Je_Gruppe', schleife("@body('Gruppen')?['value']", [
                ('Trainer', http('GET', items('PersonGruppe', "$select=PersonId&$filter=GruppeId eq @{items('Je_Gruppe')?['GruppeId']} and Rolle eq 'Trainer'"))),
                ('Je_Trainer', schleife("@body('Trainer')?['value']", [
                    ('Trainerkonto', http('GET', items('Personen', "$select=Konto/EMail&$expand=Konto&$filter=ID eq @{items('Je_Trainer')?['PersonId']}"))),
                    ('Wenn_Konto', wenn({'not': {'equals': ["@coalesce(first(body('Trainerkonto')?['value'])?['Konto']?['EMail'], '')", '']}}, [
                        ('Mail_Trainer', mail("@{first(body('Trainerkonto')?['value'])?['Konto']?['EMail']}", "Attest läuft bald ab – @{first(body('Person')?['value'])?['Vorname']} @{first(body('Person')?['value'])?['Nachname']}",
                                              "<p>Hallo,</p><p>das Schwimmattest von @{first(body('Person')?['value'])?['Vorname']} @{first(body('Person')?['value'])?['Nachname']} läuft am "
                                              "@{formatDateTime(items('Je_Attest')?['GueltigBis'], 'dd.MM.yyyy')} ab. Bitte Eltern/Kontakt informieren.</p><p>Automatische Benachrichtigung.</p>")),
                    ])),
                ])),
            ])),
            ('Vermerken', http('POST', LISTE.format(l='Atteste') + "/items(@{items('Je_Attest')?['ID']})", "@{json(concat('{\"ErinnertAm\":\"', utcNow(), '\"}'))}", {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'})),
        ])),
    ])
    return a


# ── 7. Anwesenheits-Mahnung (täglich) ────────────────────────────────────────
@ablauf
def anwesenheit_mahnung():
    a = Ablauf('LSV07AnwesenheitMahnung', 'Täglich: Trainings von gestern ohne Anwesenheit und ohne Ausfall — Trainer der Mannschaft per Mail erinnern.')
    a.trigger = ausloeser_zeit('Day', 1, 10)
    a.verbindungen.add('shared_office365')
    gestern = "formatDateTime(addDays(convertFromUtc(utcNow(), 'W. Europe Standard Time'), -1), 'yyyy-MM-dd')"
    a.setze([
        ('site', var('site', 'string', SITE)),
        ('Wochentag', compose(f"@{{if(equals(dayOfWeek({gestern}), 0), 7, dayOfWeek({gestern}))}}")),
        ('Saison', http('GET', items('Saisons', f"$select=ID&$top=1&$filter=Start le '@{{{gestern}}}T23:59:59Z' and (Ende ge '@{{{gestern}}}T00:00:00Z' or Ende eq null)"))),
        ('Zeiten', http('GET', items('Trainingszeiten', "$select=ID,GruppeId,Von,Bis,Gruppe/Title&$expand=Gruppe&$top=500&$filter=Wochentag eq @{outputs('Wochentag')} and SaisonId eq @{first(body('Saison')?['value'])?['ID']}"))),
        ('Je_Zeit', schleife("@body('Zeiten')?['value']", [
            ('Erfasst', http('GET', items('Anwesenheit', f"$select=ID&$top=1&$filter=TrainingszeitId eq @{{items('Je_Zeit')?['ID']}} and Datum ge '@{{{gestern}}}T00:00:00Z' and Datum le '@{{{gestern}}}T23:59:59Z'"))),
            ('Ausfall', http('GET', items('Trainingsausfall', f"$select=ID&$top=1&$filter=TrainingszeitId eq @{{items('Je_Zeit')?['ID']}} and Datum ge '@{{{gestern}}}T00:00:00Z' and Datum le '@{{{gestern}}}T23:59:59Z'"))),
            ('Wenn_fehlt', wenn({'and': [{'equals': ["@length(body('Erfasst')?['value'])", 0]}, {'equals': ["@length(body('Ausfall')?['value'])", 0]}]}, [
                ('Trainer', http('GET', items('PersonGruppe', "$select=PersonId&$filter=GruppeId eq @{items('Je_Zeit')?['GruppeId']} and Rolle eq 'Trainer'"))),
                ('Je_Trainer', schleife("@body('Trainer')?['value']", [
                    ('Konto', http('GET', items('Personen', "$select=Vorname,Aktiv,Konto/EMail&$expand=Konto&$filter=ID eq @{items('Je_Trainer')?['PersonId']}"))),
                    ('Wenn_Konto', wenn({'not': {'equals': ["@coalesce(first(body('Konto')?['value'])?['Konto']?['EMail'], '')", '']}}, [
                        ('Mail', mail("@{first(body('Konto')?['value'])?['Konto']?['EMail']}", "[LSV07] Anwesenheit fehlt – @{items('Je_Zeit')?['Gruppe']?['Title']}",
                                      f"<p>Hallo @{{first(body('Konto')?['value'])?['Vorname']}},</p><p>die Anwesenheit für das Training am @{{formatDateTime({gestern}, 'dd.MM.yyyy')}} "
                                      "(@{items('Je_Zeit')?['Von']}–@{items('Je_Zeit')?['Bis']}, @{items('Je_Zeit')?['Gruppe']?['Title']}) wurde bisher nicht eingetragen.</p>"
                                      "<p>Bitte in der App nachtragen oder das Training als ausgefallen markieren.</p><p>Automatische Erinnerung.</p>")),
                    ])),
                ])),
            ])),
        ])),
    ])
    return a


# ── 8. Wettkampf-Mails (täglich) ─────────────────────────────────────────────
@ablauf
def wettkampf_mails():
    a = Ablauf('LSV07WettkampfMails', 'Täglich: „Bitte freigeben“ (sobald die Ausschreibung da ist), Erinnerung Meldeergebnis (3 Tage vorher) und Protokoll (1 Tag danach).')
    a.trigger = ausloeser_zeit('Day', 1, 7)
    a.verbindungen.add('shared_office365')
    heute = "formatDateTime(convertFromUtc(utcNow(), 'W. Europe Standard Time'), 'yyyy-MM-dd')"
    empf = lambda feld: [
        (f'Empf_{feld}', http('GET', items('WettkampfMailEmpfaenger', f"$select=Title&$top=100&$filter={feld} eq 1"))),
        (f'Adressen_{feld}', select(f"@body('Empf_{feld}')?['value']", "@item()?['Title']")),
    ]
    a.setze([
        ('site', var('site', 'string', SITE)),
    ] + empf('Freigabeanfrage') + empf('ErinnerungMeldeergebnis') + empf('ErinnerungProtokoll') + [
        # Konten mit dem Freigabe-Recht
        ('Freigeber', http('GET', items('Rechte', "$select=Konto/EMail&$expand=Konto&$top=500&$filter=Title eq 'schwimmen.wettkampf.approve'"))),
        ('Freigeber_Mails', select("@body('Freigeber')?['value']", "@item()?['Konto']?['EMail']")),
        ('Anfrage_an', compose("@union(body('Freigeber_Mails'), body('Adressen_Freigabeanfrage'))")),
        ('Offen', http('GET', items('Wettkaempfe', "$select=ID,Title,Ort,Von,Bis,OhneAusschreibung&$top=200&$filter=Freigegeben eq 0 and MailFreigabe eq 0"))),
        ('Je_Offen', schleife("@body('Offen')?['value']", [
            ('Ausschreibung', http('GET', items('WettkampfDokumente', "$select=ID&$top=1&$filter=WettkampfId eq @{items('Je_Offen')?['ID']} and Typ eq 'ausschreibung'"))),
            ('Wenn_bereit', wenn({'and': [{'or': [{'equals': ["@items('Je_Offen')?['OhneAusschreibung']", True]}, {'greater': ["@length(body('Ausschreibung')?['value'])", 0]}]},
                                         {'greater': ["@length(outputs('Anfrage_an'))", 0]}]}, [
                ('Mail_Anfrage', mail("@{join(outputs('Anfrage_an'), ';')}", "Bitte freigeben: @{items('Je_Offen')?['Title']}",
                                      "<p>Hallo,</p><p>der Wettkampf „@{items('Je_Offen')?['Title']}“ (@{items('Je_Offen')?['Ort']}, @{formatDateTime(items('Je_Offen')?['Von'], 'dd.MM.yyyy')}) "
                                      "kann freigegeben werden. Bitte in der App unter Wettkämpfe prüfen und freigeben.</p><p>Automatische Benachrichtigung.</p>")),
                ('Vermerk_Anfrage', http('POST', LISTE.format(l='Wettkaempfe') + "/items(@{items('Je_Offen')?['ID']})", '{"MailFreigabe": true}', {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'})),
            ])),
        ])),
        ('Bald', http('GET', items('Wettkaempfe', f"$select=ID,Title,Ort,Von&$top=50&$filter=MailMeldeergebnis eq 0 and Von ge '@{{formatDateTime(addDays({heute}, 3), 'yyyy-MM-dd')}}T00:00:00Z' and Von le '@{{formatDateTime(addDays({heute}, 3), 'yyyy-MM-dd')}}T23:59:59Z'"))),
        ('Je_Bald', schleife("@body('Bald')?['value']", [
            ('Wenn_Empf_M', wenn({'greater': ["@length(body('Adressen_ErinnerungMeldeergebnis'))", 0]}, [
                ('Mail_Melde', mail("@{join(body('Adressen_ErinnerungMeldeergebnis'), ';')}", "Erinnerung: Meldeergebnis hochladen – @{items('Je_Bald')?['Title']}",
                                    "<p>Hallo,</p><p>der Wettkampf „@{items('Je_Bald')?['Title']}“ (@{items('Je_Bald')?['Ort']}) beginnt in 3 Tagen. Bitte das Meldeergebnis in der App hochladen, sobald es vorliegt.</p>")),
                ('Vermerk_Melde', http('POST', LISTE.format(l='Wettkaempfe') + "/items(@{items('Je_Bald')?['ID']})", '{"MailMeldeergebnis": true}', {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'})),
            ])),
        ])),
        ('Vorbei', http('GET', items('Wettkaempfe', f"$select=ID,Title,Ort&$top=50&$filter=MailProtokoll eq 0 and Bis ge '@{{formatDateTime(addDays({heute}, -1), 'yyyy-MM-dd')}}T00:00:00Z' and Bis le '@{{formatDateTime(addDays({heute}, -1), 'yyyy-MM-dd')}}T23:59:59Z'"))),
        ('Je_Vorbei', schleife("@body('Vorbei')?['value']", [
            ('Wenn_Empf_P', wenn({'greater': ["@length(body('Adressen_ErinnerungProtokoll'))", 0]}, [
                ('Mail_Prot', mail("@{join(body('Adressen_ErinnerungProtokoll'), ';')}", "Erinnerung: Protokoll hochladen – @{items('Je_Vorbei')?['Title']}",
                                   "<p>Hallo,</p><p>der Wettkampf „@{items('Je_Vorbei')?['Title']}“ (@{items('Je_Vorbei')?['Ort']}) ist beendet. Bitte das Protokoll in der App hochladen.</p>")),
                ('Vermerk_Prot', http('POST', LISTE.format(l='Wettkaempfe') + "/items(@{items('Je_Vorbei')?['ID']})", '{"MailProtokoll": true}', {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'})),
            ])),
        ])),
    ])
    return a


# ── 9. Wettkämpfe veröffentlichen (stündlich) ────────────────────────────────
@ablauf
def veroeffentlichen():
    a = Ablauf('LSV07WettkampfVeroeffentlichen', 'Stündlich: freigegebene Wettkämpfe (ohne Personendaten) samt Links und Dokumenten auf die öffentliche Site „LSV07 Öffentlich“ spiegeln.')
    a.trigger = ausloeser_zeit('Hour', 1)
    oeff = lambda m, uri, body=None, kopf=None: (lambda x: (x['inputs']['parameters'].__setitem__('dataset', "@variables('oeffentlich')"), x)[1])(http(m, uri, body, kopf))
    a.setze([
        ('site', var('site', 'string', SITE)),
        ('oeffentlich', var('oeffentlich', 'string', OEFFENTLICH)),
        ('Freigegeben', http('GET', items('Wettkaempfe', "$select=ID,Title,Ort,Von,Bis,Meldeschluss,Modified,Gruppen/Title&$expand=Gruppen&$top=500&$filter=Freigegeben eq 1 and Bis ge '@{formatDateTime(addDays(utcNow(), -400), 'yyyy-MM-dd')}T00:00:00Z'"))),
        ('Ids', select("@body('Freigegeben')?['value']", "@string(item()?['ID'])")),
        ('Vorhanden', oeff('GET', items('Wettkaempfe', '$select=ID,QuelleID&$top=1000'))),
        # Nicht mehr freigegebene entfernen
        ('Je_Alt', schleife("@body('Vorhanden')?['value']", [
            ('Wenn_weg', wenn({'not': {'contains': ["@body('Ids')", "@items('Je_Alt')?['QuelleID']"]}}, [
                ('Loeschen', oeff('POST', LISTE.format(l='Wettkaempfe') + "/items(@{items('Je_Alt')?['ID']})", None, {'X-HTTP-Method': 'DELETE', 'IF-MATCH': '*'})),
            ])),
        ])),
        ('Je_Wk', schleife("@body('Freigegeben')?['value']", [
            ('Links', http('GET', items('WettkampfLinks', "$select=Title,Adresse&$orderby=Sortierung&$filter=WettkampfId eq @{items('Je_Wk')?['ID']}"))),
            ('Doks', http('GET', items('WettkampfDokumente', "$select=Typ,FileLeafRef,FileRef&$filter=WettkampfId eq @{items('Je_Wk')?['ID']}"))),
            ('Mannschaften', select("@items('Je_Wk')?['Gruppen']", "@item()?['Title']")),
            ('Daten', compose({'Title': "@{items('Je_Wk')?['Title']}", 'QuelleID': "@{string(items('Je_Wk')?['ID'])}", 'Ort': "@{items('Je_Wk')?['Ort']}",
                               'Von': "@{items('Je_Wk')?['Von']}", 'Bis': "@{items('Je_Wk')?['Bis']}", 'Meldeschluss': "@{items('Je_Wk')?['Meldeschluss']}",
                               'Mannschaften': "@{join(body('Mannschaften'), ', ')}",
                               'Links': "@{string(body('Links')?['value'])}",
                               'Dokumente': "@{string(body('Doks')?['value'])}"})),
            ('Da', oeff('GET', items('Wettkaempfe', "$select=ID&$top=1&$filter=QuelleID eq '@{items('Je_Wk')?['ID']}'"))),
            ('Neu_oder_aendern', wenn({'greater': ["@length(body('Da')?['value'])", 0]},
                                      [('Aendern', oeff('POST', LISTE.format(l='Wettkaempfe') + "/items(@{first(body('Da')?['value'])?['ID']})", "@{outputs('Daten')}", {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'}))],
                                      [('Anlegen', oeff('POST', LISTE.format(l='Wettkaempfe') + '/items', "@{outputs('Daten')}"))])),
            # Dokumente kopieren (gleicher Mandant: Datei lesen und auf der öffentlichen Site ablegen)
            ('Je_Dok', schleife("@body('Doks')?['value']", [
                ('Dateiinhalt', http('GET', "_api/web/GetFileByServerRelativeUrl('@{items('Je_Dok')?['FileRef']}')/$value")),
                ('Ablegen', oeff('POST', "_api/web/lists/getbytitle('Dokumente')/RootFolder/Files/add(url='wk@{items('Je_Wk')?['ID']}-@{items('Je_Dok')?['FileLeafRef']}',overwrite=true)", "@body('Dateiinhalt')")),
            ])),
        ])),
    ])
    return a


# ── 10. Einrichten (statt Browser-Konsole) ───────────────────────────────────
# Legt auf LSV07 Intern dasselbe an wie „1. Einrichten“ im Browser-Skript: Gruppen, alle Listen mit
# Spalten und Indizes, Rechte je Liste, „nur eigene Einträge“. Wiederholbar: Vorhandenes bleibt.
# Spalten-XML wie schemaXml() in einrichten/lsv07-einrichten.src.js; Verweise bekommen die
# Listen-ID erst beim Lauf (Platzhalter __ZIEL__).
def _xml_esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def spalten_xml(s):
    o, n = s.get('opt') or {}, s['intern']
    a = f'DisplayName="{n}" Name="{n}" StaticName="{n}"' + (' Required="TRUE"' if o.get('pflicht') else '')
    t = s['typ']
    if t == 'text': return f'<Field Type="Text" {a} MaxLength="255"/>'
    if t == 'note': return f'<Field Type="Note" {a} NumLines="6" RichText="FALSE" UnlimitedLengthInDocumentLibrary="TRUE"' + (' AppendOnly="TRUE"' if o.get('anhaengen') else '') + '/>'
    if t == 'zahl': return f'<Field Type="Number" {a}/>'
    if t == 'waehrung': return f'<Field Type="Currency" {a} LCID="1031" Decimals="2"/>'
    if t == 'janein': return f'<Field Type="Boolean" {a}><Default>0</Default></Field>'
    if t == 'datum': return f'<Field Type="DateTime" {a} Format="DateOnly"/>'
    if t == 'zeitpunkt': return f'<Field Type="DateTime" {a} Format="DateTime"/>'
    if t == 'wahl':
        return f'<Field Type="{"MultiChoice" if o.get("mehrfach") else "Choice"}" {a} Format="Dropdown"><CHOICES>' + ''.join(f'<CHOICE>{_xml_esc(w)}</CHOICE>' for w in o['werte']) + '</CHOICES></Field>'
    if t == 'lookup':
        return f'<Field Type="{"LookupMulti" if o.get("mehrfach") else "Lookup"}" {a} List="{{__ZIEL__}}" ShowField="Title"' + (' Mult="TRUE"' if o.get('mehrfach') else '') + '/>'
    if t == 'person': return f'<Field Type="User" {a} UserSelectionMode="PeopleOnly" UserSelectionScope="0"/>'
    if t == 'url': return f'<Field Type="URL" {a} Format="Hyperlink"/>'
    if t == 'bild': return f'<Field Type="Thumbnail" {a}/>'
    raise ValueError('Unbekannter Spaltentyp ' + t)


def einrichten_daten():
    schema = json.load(open(os.path.join(HIER, '..', 'schema', 'listen.json'), encoding='utf-8'))
    pfad = {l['name']: ('/' if l['bibliothek'] else '/Lists/') + l['name'] for l in schema['listen']}
    aus = []
    for l in schema['listen']:
        einst = {'Description': l['titel'] + ' — ' + l['zweck'], 'EnableVersioning': True, 'MajorVersionLimit': 50}
        if not l['bibliothek']: einst['EnableAttachments'] = l['name'] == 'Tickets'
        if l['rechte'] == 'eigene': einst['ReadSecurity'] = 2; einst['WriteSecurity'] = 2
        aus.append({
            'name': l['name'], 'pfad': pfad[l['name']], 'bib': l['bibliothek'], 'rechte': l['rechte'],
            'neu': {'Title': l['name'], 'BaseTemplate': 101 if l['bibliothek'] else 100, 'Description': l['zweck'], 'AllowContentTypes': True, 'ContentTypesEnabled': False},
            'einst': einst,
            'felder': [{'n': s['intern'], 'x': spalten_xml(s), 'z': pfad[s['opt']['liste']] if s['typ'] == 'lookup' else ''} for s in l['spalten']],
            'idx': l['indizes'],
        })
    assert '@' not in json.dumps(aus, ensure_ascii=False), 'Schema enthält @ — würde als Ausdruck gelesen'
    return aus


OEFF_LISTE = {'name': 'Wettkaempfe', 'titel': 'Wettkämpfe (öffentlich)', 'zweck': 'Freigegebene Wettkämpfe für die Website — ohne Personendaten.',
              'spalten': [('QuelleID', 'text'), ('Ort', 'text'), ('Von', 'datum'), ('Bis', 'datum'), ('Meldeschluss', 'zeitpunkt'),
                          ('Mannschaften', 'note'), ('Links', 'note'), ('Dokumente', 'note')], 'indizes': ['QuelleID']}


@ablauf
def einrichten():
    a = Ablauf('LSV07Einrichten', 'Einmal von Hand starten: legt auf LSV07 Intern Gruppen, alle Listen mit Spalten und Indizes und die Rechte an (wie „1. Einrichten“ im Browser-Skript). Wiederholbar.')
    a.trigger = {'manual': {'type': 'Request', 'kind': 'Button', 'inputs': {'schema': {'type': 'object', 'properties': {}, 'required': []}}}}
    L = "items('Je_Liste')"
    gl = lambda p, rest='', abfrage='': "_api/web/GetList(@u)" + rest + "?@u='@{variables('webRel')}" + p + "'" + ('&' + abfrage if abfrage else '')
    merge = {'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*'}

    def oeff(m, uri, body=None, kopf=None):
        x = http(m, uri, body, kopf); x['inputs']['parameters']['dataset'] = "@variables('oeffentlich')"; return x
    ogl = lambda rest='', abfrage='': "_api/web/GetList(@u)" + rest + "?@u='@{variables('oeffRel')}/Lists/Wettkaempfe'" + ('&' + abfrage if abfrage else '')

    def gruppe(kurz, titel, beschr):
        return [
            (f'{kurz}_suchen', http('GET', f"_api/web/sitegroups?$select=Id,Title&$filter=Title eq '{titel}'")),
            (f'{kurz}_fehlt', wenn({'equals': [f"@length(body('{kurz}_suchen')?['value'])", 0]},
                                   [(f'{kurz}_anlegen', http('POST', '_api/web/sitegroups', json.dumps({'Title': titel, 'Description': beschr}, ensure_ascii=False)))])),
            (f'{kurz}_holen', http('GET', f"_api/web/sitegroups?$select=Id,Title&$filter=Title eq '{titel}'")),
        ]

    a.setze([
        ('site', var('site', 'string', SITE)),
        ('webRel', var('webRel', 'string', "@{uriPath(variables('site'))}")),
        ('oeffentlich', var('oeffentlich', 'string', OEFFENTLICH)),
        ('oeffRel', var('oeffRel', 'string', "@{uriPath(variables('oeffentlich'))}")),
        ('Schema', compose(einrichten_daten())),
        *gruppe('Vorstand', 'LSV07 Vorstand', 'Vorstand: sieht und bearbeitet alles, auch Vertrauliches.'),
        *gruppe('Trainer', 'LSV07 Trainer', 'Trainerinnen und Trainer: Zugriff über die Power App.'),
        ('Besitzer', http('GET', '_api/web/associatedownergroup?$select=Id')),
        ('Rolle_lesen', http('GET', '_api/web/roledefinitions/getbytype(2)?$select=Id')),
        ('Rolle_beitragen', http('GET', '_api/web/roledefinitions/getbytype(3)?$select=Id')),
        ('Rolle_voll', http('GET', '_api/web/roledefinitions/getbytype(5)?$select=Id')),
        ('Ids', compose({'vorstand': "@first(body('Vorstand_holen')?['value'])?['Id']", 'trainer': "@first(body('Trainer_holen')?['value'])?['Id']",
                         'besitzer': "@body('Besitzer')?['Id']", 'lesen': "@body('Rolle_lesen')?['Id']",
                         'beitragen': "@body('Rolle_beitragen')?['Id']", 'voll': "@body('Rolle_voll')?['Id']"})),
        ('Alle_Listen', http('GET', '_api/web/lists?$select=Id,Title&$top=5000')),
        ('Je_Liste', schleife("@outputs('Schema')", [
            ('Liste_da', query("@body('Alle_Listen')?['value']", f"@equals(item()?['Title'], {L}?['name'])")),
            ('Liste_fehlt', wenn({'equals': ["@length(body('Liste_da'))", 0]},
                                 [('Liste_anlegen', http('POST', '_api/web/lists', f"@{{{L}?['neu']}}"))])),
            ('Liste_einstellen', http('POST', gl(f"@{{{L}?['pfad']}}"), f"@{{{L}?['einst']}}", merge)),
            ('Titel_frei', wenn({'equals': [f"@{L}?['bib']", False]},
                                [('Titel_nicht_pflicht', http('POST', gl(f"@{{{L}?['pfad']}}", "/fields/getbyinternalnameortitle('Title')"), '{"Required": false}', merge))])),
            ('Felder', http('GET', gl(f"@{{{L}?['pfad']}}", '/fields', '$select=InternalName&$top=500'))),
            ('Feldnamen', select("@body('Felder')?['value']", "@item()?['InternalName']")),
            ('Je_Feld', schleife(f"@{L}?['felder']", [
                ('Feld_fehlt', wenn({'not': {'contains': ["@body('Feldnamen')", "@items('Je_Feld')?['n']"]}}, [
                    ('Verweis', wenn({'equals': ["@items('Je_Feld')?['z']", '']},
                                     [('Feld_Rumpf', compose({'parameters': {'SchemaXml': "@items('Je_Feld')?['x']", 'Options': 24}})),
                                      ('Feld_anlegen', http('POST', gl(f"@{{{L}?['pfad']}}", '/fields/CreateFieldAsXml'), "@{outputs('Feld_Rumpf')}"))],
                                     [('Zielliste', http('GET', "_api/web/GetList(@u)?@u='@{variables('webRel')}@{items('Je_Feld')?['z']}'&$select=Id")),
                                      ('Verweis_Rumpf', compose({'parameters': {'SchemaXml': "@replace(items('Je_Feld')?['x'], '__ZIEL__', body('Zielliste')?['Id'])", 'Options': 24}})),
                                      ('Verweis_anlegen', http('POST', gl(f"@{{{L}?['pfad']}}", '/fields/CreateFieldAsXml'), "@{outputs('Verweis_Rumpf')}"))])),
                ])),
            ])),
            ('Je_Index', schleife(f"@{L}?['idx']", [
                ('Index_setzen', http('POST', gl(f"@{{{L}?['pfad']}}", "/fields/getbyinternalnameortitle('@{items('Je_Index')}')"), '{"Indexed": true}', merge)),
            ])),
            ('Vererbung_trennen', http('POST', gl(f"@{{{L}?['pfad']}}", '/breakroleinheritance(copyRoleAssignments=false,clearSubscopes=true)'))),
            ('Besitzer_voll', http('POST', gl(f"@{{{L}?['pfad']}}", "/roleassignments/addroleassignment(principalid=@{outputs('Ids')?['besitzer']},roledefid=@{outputs('Ids')?['voll']})"))),
            ('Vorstand_voll', http('POST', gl(f"@{{{L}?['pfad']}}", "/roleassignments/addroleassignment(principalid=@{outputs('Ids')?['vorstand']},roledefid=@{outputs('Ids')?['voll']})"))),
            ('Trainer_Recht', wenn({'equals': [f"@{L}?['rechte']", 'vorstand']},
                                   # Vertraulich: Trainer haben keinen Zugriff (auch nicht aus einem früheren Lauf)
                                   [('Trainer_da', http('GET', gl(f"@{{{L}?['pfad']}}", '/roleassignments', "$select=PrincipalId&$filter=PrincipalId eq @{outputs('Ids')?['trainer']}"))),
                                    ('Trainer_entfernen', wenn({'greater': ["@length(body('Trainer_da')?['value'])", 0]},
                                                               [('Trainer_raus', http('POST', gl(f"@{{{L}?['pfad']}}", "/roleassignments/getbyprincipalid(@{outputs('Ids')?['trainer']})"), None, {'X-HTTP-Method': 'DELETE', 'IF-MATCH': '*'}))]))],
                                   [('Trainer_zuweisen', http('POST', gl(f"@{{{L}?['pfad']}}", "/roleassignments/addroleassignment(principalid=@{outputs('Ids')?['trainer']},roledefid=@{if(equals(" + L + "?['rechte'], 'lesen'), outputs('Ids')?['lesen'], outputs('Ids')?['beitragen'])})")))])),
        ])),
        # Site „LSV07 Öffentlich“: nur die Liste „Wettkaempfe“ ohne Personendaten (wie „Öffentliche Site“ im Browser-Skript)
        ('Oe_Listen', oeff('GET', "_api/web/lists?$select=Id,Title&$filter=Title eq 'Wettkaempfe'")),
        ('Oe_fehlt', wenn({'equals': ["@length(body('Oe_Listen')?['value'])", 0]},
                          [('Oe_anlegen', oeff('POST', '_api/web/lists', json.dumps({'Title': OEFF_LISTE['name'], 'BaseTemplate': 100, 'Description': OEFF_LISTE['zweck']}, ensure_ascii=False)))])),
        ('Oe_einstellen', oeff('POST', ogl(), json.dumps({'Description': OEFF_LISTE['titel'] + ' — ' + OEFF_LISTE['zweck'], 'EnableAttachments': False}, ensure_ascii=False), merge)),
        ('Oe_Felder', oeff('GET', ogl('/fields', '$select=InternalName&$top=500'))),
        ('Oe_Feldnamen', select("@body('Oe_Felder')?['value']", "@item()?['InternalName']")),
        ('Oe_Je_Feld', schleife([{'n': n, 'x': spalten_xml({'intern': n, 'typ': t, 'opt': {}})} for n, t in OEFF_LISTE['spalten']], [
            ('Oe_Feld_fehlt', wenn({'not': {'contains': ["@body('Oe_Feldnamen')", "@items('Oe_Je_Feld')?['n']"]}}, [
                ('Oe_Feld_Rumpf', compose({'parameters': {'SchemaXml': "@items('Oe_Je_Feld')?['x']", 'Options': 24}})),
                ('Oe_Feld_anlegen', oeff('POST', ogl('/fields/CreateFieldAsXml'), "@{outputs('Oe_Feld_Rumpf')}")),
            ])),
        ])),
        ('Oe_Index', oeff('POST', ogl("/fields/getbyinternalnameortitle('QuelleID')"), '{"Indexed": true}', merge)),
        ('Fertig', compose("@concat('Fertig: ', string(length(outputs('Schema'))), ' Listen auf LSV07 Intern und die Liste Wettkaempfe auf LSV07 Öffentlich eingerichtet. Jetzt die Gruppen LSV07 Vorstand und LSV07 Trainer füllen.')")),
    ])
    return a


# ── Paket schreiben ──────────────────────────────────────────────────────────
def definition(a):
    refs = {}
    for v in sorted(a.verbindungen):
        refs[v] = {'connectionName': v, 'source': 'Embedded', 'id': '/providers/Microsoft.PowerApps/apis/' + v, 'tier': 'NotSpecified'}
    return {
        'name': str(uuid.uuid5(uuid.NAMESPACE_URL, 'lsv07/' + a.name)),
        'id': '/providers/Microsoft.Flow/flows/' + str(uuid.uuid5(uuid.NAMESPACE_URL, 'lsv07/' + a.name)),
        'type': 'Microsoft.Flow/flows',
        'properties': {
            'apiId': '/providers/Microsoft.PowerApps/apis/shared_logicflows',
            'displayName': a.name,
            'definition': {
                '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
                'contentVersion': '1.0.0.0',
                'parameters': {'$connections': {'defaultValue': {}, 'type': 'Object'}, '$authentication': {'defaultValue': {}, 'type': 'SecureObject'}},
                'triggers': a.trigger,
                'actions': a.aktionen,
            },
            'connectionReferences': refs,
            'flowFailureAlertSubscribed': False,
            'isManaged': False,
        },
    }


ANZEIGE = {'shared_sharepointonline': 'SharePoint', 'shared_office365': 'Office 365 Outlook'}


def paket(a):
    fid = str(uuid.uuid5(uuid.NAMESPACE_URL, 'lsv07/paket/' + a.name))
    res = {fid: {'type': 'Microsoft.Flow/flows', 'suggestedCreationType': 'New', 'creationType': 'Existing, New, Update', 'details': {'displayName': a.name},
                 'configurableBy': 'User', 'hierarchy': 'Root', 'dependsOn': []}}
    apis, cons = {}, {}
    for v in sorted(a.verbindungen):
        api = str(uuid.uuid5(uuid.NAMESPACE_URL, 'lsv07/api/' + a.name + v))
        con = str(uuid.uuid5(uuid.NAMESPACE_URL, 'lsv07/con/' + a.name + v))
        res[api] = {'id': '/providers/Microsoft.PowerApps/apis/' + v, 'name': v, 'type': 'Microsoft.PowerApps/apis', 'suggestedCreationType': 'Existing',
                    'details': {'displayName': ANZEIGE[v]}, 'configurableBy': 'System', 'hierarchy': 'Child', 'dependsOn': []}
        res[con] = {'type': 'Microsoft.PowerApps/apis/connections', 'suggestedCreationType': 'Existing', 'creationType': 'Existing',
                    'details': {'displayName': ANZEIGE[v] + ' (Dienstkonto)'}, 'configurableBy': 'User', 'hierarchy': 'Child', 'dependsOn': [api]}
        res[fid]['dependsOn'] += [api, con]
        apis[v], cons[v] = api, con
    manifest = {'schema': '1.0', 'details': {'displayName': a.name, 'description': a.beschreibung, 'createdTime': '2026-12-10T00:00:00Z',
                                             'packageTelemetryId': str(uuid.uuid5(uuid.NAMESPACE_URL, 'lsv07/tel/' + a.name)), 'creator': 'LSV07', 'sourceEnvironment': ''},
                'resources': res}
    puffer = io.BytesIO()
    with zipfile.ZipFile(puffer, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False))
        z.writestr('Microsoft.Flow/flows/manifest.json', json.dumps({'packageSchemaVersion': '1.0', 'flowAssets': {'assetPaths': [fid]}}))
        z.writestr(f'Microsoft.Flow/flows/{fid}/definition.json', json.dumps(definition(a), ensure_ascii=False))
        z.writestr(f'Microsoft.Flow/flows/{fid}/apisMap.json', json.dumps(apis))
        z.writestr(f'Microsoft.Flow/flows/{fid}/connectionsMap.json', json.dumps(cons))
    return puffer.getvalue()


def pruefen(a):
    """Einfache Selbstprüfung: runAfter verweist auf vorhandene Geschwister, Namen eindeutig je Ebene."""
    def ebene(akt, pfad):
        for n, x in akt.items():
            for v in x.get('runAfter', {}):
                assert v in akt, f'{a.name}: {pfad}/{n} läuft nach unbekanntem {v}'
            for k in ('actions',):
                if k in x and isinstance(x[k], dict):
                    ebene(x[k], pfad + '/' + n)
            if 'else' in x:
                ebene(x['else']['actions'], pfad + '/' + n + '/else')
            for c, f in x.get('cases', {}).items():
                ebene(f['actions'], pfad + '/' + n + '/' + c)
            if 'default' in x:
                ebene(x['default']['actions'], pfad + '/' + n + '/default')
    ebene(a.aktionen, '')
    # Aktionsnamen müssen im ganzen Ablauf eindeutig sein
    namen = []
    def alle(akt):
        for n, x in akt.items():
            namen.append(n)
            if isinstance(x.get('actions'), dict): alle(x['actions'])
            if 'else' in x: alle(x['else']['actions'])
            for f in x.get('cases', {}).values(): alle(f['actions'])
            if 'default' in x: alle(x['default']['actions'])
    alle(a.aktionen)
    doppelt = {n for n in namen if namen.count(n) > 1}
    assert not doppelt, f'{a.name}: doppelte Aktionsnamen {sorted(doppelt)}'


FUNKTIONEN = set('''toLower toUpper triggerOutputs triggerBody body outputs variables items item first last empty length concat replace json string int
formatDateTime utcNow addDays add if equals greater greaterOrEquals less not and or contains createArray union join split coalesce guid base64ToBinary
dayOfWeek convertFromUtc parameters xpath xml select uriPath'''.split())


def ausdruecke_pruefen(a):
    """Klammern, Anführungszeichen und Funktionsnamen in allen @-Ausdrücken prüfen."""
    import re
    fehler = []
    def teste(ausdruck, wo):
        tiefe, i, n = 0, 0, len(ausdruck)
        while i < n:
            c = ausdruck[i]
            if c == "'":
                i += 1
                while i < n:
                    if ausdruck[i] == "'" and i + 1 < n and ausdruck[i + 1] == "'": i += 2; continue
                    if ausdruck[i] == "'": break
                    i += 1
                if i >= n: fehler.append(f'{wo}: offenes Anführungszeichen'); return
            elif c in '([': tiefe += 1
            elif c in ')]': tiefe -= 1
            if tiefe < 0: fehler.append(f'{wo}: Klammer zu viel'); return
            i += 1
        if tiefe: fehler.append(f'{wo}: {tiefe} Klammer(n) offen')
        ohne = re.sub(r"'(?:[^']|'')*'", "''", ausdruck)
        for f in re.findall(r'([A-Za-z_][A-Za-z0-9_]*)\(', ohne):
            if f not in FUNKTIONEN: fehler.append(f'{wo}: unbekannte Funktion {f}')
    def lauf(x, wo):
        if isinstance(x, dict):
            for k, v in x.items(): lauf(v, wo + '/' + k)
        elif isinstance(x, list):
            for i, v in enumerate(x): lauf(v, f'{wo}[{i}]')
        elif isinstance(x, str):
            if x.startswith('@') and not x.startswith('@{'):
                teste(x[1:], wo)
            for m in re.finditer(r'@\{', x):
                j, tiefe = m.end(), 1
                while j < len(x) and tiefe:
                    if x[j] == "'":
                        j += 1
                        while j < len(x) and not (x[j] == "'" and (j + 1 >= len(x) or x[j + 1] != "'")): j += 2 if x[j] == "'" else 1
                    elif x[j] == '{': tiefe += 1
                    elif x[j] == '}': tiefe -= 1
                    j += 1
                if tiefe: fehler.append(f'{wo}: @{{ ohne Ende'); continue
                teste(x[m.end():j - 1], wo)
    lauf({'trigger': a.trigger, 'aktionen': a.aktionen}, a.name)
    return fehler


def main():
    os.makedirs(os.path.join(HIER, 'pakete'), exist_ok=True)
    os.makedirs(os.path.join(HIER, 'definitionen'), exist_ok=True)
    for f in ABLAEUFE:
        a = f()
        pruefen(a)
        f_ = ausdruecke_pruefen(a)
        for x in f_: print('AUSDRUCK', x)
        if f_: sys.exit(1)
        open(os.path.join(HIER, 'pakete', a.name + '.zip'), 'wb').write(paket(a))
        json.dump(definition(a), open(os.path.join(HIER, 'definitionen', a.name + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(f'{a.name}: {sum(1 for _ in json.dumps(a.aktionen))} Zeichen, Verbindungen {sorted(a.verbindungen)}')


if __name__ == '__main__':
    main()
