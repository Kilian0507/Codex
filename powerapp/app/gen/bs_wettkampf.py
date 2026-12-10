"""Wettkämpfe: Liste, Bearbeiten (Tage, Links, Dokumente, Freigabe, DSV7-Ausschreibung), Anwesenheit, Statistik, Mail-Empfänger."""
from pa import t, lbl, txt, dd, cbx, tog, chk, datum, galerie, rect, icon, timer
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf, darf, menue_punkt, hochladen, Spaet
from crud import crud
from app import SICHT_ALLE
from modell import konto

VERWALTUNG = f'(gIstVorstand || {darf("schwimmen.mannschaft.read_all")})'   # wie Admin/Schwimmwart im internen Bereich
STRECKEN = ['50F', '100F', '200F', '400F', '800F', '1500F', '50B', '100B', '200B', '50R', '100R', '200R', '50S', '100S', '200S', '100L', '200L', '400L']
TECHNIK = 'Table({K: "F", T: "Freistil"}, {K: "R", T: "Rücken"}, {K: "B", T: "Brust"}, {K: "S", T: "Schmetterling"}, {K: "L", T: "Lagen"}, {K: "X", T: "Sonderform"})'
AUSUEBUNG = ('Table({K: "GL", T: ""}, {K: "BE", T: "Beine"}, {K: "AR", T: "Arme"}, {K: "ST", T: "Start"}, {K: "WE", T: "Wende"}, {K: "GB", T: "Gleitübung"}, '
             '{K: "X", T: "Sonderform"}, {K: "KB", T: "Kicks Bauchlage"}, {K: "KR", T: "Kicks Rückenlage"})')
ZEITRAUM = 'Text({w}.Von, "dd.mm.yyyy") & If({w}.Bis <> {w}.Von, " – " & Text({w}.Bis, "dd.mm.yyyy"), "")'
DOK_TYPEN = '["ausschreibung", "meldeergebnis", "protokoll", "sonstiges"]'


def liste():
    p = 'scrWettkaempfe'
    menue_punkt(p, 'Wettkämpfe', darf('schwimmen.wettkampf.read', 'schwimmen.wettkampf.create'))
    items = ('With({j: Value(wlJahr.Selected.Value)},\n'
             '  Sort(Filter(Filter(Wettkaempfe, Von >= Date(j, 1, 1) && Von <= Date(j, 12, 31)) As w,\n'
             '    (!wlEigene.Value || !IsEmpty(Filter(w.Gruppen, Id in colMeineGruppen.GruppeId))) && (wlAlte.Value || w.Bis >= Today())), Von))')
    inhalt = [karte('wlK', [
        zeile('wlKopf', [
            ueberschrift('wlT', t('Wettkämpfe'), FillPortions='1', LayoutMinWidth='120'),
            knopf('wlNeu', t('+ Neu'), 'Navigate(scrWettkampf, ScreenTransition.None, {ctxWk: Blank()})', Visible=darf('schwimmen.wettkampf.create'), Width='90'),
            knopf('wlAnw', t('Anwesenheit'), 'Navigate(scrWkAnwesenheit, ScreenTransition.None)', art='Zweit', Width='120', Visible=darf('schwimmen.wettkampf.anw_erfassen', 'schwimmen.wettkampf.read')),
            knopf('wlStat', t('Statistik'), 'Navigate(scrWkStatistik, ScreenTransition.None)', art='Zweit', Width='100'),
            knopf('wlMail', t('Mail-Empfänger'), 'Navigate(scrWkMailEmpfaenger, ScreenTransition.None)', art='Zweit', Width='140', Visible='gIstVorstand'),
        ], LayoutWrap='true'),
        zeile('wlFilter', [
            dd('wlJahr', 'ForAll(Sequence(5, Year(Today()) - 3) As j, Text(j.Value))', Default='Text(Year(Today()))', Width='100', Height='36'),
            tog('wlEigene', 'false', Width='60', Height='32'), lbl('wlEigeneL', t('nur meine Mannschaften'), Size='12', Color=F('TextGrau'), Width='160', Height='32'),
            tog('wlAlte', 'false', Width='60', Height='32'), lbl('wlAlteL', t('auch vergangene'), Size='12', Color=F('TextGrau'), Width='120', Height='32'),
        ], LayoutWrap='true'),
        galerie('wlListe', items, [
            lbl('wlZ1', 'ThisItem.Title', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='4', Width='Parent.TemplateWidth - 130', Height='22', OnSelect='Select(Parent)'),
            lbl('wlZ2', ZEITRAUM.format(w='ThisItem') + ' & " · " & ThisItem.Ort & " · " & Concat(ThisItem.Gruppen, Value, ", ")', Size='12', Color=F('TextGrau'),
                X='12', Y='26', Width='Parent.TemplateWidth - 130', Height='20', OnSelect='Select(Parent)'),
            lbl('wlFrei', 'If(ThisItem.Freigegeben, "freigegeben", "nicht freigegeben")', Size='11', Align='Align.Center', X='Parent.TemplateWidth - 118', Y='14', Width='110', Height='24',
                Fill=f'If(ThisItem.Freigegeben, {F("GruenHell")}, {F("GelbHell")})', Color=f'If(ThisItem.Freigegeben, {F("Gruen")}, {F("Gelb")})'),
            rect('wlLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 12) * 52',
            OnSelect='Navigate(scrWettkampf, ScreenTransition.None, {ctxWk: ThisItem})'),
        hinweis('wlLeer', t('Keine Wettkämpfe.'), Visible='IsEmpty(wlListe.AllItems)'),
    ])]
    return seite(p, t('Wettkämpfe'), inhalt)


# ── DSV7-Ausschreibung lesen (Wettkampfdefinitionsliste, Format 7/8) ─────
def _a(r, k):
    return f'If(CountRows({r}.A) >= {k}, Trim(Index({r}.A, {k}).Value), "")'


DSV_LESEN = (
    'ClearCollect(colDsvEl, ForAll(Filter(ForAll(Split(wdText.Text, Char(10)) As l, {Z: Trim(Substitute(l.Value, Char(13), ""))}), !IsBlank(Z) && !StartsWith(Z, "(*")) As r,\n'
    '  With({k: Find(":", r.Z)}, If(IsBlank(k), {E: Upper(Substitute(r.Z, ";", "")), A: Table({Value: ""})},\n'
    '    With({rest: Trim(Mid(r.Z, k + 1))}, {E: Upper(Trim(Left(r.Z, k - 1))), A: Split(If(EndsWith(rest, ";"), Left(rest, Len(rest) - 1), rest), ";")})))));\n'
    'Set(gDsvFehler, If(IsEmpty(colDsvEl) || First(colDsvEl).E <> "FORMAT", "Die Datei beginnt nicht mit FORMAT — das ist keine DSV-Datei.",\n'
    f'  Lower({_a("First(colDsvEl)", 1)}) <> "wettkampfdefinitionsliste", "Das ist keine Ausschreibung (Wettkampfdefinitionsliste).",\n'
    f'  !({_a("First(colDsvEl)", 2)} in ["7", "8"]), "Gelesen werden Format 7 und 8.",\n'
    '  Last(colDsvEl).E <> "DATEIENDE", "Die Datei endet nicht mit DATEIENDE — sie ist vermutlich unvollständig.", ""));\n'
    f'Set(gDsvFormat, Value({_a("First(colDsvEl)", 2)}));\n'
    f'With({{v: LookUp(colDsvEl, E = "VERANSTALTUNG"), m: LookUp(colDsvEl, E = "MELDESCHLUSS")}},\n'
    f'  Set(gDsvVer, {{Name: {_a("v", 1)}, Ort: {_a("v", 2)}}});\n'
    f'  Set(gDsvMs, IfError(DateTimeValue(Text(DateValue({_a("m", 1)}, "de-DE"), "yyyy-mm-dd") & " " & {_a("m", 2)}), Blank())));\n'
    f'ClearCollect(colDsvAbs, Filter(ForAll(Filter(colDsvEl, E = "ABSCHNITT") As r, {{Nr: IfError(Value({_a("r", 1)}), Blank()), Datum: IfError(DateValue({_a("r", 2)}, "de-DE"), Blank())}}), !IsBlank(Nr) && !IsBlank(Datum)));\n'
    f'ClearCollect(colDsvWk, ForAll(Filter(colDsvEl, E = "WETTKAMPF") As r, {{Nr: Text(IfError(Value({_a("r", 1)}), 0)), Art: Upper({_a("r", 2)}), Abs: {_a("r", 3)}, '
    f'Anz: If(IsBlank({_a("r", 4)}), 1, IfError(Value({_a("r", 4)}), 1)), Meter: IfError(Value({_a("r", 5)}), -1), Tech: Upper({_a("r", 6)}), Aus: Upper({_a("r", 7)}), G: Upper({_a("r", 8)})}}));\n'
    'RemoveIf(colDsvWk, Value(Nr) < 1 || Meter < 0 || !(Tech in ["F", "R", "B", "S", "L", "X"]) || !(G in If(gDsvFormat >= 8, ["M", "W", "D", "X"], ["M", "W", "X"])));\n'
    f'ClearCollect(colDsvWert, ForAll(Filter(colDsvEl, E = "WERTUNG") As r, {{Nr: Text(IfError(Value({_a("r", 1)}), 0)), Art: Upper({_a("r", 2)}), Typ: Upper({_a("r", 4)}), '
    f'Von: IfError(Value({_a("r", 5)}), -1), BisRoh: {_a("r", 6)}, G: Upper({_a("r", 7)})}}));\n'
    f'ClearCollect(colDsvPfl, ForAll(Filter(colDsvEl, E = "PFLICHTZEIT") As r, {{Nr: Text(IfError(Value({_a("r", 1)}), 0)), Art: Upper({_a("r", 2)}), Typ: Upper({_a("r", 3)}), '
    f'Von: IfError(Value({_a("r", 4)}), -1), BisRoh: {_a("r", 5)}, Zeit: {_a("r", 6)}, G: Upper({_a("r", 7)})}}));\n'
    # Meldbar sind Vorlauf (V) und Entscheidung (E); je Nummer nur der erste
    'ClearCollect(colDsvMeldbar, Filter(colDsvWk, Art in ["V", "E"]));\n'
    'ClearCollect(colDsvListe, ForAll(Distinct(colDsvMeldbar, Nr) As n, With({w: LookUp(colDsvMeldbar, Nr = n.Value)},\n'
    '  With({wl: ForAll(Filter(colDsvWert, Nr = w.Nr && Art = w.Art && Typ = "JG" && Von >= 0) As x, With({b0: If(IsBlank(x.BisRoh), x.Von, IfError(Value(x.BisRoh), -1))},\n'
    '      {V: x.Von, B: If(b0 = 0 || b0 = 9999, 0, b0), G: x.G})),\n'
    '        ak: !IsEmpty(Filter(colDsvWert, Nr = w.Nr && Art = w.Art && Typ = "AK")),\n'
    '        pl: ForAll(Filter(colDsvPfl, Nr = w.Nr && Art = w.Art && Typ = "JG" && IsMatch(Zeit, "^\\d{2}:[0-5]\\d:[0-5]\\d,\\d{2}$")) As x, With({b0: If(IsBlank(x.BisRoh), x.Von, IfError(Value(x.BisRoh), -1))},\n'
    '      {V: x.Von, B: If(b0 = 0 || b0 = 9999, 0, b0), H: ((Value(Left(x.Zeit, 2)) * 60 + Value(Mid(x.Zeit, 4, 2))) * 60 + Value(Mid(x.Zeit, 7, 2))) * 100 + Value(Right(x.Zeit, 2)), G: x.G}))},\n'
    '    With({jg: !ak && !IsEmpty(wl)},\n'
    '      {Nr: w.Nr, Art: w.Art, Abschnitt: w.Abs, IstStaffel: w.Anz > 1, Geschlecht: w.G,\n'
    '       Strecke: If(w.Anz = 1 && w.Aus = "GL" && w.Tech <> "X" && (w.Meter & w.Tech) in ' + '[' + ', '.join(t(s) for s in STRECKEN) + ']' + ', w.Meter & w.Tech,\n'
    f'         If(w.Meter = 0, "Sonstige", If(w.Anz > 1, w.Anz & "x" & w.Meter, w.Meter & "m")) & " " & LookUp({TECHNIK}, K = w.Tech).T &\n'
    f'         With({{at: LookUp({AUSUEBUNG}, K = w.Aus).T}}, If(!IsBlank(at) && !(w.Aus = "X" && w.Tech = "X"), " " & at, ""))),\n'
    '       JgVon: If(jg, If(!IsEmpty(Filter(wl, V = 0)), 0, Min(wl, V)), 0), JgBis: If(jg, If(!IsEmpty(Filter(wl, B = 0)), 0, Max(wl, B)), 0),\n'
    '       Wertungen: If(jg, "[" & Concat(wl, "[" & V & "," & B & ",""" & G & """]", ",") & "]", ""),\n'
    '       Pflicht: If(IsEmpty(pl), "", "[" & Concat(pl, "[" & V & "," & B & "," & H & ",""" & G & """]", ",") & "]")})))));\n'
    'ClearCollect(colDsvTage, ForAll(Distinct(colDsvAbs, Datum) As d, {Datum: d.Value, Abschn: Min(9, CountRows(Filter(colDsvAbs, Datum = d.Value)))}));\n'
    'If(IsBlank(gDsvFehler) && IsBlank(gDsvVer.Name), Set(gDsvFehler, "VERANSTALTUNG fehlt oder ist unvollständig."));\n'
    'If(IsBlank(gDsvFehler) && IsEmpty(colDsvTage), Set(gDsvFehler, "Kein lesbarer ABSCHNITT — die Tage lassen sich nicht bestimmen."));\n'
    'If(IsBlank(gDsvFehler) && IsEmpty(colDsvListe), Set(gDsvFehler, "Kein meldbarer Wettkampf (Vorlauf oder Entscheidung)."));\n'
    'If(IsBlank(gDsvFehler) && DateDiff(Min(colDsvTage, Datum), Max(colDsvTage, Datum), TimeUnit.Days) > 14, Set(gDsvFehler, "Die Abschnitte liegen mehr als 14 Tage auseinander."))'
)


def wettkampf():
    p = 'scrWettkampf'
    W = 'ctxWk'
    darf_bearbeiten = (f'(If(IsBlank({W}), {darf("schwimmen.wettkampf.create")}, {darf("schwimmen.wettkampf.update")}) && '
                       f'({VERWALTUNG} || ((IsBlank({W}) || !IsEmpty(Filter({W}.Gruppen, Id in colMeineGruppen.GruppeId))) && !IsEmpty(Filter(wkGruppen.SelectedItems, ID in colMeineGruppen.GruppeId)))))')
    ms = 'If(IsBlank(wkMsDatum.SelectedDate), Blank(), DateTimeValue(Text(wkMsDatum.SelectedDate, "yyyy-mm-dd") & " " & If(IsMatch(wkMsZeit.Text, "^\\d{1,2}:\\d{2}$"), wkMsZeit.Text, "23:59")))'
    felder = '{Title: Trim(wkName.Text), Ort: Trim(wkOrt.Text), Von: wkVon.SelectedDate, Bis: wkBis.SelectedDate, Meldeschluss: ' + ms + ', Gruppen: ForAll(wkGruppen.SelectedItems, {Id: ID, Value: Title}), OhneAusschreibung: wkOhne.Value}'
    tage_sync = (
        '      ForAll(wkTageListe.AllItems As tg, With({alt: LookUp(WettkampfTage, Wettkampf.Id = e.ID && Datum = tg.Datum), n: Max(1, Min(9, IfError(Value(tg.wkTagAbs.Text), 1)))},\n'
        '        If(IsBlank(alt), Patch(WettkampfTage, Defaults(WettkampfTage), {Title: "", Wettkampf: {Id: e.ID, Value: e.Title}, Datum: tg.Datum, AbschnittePlan: n}), Patch(WettkampfTage, alt, {AbschnittePlan: n}))));\n'
        '      ClearCollect(colWkWeg, Filter(WettkampfTage, Wettkampf.Id = e.ID && (Datum < e.Von || Datum > e.Bis)));\n'
        '      ForAll(colWkWeg As alt, ClearCollect(colWkAnwWeg, Filter(WettkampfAnwesenheit, Tag.Id = alt.ID)); ForAll(colWkAnwWeg As a, RemoveIf(WettkampfAnwEintrag, WkAnwesenheit.Id = a.ID)); RemoveIf(WettkampfAnwesenheit, Tag.Id = alt.ID));\n'
        '      RemoveIf(WettkampfTage, Wettkampf.Id = e.ID && (Datum < e.Von || Datum > e.Bis));\n')
    wkl_sync = (
        '      If(ctxDsvUebernehmen,\n'
        '        RemoveIf(WettkampfListe, Wettkampf.Id = e.ID);\n'
        '        ForAll(Sequence(CountRows(colDsvListe)) As i, With({w: Index(colDsvListe, i.Value)},\n'
        '          Patch(WettkampfListe, Defaults(WettkampfListe), {Title: "", Wettkampf: {Id: e.ID, Value: e.Title}, Nr: w.Nr, Art: w.Art, Abschnitt: w.Abschnitt, Strecke: w.Strecke, IstStaffel: w.IstStaffel,\n'
        '            Geschlecht: w.Geschlecht, JgVon: w.JgVon, JgBis: w.JgBis, Wertungen: w.Wertungen, Pflicht: w.Pflicht, Sortierung: i.Value, Quelle: "dsv7"})));\n'
        '        LSV07Protokoll.Run("wettkampf.dsv7", "Schwimmen", "Wettkaempfe", Text(e.ID), e.Title, Text(CountRows(colDsvListe)) & " Wettkämpfe aus DSV7");\n'
        '        UpdateContext({ctxDsvUebernehmen: false}));\n')
    speichern = (
        'If(IsBlank(Trim(wkName.Text)) || IsBlank(Trim(wkOrt.Text)) || IsBlank(wkVon.SelectedDate) || IsBlank(wkBis.SelectedDate), Notify("Name, Ort, Datum von und Datum bis sind Pflichtfelder.", NotificationType.Warning),\n'
        '  wkVon.SelectedDate > wkBis.SelectedDate, Notify("„Datum von“ muss vor „Datum bis“ liegen.", NotificationType.Warning),\n'
        '  DateDiff(wkVon.SelectedDate, wkBis.SelectedDate, TimeUnit.Days) > 14, Notify("Ein Wettkampf darf höchstens 15 Tage dauern.", NotificationType.Warning),\n'
        '  IsEmpty(wkGruppen.SelectedItems), Notify("Bitte mindestens eine Mannschaft auswählen.", NotificationType.Warning),\n'
        f'  !{darf_bearbeiten}, Notify("Keine Berechtigung (nur Trainer der Mannschaften).", NotificationType.Error),\n'
        f'  With({{zurueck: !IsBlank({W}) && {W}.Freigegeben && ({W}.Title <> Trim(wkName.Text) || {W}.Von <> wkVon.SelectedDate || {W}.Bis <> wkBis.SelectedDate || {W}.Ort <> Trim(wkOrt.Text))}},\n'
        f'   With({{e: If(IsBlank({W}), Patch(Wettkaempfe, Defaults(Wettkaempfe), {felder}, {{Pauschale: IfError(Value(LookUp(gKonfig, Schluessel = "wk_pauschale").Wert), 25), Freigegeben: false, MailFreigabe: false, MailMeldeergebnis: false, MailProtokoll: false}}),\n'
        f'      Patch(Wettkaempfe, {W}, {felder}, {{Freigegeben: If(zurueck, false, {W}.Freigegeben), FreigegebenVon: If(zurueck, Blank(), {W}.FreigegebenVon), FreigegebenAm: If(zurueck, Blank(), {W}.FreigegebenAm)}}))}},\n'
        '    If(IsError(e), Notify("Speichern fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
        + tage_sync + wkl_sync +
        f'      UpdateContext({{{W}: e}});\n'
        '      LSV07Protokoll.Run("wettkampf.speichern", "Schwimmen", "Wettkaempfe", Text(e.ID), e.Title, "");\n'
        '      Notify(If(zurueck, "Gespeichert. Die Freigabe wurde zurückgezogen, weil sich Name, Ort oder Datum geändert haben.", "Gespeichert."), If(zurueck, NotificationType.Warning, NotificationType.Success))))))')
    tage = galerie('wkTageListe', f'ForAll(Sequence(If(IsBlank(wkVon.SelectedDate) || IsBlank(wkBis.SelectedDate) || wkBis.SelectedDate < wkVon.SelectedDate, 0, Min(15, DateDiff(wkVon.SelectedDate, wkBis.SelectedDate, TimeUnit.Days) + 1)), 0) As n,\n'
                   f'  With({{d: DateAdd(wkVon.SelectedDate, n.Value, TimeUnit.Days)}}, {{Datum: d, Abschn: Coalesce(LookUp(colWkTage, Datum = d).Abschn, 1)}}))', [
        lbl('wkTagD', 'Text(ThisItem.Datum, "dddd, dd.mm.yyyy", "de-DE")', Size='13', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth - 200', Height='40'),
        lbl('wkTagL', t('Abschnitte'), Size='12', Color=F('TextGrau'), X='Parent.TemplateWidth - 190', Y='0', Width='90', Height='40'),
        txt('wkTagAbs', 'Text(ThisItem.Abschn)', Format='TextFormat.Number', X='Parent.TemplateWidth - 90', Y='4', Width='80', Height='32'),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    links = galerie('wkLinks', f'Sort(Filter(WettkampfLinks, Wettkampf.Id = {W}.ID), Sortierung)', [
        lbl('wkLinkT', 'ThisItem.Title & " — " & ThisItem.Adresse', Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40', OnSelect='Launch(ThisItem.Adresse)'),
        icon('wkLinkWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=darf_bearbeiten, AccessibleLabel=t('Link löschen'),
             OnSelect='Remove(WettkampfLinks, ThisItem)'),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    link_neu = ('If(!IsMatch(Trim(wkLinkUrl.Text), "^https?://\\S+$"), Notify("Nur Adressen mit http:// oder https://.", NotificationType.Warning),\n'
                f'  Patch(WettkampfLinks, Defaults(WettkampfLinks), {{Title: Coalesce(Trim(wkLinkTitel.Text), "Link"), Adresse: Trim(wkLinkUrl.Text), Wettkampf: {{Id: {W}.ID, Value: {W}.Title}}, Sortierung: CountRows(wkLinks.AllItems) + 1}});\n'
                '  Reset(wkLinkTitel); Reset(wkLinkUrl))')
    doks = galerie('wkDoks', f'Filter(WettkampfDokumente, Wettkampf.Id = {W}.ID)', [
        lbl('wkDokT', "Proper(ThisItem.Typ.Value) & \": \" & ThisItem.'File name with extension'", Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40',
            OnSelect="Launch(ThisItem.'Link to item')"),
        icon('wkDokWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=darf_bearbeiten, AccessibleLabel=t('Dokument löschen'),
             OnSelect=f"Remove(WettkampfDokumente, ThisItem); LSV07Protokoll.Run(\"wettkampf.dok_loeschen\", \"Schwimmen\", \"WettkampfDokumente\", Text({W}.ID), {W}.Title, ThisItem.'File name with extension')"),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    freigabe_ok = f'({W}.OhneAusschreibung || !IsEmpty(Filter(WettkampfDokumente, Wettkampf.Id = {W}.ID && Typ.Value = "ausschreibung")))'
    freigeben = (f'If(!{freigabe_ok}, Notify("Vor der Freigabe muss die Ausschreibung als PDF hochgeladen werden. Gibt es keine, den Haken „Keine Ausschreibung“ setzen und speichern.", NotificationType.Warning),\n'
                 f'  UpdateContext({{{W}: Patch(Wettkaempfe, {W}, {{Freigegeben: true, FreigegebenVon: {konto("User().Email")}, FreigegebenAm: Now()}})}});\n'
                 f'  LSV07Protokoll.Run("wettkampf.approve", "Schwimmen", "Wettkaempfe", Text({W}.ID), {W}.Title, "");\n'
                 '  Notify("Freigegeben — erscheint beim nächsten Abgleich auf der öffentlichen Seite.", NotificationType.Success))')
    zurueckziehen = (f'UpdateContext({{{W}: Patch(Wettkaempfe, {W}, {{Freigegeben: false, FreigegebenVon: Blank(), FreigegebenAm: Blank()}})}});\n'
                     f'LSV07Protokoll.Run("wettkampf.unapprove", "Schwimmen", "Wettkaempfe", Text({W}.ID), {W}.Title, ""); Notify("Freigabe zurückgezogen.", NotificationType.Success)')
    loeschen = (f'If(!ctxWkLoesch, UpdateContext({{ctxWkLoesch: true}}),\n'
                f'  ClearCollect(colWkWeg, Filter(WettkampfTage, Wettkampf.Id = {W}.ID));\n'
                '  ForAll(colWkWeg As alt, ClearCollect(colWkAnwWeg, Filter(WettkampfAnwesenheit, Tag.Id = alt.ID)); ForAll(colWkAnwWeg As a, RemoveIf(WettkampfAnwEintrag, WkAnwesenheit.Id = a.ID)); RemoveIf(WettkampfAnwesenheit, Tag.Id = alt.ID));\n'
                f'  RemoveIf(WettkampfTage, Wettkampf.Id = {W}.ID); RemoveIf(WettkampfLinks, Wettkampf.Id = {W}.ID); RemoveIf(WettkampfErinnerung, Wettkampf.Id = {W}.ID);\n'
                f'  RemoveIf(WettkampfListe, Wettkampf.Id = {W}.ID); RemoveIf(WettkampfDokumente, Wettkampf.Id = {W}.ID);\n'
                f'  LSV07Protokoll.Run("wettkampf.loeschen", "Schwimmen", "Wettkaempfe", Text({W}.ID), {W}.Title, "");\n'
                f'  Remove(Wettkaempfe, {W}); UpdateContext({{ctxWkLoesch: false}}); Back())')
    uebernehmen = ('UpdateContext({ctxWkF: {Name: gDsvVer.Name, Ort: gDsvVer.Ort, Von: Min(colDsvTage, Datum), Bis: Max(colDsvTage, Datum), Ms: gDsvMs}, ctxDsvUebernehmen: true});\n'
                   'ClearCollect(colWkTage, colDsvTage); Reset(wkName); Reset(wkOrt); Reset(wkVon); Reset(wkBis); Reset(wkMsDatum); Reset(wkMsZeit);\n'
                   'Notify("Übernommen — bitte Mannschaften wählen und speichern. Die Wettkampfliste wird beim Speichern geschrieben.", NotificationType.Information)')
    sichtbar_vorhanden = f'!IsBlank({W})'
    inhalt = [
        karte('wkStammK', [
            ueberschrift('wkStammT', f'If(IsBlank({W}), "Neuer Wettkampf", {W}.Title)'),
            lbl('wkNameL', t('Name *'), Size='12', Color=F('TextGrau'), Height='22', Width='300'),
            txt('wkName', 'ctxWkF.Name', Width='Min(Parent.Width - 32, 500)', Height='36'),
            lbl('wkOrtL', t('Ort *'), Size='12', Color=F('TextGrau'), Height='22', Width='300'),
            txt('wkOrt', 'ctxWkF.Ort', Width='Min(Parent.Width - 32, 500)', Height='36'),
            zeile('wkDaten', [
                spalte('wkVonS', [lbl('wkVonL', t('Datum von *'), Size='12', Color=F('TextGrau'), Height='22', Width='160'), datum('wkVon', 'ctxWkF.Von', Width='170', Height='36', Format='DateTimeFormat.ShortDate')], Width='180'),
                spalte('wkBisS', [lbl('wkBisL', t('Datum bis *'), Size='12', Color=F('TextGrau'), Height='22', Width='160'), datum('wkBis', 'ctxWkF.Bis', Width='170', Height='36', Format='DateTimeFormat.ShortDate')], Width='180'),
                spalte('wkMsS', [lbl('wkMsL', t('Meldeschluss'), Size='12', Color=F('TextGrau'), Height='22', Width='160'),
                                 zeile('wkMsZ', [datum('wkMsDatum', 'If(IsBlank(ctxWkF.Ms), Blank(), DateValue(Text(ctxWkF.Ms, "yyyy-mm-dd")))', Width='170', Height='36', Format='DateTimeFormat.ShortDate'),
                                                 txt('wkMsZeit', 'If(IsBlank(ctxWkF.Ms), "", Text(ctxWkF.Ms, "hh:mm"))', HintText=t('HH:MM'), Width='80', Height='36')])], Width='270'),
            ], LayoutWrap='true'),
            lbl('wkGrL', t('Mannschaften *'), Size='12', Color=F('TextGrau'), Height='22', Width='300'),
            cbx('wkGruppen', 'Filter(colGruppen, Sparte.Value = "Schwimmen")', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='true', IsSearchable='true',
                DefaultSelectedItems=f'If(IsBlank({W}), Blank(), Filter(Gruppen, ID in {W}.Gruppen.Id))', Width='Min(Parent.Width - 32, 500)', Height='36'),
            zeile('wkOhneZ', [tog('wkOhne', f'If(IsBlank({W}), false, {W}.OhneAusschreibung)', Width='60', Height='32'),
                              lbl('wkOhneL', t('Zu diesem Wettkampf gibt es keine Ausschreibung'), Size='12', Color=F('TextGrau'), Width='320', Height='32')]),
            lbl('wkPauschale', f'"Pauschale je Abschnitt: " & Text(If(IsBlank({W}), IfError(Value(LookUp(gKonfig, Schluessel = "wk_pauschale").Wert), 25), {W}.Pauschale), "0,00 €", "de-DE")',
                Size='12', Color=F('TextGrau'), Height='22', Width='Parent.Width - 32'),
            lbl('wkTageT', t('Tage und geplante Abschnitte'), Size='13', FontWeight='FontWeight.Semibold', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
            tage,
            zeile('wkKnoepfe', [
                knopf('wkSpeichern', t('Speichern'), speichern, Width='120', DisplayMode=f'If({darf_bearbeiten}, DisplayMode.Edit, DisplayMode.Disabled)'),
                knopf('wkLoeschen', 'If(ctxWkLoesch, "Wirklich löschen (mit Anwesenheit)?", "Löschen")', loeschen, art='Rot', Width='260', Visible=f'{sichtbar_vorhanden} && {VERWALTUNG} && {darf("schwimmen.wettkampf.delete")}'),
            ], LayoutWrap='true'),
        ]),
        karte('wkDsvK', [
            ueberschrift('wkDsvT', t('DSV7-Ausschreibung einlesen')),
            hinweis('wkDsvH', t('Die Ausschreibungsdatei (.dsv7/.dsv8) mit dem Editor öffnen, alles markieren, kopieren und hier einfügen. Name, Ort, Tage, Abschnitte, Meldeschluss und die Wettkampfliste werden übernommen.')),
            txt('wdText', '""', Mode='TextMode.MultiLine', Height='120', Width='Parent.Width - 32', HintText=t('FORMAT:Wettkampfdefinitionsliste;7; …')),
            knopf('wdLesen', t('Lesen'), DSV_LESEN, art='Zweit', Width='100'),
            hinweis('wdFehler', 'gDsvFehler', art='Rot', Visible='!IsBlank(gDsvFehler)'),
            hinweis('wdErgebnis', '"„" & gDsvVer.Name & "“, " & gDsvVer.Ort & " · " & Text(Min(colDsvTage, Datum), "dd.mm.yyyy") & " – " & Text(Max(colDsvTage, Datum), "dd.mm.yyyy") & '
                    '" · " & CountRows(colDsvAbs) & " Abschnitte · " & CountRows(colDsvListe) & " meldbare Wettkämpfe" & If(IsBlank(gDsvMs), "", " · Meldeschluss " & Text(gDsvMs, "dd.mm.yyyy hh:mm"))',
                    art='Gruen', Visible='IsBlank(gDsvFehler) && !IsEmpty(colDsvListe)'),
            knopf('wdUebernehmen', t('In das Formular übernehmen'), uebernehmen, Width='230', Visible='IsBlank(gDsvFehler) && !IsEmpty(colDsvListe)'),
        ], Visible=darf_bearbeiten),
        karte('wkWklK', [
            ueberschrift('wkWklT', '"Wettkampfliste (" & CountRows(wkWkl.AllItems) & ")"'),
            galerie('wkWkl', f'Sort(Filter(WettkampfListe, Wettkampf.Id = {W}.ID), Sortierung)', [
                lbl('wkWklZ', '"Nr. " & ThisItem.Nr & " · " & ThisItem.Strecke & " · " & Switch(ThisItem.Geschlecht, "M", "männlich", "W", "weiblich", "X", "mixed", "D", "divers", ThisItem.Geschlecht) & '
                    '" · Abschnitt " & ThisItem.Abschnitt & If(ThisItem.JgVon > 0 || ThisItem.JgBis > 0, " · Jg. " & If(ThisItem.JgVon > 0, Text(ThisItem.JgVon), "…") & "–" & If(ThisItem.JgBis > 0, Text(ThisItem.JgBis), "…"), "")',
                    Size='12', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth', Height='28'),
            ], TemplateSize='28', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 15) * 28'),
        ], Visible=f'{sichtbar_vorhanden} && !IsEmpty(wkWkl.AllItems)'),
        karte('wkLinksK', [
            ueberschrift('wkLinksT', t('Links (erscheinen öffentlich bei freigegebenen Wettkämpfen)')),
            links,
            zeile('wkLinkNeu', [txt('wkLinkTitel', '""', HintText=t('Titel'), Width='180', Height='36'), txt('wkLinkUrl', '""', HintText=t('https://…'), Width='280', Height='36'),
                                knopf('wkLinkPlus', t('Hinzufügen'), link_neu, Width='120')], LayoutWrap='true', Visible=darf_bearbeiten),
        ], Visible=sichtbar_vorhanden),
        karte('wkDokK', [
            ueberschrift('wkDokT2', t('Dokumente')),
            doks,
            zeile('wkDokTypZ', [lbl('wkDokTypL', t('Art:'), Size='12', Color=F('TextGrau'), Width='40', Height='36'), dd('wkDokTyp', DOK_TYPEN, Default='"ausschreibung"', Width='180', Height='36')], Visible=darf_bearbeiten),
            hochladen('wkDok', 'WettkampfDokumente', f'{W}.ID', 'wkDokTyp.Selected.Value', sichtbar=darf_bearbeiten),
        ], Visible=sichtbar_vorhanden),
        karte('wkFreiK', [
            ueberschrift('wkFreiT', t('Freigabe für die öffentliche Seite')),
            hinweis('wkFreiStand', f'If({W}.Freigegeben, "Freigegeben von " & {W}.FreigegebenVon.DisplayName & " am " & Text({W}.FreigegebenAm, "dd.mm.yyyy hh:mm"), '
                    f'If({freigabe_ok}, "Bereit zur Freigabe.", "Wartet auf die Ausschreibung."))', art='Grau'),
            zeile('wkFreiZ', [
                knopf('wkFreigeben', t('Freigeben'), freigeben, art='Gruen', Width='120', Visible=f'!{W}.Freigegeben'),
                knopf('wkZurueck', t('Freigabe zurückziehen'), zurueckziehen, art='Zweit', Width='200', Visible=f'{W}.Freigegeben'),
            ]),
        ], Visible=f'{sichtbar_vorhanden} && {darf("schwimmen.wettkampf.approve")}'),
    ]
    ov = (f'UpdateContext({{ctxWkLoesch: false, ctxDsvUebernehmen: false, ctxWkF: If(IsBlank({W}), {{Name: "", Ort: "", Von: Blank(), Bis: Blank(), Ms: Blank()}}, '
          f'{{Name: {W}.Title, Ort: {W}.Ort, Von: {W}.Von, Bis: {W}.Bis, Ms: {W}.Meldeschluss}})}});\n'
          f'ClearCollect(colWkTage, ForAll(Filter(WettkampfTage, Wettkampf.Id = Coalesce({W}.ID, -1)), {{Datum: Datum, Abschn: AbschnittePlan}}));\n'
          'Clear(colDsvListe); Set(gDsvFehler, ""); Reset(wdText)')
    return seite(p, f'If(IsBlank({W}), "Neuer Wettkampf", {W}.Title)', inhalt, zurueck='Back()', onvisible=ov)


# ── Wettkampf-Anwesenheit ───────────────────────────────────────────────
def anwesenheit():
    p = 'scrWkAnwesenheit'
    WK, TG, GR = 'waWk.Selected', 'waTag.Selected', 'waGruppe.Selected'
    laden = (f'If(IsBlank({TG}) || IsBlank({GR}), Set(gWaS, Blank()); Clear(colWaListe),\n'
             f'  Set(gWaS, LookUp(WettkampfAnwesenheit, Tag.Id = {TG}.ID && Gruppe.Id = {GR}.ID));\n'
             '  ClearCollect(colWaE, ForAll(Filter(WettkampfAnwEintrag, WkAnwesenheit.Id = Coalesce(gWaS.ID, -1)), {EId: ID, PId: Person.Id, Rolle: Rolle.Value, Status: Status.Value, Abschn: Abschnitte}));\n'
             f'  ClearCollect(colWaListe, ForAll(Filter(colPG, GId = {GR}.ID) As m, With({{p: LookUp(Personen, ID = m.PId), e: LookUp(colWaE, PId = m.PId)}},\n'
             f'    {{PId: m.PId, Name: p.Title, Aktiv: p.Aktiv, Rolle: m.Rolle, Status: Coalesce(e.Status, "abwesend"), EId: e.EId, Abschn: Coalesce(e.Abschn, {TG}.AbschnittePlan)}})));\n'
             '  RemoveIf(colWaListe, !Aktiv && IsBlank(EId)))')
    neu_laden = 'Set(gWaLaden, false); Set(gWaLaden, true)'
    schreiben = f'({darf("schwimmen.wettkampf.anw_erfassen")} && !IsBlank({GR}) && ({SICHT_ALLE} || {GR}.ID in colMeineGruppen.GruppeId))'
    sess = (f'If(IsBlank(gWaS), Set(gWaS, Patch(WettkampfAnwesenheit, Defaults(WettkampfAnwesenheit), {{Title: "", Tag: {{Id: {TG}.ID, Value: ""}}, Gruppe: {{Id: {GR}.ID, Value: {GR}.Title}}}})))')

    def setzen(s):
        return (f'{sess};\n'
                f'With({{e: If(IsBlank(ThisItem.EId), Patch(WettkampfAnwEintrag, Defaults(WettkampfAnwEintrag), {{Title: "", WkAnwesenheit: {{Id: gWaS.ID, Value: ""}}, Person: {{Id: ThisItem.PId, Value: ThisItem.Name}}, '
                f'Rolle: {{Value: ThisItem.Rolle}}, Status: {{Value: {t(s)}}}, Abschnitte: ThisItem.Abschn}}), Patch(WettkampfAnwEintrag, LookUp(WettkampfAnwEintrag, ID = ThisItem.EId), {{Status: {{Value: {t(s)}}}}}))}},\n'
                f'  If(IsError(e), Notify("Speichern fehlgeschlagen.", NotificationType.Error), Patch(colWaListe, ThisItem, {{Status: {t(s)}, EId: e.ID}})))')
    knoepfe = []
    for i, (s, kurz, c) in enumerate([('anwesend', 'da', 'Gruen'), ('abwesend', 'fehlt', 'Rot'), ('entschuldigt', 'entsch.', 'Gelb')]):
        knoepfe.append(lbl(f'waK{i}', t(kurz), Align='Align.Center', Size='12', X=f'Parent.TemplateWidth - {3 - i} * 70', Y='8', Width='64', Height='34',
                           Fill=f'If(ThisItem.Status = {t(s)}, {F(c)}, {F(c + "Hell")})', Color=f'If(ThisItem.Status = {t(s)}, {F("Weiss")}, {F(c)})',
                           RadiusTopLeft='6', RadiusTopRight='6', RadiusBottomLeft='6', RadiusBottomRight='6',
                           DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.Disabled)', OnSelect=f'If({schreiben}, {setzen(s)})', AccessibleLabel=f'ThisItem.Name & ": {s}"'))
    abschn = ('With({n: Max(0, Min(9, IfError(Value(waAbschn.Text), 0)))}, If(!IsBlank(ThisItem.EId), Patch(WettkampfAnwEintrag, LookUp(WettkampfAnwEintrag, ID = ThisItem.EId), {Abschnitte: n}); '
              'Patch(colWaListe, ThisItem, {Abschn: n})))')
    liste = galerie('waListe', 'Sort(Sort(colWaListe, Name), Rolle, SortOrder.Descending)', [
        lbl('waName', 'ThisItem.Name', Size='14', Color=F('Text'), FontWeight='If(ThisItem.Rolle = "Trainer", FontWeight.Semibold, FontWeight.Normal)', X='8', Y='4', Width='Parent.TemplateWidth - 330', Height='24'),
        lbl('waRolle', 'If(ThisItem.Rolle = "Trainer", "Trainer", "")', Size='11', Color=F('TextGrau'), X='8', Y='28', Width='100', Height='18'),
        lbl('waAbschnL', t('Abschn.'), Size='11', Color=F('TextGrau'), X='Parent.TemplateWidth - 300', Y='8', Width='50', Height='34', Visible='ThisItem.Rolle = "Trainer" && ThisItem.Status = "anwesend"'),
        txt('waAbschn', 'Text(ThisItem.Abschn)', Format='TextFormat.Number', X='Parent.TemplateWidth - 250', Y='8', Width='40', Height='34', OnChange=abschn,
            Visible='ThisItem.Rolle = "Trainer" && ThisItem.Status = "anwesend"', DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)'),
        rect('waLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
    ] + knoepfe, TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 52')
    wks = 'Sort(Filter(Wettkaempfe, Bis >= DateAdd(Today(), -120, TimeUnit.Days) && Von <= DateAdd(Today(), 60, TimeUnit.Days)), Von, SortOrder.Descending)'
    inhalt = [
        karte('waK', [
            zeile('waWahl', [
                cbx('waWk', wks, DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Wettkampf …'), Width='260', Height='36', OnChange=neu_laden),
                cbx('waTag', f'Sort(Filter(WettkampfTage, Wettkampf.Id = {WK}.ID), Datum)', DisplayFields='["Datum"]', SearchFields='["Datum"]', SelectMultiple='false', IsSearchable='false',
                    DefaultSelectedItems=f'FirstN(Sort(Filter(WettkampfTage, Wettkampf.Id = {WK}.ID), Datum), 1)', InputTextPlaceholder=t('Tag …'), Width='160', Height='36', OnChange=neu_laden),
                cbx('waGruppe', f'Filter(colGruppenSicht, ID in {WK}.Gruppen.Id)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                    DefaultSelectedItems=f'FirstN(Filter(colGruppenSicht, ID in {WK}.Gruppen.Id), 1)', InputTextPlaceholder=t('Mannschaft …'), Width='200', Height='36', OnChange=neu_laden),
            ], LayoutWrap='true'),
            hinweis('waH', t('Alle stehen zunächst auf „fehlt“. Bei anwesenden Trainern die begleiteten Abschnitte eintragen — daraus entsteht die Wettkampfpauschale in ihrer Abrechnung.')),
            liste,
        ]),
    ]
    zeitgeber = timer('waLader', Duration='300', Start='gWaLaden', AutoStart='false', Repeat='false', Visible='false', OnTimerEnd='Set(gWaLaden, false);\n' + laden)
    return seite(p, t('Wettkampf-Anwesenheit'), inhalt, zurueck='Back()', onvisible=neu_laden, extra=[zeitgeber])


def statistik():
    p = 'scrWkStatistik'
    g, von, bis = 'wsGruppe.Selected', 'wsVon.SelectedDate', 'wsBis.SelectedDate'
    rechnen = (f'ClearCollect(colWsTage, Filter(WettkampfTage, Datum >= {von} && Datum <= {bis}));\n'
               'Clear(colWsS); Clear(colWsE);\n'
               f'ForAll(colWsTage As tg, Collect(colWsS, ForAll(Filter(WettkampfAnwesenheit, Tag.Id = tg.ID && Gruppe.Id = {g}.ID), {{SId: ID}})));\n'
               'ForAll(colWsS As s, Collect(colWsE, ForAll(Filter(WettkampfAnwEintrag, WkAnwesenheit.Id = s.SId && Rolle.Value = "Sportler"), {PId: Person.Id, Status: Status.Value})));\n'
               f'ClearCollect(colWsPers, ForAll(Filter(colPG, GId = {g}.ID && Rolle = "Sportler") As m, With({{e: Filter(colWsE, PId = m.PId)}},\n'
               '  {PId: m.PId, Name: LookUp(Personen, ID = m.PId).Title, Da: CountRows(Filter(e, Status = "anwesend")), Entsch: CountRows(Filter(e, Status = "entschuldigt"))})))')
    inhalt = [karte('wsK', [
        zeile('wsWahl', [
            cbx('wsGruppe', 'Filter(colGruppenSicht, Sparte.Value = "Schwimmen")', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', Width='220', Height='36'),
            datum('wsVon', 'Date(Year(Today()), 1, 1)', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
            datum('wsBis', 'Today()', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
            knopf('wsLos', t('Auswerten'), rechnen, Width='120'),
        ], LayoutWrap='true'),
        lbl('wsSumme', '"Wettkampftage der Mannschaft: " & CountRows(colWsS)', Size='13', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
        galerie('wsListe', 'Sort(colWsPers, Da, SortOrder.Descending)', [
            lbl('wsZ1', 'ThisItem.Name', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='8', Y='4', Width='Parent.TemplateWidth - 16', Height='22'),
            lbl('wsZ2', '"da " & ThisItem.Da & " · entsch. " & ThisItem.Entsch & " · fehlt " & (CountRows(colWsS) - ThisItem.Da - ThisItem.Entsch) & " von " & CountRows(colWsS)',
                Size='12', Color=F('TextGrau'), X='8', Y='26', Width='Parent.TemplateWidth - 16', Height='20'),
            rect('wsLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 52'),
    ])]
    return seite(p, t('Wettkampf-Statistik'), inhalt, zurueck='Back()', onvisible='Clear(colWsPers); Clear(colWsS)')


def mail_empfaenger():
    b, _ = crud('scrWkMailEmpfaenger', 'Wettkampf – Mail-Empfänger', 'WettkampfMailEmpfaenger', [
        ['Title', 'E-Mail', 'text', {'pflicht': True}],
        ['Freigabeanfrage', '„Bitte freigeben“-Mail', 'janein'],
        ['ErinnerungMeldeergebnis', 'Erinnerung Meldeergebnis (3 Tage vorher)', 'janein'],
        ['ErinnerungProtokoll', 'Erinnerung Protokoll (1 Tag danach)', 'janein'],
    ], schreiben='gIstVorstand', zeile2='If(ThisItem.Freigabeanfrage, "Freigabe ", "") & If(ThisItem.ErinnerungMeldeergebnis, "Meldeergebnis ", "") & If(ThisItem.ErinnerungProtokoll, "Protokoll", "")',
        zusatz_pflicht=[('gültige E-Mail', '!IsMatch(scrWkMailEmpfaengerFTitle.Text, Match.Email)')], protokoll_bereich='Schwimmen', zurueck='Back()',
        erklaerung='Feste Empfänger zusätzlich zu allen Konten mit dem Freigabe-Recht. Die Mails verschickt der Ablauf „Wettkampf-Mails“.')
    return b


def bauen():
    return [liste(), wettkampf(), anwesenheit(), statistik(), mail_empfaenger()]
