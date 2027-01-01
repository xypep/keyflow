; Added to the installer that Tauri creates.
; A running KeyFlow saves and quits by itself. Otherwise the installer would
; end it the hard way and the last changes could be lost.
!macro KEYFLOW_QUIT
  ${If} ${FileExists} "$INSTDIR\keyflow.exe"
    ExecWait '"$INSTDIR\keyflow.exe" --quit'
    ; A running program cannot be opened for writing
    ${For} $R8 1 30
      ClearErrors
      FileOpen $R9 "$INSTDIR\keyflow.exe" a
      ${IfNot} ${Errors}
        FileClose $R9
        ${ExitFor}
      ${EndIf}
      Sleep 200
    ${Next}
    ClearErrors
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro KEYFLOW_QUIT
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro KEYFLOW_QUIT
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; After an update the uninstaller "restores" our own entry, which is gone by now
  ReadRegStr $R9 SHELL_CONTEXT "Software\Classes\.keyflow" ""
  ${If} $R9 == "KeyFlow.Macro"
    DeleteRegKey SHELL_CONTEXT "Software\Classes\.keyflow"
  ${EndIf}
!macroend
