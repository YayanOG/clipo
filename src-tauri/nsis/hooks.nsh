!macro NSIS_HOOK_POSTINSTALL
  !if /FileExists "..\..\target\x86_64-pc-windows-gnullvm\release\WebView2Loader.dll"
    !echo "Bundling WebView2Loader.dll (gnullvm release)"
    SetOutPath "$INSTDIR"
    File /oname=WebView2Loader.dll "..\..\target\x86_64-pc-windows-gnullvm\release\WebView2Loader.dll"
  !else if /FileExists "..\..\target\x86_64-pc-windows-gnu\release\WebView2Loader.dll"
    !echo "Bundling WebView2Loader.dll (gnu release)"
    SetOutPath "$INSTDIR"
    File /oname=WebView2Loader.dll "..\..\target\x86_64-pc-windows-gnu\release\WebView2Loader.dll"
  !else if /FileExists "..\..\target\release\WebView2Loader.dll"
    !echo "Bundling WebView2Loader.dll (default release)"
    SetOutPath "$INSTDIR"
    File /oname=WebView2Loader.dll "..\..\target\release\WebView2Loader.dll"
  !else if /FileExists "..\..\WebView2Loader.dll"
    !echo "Bundling WebView2Loader.dll (nsis-relative)"
    SetOutPath "$INSTDIR"
    File /oname=WebView2Loader.dll "..\..\WebView2Loader.dll"
  !else
    !warning "WebView2Loader.dll was not found by NSIS_HOOK_POSTINSTALL"
  !endif
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Delete "$INSTDIR\WebView2Loader.dll"
!macroend
