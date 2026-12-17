; LSV07 Kasse — Windows-Installer (ohne Admin-Rechte, nur für den aktuellen Benutzer)
; Bauen: siehe bauen.sh (makensis unter Linux, aus dist/win-unpacked)
Unicode true
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define NAME "LSV07 Kasse"
!define EXE "lsv07-kasse.exe"
!define KLASSE "LSV07Kasse.Export"
!define KLASSE2 "LSV07Kasse.Sicherung"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\LSV07Kasse"

Name "${NAME}"
OutFile "..\dist\LSV07-Kasse-Setup-${VERSION}.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
InstallDirRegKey HKCU "${UNINST}" "InstallLocation"
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1031 "ProductName" "${NAME}"
VIAddVersionKey /LANG=1031 "FileDescription" "${NAME} Installation"
VIAddVersionKey /LANG=1031 "CompanyName" "LSV07"
VIAddVersionKey /LANG=1031 "LegalCopyright" "LSV07"
VIAddVersionKey /LANG=1031 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1031 "ProductVersion" "${VERSION}"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "Die Kassen-App des LSV07: Abrechnungen bezahlen (QR-Code), Belege abheften, Archiv nach Jahren.$\r$\n$\r$\nDie App arbeitet ohne Internet. Alle Daten bleiben verschlüsselt auf diesem Computer.$\r$\n$\r$\nFür die Installation sind keine Administratorrechte nötig."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "LSV07 Kasse jetzt starten"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

Section "Installieren"
  ; Laufende App sauber beenden (sie speichert nach jedem Schritt)
  nsExec::Exec 'taskkill /IM "${EXE}"'
  Sleep 1500
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*"
  File "datei.ico"   ; Symbol der Export-Dateien (.lsv07kasse)
  WriteUninstaller "$INSTDIR\Deinstallieren.exe"

  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0

  ; Doppelklick auf .lsv07kasse öffnet die App
  WriteRegStr HKCU "Software\Classes\.lsv07kasse" "" "${KLASSE}"
  WriteRegStr HKCU "Software\Classes\${KLASSE}" "" "LSV07 Kassen-Export"
  WriteRegStr HKCU "Software\Classes\${KLASSE}\DefaultIcon" "" "$INSTDIR\datei.ico"
  WriteRegStr HKCU "Software\Classes\${KLASSE}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  ; Doppelklick auf .lsv07sicherung: Sicherung einspielen
  WriteRegStr HKCU "Software\Classes\.lsv07sicherung" "" "${KLASSE2}"
  WriteRegStr HKCU "Software\Classes\${KLASSE2}" "" "LSV07 Kassen-Sicherung"
  WriteRegStr HKCU "Software\Classes\${KLASSE2}\DefaultIcon" "" "$INSTDIR\datei.ico"
  WriteRegStr HKCU "Software\Classes\${KLASSE2}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'

  ; Eintrag in „Apps & Features“
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "LSV07"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Deinstallieren.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" $0

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM "${EXE}"'
  Sleep 1500
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  ReadRegStr $0 HKCU "Software\Classes\.lsv07kasse" ""
  StrCmp $0 "${KLASSE}" 0 +2
    DeleteRegKey HKCU "Software\Classes\.lsv07kasse"
  DeleteRegKey HKCU "Software\Classes\${KLASSE}"
  ReadRegStr $0 HKCU "Software\Classes\.lsv07sicherung" ""
  StrCmp $0 "${KLASSE2}" 0 +2
    DeleteRegKey HKCU "Software\Classes\.lsv07sicherung"
  DeleteRegKey HKCU "Software\Classes\${KLASSE2}"
  DeleteRegKey HKCU "${UNINST}"
  RMDir /r "$INSTDIR"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  MessageBox MB_ICONINFORMATION "Die App ist entfernt. Die Kassendaten (verschlüsselt) bleiben im Benutzerordner erhalten:$\r$\n%APPDATA%\LSV07 Kasse$\r$\n$\r$\nWer sie wirklich löschen will, löscht diesen Ordner von Hand — vorher eine Sicherung aufheben!"
SectionEnd
