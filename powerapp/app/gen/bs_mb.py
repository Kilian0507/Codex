"""Mannschaftsbuch (Schwimmen): Anwesenheit mit sechs Zuständen und Verspätung, Dokumentation,
Vermerke und Aufgaben, Bahnenbelegung, Trainer abrechnen, Statistik.

Wie im internen Bereich: Ein gesetzter Zustand wandert zusätzlich in die Anwesenheit
(auf drei Zustände heruntergebrochen); steht im Buch nichts, gilt die Anwesenheit als Altbestand."""
from pa import t, lbl, txt, dd, cbx, tog, chk, datum, galerie, rect, icon, timer
from stil import F, seite, karte, zeile, ueberschrift, hinweis, knopf, darf, menue_punkt
from app import SICHT_ALLE
from bs_training import SAISON_AM

G = 'mbGruppe.Selected'
D = 'mbDatum.SelectedDate'
ZUSTAENDE = [('anwesend', 'da', 'Gruen'), ('abwesend', 'fehlt', 'Rot'), ('entschuldigt', 'entsch.', 'Gelb'),
             ('krank', 'krank', 'Gelb'), ('beurlaubt', 'Urlaub', 'Gelb'), ('unentschuldigt', 'unentsch.', 'Rot')]
NEU_ZU_ALT = 'Switch({s}, "krank", "entschuldigt", "beurlaubt", "entschuldigt", "unentschuldigt", "abwesend", {s})'
VERMERK_ARTEN = 'Table({W: "ziel", T: "Trainingsziel"}, {W: "hinweis", T: "Hinweis"}, {W: "sonstiges", T: "Sonstiges"})'
AUFGABE_ARTEN = 'Table({W: "material", T: "Sachen nicht mitgebracht"}, {W: "bank", T: "Auf der Bank gesessen"}, {W: "sonstiges", T: "Sonstiger Vermerk"})'
SCHREIBEN = f'({darf("mannschaftsbuch.edit")} && !IsBlank({G}) && ({SICHT_ALLE} || {G}.ID in colMeineGruppen.GruppeId))'

LADEN = f'''If(IsBlank({G}), Clear(colMBListe),
  Set(gMBTag, LookUp(MBTag, Gruppe.Id = {G}.ID && Datum = {D}));
  Set(gMBSess, First(Filter(Anwesenheit, Gruppe.Id = {G}.ID && Datum = {D})));
  ClearCollect(colMBAnw, ForAll(Filter(MBAnwesenheit, Tag.Id = Coalesce(gMBTag.ID, -1)), {{MId: ID, PId: Person.Id, Status: Status.Value, Spaet: Coalesce(Verspaetung, 0), Grund: VerspaetungGrund}}));
  ClearCollect(colMBAlt, ForAll(Filter(AnwesenheitEintrag, Anwesenheit.Id = Coalesce(gMBSess.ID, -1)), {{EId: ID, PId: Person.Id, Rolle: Rolle.Value, Status: Status.Value}}));
  ClearCollect(colMBEint, ForAll(Filter(MBEintrag, Tag.Id = Coalesce(gMBTag.ID, -1)), {{XId: ID, PId: Person.Id, Art: Art.Value, Kategorie: Kategorie, Text: Text, Erledigt: Erledigt, Von: 'Created By'.DisplayName}}));
  ClearCollect(colMBListe, ForAll(Filter(colPG, GId = {G}.ID && Rolle = "Sportler") As m,
    With({{p: LookUp(Personen, ID = m.PId), b: LookUp(colMBAnw, PId = m.PId), a: LookUp(colMBAlt, PId = m.PId && Rolle = "Sportler")}},
      {{PId: m.PId, Name: p.Title, Aktiv: p.Aktiv, MId: b.MId, Status: Coalesce(b.Status, a.Status, ""), Alt: IsBlank(b) && !IsBlank(a), Spaet: Coalesce(b.Spaet, 0), Grund: b.Grund}})));
  RemoveIf(colMBListe, !Aktiv);
  ClearCollect(colMBTrFest, ForAll(Filter(colPG, GId = {G}.ID && Rolle = "Trainer"), {{PId: PId, Springer: false}}));
  ClearCollect(colMBTrRoh, colMBTrFest,
    ForAll(Filter(Springer, Datum = {D} && Trainingszeit.Id = Coalesce(gMBSess.Trainingszeit.Id, -1) && !(Person.Id in colMBTrFest.PId)), {{PId: Person.Id, Springer: true}}));
  ClearCollect(colMBTrainer, ForAll(colMBTrRoh As x, With({{p: LookUp(Personen, ID = x.PId)}}, {{PId: x.PId, Name: p.Title, Springer: x.Springer, Abgerechnet: LookUp(colMBAlt, PId = x.PId && Rolle = "Trainer").Status = "anwesend"}})));
  ClearCollect(colBahnen, IfError(ForAll(Table(ParseJSON(gMBTag.Bahnen).bahnen) As b, {{Name: Text(b.Value.name), PIds: Concat(Table(b.Value.schwimmer), Coalesce(IfError(Text(Value(ThisRecord.Value)), ""), IfError(Text(Value(ThisRecord.Value.Value)), "")), ",")}}), Table()));
  RemoveIf(colBahnen, IsBlank(Name) && IsBlank(PIds)))'''

NEU_LADEN = 'Set(gMBLaden, false); Set(gMBLaden, true)'

TAG = (f'If(IsBlank(gMBTag), Set(gMBTag, Patch(MBTag, Defaults(MBTag), {{Title: "", Gruppe: {{Id: {G}.ID, Value: {G}.Title}}, Datum: {D}, Dokumentation: "", Bahnen: ""}})))')
# Termin der Anwesenheit (für die Spiegelung), Trainingszeit des Wochentags, falls vorhanden
SESS = (f'If(IsBlank(gMBSess), With({{z: First(Filter(Trainingszeiten, Gruppe.Id = {G}.ID && Wochentag = Weekday({D}, StartOfWeek.Monday) && Saison.Id = {SAISON_AM.format(d=D)}.ID))}},\n'
        f'  Set(gMBSess, Patch(Anwesenheit, Defaults(Anwesenheit), {{Title: "", Gruppe: {{Id: {G}.ID, Value: {G}.Title}}, Trainingszeit: If(IsBlank(z), Blank(), {{Id: z.ID, Value: ""}}), Datum: {D}, Ausgefallen: false}}))))')


def spiegeln(pid, name, rolle, status):
    """Zustand in die Anwesenheit übernehmen (drei Zustände)."""
    return (f'{SESS};\n'
            f'With({{alt: LookUp(AnwesenheitEintrag, Anwesenheit.Id = gMBSess.ID && Person.Id = {pid})}},\n'
            f'  If(IsBlank(alt), Patch(AnwesenheitEintrag, Defaults(AnwesenheitEintrag), {{Title: "", Anwesenheit: {{Id: gMBSess.ID, Value: ""}}, Person: {{Id: {pid}, Value: {name}}}, Rolle: {{Value: {t(rolle)}}}, Status: {{Value: {status}}}}}),\n'
            f'    Patch(AnwesenheitEintrag, alt, {{Status: {{Value: {status}}}}})))')


def status_setzen(s):
    return (f'{TAG};\n'
            f'With({{e: If(IsBlank(ThisItem.MId), Patch(MBAnwesenheit, Defaults(MBAnwesenheit), {{Title: "", Tag: {{Id: gMBTag.ID, Value: ""}}, Person: {{Id: ThisItem.PId, Value: ThisItem.Name}}, Status: {{Value: {t(s)}}}, Verspaetung: 0}}),\n'
            f'    Patch(MBAnwesenheit, LookUp(MBAnwesenheit, ID = ThisItem.MId), {{Status: {{Value: {t(s)}}}}}))}},\n'
            f'  If(IsError(e), Notify("Speichern fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
            f'    Patch(colMBListe, ThisItem, {{Status: {t(s)}, MId: e.ID, Alt: false}});\n'
            f'    {spiegeln("ThisItem.PId", "ThisItem.Name", "Sportler", NEU_ZU_ALT.format(s=t(s)))}))')


def buch():
    p = 'scrMannschaftsbuch'
    menue_punkt(p, 'Mannschaftsbuch', darf('mannschaftsbuch.read', 'mannschaftsbuch.edit'))
    knoepfe = []
    for i, (s, kurz, farbe) in enumerate(ZUSTAENDE):
        sicht = 'true' if i < 3 else 'ctxMBAlle'
        pos = f'Parent.TemplateWidth - {6 - i} * 64' if i >= 3 else f'Parent.TemplateWidth - If(ctxMBAlle, {6 - i}, {3 - i}) * 64'
        knoepfe.append(lbl(f'mbK{i}', t(kurz), Align='Align.Center', Size='11', X=pos, Y='8', Width='60', Height='34', Visible=sicht,
                           Fill=f'If(ThisItem.Status = {t(s)}, If(ThisItem.Alt, ColorFade({F(farbe)}, 40%), {F(farbe)}), {F(farbe + "Hell")})',
                           Color=f'If(ThisItem.Status = {t(s)}, {F("Weiss")}, {F(farbe)})',
                           RadiusTopLeft='6', RadiusTopRight='6', RadiusBottomLeft='6', RadiusBottomRight='6',
                           DisplayMode=f'If({SCHREIBEN}, DisplayMode.Edit, DisplayMode.Disabled)', AccessibleLabel=f'ThisItem.Name & ": {s}"',
                           OnSelect=f'If({SCHREIBEN}, {status_setzen(s)})'))
    spaet = (f'{TAG};\n'
             'With({m: Value(Coalesce(mbSpaetMin.Text, "0"))},\n'
             '  With({e: If(IsBlank(ThisItem.MId), Patch(MBAnwesenheit, Defaults(MBAnwesenheit), {Title: "", Tag: {Id: gMBTag.ID, Value: ""}, Person: {Id: ThisItem.PId, Value: ThisItem.Name}, Status: {Value: "anwesend"}, Verspaetung: m, VerspaetungGrund: mbSpaetGrund.Text}),\n'
             '      Patch(MBAnwesenheit, LookUp(MBAnwesenheit, ID = ThisItem.MId), {Verspaetung: m, VerspaetungGrund: mbSpaetGrund.Text}))},\n'
             '    If(IsError(e), Notify("Speichern fehlgeschlagen.", NotificationType.Error), Patch(colMBListe, ThisItem, {MId: e.ID, Spaet: m, Grund: mbSpaetGrund.Text, Status: e.Status.Value, Alt: false}))))')
    liste = galerie('mbListe', 'Sort(colMBListe, Name)', [
        lbl('mbName', 'ThisItem.Name & If(ThisItem.Alt, " (aus Anwesenheit)", "")', Size='14', Color=F('Text'), X='8', Y='4', Width='Parent.TemplateWidth - If(ctxMBAlle, 400, 210)', Height='24'),
        lbl('mbSpaetAnz', 'If(ThisItem.Spaet > 0, ThisItem.Spaet & " min zu spät" & If(IsBlank(ThisItem.Grund), "", " (" & ThisItem.Grund & ")"), "")', Size='11', Color=F('Gelb'),
            X='8', Y='28', Width='Parent.TemplateWidth - If(ctxMBAlle, 400, 210)', Height='18', OnSelect='UpdateContext({ctxMBSpaet: If(ctxMBSpaet = ThisItem.PId, 0, ThisItem.PId)})'),
        icon('mbSpaetIcon', 'Clock', Color=F('TextGrau'), X='Parent.TemplateWidth - If(ctxMBAlle, 6, 3) * 64 - 36', Y='12', Width='28', Height='28', Visible=SCHREIBEN,
             OnSelect='UpdateContext({ctxMBSpaet: If(ctxMBSpaet = ThisItem.PId, 0, ThisItem.PId)})', Tooltip=t('Verspätung'), AccessibleLabel=t('Verspätung eintragen')),
        txt('mbSpaetMin', 'If(ThisItem.Spaet > 0, Text(ThisItem.Spaet), "")', Format='TextFormat.Number', HintText=t('Minuten'), X='8', Y='52', Width='90', Height='32', Visible='ctxMBSpaet = ThisItem.PId'),
        txt('mbSpaetGrund', 'Coalesce(ThisItem.Grund, "")', HintText=t('Grund'), X='106', Y='52', Width='Parent.TemplateWidth - 230', Height='32', Visible='ctxMBSpaet = ThisItem.PId'),
        knopf('mbSpaetOk', t('OK'), spaet + '; UpdateContext({ctxMBSpaet: 0})', X='Parent.TemplateWidth - 112', Y='52', Width='100', Height='32', Visible='ctxMBSpaet = ThisItem.PId'),
        rect('mbLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
    ] + knoepfe, TemplateSize='If(ctxMBSpaet = 0, 52, 92)', TemplatePadding='0', Width='Parent.Width - 32',
        Height='Max(CountRows(Self.AllItems), 1) * Self.TemplateHeight')
    # Beim Bearbeiten einer Verspätung werden alle Zeilen 40 Punkte höher (Eingabe unten in der Zeile).

    trainer = galerie('mbTrainer', 'Sort(colMBTrainer, Name)', [
        lbl('mbTrName', 'ThisItem.Name & If(ThisItem.Springer, " (Springer)", "")', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 150', Height='44'),
        knopf('mbTrAbr', 'If(ThisItem.Abgerechnet, "abgerechnet ✓", "Abrechnen")',
              f'With({{s: If(ThisItem.Abgerechnet, "abwesend", "anwesend")}}, {spiegeln("ThisItem.PId", "ThisItem.Name", "Trainer", "s")}; Patch(colMBTrainer, ThisItem, {{Abgerechnet: s = "anwesend"}}))',
              art='Zweit', X='Parent.TemplateWidth - 140', Y='6', Width='132', Height='32', Size='12', Visible=SCHREIBEN),
    ], TemplateSize='44', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 44')

    doku_speichern = (f'{TAG}; Set(gMBTag, Patch(MBTag, gMBTag, {{Dokumentation: mbDoku.Text}})); Notify("Dokumentation gespeichert.", NotificationType.Success)')
    eintrag_neu = (f'If(mbArt.Selected.Value = "aufgabe" && IsBlank(mbWer.Selected), Notify("Eine Aufgabe braucht eine Person.", NotificationType.Warning),\n'
                   f'  IsBlank(mbText.Text) && mbKat.Selected.W = "sonstiges", Notify("Bitte einen Text eingeben.", NotificationType.Warning),\n'
                   f'  {TAG};\n'
                   f'  With({{e: Patch(MBEintrag, Defaults(MBEintrag), {{Title: "", Tag: {{Id: gMBTag.ID, Value: ""}}, Gruppe: {{Id: {G}.ID, Value: {G}.Title}}, '
                   f'Person: If(IsBlank(mbWer.Selected), Blank(), {{Id: mbWer.Selected.PId, Value: mbWer.Selected.Name}}), Art: {{Value: mbArt.Selected.Value}}, Kategorie: mbKat.Selected.W, Text: mbText.Text, Erledigt: false}})}},\n'
                   '    If(IsError(e), Notify("Speichern fehlgeschlagen.", NotificationType.Error),\n'
                   '      Collect(colMBEint, {XId: e.ID, PId: e.Person.Id, Art: e.Art.Value, Kategorie: e.Kategorie, Text: e.Text, Erledigt: false, Von: User().FullName}); Reset(mbText); Reset(mbWer))))')
    kat_name = f'Coalesce(LookUp({VERMERK_ARTEN}, W = ThisItem.Kategorie).T, ThisItem.Kategorie)'
    kat_name_a = f'Coalesce(LookUp({AUFGABE_ARTEN}, W = ThisItem.Kategorie).T, ThisItem.Kategorie)'
    eintraege = galerie('mbEintraege', 'colMBEint', [
        chk('mbErledigt', '""', 'ThisItem.Erledigt', X='0', Y='6', Width='32', Height='32', Visible='ThisItem.Art = "aufgabe"',
                             DisplayMode=f'If({SCHREIBEN}, DisplayMode.Edit, DisplayMode.Disabled)',
                             OnCheck='Patch(MBEintrag, LookUp(MBEintrag, ID = ThisItem.XId), {Erledigt: true}); Patch(colMBEint, ThisItem, {Erledigt: true})',
                             OnUncheck='Patch(MBEintrag, LookUp(MBEintrag, ID = ThisItem.XId), {Erledigt: false}); Patch(colMBEint, ThisItem, {Erledigt: false})'),
        lbl('mbEZ1', f'If(ThisItem.Art = "aufgabe", "Aufgabe: " & {kat_name_a}, {kat_name}) & If(IsBlank(ThisItem.PId), " · Mannschaft", " · " & LookUp(colMBListe, PId = ThisItem.PId).Name)',
            Size='12', Color=F('TextGrau'), X='36', Y='2', Width='Parent.TemplateWidth - 80', Height='20'),
        lbl('mbEZ2', 'ThisItem.Text & If(ThisItem.Erledigt, " ✓", "")', Size='13', Color=F('Text'), X='36', Y='22', Width='Parent.TemplateWidth - 80', Height='24'),
        icon('mbEWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 36', Y='10', Width='28', Height='28', Visible=SCHREIBEN, Tooltip=t('Löschen'), AccessibleLabel=t('Eintrag löschen'),
             OnSelect='Remove(MBEintrag, LookUp(MBEintrag, ID = ThisItem.XId)); RemoveIf(colMBEint, XId = ThisItem.XId)'),
    ], TemplateSize='50', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 50')

    # Bahnen: je Bahn ein Name und Personen (Mehrfachauswahl)
    bahnen_speichern = (f'{TAG};\n'
                        'Set(gMBTag, Patch(MBTag, gMBTag, {Bahnen: JSON({bahnen: ForAll(mbBahnListe.AllItems As b, {name: b.mbBahnName.Text, schwimmer: ForAll(b.mbBahnWer.SelectedItems, PId)})}, JSONFormat.Compact)}));\n'
                        'Notify("Bahnen gespeichert.", NotificationType.Success)')
    bahnen = galerie('mbBahnListe', 'colBahnen', [
        txt('mbBahnName', 'ThisItem.Name', HintText=t('Bahn'), X='0', Y='4', Width='110', Height='36'),
        cbx('mbBahnWer', 'colMBListe', DisplayFields='["Name"]', SearchFields='["Name"]', SelectMultiple='true', IsSearchable='true',
            DefaultSelectedItems='Filter(colMBListe, Text(PId) in Split(ThisItem.PIds, ",").Value)', X='118', Y='4', Width='Parent.TemplateWidth - 160', Height='36'),
        icon('mbBahnWeg', 'Cancel', Color=F('Rot'), X='Parent.TemplateWidth - 36', Y='8', Width='28', Height='28', OnSelect='Remove(colBahnen, ThisItem)', AccessibleLabel=t('Bahn entfernen')),
    ], TemplateSize='46', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 46')

    wahl = karte('mbKopfK', [
        zeile('mbWahl', [
            cbx('mbGruppe', 'Filter(colGruppenSicht, Sparte.Value = "Schwimmen")', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                DefaultSelectedItems='Filter(colGruppenSicht, ID = Coalesce(gEinst.Standardgruppe.Id, First(Filter(colGruppenSicht, ID in colMeineGruppen.GruppeId && Sparte.Value = "Schwimmen")).ID))',
                InputTextPlaceholder=t('Mannschaft …'), Width='220', Height='36', OnChange=NEU_LADEN),
            datum('mbDatum', 'Today()', Width='170', Height='36', Format='DateTimeFormat.ShortDate', OnChange=NEU_LADEN),
            tog('mbAlleTog', 'ctxMBAlle', Width='60', Height='32', OnCheck='UpdateContext({ctxMBAlle: true})', OnUncheck='UpdateContext({ctxMBAlle: false})'),
            lbl('mbAlleL', t('alle 6 Zustände'), Size='12', Color=F('TextGrau'), Width='120', Height='32'),
            knopf('mbStat', t('Statistik'), 'Navigate(scrMBStatistik, ScreenTransition.None)', art='Zweit', Width='100'),
        ], LayoutWrap='true'),
        lbl('mbZahl', '"Anwesend: " & CountRows(Filter(colMBListe, Status = "anwesend")) & " von " & CountRows(colMBListe) & If(IsBlank(gMBTag), " · noch nichts im Buch", "")',
            Size='12', Color=F('TextGrau'), Height='22', Width='Parent.Width - 32'),
    ])
    inhalt = [
        wahl,
        karte('mbListeK', [ueberschrift('mbListeT', t('Anwesenheit')), liste, hinweis('mbLeer', t('Keine Sportler in dieser Mannschaft.'), Visible='IsEmpty(colMBListe)')], Visible=f'!IsBlank({G})'),
        karte('mbTrK', [ueberschrift('mbTrT', t('Trainer')), hinweis('mbTrH', t('„Abrechnen“ trägt den Trainer in der Anwesenheit als anwesend ein — daraus entsteht der Trainingstag in seiner Abrechnung.')), trainer],
              Visible=f'!IsBlank({G}) && !IsEmpty(colMBTrainer)'),
        karte('mbDokuK', [
            ueberschrift('mbDokuT', t('Dokumentation')),
            txt('mbDoku', 'Coalesce(gMBTag.Dokumentation, "")', Mode='TextMode.MultiLine', Height='140', Width='Parent.Width - 32', MaxLength='8000',
                DisplayMode=f'If({SCHREIBEN}, DisplayMode.Edit, DisplayMode.View)', HintText=t('Was wurde trainiert?')),
            knopf('mbDokuOk', t('Speichern'), doku_speichern, Width='120', Visible=SCHREIBEN),
        ], Visible=f'!IsBlank({G})'),
        karte('mbEK', [
            ueberschrift('mbET', t('Vermerke und Aufgaben')),
            eintraege,
            zeile('mbENeu', [
                dd('mbArt', '["vermerk", "aufgabe"]', Default='"vermerk"', Width='120', Height='36'),
                cbx('mbKat', f'If(mbArt.Selected.Value = "aufgabe", {AUFGABE_ARTEN}, {VERMERK_ARTEN})', DisplayFields='["T"]', SearchFields='["T"]', SelectMultiple='false', IsSearchable='false',
                    DefaultSelectedItems=f'FirstN(If(mbArt.Selected.Value = "aufgabe", {AUFGABE_ARTEN}, {VERMERK_ARTEN}), 1)', Width='200', Height='36'),
                cbx('mbWer', 'Sort(colMBListe, Name)', DisplayFields='["Name"]', SearchFields='["Name"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Person (optional)'), Width='200', Height='36'),
            ], LayoutWrap='true', Visible=SCHREIBEN),
            zeile('mbENeu2', [
                txt('mbText', '""', HintText=t('Text'), Width='Parent.Width - 170', Height='36', MaxLength='2000'),
                knopf('mbEPlus', t('Eintragen'), eintrag_neu, Width='120'),
            ], Visible=SCHREIBEN),
        ], Visible=f'!IsBlank({G})'),
        karte('mbBK', [
            ueberschrift('mbBT', t('Bahnenbelegung')),
            bahnen,
            zeile('mbBKn', [
                knopf('mbBPlus', t('+ Bahn'), 'With({n: CountRows(colBahnen)}, If(n < 12, Collect(colBahnen, {Name: "Bahn " & (n + 1), PIds: ""}), Notify("Höchstens 12 Bahnen.", NotificationType.Warning)))', art='Zweit', Width='100'),
                knopf('mbBOk', t('Bahnen speichern'), bahnen_speichern, Width='160'),
            ], Visible=SCHREIBEN),
        ], Visible=f'!IsBlank({G})'),
    ]
    zeitgeber = timer('mbLader', Duration='300', Start='gMBLaden', AutoStart='false', Repeat='false', Visible='false', OnTimerEnd='Set(gMBLaden, false);\n' + LADEN)
    return seite(p, t('Mannschaftsbuch'), inhalt, onvisible='UpdateContext({ctxMBSpaet: 0}); ' + NEU_LADEN, extra=[zeitgeber])


def statistik():
    p = 'scrMBStatistik'
    g, von, bis = 'msGruppe.Selected', 'msVon.SelectedDate', 'msBis.SelectedDate'
    berechnen = (
        f'ClearCollect(colMSTage, ForAll(Filter(MBTag, Gruppe.Id = {g}.ID && Datum >= {von} && Datum <= {bis}), {{TId: ID, Datum: Datum}}));\n'
        'Clear(colMSBuch); Clear(colMSAlt);\n'
        'ForAll(colMSTage As tg, Collect(colMSBuch, ForAll(Filter(MBAnwesenheit, Tag.Id = tg.TId), {PId: Person.Id, Datum: tg.Datum, Status: Status.Value, Spaet: Coalesce(Verspaetung, 0), Alt: false})));\n'
        f'ForAll(Filter(Anwesenheit, Gruppe.Id = {g}.ID && Datum >= {von} && Datum <= {bis}) As s,\n'
        '  Collect(colMSAlt, ForAll(Filter(AnwesenheitEintrag, Anwesenheit.Id = s.ID && Rolle.Value = "Sportler") As e,\n'
        '    {PId: e.Person.Id, Datum: s.Datum, Status: e.Status.Value, Spaet: 0, Alt: true})));\n'
        '// Altbestand nur, wo im Buch nichts steht\n'
        'ClearCollect(colMSWerte, colMSBuch, Filter(colMSAlt As w, IsEmpty(Filter(colMSBuch, PId = w.PId && Datum = w.Datum))));\n'
        f'ClearCollect(colMSPers, ForAll(Filter(colPG, GId = {g}.ID && Rolle = "Sportler") As m, With({{w: Filter(colMSWerte, PId = m.PId)}},\n'
        '  {PId: m.PId, Name: LookUp(Personen, ID = m.PId).Title, Termine: CountRows(w), Da: CountRows(Filter(w, Status = "anwesend")),\n'
        '   Fehlt: CountRows(Filter(w, Status in ["abwesend", "unentschuldigt"])), Entsch: CountRows(Filter(w, Status in ["entschuldigt", "krank", "beurlaubt"])),\n'
        '   Spaet: CountRows(Filter(w, Spaet > 0)), SpaetMin: Sum(w, Spaet), Alt: CountRows(Filter(w, Alt))})))')
    inhalt = [
        karte('msK', [
            zeile('msWahl', [
                cbx('msGruppe', 'Filter(colGruppenSicht, Sparte.Value = "Schwimmen")', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                    DefaultSelectedItems='mbGruppe.SelectedItems', Width='220', Height='36'),
                datum('msVon', 'Date(Year(Today()), Month(Today()), 1)', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
                datum('msBis', 'Today()', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
                knopf('msLos', t('Auswerten'), berechnen, Width='120'),
            ], LayoutWrap='true'),
            lbl('msSumme', '"Trainingstage: " & CountRows(Distinct(colMSWerte, Datum)) & " · Quote gesamt: " & If(CountRows(colMSWerte) = 0, "–", Text(CountRows(Filter(colMSWerte, Status = "anwesend")) / CountRows(colMSWerte), "0 %"))',
                Size='13', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
            galerie('msListe', 'Sort(colMSPers, Name)', [
                lbl('msZ1', 'ThisItem.Name', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='8', Y='4', Width='Parent.TemplateWidth - 16', Height='22'),
                lbl('msZ2', '"da " & ThisItem.Da & " · fehlt " & ThisItem.Fehlt & " · entsch. " & ThisItem.Entsch & " von " & ThisItem.Termine & '
                    'If(ThisItem.Termine = 0, "", " (" & Text(ThisItem.Da / ThisItem.Termine, "0 %") & ")") & If(ThisItem.Spaet > 0, " · " & ThisItem.Spaet & "× zu spät (" & ThisItem.SpaetMin & " min)", "")',
                    Size='12', Color=F('TextGrau'), X='8', Y='26', Width='Parent.TemplateWidth - 16', Height='20'),
                rect('msLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 52'),
            hinweis('msH', t('Mitgezählt wird auch die Anwesenheit aus dem Reiter „Anwesenheit“ (Altbestand), wo im Buch für den Tag nichts steht.')),
        ]),
    ]
    return seite(p, t('Mannschaftsbuch – Statistik'), inhalt, zurueck='Back()', onvisible='Clear(colMSWerte); Clear(colMSPers)')


def bauen():
    return [buch(), statistik()]
