"""Personen: Liste, Bearbeiten (mit Mannschaften, Kontakten, Attest), Einfügen aus Excel, Zusammenführen."""
from pa import t, lbl, txt, dd, cbx, tog, datum, galerie, rect, icon
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf, darf, menue_punkt
from crud import _eingabe
from modell import LISTEN
from app import LADE_PG, SICHT_ALLE

R_LESEN = ('personen.read', 'schwimmen.schwimmer.read', 'triathlon.sportler.read', 'fitness.sportler.read')
R_NEU = ('personen.create', 'schwimmen.schwimmer.create', 'schwimmen.tr_sportler.manage', 'triathlon.sportler.create', 'fitness.sportler.create')
R_AENDERN = ('personen.update', 'schwimmen.schwimmer.update', 'schwimmen.tr_sportler.manage', 'triathlon.sportler.update', 'fitness.sportler.update')
R_LOESCHEN = ('personen.delete', 'schwimmen.schwimmer.delete', 'triathlon.sportler.delete', 'fitness.sportler.delete')
R_IMPORT = ('personen.import', 'schwimmen.schwimmer.import', 'triathlon.sportler.import', 'fitness.sportler.import')
R_EXPORT = ('personen.export', 'schwimmen.schwimmer.export', 'triathlon.sportler.export', 'fitness.sportler.export')

# Listen mit Verweis auf eine Person (für Zusammenführen und Löschschutz)
PERSONEN_VERWEISE = [(l['name'], s['intern']) for l in LISTEN.values() for s in l['spalten']
                     if s['typ'] == 'lookup' and s.get('opt', {}).get('liste') == 'Personen']

GRUPPEN_VON = 'Concat(Filter(colGruppen, ID in Filter(colPG, PId = {id}).GId), Title, ", ")'
PERSON_LK = '{{Id: {r}.ID, Value: {r}.Title}}'


def liste():
    p = 'scrPersonen'
    menue_punkt(p, 'Personen', darf(*R_LESEN))
    items = ('With({g: psGruppe.Selected, s: psSparte.Selected.Value},\n'
             '  Filter(Sort(Personen, Title),\n'
             '    (psInaktiv.Value || Aktiv = true) &&\n'
             '    (s = "Alle" || s in Sparten.Value) &&\n'
             '    (IsBlank(g) || ID in Filter(colPG, GId = g.ID).PId) &&\n'
             f'    ({SICHT_ALLE} || ID in Filter(colPG, GId in colMeineGruppen.GruppeId).PId) &&\n'
             '    (IsBlank(psSuche.Text) || psSuche.Text in Title || psSuche.Text in DSVID || psSuche.Text in Mitgliedsnummer)))')
    kopieren = ('Copy("Nachname" & Char(9) & "Vorname" & Char(9) & "Geburtsdatum" & Char(9) & "Geschlecht" & Char(9) & "DSV-ID" & Char(9) & "Mitgliedsnummer" & Char(9) & "Mannschaften" & Char(10) &\n'
                '  Concat(psListe.AllItems, Nachname & Char(9) & Vorname & Char(9) & Text(Geburtsdatum, "dd.mm.yyyy") & Char(9) & Geschlecht.Value & Char(9) & DSVID & Char(9) & Mitgliedsnummer & Char(9) & '
                + GRUPPEN_VON.format(id='ID') + ', Char(10)));\n'
                'LSV07Protokoll.Run("personen.export", "Personen", "Personen", "", Text(CountRows(psListe.AllItems)) & " Personen", "Zwischenablage");\n'
                'Notify("Liste kopiert — in Excel einfügen (Strg+V).", NotificationType.Success)')
    inhalt = [
        karte('psK', [
            zeile('psKopf', [
                ueberschrift('psT', t('Personen'), FillPortions='1', LayoutMinWidth='120'),
                knopf('psNeu', t('+ Neu'), 'Navigate(scrPerson, ScreenTransition.None, {ctxP: Blank()})', Visible=darf(*R_NEU), Width='90'),
                knopf('psImport', t('Aus Excel einfügen'), 'Navigate(scrPersonenImport, ScreenTransition.None)', art='Zweit', Visible=darf(*R_IMPORT), Width='160'),
                knopf('psFusion', t('Zusammenführen'), 'Navigate(scrFusion, ScreenTransition.None)', art='Zweit', Visible='gIstVorstand', Width='150'),
                knopf('psKopieren', t('Liste kopieren'), kopieren, art='Zweit', Visible=darf(*R_EXPORT), Width='130'),
            ], LayoutWrap='true'),
            zeile('psFilter', [
                dd('psSparte', '["Alle", "Schwimmen", "Triathlon", "Fitness"]', Default='"Alle"', Width='150', Height='36'),
                cbx('psGruppe', 'colGruppenSicht', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true',
                    InputTextPlaceholder=t('Mannschaft …'), Width='220', Height='36'),
                tog('psInaktiv', 'false', Width='60', Height='32'),
                lbl('psInaktivL', t('auch inaktive'), Size='12', Color=F('TextGrau'), Width='100', Height='32'),
            ], LayoutWrap='true'),
            txt('psSuche', '""', HintText=t('Name, DSV-ID oder Mitgliedsnummer …'), Height='36', Width='Parent.Width - 32'),
            lbl('psAnzahl', 'Text(CountRows(psListe.AllItems)) & " Personen"', Size='12', Color=F('TextGrau'), Height='20', Width='Parent.Width - 32'),
            galerie('psListe', items, [
                lbl('psZ1', 'ThisItem.Title & If(ThisItem.Aktiv, "", " (inaktiv)")', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='6', Width='Parent.TemplateWidth - 24', Height='22', OnSelect='Select(Parent)'),
                lbl('psZ2', 'If(IsBlank(ThisItem.Geburtsdatum), "", "Jg. " & Text(Year(ThisItem.Geburtsdatum)) & " · ") & ' + GRUPPEN_VON.format(id='ThisItem.ID')
                    + ' & If(ThisItem.IstTrainer, " · Trainer", "")', Size='12', Color=F('TextGrau'), X='12', Y='28', Width='Parent.TemplateWidth - 24', Height='20', OnSelect='Select(Parent)'),
                rect('psLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='54', TemplatePadding='0', Height='Min(Max(CountRows(Self.AllItems), 1), 12) * 54', Width='Parent.Width - 32',
                OnSelect='Navigate(scrPerson, ScreenTransition.None, {ctxP: ThisItem})'),
        ]),
    ]
    return seite(p, t('Personen'), inhalt)


def person():
    p = 'scrPerson'
    sel = 'ctxP'
    felder = [
        ['Vorname', 'Vorname', 'text', {'pflicht': True}],
        ['Nachname', 'Nachname', 'text', {'pflicht': True}],
        ['Geburtsdatum', 'Geburtsdatum', 'datum'],
        ['Geschlecht', 'Geschlecht', 'wahl', {'liste_name': 'Personen'}],
        ['Sparten', 'Sparten', 'mehrwahl', {'liste_name': 'Personen'}],
        ['DSVID', 'DSV-ID', 'text'],
        ['Mitgliedsnummer', 'Mitgliedsnummer', 'text'],
        ['IstTrainer', 'Trainer', 'janein'],
        ['Konto', 'Microsoft-Konto (für Trainer: Anmeldung in der App)', 'person'],
        ['Datenschutz', 'Datenschutzerklärung liegt vor', 'janein'],
        ['Aktiv', 'Aktiv', 'janein', {'standard': 'true'}],
        ['Notizen', 'Notizen', 'note'],
    ]
    eingaben, werte, pflicht = [], [], []
    for f in felder:
        teile, w, pf, _ = _eingabe('pe', f, sel)
        eingaben += teile; werte.append(w); pflicht.append(pf)
    werte.append(('Title', 'peFNachname.Text & ", " & peFVorname.Text'))
    datensatz = '{' + ', '.join(f'{k}: {v}' for k, v in werte) + '}'
    fehlt = ' & '.join(f'If({pf}, {t(b + " ")}, "")' for b, pf in pflicht if pf)
    darf_aendern = f'(If(IsBlank({sel}), {darf(*R_NEU)}, {darf(*R_AENDERN)}))'
    speichern = (f'If(!IsBlank({fehlt}), Notify("Bitte ausfüllen: " & {fehlt}, NotificationType.Warning),\n'
                 f'  With({{e: If(IsBlank({sel}), Patch(Personen, Defaults(Personen), {datensatz}), Patch(Personen, {sel}, {datensatz}))}},\n'
                 '    If(IsError(e), Notify("Speichern fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
                 f'      UpdateContext({{{sel}: e}}); Notify("Gespeichert.", NotificationType.Success);\n'
                 '      LSV07Protokoll.Run("person.speichern", "Personen", "Personen", Text(e.ID), e.Title, ""))))')
    # Löschen nur ohne Verlauf; sonst inaktiv setzen oder zusammenführen
    verlauf = ' + '.join(f'CountRows(FirstN(Filter({l}, {s}.Id = {sel}.ID), 1))' for l, s in PERSONEN_VERWEISE
                         if l not in ('PersonGruppe', 'Kontakte', 'Atteste') and LISTEN[l]['rechte'] != 'vorstand' and LISTEN[l]['rechte'] != 'eigene')
    loeschen = (f'If(!ctxLoeschFrage, UpdateContext({{ctxLoeschFrage: true}}),\n'
                f'  If(({verlauf}) > 0, Notify("Diese Person hat Einträge (Anwesenheit, Bestzeiten, Meldungen …). Bitte inaktiv setzen oder zusammenführen.", NotificationType.Warning),\n'
                f'    RemoveIf(PersonGruppe, Person.Id = {sel}.ID);\n'
                f'    If(gIstVorstand, RemoveIf(Kontakte, Person.Id = {sel}.ID); RemoveIf(Atteste, Person.Id = {sel}.ID));\n'
                f'    LSV07Protokoll.Run("person.loeschen", "Personen", "Personen", Text({sel}.ID), {sel}.Title, "");\n'
                f'    Remove(Personen, {sel}); {LADE_PG}; Back()));\n'
                '  UpdateContext({ctxLoeschFrage: false})')
    stamm = karte('peStammK', [
        ueberschrift('peStammT', f'If(IsBlank({sel}), "Neue Person", {sel}.Title)'),
    ] + eingaben + [
        zeile('peKnoepfe', [
            knopf('peSpeichern', t('Speichern'), speichern, DisplayMode=f'If({darf_aendern}, DisplayMode.Edit, DisplayMode.Disabled)', Width='120'),
            knopf('peLoeschen', 'If(ctxLoeschFrage, "Wirklich löschen?", "Löschen")', loeschen, art='Rot', Visible=f'!IsBlank({sel}) && {darf(*R_LOESCHEN)}', Width='160'),
        ]),
    ])

    # Mannschaften
    pg_neu = (f'If(IsBlank(peGrNeu.Selected), Notify("Bitte Mannschaft wählen.", NotificationType.Warning),\n'
              f'  If(!IsBlank(LookUp(colPG, PId = {sel}.ID && GId = peGrNeu.Selected.ID && Rolle = peRolleNeu.Selected.Value)), Notify("Schon eingetragen.", NotificationType.Information),\n'
              f'    Patch(PersonGruppe, Defaults(PersonGruppe), {{Title: "", Person: {PERSON_LK.format(r=sel)}, Gruppe: {{Id: peGrNeu.Selected.ID, Value: peGrNeu.Selected.Title}}, Rolle: {{Value: peRolleNeu.Selected.Value}}}});\n'
              f'    LSV07Protokoll.Run("person.gruppe_zu", "Personen", "PersonGruppe", Text({sel}.ID), {sel}.Title & " → " & peGrNeu.Selected.Title, peRolleNeu.Selected.Value);\n'
              f'    {LADE_PG}; Reset(peGrNeu)))')
    gruppen = karte('peGrK', [
        ueberschrift('peGrT', t('Mannschaften und Gruppen')),
        galerie('peGrListe', f'Filter(colPG, PId = {sel}.ID)', [
            lbl('peGrName', 'LookUp(Gruppen, ID = ThisItem.GId, Title) & " · " & ThisItem.Rolle', Size='13', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40'),
            icon('peGrWeg', 'Cancel', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='4', Width='32', Height='32', Visible=darf(*R_AENDERN), Tooltip=t('Entfernen'), AccessibleLabel=t('Entfernen'),
                 OnSelect=f'Remove(PersonGruppe, LookUp(PersonGruppe, ID = ThisItem.PgId)); LSV07Protokoll.Run("person.gruppe_weg", "Personen", "PersonGruppe", Text({sel}.ID), {sel}.Title, Text(ThisItem.GId)); {LADE_PG}'),
        ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
        zeile('peGrNeuZ', [
            cbx('peGrNeu', 'colGruppen', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Mannschaft …'), Width='220', Height='36'),
            dd('peRolleNeu', '["Sportler", "Trainer"]', Default='"Sportler"', Width='130', Height='36'),
            knopf('peGrPlus', t('Hinzufügen'), pg_neu, Width='120'),
        ], Visible=darf(*R_AENDERN), LayoutWrap='true'),
    ], Visible=f'!IsBlank({sel})')

    # Kontakte (vertraulich: nur Vorstand direkt)
    k_neu = (f'If(IsBlank(peKName.Text) || (IsBlank(peKTel.Text) && IsBlank(peKMail.Text)), Notify("Name und Telefon oder E-Mail eingeben.", NotificationType.Warning),\n'
             f'  Patch(Kontakte, Defaults(Kontakte), {{Title: peKName.Text, Person: {PERSON_LK.format(r=sel)}, Telefon: peKTel.Text, EMail: peKMail.Text, Sortierung: CountRows(peKListe.AllItems) + 1}});\n'
             f'  LSV07Protokoll.Run("kontakt.speichern", "Personen", "Kontakte", Text({sel}.ID), {sel}.Title, peKName.Text);\n'
             '  Reset(peKName); Reset(peKTel); Reset(peKMail))')
    kontakte = karte('peKK', [
        ueberschrift('peKT', t('Kontakte (vertraulich)')),
        galerie('peKListe', f'Sort(Filter(Kontakte, Person.Id = {sel}.ID), Sortierung)', [
            lbl('peKZeile', 'ThisItem.Title & " · " & ThisItem.Telefon & If(IsBlank(ThisItem.EMail), "", " · " & ThisItem.EMail)', Size='13', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40'),
            icon('peKWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='4', Width='32', Height='32', Tooltip=t('Löschen'), AccessibleLabel=t('Kontakt löschen'),
                 OnSelect=f'Remove(Kontakte, ThisItem); LSV07Protokoll.Run("kontakt.loeschen", "Personen", "Kontakte", Text({sel}.ID), {sel}.Title, ThisItem.Title)'),
        ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
        zeile('peKNeuZ', [
            txt('peKName', '""', HintText=t('Name (z. B. Mutter)'), Width='180', Height='36'),
            txt('peKTel', '""', HintText=t('Telefon'), Width='150', Height='36'),
            txt('peKMail', '""', HintText=t('E-Mail'), Width='200', Height='36'),
            knopf('peKPlus', t('Hinzufügen'), k_neu, Width='120'),
        ], LayoutWrap='true'),
    ], Visible=f'!IsBlank({sel}) && gIstVorstand')

    # Attest: nur Ablaufdatum, über den Ablauf (prüft Recht, protokolliert)
    attest = karte('peAtK', [
        ueberschrift('peAtT', t('Attest')),
        hinweis('peAtStand', 'If(IsBlank(ctxAttest.gueltigbis), "Kein Attest eingetragen.", "Gültig bis " & Text(DateValue(ctxAttest.gueltigbis), "dd.mm.yyyy") & '
                'If(DateValue(ctxAttest.gueltigbis) < Today(), " — abgelaufen", ""))',
                art='Grau'),
        zeile('peAtZ', [
            datum('peAtDatum', 'If(IsBlank(ctxAttest.gueltigbis), Blank(), DateValue(ctxAttest.gueltigbis))', Width='180', Height='36', Format='DateTimeFormat.ShortDate'),
            knopf('peAtSpeichern', t('Speichern'), f'UpdateContext({{ctxAttest: LSV07Attest.Run("setzen", Text({sel}.ID), Text(peAtDatum.SelectedDate, "yyyy-mm-dd"))}}); '
                  'If(ctxAttest.ok = "ja", Notify("Attest gespeichert.", NotificationType.Success), Notify(Coalesce(ctxAttest.fehler, "Nicht erlaubt."), NotificationType.Error))', Width='120'),
            knopf('peAtLoeschen', t('Entfernen'), f'UpdateContext({{ctxAttest: LSV07Attest.Run("loeschen", Text({sel}.ID), "")}})', art='Zweit', Width='110'),
        ], Visible=darf('attest.edit')),
    ], Visible=f'!IsBlank({sel}) && {darf("attest.read", "attest.edit")}')

    ov = ('UpdateContext({ctxLoeschFrage: false});\n'
          f'If(!IsBlank({sel}) && {darf("attest.read", "attest.edit")}, UpdateContext({{ctxAttest: LSV07Attest.Run("lesen", Text({sel}.ID), "")}}), UpdateContext({{ctxAttest: Blank()}}))')
    return seite(p, f'If(IsBlank({sel}), "Neue Person", {sel}.Title)', [stamm, gruppen, kontakte, attest], zurueck='Back()', onvisible=ov)


# ── Einfügen aus Excel ──────────────────────────────────────────────────
IMPORT_SPALTEN = [  # (Feld, erkannte Überschriften)
    ('Vorname', ['vorname']), ('Nachname', ['nachname', 'name']), ('Geburtsdatum', ['geburtsdatum', 'geboren', 'geb.']),
    ('Geschlecht', ['geschlecht']), ('DSVID', ['dsv-id', 'dsvid', 'dsv id', 'dsv']), ('Mitgliedsnummer', ['mitgliedsnummer', 'mitgliedsnr', 'mitglied']),
    ('Mannschaft', ['mannschaft', 'gruppe']), ('Sparte', ['sparte']),
]


def personen_import():
    p = 'scrPersonenImport'
    # Kopfzeile auswerten: Spaltennummer je Feld
    idx = ', '.join(f'i{f}: LookUp(k, Lower(Trim(Wert)) in {"[" + ", ".join(t(x) for x in namen) + "]"}).Nr' for f, namen in IMPORT_SPALTEN)
    zelle = lambda f: f'If(IsBlank(ix.i{f}) || CountRows(z) < ix.i{f}, "", Trim(Index(z, ix.i{f}).Value))'
    vorschau = (
        'With({zeilen: Filter(ForAll(Split(piText.Text, Char(10)) As l, Substitute(l.Value, Char(13), "")), !IsBlank(Trim(Value)))},\n'
        '  With({k: ForAll(Sequence(CountRows(Split(First(zeilen).Value, Char(9)))) As n, {Nr: n.Value, Wert: Index(Split(First(zeilen).Value, Char(9)), n.Value).Value})},\n'
        f'    With({{ix: {{{idx}}}}},\n'
        '      If(IsBlank(ix.iVorname) || IsBlank(ix.iNachname), Notify("Spalten „Vorname“ und „Nachname“ fehlen in der ersten Zeile.", NotificationType.Error); Clear(colImport),\n'
        '        ClearCollect(colImpRoh, ForAll(LastN(zeilen, CountRows(zeilen) - 1) As r, With({z: Split(r.Value, Char(9))}, {\n'
        + ',\n'.join(f'          {f}: {zelle(f)}' for f, _ in IMPORT_SPALTEN) + '})));\n'
        '        ClearCollect(colImport, ForAll(colImpRoh As c,\n'
        '          With({d: IfError(DateValue(c.Geburtsdatum, "de-DE"), Blank()), g: LookUp(Gruppen, Title = c.Mannschaft)},\n'
        '            With({v: !IsBlank(LookUp(Personen, Vorname = c.Vorname && Nachname = c.Nachname && (IsBlank(d) || Geburtsdatum = d)))},\n'
        '              {' + ', '.join(f'{f}: c.{f}' for f, _ in IMPORT_SPALTEN) + ', GebDatum: d, Gruppe: g,\n'
        '               Status: If(IsBlank(c.Vorname) || IsBlank(c.Nachname), "Fehler: Name fehlt", !IsBlank(c.Geburtsdatum) && IsBlank(d), "Fehler: Datum (TT.MM.JJJJ)",\n'
        '                 !IsBlank(c.Mannschaft) && IsBlank(g), "Fehler: Mannschaft unbekannt", v, "vorhanden — wird übersprungen", "neu")}))));\n'
        '        Clear(colImpRoh)))))')
    einspielen = (
        'ForAll(Filter(colImport, Status = "neu") As r,\n'
        '  With({e: Patch(Personen, Defaults(Personen), {Title: r.Nachname & ", " & r.Vorname, Vorname: r.Vorname, Nachname: r.Nachname, Geburtsdatum: r.GebDatum,\n'
        '      Geschlecht: If(Lower(Left(r.Geschlecht, 1)) in ["w", "m", "d"], {Value: Lower(Left(r.Geschlecht, 1))}, Blank()), DSVID: r.DSVID, Mitgliedsnummer: r.Mitgliedsnummer,\n'
        '      Sparten: If(IsBlank(r.Sparte), If(IsBlank(r.Gruppe), Blank(), Table({Value: r.Gruppe.Sparte.Value})), Table({Value: r.Sparte})), Aktiv: true, IstTrainer: false, Datenschutz: false})},\n'
        '    If(!IsError(e) && !IsBlank(r.Gruppe), Patch(PersonGruppe, Defaults(PersonGruppe), {Title: "", Person: {Id: e.ID, Value: e.Title}, Gruppe: {Id: r.Gruppe.ID, Value: r.Gruppe.Title}, Rolle: {Value: "Sportler"}}))));\n'
        'LSV07Protokoll.Run("personen.import", "Personen", "Personen", "", Text(CountRows(Filter(colImport, Status = "neu"))) & " neu", "Excel-Einfügen");\n'
        f'{LADE_PG};\n'
        'Notify(Text(CountRows(Filter(colImport, Status = "neu"))) & " Personen angelegt.", NotificationType.Success); Clear(colImport); Reset(piText)')
    inhalt = [
        karte('piK', [
            ueberschrift('piT', t('Personen aus Excel einfügen')),
            hinweis('piH', t('In Excel die Zeilen samt Überschriftenzeile markieren, kopieren (Strg+C) und hier einfügen (Strg+V). '
                             'Erkannte Spalten: Vorname, Nachname, Geburtsdatum (TT.MM.JJJJ), Geschlecht (w/m/d), DSV-ID, Mitgliedsnummer, Mannschaft, Sparte.')),
            txt('piText', '""', Mode='TextMode.MultiLine', Height='200', Width='Parent.Width - 32', HintText=t('Hier einfügen …')),
            zeile('piKnoepfe', [
                knopf('piPruefen', t('Vorschau'), vorschau, Width='120'),
                knopf('piEinspielen', '"Einspielen (" & CountRows(Filter(colImport, Status = "neu")) & " neu)"', einspielen,
                      DisplayMode='If(CountRows(Filter(colImport, Status = "neu")) > 0, DisplayMode.Edit, DisplayMode.Disabled)', art='Gruen', Width='200'),
            ]),
        ]),
        karte('piVK', [
            ueberschrift('piVT', '"Vorschau: " & CountRows(colImport) & " Zeilen"'),
            galerie('piListe', 'colImport', [
                lbl('piZ1', 'ThisItem.Nachname & ", " & ThisItem.Vorname & If(IsBlank(ThisItem.GebDatum), "", " · " & Text(ThisItem.GebDatum, "dd.mm.yyyy")) & If(IsBlank(ThisItem.Mannschaft), "", " · " & ThisItem.Mannschaft)',
                    Size='13', Color=F('Text'), X='0', Y='2', Width='Parent.TemplateWidth', Height='22'),
                lbl('piZ2', 'ThisItem.Status', Size='12', Color=f'If(StartsWith(ThisItem.Status, "Fehler"), {F("Rot")}, ThisItem.Status = "neu", {F("Gruen")}, {F("TextGrau")})',
                    X='0', Y='24', Width='Parent.TemplateWidth', Height='20'),
            ], TemplateSize='48', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 15) * 48'),
        ], Visible='!IsEmpty(colImport)'),
    ]
    return seite(p, t('Aus Excel einfügen'), inhalt, zurueck='Back()', onvisible='Clear(colImport)')


# ── Zusammenführen (Dubletten) ──────────────────────────────────────────
def fusion():
    p = 'scrFusion'
    zaehlen = ' & '.join(f'"{l}: " & CountRows(Filter({l}, {s}.Id = fuWeg.Selected.ID)) & Char(10)' for l, s in PERSONEN_VERWEISE)
    umhaengen = ';\n'.join(f'  ClearCollect(colFu{l}, Filter({l}, {s}.Id = weg.ID)); ForAll(colFu{l} As r, Patch({l}, r, {{{s}: {{Id: bleibt.ID, Value: bleibt.Title}}}}))' for l, s in PERSONEN_VERWEISE if l != 'PersonGruppe')
    ausfuehren = (
        'If(IsBlank(fuBleibt.Selected) || IsBlank(fuWeg.Selected) || fuBleibt.Selected.ID = fuWeg.Selected.ID, Notify("Bitte zwei verschiedene Personen wählen.", NotificationType.Warning),\n'
        ' If(!ctxFuFrage, UpdateContext({ctxFuFrage: true}),\n'
        '  With({bleibt: fuBleibt.Selected, weg: fuWeg.Selected},\n'
        '   // Mannschaften: doppelte entfernen, übrige umhängen\n'
        '   ClearCollect(colFuPersonGruppe, Filter(PersonGruppe, Person.Id = weg.ID));\n'
        '   ForAll(colFuPersonGruppe As r,\n'
        '     If(IsBlank(LookUp(PersonGruppe, Person.Id = bleibt.ID && Gruppe.Id = r.Gruppe.Id && Rolle.Value = r.Rolle.Value)),\n'
        '       Patch(PersonGruppe, r, {Person: {Id: bleibt.ID, Value: bleibt.Title}}), Remove(PersonGruppe, r)));\n'
        + umhaengen + ';\n'
        '   Patch(Personen, LookUp(Personen, ID = weg.ID), {Aktiv: false, Notizen: "Zusammengeführt in " & bleibt.Title & " (ID " & bleibt.ID & ") am " & Text(Today(), "dd.mm.yyyy")});\n'
        '   LSV07Protokoll.Run("person.fusion", "Personen", "Personen", Text(bleibt.ID), bleibt.Title, "aufgelöst: " & weg.Title & " (ID " & weg.ID & ")");\n'
        f'   {LADE_PG};\n'
        '   Notify("Zusammengeführt. Die aufgelöste Person ist jetzt inaktiv.", NotificationType.Success); UpdateContext({ctxFuFrage: false}); Reset(fuWeg))))')
    such = lambda n: f'Sort(Search(Personen, {n}.SearchText, Title), Title)'
    inhalt = [
        karte('fuK', [
            ueberschrift('fuT', t('Personen zusammenführen')),
            hinweis('fuH', t('Alle Einträge der aufgelösten Person (Anwesenheit, Mannschaften, Bestzeiten, Meldungen, Abrechnungen …) werden auf die bleibende Person umgehängt. '
                             'Die aufgelöste Person wird danach inaktiv gesetzt (nicht gelöscht).')),
            lbl('fuBleibtL', t('Bleibt'), Size='12', Color=F('TextGrau'), Height='22', Width='300'),
            cbx('fuBleibt', 'Sort(Personen, Title)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', Width='Min(Parent.Width - 32, 420)', Height='36',
                OnChange='UpdateContext({ctxFuFrage: false})'),
            lbl('fuWegL', t('Wird aufgelöst'), Size='12', Color=F('TextGrau'), Height='22', Width='300'),
            cbx('fuWeg', 'Sort(Personen, Title)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', Width='Min(Parent.Width - 32, 420)', Height='36',
                OnChange='UpdateContext({ctxFuFrage: false})'),
            lbl('fuZahlen', f'If(IsBlank(fuWeg.Selected), "", "Einträge der aufgelösten Person:" & Char(10) & {zaehlen})', Size='12', Color=F('TextGrau'), AutoHeight='true', Width='Parent.Width - 32',
                Visible='!IsBlank(fuWeg.Selected)'),
            knopf('fuLos', 'If(ctxFuFrage, "Wirklich zusammenführen?", "Zusammenführen")', ausfuehren, art='Rot', Width='220'),
        ]),
    ]
    return seite(p, t('Zusammenführen'), inhalt, zurueck='Back()', onvisible='UpdateContext({ctxFuFrage: false})')


def bauen():
    return [liste(), person(), personen_import(), fusion()]
