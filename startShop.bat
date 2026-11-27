@echo off
setlocal
cd /d "%~dp0"
set "SHOP_PYTHON=D:\WORK\miniConda\envs\tailshop\python.exe"
if exist "%SHOP_PYTHON%" (
  if "%~1"=="" "%SHOP_PYTHON%" tools\start_comfy.py
  "%SHOP_PYTHON%" server\app.py %*
) else (
  if "%~1"=="" call conda run --no-capture-output -n tailshop python tools\start_comfy.py
  call conda run --no-capture-output -n tailshop python server\app.py %*
)
if errorlevel 1 pause
endlocal
