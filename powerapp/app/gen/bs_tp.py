"""Trainingspläne (Schwimmen): Liste mit Papierkorb, Editor mit Gliederung (Abschnitte, Serien),
Ansicht/Druck, Vollbild am Beckenrand mit Uhr, Planung (Kalender, Wochenziel), Session-Vorlagen.

Ein Plan speichert seine Zeilen als JSON im Feld „Inhalt“ (wie im Export):
  {art: session|abschnitt|serie|serie_ende, titel, wdh, anzahl, strecke, beschreibung, ausruestung,
   kommentar, videos, werkzeuge, abgang (Sekunden), intensitaet}
Nur der Ersteller (oder Vorstand) bearbeitet; „freigegeben“ zeigt den Plan anderen Trainern."""
from pa import t, lbl, txt, dd, cbx, tog, datum, galerie, rect, icon, timer
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf, darf, menue_punkt, hochladen
from app import SICHT_ALLE

INTENS = ('Table({W: "", T: "—"}, {W: "REKOM", T: "Kompensation"}, {W: "GA1", T: "Grundlagenausdauer 1"}, {W: "GA2", T: "Grundlagenausdauer 2"}, '
          '{W: "EB", T: "Entwicklungsbereich"}, {W: "SA", T: "Schnelligkeitsausdauer"}, {W: "S", T: "Schnelligkeit"}, {W: "TECH", T: "Technik"})')
EIGEN = "(gIstVorstand || {p}.'Created By'.Email = User().Email)"
LESEN = darf('schwimmen.trainingsplan.read')

# Meter einer Zeile aus Anzahl und Strecke (Regeln wie im internen Bereich, vereinfacht auf dieselben Beispiele)
FAKTOR = ('With({{a: Lower(Trim({a}))}}, If(IsBlank(a), 1, IsMatch(a, "^\\d{{1,3}}(\\s*[x×*]\\s*\\d{{1,3}})*\\s*[x×*]?$"), '
          'Round(Exp(Sum(MatchAll(a, "\\d+"), Ln(Value(FullMatch)))), 0), 0))')
METER = ('With({{s: Lower(Trim({s}))}}, With({{m: Coalesce(Match(s, "(?:(?<a>\\d{{1,3}})\\s*[x×*]\\s*)?(?:(?<b>\\d{{1,3}})\\s*[x×*]\\s*)?(?<v>\\d{{2,5}})\\s*(?:m|meter)(?![a-zäöüß])"), '
         'Match(s, "^(?:(?<a>\\d{{1,3}})\\s*[x×*]\\s*)?(?:(?<b>\\d{{1,3}})\\s*[x×*]\\s*)?(?<v>\\d{{2,5}})(?=\\s|$)(?!\\s*(?:min|sek|sec|std|stunde)|\\s*s(?![a-zäöüß]))"))}}, '
         'If(IsBlank(m), 0, Value(m.v) * If(IsBlank(m.a), 1, Value(m.a)) * If(IsBlank(m.b), 1, Value(m.b)))))')
ZEILE_M = f'({FAKTOR.format(a="{z}.Anzahl")} * {METER.format(s="{z}.Strecke")})'


def zeile_meter(z):
    return ZEILE_M.replace('{z}', z)


# Umfang: Sessions × Wiederholungen der Serie, in der sie stehen
UMFANG = ('Sum(Filter(colTP, Art = "session") As z, ' + zeile_meter('z') +
          ' * Coalesce(LookUp(Sort(Filter(colTP, Nr < z.Nr && Art in ["serie", "serie_ende"]), Nr, SortOrder.Descending), true).Wdh, 1))')
# Hinweis: serie_ende hat Wdh 1, serie die Wiederholungen — die letzte Gliederungszeile vor der Session zählt.

LADEN = ('With({roh: IfError(Table(ParseJSON({p}.Inhalt)), Table(ParseJSON("[]")))},\n'
         '  ClearCollect(colTP, ForAll(Sequence(CountRows(roh)) As i, With({z: Index(roh, i.Value).Value},\n'
         '    {Nr: i.Value * 10, Art: Coalesce(Text(z.art), "session"), Titel: Coalesce(Text(z.titel), ""), Wdh: If(Text(z.art) = "serie", Coalesce(Value(z.wdh), 2), 1),\n'
         '     Anzahl: Coalesce(Text(z.anzahl), ""), Strecke: Coalesce(Text(z.strecke), ""), Beschreibung: Coalesce(Text(z.beschreibung), ""), Ausruestung: Coalesce(Text(z.ausruestung), ""),\n'
         '     Kommentar: Coalesce(Text(z.kommentar), ""), Videos: IfError(Concat(Table(z.videos), Text(ThisRecord.Value), Char(10)), Coalesce(Text(z.videos), "")),\n'
         '     Werkzeuge: IfError(Text(z.werkzeuge), IfError(JSON(z.werkzeuge, JSONFormat.Compact), "")), Abgang: Coalesce(Value(z.abgang), 0), Intensitaet: Coalesce(Text(z.intensitaet), "")}))))')
INHALT_JSON = ('JSON(ForAll(Sort(colTP, Nr) As z, {art: z.Art, titel: z.Titel, wdh: z.Wdh, anzahl: z.Anzahl, strecke: z.Strecke, beschreibung: z.Beschreibung, ausruestung: z.Ausruestung, '
               'kommentar: z.Kommentar, videos: Filter(ForAll(Split(z.Videos, Char(10)) As v, Trim(v.Value)), StartsWith(Value, "http")), werkzeuge: z.Werkzeuge, abgang: z.Abgang, intensitaet: z.Intensitaet}), JSONFormat.Compact)')


def liste():
    p = 'scrTrainingsplaene'
    menue_punkt(p, 'Trainingspläne', LESEN)
    such = 'tlSuche.Text'
    basis = {
        'Meine': "Filter(Trainingsplaene, 'Created By'.Email = User().Email && IsBlank(GeloeschtAm))",
        'Freigegeben': "Filter(Trainingsplaene, Freigegeben = true && IsBlank(GeloeschtAm) && 'Created By'.Email <> User().Email)",
        'Vorlagen': 'Filter(Trainingsplaene, IstVorlage = true && IsBlank(GeloeschtAm))',
        'Papierkorb': "Filter(Trainingsplaene, !IsBlank(GeloeschtAm) && (gIstVorstand || 'Created By'.Email = User().Email))",
    }
    items = ('Sort(Filter(Switch(tlAnsicht.Selected.Value, ' + ', '.join(f'{t(k)}, {v}' for k, v in basis.items() if k != 'Meine') + f', {basis["Meine"]}) As q,\n'
             f'  IsBlank({such}) || {such} in q.Title || {such} in q.Schlagworte || Upper({such}) in q.Intensitaeten), Modified, SortOrder.Descending)')
    neu = ("With({e: Patch(Trainingsplaene, Defaults(Trainingsplaene), {Title: \"Neuer Plan \" & Text(Today(), \"dd.mm.yyyy\"), Inhalt: \"[]\", Freigegeben: false, IstVorlage: false, UmfangM: 0, Schlagworte: \"\", Intensitaeten: \"\"})},\n"
           "  If(IsError(e), Notify(\"Anlegen fehlgeschlagen.\", NotificationType.Error), Navigate(scrTPEditor, ScreenTransition.None, {ctxTP: e})))")
    oeffnen = (f"If(tlAnsicht.Selected.Value = \"Papierkorb\", Notify(\"Im Papierkorb: erst wiederherstellen.\", NotificationType.Information),\n"
               f"  {EIGEN.format(p='ThisItem')}, Navigate(scrTPEditor, ScreenTransition.None, {{ctxTP: ThisItem}}), Navigate(scrTPAnsicht, ScreenTransition.None, {{ctxTP: ThisItem}}))")
    inhalt = [karte('tlK', [
        zeile('tlKopf', [
            ueberschrift('tlT', t('Trainingspläne'), FillPortions='1', LayoutMinWidth='120'),
            knopf('tlNeu', t('+ Neuer Plan'), neu, Width='130'),
            knopf('tlPlanung', t('Planung'), 'Navigate(scrTPPlanung, ScreenTransition.None)', art='Zweit', Width='100'),
            knopf('tlVorl', t('Session-Vorlagen'), 'Navigate(scrTPVorlagen, ScreenTransition.None)', art='Zweit', Width='150'),
        ], LayoutWrap='true'),
        zeile('tlFilter', [
            dd('tlAnsicht', '["Meine", "Freigegeben", "Vorlagen", "Papierkorb"]', Default='"Meine"', Width='150', Height='36'),
            txt('tlSuche', '""', HintText=t('Titel, Schlagwort, Intensität …'), Width='300', Height='36'),
        ], LayoutWrap='true'),
        galerie('tlListe', items, [
            lbl('tlZ1', 'ThisItem.Title', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='4', Width='Parent.TemplateWidth - 180', Height='22', OnSelect='Select(Parent)'),
            lbl('tlZ2', "Text(ThisItem.UmfangM) & \" m\" & If(IsBlank(ThisItem.Intensitaeten), \"\", \" · \" & ThisItem.Intensitaeten) & If(IsBlank(ThisItem.Schlagworte), \"\", \" · \" & ThisItem.Schlagworte) & "
                "\" · \" & ThisItem.'Created By'.DisplayName & If(ThisItem.Freigegeben, \" · freigegeben\", \"\")",
                Size='12', Color=F('TextGrau'), X='12', Y='26', Width='Parent.TemplateWidth - 180', Height='20', OnSelect='Select(Parent)'),
            knopf('tlWieder', t('Wiederherstellen'), 'Patch(Trainingsplaene, ThisItem, {GeloeschtAm: Blank()})', art='Zweit', X='Parent.TemplateWidth - 170', Y='10', Width='120', Height='30', Size='11',
                  Visible='tlAnsicht.Selected.Value = "Papierkorb"'),
            icon('tlEndg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='12', Width='28', Height='28', Visible='tlAnsicht.Selected.Value = "Papierkorb"', AccessibleLabel=t('Endgültig löschen'),
                 OnSelect='RemoveIf(TPZuordnung, Plan.Id = ThisItem.ID); RemoveIf(TPDateien, Plan.Id = ThisItem.ID); '
                          'LSV07Protokoll.Run("trainingsplan.endgueltig", "Schwimmen", "Trainingsplaene", Text(ThisItem.ID), ThisItem.Title, ""); Remove(Trainingsplaene, ThisItem)'),
            rect('tlLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 14) * 52', OnSelect=oeffnen),
        hinweis('tlLeer', t('Keine Pläne.'), Visible='IsEmpty(tlListe.AllItems)'),
    ])]
    return seite(p, t('Trainingspläne'), inhalt)


def editor():
    p = 'scrTPEditor'
    P = 'ctxTP'
    def neu_zeile(art, extra='{}'):
        return (f'With({{n: Coalesce(Max(colTP, Nr), 0) + 10}}, Collect(colTP, {{Nr: n, Art: {t(art)}, Titel: "", Wdh: {"2" if art == "serie" else "1"}, Anzahl: "", Strecke: "", Beschreibung: "", '
                'Ausruestung: "", Kommentar: "", Videos: "", Werkzeuge: "", Abgang: 0, Intensitaet: ""}))')
    def tauschen(richtung):
        nachbar = ('First(Sort(Filter(colTP, Nr < ThisItem.Nr), Nr, SortOrder.Descending))' if richtung < 0 else 'First(Sort(Filter(colTP, Nr > ThisItem.Nr), Nr))')
        return (f'With({{a: ThisItem, b: {nachbar}}}, If(!IsBlank(b), Patch(colTP, a, {{Nr: -1}}); Patch(colTP, b, {{Nr: a.Nr}}); Patch(colTP, LookUp(colTP, Nr = -1), {{Nr: b.Nr}})))')
    aendern = lambda feld, wert: f'Patch(colTP, ThisItem, {{{feld}: {wert}}})'
    ist_s = 'ThisItem.Art = "session"'
    zeilen = galerie('teZeilen', 'Sort(colTP, Nr)', [
        rect('teBand', Fill=f'Switch(ThisItem.Art, "abschnitt", {F("PrimaerHell")}, "serie", {F("GelbHell")}, "serie_ende", {F("GelbHell")}, {F("Karte")})', X='0', Y='0', Width='Parent.TemplateWidth', Height='Parent.TemplateHeight - 2'),
        # Abschnitt/Serie: Titel (+ Wdh.)
        txt('teTitel', 'ThisItem.Titel', HintText='If(ThisItem.Art = "abschnitt", "Abschnitt (z. B. Einschwimmen)", "Serie (Titel)")', X='8', Y='6', Width='Parent.TemplateWidth - 220', Height='32',
            Visible='ThisItem.Art in ["abschnitt", "serie"]', OnChange=aendern('Titel', 'teTitel.Text')),
        txt('teWdh', 'Text(ThisItem.Wdh)', Format='TextFormat.Number', X='Parent.TemplateWidth - 206', Y='6', Width='50', Height='32', Visible='ThisItem.Art = "serie"',
            OnChange=aendern('Wdh', 'Max(1, Min(99, IfError(Value(teWdh.Text), 2)))'), Tooltip=t('Wiederholungen')),
        lbl('teEnde', t('— Ende der Serie —'), Size='12', Color=F('Gelb'), X='8', Y='6', Width='300', Height='32', Visible='ThisItem.Art = "serie_ende"'),
        # Session
        txt('teAnzahl', 'ThisItem.Anzahl', HintText=t('Anz.'), X='8', Y='6', Width='60', Height='32', Visible=ist_s, OnChange=aendern('Anzahl', 'teAnzahl.Text')),
        txt('teStrecke', 'ThisItem.Strecke', HintText=t('Strecke (100m F)'), X='74', Y='6', Width='150', Height='32', Visible=ist_s, OnChange=aendern('Strecke', 'teStrecke.Text')),
        txt('teAbgang', 'If(ThisItem.Abgang > 0, Text(RoundDown(ThisItem.Abgang / 60, 0)) & ":" & Text(Mod(ThisItem.Abgang, 60), "00"), "")', HintText=t('Abg. m:ss'), X='230', Y='6', Width='70', Height='32',
            Visible=ist_s, OnChange=aendern('Abgang', 'If(IsMatch(teAbgang.Text, "^\\d{1,2}:\\d{2}$"), Value(Left(teAbgang.Text, Find(":", teAbgang.Text) - 1)) * 60 + Value(Mid(teAbgang.Text, Find(":", teAbgang.Text) + 1)), IfError(Min(5999, Value(teAbgang.Text)), 0))')),
        cbx('teInt', INTENS, DisplayFields='["W"]', SearchFields='["W"]', SelectMultiple='false', IsSearchable='false', DefaultSelectedItems=f'Filter({INTENS}, W = ThisItem.Intensitaet)',
            X='306', Y='6', Width='90', Height='32', Visible=ist_s, OnChange=aendern('Intensitaet', 'Coalesce(teInt.Selected.W, "")')),
        lbl('teMeter', f'If({ist_s}, Text({zeile_meter("ThisItem")}) & " m", "")', Size='11', Color=F('TextGrau'), X='400', Y='6', Width='60', Height='32'),
        txt('teBeschr', 'ThisItem.Beschreibung', HintText=t('Beschreibung'), X='8', Y='42', Width='Parent.TemplateWidth - 220', Height='32', Visible=ist_s, OnChange=aendern('Beschreibung', 'teBeschr.Text')),
        txt('teAusr', 'ThisItem.Ausruestung', HintText=t('Ausrüstung'), X='8', Y='78', Width='(Parent.TemplateWidth - 220) / 2 - 4', Height='32', Visible=ist_s, OnChange=aendern('Ausruestung', 'teAusr.Text')),
        txt('teKomm', 'ThisItem.Kommentar', HintText=t('Kommentar'), X='(Parent.TemplateWidth - 220) / 2 + 12', Y='78', Width='(Parent.TemplateWidth - 220) / 2 - 4', Height='32', Visible=ist_s,
            OnChange=aendern('Kommentar', 'teKomm.Text')),
        txt('teVideos', 'ThisItem.Videos', HintText=t('Video-Links (je Zeile einer)'), Mode='TextMode.MultiLine', X='8', Y='114', Width='Parent.TemplateWidth - 220', Height='40', Visible=ist_s,
            OnChange=aendern('Videos', 'teVideos.Text')),
        icon('teHoch', 'ChevronUp', Color=F('Primaer'), X='Parent.TemplateWidth - 140', Y='6', Width='30', Height='30', OnSelect=tauschen(-1), AccessibleLabel=t('Nach oben')),
        icon('teRunter', 'ChevronDown', Color=F('Primaer'), X='Parent.TemplateWidth - 106', Y='6', Width='30', Height='30', OnSelect=tauschen(1), AccessibleLabel=t('Nach unten')),
        icon('teKopie', 'Copy', Color=F('Primaer'), X='Parent.TemplateWidth - 72', Y='6', Width='30', Height='30', AccessibleLabel=t('Zeile verdoppeln'),
             OnSelect='With({n: ThisItem.Nr + 5}, Collect(colTP, Patch(ThisItem, {Nr: n})))'),
        icon('teWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 38', Y='6', Width='30', Height='30', OnSelect='Remove(colTP, ThisItem)', AccessibleLabel=t('Zeile löschen')),
    ], TemplateSize='158', TemplatePadding='2', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 160')
    speichern = (
        'If(CountRows(Filter(colTP, Art = "session")) > 100 || CountRows(colTP) > 200, Notify("Höchstens 100 Sessions bzw. 200 Zeilen je Plan.", NotificationType.Warning),\n'
        'IsBlank(Trim(teName.Text)), Notify("Bitte einen Titel eingeben.", NotificationType.Warning),\n'
        f'  With({{e: Patch(Trainingsplaene, {P}, {{Title: Trim(teName.Text), Schlagworte: teSchlag.Text, Freigegeben: teFrei.Value, IstVorlage: teVorlage.Value, Inhalt: {INHALT_JSON},\n'
        f'    UmfangM: {UMFANG}, Intensitaeten: Concat(Distinct(Filter(colTP, !IsBlank(Intensitaet)), Intensitaet), Value, ",")}})}},\n'
        '    If(IsError(e), Notify("Speichern fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
        f'      UpdateContext({{{P}: e}}); LSV07Protokoll.Run("trainingsplan.speichern", "Schwimmen", "Trainingsplaene", Text(e.ID), e.Title, Text(e.UmfangM) & " m"); Notify("Gespeichert.", NotificationType.Success))))')
    kopieren = (f'With({{e: Patch(Trainingsplaene, Defaults(Trainingsplaene), {{Title: "Kopie von " & {P}.Title, Inhalt: {INHALT_JSON}, Schlagworte: {P}.Schlagworte, Freigegeben: false, IstVorlage: false, '
                f'UmfangM: {P}.UmfangM, Intensitaeten: {P}.Intensitaeten}})}}, UpdateContext({{{P}: e}}); Reset(teName); Notify("Kopie angelegt — sie ist jetzt geöffnet.", NotificationType.Success))')
    vorlage_einfuegen = ('With({v: teVorl.Selected, n: Coalesce(Max(colTP, Nr), 0) + 10}, If(!IsBlank(v), Collect(colTP, {Nr: n, Art: "session", Titel: "", Wdh: 1, Anzahl: v.Anzahl, Strecke: v.Title, '
                         'Beschreibung: v.Beschreibung, Ausruestung: v.Ausruestung, Kommentar: v.Kommentar, Videos: v.Videos, Werkzeuge: v.Werkzeuge, Abgang: Coalesce(v.Abgang, 0), Intensitaet: v.Intensitaet}); Reset(teVorl)))')
    papierkorb = (f'Patch(Trainingsplaene, {P}, {{GeloeschtAm: Now()}}); LSV07Protokoll.Run("trainingsplan.loeschen", "Schwimmen", "Trainingsplaene", Text({P}.ID), {P}.Title, "Papierkorb"); Back()')
    inhalt = [
        karte('teKopfK', [
            txt('teName', f'{P}.Title', Width='Min(Parent.Width - 32, 520)', Height='40', Size='15'),
            txt('teSchlag', f'{P}.Schlagworte', HintText=t('Schlagworte, mit Komma getrennt'), Width='Min(Parent.Width - 32, 520)', Height='36'),
            zeile('teSchalter', [
                tog('teFrei', f'{P}.Freigegeben', Width='60', Height='32'), lbl('teFreiL', t('für andere freigegeben'), Size='12', Color=F('TextGrau'), Width='160', Height='32'),
                tog('teVorlage', f'{P}.IstVorlage', Width='60', Height='32'), lbl('teVorlageL', t('als Vorlage'), Size='12', Color=F('TextGrau'), Width='90', Height='32'),
            ], LayoutWrap='true'),
            lbl('teUmfang', f'"Umfang: " & Text({UMFANG}) & " m · " & CountRows(Filter(colTP, Art = "session")) & " Sessions"', Size='13', FontWeight='FontWeight.Semibold', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
            zeile('teKnoepfe', [
                knopf('teSpeichern', t('Speichern'), speichern, Width='110'),
                knopf('teAnsicht', t('Ansicht / Druck'), f'Navigate(scrTPAnsicht, ScreenTransition.None, {{ctxTP: {P}}})', art='Zweit', Width='140'),
                knopf('teVoll', t('Beckenrand'), f'Navigate(scrTPVollbild, ScreenTransition.None, {{ctxTP: {P}}})', art='Zweit', Width='120'),
                knopf('teKopieren', t('Kopieren'), kopieren, art='Zweit', Width='100'),
                knopf('tePapier', t('In den Papierkorb'), papierkorb, art='Rot', Width='150'),
            ], LayoutWrap='true'),
            hinweis('teH', t('Änderungen erst mit „Speichern“ übernommen.')),
        ]),
        karte('teZeilenK', [
            zeilen,
            zeile('teNeu', [
                knopf('teNeuS', t('+ Session'), neu_zeile('session'), Width='110'),
                knopf('teNeuA', t('+ Abschnitt'), neu_zeile('abschnitt'), art='Zweit', Width='120'),
                knopf('teNeuSe', t('+ Serie'), neu_zeile('serie'), art='Zweit', Width='100'),
                knopf('teNeuE', t('Serie beenden'), neu_zeile('serie_ende'), art='Zweit', Width='130'),
            ], LayoutWrap='true'),
            zeile('teVorlZ', [
                cbx('teVorl', "Sort(Filter(TPVorlagen, Freigegeben = true || 'Created By'.Email = User().Email), Title)", DisplayFields='["Title"]', SearchFields='["Title", "Beschreibung"]',
                    SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Session aus Vorlage …'), Width='280', Height='36'),
                knopf('teVorlPlus', t('Einfügen'), vorlage_einfuegen, art='Zweit', Width='100'),
            ]),
        ]),
        karte('teDatK', [
            ueberschrift('teDatT', t('PDFs zum Plan')),
            galerie('teDat', f'Sort(Filter(TPDateien, Plan.Id = {P}.ID), Sortierung)', [
                lbl('teDatN', "ThisItem.'File name with extension'", Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40', OnSelect="Launch(ThisItem.'Link to item')"),
                icon('teDatWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', OnSelect='Remove(TPDateien, ThisItem)', AccessibleLabel=t('PDF löschen')),
            ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
            hochladen('teDatH', 'TPDateien', f'{P}.ID', '""'),
        ]),
    ]
    return seite(p, t('Trainingsplan bearbeiten'), inhalt, zurueck='Back()', onvisible=LADEN.replace('{p}', P))


def ansicht():
    p = 'scrTPAnsicht'
    P = 'ctxTP'
    zeilen = galerie('taZeilen', 'Sort(colTP, Nr)', [
        lbl('taText', 'Switch(ThisItem.Art, "abschnitt", Upper(ThisItem.Titel), "serie", ThisItem.Wdh & "× " & ThisItem.Titel, "serie_ende", "", '
            'ThisItem.Anzahl & " " & ThisItem.Strecke & If(ThisItem.Abgang > 0, " @ " & RoundDown(ThisItem.Abgang / 60, 0) & ":" & Text(Mod(ThisItem.Abgang, 60), "00"), "") & '
            'If(IsBlank(ThisItem.Intensitaet), "", " [" & ThisItem.Intensitaet & "]") & If(IsBlank(ThisItem.Beschreibung), "", " — " & ThisItem.Beschreibung) & '
            'If(IsBlank(ThisItem.Ausruestung), "", " · " & ThisItem.Ausruestung) & If(IsBlank(ThisItem.Kommentar), "", " (" & ThisItem.Kommentar & ")"))',
            Size='If(ThisItem.Art = "abschnitt", 14, 13)', FontWeight='If(ThisItem.Art in ["abschnitt", "serie"], FontWeight.Semibold, FontWeight.Normal)', Color=F('Text'),
            X='If(ThisItem.Art = "session" && !IsBlank(LookUp(Sort(Filter(colTP, Nr < ThisItem.Nr && Art in ["serie", "serie_ende"]), Nr, SortOrder.Descending), true)) && '
              'LookUp(Sort(Filter(colTP, Nr < ThisItem.Nr && Art in ["serie", "serie_ende"]), Nr, SortOrder.Descending), true).Art = "serie", 28, 4)',
            Y='0', Width='Parent.TemplateWidth - 90', Height='32'),
        lbl('taM', f'If(ThisItem.Art = "session", Text({zeile_meter("ThisItem")}) & " m", "")', Size='12', Align='Align.Right', Color=F('TextGrau'), X='Parent.TemplateWidth - 84', Y='0', Width='80', Height='32'),
    ], TemplateSize='32', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 32')
    inhalt = [karte('taK', [
        ueberschrift('taT', f'{P}.Title'),
        hinweis('taH', f"\"Umfang \" & Text({UMFANG}) & \" m · von \" & {P}.'Created By'.DisplayName & If(IsBlank({P}.Schlagworte), \"\", \" · \" & {P}.Schlagworte)"),
        zeilen,
        zeile('taKn', [knopf('taDruck', t('Drucken / PDF'), 'Print()', Width='140'),
                       knopf('taVoll', t('Beckenrand'), f'Navigate(scrTPVollbild, ScreenTransition.None, {{ctxTP: {P}}})', art='Zweit', Width='120'),
                       knopf('taKopie', t('Als eigenen Plan kopieren'), f'With({{e: Patch(Trainingsplaene, Defaults(Trainingsplaene), {{Title: "Kopie von " & {P}.Title, Inhalt: {P}.Inhalt, Schlagworte: {P}.Schlagworte, '
                             f'Freigegeben: false, IstVorlage: false, UmfangM: {P}.UmfangM, Intensitaeten: {P}.Intensitaeten}})}}, Navigate(scrTPEditor, ScreenTransition.None, {{ctxTP: e}}))', art='Zweit', Width='210')],
              LayoutWrap='true'),
    ])]
    return seite(p, f'{P}.Title', inhalt, zurueck='Back()', onvisible=LADEN.replace('{p}', P))


def vollbild():
    """Beckenrand: eine Session groß, weiter/zurück, Abgangs-Countdown und Stoppuhr."""
    p = 'scrTPVollbild'
    S = 'LookUp(colTPVoll, I = gTPI)'
    inhalt = [karte('tvK', [
        lbl('tvPos', '"Session " & gTPI & " von " & CountRows(colTPVoll)', Size='14', Color=F('TextGrau'), Height='28', Width='Parent.Width - 32'),
        lbl('tvHaupt', f'With({{s: {S}}}, s.Anzahl & " " & s.Strecke)', Size='Max(28, Min(64, Parent.Width / 14))', FontWeight='FontWeight.Bold', Color=F('Text'), Height='Max(60, Min(140, Parent.Width / 7))', Width='Parent.Width - 32'),
        lbl('tvBeschr', f'With({{s: {S}}}, s.Beschreibung & If(IsBlank(s.Ausruestung), "", " · " & s.Ausruestung) & If(IsBlank(s.Intensitaet), "", " · " & s.Intensitaet))',
            Size='Max(16, Min(28, Parent.Width / 30))', Color=F('Text'), AutoHeight='true', Width='Parent.Width - 32'),
        lbl('tvUhr', 'If(gTPUhr = "countdown", Text(RoundDown(Max(0, gTPRest) / 60, 0)) & ":" & Text(Mod(Max(0, gTPRest), 60), "00"), '
            'gTPUhr = "stopp", Text(RoundDown(gTPStopp / 60, 0)) & ":" & Text(Mod(RoundDown(gTPStopp, 0), 60), "00"), "")', Size='Max(40, Min(96, Parent.Width / 9))', FontWeight='FontWeight.Bold',
            Color=f'If(gTPUhr = "countdown" && gTPRest <= 5, {F("Rot")}, {F("Primaer")})', Height='Max(70, Min(150, Parent.Width / 6))', Width='Parent.Width - 32', Align='Align.Center'),
        zeile('tvKn', [
            knopf('tvZur', t('◀ zurück'), 'Set(gTPI, Max(1, gTPI - 1)); Set(gTPUhr, "")', art='Zweit', Width='120', Height='48'),
            knopf('tvAbg', t('Abgang starten'), f'If({S}.Abgang > 0, Set(gTPRest, {S}.Abgang); Set(gTPUhr, "countdown"); Set(gTPLauf, false); Set(gTPLauf, true), Notify("Keine Abgangszeit.", NotificationType.Information))',
                  Width='150', Height='48'),
            knopf('tvStopp', 'If(gTPUhr = "stopp" && gTPLauf, "Stopp", "Stoppuhr")', 'If(gTPUhr = "stopp" && gTPLauf, Set(gTPLauf, false), Set(gTPStopp, 0); Set(gTPUhr, "stopp"); Set(gTPLauf, false); Set(gTPLauf, true))',
                  art='Zweit', Width='130', Height='48'),
            knopf('tvWeiter', t('weiter ▶'), 'Set(gTPI, Min(CountRows(colTPVoll), gTPI + 1)); Set(gTPUhr, "")', Width='120', Height='48'),
        ], LayoutWrap='true'),
    ])]
    ticker = timer('tvTimer', Duration='1000', Repeat='true', AutoStart='false', Start='gTPLauf', Visible='false',
                   OnTimerEnd='If(gTPUhr = "countdown", Set(gTPRest, gTPRest - 1); If(gTPRest <= 0, Set(gTPLauf, false); Set(gTPRest, 0)), gTPUhr = "stopp", Set(gTPStopp, gTPStopp + 1))')
    ov = (LADEN.replace('{p}', 'ctxTP') + ';\nClearCollect(colTPVoll, ForAll(Sequence(CountRows(Filter(colTP, Art = "session"))) As i, With({s: Index(Sort(Filter(colTP, Art = "session"), Nr), i.Value)}, '
          '{I: i.Value, Anzahl: s.Anzahl, Strecke: s.Strecke, Beschreibung: s.Beschreibung, Ausruestung: s.Ausruestung, Intensitaet: s.Intensitaet, Abgang: s.Abgang})));\n'
          'Set(gTPI, 1); Set(gTPUhr, ""); Set(gTPLauf, false); Set(gTPRest, 0); Set(gTPStopp, 0)')
    return seite(p, 'ctxTP.Title', inhalt, zurueck='Set(gTPLauf, false); Back()', onvisible=ov, extra=[ticker])


def planung():
    p = 'scrTPPlanung'
    g = 'tpGruppe.Selected'
    laden = (f'Set(gTPMo, DateAdd(Today(), -(Weekday(Today(), StartOfWeek.Monday) - 1) + 7 * gTPWoche, TimeUnit.Days));\n'
             f'ClearCollect(colTPZu, ForAll(Filter(TPZuordnung, Gruppe.Id = {g}.ID && Datum >= DateAdd(gTPMo, -28, TimeUnit.Days) && Datum <= DateAdd(gTPMo, 62, TimeUnit.Days)) As z,\n'
             '  With({pl: LookUp(Trainingsplaene, ID = z.Plan.Id)}, {ZId: z.ID, Datum: z.Datum, PlanId: z.Plan.Id, Titel: pl.Title, Meter: Coalesce(pl.UmfangM, 0)})));\n'
             f'ClearCollect(colTPZiel, ForAll(Filter(TPZiel, Gruppe.Id = {g}.ID), {{ZielId: ID, Woche: Woche, Meter: Meter}}))')
    wochen = 'ForAll(Sequence(8, 0) As w, {Mo: DateAdd(gTPMo, 7 * w.Value, TimeUnit.Days)})'
    ziel_setzen = (f'With({{z: LookUp(colTPZiel, Woche = ThisItem.Mo), m: IfError(Value(tpZiel.Text), 0)}},\n'
                   f'  If(IsBlank(z), Collect(colTPZiel, With({{e: Patch(TPZiel, Defaults(TPZiel), {{Title: "", Gruppe: {{Id: {g}.ID, Value: {g}.Title}}, Woche: ThisItem.Mo, Meter: m}})}}, {{ZielId: e.ID, Woche: e.Woche, Meter: e.Meter}})),\n'
                   '    Patch(TPZiel, LookUp(TPZiel, ID = z.ZielId), {Meter: m}); Patch(colTPZiel, z, {Meter: m})))')
    zuordnen = (f'If(IsBlank(tpPlan.Selected) || IsBlank(tpTag.SelectedDate), Notify("Plan und Tag wählen.", NotificationType.Warning),\n'
                f'  With({{e: Patch(TPZuordnung, Defaults(TPZuordnung), {{Title: "", Plan: {{Id: tpPlan.Selected.ID, Value: tpPlan.Selected.Title}}, Gruppe: {{Id: {g}.ID, Value: {g}.Title}}, Datum: tpTag.SelectedDate}})}},\n'
                '    Collect(colTPZu, {ZId: e.ID, Datum: e.Datum, PlanId: tpPlan.Selected.ID, Titel: tpPlan.Selected.Title, Meter: Coalesce(tpPlan.Selected.UmfangM, 0)}); Reset(tpPlan)))')
    schreiben = f'({SICHT_ALLE} || {g}.ID in colMeineGruppen.GruppeId)'
    woche = galerie('tpWochen', wochen, [
        lbl('tpWoT', '"KW " & ISOWeekNum(ThisItem.Mo) & " · " & Text(ThisItem.Mo, "dd.mm.") & "–" & Text(DateAdd(ThisItem.Mo, 6, TimeUnit.Days), "dd.mm.")', Size='13', FontWeight='FontWeight.Semibold',
            Color=F('Text'), X='8', Y='4', Width='Parent.TemplateWidth - 260', Height='24'),
        lbl('tpWoSumme', 'With({s: Sum(Filter(colTPZu, Datum >= ThisItem.Mo && Datum <= DateAdd(ThisItem.Mo, 6, TimeUnit.Days)), Meter), z: LookUp(colTPZiel, Woche = ThisItem.Mo).Meter}, '
            'Text(s) & " m geplant" & If(IsBlank(z) || z = 0, "", " · Ziel " & z & " m (" & Text(s / z, "0 %") & ")"))', Size='12', Color=F('TextGrau'), X='8', Y='28', Width='Parent.TemplateWidth - 260', Height='20'),
        txt('tpZiel', 'Text(Coalesce(LookUp(colTPZiel, Woche = ThisItem.Mo).Meter, 0))', Format='TextFormat.Number', X='Parent.TemplateWidth - 240', Y='8', Width='90', Height='32',
            OnChange=ziel_setzen, DisplayMode=f'If({schreiben}, DisplayMode.Edit, DisplayMode.View)', Tooltip=t('Wochenziel in Metern')),
        lbl('tpZielL', t('m Ziel'), Size='11', Color=F('TextGrau'), X='Parent.TemplateWidth - 146', Y='8', Width='50', Height='32'),
        lbl('tpWoPlaene', 'Concat(Sort(Filter(colTPZu, Datum >= ThisItem.Mo && Datum <= DateAdd(ThisItem.Mo, 6, TimeUnit.Days)), Datum), Text(Datum, "ddd dd.", "de-DE") & ": " & Titel & " (" & Meter & " m)", Char(10))',
            Size='12', Color=F('Text'), X='8', Y='50', Width='Parent.TemplateWidth - 16', Height='Parent.TemplateHeight - 54', VerticalAlign='VerticalAlign.Top'),
    ], TemplateSize='150', TemplatePadding='2', Width='Parent.Width - 32', Height='8 * 152')
    inhalt = [
        karte('tpK', [
            zeile('tpWahl', [
                cbx('tpGruppe', 'Filter(colGruppenSicht, Sparte.Value = "Schwimmen")', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false',
                    DefaultSelectedItems='FirstN(Filter(colGruppenSicht, Sparte.Value = "Schwimmen" && ID in colMeineGruppen.GruppeId), 1)', Width='220', Height='36', OnChange=laden),
                knopf('tpZurueck', t('◀'), 'Set(gTPWoche, gTPWoche - 4);\n' + laden, art='Zweit', Width='44'),
                knopf('tpVor', t('▶'), 'Set(gTPWoche, gTPWoche + 4);\n' + laden, art='Zweit', Width='44'),
            ], LayoutWrap='true'),
            zeile('tpZuZ', [
                datum('tpTag', 'Today()', Width='160', Height='36', Format='DateTimeFormat.ShortDate'),
                cbx('tpPlan', "Sort(Filter(Trainingsplaene, IsBlank(GeloeschtAm) && ('Created By'.Email = User().Email || Freigegeben = true)), Title)", DisplayFields='["Title"]', SearchFields='["Title"]',
                    SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Plan …'), Width='260', Height='36'),
                knopf('tpZuordnen', t('Plan legen'), zuordnen, Width='110'),
            ], LayoutWrap='true', Visible=schreiben),
            woche,
        ]),
        karte('tpTagK', [
            ueberschrift('tpTagT', '"Pläne am " & Text(tpTag.SelectedDate, "dd.mm.yyyy")'),
            galerie('tpTagListe', 'Filter(colTPZu, Datum = tpTag.SelectedDate)', [
                lbl('tpTagN', 'ThisItem.Titel & " (" & ThisItem.Meter & " m)"', Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth - 50', Height='40',
                    OnSelect='Navigate(scrTPAnsicht, ScreenTransition.None, {ctxTP: LookUp(Trainingsplaene, ID = ThisItem.PlanId)})'),
                icon('tpTagWeg', 'Cancel', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=schreiben, AccessibleLabel=t('Zuordnung entfernen'),
                     OnSelect='Remove(TPZuordnung, LookUp(TPZuordnung, ID = ThisItem.ZId)); RemoveIf(colTPZu, ZId = ThisItem.ZId)'),
            ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
        ]),
    ]
    return seite(p, t('Trainingsplanung'), inhalt, zurueck='Back()', onvisible='Set(gTPWoche, 0);\n' + laden)


def vorlagen():
    from crud import crud
    b, _ = crud('scrTPVorlagen', 'Session-Vorlagen', 'TPVorlagen', [
        ['Title', 'Strecke', 'text', {'pflicht': True}],
        ['Anzahl', 'Anzahl', 'text'],
        ['Beschreibung', 'Beschreibung', 'note'],
        ['Ausruestung', 'Ausrüstung', 'text'],
        ['Kommentar', 'Kommentar', 'note'],
        ['Abgang', 'Abgang (Sekunden)', 'zahl'],
        ['Intensitaet', 'Intensität (REKOM, GA1, GA2, EB, SA, S, TECH)', 'text'],
        ['Freigegeben', 'Für andere freigegeben', 'janein'],
    ], schreiben="(IsBlank(ctxscrTPVorlagenSel) || gIstVorstand || ctxscrTPVorlagenSel.'Created By'.Email = User().Email)",
        items="Sort(Filter(TPVorlagen, Freigegeben = true || 'Created By'.Email = User().Email), Title)",
        zeile2='ThisItem.Anzahl & " · " & Left(ThisItem.Beschreibung, 60) & If(ThisItem.Freigegeben, " · freigegeben", "")', protokoll_bereich='Schwimmen', zurueck='Back()',
        zusatz_pflicht=[('Intensität aus der Liste', '!(Upper(scrTPVorlagenFIntensitaet.Text) in ["", "REKOM", "GA1", "GA2", "EB", "SA", "S", "TECH"])')])
    return b


def bauen():
    return [liste(), editor(), ansicht(), vollbild(), planung(), vorlagen()]
