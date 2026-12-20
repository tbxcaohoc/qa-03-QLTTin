@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

title QEMS v7 - Cai dat tu dong ^(PostgreSQL + Soan thao^)

where node >nul 2>&1
if errorlevel 1 (
    echo [LOI] Chua tim thay Node.js tren may tinh.
    echo       Vui long cai dat Node.js LTS ^(v20 tro len^) tu https://nodejs.org
    echo       sau do khoi dong lai cua so terminal va chay lai setup.bat.
    pause
    exit /b 1
)

if not exist "scripts\local-setup.mjs" (
    echo [LOI] Khong tim thay file scripts\local-setup.mjs.
    echo       Vui long kiem tra ban da giai nen day du ma nguon chua.
    pause
    exit /b 1
)

node "scripts\local-setup.mjs" %*
set "EXIT_CODE=%errorlevel%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [LOI] Qua trinh cai dat ket thuc voi ma loi %EXIT_CODE%.
    echo.
    pause
    exit /b %EXIT_CODE%
)
if not defined QEMS_NO_PAUSE (
    echo.
    pause
)
exit /b 0
