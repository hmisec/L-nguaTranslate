# LINGUA AI — Firefox & Chrome Akıllı Çeviri Uzantısı

**LINGUA AI**, metinleri, görsellerdeki yazıları (OCR), ekran görüntülerini, PDF belgelerini ve tüm web sayfalarını tek tıkla çeviren, tamamen Türkçe arayüzlü, Manifest V3 uyumlu bir tarayıcı uzantısıdır.

Ana çeviri motoru olarak **LibreTranslate API** kullanır; kendi yerel/özel LibreTranslate sunucunuzda kota sınırı olmadan çalışır.

## 1. Firefox'a Kurulum (`about:debugging`)

1. `lingua-ai-firefox.zip` dosyasını bilgisayarınızda bir klasöre çıkartın (ör. `LINGUA-AI-Firefox`).
2. Firefox adres çubuğuna **`about:debugging#/runtime/this-firefox`** yazıp Enter'a basın.
3. **"Geçici Eklenti Yükle..." (Load Temporary Add-on...)** düğmesine tıklayın.
4. Klasörün içindeki **`manifest.json`** dosyasını seçin.
5. LINGUA AI simgesi araç çubuğunda belirecektir. Simgeyi araç çubuğuna sabitleyebilirsiniz.

> Not: Kalıcı kurulum için uzantıyı `web-ext sign` veya Mozilla Add-ons (AMO) geliştirici paneli üzerinden imzalayabilirsiniz.

## 2. Chrome / Edge / Brave'e Kurulum

1. `lingua-ai-chrome.zip` dosyasını bilgisayarınızda bir klasöre çıkartın.
2. Chrome adres çubuğuna **`chrome://extensions`** yazıp Enter'a basın.
3. Sağ üstteki **Geliştirici modu (Developer mode)** anahtarını açın.
4. **"Paketlenmemiş öğe yükle" (Load unpacked)** düğmesine tıklayın ve klasörü seçin.

## 3. Çoklu API Öncelik ve Otomatik Yedekleme Zinciri

Güvenlik nedeniyle uzantının kaynak kodunda hiçbir API anahtarı **bulunmaz**. Uzantı en iyi motordan başlayarak kotası doldukça otomatik olarak sıradakine geçer:

1. **DeepL API (1. Öncelik — En Doğal Çeviri):** Ücretsiz planda aylık 500.000 karakter verir. `:fx` ile biten anahtarlar otomatik `api-free.deepl.com` adresine gider. Birden fazla anahtar eklerseniz (her satıra bir tane) biri bitince otomatik diğerine geçer.
2. **MyMemory API (2. Öncelik — Ücretsiz Yedek):** DeepL yoksa veya kotası dolduysa devreye girer. API anahtarı veya e-posta adresi (`de` parametresi — günlük 50.000 karakter ücretsiz) girebilirsiniz; uzun metinler otomatik 440 baytlık parçalara bölünür.
3. **LibreTranslate (3. Öncelik — Kotasız Son Yedek):** Yerel Docker sunucunuz (`http://127.0.0.1:5000`) anahtarsız ve sınırsız son yedek olarak çalışır. Görsel OCR işlemleri uzantı içindeki yerel **Tesseract.js OCR** ile kotasız yapılır.

Tüm API anahtarları tarayıcının yerleşik **Web Crypto API** motoruyla **PBKDF2 (SHA-256, 100.000 iterasyon)** + **AES-GCM 256-bit** ile şifrelenip yalnızca cihazınızdaki `browser.storage.local` alanında saklanır.

## 4. Klavye Kısayolları

- **`Alt+T`**: Hızlı çeviri panelini açar.
- **`Alt+S`**: Ekran görüntüsü bölge seçimini başlatır.
- **`Alt+P`**: Aktif web sayfasını çevirir / orijinaline döndürür.

## 5. Özellikler ve Optimizasyonlar

- **Otomatik Kota Geçişli 3'lü Motor Zinciri**: DeepL (`456`/`429`) → MyMemory (`429`) → LibreTranslate kesintisiz geçiş + soğuma süresi takibi
- **55+ Dil ve Otomatik Algılama** (tekrarları eleyen toplu çeviri + 500 kayıtlık LRU metin önbelleği)
- **Gelişmiş Otomatik Font Küçültme & Ölçeklendirme**: Kelime ortasından bölmeden `0.2px` (DOM) / `0.3px` (Canvas) hassasiyetli ikili arama, dinamik satır yüksekliği ve kardeş konuşma balonlarında medyan font dengeleme
- **Hızlı Ekran Görüntüsü & OCR**: Algısal `8×8 dHash` görsel önbelleği, küçük kırpmaları 2× büyütme + 1280px JPEG sıkıştırma, `requestAnimationFrame` akıcı seçim kutusu ve hızlı JPEG sekme yakalama
- **Yerinde Görsel Çevirisi**: Sağ tık → *"Görseli LINGUA AI ile Çevir (Üzerinde Göster)"* ile yeni sayfa açmadan doğrudan görselin üzerinde çeviri katmanı
- **Tüm Web Sayfası Çevirisi**: Sayfa yapısını korur, `MutationObserver` ile dinamik içerikleri takip eder, tek tıkla orijinaline döner
- **PDF Çevirisi, Sözlük, Geçmiş & Favoriler**: Arama, filtreleme, kopyalama ve sesli okuma (TTS)

## 6. Dosya Yapısı

- `manifest.json` — Firefox MV3 bildirimi (`browser_specific_settings.gecko`)
- `manifest.chrome.json` — Chrome MV3 bildirimi (Chrome ZIP paketinde otomatik `manifest.json` olur)
- `browser-polyfill.js` — Firefox `browser.*` & Chrome `chrome.*` uyumluluk katmanı
- `service-worker.js` — Chrome MV3 service worker giriş noktası
- `background.js` — Sağ tık menüleri, kısayollar, hızlı ekran yakalama ve `dHash` önbelleği
- `content.js` / `content.css` — Yerinde görsel katmanı, otomatik font küçültme ve `rAF` bölge kırpma
- `deepl-service.js` — Free/Pro otomatik algılamalı, çoklu anahtarlı ve kota kontrollü DeepL istemcisi
- `mymemory-service.js` — Otomatik parçalama (440 bayt), anahtar/e-posta ve kota algılamalı MyMemory istemcisi
- `libre-service.js` — Retry, LRU önbellek ve AES-GCM kasalı LibreTranslate REST istemcisi
- `router-service.js` — Soğuma süreli otomatik geçiş yönlendiricisi (DeepL → MyMemory → LibreTranslate)
- `ocr-service.js` — Uzantı içi yerel kotasız Tesseract.js OCR servisi
- `translation.js` — Akıllı yönlendirmeli 55+ dil çeviri motoru, sözlük ve TTS
- `image-translation.js` — Yerel Tesseract.js OCR, `dHash` ve 3 aşamalı Canvas çizimi
- `screenshot.js` — Ekran bölgesi yakalama ve kırpma
- `pdf-translation.js` — PDF belge çevirisi ve dışa aktarma
- `popup.html` / `popup.css` / `popup.js` — Hızlı açılır pencere arayüzü
- `options.html` / `options.css` / `options.js` — Tam kontrol paneli, canlı motor durumu ve şifreli ayarlar
- `icons/` — 16x16, 48x48, 128x128 PNG simgeler
