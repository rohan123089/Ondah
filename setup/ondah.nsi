; Ondah Setup: one file with everything in it. Built by build.sh. It runs under your own account; only Seelen UI's own
; installer asks Windows for permission.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include x64.nsh
!include WinVer.nsh

Name "Ondah"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Ondah"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText " "
InstallButtonText "Put it on"
ShowInstDetails show
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Ondah"
VIAddVersionKey "FileDescription" "Ondah Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "AGPL-3.0"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ondah"
; Setup is a 32-bit program, so it has to ask for the 64-bit PowerShell by this name.
!define PS '"$WINDIR\sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File'

!define MUI_ICON "ondah.ico"
!define MUI_UNICON "ondah.ico"
!define MUI_BGCOLOR "F6F1E7"
!define MUI_TEXTCOLOR "1F1B16"
!define MUI_INSTFILESPAGE_COLORS "1F1B16 FBF8F1"
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "head.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "head.bmp"

!define MUI_WELCOMEPAGE_TITLE "A calmer Windows"
!define MUI_WELCOMEPAGE_TEXT "Ondah gives you a new home screen, a quieter bar and one place for every thought.$\r$\n$\r$\nSetup copies your notes first, then adds everything and turns it on. If Seelen UI isn't here yet, Windows asks for permission once.$\r$\n$\r$\nIt takes a few minutes. Save your work: windows may move around.$\r$\n$\r$\nTo go back at any time, use the shortcut $\"Back to normal Windows$\"."
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_HEADER_TEXT "What should come along?"
!define MUI_PAGE_HEADER_SUBTEXT "Three free apps by others that Ondah works with. You can leave any out."
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_COMPONENTSPAGE_TEXT_TOP "Ondah itself always goes on. T3 Code is downloaded, so it needs the internet."
!define MUI_COMPONENTSPAGE_TEXT_COMPLIST " "
!insertmacro MUI_PAGE_COMPONENTS
!define MUI_PAGE_HEADER_TEXT "Putting Ondah on"
!define MUI_PAGE_HEADER_SUBTEXT "Your screen may flicker when the new bar takes over."
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Ondah is on"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT " "
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Ondah is on"
!define MUI_FINISHPAGE_TEXT "The first time, Seelen UI asks whether Ondah's parts may do certain things. Choose Allow. Sites are only blocked while you study once Focuser's extension is in Chrome.$\r$\n$\r$\nCtrl + Alt + Space   say what's on your mind$\r$\nAlt + Space   find or open anything$\r$\nCtrl + Space   hold it to speak, once Handy has a voice$\r$\nCtrl + Win + W   see all your windows$\r$\n$\r$\nTo have your notes match your phone: on the home screen choose Change, then Your phone."
!define MUI_FINISHPAGE_NOREBOOTSUPPORT
!insertmacro MUI_PAGE_FINISH

!define MUI_PAGE_HEADER_TEXT "Taking Ondah off"
!define MUI_PAGE_HEADER_SUBTEXT "Your notes stay where they are."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Var Notes
Var Code
Var Extras

!macro Stopped words
  SetDetailsView show
  MessageBox MB_OK|MB_ICONEXCLAMATION "${words}" /SD IDOK
  SetErrorLevel 1
  Abort "${words}"
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK "Ondah needs 64-bit Windows 10 or 11." /SD IDOK
    Quit
  ${EndIf}
  ${GetParameters} $0
  ${GetOptions} $0 "/NOTES=" $Notes
FunctionEnd

Section "Ondah and Seelen UI"
  SectionIn RO
  SetDetailsPrint both
  ; An older Ondah has its files open.
  ${If} ${FileExists} "$INSTDIR\setup.ps1"
    nsExec::Exec '${PS} "$INSTDIR\setup.ps1" -Do stop'
    Pop $0
  ${EndIf}
  RMDir /r "$INSTDIR\dist"
  RMDir /r "$INSTDIR\theme"
  SetDetailsPrint none
  SetOutPath "$INSTDIR"
  File /r "stage\*.*"
  SetDetailsPrint both

  ${Do}
    ${If} $Notes == ""
      nsExec::ExecToLog '${PS} "$INSTDIR\setup.ps1" -Do install'
    ${Else}
      nsExec::ExecToLog '${PS} "$INSTDIR\setup.ps1" -Do install -Notes "$Notes"'
    ${EndIf}
    Pop $Code
    ${If} $Code != 3
      ${ExitDo}
    ${EndIf}
    ; The notes folder isn't known: ask, or make one.
    ${If} ${Silent}
      !insertmacro Stopped "Setup doesn't know where your notes are. Run it again and say so with /NOTES=folder."
    ${EndIf}
    MessageBox MB_YESNOCANCEL|MB_ICONQUESTION "Do you already keep notes in a Kula folder?$\r$\n$\r$\nYes: choose that folder.$\r$\nNo: Ondah makes a new one in Documents." IDYES choose IDNO make
      !insertmacro Stopped "Ondah was not put on."
    make:
      StrCpy $Notes "$DOCUMENTS\Ondah notes"
      CreateDirectory "$Notes\Inbox"
      CreateDirectory "$Notes\Todo"
      CreateDirectory "$Notes\Keep"
      CreateDirectory "$Notes\Read"
      Goto chosen
    choose:
      nsDialogs::SelectFolderDialog "Your Kula folder" "$PROFILE"
      Pop $Notes
      ${If} $Notes == error
        !insertmacro Stopped "No folder was chosen, so Ondah was not put on."
      ${EndIf}
    chosen:
  ${Loop}

  ; Written even when something failed, so it can always be taken off.
  WriteUninstaller "$INSTDIR\Take Ondah off.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Ondah"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "Ondah"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\ondah.ico"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Take Ondah off.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" $0

  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\Ondah"
  !define WINPS "$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
  !define HIDDEN '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\setup.ps1" -Do'
  CreateShortcut "$SMPROGRAMS\Ondah\Back to normal Windows.lnk" "${WINPS}" '${HIDDEN} off' "$INSTDIR\back.ico" 0 SW_SHOWMINIMIZED
  CreateShortcut "$DESKTOP\Back to normal Windows.lnk" "${WINPS}" '${HIDDEN} off' "$INSTDIR\back.ico" 0 SW_SHOWMINIMIZED
  CreateShortcut "$SMPROGRAMS\Ondah\Turn Ondah on.lnk" "${WINPS}" '${HIDDEN} on' "$INSTDIR\ondah.ico" 0 SW_SHOWMINIMIZED

  ${If} $Code == 5
    !insertmacro Stopped "Ondah is not on: Seelen UI is missing or too old. The list shows why. Run Setup again when you're ready."
  ${ElseIf} $Code != 0
    !insertmacro Stopped "Ondah is not fully on. The list shows what went wrong. You can right-click it to copy the details."
  ${EndIf}
SectionEnd

Section "Focuser: blocks other websites while you study"
  StrCpy $Extras "$Extrasfocuser,"
SectionEnd
Section "Handy: speak instead of type, without the internet"
  StrCpy $Extras "$Extrashandy,"
SectionEnd
Section "T3 Code: longer work with Claude and other AIs"
  StrCpy $Extras "$Extrast3,"
SectionEnd

Section
  ${If} $Extras != ""
    nsExec::ExecToLog '${PS} "$INSTDIR\setup.ps1" -Do extras -Extras "$Extras"'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONINFORMATION "Ondah itself is on and complete. An extra app was left out. The list shows which one and why. Ondah works without it." /SD IDOK
    ${EndIf}
  ${EndIf}
  ; Only needed once.
  Delete "$INSTDIR\seelen-setup.exe"
  Delete "$INSTDIR\focuser-setup.exe"
  Delete "$INSTDIR\handy-setup.exe"
SectionEnd

Section Uninstall
  StrCpy $1 ""
  ${If} ${FileExists} "$APPDATA\Ondah\installed-seelen"
    MessageBox MB_YESNO|MB_ICONQUESTION "Take Seelen UI off as well? Ondah brought it along.$\r$\n$\r$\nYes gives you normal Windows. No keeps Seelen UI with its own look." /SD IDYES IDNO keep
    StrCpy $1 "-Seelen"
    keep:
  ${EndIf}
  nsExec::ExecToLog '${PS} "$INSTDIR\setup.ps1" -Do uninstall $1'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "Ondah could not be taken off completely. The list shows why. Nothing was deleted, so you can try again." /SD IDOK
    Abort
  ${EndIf}
  Delete "$SMPROGRAMS\Ondah\Back to normal Windows.lnk"
  Delete "$SMPROGRAMS\Ondah\Turn Ondah on.lnk"
  RMDir "$SMPROGRAMS\Ondah"
  Delete "$DESKTOP\Back to normal Windows.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  RMDir /r "$INSTDIR\dist"
  RMDir /r "$INSTDIR\theme"
  RMDir /r "$INSTDIR\licenses"
  Delete "$INSTDIR\*.*"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
SectionEnd
