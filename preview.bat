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
call npm run dev -- --open
if errorlevel 1 pause
endlocal
