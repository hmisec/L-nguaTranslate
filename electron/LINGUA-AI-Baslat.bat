@echo off
chcp 65001 >nul
title LINGUA AI — Windows Masaüstü Uygulaması
cd /d "%~dp0\.."

echo ============================================
echo   LINGUA AI — Windows Masaüstü Başlatıcı
echo ============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Node.js bulunamadı!
  echo Lütfen https://nodejs.org adresinden LTS sürümünü kurun ve tekrar deneyin.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/3] Bağımlılıklar kuruluyor (ilk çalıştırmada birkaç dakika sürebilir)...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install başarısız oldu.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [2/3] Arayüz derleniyor...
  call npm run build
  if errorlevel 1 (
    echo [HATA] Arayüz derlenemedi.
    pause
    exit /b 1
  )
)

if not exist "dist-server\server.cjs" (
  echo [2/3] Yerel sunucu paketi hazırlanıyor...
  call npm run build:server
  if errorlevel 1 (
    echo [HATA] Sunucu paketi derlenemedi.
    pause
    exit /b 1
  )
)

if exist "node_modules\.bin\electron.cmd" (
  echo [3/3] LINGUA AI masaüstü penceresi açılıyor...
  start "" "node_modules\.bin\electron.cmd" "electron\main.cjs"
  exit /b 0
)

echo [3/3] Electron kurulu değil; tarayıcı uygulama modunda başlatılıyor...
start "" cmd /c "timeout /t 2 >nul & (where msedge >nul 2>&1 && start msedge --app=http://127.0.0.1:3000 || start http://127.0.0.1:3000)"
set NODE_ENV=production
node dist-server\server.cjs
