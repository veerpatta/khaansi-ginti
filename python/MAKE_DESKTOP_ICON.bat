@echo off
rem Double-click ONCE. Puts a "Khaansi Ginti" icon on the Desktop.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Khaansi Ginti.lnk')); $s.TargetPath='%~dp0RUN_APP.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.IconLocation='%~dp0app_icon.ico'; $s.Description='Open Khaansi Ginti'; $s.Save()"
echo.
echo Done! Look on the Desktop for the "Khaansi Ginti" icon.
pause
