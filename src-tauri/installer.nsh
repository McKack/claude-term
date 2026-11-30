; The app was called Clauracle until 0.1.9: its old copy goes when Pubbi is in place (settings and logins are kept, both use the same).
; Not while it runs: its uninstaller would end it mid-turn.
!macro NSIS_HOOK_POSTINSTALL
  ${If} ${FileExists} "$LOCALAPPDATA\Clauracle\uninstall.exe"
    nsis_tauri_utils::FindProcessCurrentUser "clauracle.exe"
    Pop $0
    ${If} $0 <> 0
      ExecWait '"$LOCALAPPDATA\Clauracle\uninstall.exe" /S'
    ${EndIf}
  ${EndIf}
!macroend
