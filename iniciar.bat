@echo off
cd /d "%~dp0"
if not exist dist (
  echo Primero ejecuta instalar.bat
  pause
  exit /b 1
)
call npx tsx server/index.ts --open
pause
