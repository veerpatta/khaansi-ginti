@echo off
cd /d "%~dp0"
echo Installing the app. Please wait (needs internet, only once)...
set "PY=python"
where py >nul 2>nul && set "PY=py"
%PY% -m pip install -r requirements.txt
echo.
echo Getting the AI ear (YAMNet, 4 MB, only once)...
%PY% -c "import khaansi_brain as b; print('AI ear ready:', b.load_ai_ear() is not None)"
echo.
echo Done! Now double-click 2_start.bat
pause
