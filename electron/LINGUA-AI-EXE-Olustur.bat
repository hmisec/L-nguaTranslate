@echo off
chcp 65001 >nul
title LINGUA AI — Windows .EXE Oluşturucu
cd /d "%~dp0\.."

echo ==================================================
echo   LINGUA AI — Windows .EXE Kurulum Paketi Derleme
echo ==================================================
echo.

if not exist "package.json" (
  echo [HATA] Dosyalar henüz klasöre çıkarılmamış!
  echo Lütfen ZIP dosyasına sağ tıklayıp "Tümünü Ayıkla" (Extract All) seçin,
  echo ardından çıkarılan klasördeki EXE-OLUSTUR.bat dosyasını açın.
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Node.js bulunamadı!
  echo Lütfen https://nodejs.org adresinden Node.js LTS sürümünü kurun ve tekrar deneyin.
  pause
  exit /b 1
)

if not exist "node_modules\express" (
  echo [1/4] Proje bağımlılıkları kuruluyor...
  call npm install --no-audit --no-fund --legacy-peer-deps
  if errorlevel 1 (
    echo [HATA] npm install başarısız oldu.
    echo İpucu: Klasörü C:\LINGUA-AI gibi kısa bir yola çıkarıp tekrar deneyin.
    pause
    exit /b 1
  )
) else (
  echo [1/4] Proje bağımlılıkları zaten kurulu.
)

if not exist "node_modules\.bin\electron-builder.cmd" (
  echo [2/4] Electron ve electron-builder kuruluyor...
  call npm install -D electron electron-builder --no-audit --no-fund --legacy-peer-deps
  if errorlevel 1 (
    echo [HATA] Electron paketleri kurulamadı.
    pause
    exit /b 1
  )
) else (
  echo [2/4] Electron ve electron-builder zaten kurulu.
)

echo [3/4] Arayüz ve sunucu derleniyor...
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 (
    echo [HATA] Arayüz derlemesi başarısız.
    pause
    exit /b 1
  )
)
if not exist "dist-server\server.cjs" (
  call npm run build:server
  if errorlevel 1 (
    echo [HATA] Sunucu derlemesi başarısız.
    pause
    exit /b 1
  )
)

echo [4/4] Windows .exe (Kurulum ve Taşınabilir) oluşturuluyor...
call npx electron-builder --config electron-builder.json --win nsis portable
if errorlevel 1 (
  echo.
  echo [HATA] .exe oluşturulamadı.
  echo Geçici çözüm: Bunun yerine BASLAT-LINGUA-AI.bat dosyasına çift tıklayarak
  echo uygulamayı doğrudan masaüstü penceresinde çalıştırabilirsiniz.
  pause
  exit /b 1
)

echo.
echo [TAMAMLANDI] Windows .exe dosyalarınız "release" klasöründe hazır!
start "" explorer "release"
pause
