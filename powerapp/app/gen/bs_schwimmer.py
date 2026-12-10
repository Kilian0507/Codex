"""Schwimmer: Bestzeiten (Einfügen aus der Tabelle, Liste, Kopieren, Löschen), Akte (Druck je Person),
Abzeichen (je Mannschaft, Vergabe), Schwimmer-Dokumente."""
from pa import t, lbl, txt, dd, cbx, tog, chk, datum, galerie, rect, icon, bild
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf, darf, menue_punkt, hochladen
from app import SICHT_ALLE

STRECKEN = ['50F', '100F', '200F', '400F', '800F', '1500F', '50B', '100B', '200B', '50R', '100R', '200R', '50S', '100S', '200S', '100L', '200L', '400L']
STRECKEN_TAB = '[' + ', '.join(t(s) for s in STRECKEN) + ']'
# Zeit „m:ss,hh“ / „ss,hh“ → Sekunden (wie im internen Bereich)
SEKUNDEN = ('With({{s: Substitute(Trim({z}), ",", ".")}}, If(IsMatch(s, "^\\d+:\\d{{1,2}}(\\.\\d+)?$"), Value(Left(s, Find(":", s) - 1)) * 60 + Value(Mid(s, Find(":", s) + 1), "en-US"), '
            'IsMatch(s, "^\\d+(\\.\\d+)?$"), Value(s, "en-US"), 0))')
GRUPPEN_SCHWIMMEN = 'Filter(colGruppenSicht, Sparte.Value = "Schwimmen")'
KADER = ('ForAll(Filter(colPG, GId = {g} && Rolle = "Sportler") As m, With({{p: LookUp(Personen, ID = m.PId)}}, '
         '{{PId: m.PId, Name: p.Vorname & " " & p.Nachname, Sort: p.Title, Jg: If(IsBlank(p.Geburtsdatum), 0, Year(p.Geburtsdatum)), Geb: p.Geburtsdatum, DSV: p.DSVID, Notiz: p.Notizen, Aktiv: p.Aktiv}}))')


def bestzeiten():
    p = 'scrBestzeiten'
    menue_punkt(p, 'Bestzeiten', darf('schwimmen.bestzeit.read', 'schwimmen.bestzeit.import'))
    g = 'bzGruppe.Selected'
    items = (f'Sort(Filter(Bestzeiten, Gruppe.Id = {g}.ID && (IsBlank(bzStrecke.Selected.Value) || bzStrecke.Selected.Value = "alle" || Strecke = bzStrecke.Selected.Value)), Sekunden)')
    kopieren = ('Copy("Name" & Char(9) & "Strecke" & Char(9) & "Zeit" & Char(10) & Concat(bzListe.AllItems, Name & Char(9) & Strecke & Char(9) & Zeit, Char(10)));\n'
                'Notify("Kopiert — in Excel einfügen.", NotificationType.Success)')
    loeschen_alle = (f'If(!ctxBzLoesch, UpdateContext({{ctxBzLoesch: true}}), RemoveIf(Bestzeiten, Gruppe.Id = {g}.ID);\n'
                     f'  LSV07Protokoll.Run("bestzeit.loeschen_alle", "Schwimmen", "Bestzeiten", Text({g}.ID), {g}.Title, ""); UpdateContext({{ctxBzLoesch: false}}))')
    # Einfügen: Kopfzeile mit „Name“ in der ersten Spalte, Strecken-Spalten 50F, 100F …
    lesen = (
        'With({zeilen: Filter(ForAll(Split(bzText.Text, Char(10)) As l, {Z: Substitute(l.Value, Char(13), "")}), !IsBlank(Trim(Z)))},\n'
        '  With({kopf: LookUp(zeilen, Lower(Trim(First(Split(Z, Char(9))).Value)) = "name")},\n'
        '    If(IsBlank(kopf), Notify("Kopfzeile mit „Name“ als erster Spalte nicht gefunden — bitte ganze Tabelle mit Überschrift kopieren.", NotificationType.Error); Clear(colBzImp),\n'
        '      With({sp: Filter(ForAll(Sequence(CountRows(Split(kopf.Z, Char(9)))) As i, {Nr: i.Value, S: Trim(Index(Split(kopf.Z, Char(9)), i.Value).Value)}), S in ' + STRECKEN_TAB + ')},\n'
        '        If(IsEmpty(sp), Notify("Keine Strecken-Spalten erkannt (50F, 100F, 50B …).", NotificationType.Error); Clear(colBzImp),\n'
        '          ClearCollect(colBzImp, ForAll(Filter(zeilen, Z <> kopf.Z && !IsBlank(Trim(First(Split(Z, Char(9))).Value))) As r,\n'
        '            With({c: Split(r.Z, Char(9))}, With({roh: Trim(First(c).Value)},\n'
        '              With({jg: If(IsMatch(roh, ".*\\(\\d{4}\\)\\s*$"), Value(Mid(roh, Find("(", roh) + 1, 4)), 0), nm: Trim(If(IsMatch(roh, ".*\\(\\d{4}\\)\\s*$"), Left(roh, Find("(", roh) - 1), roh))},\n'
        '                With({kand: Filter(colBzPers, (Lower(Name) = Lower(nm) || Lower(Sort) = Lower(nm) || Lower(Substitute(Sort, ",", "")) = Lower(nm)) && (jg = 0 || Jg = 0 || Jg = jg))},\n'
        '                  {Roh: roh, Name: nm, Jg: jg, PId: If(CountRows(kand) = 1, First(kand).PId, 0), Treffer: CountRows(kand),\n'
        '                   Zeiten: Concat(Filter(sp As s, CountRows(c) >= s.Nr && !(Trim(Index(c, s.Nr).Value) in ["", "0"])) As s, s.S & "=" & Trim(Index(c, s.Nr).Value), ";")})))))))))))')
    personen_laden = ('ClearCollect(colBzPers, ForAll(Filter(Personen, Aktiv = true) As q, {PId: q.ID, Name: q.Vorname & " " & q.Nachname, Sort: q.Title, '
                      'Jg: If(IsBlank(q.Geburtsdatum), 0, Year(q.Geburtsdatum))}))')
    einspielen = (
        'ForAll(Filter(colBzImp, PId > 0 && !IsBlank(Zeiten)) As r,\n'
        '  RemoveIf(Bestzeiten, Person.Id = r.PId);\n'
        '  With({gid: First(Filter(colPG, PId = r.PId && Rolle = "Sportler")).GId},\n'
        '    ForAll(Split(r.Zeiten, ";") As z, With({s: Left(z.Value, Find("=", z.Value) - 1), roh: Mid(z.Value, Find("=", z.Value) + 1)},\n'
        '      Patch(Bestzeiten, Defaults(Bestzeiten), {Title: "", Person: {Id: r.PId, Value: r.Name}, Gruppe: If(IsBlank(gid), Blank(), {Id: gid, Value: ""}), Name: r.Name,\n'
        f'        Strecke: s, Zeit: roh, Sekunden: {SEKUNDEN.format(z="roh")}, ImportiertAm: Now()}})))));\n'
        'LSV07Protokoll.Run("bestzeit.import", "Schwimmen", "Bestzeiten", "", Text(CountRows(Filter(colBzImp, PId > 0))) & " Schwimmer", "Einfügen");\n'
        'Notify("Bestzeiten von " & CountRows(Filter(colBzImp, PId > 0 && !IsBlank(Zeiten))) & " Schwimmern übernommen (vorhandene ersetzt).", NotificationType.Success); Clear(colBzImp); Reset(bzText)')
    inhalt = [
        karte('bzK', [
            zeile('bzWahl', [
                cbx('bzGruppe', GRUPPEN_SCHWIMMEN, DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                    DefaultSelectedItems=f'FirstN({GRUPPEN_SCHWIMMEN}, 1)', Width='220', Height='36'),
                dd('bzStrecke', '["alle", ' + STRECKEN_TAB[1:], Default='"alle"', Width='110', Height='36'),
                knopf('bzKopieren', t('Für Excel kopieren'), kopieren, art='Zweit', Width='160'),
                knopf('bzAlleWeg', 'If(ctxBzLoesch, "Wirklich alle löschen?", "Alle der Mannschaft löschen")', loeschen_alle, art='Rot', Width='230', Visible=darf('schwimmen.bestzeit.delete_all')),
            ], LayoutWrap='true'),
            galerie('bzListe', items, [
                lbl('bzZ1', 'ThisItem.Name & " · " & ThisItem.Strecke', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 160', Height='36'),
                lbl('bzZeit', 'ThisItem.Zeit', Size='13', FontWeight='FontWeight.Semibold', Align='Align.Right', Color=F('Text'), X='Parent.TemplateWidth - 150', Y='0', Width='100', Height='36'),
                icon('bzWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='4', Width='28', Height='28', Visible=darf('schwimmen.bestzeit.delete'), AccessibleLabel=t('Bestzeit löschen'),
                     OnSelect='Remove(Bestzeiten, ThisItem)'),
            ], TemplateSize='36', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 20) * 36'),
            hinweis('bzLeer', t('Keine Bestzeiten.'), Visible='IsEmpty(bzListe.AllItems)'),
        ]),
        karte('bzImpK', [
            ueberschrift('bzImpT', t('Bestzeiten einfügen')),
            hinweis('bzImpH', t('Die Bestzeitenliste (z. B. aus dem Vereinsprogramm) samt Überschriftenzeile kopieren und hier einfügen. Erste Spalte „Name“ (gern „Vorname Nachname (Jahrgang)“), '
                                'dann Spalten 50F, 100F, 50B … Je erkanntem Schwimmer werden seine bisherigen Bestzeiten ersetzt.')),
            txt('bzText', '""', Mode='TextMode.MultiLine', Height='160', Width='Parent.Width - 32'),
            zeile('bzImpKn', [
                knopf('bzLesen', t('Vorschau'), personen_laden + ';\n' + lesen, art='Zweit', Width='120'),
                knopf('bzEinspielen', '"Übernehmen (" & CountRows(Filter(colBzImp, PId > 0 && !IsBlank(Zeiten))) & ")"', einspielen, art='Gruen', Width='170',
                      DisplayMode='If(CountRows(Filter(colBzImp, PId > 0)) > 0, DisplayMode.Edit, DisplayMode.Disabled)'),
            ]),
            galerie('bzImpListe', 'colBzImp', [
                lbl('bzImpZ1', 'ThisItem.Roh & " → " & If(ThisItem.PId > 0, LookUp(colBzPers, PId = ThisItem.PId).Sort, If(ThisItem.Treffer > 1, "mehrdeutig — bitte zuordnen", "unbekannt"))',
                    Size='12', Color=f'If(ThisItem.PId > 0, {F("Text")}, {F("Rot")})', X='0', Y='0', Width='Parent.TemplateWidth - 230', Height='40'),
                cbx('bzImpWer', 'Sort(colBzPers, Sort)', DisplayFields='["Sort"]', SearchFields='["Sort"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('zuordnen …'),
                    X='Parent.TemplateWidth - 224', Y='3', Width='220', Height='34', OnChange='Patch(colBzImp, ThisItem, {PId: Coalesce(bzImpWer.Selected.PId, 0)})'),
            ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 15) * 40', Visible='!IsEmpty(colBzImp)'),
        ], Visible=darf('schwimmen.bestzeit.import')),
    ]
    return seite(p, t('Bestzeiten'), inhalt, onvisible='UpdateContext({ctxBzLoesch: false}); Clear(colBzImp)')


def akte():
    p = 'scrAkte'
    menue_punkt(p, 'Akte', darf('schwimmen.akte.read'))
    g, von, bis = 'akGruppe.Selected', 'akVon.SelectedDate', 'akBis.SelectedDate'
    laden = (
        f'ClearCollect(colAkPers, {KADER.format(g=g + ".ID")}); RemoveIf(colAkPers, !Aktiv);\n'
        f'ClearCollect(colAkSess, ForAll(Filter(Anwesenheit, Gruppe.Id = {g}.ID && Datum >= {von} && Datum <= {bis}), {{SId: ID}}));\n'
        'Clear(colAkE); ForAll(colAkSess As s, Collect(colAkE, ForAll(Filter(AnwesenheitEintrag, Anwesenheit.Id = s.SId && Rolle.Value = "Sportler"), {PId: Person.Id, Status: Status.Value})));\n'
        'With({ids: Concat(colAkPers, Text(PId), ",")},\n'
        f'  With({{a: LSV07Attest.Run("liste", ids, Text({bis}, "yyyy-mm-dd")), k: LSV07Kontakte.Run(ids)}},\n'
        '    ClearCollect(colAkAttest, IfError(ForAll(Table(ParseJSON(a.liste)) As x, {PId: Value(x.Value.p), Bis: DateValue(Text(x.Value.bis))}), Table({PId: -1, Bis: Today()})));\n'
        '    ClearCollect(colAkKontakt, IfError(ForAll(Table(ParseJSON(k.kontakte)) As x, {PId: Value(x.Value.p), Name: Text(x.Value.name), Telefon: Text(x.Value.telefon), EMail: Text(x.Value.email)}), '
        'Table({PId: -1, Name: "", Telefon: "", EMail: ""})))));\n'
        f'ClearCollect(colAkWk, ForAll(Filter(Meldungen, Gruppe.Id = {g}.ID) As m, With({{w: LookUp(Wettkaempfe, ID = m.Wettkampf.Id)}}, {{MId: m.ID, Name: w.Title, Von: w.Von}})));\n'
        f'RemoveIf(colAkWk, Von < {von} || Von > {bis});\n'
        'Clear(colAkStarts); ForAll(colAkWk As w, Collect(colAkStarts, ForAll(Filter(MeldungStarts, Meldung.Id = w.MId && !IstStaffel), {PId: Person.Id, Wk: w.Name, Strecke: Strecke, Zeit: Meldezeit})));\n'
        'Clear(colAkBz); ForAll(colAkPers As q, Collect(colAkBz, ForAll(Filter(Bestzeiten, Person.Id = q.PId), {PId: Person.Id, Strecke: Strecke, Zeit: Zeit})));\n'
        f'LSV07Protokoll.Run("akte.ansehen", "Schwimmen", "Akte", Text({g}.ID), {g}.Title, Text({von}, "dd.mm.yyyy") & "–" & Text({bis}, "dd.mm.yyyy"))')
    attest = ('With({a: LookUp(colAkAttest, PId = ThisItem.PId)}, If(IsBlank(a), "kein Attest", If(a.Bis < Today(), "abgelaufen (" & Text(a.Bis, "dd.mm.yyyy") & ")", '
              'If(a.Bis < DateAdd(Today(), 30, TimeUnit.Days), "läuft ab am " & Text(a.Bis, "dd.mm.yyyy"), "gültig bis " & Text(a.Bis, "dd.mm.yyyy")))))')
    karte_person = [
        lbl('akName', 'ThisItem.Name', Size='16', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='8', Width='Parent.TemplateWidth - 24', Height='26'),
        lbl('akStamm', '"Geboren " & Text(ThisItem.Geb, "dd.mm.yyyy") & If(IsBlank(ThisItem.DSV), "", " · DSV-ID " & ThisItem.DSV) & " · Mannschaften: " & '
            'Concat(Filter(colGruppen, ID in Filter(colPG, PId = ThisItem.PId).GId), Title, ", ")', Size='12', Color=F('TextGrau'), X='12', Y='36', Width='Parent.TemplateWidth - 24', Height='20'),
        lbl('akAttest', '"Attest: " & ' + attest, Size='12', Color=F('Text'), X='12', Y='58', Width='Parent.TemplateWidth - 24', Height='20'),
        lbl('akKontakt', 'With({k: LookUp(colAkKontakt, PId = ThisItem.PId)}, "Kontakt: " & If(IsBlank(k), "—", k.Name & " · " & k.Telefon & If(IsBlank(k.EMail), "", " · " & k.EMail)))',
            Size='12', Color=F('Text'), X='12', Y='80', Width='Parent.TemplateWidth - 24', Height='20'),
        lbl('akAnw', 'With({e: Filter(colAkE, PId = ThisItem.PId)}, "Anwesenheit: " & CountRows(Filter(e, Status = "anwesend")) & " von " & CountRows(colAkSess) & " Trainings · entschuldigt " & '
            'CountRows(Filter(e, Status = "entschuldigt")) & If(CountRows(colAkSess) = 0, "", " (" & Text(CountRows(Filter(e, Status = "anwesend")) / CountRows(colAkSess), "0 %") & ")"))',
            Size='12', Color=F('Text'), X='12', Y='102', Width='Parent.TemplateWidth - 24', Height='20'),
        lbl('akWk', '"Wettkämpfe: " & Coalesce(Concat(Filter(colAkStarts, PId = ThisItem.PId), Wk & " " & Strecke & If(IsBlank(Zeit), "", " (" & Zeit & ")"), "; "), "—")',
            Size='12', Color=F('Text'), X='12', Y='124', Width='Parent.TemplateWidth - 24', Height='38'),
        lbl('akBz', '"Bestzeiten: " & Coalesce(Concat(Filter(colAkBz, PId = ThisItem.PId), Strecke & " " & Zeit, " · "), "—")', Size='12', Color=F('Text'),
            X='12', Y='164', Width='Parent.TemplateWidth - 24', Height='38'),
        lbl('akNotiz', '"Kommentar: " & Coalesce(ThisItem.Notiz, "—")', Size='12', Color=F('Text'), X='12', Y='204', Width='Parent.TemplateWidth - 24', Height='38'),
        rect('akLinie', Fill=F('Linie'), Height='2', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 2'),
    ]
    inhalt = [
        karte('akK', [
            zeile('akWahl', [
                cbx('akGruppe', GRUPPEN_SCHWIMMEN, DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', DefaultSelectedItems=f'FirstN({GRUPPEN_SCHWIMMEN}, 1)', Width='220', Height='36'),
                datum('akVon', 'Coalesce(LookUp(Saisons, Aktiv = true).Start, Date(Year(Today()), 1, 1))', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
                datum('akBis', 'Today()', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
                knopf('akLaden', t('Laden'), laden, Width='100'),
                knopf('akDruck', t('Drucken / PDF'), 'Print()', art='Zweit', Width='140'),
            ], LayoutWrap='true'),
            hinweis('akH', t('Vertraulich: Attest und Kontakt kommen über einen Ablauf, der das Recht prüft und den Zugriff protokolliert.')),
            galerie('akListe', 'Sort(colAkPers, Sort)', karte_person, TemplateSize='250', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 250'),
        ]),
    ]
    return seite(p, t('Akte'), inhalt, onvisible='Clear(colAkPers)')


def abzeichen():
    p = 'scrAbzeichen'
    menue_punkt(p, 'Abzeichen', darf('schwimmen.abzeichen.verwalten', 'schwimmen.mannschaft.read'))
    g = 'azGruppe.Selected'
    verwalten = f'({darf("schwimmen.abzeichen.verwalten")} && ({SICHT_ALLE} || {g}.ID in colMeineGruppen.GruppeId))'
    laden = (f'ClearCollect(colAzPers, {KADER.format(g=g + ".ID")}); RemoveIf(colAzPers, !Aktiv);\n'
             f'ClearCollect(colAzIds, ForAll(Filter(Abzeichen, Gruppe.Id = {g}.ID), {{AId: ID}}));\n'
             'ClearCollect(colAzVg, Filter(AbzeichenVergabe, Abzeichen.Id in colAzIds.AId))')   # „Abzeichen“ ist in AbzeichenVergabe auch eine Spalte
    neu = (f'If(IsBlank(Trim(azName.Text)), Notify("Bitte einen Namen eingeben.", NotificationType.Warning),\n'
           f'  Patch(Abzeichen, Defaults(Abzeichen), {{Title: Trim(azName.Text), Gruppe: {{Id: {g}.ID, Value: {g}.Title}}, Sortierung: CountRows(Filter(Abzeichen, Gruppe.Id = {g}.ID)) + 1}});\n'
           '  Reset(azName))')
    vergeben = (f'With({{a: azAbz.Selected}}, If(IsBlank(a), Notify("Bitte zuerst oben ein Abzeichen wählen.", NotificationType.Warning),\n'
                '  If(IsBlank(LookUp(colAzVg, Abzeichen.Id = a.ID && Person.Id = ThisItem.PId)),\n'
                '    Collect(colAzVg, Patch(AbzeichenVergabe, Defaults(AbzeichenVergabe), {Title: "", Abzeichen: {Id: a.ID, Value: a.Title}, Person: {Id: ThisItem.PId, Value: ThisItem.Sort}, VergebenAm: azDatum.SelectedDate})),\n'
                '    Remove(AbzeichenVergabe, LookUp(colAzVg, Abzeichen.Id = a.ID && Person.Id = ThisItem.PId)); RemoveIf(colAzVg, Abzeichen.Id = a.ID && Person.Id = ThisItem.PId))))')
    inhalt = [
        karte('azK', [
            cbx('azGruppe', GRUPPEN_SCHWIMMEN, DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', DefaultSelectedItems=f'FirstN({GRUPPEN_SCHWIMMEN}, 1)',
                Width='220', Height='36', OnChange=laden),
            galerie('azListe', f'Sort(Filter(Abzeichen, Gruppe.Id = {g}.ID), Sortierung)', [
                rect('azRahmen', Fill=f'If(azAbz.Selected.ID = ThisItem.ID, {F("PrimaerHell")}, {F("Karte")})', BorderColor=F('Linie'), BorderThickness='1', X='2', Y='2', Width='Parent.TemplateWidth - 4', Height='Parent.TemplateHeight - 4'),
                bild('azBild', 'ThisItem.Bild', X='10', Y='8', Width='Parent.TemplateWidth - 20', Height='70'),
                lbl('azTitel', 'ThisItem.Title & " (" & CountRows(Filter(colAzVg, Abzeichen.Id = ThisItem.ID)) & ")"', Size='12', Align='Align.Center', Color=F('Text'), X='4', Y='80', Width='Parent.TemplateWidth - 8', Height='36'),
                icon('azWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 30', Y='4', Width='24', Height='24', Visible=verwalten, AccessibleLabel=t('Abzeichen löschen'),
                     OnSelect='RemoveIf(AbzeichenVergabe, Abzeichen.Id = ThisItem.ID); Remove(Abzeichen, ThisItem)'),
            ], WrapCount='Max(1, RoundDown(Parent.Width / 150, 0))', TemplateSize='120', TemplatePadding='0', Width='Parent.Width - 32',
                Height='Max(1, RoundUp(CountRows(Self.AllItems) / Self.WrapCount, 0)) * 120'),
            cbx('azAbz', f'Sort(Filter(Abzeichen, Gruppe.Id = {g}.ID), Sortierung)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                InputTextPlaceholder=t('Abzeichen zum Vergeben wählen …'), Width='260', Height='36'),
            zeile('azNeuZ', [txt('azName', '""', HintText=t('Neues Abzeichen'), Width='220', Height='36'), knopf('azPlus', t('Anlegen'), neu, Width='100')], Visible=verwalten),
            lbl('azBildL', t('Bild zum gewählten Abzeichen hochladen:'), Size='12', Color=F('TextGrau'), Height='22', Width='300', Visible=f'{verwalten} && !IsBlank(azAbz.Selected)'),
            hochladen('azBildH', 'Abzeichen', 'azAbz.Selected.ID', '"bild"', sichtbar=f'{verwalten} && !IsBlank(azAbz.Selected)'),
        ]),
        karte('azVK', [
            zeile('azVKopf', [ueberschrift('azVT', '"Vergabe: " & Coalesce(azAbz.Selected.Title, "—")', FillPortions='1'),
                              datum('azDatum', 'Today()', Width='160', Height='36', Format='DateTimeFormat.ShortDate')]),
            galerie('azPers', 'Sort(colAzPers, Sort)', [
                lbl('azPName', 'ThisItem.Name & If(ThisItem.Jg > 0, " (" & ThisItem.Jg & ")", "")', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 200', Height='40'),
                lbl('azPHat', 'With({v: LookUp(colAzVg, Abzeichen.Id = azAbz.Selected.ID && Person.Id = ThisItem.PId)}, If(IsBlank(v), "", "seit " & Text(v.VergebenAm, "dd.mm.yyyy")))',
                    Size='12', Color=F('Gruen'), X='Parent.TemplateWidth - 190', Y='0', Width='110', Height='40'),
                knopf('azPKnopf', 'If(IsBlank(LookUp(colAzVg, Abzeichen.Id = azAbz.Selected.ID && Person.Id = ThisItem.PId)), "Vergeben", "Entziehen")', vergeben, art='Zweit',
                      X='Parent.TemplateWidth - 80', Y='4', Width='76', Height='32', Size='11', Visible=verwalten),
            ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
        ]),
    ]
    return seite(p, t('Abzeichen'), inhalt, onvisible=laden)


def dokumente():
    p = 'scrSchwimmerDokumente'
    menue_punkt(p, 'Schwimmer-Dokumente', darf('schwimmen.datei.read', 'schwimmen.datei.upload'))
    wer = 'sdPerson.Selected'
    personen = ('Sort(Filter(Personen As q, q.Aktiv = true && (' + SICHT_ALLE + ' || q.ID in Filter(colPG, GId in colMeineGruppen.GruppeId).PId)), Title)')
    inhalt = [karte('sdK', [
        cbx('sdPerson', personen, DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Schwimmer suchen …'),
            Width='Min(Parent.Width - 32, 400)', Height='36'),
        galerie('sdListe', f'Filter(SchwimmerDokumente, Person.Id = {wer}.ID)', [
            lbl('sdName', "ThisItem.'File name with extension' & If(IsBlank(ThisItem.Art), \"\", \" · \" & ThisItem.Art) & If(IsBlank(ThisItem.Kommentar), \"\", \" — \" & ThisItem.Kommentar)",
                Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40', OnSelect="Launch(ThisItem.'Link to item')"),
            icon('sdWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=darf('schwimmen.datei.delete'), AccessibleLabel=t('Dokument löschen'),
                 OnSelect=f"Remove(SchwimmerDokumente, ThisItem); LSV07Protokoll.Run(\"datei.loeschen\", \"Schwimmen\", \"SchwimmerDokumente\", Text({wer}.ID), {wer}.Title, ThisItem.'File name with extension')"),
        ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40', Visible=f'!IsBlank({wer})'),
        hinweis('sdH', t('Atteste werden nicht als Datei abgelegt — dort zählt nur das Ablaufdatum (siehe Person).')),
        zeile('sdArtZ', [txt('sdArt', '""', HintText=t('Art (z. B. Einverständnis)'), Width='240', Height='36')], Visible=f'!IsBlank({wer}) && {darf("schwimmen.datei.upload")}'),
        hochladen('sdDok', 'SchwimmerDokumente', f'{wer}.ID', 'sdArt.Text', sichtbar=f'!IsBlank({wer}) && {darf("schwimmen.datei.upload")}'),
    ])]
    return seite(p, t('Schwimmer-Dokumente'), inhalt)


def bauen():
    return [bestzeiten(), akte(), abzeichen(), dokumente()]
