# LINGUA AI — Windows Masaüstü Uygulaması Rehberi

LINGUA AI'yı Windows 10/11 bilgisayarınızda **ekstra uygulama** olarak 3 farklı şekilde kullanabilirsiniz:

## 1. En Hızlı Yöntem — Tek Tıkla Masaüstü Uygulaması (Kurulumsuz, Önerilen)
1. Uygulamayı **Microsoft Edge** veya **Google Chrome** ile açın.
2. **Ayarlar → Windows Masaüstü Uygulaması** kartındaki **"Windows'a Yükle"** düğmesine (veya adres çubuğunun sağındaki yükle simgesine) tıklayın.
3. LINGUA AI kendi bağımsız penceresiyle **Başlat Menüsü** ve **Görev Çubuğuna** eklenir. Ekstra dosya veya Node.js gerekmez.

## 2. Windows Uygulama Penceresi Olarak Çalıştırma (`.bat` ile)
İndirdiğiniz `lingua-ai-windows-desktop.zip` dosyasını bir klasöre çıkarın:
1. Bilgisayarınızda **Node.js LTS** (`https://nodejs.org`) kurulu olsun.
2. **`electron\LINGUA-AI-Baslat.bat`** dosyasına çift tıklayın.
3. İlk açılışta paketleri hazırlar, ardından LINGUA AI'yı bağımsız masaüstü uygulama penceresinde açar.

## 3. Gerçek `.exe` Kurulum / Taşınabilir Uygulama Oluşturma
1. ZIP'i çıkardığınız klasörde **`electron\LINGUA-AI-EXE-Olustur.bat`** dosyasına çift tıklayın.
2. İşlem tamamlandığında `release\` klasöründe iki dosya oluşur:
   - **`LINGUA-AI-1.0.0-nsis.exe`** — Normal Windows kurulum dosyası (Masaüstü ve Başlat Menüsü kısayolu oluşturur).
   - **`LINGUA-AI-Portable-1.0.0.exe`** — Kurulumsuz taşınabilir `.exe`.
3. Masaüstü modunda oluşturulan toplu görsel çıktıları otomatik olarak `Belgeler\LINGUA-AI-Ciktilar` klasörüne kaydedilir.
4. Uygulama kapatıldığında sağ alttaki **sistem tepsisinde** çalışmaya devam edebilir; tamamen kapatmak için tepsi simgesine sağ tıklayıp **Çıkış** seçin.

## 4. GitHub Actions ile Otomatik `.exe` Derleme
Bu paketteki `.github/workflows/build-windows.yml` dosyası sayesinde kodu bir GitHub deposuna yükleyip **Actions → Build Windows Desktop EXE → Run workflow** diyerek kendi bilgisayarınıza Electron kurmadan bulutta `.exe` üretebilirsiniz.
