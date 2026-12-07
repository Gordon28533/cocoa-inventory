@echo off
REM ============================================================
REM  share-demo.bat  -  show this project to a customer
REM
REM  What it does, in plain words:
REM    1. Starts the app on your computer (in a second window).
REM    2. Waits until the app is ready.
REM    3. Asks Cloudflare for a free public link to it.
REM
REM  Send the customer the link that ends in ".trycloudflare.com".
REM  The link only works while BOTH windows stay open and your
REM  internet is on. Close this window (or press Ctrl+C) to switch
REM  the link off. You get a new link every time you run this.
REM
REM  Use demo data only: anyone with the link can open the app.
REM ============================================================
setlocal
set "APP_NAME=Cocoa Inventory"
set "PORT=5000"
set "START_COMMAND=npm run build && npm run start-backend"
REM The backend serves the built website AND the API on one port, so the
REM customer's browser talks to your computer instead of their own "localhost".
REM Leaving REACT_APP_API_URL empty makes the website call the same link it came from.
set "REACT_APP_API_URL="
cd /d "%~dp0"
title %APP_NAME% - demo link

REM Find cloudflared (the Cloudflare link tool). Checks its usual install folders first.
set "CLOUDFLARED=cloudflared"
if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" set "CLOUDFLARED=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if exist "%ProgramFiles%\cloudflared\cloudflared.exe" set "CLOUDFLARED=%ProgramFiles%\cloudflared\cloudflared.exe"
"%CLOUDFLARED%" --version >nul 2>nul
if errorlevel 1 (
  echo cloudflared is not installed. Install it with:
  echo   winget install Cloudflare.cloudflared
  pause
  exit /b 1
)

call :port_is_open
if not errorlevel 1 (
  echo Port %PORT% is already in use - another app is probably running.
  echo Close that app first, then run this again.
  pause
  exit /b 1
)

echo Starting %APP_NAME%...
start "%APP_NAME% - app window (close it to stop the app)" cmd /k "%START_COMMAND%"

echo Waiting for the app on port %PORT%. This can take a few minutes...
set /a TRIES=0
:wait_loop
timeout /t 2 /nobreak >nul
set /a TRIES+=1
if %TRIES% GEQ 300 (
  echo The app did not start after 10 minutes. Check the app window for errors.
  pause
  exit /b 1
)
call :port_is_open
if errorlevel 1 goto wait_loop

echo.
echo The app is ready. Getting your public link...
echo Look below for a line ending in .trycloudflare.com
echo.
"%CLOUDFLARED%" tunnel --url http://localhost:%PORT%
goto :eof

:port_is_open
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', %PORT%); $c.Close(); exit 0 } catch { exit 1 }"
exit /b %errorlevel%
