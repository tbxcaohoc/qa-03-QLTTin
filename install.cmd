@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

title QEMS v7 - Cai dat he thong ^(khong hardcode mat khau^)

echo ============================================================================
echo   QEMS v7 - CAI DAT HE THONG CUC BO ^(install.cmd^)
echo ============================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [LOI] Chua tim thay Node.js tren may tinh ^(can v18 tro len^).
    echo       Tai tai https://nodejs.org roi chay lai install.cmd.
    pause
    exit /b 1
)

if not exist ".env" (
    if exist ".env.example" (
        echo [THONG BAO] Chua co file .env - vui long cau hinh ket noi PostgreSQL khi duoc hoi.
    )
)

call "%~dp0setup.bat" %*
exit /b %errorlevel%
