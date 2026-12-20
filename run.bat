@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

title QEMS v7 - Phan he Soan thao ^(http://localhost:8003^)

where node >nul 2>&1
if errorlevel 1 (
    echo [LOI] Chua tim thay Node.js tren may tinh.
    echo       Vui long chay setup.bat truoc ^(hoac cai Node.js LTS tu https://nodejs.org^).
    pause
    exit /b 1
)

if not exist "node_modules\tsx\dist\cli.mjs" (
    echo [THONG BAO] Chua co du thu vien Node.js. Dang tu dong chay setup.bat...
    set "QEMS_NO_PAUSE=1"
    call "%~dp0setup.bat"
    set "SETUP_RC=%errorlevel%"
    set "QEMS_NO_PAUSE="
    if not "%SETUP_RC%"=="0" exit /b %SETUP_RC%
)

if not exist "scripts\local-run.mjs" (
    echo [LOI] Khong tim thay file scripts\local-run.mjs.
    echo       Vui long kiem tra ban da giai nen day du ma nguon chua.
    pause
    exit /b 1
)

node "scripts\local-run.mjs"
set "EXIT_CODE=%errorlevel%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [LOI] Ung dung da dung voi ma loi %EXIT_CODE%.
    pause
)
exit /b %EXIT_CODE%
