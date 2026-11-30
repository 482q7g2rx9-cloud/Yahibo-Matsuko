; Matsuko Editor installer hooks (tauri.conf.json: bundle.windows.nsis.installerHooks)
; Give .matsuko project files their own document icon instead of the app icon.
; The file class name must match bundle.fileAssociations[0].name ("Matsuko Editor Project").
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\Matsuko Editor Project\DefaultIcon" "" "$\"$INSTDIR\document.ico$\",0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
