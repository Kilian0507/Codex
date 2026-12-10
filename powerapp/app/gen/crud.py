"""
Verwaltungsbildschirm aus einer Spaltenliste: Liste mit Suche, Bearbeiten,
Neu, Speichern, Löschen. Für die einfachen Listen (Saisons, Mannschaften,
Trainingszeiten, Konfiguration, Mitteilungen, Mail-Empfänger, Vorlagen …).

feld = (intern, Beschriftung, Typ, Optionen)
  Typ: text, note, zahl, janein, datum, wahl, lookup, person
  Optionen: {'liste': 'Gruppen', 'filter': '…', 'pflicht': True, 'hinweis': '…'}
"""
from pa import t, lbl, txt, cbx, datum, tog, galerie, rect
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf
from modell import LISTEN


def _eingabe(p, f, sel):
    intern, beschr, typ, opt = f[0], f[1], f[2], (f[3] if len(f) > 3 else {})
    n = p + 'F' + intern
    wert = f'{sel}.{intern}'
    breite = dict(Width='Parent.Width - 32' if typ in ('note',) else 'Min(Parent.Width - 32, 420)')
    if typ in ('text', 'note'):
        c = txt(n, f'If(IsBlank({sel}), "", {wert})', Mode='TextMode.MultiLine' if typ == 'note' else 'TextMode.SingleLine',
                Height='120' if typ == 'note' else '36', **breite)
        lese = f'{n}.Text'
    elif typ == 'zahl':
        c = txt(n, f'If(IsBlank({sel}) || IsBlank({wert}), "", Text({wert}))', Format='TextFormat.Number', Height='36', **breite)
        lese = f'If(IsBlank({n}.Text), Blank(), Value({n}.Text))'
    elif typ == 'janein':
        c = tog(n, f'If(IsBlank({sel}), {opt.get("standard", "false")}, {wert})', Height='32', Width='120')
        lese = f'{n}.Value'
    elif typ == 'datum':
        c = datum(n, f'If(IsBlank({sel}), Blank(), {wert})', Height='36', Format='DateTimeFormat.ShortDate', **breite)
        lese = f'{n}.SelectedDate'
    elif typ == 'wahl':
        c = cbx(n, f'Choices({opt["liste_name"]}.{intern})', DisplayFields='["Value"]', SearchFields='["Value"]', SelectMultiple='false', IsSearchable='false',
                DefaultSelectedItems=f'If(IsBlank({sel}) || IsBlank({wert}), Blank(), Table({{Value: {wert}.Value}}))', Height='36', **breite)
        lese = f'If(IsBlank({n}.Selected), Blank(), {{Value: {n}.Selected.Value}})'
    elif typ == 'mehrwahl':
        c = cbx(n, f'Choices({opt["liste_name"]}.{intern})', DisplayFields='["Value"]', SearchFields='["Value"]', SelectMultiple='true', IsSearchable='false',
                DefaultSelectedItems=f'If(IsBlank({sel}), Blank(), {wert})', Height='36', **breite)
        lese = f'ForAll({n}.SelectedItems, {{Value: ThisRecord.Value}})'
    elif typ == 'auswahl':
        # feste Werte: opt['tabelle'] = Power-Fx-Tabelle mit Spalten W (Wert) und T (Text)
        c = cbx(n, opt['tabelle'], DisplayFields='["T"]', SearchFields='["T"]', SelectMultiple='false', IsSearchable='false',
                DefaultSelectedItems=f'If(IsBlank({sel}), Blank(), Filter({opt["tabelle"]}, W = {wert}))', Height='36', **breite)
        lese = f'{n}.Selected.W'
    elif typ == 'lookup':
        quelle = opt.get('items', f'Sort({opt["liste"]}, Title)')
        c = cbx(n, quelle, DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true',
                DefaultSelectedItems=f'If(IsBlank({sel}) || IsBlank({wert}), Blank(), Filter({opt["liste"]}, ID = {wert}.Id))', Height='36', **breite)
        lese = f'If(IsBlank({n}.Selected), Blank(), {{Id: {n}.Selected.ID, Value: {n}.Selected.Title}})'
    elif typ == 'person':
        c = cbx(n, f'Office365Users.SearchUser({{searchTerm: {n}.SearchText, top: 15}})', DisplayFields='["DisplayName", "Mail"]', SearchFields='["DisplayName", "Mail"]',
                SelectMultiple='false', IsSearchable='true', DefaultSelectedItems=f'If(IsBlank({sel}) || IsBlank({wert}), Blank(), Table({{DisplayName: {wert}.DisplayName, Mail: {wert}.Email}}))', Height='36', **breite)
        lese = (f'If(IsBlank({n}.Selected), Blank(), {{Claims: "i:0#.f|membership|" & Lower({n}.Selected.Mail), DisplayName: {n}.Selected.DisplayName, '
                f'Email: {n}.Selected.Mail, Department: "", JobTitle: "", Picture: ""}})')
    else:
        raise ValueError(typ)
    teile = [lbl(n + 'L', t(beschr) + (' & " *"' if opt.get('pflicht') else ''), Size='12', Color=F('TextGrau'), Height='22', Width='Parent.Width - 32'), c]
    if opt.get('hinweis'):
        teile.append(hinweis(n + 'H', t(opt['hinweis'])))
    pflicht = None
    if opt.get('pflicht'):
        pflicht = {'text': f'IsBlank({n}.Text)', 'zahl': f'IsBlank({n}.Text)', 'note': f'IsBlank({n}.Text)', 'datum': f'IsBlank({n}.SelectedDate)',
                   'wahl': f'IsBlank({n}.Selected)', 'auswahl': f'IsBlank({n}.Selected)', 'mehrwahl': f'IsEmpty({n}.SelectedItems)', 'lookup': f'IsBlank({n}.Selected)', 'person': f'IsBlank({n}.Selected)', 'janein': 'false'}[typ]
    return teile, (intern, lese), (beschr, pflicht), n


def crud(p, titel, liste, felder, *, schreiben='gIstVorstand', sortierung='Title', items=None, zeile1='ThisItem.Title', zeile2='""',
         vor_speichern=None, nach_speichern=None, loeschen_erlaubt='true', protokoll_bereich='Verein', erklaerung=None, zusatz_unten=None,
         extra=(), zusatz_pflicht=(), filter_kinder=(), nach_auswahl=None, edit_vor=(), onvisible=None, zurueck=None, neu_erlaubt=None):
    """Erzeugt den Bildschirm; gibt (Bildschirm, Variablenname der Auswahl) zurück."""
    sel = 'ctx' + p + 'Sel'
    for f in felder:
        if len(f) > 3 and f[2] in ('wahl', 'mehrwahl'):
            f[3]['liste_name'] = liste
    eingaben, werte, pflichten, steuer = [], [], [], []
    for f in felder:
        teile, w, pf, n = _eingabe(p, f, sel)
        eingaben += teile; werte.append(w); pflichten.append(pf); steuer.append(n)
    datensatz = '{' + ', '.join(f"{k}: {v}" for k, v in list(werte) + list(extra)) + '}'
    zuruecksetzen = '; '.join(f'Reset({n})' for n in steuer)
    fehlend = [f'If({pf}, {t(b)}, "")' for b, pf in list(pflichten) + list(zusatz_pflicht) if pf]
    pruefung = f'Concat(Filter(Table({", ".join("{v: " + x + "}" for x in fehlend)}), !IsBlank(v)), v, ", ")' if fehlend else '""'
    q = items or f'Sort({liste}, {sortierung})'
    such_in = lambda z: z.replace('ThisItem.', 'ThisRecord.')
    such = p + 'Suche'
    speichern = (f'With({{fehlt: {pruefung}}}, If(!IsBlank(fehlt), Notify("Bitte ausfüllen: " & fehlt, NotificationType.Warning),\n'
                 + (f'  {vor_speichern};\n' if vor_speichern else '')
                 + f'  With({{e: If(IsBlank({sel}), Patch({liste}, Defaults({liste}), {datensatz}), Patch({liste}, {sel}, {datensatz}))}},\n'
                 f'    If(IsError(e), Notify("Speichern fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
                 f'      UpdateContext({{{sel}: e}}); Notify("Gespeichert.", NotificationType.Success);\n'
                 f'      LSV07Protokoll.Run({t(liste.lower() + ".speichern")}, {t(protokoll_bereich)}, {t(liste)}, Text(e.ID), Coalesce(e.Title, ""), "")'
                 + (f';\n      {nach_speichern}' if nach_speichern else '') + '))))')
    loeschen = (f'If(!IsBlank({sel}), Remove({liste}, {sel}); If(IsEmpty(Errors({liste})), '
                f'LSV07Protokoll.Run({t(liste.lower() + ".loeschen")}, {t(protokoll_bereich)}, {t(liste)}, Text({sel}.ID), Coalesce({sel}.Title, ""), ""); '
                f'UpdateContext({{{sel}: Blank(), ctx{p}Edit: false}}); Notify("Gelöscht.", NotificationType.Success), '
                f'Notify("Löschen fehlgeschlagen: " & First(Errors({liste})).Message, NotificationType.Error)))')
    liste_karte = karte(p + 'ListeK', [
        zeile(p + 'ListeKopf', [
            ueberschrift(p + 'ListeT', t(titel), FillPortions='1', LayoutMinWidth='120'),
            knopf(p + 'Neu', t('+ Neu'), f'UpdateContext({{{sel}: Blank(), ctx{p}Edit: true}}); {zuruecksetzen}', Visible=neu_erlaubt or schreiben, Width='90'),
        ]),
    ] + list(filter_kinder) + [
        txt(such, '""', HintText=t('Suchen …'), Height='36', Width='Parent.Width - 32'),
        galerie(p + 'Liste', f'Filter({q}, IsBlank({such}.Text) || {such}.Text in {such_in(zeile1)} || {such}.Text in {such_in(zeile2)})', [
            lbl(p + 'Z1', zeile1, Size='14', Color=F('Text'), FontWeight='FontWeight.Semibold', X='12', Y='6', Width='Parent.TemplateWidth - 24', Height='22', OnSelect='Select(Parent)'),
            lbl(p + 'Z2', zeile2, Size='12', Color=F('TextGrau'), X='12', Y='28', Width='Parent.TemplateWidth - 24', Height='20', OnSelect='Select(Parent)'),
            rect(p + 'ZLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='54', TemplatePadding='0', Height=f'Min(Max(CountRows(Self.AllItems), 1), 10) * 54', Width='Parent.Width - 32',
           OnSelect=f'UpdateContext({{{sel}: ThisItem, ctx{p}Edit: true}})' + (f'; {nach_auswahl}' if nach_auswahl else ''), TemplateFill=f'If(ThisItem.ID = {sel}.ID, {F("PrimaerHell")}, {F("Karte")})'),
    ] + ([hinweis(p + 'Erkl', t(erklaerung))] if erklaerung else []))
    edit = karte(p + 'EditK', [
        ueberschrift(p + 'EditT', f'If(IsBlank({sel}), "Neu", "Bearbeiten")'),
    ] + list(edit_vor) + eingaben + [
        zeile(p + 'Knoepfe', [
            knopf(p + 'Speichern', t('Speichern'), speichern, DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.Disabled)', Width='120'),
            knopf(p + 'Abbrechen', t('Schließen'), f'UpdateContext({{{sel}: Blank(), ctx{p}Edit: false}})', art='Zweit', Width='110'),
            knopf(p + 'Loeschen', t('Löschen'), loeschen, art='Rot', Visible=f'!IsBlank({sel}) && {schreiben} && {loeschen_erlaubt}', Width='100'),
        ]),
    ] + (zusatz_unten or []), Visible=f'ctx{p}Edit')
    ov = f'UpdateContext({{{sel}: Blank(), ctx{p}Edit: false}})' + (f'; {onvisible}' if onvisible else '')
    return seite(p, t(titel), [liste_karte, edit], zurueck=zurueck, onvisible=ov), sel
