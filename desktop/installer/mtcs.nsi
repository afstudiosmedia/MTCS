; MTCS per-user installer. Case records and credentials are never included or removed.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include Sections.nsh
!include x64.nsh

!ifndef MTCS_OUTPUT
!error "Build through tools/package-windows-installer.py"
!endif
Name "MTCS PC"
OutFile "${MTCS_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\MTCS"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
ShowInstDetails show
ShowUninstDetails show
BrandingText "AF Studios · MTCS"
VIProductVersion "${MTCS_WIN_VERSION}"
VIAddVersionKey /LANG=1033 "ProductName" "MTCS PC"
VIAddVersionKey /LANG=1033 "ProductVersion" "${MTCS_VERSION}"
VIAddVersionKey /LANG=1033 "FileDescription" "MTCS PC Setup"
VIAddVersionKey /LANG=1033 "FileVersion" "${MTCS_VERSION}"
VIAddVersionKey /LANG=1033 "CompanyName" "AF Studios"
VIAddVersionKey /LANG=1033 "LegalCopyright" "AF Studios"

!define MUI_ICON "${MTCS_ICON}"
!define MUI_UNICON "${MTCS_ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install MTCS PC"
!define MUI_WELCOMEPAGE_TEXT "Install the MTCS PC client and private phone synchronization for your Windows account.$\r$\n$\r$\nClose any running MTCS PC window before continuing.$\r$\n$\r$\nYour existing encrypted vault, PC login and paired-device settings are kept in a separate data folder. They will not be reset by this installer."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Start MTCS PC"
!define MUI_FINISHPAGE_RUN_FUNCTION StartMTCS
!define MUI_FINISHPAGE_TEXT "MTCS PC is installed.$\r$\n$\r$\nOpen MTCS PC from your Start menu. Keep its window open while using MTCS or synchronizing your phone.$\r$\n$\r$\nPhone access and setup guides are also available in the MTCS Start menu folder."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Uninstall MTCS PC application files and shortcuts?$\r$\n$\r$\nYour encrypted records, login and pairing settings in the separate MTCS-PC data folder will be kept. Close the MTCS PC window before continuing."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

!define APPKEY "Software\AF Studios\MTCS PC"
!define UNINSTALLKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AFStudios.MTCS.PC"

Section "MTCS PC client (required)" SecClient
  SectionIn RO
  SetOutPath "$INSTDIR"
  !include "${MTCS_INSTALL_INCLUDE}"
  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\MTCS"
  CreateShortCut "$SMPROGRAMS\MTCS\MTCS PC.lnk" "$INSTDIR\Start MTCS.cmd" "" "$INSTDIR\MTCS.ico" 0 SW_SHOWNORMAL "" "MTCS case tracker and private phone sync"
  CreateShortCut "$SMPROGRAMS\MTCS\Enable phone access.lnk" "$INSTDIR\Enable Phone Access.cmd" "" "$INSTDIR\MTCS.ico"
  CreateShortCut "$SMPROGRAMS\MTCS\Disable phone access.lnk" "$INSTDIR\Disable Phone Access.cmd" "" "$INSTDIR\MTCS.ico"
  CreateShortCut "$SMPROGRAMS\MTCS\Setup guide.lnk" "$INSTDIR\INSTALLER-START-HERE.html" "" "$INSTDIR\MTCS.ico"
  CreateShortCut "$SMPROGRAMS\MTCS\Enable Windows startup.lnk" "$INSTDIR\Enable Startup.cmd" "" "$INSTDIR\MTCS.ico"
  CreateShortCut "$SMPROGRAMS\MTCS\Disable Windows startup.lnk" "$INSTDIR\Disable Startup.cmd" "" "$INSTDIR\MTCS.ico"
  WriteUninstaller "$INSTDIR\Uninstall MTCS PC.exe"
  CreateShortCut "$SMPROGRAMS\MTCS\Uninstall MTCS PC.lnk" "$INSTDIR\Uninstall MTCS PC.exe" "" "$INSTDIR\MTCS.ico"
SectionEnd

Section "Desktop shortcut" SecDesktop
  CreateShortCut "$DESKTOP\MTCS PC.lnk" "$INSTDIR\Start MTCS.cmd" "" "$INSTDIR\MTCS.ico" 0 SW_SHOWNORMAL "" "MTCS case tracker and private phone sync"
SectionEnd

Section /o "Start MTCS when I sign in to Windows" SecStartup
  Call WriteStartup
SectionEnd

Section -Register
  SectionGetFlags ${SecDesktop} $0
  IntOp $0 $0 & ${SF_SELECTED}
  WriteRegDWORD HKCU "${APPKEY}" "DesktopShortcut" $0
  ${If} $0 == 0
    Delete "$DESKTOP\MTCS PC.lnk"
  ${EndIf}
  SectionGetFlags ${SecStartup} $0
  IntOp $0 $0 & ${SF_SELECTED}
  ${If} $0 == 0
    Delete "$SMSTARTUP\MTCS PC.cmd"
  ${EndIf}
  WriteRegStr HKCU "${APPKEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALLKEY}" "DisplayName" "MTCS PC"
  WriteRegStr HKCU "${UNINSTALLKEY}" "DisplayVersion" "${MTCS_VERSION}"
  WriteRegStr HKCU "${UNINSTALLKEY}" "Publisher" "AF Studios"
  WriteRegStr HKCU "${UNINSTALLKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALLKEY}" "DisplayIcon" "$INSTDIR\MTCS.ico"
  WriteRegStr HKCU "${UNINSTALLKEY}" "UninstallString" '$\"$INSTDIR\Uninstall MTCS PC.exe$\"'
  WriteRegStr HKCU "${UNINSTALLKEY}" "QuietUninstallString" '$\"$INSTDIR\Uninstall MTCS PC.exe$\" /S'
  WriteRegDWORD HKCU "${UNINSTALLKEY}" "EstimatedSize" ${MTCS_SIZE_KB}
  WriteRegDWORD HKCU "${UNINSTALLKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALLKEY}" "NoRepair" 1
SectionEnd

Function WriteStartup
  CreateDirectory "$SMSTARTUP"
  FileOpen $0 "$SMSTARTUP\MTCS PC.cmd" w
  FileWrite $0 '@echo off$\r$\ncall "$INSTDIR\Start MTCS.cmd"$\r$\n'
  FileClose $0
FunctionEnd

Function StartMTCS
  SetOutPath "$INSTDIR"
  ExecShell "open" "$INSTDIR\Start MTCS.cmd"
FunctionEnd

!macro CheckRuntime PREFIX
Function ${PREFIX}CheckRuntime
  IfFileExists "$INSTDIR\runtime\node.exe" 0 done
  retry:
  ; Test write access without truncating: running node.exe must be closed before replacement.
  System::Call 'kernel32::CreateFileW(w "$INSTDIR\runtime\node.exe", i 0xC0000000, i 0, p 0, i 3, i 0, p 0) p.r0'
  IntCmp $0 -1 locked
  System::Call 'kernel32::CloseHandle(p r0)'
  Goto done
  locked:
  IfSilent blocked
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close the MTCS PC window, then choose Retry. MTCS application files are in use or not writable." IDRETRY retry
  blocked:
  SetErrorLevel 1
  Abort
  done:
FunctionEnd
!macroend
!insertmacro CheckRuntime ""
!insertmacro CheckRuntime "un."

Function .onInit
  SetShellVarContext current
  SetRegView 64
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\MTCS"
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "This MTCS build requires 64-bit Windows."
    SetErrorLevel 1
    Abort
  ${EndIf}
  Call CheckRuntime
  ClearErrors
  ReadRegDWORD $0 HKCU "${APPKEY}" "DesktopShortcut"
  ${IfNot} ${Errors}
    ${If} $0 == 0
      SectionSetFlags ${SecDesktop} 0
    ${EndIf}
  ${EndIf}
  IfFileExists "$SMSTARTUP\MTCS PC.cmd" 0 no_startup
    SectionSetFlags ${SecStartup} ${SF_SELECTED}
  no_startup:
FunctionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\MTCS"
  Call un.CheckRuntime
FunctionEnd

Section "Uninstall"
  ; Generated explicit file list: never recursively delete a folder or user data.
  !include "${MTCS_REMOVE_INCLUDE}"
  Delete "$DESKTOP\MTCS PC.lnk"
  Delete "$SMSTARTUP\MTCS PC.cmd"
  Delete "$SMPROGRAMS\MTCS\MTCS PC.lnk"
  Delete "$SMPROGRAMS\MTCS\Enable phone access.lnk"
  Delete "$SMPROGRAMS\MTCS\Disable phone access.lnk"
  Delete "$SMPROGRAMS\MTCS\Setup guide.lnk"
  Delete "$SMPROGRAMS\MTCS\Enable Windows startup.lnk"
  Delete "$SMPROGRAMS\MTCS\Disable Windows startup.lnk"
  Delete "$SMPROGRAMS\MTCS\Uninstall MTCS PC.lnk"
  RMDir "$SMPROGRAMS\MTCS"
  DeleteRegKey HKCU "${UNINSTALLKEY}"
  DeleteRegKey HKCU "${APPKEY}"
  Delete /REBOOTOK "$INSTDIR\Uninstall MTCS PC.exe"
  RMDir "$INSTDIR"
SectionEnd
