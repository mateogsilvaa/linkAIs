@echo off
cd /d "%~dp0"
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:4317"
npm start
pause
