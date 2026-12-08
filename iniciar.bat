@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0.node\node.exe" set "PATH=%~dp0.node;%PATH%"
if not exist dist (
  echo Primero ejecuta instalar.bat
  pause
  exit /b 1
)
rem Si ya hay una copia abierta, esta solo abre el navegador en ella.
call npx tsx server/index.ts --open
pause
