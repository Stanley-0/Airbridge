@echo off
title AirBridge PC — Native Windows Desktop App
setlocal
set "APP_DIR=%~dp0"
set "EXE_PATH=%APP_DIR%AirBridgePC.exe"
set "CS_PATH=%APP_DIR%AirBridgePC.cs"

if exist "%EXE_PATH%" goto launch

set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"

if not exist "%CSC%" (
    echo Could not find .NET Framework C# compiler ^(csc.exe^).
    pause
    exit /b 1
)

echo Building native Windows app AirBridgePC.exe...
"%CSC%" /nologo /target:winexe /optimize+ /out:"%EXE_PATH%" /r:System.Windows.Forms.dll /r:System.Drawing.dll "%CS_PATH%"
if errorlevel 1 (
    echo Build failed.
    pause
    exit /b 1
)

powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\AirBridge PC.lnk'); $s.TargetPath = '%EXE_PATH%'; $s.WorkingDirectory = '%APP_DIR%'; $s.Save()" >nul 2>&1

:launch
start "" "%EXE_PATH%"
