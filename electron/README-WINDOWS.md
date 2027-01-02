# LINGUA AI — Windows Masaüstü Uygulaması Rehberi

LINGUA AI'yı Windows 10/11 bilgisayarınızda **ekstra uygulama** olarak 3 farklı şekilde kullanabilirsiniz:

## 1. En Kolay Yöntem — ZIP Olmadan Tek Tıkla Yükle (Önerilen)
1. Uygulamayı **Microsoft Edge** veya **Google Chrome** ile açın.
2. Adres çubuğunun sağındaki **Uygulama olarak yükle** simgesine (veya **Ayarlar → Windows Masaüstü Uygulaması**) tıklayın.
3. LINGUA AI kendi bağımsız penceresiyle **Başlat Menüsü** ve **Görev Çubuğuna** eklenir. ZIP veya Node.js gerekmez.

## 2. ZIP'ten Hemen Başlatma (`BASLAT-LINGUA-AI.bat`)
1. İndirdiğiniz `lingua-ai-windows-desktop.zip` dosyasına **sağ tıklayıp → Tümünü Ayıkla (Extract All)** seçin (ör. `C:\LINGUA-AI`). *(ZIP penceresinin içinden doğrudan çift tıklamayın.)*
2. Bilgisayarınızda **Node.js LTS** (`https://nodejs.org`) kurulu olsun.
3. Çıkardığınız klasörün en üstündeki **`BASLAT-LINGUA-AI.bat`** dosyasına çift tıklayın.
4. İlk açılışta paketleri hazırlar, ardından LINGUA AI'yı bağımsız masaüstü uygulama penceresinde açar.

## 3. Gerçek `.exe` Kurulum / Taşınabilir Uygulama Oluşturma (`EXE-OLUSTUR.bat`)
1. ZIP'i çıkardığınız klasörün en üstündeki **`EXE-OLUSTUR.bat`** dosyasına çift tıklayın.
2. İşlem tamamlandığında `release\` klasöründe iki dosya oluşur:
   - **`LINGUA-AI-1.0.0-nsis.exe`** — Normal Windows kurulum dosyası (Masaüstü ve Başlat Menüsü kısayolu oluşturur).
   - **`LINGUA-AI-Portable-1.0.0.exe`** — Kurulumsuz taşınabilir `.exe`.
3. Masaüstü modunda oluşturulan toplu görsel çıktıları otomatik olarak `Belgeler\LINGUA-AI-Ciktilar` klasörüne kaydedilir.
4. Uygulama kapatıldığında sağ alttaki **sistem tepsisinde** çalışmaya devam edebilir; tamamen kapatmak için tepsi simgesine sağ tıklayıp **Çıkış** seçin.

## 4. Tarayıcı Eklentisi (Chrome / Edge / Firefox)
- Çıkardığınız klasörde **`extension\`** klasörü bulunur.
- **Chrome / Edge**: `chrome://extensions` veya `edge://extensions` → **Geliştirici modu** → **Paketlenmemiş öğe yükle** → `extension` klasörünü seçin.
- **Firefox**: `about:debugging#/runtime/this-firefox` → **Geçici Eklenti Yükle** → `extension\manifest.json` dosyasını seçin.
- Toplu fotoğraf çevirisi için eklentide **Araçlar → Toplu Fotoğraf (100+)** bölümünü açabilirsiniz.

## 5. GitHub Actions ile Otomatik `.exe` Derleme
Bu paketteki `.github/workflows/build-windows.yml` dosyası sayesinde kodu bir GitHub deposuna yükleyip **Actions → Build Windows Desktop EXE → Run workflow** diyerek kendi bilgisayarınıza Electron kurmadan bulutta `.exe` üretebilirsiniz.
