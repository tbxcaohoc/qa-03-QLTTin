@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

title QEMS v7 - Khoi chay he thong ^(http://localhost:8003^)

echo ============================================================================
echo   QEMS v7 - KHOI CHAY HE THONG CUC BO ^(run.cmd^)
echo ============================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [LOI] Chua tim thay Node.js tren may tinh ^(can v18 tro len^).
    echo       Vui long chay install.cmd truoc.
    pause
    exit /b 1
)

call "%~dp0run.bat" %*
exit /b %errorlevel%
