"""Training: Trainingszeiten (mit Trainer-Ausschluss) und Anwesenheit (alle Sparten)."""
from pa import t, lbl, txt, cbx, tog, datum, galerie, rect, timer
from stil import F, seite, karte, zeile, ueberschrift, hinweis, knopf, darf, darf_sp, menue_punkt, mail, trainer_mails, WOCHENTAGE
from crud import crud
from app import SICHT_ALLE

# Saison, die an einem Datum gilt
SAISON_AM = 'LookUp(Saisons, Start <= {d} && (IsBlank(Ende) || Ende >= {d}))'
# Stunden einer Trainingszeit (Von/Bis als „HH:MM“)
STUNDEN = 'IfError(DateDiff(TimeValue({z}.Von), TimeValue({z}.Bis), TimeUnit.Minutes) / 60, 0)'
WT_NAME = 'LookUp(' + WOCHENTAGE.replace('{', '{{').replace('}', '}}') + ', W = {w}).T'


def trainingszeiten():
    sel = 'ctxscrTrainingszeitenSel'
    zeit_ok = 'IsMatch(scrTrainingszeitenFVon.Text, "^\\d{1,2}:\\d{2}$") && IsMatch(scrTrainingszeitenFBis.Text, "^\\d{1,2}:\\d{2}$")'
    # Trainer der Gruppe mit Schalter „erscheint in der Anwesenheit“
    ausschluss = karte('tzAusK', [
        ueberschrift('tzAusT', t('Trainer in der Anwesenheit')),
        hinweis('tzAusH', t('Ausgeschaltete Trainer erscheinen bei dieser Trainingszeit nicht in der Anwesenheit (z. B. Trainer, die nur eine andere Zeit betreuen).')),
        galerie('tzAusListe', f'Filter(colPG, GId = {sel}.Gruppe.Id && Rolle = "Trainer")', [
            lbl('tzAusName', 'LookUp(Personen, ID = ThisItem.PId, Title)', Size='13', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth - 80', Height='40'),
            tog('tzAusTog', f'IsBlank(LookUp(AnwesenheitAusschluss, Trainingszeit.Id = {sel}.ID && Person.Id = ThisItem.PId))', X='Parent.TemplateWidth - 70', Y='4', Width='60', Height='32',
                DisplayMode='If(gIstVorstand, DisplayMode.Edit, DisplayMode.Disabled)',
                OnCheck=f'RemoveIf(AnwesenheitAusschluss, Trainingszeit.Id = {sel}.ID && Person.Id = ThisItem.PId)',
                OnUncheck=f'If(IsBlank(LookUp(AnwesenheitAusschluss, Trainingszeit.Id = {sel}.ID && Person.Id = ThisItem.PId)), '
                          f'Patch(AnwesenheitAusschluss, Defaults(AnwesenheitAusschluss), {{Title: "", Trainingszeit: {{Id: {sel}.ID, Value: ""}}, Person: {{Id: ThisItem.PId, Value: ""}}}}))'),
        ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
    ], Visible=f'!IsBlank({sel})')
    b, _ = crud('scrTrainingszeiten', 'Trainingszeiten', 'Trainingszeiten', [
        ['Saison', 'Saison', 'lookup', {'liste': 'Saisons', 'pflicht': True, 'items': 'Sort(Saisons, Start, SortOrder.Descending)'}],
        ['Gruppe', 'Mannschaft / Gruppe', 'lookup', {'liste': 'Gruppen', 'pflicht': True, 'items': 'colGruppen'}],
        ['Wochentag', 'Wochentag', 'auswahl', {'tabelle': WOCHENTAGE, 'pflicht': True}],
        ['Von', 'Von (HH:MM)', 'text', {'pflicht': True}],
        ['Bis', 'Bis (HH:MM)', 'text', {'pflicht': True}],
    ], schreiben=darf('schwimmen.slot.update', 'triathlon.slot.update', 'fitness.slot.update'),
        items='Sort(Filter(Trainingszeiten, IsBlank(tzSaison.Selected) || Saison.Id = tzSaison.Selected.ID), Wochentag)',
        zeile1='ThisItem.Gruppe.Value', zeile2=WT_NAME.format(w='ThisItem.Wochentag') + ' & " " & ThisItem.Von & "–" & ThisItem.Bis & " · " & ThisItem.Saison.Value',
        zusatz_pflicht=[('Zeiten im Format HH:MM', f'!({zeit_ok})')],
        protokoll_bereich='Training', zusatz_unten=[ausschluss],
        filter_kinder=[cbx('tzSaison', 'Sort(Saisons, Start, SortOrder.Descending)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                           DefaultSelectedItems='FirstN(Filter(Saisons, Aktiv = true), 1)', InputTextPlaceholder=t('Saison …'), Width='220', Height='36')],
        loeschen_erlaubt=darf('schwimmen.slot.delete', 'triathlon.slot.delete', 'fitness.slot.delete'))
    menue_punkt(b.name, 'Trainingszeiten', darf('schwimmen.slot.read', 'triathlon.slot.read', 'fitness.slot.read', 'schwimmen.slot.update'))
    return b


# ── Anwesenheit ─────────────────────────────────────────────────────────
G = 'anGruppe.Selected'
D = 'anDatum.SelectedDate'
Z = 'anZeit.Selected'

# Liste der Teilnehmer neu aufbauen (nach Wechsel von Gruppe/Datum/Zeit und nach Sammelaktionen)
LADEN = f'''If(IsBlank({G}) || IsBlank({Z}), Set(gAnwS, Blank()); Clear(colAnwListe),
  Set(gAnwS, LookUp(Anwesenheit, Gruppe.Id = {G}.ID && Datum = {D} && Trainingszeit.Id = {Z}.ID));
  Set(gAusfall, LookUp(Trainingsausfall, Trainingszeit.Id = {Z}.ID && Datum = {D}));
  ClearCollect(colAnwAus, ForAll(Filter(AnwesenheitAusschluss, Trainingszeit.Id = {Z}.ID), {{PId: Person.Id}}));
  ClearCollect(colEint, ForAll(Filter(AnwesenheitEintrag, Anwesenheit.Id = Coalesce(gAnwS.ID, -1)), {{EId: ID, PId: Person.Id, Rolle: Rolle.Value, Status: Status.Value}}));
  ClearCollect(colAnwFest,
    ForAll(Filter(colPG, GId = {G}.ID && Rolle = "Sportler"), {{PId: PId, Rolle: "Sportler", Springer: false}}),
    ForAll(Filter(colPG, GId = {G}.ID && Rolle = "Trainer" && !(PId in colAnwAus.PId)), {{PId: PId, Rolle: "Trainer", Springer: false}}));
  ClearCollect(colAnwSpr, ForAll(Filter(Springer, Trainingszeit.Id = {Z}.ID && Datum = {D}) As s, {{PId: s.Person.Id, Rolle: "Trainer", Springer: true}}));
  ClearCollect(colAnwRoh, colAnwFest, Filter(colAnwSpr, !(PId in colAnwFest.PId)),
    ForAll(Filter(colEint, !(PId in colAnwFest.PId) && !(PId in colAnwSpr.PId)) As e, {{PId: e.PId, Rolle: e.Rolle, Springer: false}}));
  ClearCollect(colAnwListe, ForAll(Distinct(colAnwRoh, PId) As u,
    With({{a: LookUp(colAnwRoh, PId = u.Value), p: LookUp(Personen, ID = u.Value), e: LookUp(colEint, PId = u.Value)}},
      {{PId: u.Value, Name: p.Title, Aktiv: p.Aktiv, Rolle: a.Rolle, Springer: a.Springer, Status: Coalesce(e.Status, ""), EId: e.EId}})));
  RemoveIf(colAnwListe, !Aktiv && IsBlank(EId)))'''

# Neu laden kurz nach einer Änderung (Zeitgeber), damit abhängige Felder schon umgestellt sind
NEU_LADEN = 'Set(gAnwLaden, false); Set(gAnwLaden, true)'

# Termin anlegen, falls es ihn noch nicht gibt
TERMIN = (f'If(IsBlank(gAnwS), Set(gAnwS, Patch(Anwesenheit, Defaults(Anwesenheit), {{Title: "", Gruppe: {{Id: {G}.ID, Value: {G}.Title}}, '
          f'Trainingszeit: {{Id: {Z}.ID, Value: ""}}, Datum: {D}, Ausgefallen: !IsBlank(gAusfall), Ausfallgrund: Coalesce(gAusfall.Title, "")}})))')


def status_setzen(status, rec='ThisItem'):
    return (f'{TERMIN};\n'
            f'With({{e: If(IsBlank({rec}.EId), Patch(AnwesenheitEintrag, Defaults(AnwesenheitEintrag), {{Title: "", Anwesenheit: {{Id: gAnwS.ID, Value: ""}}, '
            f'Person: {{Id: {rec}.PId, Value: {rec}.Name}}, Rolle: {{Value: {rec}.Rolle}}, Status: {{Value: {t(status)}}}}}), '
            f'Patch(AnwesenheitEintrag, LookUp(AnwesenheitEintrag, ID = {rec}.EId), {{Status: {{Value: {t(status)}}}}}))}},\n'
            f'  If(IsError(e), Notify("Speichern fehlgeschlagen: " & FirstError.Message, NotificationType.Error), Patch(colAnwListe, {rec}, {{Status: {t(status)}, EId: e.ID}})))')


def anwesenheit():
    p = 'scrAnwesenheit'
    menue_punkt(p, 'Anwesenheit', darf('schwimmen.anw.read', 'triathlon.anw.read', 'fitness.anw.read'))
    schreiben = f'(!IsBlank({G}) && {darf_sp(G + ".Sparte.Value", "anw.update")} && ({SICHT_ALLE} || {G}.ID in colMeineGruppen.GruppeId) && IsBlank(gAusfall))'
    anlegen_ok = f'{darf_sp(G + ".Sparte.Value", "anw.create")}'
    farbe = lambda s: {'anwesend': ('Gruen', 'GruenHell'), 'abwesend': ('Rot', 'RotHell'), 'entschuldigt': ('Gelb', 'GelbHell')}[s]
    knoepfe = []
    for i, (s, kurz) in enumerate([('anwesend', 'A'), ('abwesend', 'F'), ('entschuldigt', 'E')]):
        c, h = farbe(s)
        knoepfe.append(lbl(f'anK{kurz}', t({'anwesend': 'da', 'abwesend': 'fehlt', 'entschuldigt': 'entsch.'}[s]),
                           Align='Align.Center', Size='12', X=f'Parent.TemplateWidth - {3 - i} * 76', Y='8', Width='70', Height='36',
                           Fill=f'If(ThisItem.Status = {t(s)}, {F(c)}, {F(h)})', Color=f'If(ThisItem.Status = {t(s)}, {F("Weiss")}, {F(c)})',
                           RadiusTopLeft='6', RadiusTopRight='6', RadiusBottomLeft='6', RadiusBottomRight='6',
                           DisplayMode=f'If({schreiben} && (!IsBlank(gAnwS) || {anlegen_ok}), DisplayMode.Edit, DisplayMode.Disabled)',
                           OnSelect=f'If(({schreiben}) && (!IsBlank(gAnwS) || {anlegen_ok}), ' + status_setzen(s) + ')',
                           AccessibleLabel=f'ThisItem.Name & ": {s}"'))
    liste = galerie('anListe', 'Sort(Sort(colAnwListe, Name), Rolle, SortOrder.Descending)', [
        lbl('anName', 'ThisItem.Name', Size='14', Color=F('Text'), FontWeight='If(ThisItem.Rolle = "Trainer", FontWeight.Semibold, FontWeight.Normal)',
            X='8', Y='4', Width='Parent.TemplateWidth - 250', Height='26'),
        lbl('anRolle', 'If(ThisItem.Rolle = "Trainer", If(ThisItem.Springer, "Springer", "Trainer"), "")', Size='11', Color=F('TextGrau'), X='8', Y='28', Width='Parent.TemplateWidth - 250', Height='18'),
        rect('anLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
    ] + knoepfe, TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 52')

    alle_da = (f'{TERMIN};\n'
               'ForAll(Filter(colAnwListe, Rolle = "Sportler" && IsBlank(Status)) As r,\n'
               '  Patch(AnwesenheitEintrag, Defaults(AnwesenheitEintrag), {Title: "", Anwesenheit: {Id: gAnwS.ID, Value: ""}, Person: {Id: r.PId, Value: r.Name}, Rolle: {Value: "Sportler"}, Status: {Value: "anwesend"}}));\n'
               + LADEN)
    ausfall = (f'If(IsBlank(gAusfall),\n'
               f'  Set(gAusfall, Patch(Trainingsausfall, Defaults(Trainingsausfall), {{Title: anGrund.Text, Trainingszeit: {{Id: {Z}.ID, Value: ""}}, Datum: {D}}}));\n'
               f'  If(!IsBlank(gAnwS), Set(gAnwS, Patch(Anwesenheit, gAnwS, {{Ausgefallen: true, Ausfallgrund: anGrund.Text}})));\n'
               f'  LSV07Protokoll.Run("anw.ausfall", "Anwesenheit", "Trainingsausfall", Text(gAusfall.ID), {G}.Title & " " & Text({D}, "dd.mm.yyyy"), anGrund.Text),\n'
               f'  Remove(Trainingsausfall, gAusfall); Set(gAusfall, Blank());\n'
               f'  If(!IsBlank(gAnwS), Set(gAnwS, Patch(Anwesenheit, gAnwS, {{Ausgefallen: false, Ausfallgrund: ""}})));\n'
               f'  LSV07Protokoll.Run("anw.ausfall_weg", "Anwesenheit", "Trainingsausfall", "", {G}.Title & " " & Text({D}, "dd.mm.yyyy"), ""))')
    loeschen = (f'If(!ctxAnwLoesch, UpdateContext({{ctxAnwLoesch: true}}),\n'
                f'  RemoveIf(AnwesenheitEintrag, Anwesenheit.Id = gAnwS.ID); Remove(Anwesenheit, gAnwS);\n'
                f'  LSV07Protokoll.Run("anw.loeschen", "Anwesenheit", "Anwesenheit", "", {G}.Title & " " & Text({D}, "dd.mm.yyyy"), "");\n'
                f'  UpdateContext({{ctxAnwLoesch: false}}); {LADEN})')
    zeiten = (f'Filter(Trainingszeiten, Gruppe.Id = {G}.ID && Wochentag = Weekday({D}, StartOfWeek.Monday) && '
              f'Saison.Id = {SAISON_AM.format(d=D)}.ID)')
    kopf = karte('anKopfK', [
        zeile('anWahl', [
            cbx('anGruppe', 'colGruppenSicht', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                DefaultSelectedItems='Filter(colGruppenSicht, ID = Coalesce(gEinst.Standardgruppe.Id, First(Filter(colGruppenSicht, ID in colMeineGruppen.GruppeId)).ID, First(colGruppenSicht).ID))',
                InputTextPlaceholder=t('Mannschaft …'), Width='220', Height='36', OnChange=NEU_LADEN),
            datum('anDatum', 'Today()', Width='170', Height='36', Format='DateTimeFormat.ShortDate', OnChange=NEU_LADEN),
            cbx('anZeit', zeiten, DisplayFields='["Von"]', SearchFields='["Von"]', SelectMultiple='false', IsSearchable='false',
                DefaultSelectedItems=f'FirstN({zeiten}, 1)', InputTextPlaceholder=t('Zeit …'), Width='120', Height='36', OnChange=NEU_LADEN),
        ], LayoutWrap='true'),
        hinweis('anKeineZeit', t('An diesem Tag hat die Mannschaft keine Trainingszeit (Saison und Trainingszeiten prüfen).'), art='Gelb',
                Visible=f'!IsBlank({G}) && IsEmpty({zeiten})'),
        hinweis('anAusgefallen', '"Training ausgefallen" & If(IsBlank(gAusfall.Title), "", ": " & gAusfall.Title)', art='Rot', Visible='!IsBlank(gAusfall)'),
        lbl('anZaehler', 'If(IsBlank(gAnwS), "Noch nicht erfasst.", "Anwesend: " & CountRows(Filter(colAnwListe, Rolle = "Sportler" && Status = "anwesend")) & " von " & CountRows(Filter(colAnwListe, Rolle = "Sportler")))',
            Size='12', Color=F('TextGrau'), Height='22', Width='Parent.Width - 32', Visible=f'!IsBlank({Z})'),
        zeile('anAktionen', [
            knopf('anAlleDa', t('Alle übrigen Sportler „da“'), alle_da, art='Zweit', Width='220', Visible=f'{schreiben} && (!IsBlank(gAnwS) || {anlegen_ok}) && !IsBlank({Z})'),
            knopf('anLoeschen', 'If(ctxAnwLoesch, "Wirklich löschen?", "Erfassung löschen")', loeschen, art='Rot', Width='170',
                  Visible=f'!IsBlank(gAnwS) && ({darf_sp(G + ".Sparte.Value", "anw.delete_all")} || ({darf_sp(G + ".Sparte.Value", "anw.delete")} && gAnwS.\'Created By\'.Email = User().Email))'),
        ], LayoutWrap='true'),
    ])
    ausfall_k = karte('anAusK', [
        ueberschrift('anAusT', t('Ausfall')),
        zeile('anAusZ', [
            txt('anGrund', 'Coalesce(gAusfall.Title, "")', HintText=t('Grund (z. B. Bad geschlossen)'), Width='260', Height='36', DisplayMode='If(IsBlank(gAusfall), DisplayMode.Edit, DisplayMode.View)'),
            knopf('anAusKnopf', 'If(IsBlank(gAusfall), "Als ausgefallen markieren", "Ausfall aufheben")', ausfall, art='Rot', Width='220'),
        ], LayoutWrap='true'),
    ], Visible=f'!IsBlank({Z}) && {darf_sp(G + ".Sparte.Value", "anw.ausfall")} && ({SICHT_ALLE} || {G}.ID in colMeineGruppen.GruppeId)')
    plan = karte('anPlanK', [
        ueberschrift('anPlanT', t('Plan des Tages')),
        galerie('anPlan', f'Filter(TPZuordnung, Gruppe.Id = {G}.ID && Datum = {D})', [
            lbl('anPlanN', 'ThisItem.Plan.Value', Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth', Height='36',
                OnSelect='Navigate(scrTPAnsicht, ScreenTransition.None, {ctxTP: LookUp(Trainingsplaene, ID = ThisItem.Plan.Id)})'),
        ], TemplateSize='36', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 36'),
    ], Visible=f'!IsBlank({G}) && !IsEmpty(anPlan.AllItems)')
    inhalt = [kopf, plan, karte('anListeK', [liste, hinweis('anLeer', t('Keine Teilnehmer.'), Visible='IsEmpty(colAnwListe)')], Visible=f'!IsBlank({Z})'), ausfall_k,
              karte('anStatK', [knopf('anStat', t('Statistik'), 'Navigate(scrAnwStatistik, ScreenTransition.None)', art='Zweit', Width='120')])]
    zeitgeber = timer('anLader', Duration='300', Start='gAnwLaden', AutoStart='false', Repeat='false', Visible='false', OnTimerEnd='Set(gAnwLaden, false);\n' + LADEN)
    return seite(p, t('Anwesenheit'), inhalt, onvisible='UpdateContext({ctxAnwLoesch: false}); ' + NEU_LADEN, extra=[zeitgeber])


# ── Springer ────────────────────────────────────────────────────────────
QUARTAL_OFFEN = ('With({{a: LookUp(Abrechnungen, Person.Id = {pid} && Bereich.Value = "Schwimmen" && Quartal.Value = "Q" & RoundUp(Month({d}) / 3, 0) && Jahr = Year({d}))}}, '
                 'IsBlank(a) || a.Status.Value in ["entwurf", "zurueckgegeben"])')


def springer():
    p = 'scrSpringer'
    menue_punkt(p, 'Springer', darf('schwimmen.springer.read', 'schwimmen.springer.eintragen'))
    laden = (
        'Set(gSpVon, DateAdd(Today(), 7 * gSpWoche, TimeUnit.Days)); Set(gSpBis, DateAdd(gSpVon, 27, TimeUnit.Days));\n'
        'ClearCollect(colTz, ForAll(Filter(Trainingszeiten, LookUp(colGruppen, ID = Gruppe.Id).Sparte.Value = "Schwimmen") As z,\n'
        '  With({s: LookUp(Saisons, ID = z.Saison.Id)}, {ZId: z.ID, GId: z.Gruppe.Id, Gruppe: z.Gruppe.Value, W: z.Wochentag, Von: z.Von, Bis: z.Bis, SStart: s.Start, SEnde: s.Ende})));\n'
        'ClearCollect(colSp, ForAll(Filter(Springer, Datum >= gSpVon && Datum <= gSpBis), {SId: ID, ZId: Trainingszeit.Id, Datum: Datum, PId: Person.Id, Name: Person.Value}));\n'
        'ClearCollect(colAusf, ForAll(Filter(Trainingsausfall, Datum >= gSpVon && Datum <= gSpBis), {ZId: Trainingszeit.Id, Datum: Datum, Grund: Title}));\n'
        'Clear(colSpPlan);\n'
        'ForAll(Sequence(28, 0) As n, With({d: DateAdd(gSpVon, n.Value, TimeUnit.Days)},\n'
        '  Collect(colSpPlan, ForAll(Filter(colTz, W = Weekday(d, StartOfWeek.Monday) && SStart <= d && (IsBlank(SEnde) || SEnde >= d)) As z,\n'
        '    {Datum: d, ZId: z.ZId, GId: z.GId, Gruppe: z.Gruppe, Von: z.Von, Bis: z.Bis}))))')
    sp_von = 'Filter(colSp, ZId = ThisItem.ZId && Datum = ThisItem.Datum)'
    wer = 'If(gIstVorstand && !IsBlank(spFuer.Selected), spFuer.Selected, gIch)'
    eintragen = (
        f'With({{w: {wer}, d: ThisItem.Datum}},\n'
        '  If(IsBlank(w) || !w.IstTrainer, Notify("Sie sind nicht als Trainer eingetragen.", NotificationType.Error),\n'
        '    ThisItem.GId in Filter(colPG, PId = w.ID && Rolle = "Trainer").GId, Notify("Bereits fester Trainer dieser Mannschaft.", NotificationType.Warning),\n'
        '    d < Today() && !gIstVorstand, Notify("Für vergangene Trainings kann man sich nicht nachträglich eintragen.", NotificationType.Warning),\n'
        '    !IsBlank(LookUp(colAusf, ZId = ThisItem.ZId && Datum = d)), Notify("Dieses Training ist als ausgefallen markiert.", NotificationType.Warning),\n'
        f'    CountRows({sp_von}) >= 2, Notify("Für dieses Training sind bereits 2 Springer eingetragen.", NotificationType.Warning),\n'
        f'    !IsBlank(LookUp({sp_von}, PId = w.ID)), Notify("Schon eingetragen.", NotificationType.Information),\n'
        f'    w.ID = gIch.ID && !({QUARTAL_OFFEN.format(pid="w.ID", d="d")}), Notify("Die Abrechnung für dieses Quartal ist bereits eingereicht.", NotificationType.Warning),\n'
        '    With({e: Patch(Springer, Defaults(Springer), {Title: "", Trainingszeit: {Id: ThisItem.ZId, Value: ""}, Datum: d, Person: {Id: w.ID, Value: w.Title}})},\n'
        '      If(IsError(e), Notify("Eintragen fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
        '        Collect(colSp, {SId: e.ID, ZId: ThisItem.ZId, Datum: d, PId: w.ID, Name: w.Title});\n'
        '        LSV07Protokoll.Run("springer.eintragen", "Springer", "Springer", Text(e.ID), w.Title, ThisItem.Gruppe & " " & Text(d, "dd.mm.yyyy"));\n'
        '        ' + mail(trainer_mails('ThisItem.GId'), '"Springer eingetragen – " & ThisItem.Gruppe',
                       '"Hallo," & Char(10) & Char(10) & w.Title & " hat sich als Springer für folgendes Training eingetragen:" & Char(10) & Char(10) & '
                       '"Mannschaft: " & ThisItem.Gruppe & Char(10) & "Datum: " & Text(d, "dddd, dd.mm.yyyy", "de-DE") & Char(10) & "Zeit: " & ThisItem.Von & " – " & ThisItem.Bis & Char(10) & Char(10) & "Automatische Benachrichtigung."',
                       'mail_springer_eintrag') + ';\n'
        '        Notify("Eingetragen.", NotificationType.Success)))))')
    austragen = (
        f'With({{s: LookUp({sp_von}, PId = gIch.ID || gIstVorstand)}},\n'
        '  If(IsBlank(s), Notify("Kein eigener Eintrag.", NotificationType.Information),\n'
        '    ThisItem.Datum < Today() && !gIstVorstand, Notify("Vergangene Einsätze können nicht mehr ausgetragen werden.", NotificationType.Warning),\n'
        '    Remove(Springer, LookUp(Springer, ID = s.SId)); RemoveIf(colSp, SId = s.SId);\n'
        '    LSV07Protokoll.Run("springer.austragen", "Springer", "Springer", Text(s.SId), s.Name, ThisItem.Gruppe & " " & Text(ThisItem.Datum, "dd.mm.yyyy"));\n'
        '    ' + mail(trainer_mails('ThisItem.GId'), '"Springer ausgetragen – " & ThisItem.Gruppe',
                     '"Hallo," & Char(10) & Char(10) & s.Name & " hat sich als Springer für folgendes Training ausgetragen:" & Char(10) & Char(10) & '
                     '"Mannschaft: " & ThisItem.Gruppe & Char(10) & "Datum: " & Text(ThisItem.Datum, "dddd, dd.mm.yyyy", "de-DE") & Char(10) & "Zeit: " & ThisItem.Von & " – " & ThisItem.Bis',
                     'mail_springer_austrag') + '))')
    items = ('Sort(Sort(Filter(colSpPlan As q, (!spEigene.Value || q.GId in colMeineGruppen.GruppeId || !IsBlank(LookUp(colSp, ZId = q.ZId && Datum = q.Datum && PId = gIch.ID))) && '
             '(!spOffen.Value || CountRows(Filter(colSp, ZId = q.ZId && Datum = q.Datum)) < 2)), Von), Datum)')
    inhalt = [
        karte('spK', [
            zeile('spWahl', [
                knopf('spFrueher', t('◀'), 'Set(gSpWoche, gSpWoche - 4);\n' + laden, art='Zweit', Width='44', AccessibleLabel=t('Frühere Wochen')),
                knopf('spSpaeter', t('▶'), 'Set(gSpWoche, gSpWoche + 4);\n' + laden, art='Zweit', Width='44', AccessibleLabel=t('Spätere Wochen')),
                lbl('spWocheL', '"ab " & Text(gSpVon, "dd.mm.") & " (4 Wochen)"', Size='12', Color=F('TextGrau'), Width='170', Height='36'),
                tog('spEigene', 'false', Width='60', Height='32'), lbl('spEigeneL', t('nur eigene'), Size='12', Color=F('TextGrau'), Width='80', Height='32'),
                tog('spOffen', 'false', Width='60', Height='32'), lbl('spOffenL', t('nur offene'), Size='12', Color=F('TextGrau'), Width='80', Height='32'),
            ], LayoutWrap='true'),
            zeile('spFuerZ', [
                lbl('spFuerL', t('Eintragen für:'), Size='12', Color=F('TextGrau'), Width='100', Height='36'),
                cbx('spFuer', 'Sort(Filter(Personen, IstTrainer = true && Aktiv = true), Title)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true',
                    InputTextPlaceholder=t('mich selbst'), Width='240', Height='36'),
            ], Visible='gIstVorstand'),
            galerie('spListe', items, [
                lbl('spZ1', 'Text(ThisItem.Datum, "ddd dd.mm.", "de-DE") & " · " & ThisItem.Von & "–" & ThisItem.Bis & " · " & ThisItem.Gruppe', Size='14', FontWeight='FontWeight.Semibold',
                    Color=F('Text'), X='8', Y='4', Width='Parent.TemplateWidth - 140', Height='24'),
                lbl('spZ2', f'With({{a: LookUp(colAusf, ZId = ThisItem.ZId && Datum = ThisItem.Datum)}}, If(!IsBlank(a), "Ausgefallen" & If(IsBlank(a.Grund), "", ": " & a.Grund), '
                    f'Coalesce(Concat({sp_von}, Name, ", "), "noch kein Springer")))', Size='12', Color=F('TextGrau'), X='8', Y='28', Width='Parent.TemplateWidth - 140', Height='20'),
                knopf('spEin', t('Eintragen'), eintragen, X='Parent.TemplateWidth - 124', Y='10', Width='116', Height='32', Size='12',
                      Visible=f'{darf("schwimmen.springer.eintragen")} && IsBlank(LookUp({sp_von}, PId = {wer}.ID)) && CountRows({sp_von}) < 2 && IsBlank(LookUp(colAusf, ZId = ThisItem.ZId && Datum = ThisItem.Datum))'),
                knopf('spAus', t('Austragen'), austragen, art='Rot', X='Parent.TemplateWidth - 124', Y='10', Width='116', Height='32', Size='12',
                      Visible=f'{darf("schwimmen.springer.austragen", "schwimmen.springer.eintragen")} && (!IsBlank(LookUp({sp_von}, PId = gIch.ID)) || (gIstVorstand && !IsEmpty({sp_von})))'),
                rect('spLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='54', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 14) * 54'),
            hinweis('spLeer', t('Keine Trainings im Zeitraum.'), Visible='IsEmpty(spListe.AllItems)'),
        ]),
    ]
    return seite(p, t('Springer'), inhalt, onvisible='Set(gSpWoche, 0);\n' + laden)


def statistik():
    """Anwesenheit je Person und Zeitraum (alle Sparten), auch als Saisonbericht."""
    p = 'scrAnwStatistik'
    g, von, bis = 'asGruppe.Selected', 'asVon.SelectedDate', 'asBis.SelectedDate'
    rechnen = (f'ClearCollect(colAsS, ForAll(Filter(Anwesenheit, Gruppe.Id = {g}.ID && Datum >= {von} && Datum <= {bis} && !Ausgefallen), {{SId: ID, Datum: Datum}}));\n'
               'Clear(colAsE); ForAll(colAsS As s, Collect(colAsE, ForAll(Filter(AnwesenheitEintrag, Anwesenheit.Id = s.SId), {PId: Person.Id, Rolle: Rolle.Value, Status: Status.Value})));\n'
               f'ClearCollect(colAsP, ForAll(Filter(colPG, GId = {g}.ID) As m, With({{e: Filter(colAsE, PId = m.PId)}},\n'
               '  {PId: m.PId, Name: LookUp(Personen, ID = m.PId).Title, Rolle: m.Rolle, Da: CountRows(Filter(e, Status = "anwesend")), Fehlt: CountRows(Filter(e, Status = "abwesend")), Entsch: CountRows(Filter(e, Status = "entschuldigt"))})))')
    kopieren = ('Copy("Name" & Char(9) & "Rolle" & Char(9) & "anwesend" & Char(9) & "abwesend" & Char(9) & "entschuldigt" & Char(9) & "Trainings" & Char(10) & '
                'Concat(Sort(colAsP, Name), Name & Char(9) & Rolle & Char(9) & Da & Char(9) & Fehlt & Char(9) & Entsch & Char(9) & CountRows(colAsS), Char(10))); Notify("Kopiert.", NotificationType.Success)')
    inhalt = [karte('asK', [
        zeile('asWahl', [
            cbx('asGruppe', 'colGruppenSicht', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', DefaultSelectedItems='FirstN(colGruppenSicht, 1)', Width='220', Height='36'),
            datum('asVon', 'Coalesce(LookUp(Saisons, Aktiv = true).Start, Date(Year(Today()), 1, 1))', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
            datum('asBis', 'Today()', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
            knopf('asLos', t('Auswerten'), rechnen, Width='120'),
            knopf('asKopie', t('Für Excel kopieren'), kopieren, art='Zweit', Width='160'),
        ], LayoutWrap='true'),
        lbl('asSumme', '"Trainings im Zeitraum: " & CountRows(colAsS)', Size='13', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
        galerie('asListe', 'Sort(Sort(colAsP, Name), Rolle, SortOrder.Descending)', [
            lbl('asZ1', 'ThisItem.Name & If(ThisItem.Rolle = "Trainer", " (Trainer)", "")', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='8', Y='4', Width='Parent.TemplateWidth - 16', Height='22'),
            lbl('asZ2', '"da " & ThisItem.Da & " · fehlt " & ThisItem.Fehlt & " · entsch. " & ThisItem.Entsch & " von " & CountRows(colAsS) & If(CountRows(colAsS) = 0, "", " (" & Text(ThisItem.Da / CountRows(colAsS), "0 %") & ")")',
                Size='12', Color=F('TextGrau'), X='8', Y='26', Width='Parent.TemplateWidth - 16', Height='20'),
            rect('asLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 52'),
    ])]
    return seite(p, t('Anwesenheit – Statistik'), inhalt, zurueck='Back()', onvisible='Clear(colAsP); Clear(colAsS)')


def bauen():
    return [anwesenheit(), statistik(), springer(), trainingszeiten()]
