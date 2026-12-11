@echo off
title AirBridge PC Setup Wizard
setlocal
set "APP_DIR=%~dp0"
set "SETUP_EXE=%TEMP%\AirBridgeSetup.exe"
set "SETUP_CS=%APP_DIR%AirBridgeSetup.cs"

set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"

if not exist "%CSC%" (
    echo Could not find .NET Framework C# compiler ^(csc.exe^).
    pause
    exit /b 1
)

echo Launching AirBridge PC Setup Wizard...
"%CSC%" /nologo /target:winexe /optimize+ /out:"%SETUP_EXE%" /r:System.Windows.Forms.dll /r:System.Drawing.dll "%SETUP_CS%"
if errorlevel 1 (
    echo Setup initialization failed.
    pause
    exit /b 1
)

start "" "%SETUP_EXE%" "%APP_DIR:~0,-1%"
