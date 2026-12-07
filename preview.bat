@echo off
setlocal
title Oxberry
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js was not found on this computer.
  echo  Install the LTS version from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo.
  echo  First run: installing dependencies. This takes a minute and happens once.
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo  Installing dependencies failed. Check your internet connection and try again.
    echo.
    pause
    exit /b 1
  )
)

echo.
echo  Starting Oxberry. Your browser will open in a moment.
echo  Everything runs on this computer. Close this window to stop it.
echo.
rem --bypass-lock: Vite 8 refuses to start a second dev server for the same
rem project. With it, a second double-click simply opens on the next free port.
call npm run dev -- --open --bypass-lock
if errorlevel 1 pause
endlocal
