# A copy in a folder with another name of the app is removed, and the new one gets its own folder.
# Without InstallLocation the installer takes the default folder and finds the old one by its uninstaller.
!macro preInit
  !ifndef BUILD_UNINSTALLER
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${GetFileName} $0 $1
  ${if} $1 != "${APP_FILENAME}"
    DeleteRegValue HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${endif}
  !endif
!macroend
