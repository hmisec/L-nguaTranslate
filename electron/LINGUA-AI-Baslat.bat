@echo off
chcp 65001 >nul
title LINGUA AI — Windows Masaüstü Uygulaması
cd /d "%~dp0\.."

echo ============================================
echo   LINGUA AI — Windows Masaüstü Başlatıcı
echo ============================================
echo.

REM ZIP icinden ayiklanmadan calistirilma kontrolu
if not exist "package.json" (
  echo [HATA] Dosyalar henüz klasöre çıkarılmamış!
  echo Lütfen ZIP dosyasına sağ tıklayıp "Tümünü Ayıkla" (Extract All) seçin,
  echo ardından çıkarılan klasördeki BASLAT-LINGUA-AI.bat dosyasını açın.
  pause
  exit /b 1
)

echo %CD% | findstr /I "\\Temp\\" >nul
if not errorlevel 1 (
  echo [UYARI] Uygulamayı doğrudan ZIP penceresinin içinden çalıştırıyor olabilirsiniz!
  echo En sorunsuz kullanım için ZIP'i önce normal bir klasöre çıkarın (ör. Masaüstü\LINGUA-AI).
  echo.
)

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Node.js bulunamadı!
  echo 1. https://nodejs.org adresinden "LTS" sürümünü indirip kurun.
  echo 2. Kurulum bitince bu dosyayı tekrar çift tıklayın.
  pause
  exit /b 1
)

if not exist "node_modules\express" (
  echo [1/3] Bağımlılıklar kuruluyor (ilk çalıştırmada 1-3 dakika sürebilir)...
  echo İnternet bağlantınız açık olsun.
  call npm install --no-audit --no-fund --legacy-peer-deps
  if errorlevel 1 (
    echo.
    echo [HATA] Paket kurulumu tamamlanamadı.
    echo Olası nedenler:
    echo  - ZIP dosyasının tamamı çıkarılmadıysa önce "Tümünü Ayıkla" yapın.
    echo  - Antivirüs veya güvenlik duvarı npm bağlantısını engelliyor olabilir.
    echo  - Klasör yolu çok uzun veya Türkçe/özel karakter içeriyorsa C:\LINGUA-AI gibi kısa bir klasöre taşıyın.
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

echo [3/3] LINGUA AI uygulama penceresinde başlatılıyor...
echo (Bu siyah pencere uygulama açık kaldığı sürece arka planda kalmalıdır.)
start "" cmd /c "timeout /t 3 >nul & (where msedge >nul 2>&1 && start msedge --app=http://127.0.0.1:3000 || (where chrome >nul 2>&1 && start chrome --app=http://127.0.0.1:3000 || start http://127.0.0.1:3000))"
set NODE_ENV=production
node dist-server\server.cjs
if errorlevel 1 (
  echo.
  echo [HATA] Sunucu başlatılamadı. Port 3000 başka bir program tarafından kullanılıyor olabilir.
  pause
)
