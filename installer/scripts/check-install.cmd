@echo off
setlocal
title DOTr HRIS - Installation check
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0check-install.ps1" -Repair
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="2" (
    echo The check was opened in a separate elevated window.
    timeout /t 3 >nul
    exit /b 0
)
if "%RC%"=="1" (
    echo The check found a problem. Report: %ProgramData%\HRIS\Logs\install-check.txt
) else (
    echo The check passed.
)
echo.
pause
exit /b %RC%
