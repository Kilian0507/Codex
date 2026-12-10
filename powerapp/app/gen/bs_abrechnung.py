"""Abrechnung: Trainer rechnen je Quartal und Bereich ab; die Verwaltung prüft, genehmigt, gibt zurück,
markiert als bezahlt und archiviert. Rechenregeln wie im internen Bereich:

  Training      Stunden × Stundensatz
  Vorbereitung  je Trainingstag mit Haken 0,25 Std. × Stundensatz
  Wettkampf     Abschnitte × Pauschale des Wettkampfs
  Fahrtkosten   km einfach × 2 × Tage × km-Satz (Konfiguration km_satz, Mindest-km km_min)
  Sonstiges     Sonderstunden × Stundensatz
Beim Einreichen und Genehmigen werden Stundensatz und Gesamtbetrag festgeschrieben.

Die Listen sind „nur eigene Einträge“: Ein Trainer sieht nur seine Abrechnung, die Verwaltung (Gruppe
LSV07 Vorstand) alle. Darum übernimmt die App die Trainingstage beim Öffnen selbst aus Anwesenheit,
Springer-Einsätzen und Wettkampf-Anwesenheit (statt sie beim Ankreuzen in fremde Abrechnungen zu schreiben)."""
from pa import t, lbl, txt, dd, cbx, tog, chk, datum, galerie, rect, icon
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf, darf, menue_punkt, mail
from modell import konto

A = 'ctxAbr'
QS = 'Date({j}, ({q} - 1) * 3 + 1, 1)'
QE = 'DateAdd(Date({j}, {q} * 3 + 1, 1), -1, TimeUnit.Days)'
OFFEN = f'({A}.Status.Value in ["entwurf", "zurueckgegeben"])'
EIGENE = f'({A}.Person.Id = gIch.ID)'
EURO = 'Text({x}, "#,##0.00 €", "de-DE")'
STUNDEN = 'IfError(DateDiff(TimeValue({z}.Von), TimeValue({z}.Bis), TimeUnit.Minutes) / 60, 0)'

# Werte einer Abrechnung aus den geladenen Sammlungen
SATZ = f'Coalesce({A}.SatzFest, gAbrSatz, 0)'
SUMMEN = (f'Set(gAbrSum, With({{s: {SATZ}, tst: Sum(colAbrT, Stunden), nv: CountRows(Filter(colAbrT, Vorbereitung)), so: Sum(colAbrS, Stunden)}},\n'
          '  {Satz: s, TrStd: tst, TrEuro: Round(tst * s, 2), VbStd: nv * 0.25, VbEuro: Round(nv * 0.25 * s, 2), WkEuro: Sum(colAbrW, Betrag), KmEuro: Sum(colAbrK, Betrag),\n'
          '   SoStd: so, SoEuro: Round(so * s, 2), Gesamt: Round(Round(tst * s, 2) + Round(nv * 0.25 * s, 2) + Sum(colAbrW, Betrag) + Sum(colAbrK, Betrag) + Round(so * s, 2), 2)}))')

LADEN_ZEILEN = (f'ClearCollect(colAbrT, Sort(Filter(AbrTrainingstage, Abrechnung.Id = {A}.ID && !Geloescht), Datum));\n'
                f'ClearCollect(colAbrW, Sort(Filter(AbrWettkampf, Abrechnung.Id = {A}.ID && !Geloescht), Datum));\n'
                f'ClearCollect(colAbrK, Sort(Filter(AbrKilometer, Abrechnung.Id = {A}.ID), Datum));\n'
                f'ClearCollect(colAbrS, Sort(Filter(AbrSonder, Abrechnung.Id = {A}.ID && !Geloescht), Datum));\n'
                f'Set(gAbrSatz, LookUp(TrainerBank, Person.Id = {A}.Person.Id).Stundensatz);\n' + SUMMEN)

# Übernahme (nur Eigentümer, nur offene Abrechnung): was es in der Anwesenheit gibt und in der Abrechnung fehlt
q, j = f'Value(Right({A}.Quartal.Value, 1))', f'{A}.Jahr'
VON, BIS = QS.format(q=q, j=j), QE.format(q=q, j=j)
SYNC = (
    f'With({{von: {VON}, bis: {BIS}, sp: {A}.Bereich.Value}},\n'
    # Trainingstage aus der Anwesenheit (eigene Mannschaften, Training nicht ausgefallen)
    '  ClearCollect(colAbrAnw, ForAll(Filter(AnwesenheitEintrag, Person.Id = gIch.ID && Rolle.Value = "Trainer" && Status.Value = "anwesend" && Created >= von) As e,\n'
    '    With({s: LookUp(Anwesenheit, ID = e.Anwesenheit.Id)}, {AnwId: s.ID, Datum: s.Datum, GId: s.Gruppe.Id, Gruppe: s.Gruppe.Value, ZId: s.Trainingszeit.Id, Aus: s.Ausgefallen})));\n'
    '  RemoveIf(colAbrAnw, Datum < von || Datum > bis || Aus || LookUp(colGruppen, ID = GId).Sparte.Value <> sp);\n'
    f'  ClearCollect(colAbrDa, Filter(AbrTrainingstage, Abrechnung.Id = {A}.ID));\n'
    '  ForAll(Filter(colAbrAnw, !(AnwId in ForAll(colAbrDa, Anwesenheit.Id))) As a, With({z: LookUp(Trainingszeiten, ID = a.ZId)},\n'
    f'    Patch(AbrTrainingstage, Defaults(AbrTrainingstage), {{Title: a.Gruppe, Abrechnung: {{Id: {A}.ID, Value: ""}}, Datum: a.Datum, Stunden: {STUNDEN.format(z="z")}, StundenPlan: {STUNDEN.format(z="z")},\n'
    '      Quelle: {Value: If(a.GId in Filter(colPG, PId = gIch.ID && Rolle = "Trainer").GId, "anwesenheit", "springer")}, Anwesenheit: {Id: a.AnwId, Value: ""}, Vorbereitung: false, Geloescht: false})));\n'
    # Springer-Einsätze ohne erfasste Anwesenheit
    '  ForAll(Filter(Springer, Person.Id = gIch.ID && Datum >= von && Datum <= bis) As s, With({z: LookUp(Trainingszeiten, ID = s.Trainingszeit.Id)},\n'
    '    If(LookUp(colGruppen, ID = z.Gruppe.Id).Sparte.Value = sp && IsBlank(LookUp(colAbrDa, Datum = s.Datum && Title = z.Gruppe.Value)) && IsBlank(LookUp(colAbrAnw, Datum = s.Datum && GId = z.Gruppe.Id)) &&\n'
    '       IsBlank(LookUp(Trainingsausfall, Trainingszeit.Id = z.ID && Datum = s.Datum)),\n'
    f'      Patch(AbrTrainingstage, Defaults(AbrTrainingstage), {{Title: z.Gruppe.Value, Abrechnung: {{Id: {A}.ID, Value: ""}}, Datum: s.Datum, Stunden: {STUNDEN.format(z="z")}, StundenPlan: {STUNDEN.format(z="z")},\n'
    '        Quelle: {Value: "springer"}, Vorbereitung: false, Geloescht: false, Begruendung: "Springer-Einsatz (automatisch)"}))));\n'
    # Automatische Tage, deren Anwesenheit nicht mehr „anwesend“ ist, wieder entfernen
    '  ForAll(Filter(colAbrDa, Quelle.Value = "anwesenheit" && !Geloescht && !IsBlank(Anwesenheit.Id) && !(Anwesenheit.Id in colAbrAnw.AnwId)) As alt, Remove(AbrTrainingstage, alt));\n'
    # Wettkampfpauschalen (nur Schwimmen)
    '  If(sp = "Schwimmen",\n'
    f'    ClearCollect(colAbrWDa, Filter(AbrWettkampf, Abrechnung.Id = {A}.ID));\n'
    '    ForAll(Filter(WettkampfAnwEintrag, Person.Id = gIch.ID && Rolle.Value = "Trainer" && Status.Value = "anwesend" && Created >= von) As e,\n'
    '      With({wa: LookUp(WettkampfAnwesenheit, ID = e.WkAnwesenheit.Id)}, With({tg: LookUp(WettkampfTage, ID = wa.Tag.Id)}, With({wk: LookUp(Wettkaempfe, ID = tg.Wettkampf.Id)},\n'
    '        If(tg.Datum >= von && tg.Datum <= bis && IsBlank(LookUp(colAbrWDa, WettkampfTag.Id = tg.ID)),\n'
    '          With({n: If(Coalesce(e.Abschnitte, 0) > 0, e.Abschnitte, Max(1, Coalesce(tg.AbschnittePlan, 1))), pa: If(Coalesce(wk.Pauschale, 0) > 0, wk.Pauschale, IfError(Value(LookUp(gKonfig, Schluessel = "wk_pauschale").Wert), 25))},\n'
    f'            Patch(AbrWettkampf, Defaults(AbrWettkampf), {{Title: wk.Title, Abrechnung: {{Id: {A}.ID, Value: ""}}, WettkampfTag: {{Id: tg.ID, Value: ""}}, Gruppe: {{Id: wa.Gruppe.Id, Value: ""}}, '
    'Datum: tg.Datum, Abschnitte: n, Pauschale: pa, Betrag: Round(n * pa, 2), Quelle: "anwesenheit", Geloescht: false})))))))))')


def trainer():
    p = 'scrAbrechnung'
    menue_punkt(p, 'Abrechnung', darf('abrechnung.eigen.read', 'abrechnung.eigen.create'))
    oeffnen = ('If(IsBlank(gIch) || !gIch.IstTrainer, Notify("Ihr Konto ist keinem Trainer zugeordnet.", NotificationType.Error),\n'
               '  With({b: abBereich.Selected.Value, q: abQuartal.Selected.Value, j: Value(abJahr.Selected.Value)},\n'
               '    With({da: LookUp(Abrechnungen, Person.Id = gIch.ID && Bereich.Value = b && Quartal.Value = q && Jahr = j)},\n'
               '      If(!IsBlank(da), Navigate(scrAbrDetail, ScreenTransition.None, {ctxAbr: da}),\n'
               f'        !{darf("abrechnung.eigen.create")}, Notify("Zum Anlegen einer Abrechnung fehlt das Recht.", NotificationType.Error),\n'
               '        With({e: Patch(Abrechnungen, Defaults(Abrechnungen), {Title: "", Person: {Id: gIch.ID, Value: gIch.Title}, Bereich: {Value: b}, Quartal: {Value: q}, Jahr: j, Status: {Value: "entwurf"}, Archiviert: false})},\n'
               '          If(IsError(e), Notify("Anlegen fehlgeschlagen.", NotificationType.Error), Navigate(scrAbrDetail, ScreenTransition.None, {ctxAbr: e})))))))')
    bank = 'gAbrBank'
    bank_speichern = (f'With({{d: {{IBAN: Upper(Substitute(abIBAN.Text, " ", "")), BIC: Upper(Trim(abBIC.Text)), Strasse: abStrasse.Text, PLZ: abPLZ.Text, Ort: abOrt.Text, VorbereitungAktiv: abVorb.Value}}}},\n'
                      f'  If(!IsBlank(d.IBAN) && !IsMatch(d.IBAN, "^[A-Z]{{2}}\\d{{2}}[A-Z0-9]{{10,30}}$"), Notify("Die IBAN sieht nicht richtig aus.", NotificationType.Warning),\n'
                      f'    Set({bank}, If(IsBlank({bank}), Patch(TrainerBank, Defaults(TrainerBank), d, {{Title: gIch.Title, Person: {{Id: gIch.ID, Value: gIch.Title}}}}), Patch(TrainerBank, {bank}, d)));\n'
                      '    LSV07Protokoll.Run("trainer.bankdaten", "Abrechnung", "TrainerBank", Text(gIch.ID), gIch.Title, ""); Notify("Gespeichert.", NotificationType.Success)))')
    eigene = galerie('abListe', "Sort(Filter(Abrechnungen, Person.Id = gIch.ID), Jahr & Quartal.Value, SortOrder.Descending)", [
        lbl('abZ1', 'ThisItem.Bereich.Value & " " & ThisItem.Quartal.Value & " " & ThisItem.Jahr', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='4', Width='Parent.TemplateWidth - 24', Height='22', OnSelect='Select(Parent)'),
        lbl('abZ2', 'ThisItem.Status.Value & If(IsBlank(ThisItem.GesamtFest), "", " · " & ' + EURO.format(x='ThisItem.GesamtFest') + ')', Size='12', Color=F('TextGrau'), X='12', Y='26', Width='Parent.TemplateWidth - 24', Height='20', OnSelect='Select(Parent)'),
        rect('abLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
    ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 10) * 52', OnSelect='Navigate(scrAbrDetail, ScreenTransition.None, {ctxAbr: ThisItem})')
    inhalt = [
        karte('abK', [
            ueberschrift('abT', t('Abrechnung öffnen oder anlegen')),
            zeile('abWahl', [
                dd('abBereich', 'Distinct(Filter(colGruppen, ID in Filter(colPG, PId = gIch.ID && Rolle = "Trainer").GId), Sparte.Value)', Width='150', Height='36'),
                dd('abQuartal', '["Q1", "Q2", "Q3", "Q4"]', Default='"Q" & RoundUp(Month(Today()) / 3, 0)', Width='90', Height='36'),
                dd('abJahr', 'ForAll(Sequence(3, Year(Today()) - 2) As y, Text(y.Value))', Default='Text(Year(Today()))', Width='100', Height='36'),
                knopf('abOeffnen', t('Öffnen'), oeffnen, Width='110'),
            ], LayoutWrap='true'),
            hinweis('abH', t('Trainingstage aus der Anwesenheit, Springer-Einsätze und Wettkampfpauschalen kommen beim Öffnen automatisch dazu, solange die Abrechnung nicht eingereicht ist.')),
        ]),
        karte('abListeK', [ueberschrift('abListeT', t('Meine Abrechnungen')), eigene, hinweis('abLeer', t('Noch keine.'), Visible='IsEmpty(abListe.AllItems)')]),
        karte('abBankK', [
            ueberschrift('abBankT', t('Meine Bankdaten (nur für Sie und die Verwaltung sichtbar)')),
            txt('abIBAN', f'Coalesce({bank}.IBAN, "")', HintText=t('IBAN'), Width='Min(Parent.Width - 32, 360)', Height='36'),
            txt('abBIC', f'Coalesce({bank}.BIC, "")', HintText=t('BIC (optional)'), Width='Min(Parent.Width - 32, 200)', Height='36'),
            txt('abStrasse', f'Coalesce({bank}.Strasse, "")', HintText=t('Straße'), Width='Min(Parent.Width - 32, 360)', Height='36'),
            zeile('abOrtZ', [txt('abPLZ', f'Coalesce({bank}.PLZ, "")', HintText=t('PLZ'), Width='90', Height='36'), txt('abOrt', f'Coalesce({bank}.Ort, "")', HintText=t('Ort'), Width='220', Height='36')]),
            zeile('abVorbZ', [tog('abVorb', f'Coalesce({bank}.VorbereitungAktiv, false)', Width='60', Height='32'), lbl('abVorbL', t('Vorbereitungszeit (¼ Std. je Training) anbieten'), Size='12', Color=F('TextGrau'), Width='320', Height='32')]),
            lbl('abSatz', f'"Stundensatz: " & If(IsBlank({bank}.Stundensatz), "noch nicht festgelegt (Verwaltung)", ' + EURO.format(x=f'{bank}.Stundensatz') + ')', Size='12', Color=F('TextGrau'), Height='22', Width='Parent.Width - 32'),
            knopf('abBankOk', t('Speichern'), bank_speichern, Width='120'),
        ], Visible='!IsBlank(gIch) && gIch.IstTrainer'),
    ]
    # Eigenen (leeren) Datensatz anlegen, damit die Verwaltung den Stundensatz eintragen kann — „nur eigene Einträge“ verlangt, dass der Trainer ihn selbst anlegt
    ov = (f'Set({bank}, LookUp(TrainerBank, Person.Id = gIch.ID));\n'
          f'If(IsBlank({bank}) && !IsBlank(gIch) && gIch.IstTrainer, Set({bank}, Patch(TrainerBank, Defaults(TrainerBank), {{Title: gIch.Title, Person: {{Id: gIch.ID, Value: gIch.Title}}, VorbereitungAktiv: false}})))')
    return seite(p, t('Abrechnung'), inhalt, onvisible=ov)


def detail():
    p = 'scrAbrDetail'
    bearbeiten = f'({EIGENE} && {OFFEN} && {darf("abrechnung.eigen.update")})'
    wart = f'(!{EIGENE} && {darf("abrechnung.wart.genehmigen", "abrechnung.wart.zurueckgeben", "abrechnung.kasse.bezahlt")})'
    neu_laden = LADEN_ZEILEN
    tage = galerie('adTage', 'colAbrT', [
        lbl('adTD', 'Text(ThisItem.Datum, "ddd dd.mm.", "de-DE") & " · " & ThisItem.Title & If(ThisItem.Quelle.Value = "springer", " (Springer)", ThisItem.Quelle.Value = "manuell", " (von Hand)", "")',
            Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 270', Height='40'),
        txt('adTStd', 'Text(ThisItem.Stunden, "0.##", "de-DE")', X='Parent.TemplateWidth - 260', Y='4', Width='60', Height='32', DisplayMode=f'If({bearbeiten}, DisplayMode.Edit, DisplayMode.View)',
            OnChange=f'With({{n: IfError(Value(adTStd.Text, "de-DE"), ThisItem.Stunden)}}, Patch(AbrTrainingstage, LookUp(AbrTrainingstage, ID = ThisItem.ID), {{Stunden: n}}); Patch(colAbrT, ThisItem, {{Stunden: n}}); {SUMMEN})'),
        lbl('adTStdL', 'If(!IsBlank(ThisItem.StundenPlan) && Abs(ThisItem.Stunden - ThisItem.StundenPlan) >= 0.005, "Plan " & Text(ThisItem.StundenPlan, "0.##", "de-DE"), "Std.")', Size='11', Color=F('TextGrau'),
            X='Parent.TemplateWidth - 196', Y='4', Width='60', Height='32'),
        chk('adTVorb', t('Vorb.'), 'ThisItem.Vorbereitung', X='Parent.TemplateWidth - 132', Y='4', Width='80', Height='32', Visible='Coalesce(gAbrBankAktiv, false) || ThisItem.Vorbereitung',
            DisplayMode=f'If({bearbeiten}, DisplayMode.Edit, DisplayMode.Disabled)',
            OnCheck=f'Patch(AbrTrainingstage, LookUp(AbrTrainingstage, ID = ThisItem.ID), {{Vorbereitung: true}}); Patch(colAbrT, ThisItem, {{Vorbereitung: true}}); {SUMMEN}',
            OnUncheck=f'Patch(AbrTrainingstage, LookUp(AbrTrainingstage, ID = ThisItem.ID), {{Vorbereitung: false}}); Patch(colAbrT, ThisItem, {{Vorbereitung: false}}); {SUMMEN}'),
        icon('adTWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=bearbeiten, AccessibleLabel=t('Trainingstag entfernen'),
             OnSelect=('If(ThisItem.Quelle.Value = "manuell", Remove(AbrTrainingstage, LookUp(AbrTrainingstage, ID = ThisItem.ID)), '
                       'Patch(AbrTrainingstage, LookUp(AbrTrainingstage, ID = ThisItem.ID), {Geloescht: true})); RemoveIf(colAbrT, ID = ThisItem.ID); ' + SUMMEN)),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    tag_neu = ('If(IsBlank(adNDatum.SelectedDate) || IfError(Value(adNStd.Text, "de-DE"), 0) <= 0 || IsBlank(Trim(adNGrund.Text)), Notify("Datum, Stunden und Begründung angeben.", NotificationType.Warning),\n'
               f'  Collect(colAbrT, Patch(AbrTrainingstage, Defaults(AbrTrainingstage), {{Title: Coalesce(adNGruppe.Selected.Title, ""), Abrechnung: {{Id: {A}.ID, Value: ""}}, Datum: adNDatum.SelectedDate, '
               'Stunden: Value(adNStd.Text, "de-DE"), Quelle: {Value: "manuell"}, Begruendung: adNGrund.Text, Vorbereitung: false, Geloescht: false}));\n'
               f'  Reset(adNStd); Reset(adNGrund); {SUMMEN})')
    km = galerie('adKm', 'colAbrK', [
        lbl('adKmT', 'Text(ThisItem.Datum, "dd.mm.") & " · " & ThisItem.Title & " · " & Text(ThisItem.Km, "0.#", "de-DE") & " km"', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 150', Height='40'),
        lbl('adKmB', EURO.format(x='ThisItem.Betrag'), Size='13', Align='Align.Right', Color=F('Text'), X='Parent.TemplateWidth - 140', Y='0', Width='90', Height='40'),
        icon('adKmWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=bearbeiten, AccessibleLabel=t('Fahrt entfernen'),
             OnSelect=f'Remove(AbrKilometer, LookUp(AbrKilometer, ID = ThisItem.ID)); RemoveIf(colAbrK, ID = ThisItem.ID); {SUMMEN}'),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    km_neu = ('With({e: IfError(Value(adKmEin.Text, "de-DE"), 0), tg: Max(1, IfError(Value(adKmTage.Text), 1)), satz: IfError(Value(LookUp(gKonfig, Schluessel = "km_satz").Wert, "en-US"), 0.30), '
              'mn: IfError(Value(LookUp(gKonfig, Schluessel = "km_min").Wert, "en-US"), 0)},\n'
              '  If(IsBlank(adKmDatum.SelectedDate) || e <= 0, Notify("Datum und km (einfach) angeben.", NotificationType.Warning),\n'
              '    mn > 0 && e < mn, Notify("Mindestens " & mn & " km erforderlich.", NotificationType.Warning),\n'
              f'    Collect(colAbrK, Patch(AbrKilometer, Defaults(AbrKilometer), {{Title: adKmBeschr.Text, Abrechnung: {{Id: {A}.ID, Value: ""}}, Datum: adKmDatum.SelectedDate, Km: Round(e * 2 * tg, 2), Tage: tg, Satz: satz, Betrag: Round(Round(e * 2 * tg, 2) * satz, 2)}}));\n'
              f'    Reset(adKmEin); Reset(adKmBeschr); Reset(adKmTage); {SUMMEN}))')
    wk = galerie('adWk', 'colAbrW', [
        lbl('adWkT', 'Text(ThisItem.Datum, "dd.mm.") & " · " & ThisItem.Title', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 260', Height='40'),
        txt('adWkN', 'Text(ThisItem.Abschnitte)', Format='TextFormat.Number', X='Parent.TemplateWidth - 250', Y='4', Width='50', Height='32', DisplayMode=f'If({bearbeiten}, DisplayMode.Edit, DisplayMode.View)',
            OnChange=(f'With({{n: Max(0, Min(9, IfError(Value(adWkN.Text), ThisItem.Abschnitte)))}}, Patch(AbrWettkampf, LookUp(AbrWettkampf, ID = ThisItem.ID), {{Abschnitte: n, Betrag: Round(n * ThisItem.Pauschale, 2)}}); '
                      f'Patch(colAbrW, ThisItem, {{Abschnitte: n, Betrag: Round(n * ThisItem.Pauschale, 2)}}); {SUMMEN})')),
        lbl('adWkL', '"× " & ' + EURO.format(x='ThisItem.Pauschale'), Size='11', Color=F('TextGrau'), X='Parent.TemplateWidth - 196', Y='4', Width='70', Height='32'),
        lbl('adWkB', EURO.format(x='ThisItem.Betrag'), Size='13', Align='Align.Right', Color=F('Text'), X='Parent.TemplateWidth - 124', Y='0', Width='80', Height='40'),
        icon('adWkWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=bearbeiten, AccessibleLabel=t('Wettkampf entfernen'),
             OnSelect=f'Patch(AbrWettkampf, LookUp(AbrWettkampf, ID = ThisItem.ID), {{Geloescht: true}}); RemoveIf(colAbrW, ID = ThisItem.ID); {SUMMEN}'),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    sonder = galerie('adSo', 'colAbrS', [
        lbl('adSoT', 'Text(ThisItem.Datum, "dd.mm.") & " · " & ThisItem.Title & " · " & Text(ThisItem.Stunden, "0.##", "de-DE") & " Std."', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 50', Height='40'),
        icon('adSoWeg', 'Trash', Color=F('Rot'), X='Parent.TemplateWidth - 40', Y='6', Width='28', Height='28', Visible=bearbeiten, AccessibleLabel=t('Sonderstunden entfernen'),
             OnSelect=f'Remove(AbrSonder, LookUp(AbrSonder, ID = ThisItem.ID)); RemoveIf(colAbrS, ID = ThisItem.ID); {SUMMEN}'),
    ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40')
    so_neu = ('If(IsBlank(adSoDatum.SelectedDate) || IfError(Value(adSoStd.Text, "de-DE"), 0) <= 0 || IsBlank(Trim(adSoBeschr.Text)), Notify("Datum, Stunden und Beschreibung angeben.", NotificationType.Warning),\n'
              f'  Collect(colAbrS, Patch(AbrSonder, Defaults(AbrSonder), {{Title: adSoBeschr.Text, Abrechnung: {{Id: {A}.ID, Value: ""}}, Datum: adSoDatum.SelectedDate, Stunden: Value(adSoStd.Text, "de-DE"), Geloescht: false}}));\n'
              f'  Reset(adSoStd); Reset(adSoBeschr); {SUMMEN})')
    pruef = lambda vorgang, betrag='gAbrSum.Gesamt', grund='""': (
        f'Patch(AbrPruefung, Defaults(AbrPruefung), {{Title: "", AbrechnungID: {A}.ID, Person: {{Id: {A}.Person.Id, Value: {A}.Person.Value}}, Vorgang: {{Value: {t(vorgang)}}}, '
        f'Betrag: {betrag}, Durch: {konto("User().Email")}, Grund: {grund}}})')
    trainer_mail = f'LookUp(Personen, ID = {A}.Person.Id).Konto.Email'
    einreichen = (f'If(gAbrSum.Satz <= 0, Notify("Für Sie ist noch kein Stundensatz hinterlegt — bitte die Verwaltung fragen.", NotificationType.Warning),\n'
                  f'  If(!ctxAbrFrage, UpdateContext({{ctxAbrFrage: true}}),\n'
                  f'    UpdateContext({{{A}: Patch(Abrechnungen, {A}, {{Status: {{Value: "eingereicht"}}, EingereichtAm: Now(), SatzFest: gAbrSum.Satz, GesamtFest: gAbrSum.Gesamt}}), ctxAbrFrage: false}});\n'
                  f'    LSV07Protokoll.Run("abrechnung.einreichen", "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Quartal.Value & " " & {A}.Jahr, Text(gAbrSum.Gesamt));\n'
                  '    ' + mail('LookUp(gKonfig, Schluessel = "mail_schwimmwart").Wert', '"Neue Abrechnung eingereicht – " & gIch.Title',
                               f'"Hallo," & Char(10) & Char(10) & gIch.Title & " hat die Abrechnung für " & {A}.Bereich.Value & " " & {A}.Quartal.Value & " " & {A}.Jahr & " eingereicht." & Char(10) & Char(10) & "Bitte in der App unter Abrechnung – Verwaltung prüfen."',
                               'mail_abr_schwimmwart') + ';\n'
                  '    Notify("Eingereicht.", NotificationType.Success)))')
    genehmigen = (f'If({A}.Status.Value <> "eingereicht", Notify("Genehmigt werden kann nur eine eingereichte Abrechnung.", NotificationType.Warning),\n'
                  f'  UpdateContext({{{A}: Patch(Abrechnungen, {A}, {{Status: {{Value: "genehmigt"}}, SatzFest: gAbrSum.Satz, GesamtFest: gAbrSum.Gesamt}})}}); {pruef("genehmigt")};\n'
                  f'  LSV07Protokoll.Run("abrechnung.genehmigen", "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Person.Value & " " & {A}.Quartal.Value & " " & {A}.Jahr, Text(gAbrSum.Gesamt));\n'
                  '  ' + mail('LookUp(gKonfig, Schluessel = "mail_kassenwart").Wert', '"Abrechnung genehmigt – " & ' + A + '.Person.Value',
                              f'"Hallo," & Char(10) & Char(10) & "die Abrechnung von " & {A}.Person.Value & " für " & {A}.Quartal.Value & " " & {A}.Jahr & " wurde genehmigt: " & ' + EURO.format(x='gAbrSum.Gesamt') + ' & "."',
                              'mail_abr_kassenwart') + ';\n'
                  '  ' + mail(trainer_mail, '"Ihre Abrechnung wurde genehmigt"', f'"Hallo," & Char(10) & Char(10) & "Ihre Abrechnung für " & {A}.Quartal.Value & " " & {A}.Jahr & " wurde genehmigt."', 'mail_abr_trainer') + ';\n'
                  '  Notify("Genehmigt.", NotificationType.Success))')
    zurueck = (f'If(IsBlank(Trim(adGrund.Text)), Notify("Bitte einen Grund angeben.", NotificationType.Warning),\n'
               f'  !({A}.Status.Value in ["eingereicht", "genehmigt"]), Notify("Zurückgeben lässt sich nur eine eingereichte oder genehmigte Abrechnung.", NotificationType.Warning),\n'
               f'  UpdateContext({{{A}: Patch(Abrechnungen, {A}, {{Status: {{Value: "zurueckgegeben"}}, Rueckgabegrund: adGrund.Text, SatzFest: Blank(), GesamtFest: Blank()}})}}); {pruef("zurueckgegeben", grund="adGrund.Text")};\n'
               f'  LSV07Protokoll.Run("abrechnung.zurueckgeben", "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Person.Value, adGrund.Text);\n'
               '  ' + mail(trainer_mail, '"Ihre Abrechnung wurde zurückgegeben"',
                           f'"Hallo," & Char(10) & Char(10) & "Ihre Abrechnung für " & {A}.Quartal.Value & " " & {A}.Jahr & " wurde zurückgegeben." & Char(10) & "Grund: " & adGrund.Text', 'mail_abr_trainer') + ';\n'
               '  Reset(adGrund); Notify("Zurückgegeben.", NotificationType.Success))')
    bezahlt = (f'If({A}.Status.Value = "bezahlt", UpdateContext({{{A}: Patch(Abrechnungen, {A}, {{Status: {{Value: "genehmigt"}}}})}}); LSV07Protokoll.Run("abrechnung.bezahlt_zurueck", "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Person.Value, ""),\n'
               f'  {A}.Status.Value <> "genehmigt", Notify("Als bezahlt gilt nur eine genehmigte Abrechnung.", NotificationType.Warning),\n'
               f'  UpdateContext({{{A}: Patch(Abrechnungen, {A}, {{Status: {{Value: "bezahlt"}}}})}}); {pruef("bezahlt", betrag=f"Coalesce({A}.GesamtFest, gAbrSum.Gesamt)")};\n'
               f'  LSV07Protokoll.Run("abrechnung.bezahlt", "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Person.Value, "");\n'
               '  ' + mail(trainer_mail, '"Ihre Abrechnung wurde bezahlt"', f'"Hallo," & Char(10) & Char(10) & "Ihre Abrechnung für " & {A}.Quartal.Value & " " & {A}.Jahr & " wurde überwiesen."', 'mail_abr_trainer') + ')')
    archiv = (f'UpdateContext({{{A}: Patch(Abrechnungen, {A}, {{Archiviert: !{A}.Archiviert}})}}); If({A}.Archiviert, {pruef("archiviert")});\n'
              f'LSV07Protokoll.Run(If({A}.Archiviert, "abrechnung.archivieren", "abrechnung.zurueckholen"), "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Person.Value, "")')
    loeschen = (f'If(!ctxAbrLoesch, UpdateContext({{ctxAbrLoesch: true}}),\n'
                f'  RemoveIf(AbrTrainingstage, Abrechnung.Id = {A}.ID); RemoveIf(AbrKilometer, Abrechnung.Id = {A}.ID); RemoveIf(AbrWettkampf, Abrechnung.Id = {A}.ID); RemoveIf(AbrSonder, Abrechnung.Id = {A}.ID);\n'
                f'  LSV07Protokoll.Run("abrechnung.loeschen", "Abrechnung", "Abrechnungen", Text({A}.ID), {A}.Quartal.Value & " " & {A}.Jahr, ""); Remove(Abrechnungen, {A}); Back())')
    zeile_summe = lambda n, text, wert: lbl(n, text + ' & ' + wert, Size='13', Color=F('Text'), Height='24', Width='Parent.Width - 32')
    inhalt = [
        karte('adKopfK', [
            ueberschrift('adT', f'{A}.Person.Value & " · " & {A}.Bereich.Value & " " & {A}.Quartal.Value & " " & {A}.Jahr'),
            hinweis('adStatus', f'"Status: " & {A}.Status.Value & If({A}.Archiviert, " · archiviert", "") & If(IsBlank({A}.EingereichtAm), "", " · eingereicht am " & Text({A}.EingereichtAm, "dd.mm.yyyy"))',
                    art='Grau'),
            hinweis('adRueck', f'"Zurückgegeben: " & {A}.Rueckgabegrund', art='Gelb', Visible=f'{A}.Status.Value = "zurueckgegeben" && !IsBlank({A}.Rueckgabegrund)'),
            zeile_summe('adS1', '"Training: "', 'Text(gAbrSum.TrStd, "0.##", "de-DE") & " Std. · " & ' + EURO.format(x='gAbrSum.TrEuro')),
            zeile_summe('adS2', '"Vorbereitung: "', 'Text(gAbrSum.VbStd, "0.##", "de-DE") & " Std. · " & ' + EURO.format(x='gAbrSum.VbEuro')),
            zeile_summe('adS3', '"Wettkämpfe: "', EURO.format(x='gAbrSum.WkEuro')),
            zeile_summe('adS4', '"Fahrtkosten: "', EURO.format(x='gAbrSum.KmEuro')),
            zeile_summe('adS5', '"Sonstiges: "', 'Text(gAbrSum.SoStd, "0.##", "de-DE") & " Std. · " & ' + EURO.format(x='gAbrSum.SoEuro')),
            lbl('adGesamt', '"Gesamt: " & ' + EURO.format(x=f'Coalesce({A}.GesamtFest, gAbrSum.Gesamt)') + ' & " (Stundensatz " & ' + EURO.format(x='gAbrSum.Satz') + ' & If(IsBlank(' + A + '.SatzFest), "", ", festgeschrieben") & ")"',
                Size='15', FontWeight='FontWeight.Semibold', Color=F('Text'), Height='28', Width='Parent.Width - 32'),
            zeile('adKn', [
                knopf('adEinreichen', 'If(ctxAbrFrage, "Wirklich einreichen?", "Einreichen")', einreichen, art='Gruen', Width='170', Visible=f'{bearbeiten} && {darf("abrechnung.eigen.einreichen")}'),
                knopf('adLoeschen', 'If(ctxAbrLoesch, "Wirklich löschen?", "Löschen")', loeschen, art='Rot', Width='150', Visible=f'{bearbeiten} && {darf("abrechnung.eigen.delete")}'),
                knopf('adDruck', t('Drucken / PDF'), 'Print()', art='Zweit', Width='140'),
            ], LayoutWrap='true'),
        ]),
        karte('adWartK', [
            ueberschrift('adWartT', t('Prüfung durch die Verwaltung')),
            txt('adGrund', '""', HintText=t('Grund für die Rückgabe'), Width='Min(Parent.Width - 32, 480)', Height='36'),
            zeile('adWartKn', [
                knopf('adGenehmigen', t('Genehmigen'), genehmigen, art='Gruen', Width='130', Visible=darf('abrechnung.wart.genehmigen')),
                knopf('adZurueck', t('Zurückgeben'), zurueck, art='Zweit', Width='130', Visible=darf('abrechnung.wart.zurueckgeben')),
                knopf('adBezahlt', f'If({A}.Status.Value = "bezahlt", "Bezahlt zurücknehmen", "Als bezahlt markieren")', bezahlt, art='Zweit', Width='200', Visible=darf('abrechnung.kasse.bezahlt')),
                knopf('adArchiv', f'If({A}.Archiviert, "Zurückholen", "Archivieren")', archiv, art='Zweit', Width='130', Visible=darf('abrechnung.wart.genehmigen', 'abrechnung.kasse.bezahlt')),
            ], LayoutWrap='true'),
            galerie('adVerlauf', f'Sort(Filter(AbrPruefung, AbrechnungID = {A}.ID), Created, SortOrder.Descending)', [
                lbl('adVerlaufT', 'Text(ThisItem.Created, "dd.mm.yyyy hh:mm") & " · " & ThisItem.Vorgang.Value & " · " & ThisItem.Durch.DisplayName & " · " & ' + EURO.format(x='ThisItem.Betrag') +
                    ' & If(IsBlank(ThisItem.Grund), "", " · " & ThisItem.Grund)', Size='12', Color=F('TextGrau'), X='0', Y='0', Width='Parent.TemplateWidth', Height='28'),
            ], TemplateSize='28', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 28'),
        ], Visible=wart),
        karte('adTageK', [
            ueberschrift('adTageT', '"Trainingstage (" & CountRows(colAbrT) & ")"'),
            tage,
            zeile('adNeu', [
                datum('adNDatum', 'Today()', Width='150', Height='36', Format='DateTimeFormat.ShortDate'),
                cbx('adNGruppe', f'Filter(colGruppen, Sparte.Value = {A}.Bereich.Value)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', InputTextPlaceholder=t('Mannschaft'), Width='180', Height='36'),
                txt('adNStd', '""', HintText=t('Std.'), Width='60', Height='36'),
                txt('adNGrund', '""', HintText=t('Begründung'), Width='200', Height='36'),
                knopf('adNPlus', t('Hinzufügen'), tag_neu, art='Zweit', Width='120'),
            ], LayoutWrap='true', Visible=bearbeiten),
        ]),
        karte('adWkK', [ueberschrift('adWkT2', t('Wettkämpfe')), wk, hinweis('adWkH', t('Kommen aus der Wettkampf-Anwesenheit (Trainer „da“).'))], Visible=f'{A}.Bereich.Value = "Schwimmen"'),
        karte('adKmK', [
            ueberschrift('adKmT2', t('Fahrtkosten')),
            km,
            zeile('adKmNeu', [
                datum('adKmDatum', 'Today()', Width='150', Height='36', Format='DateTimeFormat.ShortDate'),
                txt('adKmBeschr', '""', HintText=t('Wohin / wofür'), Width='200', Height='36'),
                txt('adKmEin', '""', HintText=t('km einfach'), Width='90', Height='36'),
                txt('adKmTage', '"1"', Format='TextFormat.Number', HintText=t('Tage'), Width='60', Height='36'),
                knopf('adKmPlus', t('Hinzufügen'), km_neu, art='Zweit', Width='120'),
            ], LayoutWrap='true', Visible=bearbeiten),
        ]),
        karte('adSoK', [
            ueberschrift('adSoT2', t('Sonstige Stunden')),
            sonder,
            zeile('adSoNeu', [
                datum('adSoDatum', 'Today()', Width='150', Height='36', Format='DateTimeFormat.ShortDate'),
                txt('adSoBeschr', '""', HintText=t('Beschreibung'), Width='220', Height='36'),
                txt('adSoStd', '""', HintText=t('Std.'), Width='60', Height='36'),
                knopf('adSoPlus', t('Hinzufügen'), so_neu, art='Zweit', Width='120'),
            ], LayoutWrap='true', Visible=f'{bearbeiten} && {darf("abrechnung.sonder.eigen.create", "abrechnung.eigen.update")}'),
        ]),
    ]
    ov = (f'UpdateContext({{ctxAbrFrage: false, ctxAbrLoesch: false}});\n'
          f'If({EIGENE} && {OFFEN}, {SYNC});\n'
          f'Set(gAbrBankAktiv, LookUp(TrainerBank, Person.Id = {A}.Person.Id).VorbereitungAktiv);\n' + neu_laden)
    return seite(p, t('Abrechnung'), inhalt, zurueck='Back()', onvisible=ov)


def verwaltung():
    p = 'scrAbrVerwaltung'
    menue_punkt(p, 'Abrechnung – Verwaltung', darf('abrechnung.wart.read', 'abrechnung.kasse.read'))
    items = ('Sort(Filter(Abrechnungen, Jahr = Value(avJahr.Selected.Value) && (avQuartal.Selected.Value = "alle" || Quartal.Value = avQuartal.Selected.Value) && '
             '(avStatus.Selected.Value = "alle" || Status.Value = avStatus.Selected.Value) && Archiviert = avArchiv.Value), Person.Value)')
    export = (f'With({{voll: {darf("abrechnung.kasse.read")}}},\n'
              '  Copy("Trainer" & Char(9) & "IBAN" & Char(9) & "Bereich" & Char(9) & "Quartal" & Char(9) & "Jahr" & Char(9) & "Status" & Char(9) & "Stundensatz" & Char(9) & "Gesamt" & Char(10) &\n'
              '    Concat(Filter(avListe.AllItems, Status.Value in ["genehmigt", "bezahlt"]) As a, With({iban: LookUp(TrainerBank, Person.Id = a.Person.Id).IBAN},\n'
              '      a.Person.Value & Char(9) & If(voll, iban, If(Len(iban) < 8, "****", Left(iban, 2) & Mid("******************************", 1, Len(iban) - 6) & Right(iban, 4))) & Char(9) & a.Bereich.Value & Char(9) & '
              'a.Quartal.Value & Char(9) & a.Jahr & Char(9) & a.Status.Value & Char(9) & Text(a.SatzFest, "0.00", "de-DE") & Char(9) & Text(a.GesamtFest, "0.00", "de-DE")), Char(10))));\n'
              'LSV07Protokoll.Run("abrechnung.export", "Abrechnung", "Abrechnungen", "", avJahr.Selected.Value & " " & avQuartal.Selected.Value, "Zwischenablage");\n'
              'Notify("Kopiert — in Excel einfügen.", NotificationType.Success)')
    jahr = ('ClearCollect(colAvJahr, ForAll(Distinct(Filter(Abrechnungen, Jahr = Value(avJahr.Selected.Value)), Person.Id) As pp,\n'
            '  With({a: Filter(Abrechnungen, Jahr = Value(avJahr.Selected.Value) && Person.Id = pp.Value)},\n'
            '    {Name: First(a).Person.Value, Q1: Sum(Filter(a, Quartal.Value = "Q1"), Coalesce(GesamtFest, 0)), Q2: Sum(Filter(a, Quartal.Value = "Q2"), Coalesce(GesamtFest, 0)),\n'
            '     Q3: Sum(Filter(a, Quartal.Value = "Q3"), Coalesce(GesamtFest, 0)), Q4: Sum(Filter(a, Quartal.Value = "Q4"), Coalesce(GesamtFest, 0)), Offen: CountRows(Filter(a, IsBlank(GesamtFest)))})))')
    kosten = ('With({von: Date(Value(avJahr.Selected.Value), If(avQuartal.Selected.Value = "alle", 1, (Value(Right(avQuartal.Selected.Value, 1)) - 1) * 3 + 1), 1)},\n'
              '  With({bis: If(avQuartal.Selected.Value = "alle", Date(Value(avJahr.Selected.Value), 12, 31), DateAdd(DateAdd(von, 3, TimeUnit.Months), -1, TimeUnit.Days))},\n'
              '    ClearCollect(colAvKostRoh, ForAll(Filter(AbrTrainingstage, Datum >= von && Datum <= bis && !Geloescht) As z,\n'
              '      With({a: LookUp(Abrechnungen, ID = z.Abrechnung.Id)}, {M: z.Title, Std: z.Stunden + If(z.Vorbereitung, 0.25, 0), Satz: Coalesce(a.SatzFest, LookUp(TrainerBank, Person.Id = a.Person.Id).Stundensatz, 0)})));\n'
              '    ClearCollect(colAvKosten, ForAll(Distinct(colAvKostRoh, M) As m, {M: m.Value, Std: Sum(Filter(colAvKostRoh, M = m.Value), Std), Euro: Sum(Filter(colAvKostRoh, M = m.Value), Round(Std * Satz, 2))}))))')
    inhalt = [
        karte('avK', [
            zeile('avFilter', [
                dd('avJahr', 'ForAll(Sequence(4, Year(Today()) - 3) As y, Text(y.Value))', Default='Text(Year(Today()))', Width='100', Height='36'),
                dd('avQuartal', '["alle", "Q1", "Q2", "Q3", "Q4"]', Default='"alle"', Width='90', Height='36'),
                dd('avStatus', '["alle", "entwurf", "eingereicht", "zurueckgegeben", "genehmigt", "bezahlt"]', Default='"eingereicht"', Width='160', Height='36'),
                tog('avArchiv', 'false', Width='60', Height='32'), lbl('avArchivL', t('Archiv'), Size='12', Color=F('TextGrau'), Width='60', Height='32'),
            ], LayoutWrap='true'),
            galerie('avListe', items, [
                lbl('avZ1', 'ThisItem.Person.Value & " · " & ThisItem.Bereich.Value & " " & ThisItem.Quartal.Value', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='4', Width='Parent.TemplateWidth - 24', Height='22', OnSelect='Select(Parent)'),
                lbl('avZ2', 'ThisItem.Status.Value & If(IsBlank(ThisItem.GesamtFest), "", " · " & ' + EURO.format(x='ThisItem.GesamtFest') + ')', Size='12', Color=F('TextGrau'), X='12', Y='26', Width='Parent.TemplateWidth - 24', Height='20', OnSelect='Select(Parent)'),
                rect('avLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 14) * 52', OnSelect='Navigate(scrAbrDetail, ScreenTransition.None, {ctxAbr: ThisItem})'),
            hinweis('avLeer', t('Keine Abrechnungen.'), Visible='IsEmpty(avListe.AllItems)'),
            zeile('avKn', [
                knopf('avExport', t('Genehmigte für Excel kopieren'), export, art='Zweit', Width='240', Visible=darf('abrechnung.kasse.csv_export')),
                knopf('avJahrKn', t('Jahresübersicht'), jahr, art='Zweit', Width='150', Visible=darf('abrechnung.kasse.jahresuebersicht')),
                knopf('avKostKn', t('Kosten je Mannschaft'), kosten, art='Zweit', Width='190', Visible=darf('abrechnung.kasse.jahresuebersicht', 'abrechnung.wart.read')),
            ], LayoutWrap='true'),
            hinweis('avH', t('Nur Konten in der Gruppe „LSV07 Vorstand“ sehen die Abrechnungen anderer (SharePoint: nur eigene Einträge).')),
        ]),
        karte('avJahrK', [
            ueberschrift('avJahrT', '"Jahresübersicht " & avJahr.Selected.Value & " (festgeschriebene Beträge)"'),
            galerie('avJahrListe', 'Sort(colAvJahr, Name)', [
                lbl('avJahrZ', 'ThisItem.Name & ": Q1 " & ' + EURO.format(x='ThisItem.Q1') + ' & " · Q2 " & ' + EURO.format(x='ThisItem.Q2') + ' & " · Q3 " & ' + EURO.format(x='ThisItem.Q3') +
                    ' & " · Q4 " & ' + EURO.format(x='ThisItem.Q4') + ' & " · Summe " & ' + EURO.format(x='ThisItem.Q1 + ThisItem.Q2 + ThisItem.Q3 + ThisItem.Q4') + ' & If(ThisItem.Offen > 0, " · " & ThisItem.Offen & " offen", "")',
                    Size='12', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth', Height='40'),
            ], TemplateSize='40', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 40'),
            lbl('avJahrSumme', '"Gesamt: " & ' + EURO.format(x='Sum(colAvJahr, Q1 + Q2 + Q3 + Q4)'), Size='13', FontWeight='FontWeight.Semibold', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
        ], Visible='!IsEmpty(colAvJahr)'),
        karte('avKostK', [
            ueberschrift('avKostT', t('Trainingskosten je Mannschaft')),
            galerie('avKostListe', 'Sort(colAvKosten, Euro, SortOrder.Descending)', [
                lbl('avKostZ', 'ThisItem.M & ": " & Text(ThisItem.Std, "0.##", "de-DE") & " Std. · " & ' + EURO.format(x='ThisItem.Euro'), Size='12', Color=F('Text'), X='0', Y='0', Width='Parent.TemplateWidth', Height='32'),
            ], TemplateSize='32', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 32'),
        ], Visible='!IsEmpty(colAvKosten)'),
    ]
    return seite(p, t('Abrechnung – Verwaltung'), inhalt, onvisible='Clear(colAvJahr); Clear(colAvKosten)')


def bauen():
    return [trainer(), detail(), verwaltung()]
