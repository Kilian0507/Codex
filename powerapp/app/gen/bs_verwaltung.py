"""Verwaltung: Tickets, Atteste, Trainer (Nachweise, Stundensatz), Rechte und Vorlagen, Protokoll,
Profil mit persönlichen Einstellungen, Datenschutz-Auskunft."""
import json, os
from pa import t, lbl, txt, dd, cbx, tog, chk, datum, galerie, rect, icon
from stil import F, seite, karte, zeile, spalte, ueberschrift, hinweis, knopf, darf, menue_punkt, hochladen, mail
from crud import _eingabe
from modell import konto
from app import SICHT_ALLE, LADE_PG

HIER = os.path.dirname(os.path.abspath(__file__))
RECHTE = json.load(open(os.path.join(HIER, '..', '..', 'schema', 'rechte.json'), encoding='utf-8'))
KATALOG = 'Table(' + ', '.join(f'{{Bereich: {t(r["bereich"])}, Gruppe: {t(r["gruppe"])}, Recht: {t(r["recht"])}, Text: {t(r["text"])}}}' for r in RECHTE['bereiche']) + ')'
VORLAGEN_FEST = 'Table(' + ', '.join(f'{{Name: {t(v["name"])}, Rechte: {t(",".join(v["rechte"]))}}}' for v in RECHTE['vorlagen']) + ')'
GESCHUETZT = ['admin.permissions.read', 'admin.permissions.update']
EURO = 'Text({x}, "#,##0.00 €", "de-DE")'


# ── Tickets ─────────────────────────────────────────────────────────────
def tickets():
    p = 'scrTickets'
    menue_punkt(p, 'Tickets')
    alle = darf('tickets.read_all')
    items = (f"Sort(Filter(Filter(Tickets, ({alle} && tkAlle.Value) || 'Created By'.Email = User().Email || ZugewiesenAn.Email = User().Email) As k,\n"
             '  tkStatus.Selected.Value = "alle" || (tkStatus.Selected.Value = "offen (alle)" && !(k.Status.Value in ["erledigt", "geschlossen"])) || k.Status.Value = tkStatus.Selected.Value), Created, SortOrder.Descending)')
    neu = ('If(IsBlank(Trim(tkTitel.Text)), Notify("Bitte einen Betreff eingeben.", NotificationType.Warning),\n'
           '  With({e: Patch(Tickets, Defaults(Tickets), {Title: Trim(tkTitel.Text), Beschreibung: tkText.Text, Kategorie: tkKat.Selected.Value, Prioritaet: {Value: tkPrio.Selected.Value}, Status: {Value: "offen"}, '
           'Verlauf: Text(Now(), "dd.mm.yyyy hh:mm") & " · " & User().FullName & ": Ticket angelegt"})},\n'
           '    If(IsError(e), Notify("Anlegen fehlgeschlagen.", NotificationType.Error),\n'
           '      With({e2: Patch(Tickets, e, {Nummer: "T-" & Text(e.ID, "00000")})},\n'
           '        LSV07Protokoll.Run("ticket.anlegen", "Tickets", "Tickets", Text(e.ID), e.Title, "");\n'
           '        ' + mail('LookUp(gKonfig, Schluessel = "mail_tickets").Wert', '"Neues Ticket " & e2.Nummer & ": " & e2.Title',
                           '"Neues Ticket von " & User().FullName & ":" & Char(10) & Char(10) & e2.Title & Char(10) & e2.Beschreibung', 'mail_tickets_neu') + ';\n'
           '        Reset(tkTitel); Reset(tkText); Navigate(scrTicket, ScreenTransition.None, {ctxTk: e2})))))')
    inhalt = [
        karte('tkNeuK', [
            ueberschrift('tkNeuT', t('Neues Anliegen an die Verwaltung')),
            txt('tkTitel', '""', HintText=t('Betreff'), Width='Min(Parent.Width - 32, 520)', Height='36'),
            txt('tkText', '""', HintText=t('Beschreibung'), Mode='TextMode.MultiLine', Width='Parent.Width - 32', Height='100'),
            zeile('tkNeuZ', [
                dd('tkKat', '["Allgemein", "Technik", "Abrechnung", "Mitglieder", "Wettkampf", "Sonstiges"]', Default='"Allgemein"', Width='160', Height='36'),
                dd('tkPrio', '["niedrig", "normal", "hoch"]', Default='"normal"', Width='120', Height='36'),
                knopf('tkAnlegen', t('Absenden'), neu, Width='120'),
            ], LayoutWrap='true'),
        ]),
        karte('tkK', [
            zeile('tkFilter', [
                ueberschrift('tkT', t('Tickets'), FillPortions='1'),
                dd('tkStatus', '["offen (alle)", "alle", "offen", "in_arbeit", "wartet", "erledigt", "geschlossen"]', Default='"offen (alle)"', Width='160', Height='36'),
                tog('tkAlle', 'true', Width='60', Height='32', Visible=alle), lbl('tkAlleL', t('alle Tickets'), Size='12', Color=F('TextGrau'), Width='90', Height='32', Visible=alle),
            ], LayoutWrap='true'),
            galerie('tkListe', items, [
                lbl('tkZ1', 'ThisItem.Nummer & " · " & ThisItem.Title', Size='14', FontWeight='FontWeight.Semibold', Color=F('Text'), X='12', Y='4', Width='Parent.TemplateWidth - 24', Height='22', OnSelect='Select(Parent)'),
                lbl('tkZ2', "ThisItem.Status.Value & \" · \" & ThisItem.Prioritaet.Value & \" · \" & ThisItem.'Created By'.DisplayName & \" · \" & Text(ThisItem.Created, \"dd.mm.yyyy\") & "
                    "If(IsBlank(ThisItem.ZugewiesenAn.DisplayName), \"\", \" · bei \" & ThisItem.ZugewiesenAn.DisplayName)", Size='12', Color=F('TextGrau'), X='12', Y='26', Width='Parent.TemplateWidth - 24', Height='20', OnSelect='Select(Parent)'),
                rect('tkLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='52', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 12) * 52', OnSelect='Navigate(scrTicket, ScreenTransition.None, {ctxTk: ThisItem})'),
            hinweis('tkLeer', t('Keine Tickets.'), Visible='IsEmpty(tkListe.AllItems)'),
        ]),
    ]
    return seite(p, t('Tickets'), inhalt)


def ticket():
    p = 'scrTicket'
    K = 'ctxTk'
    eigen = f"({K}.'Created By'.Email = User().Email)"
    bearbeiter = darf('tickets.comment_any', 'tickets.status_change')
    eintrag = lambda text: f'{K}.Verlauf & Char(10) & Text(Now(), "dd.mm.yyyy hh:mm") & " · " & User().FullName & ": " & {text}'
    kommentar = (f'If(IsBlank(Trim(tdKomm.Text)), Notify("Bitte Text eingeben.", NotificationType.Warning),\n'
                 f'  UpdateContext({{{K}: Patch(Tickets, {K}, {{Verlauf: {eintrag("tdKomm.Text")}}})}}); Reset(tdKomm);\n'
                 f'  ' + mail(f"If({eigen}, {K}.ZugewiesenAn.Email, {K}.'Created By'.Email)", f'"Ticket " & {K}.Nummer & ": neue Nachricht"',
                              f'User().FullName & " schreibt zu " & {K}.Title & ":" & Char(10) & Char(10) & tdKomm.Text', 'mail_tickets_kommentar') + ')')
    status = (f'With({{s: tdStatus.Selected.Value}}, UpdateContext({{{K}: Patch(Tickets, {K}, {{Status: {{Value: s}}, GeschlossenAm: If(s in ["erledigt", "geschlossen"], Now(), Blank()), '
              f'Verlauf: {eintrag(chr(34) + "Status → " + chr(34) + " & s")}}})}});\n'
              f'  LSV07Protokoll.Run("ticket.status", "Tickets", "Tickets", Text({K}.ID), {K}.Title, s))')
    zuweisen = (f'If(IsBlank(tdWer.Selected), Notify("Bitte eine Person wählen.", NotificationType.Warning),\n'
                f'  UpdateContext({{{K}: Patch(Tickets, {K}, {{ZugewiesenAn: {konto("tdWer.Selected.Mail")}, Verlauf: {eintrag(chr(34) + "zugewiesen an " + chr(34) + " & tdWer.Selected.DisplayName")}}})}});\n'
                f'  LSV07Protokoll.Run("ticket.zuweisen", "Tickets", "Tickets", Text({K}.ID), {K}.Title, tdWer.Selected.DisplayName);\n'
                '  ' + mail('tdWer.Selected.Mail', f'"Ticket " & {K}.Nummer & " wurde Ihnen zugewiesen"', f'{K}.Title & Char(10) & Char(10) & {K}.Beschreibung', 'mail_tickets_zuweisung') + ')')
    loeschen = (f'If(!ctxTkLoesch, UpdateContext({{ctxTkLoesch: true}}), LSV07Protokoll.Run("ticket.loeschen", "Tickets", "Tickets", Text({K}.ID), {K}.Title, ""); Remove(Tickets, {K}); Back())')
    inhalt = [
        karte('tdK', [
            ueberschrift('tdT', f'{K}.Nummer & " · " & {K}.Title'),
            hinweis('tdMeta', f"{K}.Status.Value & \" · \" & {K}.Prioritaet.Value & \" · \" & {K}.Kategorie & \" · von \" & {K}.'Created By'.DisplayName & \" am \" & Text({K}.Created, \"dd.mm.yyyy\")"),
            lbl('tdBeschr', f'{K}.Beschreibung', Size='13', Color=F('Text'), AutoHeight='true', Width='Parent.Width - 32'),
            lbl('tdVerlaufT', t('Verlauf'), Size='13', FontWeight='FontWeight.Semibold', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
            lbl('tdVerlauf', f'{K}.Verlauf', Size='12', Color=F('TextGrau'), AutoHeight='true', Width='Parent.Width - 32'),
            txt('tdKomm', '""', HintText=t('Nachricht …'), Mode='TextMode.MultiLine', Width='Parent.Width - 32', Height='80', Visible=f'{eigen} || {bearbeiter}'),
            knopf('tdSenden', t('Senden'), kommentar, Width='110', Visible=f'{eigen} || {bearbeiter}'),
        ]),
        karte('tdAnhK', [
            ueberschrift('tdAnhT', t('Anhänge')),
            galerie('tdAnh', f'{K}.Attachments', [
                lbl('tdAnhN', 'ThisItem.DisplayName', Size='13', Color=F('Primaer'), X='0', Y='0', Width='Parent.TemplateWidth', Height='36', OnSelect='Launch(ThisItem.AbsoluteUri)'),
            ], TemplateSize='36', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 36'),
            hochladen('tdAnhH', 'Tickets', f'{K}.ID', '"anhang"', nach=f'UpdateContext({{{K}: LookUp(Tickets, ID = {K}.ID)}})'),
        ]),
        karte('tdBearbK', [
            ueberschrift('tdBearbT', t('Bearbeitung')),
            zeile('tdStatusZ', [dd('tdStatus', '["offen", "in_arbeit", "wartet", "erledigt", "geschlossen"]', Default=f'{K}.Status.Value', Width='160', Height='36'),
                                knopf('tdStatusOk', t('Status setzen'), status, art='Zweit', Width='130')], Visible=darf('tickets.status_change')),
            zeile('tdWerZ', [cbx('tdWer', 'Office365Users.SearchUser({searchTerm: tdWer.SearchText, top: 15})', DisplayFields='["DisplayName", "Mail"]', SearchFields='["DisplayName", "Mail"]',
                                 SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Zuweisen an …'), Width='260', Height='36'),
                             knopf('tdWerOk', t('Zuweisen'), zuweisen, art='Zweit', Width='110')], Visible=darf('tickets.assign')),
            knopf('tdLoeschen', 'If(ctxTkLoesch, "Wirklich löschen?", "Ticket löschen")', loeschen, art='Rot', Width='170', Visible=darf('tickets.delete')),
        ], Visible=darf('tickets.status_change', 'tickets.assign', 'tickets.delete')),
    ]
    return seite(p, t('Ticket'), inhalt, zurueck='Back()', onvisible=f'UpdateContext({{ctxTkLoesch: false, {K}: LookUp(Tickets, ID = {K}.ID)}})')


# ── Atteste ─────────────────────────────────────────────────────────────
def atteste():
    p = 'scrAtteste'
    menue_punkt(p, 'Atteste', darf('attest.read', 'attest.edit'))
    g = 'atGruppe.Selected'
    laden = (f'ClearCollect(colAtPers, ForAll(Filter(colPG, GId = {g}.ID && Rolle = "Sportler") As m, With({{q: LookUp(Personen, ID = m.PId)}}, {{PId: m.PId, Name: q.Title, Aktiv: q.Aktiv}})));\n'
             'RemoveIf(colAtPers, !Aktiv);\n'
             'With({r: LSV07Attest.Run("liste", Concat(colAtPers, Text(PId), ","), Text(Today(), "yyyy-mm-dd"))},\n'
             '  ClearCollect(colAtStand, IfError(ForAll(Table(ParseJSON(r.liste)) As x, {PId: Value(x.Value.p), Bis: DateValue(Text(x.Value.bis))}), Table({PId: -1, Bis: Today()}))))')
    tage = 'IfError(Value(LookUp(gKonfig, Schluessel = "attest_tage").Wert), 30)'
    stand = (f'With({{a: LookUp(colAtStand, PId = ThisItem.PId)}}, If(IsBlank(a), "kein Attest", a.Bis < Today(), "abgelaufen seit " & Text(a.Bis, "dd.mm.yyyy"), '
             f'a.Bis < DateAdd(Today(), {tage}, TimeUnit.Days), "läuft ab am " & Text(a.Bis, "dd.mm.yyyy"), "gültig bis " & Text(a.Bis, "dd.mm.yyyy")))')
    setzen = ('With({r: LSV07Attest.Run("setzen", Text(ThisItem.PId), Text(atDatum.SelectedDate, "yyyy-mm-dd"))},\n'
              '  If(r.ok = "ja", RemoveIf(colAtStand, PId = ThisItem.PId); Collect(colAtStand, {PId: ThisItem.PId, Bis: atDatum.SelectedDate}); Notify("Gespeichert.", NotificationType.Success),\n'
              '    Notify(Coalesce(r.fehler, "Nicht erlaubt."), NotificationType.Error)))')
    erinnern = (f'With({{ids: Concat(Filter(colAtPers As q, With({{a: LookUp(colAtStand, PId = q.PId)}}, IsBlank(a) || a.Bis < DateAdd(Today(), {tage}, TimeUnit.Days))), Text(PId), ",")}},\n'
                '  If(IsBlank(ids), Notify("Niemand zu erinnern.", NotificationType.Information),\n'
                '    With({r: LSV07Attest.Run("erinnern", ids, "")}, If(r.ok = "ja", Notify("Erinnerungen verschickt.", NotificationType.Success), Notify(Coalesce(r.fehler, "Nicht erlaubt."), NotificationType.Error)))))')
    inhalt = [karte('atK', [
        zeile('atWahl', [
            cbx('atGruppe', 'colGruppenSicht', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', DefaultSelectedItems='FirstN(colGruppenSicht, 1)',
                Width='220', Height='36', OnChange=laden),
            knopf('atErinnern', t('Erinnerungen senden'), erinnern, art='Zweit', Width='180', Visible=darf('attest.mail', 'admin.attest.mail')),
        ], LayoutWrap='true'),
        hinweis('atH', t('Gespeichert wird nur das Ablaufdatum (kein Scan). Zugriff über den Ablauf: geprüft und protokolliert. Erinnerungen gehen an die hinterlegten Kontakte; Text unter Konfiguration (attest_betreff, attest_text).')),
        galerie('atListe', 'Sort(colAtPers, Name)', [
            lbl('atName', 'ThisItem.Name', Size='13', Color=F('Text'), X='8', Y='0', Width='Parent.TemplateWidth - 420', Height='44'),
            lbl('atStand', stand, Size='12', Color=f'With({{a: LookUp(colAtStand, PId = ThisItem.PId)}}, If(IsBlank(a) || a.Bis < Today(), {F("Rot")}, a.Bis < DateAdd(Today(), {tage}, TimeUnit.Days), {F("Gelb")}, {F("Gruen")}))',
                X='Parent.TemplateWidth - 410', Y='0', Width='170', Height='44'),
            datum('atDatum', 'LookUp(colAtStand, PId = ThisItem.PId).Bis', X='Parent.TemplateWidth - 236', Y='5', Width='150', Height='34', Format='DateTimeFormat.ShortDate', Visible=darf('attest.edit')),
            knopf('atSetzen', t('Speichern'), setzen, art='Zweit', X='Parent.TemplateWidth - 80', Y='6', Width='76', Height='32', Size='11', Visible=darf('attest.edit')),
        ], TemplateSize='44', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 44'),
    ])]
    return seite(p, t('Atteste'), inhalt, onvisible=laden)


# ── Trainer ─────────────────────────────────────────────────────────────
def trainer():
    p = 'scrTrainer'
    menue_punkt(p, 'Trainer', darf('trainer.stammdaten.read_all', 'trainer.verwaltung.create'))
    T = 'trTrainer.Selected'
    nachweis_felder = [
        ['Trainervertrag', 'Trainervertrag liegt vor', 'janein'], ['Fuehrungszeugnis', 'Führungszeugnis vom', 'datum'], ['Verhaltenskodex', 'Verhaltenskodex unterschrieben', 'janein'],
        ['Datenschutz', 'Datenschutz-Verpflichtung', 'janein'], ['Rettungsschwimmer', 'Rettungsschwimmer bis', 'datum'], ['Trainerlizenz', 'Trainerlizenz', 'janein'],
        ['Lizenznummer', 'Lizenznummer', 'text'], ['LizenzGueltig', 'Lizenz gültig bis', 'datum'], ['EMailPrivat', 'E-Mail privat', 'text'], ['Telefon', 'Telefon', 'text'],
    ]
    eingaben, werte = [], []
    for f in nachweis_felder:
        teile, w, _, _ = _eingabe('trN', f, 'gTrNw')
        eingaben += teile; werte.append(w)
    datensatz = '{' + ', '.join(f'{k}: {v}' for k, v in werte) + '}'
    nw_speichern = (f'Set(gTrNw, If(IsBlank(gTrNw), Patch(TrainerNachweise, Defaults(TrainerNachweise), {datensatz}, {{Title: {T}.Title, Person: {{Id: {T}.ID, Value: {T}.Title}}}}), Patch(TrainerNachweise, gTrNw, {datensatz})));\n'
                    f'LSV07Protokoll.Run("trainer.nachweise", "Trainer", "TrainerNachweise", Text({T}.ID), {T}.Title, ""); Notify("Gespeichert.", NotificationType.Success)')
    satz = (f'If(IsBlank(gTrBank), Notify("Der Trainer hat die App noch nicht geöffnet — erst dann gibt es seinen Datensatz.", NotificationType.Warning),\n'
            f'  With({{n: IfError(Value(trSatz.Text, "de-DE"), -1)}}, If(n < 0 || n > 200, Notify("Bitte einen Stundensatz zwischen 0 und 200 € eingeben.", NotificationType.Warning),\n'
            f'    LSV07Protokoll.Run("trainer.stundensatz", "Trainer", "TrainerBank", Text({T}.ID), {T}.Title, Text(gTrBank.Stundensatz) & " → " & Text(n));\n'
            f'    Set(gTrBank, Patch(TrainerBank, gTrBank, {{Stundensatz: n}})); Notify("Stundensatz gespeichert.", NotificationType.Success))))')
    iban = (f'If({darf("abrechnung.kasse.read")}, gTrBank.IBAN, With({{i: gTrBank.IBAN}}, If(Len(i) < 8, If(IsBlank(i), "—", "****"), Left(i, 2) & "…" & Right(i, 4))))')
    wahl = ('Set(gTrNw, LookUp(TrainerNachweise, Person.Id = trTrainer.Selected.ID)); Set(gTrBank, LookUp(TrainerBank, Person.Id = trTrainer.Selected.ID))')
    inhalt = [
        karte('trK', [
            cbx('trTrainer', 'Sort(Filter(Personen, IstTrainer = true), Title)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true',
                InputTextPlaceholder=t('Trainer wählen …'), Width='Min(Parent.Width - 32, 400)', Height='36', OnChange=wahl),
            hinweis('trInfo', f'"Mannschaften: " & Coalesce(Concat(Filter(colGruppen, ID in Filter(colPG, PId = {T}.ID && Rolle = "Trainer").GId), Title, ", "), "—") & " · Konto: " & Coalesce({T}.Konto.Email, "keins")',
                    Visible=f'!IsBlank({T})'),
            hinweis('trNeuH', t('Neue Trainer: unter „Personen“ anlegen, „Trainer“ einschalten, Microsoft-Konto eintragen und der Mannschaft als Trainer zuordnen.')),
        ]),
        karte('trNwK', [ueberschrift('trNwT', t('Nachweise (vertraulich)'))] + eingaben + [knopf('trNwOk', t('Speichern'), nw_speichern, Width='120', Visible=darf('trainer.stammdaten.update_all'))],
              Visible=f'!IsBlank({T}) && gIstVorstand'),
        karte('trBankK', [
            ueberschrift('trBankT', t('Abrechnungsdaten')),
            lbl('trBankIban', f'"IBAN: " & {iban} & " · " & Coalesce(gTrBank.Strasse, "") & " " & Coalesce(gTrBank.PLZ, "") & " " & Coalesce(gTrBank.Ort, "")', Size='12', Color=F('Text'), Height='24', Width='Parent.Width - 32'),
            zeile('trSatzZ', [lbl('trSatzL', t('Stundensatz €'), Size='12', Color=F('TextGrau'), Width='100', Height='36'),
                              txt('trSatz', 'If(IsBlank(gTrBank.Stundensatz), "", Text(gTrBank.Stundensatz, "0.00", "de-DE"))', Width='90', Height='36'),
                              knopf('trSatzOk', t('Speichern'), satz, art='Zweit', Width='110')], Visible=darf('trainer.stammdaten.update_all')),
        ], Visible=f'!IsBlank({T}) && gIstVorstand'),
    ]
    return seite(p, t('Trainer'), inhalt, onvisible='Set(gTrNw, Blank()); Set(gTrBank, Blank())')


# ── Rechte ──────────────────────────────────────────────────────────────
def rechte():
    p = 'scrRechte'
    menue_punkt(p, 'Rechte', darf('admin.permissions.read', 'admin.permissions.update'))
    K = 'rcKonto.Selected'
    darf_aendern = f'({darf("admin.permissions.update")} && !IsBlank({K}) && Lower({K}.Mail) <> Lower(User().Email))'
    laden = f'ClearCollect(colRc, ForAll(Filter(Rechte, Konto.Email = {K}.Mail), {{RId: ID, Recht: Title}}))'
    an = (f'Collect(colRc, With({{e: Patch(Rechte, Defaults(Rechte), {{Title: ThisItem.Recht, Konto: {konto(K + ".Mail")}, GewaehrtVon: {konto("User().Email")}}})}}, {{RId: e.ID, Recht: e.Title}}));\n'
          f'LSV07Protokoll.Run("rechte.geben", "Rechte", "Rechte", {K}.Mail, {K}.DisplayName, ThisItem.Recht)')
    aus = (f'Remove(Rechte, LookUp(Rechte, ID = LookUp(colRc, Recht = ThisItem.Recht).RId)); RemoveIf(colRc, Recht = ThisItem.Recht);\n'
           f'LSV07Protokoll.Run("rechte.nehmen", "Rechte", "Rechte", {K}.Mail, {K}.DisplayName, ThisItem.Recht)')
    geschuetzt = '[' + ', '.join(t(r) for r in GESCHUETZT) + ']'
    vorlage = (f'With({{neu: Split(rcVorlage.Selected.Rechte, ",")}},\n'
               f'  If(rcVorlage.Selected.Name = "Admin (volle Rechte)" && !gIstVorstand, Notify("Diese Vorlage vergibt nur der Vorstand.", NotificationType.Warning),\n'
               f'    ClearCollect(colRcWeg, Filter(colRc, !(Recht in neu.Value) && !(Recht in {geschuetzt})));\n'
               '    ForAll(colRcWeg As w, Remove(Rechte, LookUp(Rechte, ID = w.RId)));\n'
               f'    ForAll(Filter(neu, !IsBlank(Value) && !(Value in colRc.Recht)) As r, Patch(Rechte, Defaults(Rechte), {{Title: r.Value, Konto: {konto(K + ".Mail")}, GewaehrtVon: {konto("User().Email")}}}));\n'
               f'    LSV07Protokoll.Run("rechte.vorlage", "Rechte", "Rechte", {K}.Mail, {K}.DisplayName, rcVorlage.Selected.Name);\n'
               f'    {laden}; Notify("Vorlage angewendet.", NotificationType.Success)))')
    vorlagen = 'Sort(colRcVorl, Name)'
    inhalt = [
        karte('rcK', [
            cbx('rcKonto', 'Office365Users.SearchUser({searchTerm: rcKonto.SearchText, top: 15})', DisplayFields='["DisplayName", "Mail"]', SearchFields='["DisplayName", "Mail"]', SelectMultiple='false',
                IsSearchable='true', InputTextPlaceholder=t('Konto suchen …'), Width='Min(Parent.Width - 32, 420)', Height='36', OnChange=laden),
            hinweis('rcH', t('Änderungen gelten beim nächsten Start der App des Kontos. Eigene Rechte kann man nicht ändern. Wer andere Abrechnungen, Tickets oder vertrauliche Listen sehen soll, muss zusätzlich in der SharePoint-Gruppe „LSV07 Vorstand“ sein.')),
            zeile('rcVorlZ', [cbx('rcVorlage', vorlagen, DisplayFields='["Name"]', SearchFields='["Name"]', SelectMultiple='false', IsSearchable='false', InputTextPlaceholder=t('Vorlage …'), Width='260', Height='36'),
                              knopf('rcVorlOk', t('Vorlage anwenden (ersetzt)'), vorlage, art='Zweit', Width='220')], LayoutWrap='true', Visible=darf_aendern),
            zeile('rcFilter', [dd('rcBereich', 'Distinct(' + KATALOG + ', Bereich)', Width='200', Height='36'),
                               lbl('rcAnzahl', '"Rechte: " & CountRows(colRc)', Size='12', Color=F('TextGrau'), Width='120', Height='36')]),
            galerie('rcListe', f'Filter({KATALOG}, Bereich = rcBereich.Selected.Value)', [
                lbl('rcGruppe', 'ThisItem.Gruppe', Size='11', Color=F('TextGrau'), X='8', Y='2', Width='Parent.TemplateWidth - 90', Height='18'),
                lbl('rcText', 'ThisItem.Text', Size='13', Color=F('Text'), X='8', Y='20', Width='Parent.TemplateWidth - 90', Height='24'),
                tog('rcTog', 'ThisItem.Recht in colRc.Recht', X='Parent.TemplateWidth - 76', Y='8', Width='64', Height='30', DisplayMode=f'If({darf_aendern}, DisplayMode.Edit, DisplayMode.Disabled)',
                    OnCheck=f'If(!(ThisItem.Recht in colRc.Recht), {an})', OnUncheck=f'If(ThisItem.Recht in colRc.Recht, {aus})'),
                rect('rcLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
            ], TemplateSize='48', TemplatePadding='0', Width='Parent.Width - 32', Height='Max(CountRows(Self.AllItems), 1) * 48', Visible=f'!IsBlank({K})'),
        ]),
    ]
    return seite(p, t('Rechte'), inhalt, onvisible=f'Clear(colRc); ClearCollect(colRcVorl, {VORLAGEN_FEST}, ForAll(RechteVorlagen, {{Name: Title, Rechte: RechteJSON}}))')


def rechte_vorlagen():
    from crud import crud
    b, _ = crud('scrRechteVorlagen', 'Rechte-Vorlagen', 'RechteVorlagen', [
        ['Title', 'Name', 'text', {'pflicht': True}],
        ['Beschreibung', 'Beschreibung', 'note'],
        ['RechteJSON', 'Rechte (mit Komma getrennt, z. B. schwimmen.anw.read,schwimmen.anw.create)', 'note'],
    ], schreiben=darf('admin.permissions.update'), protokoll_bereich='Rechte', zeile2='Left(ThisItem.Beschreibung, 80)')
    menue_punkt(b.name, 'Rechte-Vorlagen', darf('admin.permissions.update'))
    return b


# ── Protokoll ───────────────────────────────────────────────────────────
def protokoll():
    p = 'scrProtokoll'
    menue_punkt(p, 'Protokoll', darf('admin.log.read'))
    items = ('Sort(Filter(Filter(Protokoll, Zeitpunkt >= plVon.SelectedDate && Zeitpunkt < DateAdd(plBis.SelectedDate, 1, TimeUnit.Days) && (plBereich.Selected.Value = "alle" || Bereich = plBereich.Selected.Value)) As q,\n'
             '  IsBlank(plSuche.Text) || plSuche.Text in q.Title || plSuche.Text in q.KontoName || plSuche.Text in q.ZielName || plSuche.Text in q.Details), Zeitpunkt, SortOrder.Descending)')
    inhalt = [karte('plK', [
        zeile('plFilter', [
            datum('plVon', 'DateAdd(Today(), -7, TimeUnit.Days)', Width='150', Height='36', Format='DateTimeFormat.ShortDate'),
            datum('plBis', 'Today()', Width='150', Height='36', Format='DateTimeFormat.ShortDate'),
            dd('plBereich', '["alle", "Personen", "Anwesenheit", "Training", "Schwimmen", "Springer", "Abrechnung", "Trainer", "Tickets", "Rechte", "Verein", "Akte", "Anmeldung"]', Default='"alle"', Width='150', Height='36'),
            txt('plSuche', '""', HintText=t('Suchen …'), Width='200', Height='36'),
        ], LayoutWrap='true'),
        galerie('plListe', items, [
            lbl('plZ1', 'Text(ThisItem.Zeitpunkt, "dd.mm.yyyy hh:mm") & " · " & ThisItem.KontoName & " · " & ThisItem.Title & If(ThisItem.Erfolg, "", " (abgelehnt)")', Size='13', Color=F('Text'), X='8', Y='2', Width='Parent.TemplateWidth - 16', Height='22'),
            lbl('plZ2', 'ThisItem.Bereich & " · " & ThisItem.ZielTyp & " " & ThisItem.ZielID & " · " & ThisItem.ZielName & If(IsBlank(ThisItem.Details), "", " · " & ThisItem.Details)', Size='11', Color=F('TextGrau'),
                X='8', Y='24', Width='Parent.TemplateWidth - 16', Height='20'),
            rect('plLinie', Fill=F('Linie'), Height='1', Width='Parent.TemplateWidth', Y='Parent.TemplateHeight - 1'),
        ], TemplateSize='48', TemplatePadding='0', Width='Parent.Width - 32', Height='Min(Max(CountRows(Self.AllItems), 1), 20) * 48'),
        hinweis('plH', t('Das Protokoll schreibt nur der Ablauf — es lässt sich in der App weder ändern noch löschen.')),
    ])]
    return seite(p, t('Protokoll'), inhalt)


# ── Profil, Einstellungen, Datenschutz ──────────────────────────────────
def profil():
    p = 'scrProfil'
    menue_punkt(p, 'Mein Profil')
    speichern = ('With({g: prStd.Selected}, With({d: {Standardgruppe: If(IsBlank(g), Blank(), {Id: g.ID, Value: g.Title})}},\n'
                 '  Set(gEinst, If(IsBlank(gEinst), Patch(Einstellungen, Defaults(Einstellungen), d, {Title: User().FullName, Weitere: ""}), Patch(Einstellungen, gEinst, d)))));\n'
                 'Notify("Gespeichert.", NotificationType.Success)')
    meine = ('"Person: " & Coalesce(gIch.Title, "keine Zuordnung") & Char(10) & "Geburtsdatum: " & If(IsBlank(gIch.Geburtsdatum), "—", Text(gIch.Geburtsdatum, "dd.mm.yyyy")) & Char(10) & '
             '"Mannschaften: " & Coalesce(Concat(Filter(colGruppen, ID in Filter(colPG, PId = gIch.ID).GId), Title, ", "), "—") & Char(10) & '
             '"Rechte: " & CountRows(colRechte) & If(gIstVorstand, " (Vorstand)", "") & Char(10) & '
             '"Abrechnungen: " & CountRows(Filter(Abrechnungen, Person.Id = gIch.ID)) & Char(10) & "Bankdaten hinterlegt: " & If(IsBlank(LookUp(TrainerBank, Person.Id = gIch.ID).IBAN), "nein", "ja")')
    inhalt = [
        karte('prK', [
            ueberschrift('prT', 'User().FullName'),
            hinweis('prMail', 'User().Email'),
            lbl('prStdL', t('Standard-Mannschaft (wird in Anwesenheit und Mannschaftsbuch vorgewählt)'), Size='12', Color=F('TextGrau'), Height='22', Width='Parent.Width - 32'),
            cbx('prStd', 'colGruppenSicht', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='false', DefaultSelectedItems='Filter(colGruppenSicht, ID = gEinst.Standardgruppe.Id)',
                Width='Min(Parent.Width - 32, 320)', Height='36'),
            knopf('prOk', t('Speichern'), speichern, Width='120'),
        ]),
        karte('prDsK', [
            ueberschrift('prDsT', t('Was über mich gespeichert ist')),
            lbl('prDs', meine, Size='12', Color=F('Text'), AutoHeight='true', Width='Parent.Width - 32'),
            hinweis('prDsH', t('Fragen zu Ihren Daten oder Berichtigung: bitte ein Ticket an die Verwaltung. Das Microsoft-Profilbild wird von Microsoft 365 verwaltet.')),
        ]),
    ]
    return seite(p, t('Mein Profil'), inhalt)


def datenschutz():
    """Auskunft für eine Person (Vorstand): alles Gespeicherte als Text zum Weitergeben."""
    p = 'scrDatenschutz'
    menue_punkt(p, 'Datenschutz', 'gIstVorstand')
    P = 'dsPerson.Selected'
    auskunft = (f'With({{q: {P}}}, Set(gDsText,\n'
                '  "Auskunft LSV07 — Stand " & Text(Now(), "dd.mm.yyyy hh:mm") & Char(10) & Char(10) &\n'
                '  "Stammdaten: " & q.Vorname & " " & q.Nachname & ", geboren " & Text(q.Geburtsdatum, "dd.mm.yyyy") & ", DSV-ID " & q.DSVID & ", Mitgliedsnummer " & q.Mitgliedsnummer & ", Notizen: " & q.Notizen & Char(10) &\n'
                '  "Mannschaften: " & Concat(Filter(PersonGruppe, Person.Id = q.ID), Gruppe.Value & " (" & Rolle.Value & ")", ", ") & Char(10) &\n'
                '  "Kontakte: " & Concat(Filter(Kontakte, Person.Id = q.ID), Title & " " & Telefon & " " & EMail, "; ") & Char(10) &\n'
                '  "Attest gültig bis: " & Coalesce(Text(LookUp(Atteste, Person.Id = q.ID).GueltigBis, "dd.mm.yyyy"), "—") & Char(10) &\n'
                '  "Anwesenheitseinträge: " & CountRows(Filter(AnwesenheitEintrag, Person.Id = q.ID)) & Char(10) &\n'
                '  "Bestzeiten: " & Concat(Filter(Bestzeiten, Person.Id = q.ID), Strecke & " " & Zeit, ", ") & Char(10) &\n'
                '  "Wettkampfmeldungen: " & CountRows(Filter(MeldungStarts, Person.Id = q.ID)) & Char(10) &\n'
                '  "Abzeichen: " & Concat(Filter(AbzeichenVergabe, Person.Id = q.ID), Abzeichen.Value & " (" & Text(VergebenAm, "dd.mm.yyyy") & ")", ", ") & Char(10) &\n'
                '  "Dokumente: " & CountRows(Filter(SchwimmerDokumente, Person.Id = q.ID)) & Char(10) &\n'
                '  "Mannschaftsbuch-Vermerke: " & CountRows(Filter(MBEintrag, Person.Id = q.ID))));\n'
                f'LSV07Protokoll.Run("datenschutz.auskunft", "Personen", "Personen", Text({P}.ID), {P}.Title, "")')
    inhalt = [karte('dsK', [
        ueberschrift('dsT', t('Datenschutz-Auskunft')),
        cbx('dsPerson', 'Sort(Personen, Title)', DisplayFields='["Title"]', SearchFields='["Title"]', SelectMultiple='false', IsSearchable='true', InputTextPlaceholder=t('Person …'), Width='Min(Parent.Width - 32, 400)', Height='36'),
        zeile('dsKn', [knopf('dsLos', t('Auskunft zusammenstellen'), auskunft, Width='210'),
                       knopf('dsKopie', t('Kopieren'), 'Copy(gDsText); Notify("Kopiert.", NotificationType.Success)', art='Zweit', Width='110', Visible='!IsBlank(gDsText)')]),
        lbl('dsText', 'gDsText', Size='12', Color=F('Text'), AutoHeight='true', Width='Parent.Width - 32'),
        hinweis('dsH', t('Löschen: Person unter „Personen“ löschen (geht nur ohne Verlauf) oder zusammenführen/inaktiv setzen. Löschfristen und Aufbewahrung: siehe Anleitung.')),
    ])]
    return seite(p, t('Datenschutz'), inhalt, onvisible='Set(gDsText, "")')


def bauen():
    return [tickets(), ticket(), atteste(), trainer(), rechte(), rechte_vorlagen(), protokoll(), profil(), datenschutz()]
