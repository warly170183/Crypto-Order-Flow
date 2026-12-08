@echo off
setlocal
cd /d "%~dp0"
set "NODE_VER=22.23.5"
set "NODE_SHA=4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3"
set "NODE_DIR=%~dp0.node"

rem 1. Node.js 22 o superior: el del sistema si existe, si no uno portatil dentro de esta carpeta.
set "NODE_OK="
where node >nul 2>nul
if not errorlevel 1 (
  for /f "delims=" %%v in ('node -p "process.versions.node.split('.')[0]"') do if %%v GEQ 22 set "NODE_OK=1"
)
if defined NODE_OK goto build

if exist "%NODE_DIR%\node.exe" goto portable
echo Node.js 22 no esta instalado. Descargando una copia portatil (solo para esta carpeta)...
set "ZIP=%TEMP%\node-v%NODE_VER%-win-x64.zip"
powershell -NoProfile -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/v%NODE_VER%/node-v%NODE_VER%-win-x64.zip' -OutFile '%ZIP%'"
if errorlevel 1 goto fail
for /f "delims=" %%h in ('powershell -NoProfile -Command "(Get-FileHash -Algorithm SHA256 '%ZIP%').Hash.ToLower()"') do set "GOT=%%h"
if /i not "%GOT%"=="%NODE_SHA%" (
  echo La descarga no coincide con la huella oficial. No se instala.
  del "%ZIP%" >nul 2>nul
  goto fail
)
powershell -NoProfile -Command "Expand-Archive -Force '%ZIP%' '%TEMP%\node-extract'"
if errorlevel 1 goto fail
move "%TEMP%\node-extract\node-v%NODE_VER%-win-x64" "%NODE_DIR%" >nul
rmdir /s /q "%TEMP%\node-extract" >nul 2>nul
del "%ZIP%" >nul 2>nul

:portable
set "PATH=%NODE_DIR%;%PATH%"

:build
echo Instalando dependencias...
call npm install
if errorlevel 1 goto fail
echo Preparando la pantalla...
call npm run build
if errorlevel 1 goto fail
echo.
echo Listo. Abre iniciar.bat
pause
exit /b 0

:fail
echo.
echo La instalacion no se pudo completar. Lee el mensaje de arriba.
pause
exit /b 1
