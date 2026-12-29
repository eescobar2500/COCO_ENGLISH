@echo off
title CocoEnglish
cd /d "%~dp0"
set PORT=4747
set URL=http://localhost:%PORT%

rem Si CocoEnglish ya esta abierto, solo abrir el navegador
curl -s %URL%/api/health 2>nul | find "ok" >nul
if not errorlevel 1 (
  echo CocoEnglish ya esta abierto. Abriendo %URL% ...
  start "" %URL%
  timeout /t 2 /nobreak >nul
  exit /b
)

rem Instala las dependencias la primera vez (o si se borraron)
if not exist "node_modules" (
  echo Instalando dependencias por primera vez...
  call npm install
)

echo.
echo   CocoEnglish se esta iniciando...
echo   Se abrira en tu navegador: %URL%
echo   Para cerrar el juego, cierra esta ventana.
echo.

rem Abre el navegador 2 segundos despues, cuando el servidor ya este listo
start "" cmd /c "timeout /t 2 /nobreak >nul & start %URL%"

node server\index.js

echo.
echo   El servidor se detuvo.
pause
