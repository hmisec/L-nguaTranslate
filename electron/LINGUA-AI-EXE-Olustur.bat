@echo off
chcp 65001 >nul
title LINGUA AI — Windows .EXE Oluşturucu
cd /d "%~dp0\.."

echo ==================================================
echo   LINGUA AI — Windows .EXE Kurulum Paketi Derleme
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Node.js bulunamadı!
  echo Lütfen https://nodejs.org adresinden Node.js LTS sürümünü kurun.
  pause
  exit /b 1
)

echo [1/4] Proje bağımlılıkları kuruluyor...
call npm install
if errorlevel 1 (
  echo [HATA] npm install başarısız oldu.
  pause
  exit /b 1
)

echo [2/4] Electron ve electron-builder kuruluyor...
call npm install -D electron electron-builder
if errorlevel 1 (
  echo [HATA] Electron paketleri kurulamadı.
  pause
  exit /b 1
)

echo [3/4] Arayüz ve sunucu derleniyor...
call npm run build
if errorlevel 1 (
  echo [HATA] Arayüz derlemesi başarısız.
  pause
  exit /b 1
)
call npm run build:server
if errorlevel 1 (
  echo [HATA] Sunucu derlemesi başarısız.
  pause
  exit /b 1
)

echo [4/4] Windows .exe (Kurulum ve Taşınabilir) oluşturuluyor...
call npx electron-builder --config electron-builder.json --win nsis portable
if errorlevel 1 (
  echo [HATA] .exe oluşturulamadı.
  pause
  exit /b 1
)

echo.
echo [TAMAMLANDI] Windows .exe dosyalarınız "release" klasöründe hazır!
start "" explorer "release"
pause
