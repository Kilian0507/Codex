"""Startseite und Benachrichtigungen."""
from pa import t, lbl, txt, galerie, rect, icon
from stil import F, seite, karte, zeile, ueberschrift, hinweis, knopf, darf, menue_punkt, Spaet, MENUE


def start():
    p = 'scrStart'
    menue_punkt(p, 'Start')
    kacheln = galerie('stKacheln', Spaet(lambda: 'Filter(Table(' + ', '.join(
        f'{{Text: {t(text)}, Bildschirm: {scr}, Sichtbar: {bed}}}' for scr, text, bed in MENUE if scr != p) + '), Sichtbar)'), [
        rect('stKachelGrund', Fill=F('Karte'), BorderColor=F('Linie'), BorderThickness='1', X='4', Y='4', Width='Parent.TemplateWidth - 8', Height='Parent.TemplateHeight - 8',
             OnSelect='Navigate(ThisItem.Bildschirm, ScreenTransition.None)'),
        lbl('stKachelText', 'ThisItem.Text', Size='14', FontWeight='FontWeight.Semibold', Color=F('Primaer'), Align='Align.Center', X='8', Y='8',
            Width='Parent.TemplateWidth - 16', Height='Parent.TemplateHeight - 16', OnSelect='Navigate(ThisItem.Bildschirm, ScreenTransition.None)'),
    ], WrapCount='Max(1, RoundDown(Parent.Width / 220, 0))', TemplateSize='86', TemplatePadding='0', Width='Parent.Width - 24',
        Height='RoundUp(CountRows(Self.AllItems) / Self.WrapCount, 0) * 86 + 4')
    neu = galerie('stMitteilungen', 'FirstN(Sort(Benachrichtigungen, Created, SortOrder.Descending), 3)', [
        lbl('stMitTitel', 'ThisItem.Title', FontWeight=f'If(ThisItem.ID in colGelesen.BId, FontWeight.Normal, FontWeight.Semibold)', Size='14', Color=F('Text'),
            X='0', Y='4', Width='Parent.TemplateWidth', Height='22', OnSelect='Navigate(scrBenachrichtigungen, ScreenTransition.None)'),
        lbl('stMitDatum', 'Text(ThisItem.Created, "dd.mm.yyyy")', Size='12', Color=F('TextGrau'), X='0', Y='26', Width='Parent.TemplateWidth', Height='20'),
    ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 52')
    inhalt = [
        karte('stHallo', [
            ueberschrift('stHalloT', '"Hallo " & Coalesce(gIch.Vorname, User().FullName)'),
            hinweis('stHalloH', 'If(IsBlank(gIch), "Ihr Konto ist noch keiner Person zugeordnet. Bitte beim Vorstand melden.", '
                    '"Mannschaften: " & Coalesce(Concat(Filter(colGruppen, ID in colMeineGruppen.GruppeId), Title, ", "), "keine"))',
                    art='Gelb' if False else 'Grau'),
        ]),
        karte('stHeuteK', [
            ueberschrift('stHeuteT', t('Heute')),
            galerie('stHeute', 'colHeute', [
                lbl('stHeuteZ', 'ThisItem.Von & "–" & ThisItem.Bis & " · " & ThisItem.Gruppe & If(ThisItem.Aus, " · fällt aus", "")', Size='13', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth', Height='36',
                    OnSelect='Navigate(scrAnwesenheit, ScreenTransition.None)'),
            ], TemplateSize='36', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 36'),
            hinweis('stHeuteLeer', t('Heute kein Training Ihrer Mannschaften.'), Visible='IsEmpty(colHeute)'),
        ], Visible='!IsEmpty(colMeineGruppen)'),
        kacheln,
        karte('stMitK', [
            zeile('stMitKopf', [ueberschrift('stMitT', t('Neueste Mitteilungen'), FillPortions='1'),
                                knopf('stMitAlle', t('Alle'), 'Navigate(scrBenachrichtigungen, ScreenTransition.None)', art='Zweit', Width='80')]),
            neu,
            hinweis('stMitLeer', t('Keine Mitteilungen.'), Visible='IsEmpty(stMitteilungen.AllItems)'),
        ]),
    ]
    heute = ('ClearCollect(colHeuteRoh, ForAll(Filter(Trainingszeiten, Wochentag = Weekday(Today(), StartOfWeek.Monday)) As z,\n'
             '  {Von: z.Von, Bis: z.Bis, GId: z.Gruppe.Id, Gruppe: z.Gruppe.Value, SId: z.Saison.Id, ZId: z.ID}));\n'
             'RemoveIf(colHeuteRoh, !(GId in colMeineGruppen.GruppeId) || SId <> LookUp(Saisons, Start <= Today() && (IsBlank(Ende) || Ende >= Today())).ID);\n'
             'ClearCollect(colHeute, ForAll(Sort(colHeuteRoh, Von) As h, {Von: h.Von, Bis: h.Bis, Gruppe: h.Gruppe, Aus: !IsBlank(LookUp(Trainingsausfall, Trainingszeit.Id = h.ZId && Datum = Today()))}))')
    return seite(p, t('LSV07 intern'), inhalt, onvisible=heute)


def benachrichtigungen():
    p = 'scrBenachrichtigungen'
    sel = 'ctxBenSel'
    liste = galerie('bnListe', 'Sort(Benachrichtigungen, Created, SortOrder.Descending)', [
        rect('bnPunkt', Fill=F('Primaer'), X='0', Y='18', Width='8', Height='8', Visible='!(ThisItem.ID in colGelesen.BId)'),
        lbl('bnTitel', 'ThisItem.Title', FontWeight='FontWeight.Semibold', Size='14', Color=F('Text'), X='16', Y='6', Width='Parent.TemplateWidth - 16', Height='22'),
        lbl('bnDatum', 'Text(ThisItem.Created, "dd.mm.yyyy hh:mm") & " · " & ThisItem.\'Created By\'.DisplayName', Size='12', Color=F('TextGrau'), X='16', Y='28', Width='Parent.TemplateWidth - 16', Height='20'),
        lbl('bnText', 'ThisItem.Text', Size='13', Color=F('Text'), X='16', Y='50', Width='Parent.TemplateWidth - 16', Height='Self.Size * 1.6 * Max(1, Len(ThisItem.Text) / (Parent.TemplateWidth / 7.5) + CountRows(Split(ThisItem.Text, Char(10))))', AutoHeight='true'),
        knopf('bnLoeschen', t('Löschen'), f'Remove(Benachrichtigungen, ThisItem); LSV07Protokoll.Run("benachrichtigung.loeschen", "Verein", "Benachrichtigungen", Text(ThisItem.ID), ThisItem.Title, "")',
              art='Rot', Visible=darf('nachrichten.send'), X='Parent.TemplateWidth - 90', Y='6', Width='90', Height='28', Size='11'),
        rect('bnLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
    ], TemplateSize='140', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 140')
    neu = karte('bnNeuK', [
        ueberschrift('bnNeuT', t('Neue Mitteilung an alle')),
        txt('bnNeuTitel', '""', HintText=t('Titel'), Height='36', Width='Parent.Width - 32'),
        txt('bnNeuText', '""', HintText=t('Text'), Mode='TextMode.MultiLine', Height='120', Width='Parent.Width - 32'),
        knopf('bnSenden', t('Veröffentlichen'),
              'If(IsBlank(bnNeuTitel.Text), Notify("Bitte einen Titel eingeben.", NotificationType.Warning),\n'
              '  With({e: Patch(Benachrichtigungen, Defaults(Benachrichtigungen), {Title: bnNeuTitel.Text, Text: bnNeuText.Text})},\n'
              '    If(IsError(e), Notify("Fehlgeschlagen: " & FirstError.Message, NotificationType.Error),\n'
              '      LSV07Protokoll.Run("benachrichtigung.senden", "Verein", "Benachrichtigungen", Text(e.ID), e.Title, "");\n'
              '      Reset(bnNeuTitel); Reset(bnNeuText); Notify("Veröffentlicht.", NotificationType.Success))))', Width='150'),
    ], Visible=darf('nachrichten.send'))
    # Beim Öffnen: alles als gelesen markieren
    gelesen = ('ForAll(Filter(Benachrichtigungen, !(ID in colGelesen.BId)) As b,\n'
               '  Patch(BenachrichtigungGelesen, Defaults(BenachrichtigungGelesen), {Title: "", Benachrichtigung: {Id: b.ID, Value: b.Title}}));\n'
               "ClearCollect(colGelesen, ForAll(Filter(BenachrichtigungGelesen, 'Created By'.Email = User().Email), {BId: Benachrichtigung.Id}));\n"
               'Set(gUngelesen, 0)')
    inhalt = [neu, karte('bnListeK', [ueberschrift('bnListeT', t('Mitteilungen')), liste,
                                      hinweis('bnLeer', t('Keine Mitteilungen.'), Visible='IsEmpty(bnListe.AllItems)')])]
    return seite(p, t('Benachrichtigungen'), inhalt, zurueck='Back()', onvisible=gelesen)


def bauen():
    return [start(), benachrichtigungen()]
