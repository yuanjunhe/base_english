@echo off
chcp 65001 >nul
rem 启动学习.bat —— 双击启动/停止 Ogden 850 学习应用（Windows 版）
rem
rem 功能：
rem   - 服务器未运行 -> 启动它，并自动打开浏览器
rem   - 服务器已运行 -> 停止它
rem   - 一个脚本兼做启动和停止（再次双击即停）

setlocal enabledelayedexpansion
set PORT=8600
set DIR=%~dp0

rem 检测端口是否被占用（服务器是否在运行）
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 goto STOP
goto START

:STOP
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%PORT% " ^| findstr "LISTENING"') do (
    taskkill /PID %%p /F >nul 2>&1
)
timeout /t 1 /nobreak >nul
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo.
    echo [X] 停止失败，请手动检查端口 %PORT% 的进程
) else (
    echo.
    echo ==============================================
    echo [OK] 学习应用已停止
    echo ==============================================
)
goto END

:START
cd /d "%DIR%app"
start /b "" python tts_server.py > "%TEMP%\ogden_tts.log" 2>&1

rem 等服务器就绪（最多 10 秒）
set READY=0
for /l %%i in (1,1,20) do (
    if !READY!==0 (
        timeout /t 1 /nobreak >nul
        curl -s -o nul -max-time 1 "http://localhost:%PORT%/" >nul 2>&1
        if !errorlevel!==0 set READY=1
    )
)

if !READY!==1 (
    echo.
    echo ==============================================
    echo [OK] 学习应用已启动
    echo   地址: http://localhost:%PORT%
    echo   再次双击本文件即可停止
    echo ==============================================
    start "" "http://localhost:%PORT%/"
) else (
    echo.
    echo [X] 启动失败，日志：%TEMP%\ogden_tts.log
    rem 若无 curl（Win10 1809 之前），检查端口作为兜底
    netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>&1
    if !errorlevel!==0 (
        echo [OK] 端口已监听，直接打开浏览器...
        start "" "http://localhost:%PORT%/"
    )
)

:END
echo.
pause
