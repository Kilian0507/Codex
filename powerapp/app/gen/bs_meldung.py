"""Meldungen: je Wettkampf und Mannschaft eine Meldeliste mit Starts (auch Staffeln).

Prüfungen wie im internen Bereich: Wo die Wettkampfnummer in einer DSV7-Wettkampfliste steht, gelten
deren Abschnitt und Strecke; Geschlecht, Jahrgang (Wertungen) und „startet nicht in Abschnitt“ müssen
passen; niemand doppelt im selben Wettkampf. Ob das Attest zum Wettkampf gültig ist, fragt die App den
Ablauf (nur ja/nein je Person). Export: Tabelle in die Zwischenablage (Excel) und Druckansicht (ohne Attest)."""
from pa import t, lbl, txt, dd, cbx, tog, datum, galerie, rect, icon
from stil import F, seite, karte, zeile, ueberschrift, hinweis, knopf, darf, menue_punkt
from app import SICHT_ALLE

ME = 'ctxMe'
DARF_GRUPPE = f'({SICHT_ALLE} || {{g}} in colMeineGruppen.GruppeId)'

# Meldung öffnen: alles in Sammlungen laden
LADEN = f'''Set(gMeWk, LookUp(Wettkaempfe, ID = {ME}.Wettkampf.Id));
ClearCollect(colMeWkl, ForAll(Sort(Filter(WettkampfListe, Wettkampf.Id = {ME}.Wettkampf.Id), Sortierung), {{Nr: Nr, Art: Art, Abschnitt: Abschnitt, Strecke: Strecke, Staffel: IstStaffel, G: Geschlecht,
  JgVon: Coalesce(JgVon, 0), JgBis: Coalesce(JgBis, 0), Wertungen: Wertungen, Quelle: Quelle}}));
ClearCollect(colMeOhne, IfError(ForAll(Table(ParseJSON({ME}.OhneWk)), {{Nr: Text(ThisRecord.Value)}}), Table({{Nr: ""}})));
RemoveIf(colMeOhne, IsBlank(Nr));
ClearCollect(colMeKader, ForAll(Filter(colPG, GId = {ME}.Gruppe.Id && Rolle = "Sportler") As m, With({{p: LookUp(Personen, ID = m.PId)}},
  {{PId: m.PId, Name: p.Vorname & " " & p.Nachname, Sort: p.Title, Jg: If(IsBlank(p.Geburtsdatum), 0, Year(p.Geburtsdatum)), G: Upper(Coalesce(p.Geschlecht.Value, "")), Aktiv: p.Aktiv}})));
RemoveIf(colMeKader, !Aktiv);
ClearCollect(colMeAusRoh, IfError(ForAll(Table(ParseJSON({ME}.AbschnitteAus)) As x, {{Schl: Text(x.Value.p), A: Concat(Table(x.Value.a), Text(ThisRecord.Value), ",")}}), Table({{Schl: "", A: ""}})));
ClearCollect(colMeAus, ForAll(Filter(colMeAusRoh, !IsBlank(Schl)) As x, {{PId: If(IsMatch(x.Schl, "^\\d+$"), Value(x.Schl), LookUp(Personen, AltID = x.Schl).ID), A: x.A}}));
ClearCollect(colMeStarts, ForAll(Sort(Filter(MeldungStarts, Meldung.Id = {ME}.ID), Sortierung) As s,
  {{Z: s.ID, PId: Coalesce(s.Person.Id, 0), Staffel: s.IstStaffel, Abschnitt: s.Abschnitt, WkNr: s.WettkampfNr, Strecke: s.Strecke, Meldezeit: s.Meldezeit, Name: s.Name, Jg: Coalesce(s.Jahrgang, 0)}}));
Set(gMeZ, Max(colMeStarts, Z) + 1);
With({{r: LSV07Attest.Run("gueltig", Concat(colMeKader, Text(PId), ","), Text(gMeWk.Bis, "yyyy-mm-dd"))}},
  ClearCollect(colMeAttest, IfError(ForAll(Table(ParseJSON(r.liste)), {{PId: Value(ThisRecord.Value)}}), Table({{PId: -1}}))))'''

# Prüfung einer Startzeile s (Power Fx, ergibt Fehlertext oder "")
PRUEFE = '''With({w: LookUp(colMeWkl, Lower(Substitute(Nr, " ", "")) = Lower(Substitute(s.WkNr, " ", ""))), k: LookUp(colMeKader, PId = s.PId)},
  If(!IsBlank(w) && w.Staffel <> s.Staffel, "Wettkampf " & w.Nr & " ist laut Wettkampfliste " & If(w.Staffel, "eine Staffel", "keine Staffel") & ".",
    s.Staffel, "",
    IsBlank(k), If(s.PId = 0, "Zeile ohne Schwimmer.", ""),
    !IsBlank(w) && w.Quelle = "dsv7" && !IsBlank(w.Abschnitt) && w.Abschnitt in Split(LookUp(colMeAus, PId = s.PId).A, ",").Value,
      k.Name & " startet nicht in Abschnitt " & w.Abschnitt & " — Wettkampf " & w.Nr & " geht so nicht.",
    !IsBlank(w) && w.Quelle = "dsv7" && w.G in ["M", "W"] && k.G in ["M", "W"] && k.G <> w.G,
      k.Name & " darf in Wettkampf " & w.Nr & " nicht starten (nur " & If(w.G = "M", "männlich", "weiblich") & ").",
    !IsBlank(w) && w.Quelle = "dsv7" && !IsBlank(w.Wertungen) && k.Jg > 0 &&
      IsEmpty(Filter(IfError(ForAll(Table(ParseJSON(w.Wertungen)) As q, {V: Value(Index(Table(q.Value), 1).Value), B: Value(Index(Table(q.Value), 2).Value), G: Text(Index(Table(q.Value), 3).Value)}), Table({V: 0, B: 0, G: ""})),
        (V = 0 || k.Jg >= V) && (B = 0 || k.Jg <= B) && !(G in ["M", "W"] && k.G in ["M", "W"] && G <> k.G))),
      k.Name & " (Jahrgang " & k.Jg & ") passt in Wettkampf " & w.Nr & " in keine Wertung.",
    !IsBlank(w) && w.Quelle = "dsv7" && IsBlank(w.Wertungen) && k.Jg > 0 && ((w.JgVon > 0 && k.Jg < w.JgVon) || (w.JgBis > 0 && k.Jg > w.JgBis)),
      k.Name & " (Jahrgang " & k.Jg & ") darf in Wettkampf " & w.Nr & " nicht starten.",
    !IsBlank(w) && CountRows(Filter(colMeStarts, PId = s.PId && !Staffel && Lower(Substitute(WkNr, " ", "")) = Lower(Substitute(w.Nr, " ", "")))) > 1,
      k.Name & " ist für Wettkampf " & w.Nr & " doppelt gemeldet.",
    ""))'''


def liste():
    p = 'scrMeldungen'
    menue_punkt(p, 'Meldungen', darf('schwimmen.meldung.read', 'schwimmen.meldung.edit'))
    neu = ('If(IsBlank(mlWk.Selected) || IsBlank(mlGruppe.Selected), Notify("Bitte Wettkampf und Mannschaft wählen.", NotificationType.Warning),\n'
           '  With({da: LookUp(Meldungen, Wettkampf.Id = mlWk.Selected.ID && Gruppe.Id = mlGruppe.Selected.ID)},\n'
           '    If(!IsBlank(da), Navigate(scrMeldung, ScreenTransition.None, {ctxMe: da}),\n'
           '      With({e: Patch(Meldungen, Defaults(Meldungen), {Title: "", Wettkampf: {Id: mlWk.Selected.ID, Value: mlWk.Selected.Title}, Gruppe: {Id: mlGruppe.Selected.ID, Value: mlGruppe.Selected.Title}, '
           'Abschnitte: Max(1, CountRows(Filter(WettkampfTage, Wettkampf.Id = mlWk.Selected.ID))), Wettkampfnummern: 0, OhneWk: "", AbschnitteAus: ""})},\n'
           '        If(IsError(e), Notify("Anlegen fehlgeschlagen.", NotificationType.Error),\n'
           '          LSV07Protokoll.Run("meldung.anlegen", "Schwimmen", "Meldungen", Text(e.ID), mlWk.Selected.Title & " — " & mlGruppe.Selected.Title, "");\n'
           '          Navigate(scrMeldung, ScreenTransition.None, {ctxMe: e}))))))')
    items = (f'Sort(Filter(Meldungen As m, m.Gruppe.Id in colGruppenSicht.ID && (mlAlte.Value || LookUp(Wettkaempfe, ID = m.Wettkampf.Id).Bis >= Today())), ID, SortOrder.Descending)')
    inhalt = [
        karte('mlNeuK', [
            ueberschrift('mlNeuT', t('Neue Meldeliste')),
            zeile('mlNeuZ', [
                cbx('mlWk', 'Sort(Filter(Wettkaempfe, Bis >= Today()), Von)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Wettkampf …'), Width='260', Height='36'),
                cbx('mlGruppe', 'Filter(colGruppenSicht, Sparte.Value = "Schwimmen" && ID in mlWk.Selected.Gruppen.Id)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                    InputTextPlaceholder=t('Mannschaft …'), Width='200', Height='36'),
                knopf('mlNeu', t('Öffnen / anlegen'), neu, Width='160'),
            ], LayoutWrap='true'),
        ], Visible=darf('schwimmen.meldung.edit')),
        karte('mlK', [
            zeile('mlKopf', [ueberschrift('mlT', t('Meldelisten'), FillPortions='1'), tog('mlAlte', 'false', Width='60', Height='32'),
                             lbl('mlAlteL', t('auch vergangene'), Size='12', Color=F('TextGrau'), Width='120', Height='32')]),
            galerie('mlListe', items, [
                lbl('mlZ1', 'ThisItem.Wettkampf.Value & " — " & ThisItem.Gruppe.Value', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='4', Width='Parent.TemplateWidth - 24', Height='22', OnSelect='Select(Parent)'),
                lbl('mlZ2', 'With({w: LookUp(Wettkaempfe, ID = ThisItem.Wettkampf.Id)}, Text(w.Von, "dd.mm.yyyy") & " · " & w.Ort)', Size='12', Color=F('TextGrau'), X='12', Y='26', Width='Parent.TemplateWidth - 24', Height='20', OnSelect='Select(Parent)'),
                rect('mlLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 12) * 52', OnSelect='Navigate(scrMeldung, ScreenTransition.None, {ctxMe: ThisItem})'),
            hinweis('mlLeer', t('Keine Meldelisten.'), Visible='IsEmpty(mlListe.AllItems)'),
        ]),
    ]
    return seite(p, t('Meldungen'), inhalt)


def meldung():
    p = 'scrMeldung'
    schreiben = f'({darf("schwimmen.meldung.edit")} && {DARF_GRUPPE.format(g=ME + ".Gruppe.Id")})'
    nr_wahl = 'Filter(colMeWkl, !(Nr in colMeOhne.Nr))'
    # Zeile ändern (in der Sammlung; gespeichert wird mit „Speichern“)
    def aendern(feld, wert):
        return f'Patch(colMeStarts, ThisItem, {{{feld}: {wert}}})'
    nr_gewaehlt = ('With({w: meNr.Selected}, Patch(colMeStarts, ThisItem, {WkNr: w.Nr, Abschnitt: w.Abschnitt, Strecke: w.Strecke, Staffel: w.Staffel, '
                   'PId: If(w.Staffel, 0, ThisItem.PId)}))')
    bestzeit = ('With({b: First(Sort(Filter(Bestzeiten, Person.Id = ThisItem.PId && Strecke = ThisItem.Strecke), Sekunden))},\n'
                '  If(IsBlank(b), Notify("Keine Bestzeit über " & ThisItem.Strecke & ".", NotificationType.Information), Patch(colMeStarts, ThisItem, {Meldezeit: b.Zeit})))')
    zeilen = galerie('meStarts', 'colMeStarts', [
        cbx('mePerson', 'Sort(colMeKader, Sort)', DisplayFields='["Name"]', SearchFields='["Name"]', SelectMultiple='false', IsSearchable='true',
            DefaultSelectedItems='Filter(colMeKader, PId = ThisItem.PId)', InputTextPlaceholder='If(ThisItem.Staffel, "Staffel", "Schwimmer …")', X='0', Y='4', Width='Max(160, Parent.TemplateWidth - 560)', Height='34',
            Visible='!ThisItem.Staffel', OnChange='Patch(colMeStarts, ThisItem, {PId: Coalesce(mePerson.Selected.PId, 0)})', DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)'),
        lbl('meStaffelL', '"Staffel"', Size='13', FontWeight='FontWeight.Semibold', Color=F('Text'), X='0', Y='4', Width='160', Height='34', Visible='ThisItem.Staffel'),
        cbx('meNr', nr_wahl, DisplayFields='["Nr"]', SearchFields='["Nr"]', SelectMultiple='false', IsSearchable='true', DefaultSelectedItems='Filter(colMeWkl, Nr = ThisItem.WkNr)',
            InputTextPlaceholder=t('Nr.'), X='Max(160, Parent.TemplateWidth - 560) + 8', Y='4', Width='80', Height='34', Visible='!IsEmpty(colMeWkl)', OnChange=nr_gewaehlt,
            DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)'),
        txt('meNrText', 'ThisItem.WkNr', HintText=t('Nr.'), X='Max(160, Parent.TemplateWidth - 560) + 8', Y='4', Width='80', Height='34', Visible='IsEmpty(colMeWkl)',
            OnChange=aendern('WkNr', 'Trim(meNrText.Text)'), DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)'),
        txt('meAbschn', 'ThisItem.Abschnitt', HintText=t('Abschn.'), X='Max(160, Parent.TemplateWidth - 560) + 96', Y='4', Width='60', Height='34', OnChange=aendern('Abschnitt', 'Trim(meAbschn.Text)'),
            DisplayMode=f'If({schreiben} && IsBlank(LookUp(colMeWkl, Nr = ThisItem.WkNr)), DisplayMode.Edit, DisplayMode.View)'),
        txt('meStrecke', 'ThisItem.Strecke', HintText=t('Strecke'), X='Max(160, Parent.TemplateWidth - 560) + 164', Y='4', Width='150', Height='34', OnChange=aendern('Strecke', 'Trim(meStrecke.Text)'),
            DisplayMode=f'If({schreiben} && IsBlank(LookUp(colMeWkl, Nr = ThisItem.WkNr)), DisplayMode.Edit, DisplayMode.View)'),
        txt('meZeit', 'ThisItem.Meldezeit', HintText=t('mm:ss,hh'), X='Max(160, Parent.TemplateWidth - 560) + 322', Y='4', Width='96', Height='34', Visible='!ThisItem.Staffel',
            OnChange=aendern('Meldezeit', 'Trim(meZeit.Text)'), DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)'),
        icon('meBest', 'Trophy', Color=F('Primaer'), X='Max(160, Parent.TemplateWidth - 560) + 424', Y='6', Width='30', Height='30', Visible=f'!ThisItem.Staffel && {schreiben}',
             OnSelect=bestzeit, Tooltip=t('Bestzeit als Meldezeit'), AccessibleLabel=t('Bestzeit übernehmen')),
        lbl('meAttest', 'If(ThisItem.Staffel || ThisItem.PId = 0, "", If(ThisItem.PId in colMeAttest.PId, "Attest ✓", "Attest ✗"))', Size='11',
            Color=f'If(ThisItem.PId in colMeAttest.PId, {F("Gruen")}, {F("Rot")})', X='Max(160, Parent.TemplateWidth - 560) + 458', Y='4', Width='60', Height='34'),
        icon('meWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 34', Y='6', Width='30', Height='30', Visible=schreiben, OnSelect='Remove(colMeStarts, ThisItem)', AccessibleLabel=t('Start entfernen')),
        lbl('meFehler', f'With({{s: ThisItem}}, {PRUEFE})', Size='11', Color=F('Rot'), X='0', Y='40', Width='Parent.TemplateWidth', Height='18'),
        rect('meLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
    ], TemplateSize='60', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 60')

    zeilen_neu = ('ForAll(meWer.SelectedItems As k, ForAll(Sequence(Max(1, Min(10, IfError(Value(meAnzahl.Text), 1)))) As n,\n'
                  '  Collect(colMeStarts, {Z: gMeZ + CountRows(colMeKader) * n.Value + k.PId, PId: k.PId, Staffel: false, Abschnitt: "", WkNr: "", Strecke: "", Meldezeit: "", Name: k.Name, Jg: k.Jg})));\n'
                  'Set(gMeZ, gMeZ + 100000); Reset(meWer)')
    staffel_neu = ('Collect(colMeStarts, {Z: gMeZ, PId: 0, Staffel: true, Abschnitt: "", WkNr: "", Strecke: "", Meldezeit: "", Name: "", Jg: 0}); Set(gMeZ, gMeZ + 1)')
    speichern = (
        f'Clear(colMeFehler); ForAll(colMeStarts As s, Collect(colMeFehler, {{T: {PRUEFE}}})); RemoveIf(colMeFehler, IsBlank(T));\n'
        'If(!IsEmpty(colMeFehler), Notify(First(colMeFehler).T & If(CountRows(colMeFehler) > 1, " (und " & (CountRows(colMeFehler) - 1) & " weitere)", ""), NotificationType.Error),\n'
        '  CountRows(colMeStarts) > 500, Notify("Mehr als 500 Starts sind nicht vorgesehen.", NotificationType.Error),\n'
        f'  Remove(MeldungStarts, Filter(MeldungStarts, Meldung.Id = {ME}.ID));\n'
        '  ForAll(Sequence(CountRows(colMeStarts)) As i, With({s: Index(colMeStarts, i.Value)}, With({k: LookUp(colMeKader, PId = s.PId), w: LookUp(colMeWkl, Lower(Substitute(Nr, " ", "")) = Lower(Substitute(s.WkNr, " ", "")))},\n'
        f'    Patch(MeldungStarts, Defaults(MeldungStarts), {{Title: "", Meldung: {{Id: {ME}.ID, Value: ""}}, Person: If(s.Staffel || IsBlank(k), Blank(), {{Id: k.PId, Value: k.Sort}}), IstStaffel: s.Staffel,\n'
        '      Name: If(s.Staffel, "", Coalesce(k.Sort, s.Name)), Jahrgang: If(s.Staffel, Blank(), Coalesce(k.Jg, s.Jg)), Abschnitt: Coalesce(w.Abschnitt, s.Abschnitt), WettkampfNr: Coalesce(w.Nr, s.WkNr),\n'
        '      Strecke: Coalesce(w.Strecke, s.Strecke), Meldezeit: If(s.Staffel, "", s.Meldezeit), AttestOk: !s.Staffel && s.PId in colMeAttest.PId, Sortierung: i.Value}))));\n'
        f'  Set(gMeSpeicher, Patch(Meldungen, {ME}, {{Abschnitte: IfError(Value(meKopfAbs.Text), {ME}.Abschnitte), Wettkampfnummern: IfError(Value(meKopfNr.Text), {ME}.Wettkampfnummern),\n'
        '    OhneWk: If(IsEmpty(colMeOhne), "", "[" & Concat(colMeOhne, """" & Substitute(Nr, """", "") & """", ",") & "]"),\n'
        '    AbschnitteAus: If(IsEmpty(Filter(colMeAus, !IsBlank(A))), "", "[" & Concat(Filter(colMeAus, !IsBlank(A)) As x, "{""p"":""" & x.PId & """,""a"":[" & '
        'Concat(Split(x.A, ",") As y, """" & y.Value & """", ",") & "]}", ",") & "]")}));\n'
        f'  UpdateContext({{{ME}: gMeSpeicher}});\n'
        f'  LSV07Protokoll.Run("meldung.starts", "Schwimmen", "Meldungen", Text({ME}.ID), {ME}.Wettkampf.Value & " — " & {ME}.Gruppe.Value, CountRows(colMeStarts) & " Starts gespeichert");\n'
        '  Notify("Meldung gespeichert — " & CountRows(colMeStarts) & " Starts.", NotificationType.Success))')
    tsv = ('Copy(' + t('Schwimmer/in') + ' & Char(9) & "Jahrgang" & Char(9) & "Attest bis Wettkampf" & Char(9) & "Abschnitt" & Char(9) & "WettkampfNr." & Char(9) & "Strecke" & Char(9) & "Meldezeit" & Char(10) &\n'
           '  Concat(colMeStarts As s, If(s.Staffel, "Staffel" & Char(9) & Char(9) & Char(9), With({k: LookUp(colMeKader, PId = s.PId)}, Coalesce(k.Name, s.Name) & Char(9) & If(Coalesce(k.Jg, s.Jg) > 0, Text(Coalesce(k.Jg, s.Jg)), "") & Char(9) & '
           'If(s.PId in colMeAttest.PId, "ja", "nein") & Char(9))) & s.Abschnitt & Char(9) & s.WkNr & Char(9) & s.Strecke & Char(9) & If(s.Staffel, "", s.Meldezeit), Char(10)));\n'
           f'LSV07Protokoll.Run("meldung.export", "Schwimmen", "Meldungen", Text({ME}.ID), {ME}.Wettkampf.Value & " — " & {ME}.Gruppe.Value, "Zwischenablage");\n'
           'Notify("Meldeliste kopiert — in Excel einfügen (Strg+V).", NotificationType.Success)')
    loeschen = (f'If(!ctxMeLoesch, UpdateContext({{ctxMeLoesch: true}}),\n'
                f'  Remove(MeldungStarts, Filter(MeldungStarts, Meldung.Id = {ME}.ID));\n'
                f'  LSV07Protokoll.Run("meldung.delete", "Schwimmen", "Meldungen", Text({ME}.ID), {ME}.Wettkampf.Value & " — " & {ME}.Gruppe.Value, "");\n'
                f'  Remove(Meldungen, {ME}); Back())')
    auswahl = galerie('meWkl', 'colMeWkl', [
        tog('meWklTog', '!(ThisItem.Nr in colMeOhne.Nr)', X='0', Y='2', Width='56', Height='28', DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.Disabled)',
            OnCheck='RemoveIf(colMeOhne, Nr = ThisItem.Nr)', OnUncheck='If(!(ThisItem.Nr in colMeOhne.Nr), Collect(colMeOhne, {Nr: ThisItem.Nr}))'),
        lbl('meWklT', '"Nr. " & ThisItem.Nr & " · " & ThisItem.Strecke & " · Abschnitt " & ThisItem.Abschnitt & If(ThisItem.JgVon > 0 || ThisItem.JgBis > 0, " · Jg. " & If(ThisItem.JgVon > 0, Text(ThisItem.JgVon), "…") & "–" & If(ThisItem.JgBis > 0, Text(ThisItem.JgBis), "…"), "") & " · " & ThisItem.G',
            Size='12', Color=F('Text'), X='62', Y='0', Width='Parent.TemplateWidth - 62', Height='32'),
    ], TemplateSize='32', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 20) * 32')
    abschnitte = 'Distinct(Filter(colMeWkl, Quelle = "dsv7" && !IsBlank(Abschnitt)), Abschnitt)'
    aus = galerie('meAusListe', 'Sort(colMeKader, Sort)', [
        lbl('meAusName', 'ThisItem.Name', Size='13', Color=F('Text'), X='0', Y='0', Width='200', Height='40'),
        cbx('meAusWahl', abschnitte, DisplayFields='["Value"]', SearchFields='["Value"]', SelectMultiple='true', IsSearchable='false', InputTextPlaceholder=t('startet überall'),
            DefaultSelectedItems=f'Filter({abschnitte}, Value in Split(LookUp(colMeAus, PId = ThisItem.PId).A, ",").Value)', X='208', Y='3', Width='Parent.TemplateWidth - 216', Height='34',
            DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)',
            OnChange='RemoveIf(colMeAus, PId = ThisItem.PId); If(!IsEmpty(meAusWahl.SelectedItems), Collect(colMeAus, {PId: ThisItem.PId, A: Concat(meAusWahl.SelectedItems, Value, ",")}))'),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    inhalt = [
        karte('meKopfK', [
            ueberschrift('meKopfT', f'{ME}.Wettkampf.Value & " — " & {ME}.Gruppe.Value'),
            hinweis('meKopfH', 'Text(gMeWk.Von, "dd.mm.yyyy") & " · " & gMeWk.Ort & If(IsBlank(gMeWk.Meldeschluss), "", " · Meldeschluss " & Text(gMeWk.Meldeschluss, "dd.mm.yyyy hh:mm"))'),
            zeile('meKopfZ', [
                lbl('meKopfAbsL', t('Abschnitte'), Size='12', Color=F('TextGrau'), Width='80', Height='36'), txt('meKopfAbs', f'Text({ME}.Abschnitte)', Format='TextFormat.Number', Width='60', Height='36'),
                lbl('meKopfNrL', t('Wettkampfnummern'), Size='12', Color=F('TextGrau'), Width='130', Height='36'), txt('meKopfNr', f'Text({ME}.Wettkampfnummern)', Format='TextFormat.Number', Width='60', Height='36'),
            ], LayoutWrap='true'),
        ]),
        karte('meWklK', [ueberschrift('meWklT2', t('Wettkämpfe, für die gemeldet wird')), auswahl], Visible='!IsEmpty(colMeWkl)'),
        karte('meAusK', [ueberschrift('meAusT', t('Abschnitte, in denen jemand nicht startet')), aus], Visible=f'!IsEmpty({abschnitte})'),
        karte('meStartsK', [
            ueberschrift('meStartsT', '"Starts (" & CountRows(colMeStarts) & ")"'),
            zeilen,
            zeile('meNeuZ', [
                cbx('meWer', 'Sort(colMeKader, Sort)', DisplayFields='["Name"]', SearchFields='["Name"]', SelectMultiple='true', IsSearchable='true', InputTextPlaceholder=t('Schwimmer wählen …'), Width='260', Height='36'),
                txt('meAnzahl', '"1"', Format='TextFormat.Number', Width='50', Height='36', Tooltip=t('Starts je Schwimmer')),
                knopf('meZeilen', t('Zeilen anlegen'), zeilen_neu, art='Zweit', Width='140'),
                knopf('meStaffel', t('+ Staffel'), staffel_neu, art='Zweit', Width='100'),
            ], LayoutWrap='true', Visible=schreiben),
            zeile('meKnoepfe', [
                knopf('meSpeichern', t('Speichern'), speichern, Width='120', Visible=schreiben),
                knopf('meKopieren', t('Für Excel kopieren'), tsv, art='Zweit', Width='170', Visible=darf('schwimmen.meldung.export')),
                knopf('meDruck', t('Druckansicht'), 'Navigate(scrMeldungDruck, ScreenTransition.None)', art='Zweit', Width='130', Visible=darf('schwimmen.meldung.export')),
                knopf('meLoeschen', 'If(ctxMeLoesch, "Wirklich löschen?", "Meldeliste löschen")', loeschen, art='Rot', Width='170',
                      Visible=f'{darf("schwimmen.meldung.delete")} && {DARF_GRUPPE.format(g=ME + ".Gruppe.Id")}'),
            ], LayoutWrap='true'),
            hinweis('meH', t('Änderungen an den Starts werden erst mit „Speichern“ übernommen. Rote Hinweise in einer Zeile verhindern das Speichern.')),
        ]),
    ]
    return seite(p, t('Meldeliste'), inhalt, zurueck='Back()', onvisible='UpdateContext({ctxMeLoesch: false});\n' + LADEN)


def druck():
    """Druckansicht ohne Attest (die Liste geht nach aussen) — über den Browser drucken oder als PDF sichern."""
    p = 'scrMeldungDruck'
    inhalt = [karte('mdK', [
        ueberschrift('mdT', f'"Meldeliste " & {ME}.Wettkampf.Value & " — " & {ME}.Gruppe.Value'),
        lbl('mdKopf', '"Schwimmer/in" & Char(9) & "Jg." & Char(9) & "Abschn." & Char(9) & "Nr." & Char(9) & "Strecke" & Char(9) & "Meldezeit"', Size='12', FontWeight='FontWeight.Semibold', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
        galerie('mdListe', 'colMeStarts', [
            lbl('mdName', 'If(ThisItem.Staffel, "Staffel", Coalesce(LookUp(colMeKader, PId = ThisItem.PId).Name, ThisItem.Name))', Size='12', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth * 0.32', Height='26'),
            lbl('mdJg', 'If(ThisItem.Staffel, "", Text(Coalesce(LookUp(colMeKader, PId = ThisItem.PId).Jg, ThisItem.Jg)))', Size='12', Color=F('Text'), X='Parent.TemplateWidth * 0.32', Y='0', Width='Parent.TemplateWidth * 0.1', Height='26'),
            lbl('mdAbs', 'ThisItem.Abschnitt', Size='12', Color=F('Text'), X='Parent.TemplateWidth * 0.42', Y='0', Width='Parent.TemplateWidth * 0.1', Height='26'),
            lbl('mdNr', 'ThisItem.WkNr', Size='12', Color=F('Text'), X='Parent.TemplateWidth * 0.52', Y='0', Width='Parent.TemplateWidth * 0.1', Height='26'),
            lbl('mdStr', 'ThisItem.Strecke', Size='12', Color=F('Text'), X='Parent.TemplateWidth * 0.62', Y='0', Width='Parent.TemplateWidth * 0.24', Height='26'),
            lbl('mdZeit', 'ThisItem.Meldezeit', Size='12', Color=F('Text'), Align='Align.Right', X='Parent.TemplateWidth * 0.86', Y='0', Width='Parent.TemplateWidth * 0.14', Height='26'),
            rect('mdLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='27', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 27'),
        zeile('mdKn', [knopf('mdDrucken', t('Drucken / als PDF sichern'), 'Print()', Width='220')]),
    ])]
    return seite(p, t('Meldeliste – Druck'), inhalt, zurueck='Back()')


def bauen():
    return [liste(), meldung(), druck()]
