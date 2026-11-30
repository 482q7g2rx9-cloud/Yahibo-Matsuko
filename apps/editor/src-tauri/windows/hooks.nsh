; Matsuko Editor installer hooks (tauri.conf.json: bundle.windows.nsis.installerHooks)
; Give .matsuko project files their own document icon instead of the app icon.
; The file class name must match bundle.fileAssociations[0].name ("Matsuko Editor Project").
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\Matsuko Editor Project\DefaultIcon" "" "$\"$INSTDIR\document.ico$\",0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ; Refresh the Windows icon cache so the taskbar, Start menu and shortcuts show the current app icon after an update
  IfFileExists "$SYSDIR\ie4uinit.exe" 0 +2
    nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show'
!macroend
