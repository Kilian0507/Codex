"""
Aussehen und Hülle: Farben, Schriftgrößen, Kopfleiste mit Menü, Seitenrahmen.

Jeder Bildschirm hat dieselbe Hülle: Kopfleiste (Menü, Titel, Rückweg),
darunter der Inhalt in einem Container, der sich der Breite anpasst
(Telefon bis Tablet/PC). Das Menü zeigt nur Bereiche, für die das Konto
ein Recht hat — wie im internen Bereich.
"""
from pa import C, lbl, btn, icon, rect, box, flaeche, galerie, t

# Farben (App.Formulas: Farbe.X)
FARBEN = {
    'Primaer': 'RGBA(14, 94, 170, 1)', 'PrimaerHell': 'RGBA(224, 237, 250, 1)',
    'Grund': 'RGBA(244, 246, 249, 1)', 'Karte': 'RGBA(255, 255, 255, 1)',
    'Text': 'RGBA(30, 33, 38, 1)', 'TextGrau': 'RGBA(96, 104, 114, 1)', 'Linie': 'RGBA(222, 226, 232, 1)',
    'Gruen': 'RGBA(16, 124, 65, 1)', 'GruenHell': 'RGBA(223, 246, 233, 1)',
    'Rot': 'RGBA(196, 43, 28, 1)', 'RotHell': 'RGBA(253, 231, 228, 1)',
    'Gelb': 'RGBA(158, 106, 0, 1)', 'GelbHell': 'RGBA(255, 244, 206, 1)',
    'Weiss': 'RGBA(255, 255, 255, 1)', 'Transparent': 'RGBA(0, 0, 0, 0)',
}

def F(name):
    return 'Farbe.' + name

# Menü: (Bildschirm, Text, Bedingung) — Bedingung in Power Fx
MENUE = []


def darf(*rechte):
    """Power Fx: Hat das Konto eines der Rechte (oder ist Vorstand)?"""
    teile = ' || '.join(f'!IsBlank(LookUp(colRechte, Recht = {t(r)}))' for r in rechte)
    return f'(gIstVorstand || {teile})' if rechte else 'gIstVorstand'


def darf_sp(sparte, aktion):
    """Power Fx: Recht je Sparte, z. B. darf_sp('g.Sparte.Value', 'anw.create') → schwimmen./triathlon./fitness.anw.create."""
    return (f'Switch({sparte}, "Schwimmen", {darf("schwimmen." + aktion)}, "Triathlon", {darf("triathlon." + aktion)}, '
            f'"Fitness", {darf("fitness." + aktion)}, gIstVorstand)')


def mail(an, betreff, text, schalter=None):
    """Mail aus dem Postfach des Nutzers (Outlook-Verbindung). text = Power-Fx-Text, Zeilen mit Char(10).
    schalter = Schlüssel in der Konfiguration; Wert "0" schaltet die Mail ab."""
    bed = f'!IsBlank({an})' + (f' && LookUp(gKonfig, Schluessel = {t(schalter)}).Wert <> "0"' if schalter else '')
    return (f'If({bed}, IfError(Office365Outlook.SendEmailV2({an}, {betreff}, Substitute(EncodeHTML({text}), Char(10), "<br>")), '
            f'Notify("Mail konnte nicht gesendet werden.", NotificationType.Warning)))')


def trainer_mails(gruppe_id):
    """Power Fx: E-Mail-Adressen der Trainer einer Gruppe, mit ; getrennt."""
    return f'Concat(Filter(colPG, GId = {gruppe_id} && Rolle = "Trainer") As m, LookUp(Personen, ID = m.PId).Konto.Email & ";")'


def hochladen(p, ziel, verweis, typ, nach='true', sichtbar='true'):
    """Datei wählen und über den Ablauf LSV07DateiHochladen in eine Bibliothek legen (Ablauf prüft das Recht).
    ziel = Name der Bibliothek, verweis = Power-Fx-Ausdruck der ID (Zahl), typ = Power-Fx-Text."""
    from pa import medien
    los = (f'If(IsBlank({p}Datei.Media), Notify("Bitte zuerst eine Datei wählen.", NotificationType.Warning),\n'
           f'  With({{r: LSV07DateiHochladen.Run({t(ziel)}, Text({verweis}), {typ}, {{contentBytes: {p}Datei.Media, name: {p}Datei.FileName}})}},\n'
           f'    If(r.ok = "ja", Notify("Hochgeladen.", NotificationType.Success); Reset({p}Datei); {nach}, Notify(Coalesce(r.fehler, "Hochladen fehlgeschlagen."), NotificationType.Error))))')
    return zeile(p + 'Hoch', [
        medien(p + 'Datei', Text=t('Datei wählen …'), Width='200', Height='36', Size='12'),
        lbl(p + 'DateiName', f'Coalesce({p}Datei.FileName, "")', Size='12', Color=F('TextGrau'), Width='200', Height='36'),
        knopf(p + 'Hochladen', t('Hochladen'), los, Width='120'),
    ], Visible=sichtbar, LayoutWrap='true')


WOCHENTAGE = 'Table({W: 1, T: "Montag"}, {W: 2, T: "Dienstag"}, {W: 3, T: "Mittwoch"}, {W: 4, T: "Donnerstag"}, {W: 5, T: "Freitag"}, {W: 6, T: "Samstag"}, {W: 7, T: "Sonntag"})'


def kopf(p, titel, zurueck=None):
    """Kopfleiste. p = Kürzel des Bildschirms (eindeutige Namen)."""
    kinder = [
        icon(p + 'Menue', 'HamburgerMenu', Color=F('Weiss'), Width='48', Height='48', PaddingLeft='12', PaddingRight='12', PaddingTop='12', PaddingBottom='12',
             OnSelect='Set(gMenue, !gMenue)', Tooltip=t('Menü'), AccessibleLabel=t('Menü')),
    ]
    if zurueck:
        kinder.append(icon(p + 'Zurueck', 'ChevronLeft', Color=F('Weiss'), Width='40', Height='48', PaddingTop='12', PaddingBottom='12', OnSelect=zurueck, Tooltip=t('Zurück'), AccessibleLabel=t('Zurück')))
    kinder += [
        lbl(p + 'Titel', titel, Color=F('Weiss'), Size='17', FontWeight='FontWeight.Semibold', FillPortions='1', Height='48', LayoutMinWidth='80'),
        icon(p + 'Glocke', 'Bell', Color=F('Weiss'), Width='44', Height='48', PaddingTop='12', PaddingBottom='12', OnSelect='Navigate(scrBenachrichtigungen, ScreenTransition.None)', Tooltip=t('Benachrichtigungen'), AccessibleLabel=t('Benachrichtigungen')),
        lbl(p + 'GlockeZahl', 'If(gUngelesen > 0, Text(gUngelesen), "")', Color=F('Weiss'), Fill=F('Rot'), Size='10', Align='Align.Center', Width='18', Height='18', Visible='gUngelesen > 0', RadiusTopLeft='9', RadiusTopRight='9', RadiusBottomLeft='9', RadiusBottomRight='9'),
        lbl(p + 'Wer', 'Coalesce(gIch.Vorname, User().FullName)', Color=F('Weiss'), Size='12', Align='Align.Right', Width='160', Height='48', PaddingRight='14', Visible='App.Width > 600'),
    ]
    return box(p + 'Kopf', kinder, 'Horizontal', Fill=F('Primaer'), Height='56', LayoutAlignItems='LayoutAlignItems.Center', PaddingLeft='4', LayoutMinHeight='56', FillPortions='0')


class Spaet:
    """Formel, die erst beim Schreiben feststeht (Menü kennt erst dann alle Bildschirme)."""
    def __init__(self, f):
        self.f = f
    def __str__(self):
        return self.f()


def menue_items():
    eintraege = ', '.join(f'{{Text: {t(text)}, Bildschirm: {scr}, Sichtbar: {bed}}}' for scr, text, bed in MENUE)
    return f'Filter(Table({eintraege}), Sichtbar)'


def menue_punkt(scr, text, bed='true'):
    MENUE.append((scr, text, bed))


def menue(p):
    """Seitliches Menü als Überlagerung (sichtbar, wenn gMenue)."""
    return flaeche(p + 'MenueFlaeche', [
        rect(p + 'MenueSchatten', Fill='RGBA(0, 0, 0, 0.35)', Width='Parent.Width', Height='Parent.Height', OnSelect='Set(gMenue, false)'),
        galerie(p + 'MenueListe', Spaet(menue_items), [
            lbl(p + 'MenuePunkt', 'ThisItem.Text', Width='Parent.TemplateWidth', Height='Parent.TemplateHeight', PaddingLeft='20', Size='15',
                Color=f'If(ThisItem.Bildschirm = App.ActiveScreen, {F("Primaer")}, {F("Text")})',
                FontWeight=f'If(ThisItem.Bildschirm = App.ActiveScreen, FontWeight.Semibold, FontWeight.Normal)',
                Fill=f'If(ThisItem.Bildschirm = App.ActiveScreen, {F("PrimaerHell")}, {F("Karte")})',
                OnSelect='Set(gMenue, false); Navigate(ThisItem.Bildschirm, ScreenTransition.None)'),
        ], X='0', Y='56', Width='Min(300, Parent.Width - 40)', Height='Parent.Height - 56', TemplateSize='48', TemplatePadding='0', Fill=F('Karte')),
    ], Width='Parent.Width', Height='Parent.Height', Visible='gMenue', X='0', Y='0')


def seite(p, titel, inhalt, zurueck=None, onvisible=None, extra=None):
    """Ganze Seite: Kopf + scrollbarer Inhalt + Menü-Überlagerung."""
    from pa import Bildschirm
    rahmen = box(p + 'Rahmen', [kopf(p, titel, zurueck),
                                box(p + 'Inhalt', inhalt, 'Vertical', FillPortions='1', LayoutOverflowY='LayoutOverflow.Scroll',
                                    PaddingLeft='Max(12, (Parent.Width - 1100) / 2)', PaddingRight='Max(12, (Parent.Width - 1100) / 2)', PaddingTop='12', PaddingBottom='24',
                                    LayoutGap='12', Fill=F('Grund'))],
                 'Vertical', Width='Parent.Width', Height='Parent.Height', X='0', Y='0', Fill=F('Grund'))
    props = {'Fill': F('Grund')}
    if onvisible:
        props['OnVisible'] = onvisible
    return Bildschirm(p, props, [rahmen] + (extra or []) + [menue(p)])


def _hoehe_vertikal(kinder, oben, unten, abstand):
    teile = ' + '.join(f'If({k.name}.Visible, {k.name}.Height + {abstand}, 0)' for k in kinder)
    return f'{oben} + {unten} + {teile} - {abstand}' if kinder else f'{oben} + {unten}'


def _hoehe_horizontal(kinder, oben, unten):
    teile = ', '.join(f'If({k.name}.Visible, {k.name}.Height, 0)' for k in kinder)
    return f'{oben} + {unten} + Max({teile})' if len(kinder) > 1 else (f'{oben} + {unten} + {kinder[0].name}.Height' if kinder else f'{oben} + {unten}')


def karte(name, kinder, **p):
    """Weiße Karte mit Innenabstand (vertikal); Höhe aus den sichtbaren Kindern."""
    q = dict(Fill=F('Karte'), PaddingLeft='16', PaddingRight='16', PaddingTop='14', PaddingBottom='14', LayoutGap='8',
             BorderColor=F('Linie'), BorderThickness='1', RadiusTopLeft='8', RadiusTopRight='8', RadiusBottomLeft='8', RadiusBottomRight='8',
             FillPortions='0', LayoutMinHeight='40')
    q.update(p)
    q.setdefault('Height', _hoehe_vertikal(kinder, 14, 14, 8))
    return box(name, kinder, 'Vertical', **q)


def spalte(name, kinder, **p):
    """Vertikale Gruppe ohne Rahmen; Höhe aus den Kindern."""
    q = dict(LayoutGap='6', FillPortions='0', LayoutMinHeight='20')
    q.update(p)
    q.setdefault('Height', _hoehe_vertikal(kinder, 0, 0, int(q['LayoutGap'])))
    return box(name, kinder, 'Vertical', **q)


def zeile(name, kinder, **p):
    """Horizontale Reihe; Höhe = höchstes sichtbares Kind."""
    q = dict(LayoutGap='8', FillPortions='0', LayoutMinHeight='32', LayoutAlignItems='LayoutAlignItems.Center')
    q.update(p)
    q.setdefault('Height', _hoehe_horizontal(kinder, 0, 0))
    return box(name, kinder, 'Horizontal', **q)


def ueberschrift(name, text, **p):
    return lbl(name, text, Size='16', FontWeight='FontWeight.Semibold', Color=F('Text'), AutoHeight='true', **p)


def hinweis(name, text, art='Grau', **p):
    farben = {'Grau': (F('TextGrau'), F('Transparent')), 'Rot': (F('Rot'), F('RotHell')), 'Gruen': (F('Gruen'), F('GruenHell')), 'Gelb': (F('Gelb'), F('GelbHell'))}
    c, f = farben[art]
    return lbl(name, text, Color=c, Fill=f, Size='13', AutoHeight='true', PaddingLeft='8' if art != 'Grau' else '0', PaddingTop='4', PaddingBottom='4', **p)


def knopf(name, text, onselect, art='Primaer', **p):
    farben = {'Primaer': (F('Primaer'), F('Weiss')), 'Zweit': (F('Karte'), F('Primaer')), 'Rot': (F('Rot'), F('Weiss')), 'Gruen': (F('Gruen'), F('Weiss'))}
    fill, col = farben[art]
    q = dict(Fill=fill, Color=col, BorderColor=F('Primaer') if art == 'Zweit' else fill, BorderThickness='1', Height='36', Size='13',
             RadiusTopLeft='6', RadiusTopRight='6', RadiusBottomLeft='6', RadiusBottomRight='6', HoverFill=f'ColorFade({fill}, -10%)', PaddingLeft='12', PaddingRight='12')
    q.update(p)
    return btn(name, text, onselect, **q)
