"""Bekannte Namen und Funktionen für die Formelprüfung (werkzeug/fxpruef)."""

FUNKTIONEN = '''Abs Acceleration Acos Acot AddColumns And App Asin Assert Atan Atan2 Average Back Blank Boolean Calendar Char Choices Clear ClearCollect
ClearData Clock Coalesce Collect Color ColorFade ColorValue Column ColumnNames Concat Concatenate Confirm Copy Cos Cot Count CountA CountIf CountRows
DataSourceInfo Date DateAdd DateDiff DateTime DateTimeValue DateValue Day Dec2Hex Defaults Degrees Disable Distinct Download DropColumns EDate EOMonth
Enable EncodeHTML EncodeUrl EndsWith Error Errors Exit Exp Filter Find First FirstN ForAll GroupBy GUID HashTags Hex2Dec Hour If IfError Index Int IsBlank
IsBlankOrError IsEmpty IsError IsMatch IsNumeric ISOWeekNum IsToday IsType JSON Language Last LastN Launch Left Len Ln LoadData Location Log LookUp Lower
Match MatchAll Max Mid Min Minute Mod Month Navigate Not Notify Now Or Param Parent ParseJSON Patch PDF Pi PlainText Power Print Proper Radians Rand
RandBetween ReadNFC RecordInfo Refresh Relate Remove RemoveIf RenameColumns Replace RequestHide Reset Revert RGBA Right Round RoundDown RoundUp SaveData
Search Second Select Sequence Set SetFocus SetProperty ShowColumns Shuffle Sin Sort SortByColumns Split Sqrt StartsWith StdevP Substitute SubmitForm Sum
Switch Table Tan Text Time TimeValue TimeZoneOffset Today Trace Trim TrimEnds Trunc Unrelate Update UpdateContext UpdateIf Upper User Validate Value VarP
Weekday WeekNum With Year Ungroup Summarize UTCNow UTCToday Abs DateTimeFormat Boolean Float Decimal AsType IsUTCToday
Office365Users.SearchUser Office365Users.UserProfileV2 Office365Users.MyProfileV2
OneDriveForBusiness.CreateFile OneDriveForBusiness.ConvertFile OneDriveForBusiness.DeleteFile OneDriveForBusiness.GetFileContent
Office365Outlook.SendEmailV2
LSV07MeineRechte.Run LSV07Protokoll.Run LSV07Kontakte.Run LSV07Attest.Run LSV07DateiHochladen.Run'''.split()

STICHWORTE = '''ThisItem ThisRecord Self Parent App true false Host User FirstError AllErrors FullMatch StartMatch SubMatches'''.split()

# Aufzählungen mit den verwendeten Mitgliedern (Mitglieder werden als „.Name“ geprüft)
AUFZAEHLUNGEN = {
    'Color': 'White Black Transparent Red Green Gray LightGray'.split(),
    'Icon': '''HamburgerMenu ChevronLeft ChevronRight ChevronDown ChevronUp Bell Add Edit Trash Save Cancel Check Search Download Upload Filter Sort
Person People Calendar CalendarBlank Clock Home Settings Lock Unlock Warning Information Help Mail Phone Print Reload Undo Redo Copy
Document DocumentPDF Waypoint Trophy Medical Money Note Notebook ListWatchlistRemind BulletedList Menu More Back Next Cancel CheckBadge Star
Hide View Link Share Send Leave Up Down Export Import'''.split(),
    'DisplayMode': 'Edit Disabled View'.split(),
    'FontWeight': 'Normal Semibold Bold Lighter'.split(),
    'Align': 'Left Center Right Justify'.split(),
    'VerticalAlign': 'Top Middle Bottom'.split(),
    'LayoutDirection': 'Vertical Horizontal'.split(),
    'LayoutAlignItems': 'Start Center End Stretch'.split(),
    'LayoutJustifyContent': 'Start Center End SpaceBetween'.split(),
    'LayoutOverflow': 'Hide Scroll'.split(),
    'ScreenTransition': 'None Fade Cover UnCover'.split(),
    'NotificationType': 'Success Warning Error Information'.split(),
    'TextMode': 'SingleLine MultiLine Password'.split(),
    'TextFormat': 'Text Number'.split(),
    'SortOrder': 'Ascending Descending'.split(),
    'DateTimeFormat': 'ShortDate LongDate ShortDateTime ShortTime'.split(),
    'DateTimeZone': 'UTC Local'.split(),
    'TimeUnit': 'Days Months Years Hours Minutes Seconds Quarters Weeks'.split(),
    'StartOfWeek': 'Monday Sunday MondayZero'.split(),
    'BorderStyle': 'Solid Dashed None'.split(),
    'Font': 'Segoe UI'.split(),
    'Overflow': 'Hidden Scroll'.split(),
    'ImagePosition': 'Fit Fill'.split(),
    'DirectionalLayout': [],
    'ErrorKind': 'Validation Conflict NotFound'.split(),
    'PDFPaperSize': 'A4'.split(),
    'Match': 'Email Digit Letter Any'.split(),
    'JSONFormat': 'Compact IndentFour IncludeBinaryData IgnoreBinaryData'.split(),
    'Theme': [], 'PowerAppsTheme': [],
}

# Abläufe (Power Automate), die die App aufruft: Eingaben (alle Text) und Antwortfelder (alle Text).
# Dieselbe Liste dient beim Erzeugen der Ablauf-Pakete.
FLUESSE = {
    'LSV07MeineRechte': {'ein': [], 'aus': ['vorstand', 'rechte']},
    'LSV07Protokoll': {'ein': ['aktion', 'bereich', 'zieltyp', 'zielid', 'zielname', 'details'], 'aus': ['ok']},
    'LSV07Attest': {'ein': ['aktion', 'personid', 'datum'], 'aus': ['ok', 'fehler', 'gueltigbis', 'liste']},
    'LSV07Kontakte': {'ein': ['personid'], 'aus': ['ok', 'fehler', 'kontakte']},   # personid: eine ID oder Liste „1,2,3“; kontakte: JSON [{p, name, telefon, email}]
    'LSV07DateiHochladen': {'ein': ['ziel', 'verweis', 'typ'], 'datei': True, 'aus': ['ok', 'fehler', 'id']},
}
