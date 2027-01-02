/**
 * LINGUA AI — Gelişmiş Görsel Çeviri & OCR Modülü
 * - Görselleri göndermeden önce makul boyuta (1280px JPEG) küçülterek 3-5x hız sağlar.
 * - Piksel tabanlı konuşma balonu algılama ile dar/kaymış kutuları balonun gerçek merkezine ve genişliğine yayar.
 * - Kelime ortasından bölme yapmadan çok satırlı sözcük kaydırma + binary-search otomatik font küçültme uygular.
 */
(function (root) {
  'use strict';

  const MAX_IMAGE_DIM = 1800;
  const JPEG_QUALITY = 0.94;

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Dosya okunamadı.'));
      reader.readAsDataURL(file);
    });
  }

  function parseDataUrl(dataUrl) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(String(dataUrl || ''));
    if (!match) throw new Error('Geçersiz görsel veri biçimi.');
    return { mimeType: match[1], base64: match[2] };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function rgbToHex(r, g, b) {
    const to = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
  }

  function colorDist(r1, g1, b1, r2, g2, b2) {
    return Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
  }

  function luminance(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  /**
   * Görsel piksellerinden konuşma balonu/düz arka plan sınırlarını <2ms içinde analiz eder.
   * Dar veya sağa/sola kaymış Gemini kutularını balonun gerçek geniş merkezine oturtur.
   */
  function createBubbleDetector(imgSource) {
    try {
      if (typeof document === 'undefined' || !imgSource) return null;
      const nw = imgSource.naturalWidth || imgSource.width || 0;
      const nh = imgSource.naturalHeight || imgSource.height || 0;
      if (nw < 24 || nh < 24) return null;

      const scale = Math.min(1, 420 / Math.max(nw, nh));
      const sw = Math.max(16, Math.round(nw * scale));
      const sh = Math.max(16, Math.round(nh * scale));
      const c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(imgSource, 0, 0, sw, sh);
      const data = ctx.getImageData(0, 0, sw, sh).data;

      function pixelAt(x, y) {
        const ix = clamp(Math.round(x), 0, sw - 1);
        const iy = clamp(Math.round(y), 0, sh - 1);
        const idx = (iy * sw + ix) * 4;
        return [data[idx], data[idx + 1], data[idx + 2]];
      }

      function analyzeBox(rawBox, hintBubble) {
        if (!Array.isArray(rawBox) || rawBox.length !== 4) return null;
        const [rawY1, rawX1, rawY2, rawX2] = rawBox;
        const padOrig = 10; // 0-1000 uzayında %1 güvenlik payı
        const coverFallback = [
          clamp(rawY1 - padOrig, 0, 1000),
          clamp(rawX1 - padOrig, 0, 1000),
          clamp(rawY2 + padOrig, 0, 1000),
          clamp(rawX2 + padOrig, 0, 1000),
        ];

        const x1 = clamp(Math.floor((rawX1 / 1000) * sw), 0, sw - 1);
        const y1 = clamp(Math.floor((rawY1 / 1000) * sh), 0, sh - 1);
        const x2 = clamp(Math.ceil((rawX2 / 1000) * sw), x1 + 1, sw - 1);
        const y2 = clamp(Math.ceil((rawY2 / 1000) * sh), y1 + 1, sh - 1);
        const bw = x2 - x1;
        const bh = y2 - y1;
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;

        // Kutu içindeki baskın arka plan rengini bul (konuşma balonu beyazı/siyahı vs.)
        const buckets = new Map();
        const stepX = Math.max(1, Math.floor(bw / 20));
        const stepY = Math.max(1, Math.floor(bh / 20));
        let total = 0;
        for (let y = y1; y <= y2; y += stepY) {
          for (let x = x1; x <= x2; x += stepX) {
            const [r, g, b] = pixelAt(x, y);
            const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
            let entry = buckets.get(key);
            if (!entry) {
              entry = { count: 0, r: 0, g: 0, b: 0 };
              buckets.set(key, entry);
            }
            entry.count++;
            entry.r += r;
            entry.g += g;
            entry.b += b;
            total++;
          }
        }

        let best = null;
        for (const entry of buckets.values()) {
          if (!best || entry.count > best.count) best = entry;
        }
        if (!best || total === 0) return null;

        const bgR = best.r / best.count;
        const bgG = best.g / best.count;
        const bgB = best.b / best.count;
        const bgRatio = best.count / total;
        const bgLum = luminance(bgR, bgG, bgB);
        const bgSat = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);
        const bgHex = rgbToHex(bgR, bgG, bgB);
        const textHex = bgLum > 148 ? '#111827' : '#f8fafc';

        const looksSolid = bgRatio >= 0.42;
        const isNeutralBubbleColor = (bgLum > 220 || bgLum < 36) && bgSat < 30;
        const looksBubbleCandidate =
          (hintBubble && bgRatio >= 0.45 && isNeutralBubbleColor) ||
          (bgRatio >= 0.58 && isNeutralBubbleColor);

        if (!looksBubbleCandidate) {
          return {
            detected: false,
            isBubble: false,
            coverBox: coverFallback,
            textBox: coverFallback,
            bgColor: looksSolid ? bgHex : null,
            textColor: looksSolid ? textHex : null,
          };
        }

        // Harf çizgisini atla (maks 3px); ince siyah kutu/balon kenarını ASLA atlama!
        const tol = 46;
        const maxBridge = 3;
        const isBg = (x, y) => {
          if (x < 0 || x >= sw || y < 0 || y >= sh) return false;
          const [r, g, b] = pixelAt(x, y);
          return colorDist(r, g, b, bgR, bgG, bgB) <= tol;
        };

        function scanRay(sx, sy, dx, dy, maxDist) {
          let lastGoodX = sx;
          let lastGoodY = sy;
          let hitBorder = false;
          for (let d = 1; d <= maxDist; d++) {
            const nx = Math.round(sx + dx * d);
            const ny = Math.round(sy + dy * d);
            if (nx <= 0 || nx >= sw - 1 || ny <= 0 || ny >= sh - 1) {
              return { x: nx, y: ny, dist: d, hitEdge: true };
            }
            if (isBg(nx, ny)) {
              lastGoodX = nx;
              lastGoodY = ny;
              continue;
            }
            if (!isBg(nx + dx, ny + dy)) {
              hitBorder = true;
              break;
            }
            let bridged = false;
            for (let g = 1; g <= maxBridge; g++) {
              const bx = Math.round(sx + dx * (d + g));
              const by = Math.round(sy + dy * (d + g));
              if (bx <= 0 || bx >= sw - 1 || by <= 0 || by >= sh - 1) break;
              if (
                isBg(bx, by) &&
                isBg(bx + dx, by + dy) &&
                isBg(bx + dx * 2, by + dy * 2)
              ) {
                d += g;
                lastGoodX = bx;
                lastGoodY = by;
                bridged = true;
                break;
              }
            }
            if (!bridged) {
              hitBorder = true;
              break;
            }
          }
          const dist = Math.hypot(lastGoodX - sx, lastGoodY - sy);
          return { x: lastGoodX, y: lastGoodY, dist, hitEdge: !hitBorder };
        }

        let seedX = cx;
        let seedY = cy;
        if (!isBg(seedX, seedY)) {
          outer: for (let r = 1; r <= Math.max(bw, bh) * 0.35; r += 2) {
            const candidates = [
              [cx + r, cy], [cx - r, cy], [cx, cy + r], [cx, cy - r],
            ];
            for (const [tx, ty] of candidates) {
              if (isBg(tx, ty)) {
                seedX = tx;
                seedY = ty;
                break outer;
              }
            }
          }
        }

        const maxScanX = Math.min(Math.round(sw * 0.24), Math.max(Math.round(bw * 0.9), 36));
        const maxScanY = Math.min(Math.round(sh * 0.22), Math.max(Math.round(bh * 0.9), 28));

        const hL = scanRay(seedX, seedY, -1, 0, maxScanX);
        const hR = scanRay(seedX, seedY, 1, 0, maxScanX);
        const vU = scanRay(seedX, seedY, 0, -1, maxScanY);
        const vD = scanRay(seedX, seedY, 0, 1, maxScanY);

        if ((hL.hitEdge && hR.hitEdge) || (vU.hitEdge && vD.hitEdge)) {
          return {
            detected: false,
            isBubble: false,
            coverBox: coverFallback,
            textBox: coverFallback,
            bgColor: bgHex,
            textColor: textHex,
          };
        }

        const bubbleLeft = hL.hitEdge ? Math.max(x1 - 4, 0) : hL.x;
        const bubbleRight = hR.hitEdge ? Math.min(x2 + 4, sw - 1) : hR.x;
        const bubbleTop = vU.hitEdge ? Math.max(y1 - 4, 0) : vU.y;
        const bubbleBottom = vD.hitEdge ? Math.min(y2 + 4, sh - 1) : vD.y;

        const bubbleW = bubbleRight - bubbleLeft;
        const bubbleH = bubbleBottom - bubbleTop;
        if (bubbleW < Math.max(16, bw * 0.8) || bubbleH < Math.max(14, bh * 0.8) || bubbleW > bw * 1.9 || bubbleH > bh * 2.1) {
          return {
            detected: false,
            isBubble: false,
            coverBox: coverFallback,
            textBox: coverFallback,
            bgColor: bgHex,
            textColor: textHex,
          };
        }

        // Köşeler de aynı arka plan rengindeyse dikdörtgen anlatım kutusudur; değilse oval konuşma balonudur
        const cornerInsetX = Math.max(2, bubbleW * 0.1);
        const cornerInsetY = Math.max(2, bubbleH * 0.12);
        const cornersBg =
          (isBg(bubbleLeft + cornerInsetX, bubbleTop + cornerInsetY) ? 1 : 0) +
          (isBg(bubbleRight - cornerInsetX, bubbleTop + cornerInsetY) ? 1 : 0) +
          (isBg(bubbleLeft + cornerInsetX, bubbleBottom - cornerInsetY) ? 1 : 0) +
          (isBg(bubbleRight - cornerInsetX, bubbleBottom - cornerInsetY) ? 1 : 0);
        const isActuallyOval = cornersBg <= 2;

        const padX = isActuallyOval ? bubbleW * 0.09 : bubbleW * 0.04;
        const padY = isActuallyOval ? bubbleH * 0.12 : bubbleH * 0.06;
        const safeL = bubbleLeft + padX;
        const safeR = bubbleRight - padX;
        const safeT = bubbleTop + padY;
        const safeB = bubbleBottom - padY;

        const textBox = [
          clamp((safeT / sh) * 1000, 0, 1000),
          clamp((safeL / sw) * 1000, 0, 1000),
          clamp((safeB / sh) * 1000, 0, 1000),
          clamp((safeR / sw) * 1000, 0, 1000),
        ];

        const coverBox = [
          clamp(Math.min(coverFallback[0], (bubbleTop / sh) * 1000 + 2), 0, 1000),
          clamp(Math.min(coverFallback[1], (bubbleLeft / sw) * 1000 + 2), 0, 1000),
          clamp(Math.max(coverFallback[2], (bubbleBottom / sh) * 1000 - 2), 0, 1000),
          clamp(Math.max(coverFallback[3], (bubbleRight / sw) * 1000 - 2), 0, 1000),
        ];

        return {
          detected: true,
          isBubble: isActuallyOval,
          coverBox,
          textBox,
          bgColor: bgHex,
          textColor: textHex,
        };
      }

      return { analyzeBox };
    } catch (_) {
      return null;
    }
  }

  /**
   * 8×8 algısal fark özeti (dHash) — <0.5ms içinde aynı/benzer ekran görüntülerini
   * önbellekten 0ms'de döndürmeyi sağlar.
   */
  async function computeImageDHash(dataUrl) {
    try {
      const w = 9;
      const h = 8;
      let pixels = null;
      if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
        pixels = await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(ctx.getImageData(0, 0, w, h).data);
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        });
      } else if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        const c = new OffscreenCanvas(w, h);
        const ctx = c.getContext('2d');
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close();
        pixels = ctx.getImageData(0, 0, w, h).data;
      }
      if (!pixels) return '';
      let bits = '';
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w - 1; x++) {
          const i1 = (y * w + x) * 4;
          const i2 = (y * w + x + 1) * 4;
          const l1 = 0.299 * pixels[i1] + 0.587 * pixels[i1 + 1] + 0.114 * pixels[i1 + 2];
          const l2 = 0.299 * pixels[i2] + 0.587 * pixels[i2 + 1] + 0.114 * pixels[i2 + 2];
          bits += l1 > l2 ? '1' : '0';
        }
      }
      let hex = '';
      for (let i = 0; i < bits.length; i += 4) {
        hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
      }
      return hex;
    } catch (_) {
      return '';
    }
  }

  /**
   * Küçük ekran kırpmalarını OCR keskinliği için büyütür, büyük görselleri 1280px JPEG'e sıkıştırır.
   */
  async function optimizeImageDataUrl(dataUrl) {
    try {
      const computeTargetSize = (w, h) => {
        const maxSide = Math.max(w, h);
        let scale = 1;
        if (maxSide > MAX_IMAGE_DIM) {
          scale = MAX_IMAGE_DIM / maxSide;
        } else if (maxSide < 520 && maxSide > 40) {
          // Çok küçük ekran kırpmalarını net OCR için 1.6x-2x büyüt
          scale = Math.min(2, 760 / maxSide);
        }
        return {
          scale,
          tw: Math.max(1, Math.round(w * scale)),
          th: Math.max(1, Math.round(h * scale)),
        };
      };

      if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
        return await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            const w = img.naturalWidth || img.width;
            const h = img.naturalHeight || img.height;
            if (!w || !h) return resolve(dataUrl);
            const { scale, tw, th } = computeTargetSize(w, h);
            if (Math.abs(scale - 1) < 0.01 && dataUrl.length < 360000) return resolve(dataUrl);
            const canvas = document.createElement('canvas');
            canvas.width = tw;
            canvas.height = th;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(dataUrl);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, tw, th);
            resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY));
          };
          img.onerror = () => resolve(dataUrl);
          img.src = dataUrl;
        });
      }
      if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        const { scale, tw, th } = computeTargetSize(bmp.width, bmp.height);
        if (Math.abs(scale - 1) < 0.01 && blob.size < 300000) {
          bmp.close();
          return dataUrl;
        }
        const canvas = new OffscreenCanvas(tw, th);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bmp, 0, 0, tw, th);
        bmp.close();
        const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
        const buf = new Uint8Array(await outBlob.arrayBuffer());
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < buf.length; i += chunk) {
          bin += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
        }
        return 'data:image/jpeg;base64,' + btoa(bin);
      }
    } catch (_) {
      // Sıkıştırma başarısız olursa orijinal veriyi kullan
    }
    return dataUrl;
  }

  async function translateImageDataUrl(dataUrl, targetLang = 'tr', style = 'dogal', options = {}) {
    const smartBubbleDetect = options.smartBubbleDetect !== false;
    const skipWatermarks = options.skipWatermarks !== false;
    const detectExtraText = Boolean(options.detectExtraText);
    const bubbleEngine = root.LinguaBubbleEngine || null;

    const optimized = await optimizeImageDataUrl(dataUrl);
    const tgtName = root.LinguaTranslator
      ? root.LinguaTranslator.getLanguageName(targetLang)
      : targetLang;
    const libreCfg = root.LinguaLibre ? await root.LinguaLibre.getConfig() : null;
    const ocrLang = (libreCfg && libreCfg.ocrLang) || 'eng';

    let detectedLangCode = 'auto';
    let detectedLangName = 'Otomatik';
    let rawBlocks = [];
    let extractedFallback = '';
    let ocrEngineUsed = '';

    // 1. Öncelik (En yüksek kalite): Aktif Gemini API anahtarı varsa Vision OCR dene; kota doluysa sıradaki anahtara geç
    if (root.LinguaGemini && root.LinguaRouter && typeof root.LinguaRouter.getAvailableGeminiOcrKeys === 'function') {
      const geminiSlots = await root.LinguaRouter.getAvailableGeminiOcrKeys();
      if (geminiSlots.length > 0) {
        const { mimeType, base64 } = parseDataUrl(optimized);
        const prompt = `Bu görseldeki TÜM konuşma/düşünce balonlarındaki metinleri yüksek doğrulukla oku ve kaynak dili algıla.

KURALLAR:
1. Bir konuşma balonu, düşünce balonu veya çok satırlı paragrafı ASLA satır satır bölme; her balonu TEK blok yap.
2. Konuşma balonlarında "box" (0-1000 arası [ymin, xmin, ymax, xmax]), metnin yatay ve ortalı yayılabileceği TAM GENİŞ İÇ ALANI kapsasın.
3. "bgColor" baskın arka plan hex (beyaz balon için "#ffffff"), "textColor" yüksek kontrastlı yazı rengi hex (ör. "#111827") olsun.
4. "isBubble": Konuşma/düşünce balonuysa true, düz metin/tabela/afiş ise false.
5. Köşe filigranlarını, site URL'lerini, SubscribeStar/Patreon/Comics logolarını ve sanatçı imzalarını ATLA.
6. Arka plan desenlerini veya okunmayan sembolleri UYDURMA; yalnızca net okunabilen gerçek metinleri döndür.

Sadece geçerli JSON döndür:
{
  "detectedLangCode": "en",
  "detectedLangName": "İngilizce",
  "blocks": [
    {
      "original": "Tam konuşma balonu metni",
      "box": [120, 140, 320, 460],
      "bgColor": "#ffffff",
      "textColor": "#111827",
      "isBubble": true
    }
  ]
}`;
        for (const slot of geminiSlots) {
          try {
            const raw = await root.LinguaGemini.generate({
              systemInstruction:
                'Yüksek doğruluklu çizgi roman OCR ve konuşma balonu çıkarıcısısın. Çeviri yapma; filigranları atla, balonları tam cümle olarak JSON döndür.',
              parts: [
                { inlineData: { mimeType, data: base64 } },
                { text: prompt },
              ],
              responseMimeType: 'application/json',
              fastMode: true,
              apiKeyOverride: slot.key,
              noRetryOnQuota: true,
            });
            const parsed = root.LinguaGemini.safeParseJson(raw);
            detectedLangCode = parsed.detectedLangCode || 'auto';
            detectedLangName = parsed.detectedLangName || 'Otomatik';
            rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
            if (skipWatermarks && bubbleEngine) {
              rawBlocks = rawBlocks.filter((b) => !bubbleEngine.isLikelyWatermarkOrLogo(b.original, b.box));
            }
            ocrEngineUsed = slot.total > 1 ? `gemini-ocr-#${slot.index}` : 'gemini-ocr';
            break;
          } catch (err) {
            await root.LinguaRouter.markCooldown(slot.slotId, err);
          }
        }
      }
    }

    // 2. Akıllı Yerel Balon OCR (Kotasız & sınırsız): Önce balonları tek tek kesip büyüterek PSM 6 ile oku!
    if (!ocrEngineUsed && smartBubbleDetect && bubbleEngine && root.LinguaOcr && typeof root.LinguaOcr.recognizeBubbleCrop === 'function' && typeof document !== 'undefined' && typeof Image !== 'undefined') {
      try {
        const imgEl = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Görsel yüklenemedi.'));
          el.src = dataUrl;
        });
        const bubbles = bubbleEngine.detectSpeechBubblesForOcr(imgEl, {
          maxBubbles: 24,
          rtl: ocrLang === 'jpn',
        });
        if (bubbles.length > 0) {
          for (const rb of bubbles) {
            const cropRes = await root.LinguaOcr.recognizeBubbleCrop(rb.cropDataUrl, ocrLang);
            const cleaned = bubbleEngine.cleanComicOcrText((cropRes && cropRes.text) || '');
            const letterCount = (cleaned.match(/[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g) || []).length;
            if (!cleaned || letterCount < 2) continue;
            if (skipWatermarks && bubbleEngine.isLikelyWatermarkOrLogo(cleaned, rb.box)) continue;
            rawBlocks.push({
              original: cleaned,
              box: rb.box,
              bgColor: rb.bgColor || '#ffffff',
              textColor: rb.textColor || '#111827',
              isBubble: true,
            });
          }
          if (rawBlocks.length > 0) {
            detectedLangCode = root.LinguaOcr.ocrLangToLibreHint(ocrLang) || 'auto';
            detectedLangName = root.LinguaOcr.ocrLangToNameTr(ocrLang) || 'Otomatik';
            ocrEngineUsed = `balon-ocr(${ocrLang})`;
          }
        }
      } catch (_) {
        // Balon kırpma başarısız olursa tam görsel yerel OCR'a düş
      }
    }

    // 3. Yedek: Hiç balon bulunamadıysa veya ek metin taraması açıksa tam görsel Tesseract.js OCR (PSM 11)
    if ((rawBlocks.length === 0 || detectExtraText) && root.LinguaOcr && typeof root.LinguaOcr.recognizeBlocks === 'function') {
      const ocrRes = await root.LinguaOcr.recognizeBlocks(optimized, ocrLang);
      if (rawBlocks.length === 0) {
        detectedLangCode = ocrRes.detectedLangCode || 'auto';
        detectedLangName = ocrRes.detectedLangName || 'Otomatik';
        extractedFallback = String(ocrRes.extractedText || '').trim();
        ocrEngineUsed = `tesseract.js(${ocrLang})`;
      }
      const extraBlocks = Array.isArray(ocrRes.blocks) ? ocrRes.blocks : [];
      for (const eb of extraBlocks) {
        const cleaned = bubbleEngine
          ? bubbleEngine.cleanComicOcrText(eb.original || '')
          : String(eb.original || '').trim();
        if (!cleaned) continue;
        if (skipWatermarks && bubbleEngine && bubbleEngine.isLikelyWatermarkOrLogo(cleaned, eb.box)) {
          continue;
        }
        const overlaps =
          bubbleEngine &&
          rawBlocks.some((rb) => bubbleEngine.boxOverlapRatio(rb.box, eb.box) >= 0.25);
        if (!overlaps) {
          rawBlocks.push({ ...eb, original: cleaned });
        }
      }
    }

    if (rawBlocks.length === 0 && !extractedFallback) {
      return {
        detectedLangCode,
        detectedLangName: 'Metin Bulunamadı',
        extractedText: '',
        translatedText: '',
        targetLangName: tgtName,
        style,
        blocks: [],
        engine: ocrEngineUsed || 'tesseract.js',
      };
    }

    const originals =
      rawBlocks.length > 0
        ? rawBlocks.map((b) => String((b && b.original) || '').trim())
        : [extractedFallback];

    let translatedList = originals;
    let translateEngine = 'libretranslate';
    if (originals.some(Boolean)) {
      if (root.LinguaRouter && typeof root.LinguaRouter.translateBatch === 'function') {
        const routed = await root.LinguaRouter.translateBatch(
          originals,
          targetLang,
          detectedLangCode || 'auto',
          style
        );
        translatedList = routed.translations || originals;
        translateEngine = routed.engine || translateEngine;
      } else if (root.LinguaLibre) {
        translatedList = await root.LinguaLibre.translateBatch(
          originals,
          targetLang,
          detectedLangCode || 'auto'
        );
      }
    }

    // İsteğe bağlı AI Bağlam & OCR Düzeltme (tüm sahne balonlarını birlikte düzeltir)
    const geminiCfg = root.LinguaGemini && typeof root.LinguaGemini.getConfig === 'function'
      ? await root.LinguaGemini.getConfig()
      : null;
    const wantRefine =
      typeof options.contextCorrection === 'boolean'
        ? options.contextCorrection
        : Boolean(geminiCfg && geminiCfg.contextCorrection);
    const activeTone = options.aiTone || (geminiCfg && geminiCfg.aiTone) || 'cizgi-roman-konusma';

    if (
      wantRefine &&
      originals.some(Boolean) &&
      root.LinguaGemini &&
      typeof root.LinguaGemini.refineNovelBatch === 'function'
    ) {
      try {
        const refined = await root.LinguaGemini.refineNovelBatch(
          originals,
          translatedList,
          targetLang,
          detectedLangCode || 'auto',
          style,
          { ...(geminiCfg || {}), aiTone: activeTone, contextCorrection: true }
        );
        if (Array.isArray(refined) && refined.length === originals.length) {
          translatedList = refined;
          translateEngine += `+ai-duzelt(${activeTone})`;
        }
      } catch (_) {
        // AI düzeltme kullanılamazsa taslak çeviriyi koru
      }
    }

    const blocks = rawBlocks.map((b, i) => ({
      ...b,
      original: originals[i],
      translated: String(translatedList[i] || originals[i] || '').trim(),
    }));

    return {
      detectedLangCode,
      detectedLangName,
      extractedText: originals.filter(Boolean).join('\n'),
      translatedText: translatedList.filter(Boolean).join('\n'),
      targetLangName: tgtName,
      style,
      blocks,
      engine: `${ocrEngineUsed || 'ocr'} → ${translateEngine}`,
    };
  }

  /**
   * Kelime ortasından bölme yapmadan satırlara ayırır.
   * Eğer allowBreakWord === false ise herhangi bir kelime sığmadığında null döndürür (font küçülsün).
   */
  function wrapLines(ctx, text, maxWidth, allowBreakWord) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const lines = [];
    let current = '';
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (!allowBreakWord && ctx.measureText(word).width > maxWidth + 0.5) {
        return null;
      }
      const test = current ? current + ' ' + word : word;
      if (ctx.measureText(test).width <= maxWidth + 0.5) {
        current = test;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width > maxWidth + 0.5) {
          let part = '';
          for (const ch of word) {
            if (ctx.measureText(part + ch).width > maxWidth && part) {
              lines.push(part);
              part = ch;
            } else {
              part += ch;
            }
          }
          current = part;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function lineHeightForFont(size) {
    if (size < 9.5) return 1.09;
    if (size < 11.5) return 1.14;
    if (size < 16) return 1.2;
    if (size < 26) return 1.18;
    return 1.14;
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [255, 255, 255];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function renderTranslatedCanvas(imageEl, blocks, canvas) {
    const w = imageEl.naturalWidth || imageEl.width;
    const h = imageEl.naturalHeight || imageEl.height;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(imageEl, 0, 0, w, h);
    if (!blocks || blocks.length === 0) return;

    const bubbleEngine = root.LinguaBubbleEngine || null;
    if (!bubbleEngine || typeof bubbleEngine.buildBubbleCleanMask !== 'function') {
      return;
    }

    const srcImgData = ctx.getImageData(0, 0, w, h);
    const srcCopy = new Uint8ClampedArray(srcImgData.data);
    const outImgData = ctx.createImageData(w, h);
    outImgData.data.set(srcCopy);

    const fontFamily = "'Segoe UI', system-ui, -apple-system, sans-serif";
    const prepared = [];

    blocks.forEach((b) => {
      if (!b || !Array.isArray(b.box) || b.box.length !== 4) return;
      const mask = bubbleEngine.buildBubbleCleanMask(srcCopy, w, h, b.box, {
        hintBubble: Boolean(b.isBubble),
        maskPadding: b.maskPadding || 0,
        forceRect: Boolean(b.forceRect),
      });

      const isBubble = Boolean(mask.isBubble || b.isBubble);
      const bgColor = mask.bgColor || b.bgColor || '#ffffff';
      const textColor = mask.textColor || b.textColor || '#111827';
      const textBox = mask.textBox;

      const tx = Math.max(0, (textBox[1] / 1000) * w);
      const ty = Math.max(0, (textBox[0] / 1000) * h);
      const tw = Math.min(w - tx, Math.max(24, ((textBox[3] - textBox[1]) / 1000) * w));
      const th = Math.min(h - ty, Math.max(18, ((textBox[2] - textBox[0]) / 1000) * h));
      const padX = isBubble ? Math.max(3, tw * 0.025) : Math.max(3, tw * 0.03);
      const padY = isBubble ? Math.max(3, th * 0.035) : Math.max(2, th * 0.03);
      const innerW = Math.max(18, tw - padX * 2);
      const innerH = Math.max(16, th - padY * 2);
      const text = String(b.translated || b.original || '').trim();
      const weight = isBubble ? '700' : '600';

      const maxFont = Math.min(46, Math.max(11, Math.round(h * 0.068), Math.floor(th * 0.44)));
      const minFont = 7;

      let bestSize = null;
      let bestLines = null;
      let lo = minFont;
      let hi = maxFont;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        ctx.font = `${weight} ${mid.toFixed(2)}px ${fontFamily}`;
        const lines = wrapLines(ctx, text, innerW, false);
        const lh = mid * lineHeightForFont(mid);
        if (lines && lines.length * lh <= innerH) {
          bestSize = mid;
          bestLines = lines;
          lo = mid;
        } else {
          hi = mid;
        }
        if (hi - lo < 0.3) break;
      }
      if (!bestLines || bestSize === null) {
        bestSize = minFont;
        ctx.font = `${weight} ${bestSize}px ${fontFamily}`;
        bestLines = wrapLines(ctx, text, innerW, true) || [text];
      }

      prepared.push({
        mask, isBubble, bgColor, textColor, weight,
        tx, ty, tw, th, innerW, text,
        bestSize, bestLines,
      });
    });

    // Kardeş konuşma balonlarında aşırı büyük tek kelimelik sapmaları dengede tut
    const bubbleSizes = prepared.filter((p) => p.isBubble).map((p) => p.bestSize).sort((a, b) => a - b);
    if (bubbleSizes.length >= 2) {
      const median = bubbleSizes[Math.floor(bubbleSizes.length / 2)];
      const cap = Math.max(16, median * 1.45);
      prepared.forEach((p) => {
        if (p.isBubble && p.bestSize > cap) {
          p.bestSize = cap;
          ctx.font = `${p.weight} ${cap.toFixed(2)}px ${fontFamily}`;
          p.bestLines = wrapLines(ctx, p.text, p.innerW, false) || p.bestLines;
        }
      });
    }

    // 1. Geçiş: Piksel bazlı balon temizleme maskelerini uygula (dış sahneyi ve siyah konturu bozmaz!)
    const outData = outImgData.data;
    prepared.forEach((p) => {
      const [br, bg, bb] = hexToRgb(p.bgColor);
      const { roiX, roiY, roiW, roiH, alphaMask } = p.mask;
      for (let ry = 0; ry < roiH; ry++) {
        const oy = roiY + ry;
        if (oy < 0 || oy >= h) continue;
        for (let rx = 0; rx < roiW; rx++) {
          const a = alphaMask[ry * roiW + rx];
          if (a === 0) continue;
          const ox = roiX + rx;
          if (ox < 0 || ox >= w) continue;
          const idx = (oy * w + ox) * 4;
          const f = a / 255;
          outData[idx] = Math.round(outData[idx] * (1 - f) + br * f);
          outData[idx + 1] = Math.round(outData[idx + 1] * (1 - f) + bg * f);
          outData[idx + 2] = Math.round(outData[idx + 2] * (1 - f) + bb * f);
          outData[idx + 3] = 255;
        }
      }
    });
    ctx.putImageData(outImgData, 0, 0);

    // 2. Geçiş: Çevrilmiş Türkçe metni her satırın gerçek balon genişliğinde ortalayarak çiz
    prepared.forEach((p) => {
      ctx.save();
      ctx.fillStyle = p.textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${p.weight} ${p.bestSize.toFixed(2)}px ${fontFamily}`;
      const lh = p.bestSize * lineHeightForFont(p.bestSize);
      const startY = p.ty + p.th / 2 - ((p.bestLines.length - 1) * lh) / 2;
      p.bestLines.forEach((line, idx) => {
        const lineY = startY + idx * lh;
        const span = p.mask.getRowSpanAt ? p.mask.getRowSpanAt(lineY) : null;
        const cx = span ? (span.left + span.right) / 2 : p.tx + p.tw / 2;
        const maxW = span ? Math.max(20, span.right - span.left) : p.innerW;
        ctx.fillText(line, cx, lineY, maxW);
      });
      ctx.restore();
    });
  }

  function downloadCanvasPng(canvas, filename = 'lingua-ai-ceviri.png') {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  root.LinguaImageTranslator = {
    fileToDataUrl,
    parseDataUrl,
    computeImageDHash,
    createBubbleDetector,
    optimizeImageDataUrl,
    translateImageDataUrl,
    renderTranslatedCanvas,
    downloadCanvasPng,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
