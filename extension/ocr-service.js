/**
 * LINGUA AI — Yerel & Kotasız Tesseract.js OCR Motoru (Firefox & Chrome MV3)
 * - Paket içi vendor/tesseract dosyalarını kullanır (API anahtarı veya kota gerekmez).
 * - Gri tonlama + kontrast artırma ön işlemesi ve PSM 11 (SPARSE_TEXT) ile çizgi roman / ekran görüntülerinde
 *   arka plan dokusundan kaynaklanan sahte metinleri engeller.
 * - Kelime ve satır bazlı güvenilirlik/harf-oranı filtrelemesi uygular.
 */
(function (root) {
  'use strict';

  const OCR_LANG_TO_LIBRE = {
    eng: 'en',
    tur: 'tr',
    deu: 'de',
    fra: 'fr',
    spa: 'es',
    ita: 'it',
    por: 'pt',
    rus: 'ru',
    jpn: 'ja',
    kor: 'ko',
    chi_sim: 'zh',
    chi_tra: 'zt',
    ara: 'ar',
    nld: 'nl',
    pol: 'pl',
    ukr: 'uk',
  };

  const OCR_LANG_NAMES_TR = {
    eng: 'İngilizce',
    tur: 'Türkçe',
    deu: 'Almanca',
    fra: 'Fransızca',
    spa: 'İspanyolca',
    ita: 'İtalyanca',
    por: 'Portekizce',
    rus: 'Rusça',
    jpn: 'Japonca',
    kor: 'Korece',
    chi_sim: 'Çince',
    chi_tra: 'Çince (Geleneksel)',
    ara: 'Arapça',
    nld: 'Felemenkçe',
    pol: 'Lehçe',
    ukr: 'Ukraynaca',
  };

  const WORD_LETTER_RE = /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g;
  const GARBAGE_EDGE_RE = /^[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF"'([\])]+|[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF.!?,:;"')\]%]+$/g;

  let activeWorkerPromise = null;
  let activeWorkerLang = '';
  let ocrQueue = Promise.resolve();
  let offscreenCreating = null;

  function sanitizeOcrLang(lang) {
    const clean = String(lang || 'eng')
      .trim()
      .replace(/[^a-zA-Z0-9_+]/g, '');
    return clean || 'eng';
  }

  function ocrLangToLibreHint(lang) {
    const parts = sanitizeOcrLang(lang).split('+').filter(Boolean);
    if (parts.length !== 1) return 'auto';
    return OCR_LANG_TO_LIBRE[parts[0]] || 'auto';
  }

  function ocrLangToNameTr(lang) {
    const parts = sanitizeOcrLang(lang).split('+').filter(Boolean);
    if (parts.length === 1 && OCR_LANG_NAMES_TR[parts[0]]) {
      return OCR_LANG_NAMES_TR[parts[0]];
    }
    return 'Otomatik (Yerel OCR)';
  }

  function countLetters(str) {
    const m = String(str || '').match(WORD_LETTER_RE);
    return m ? m.length : 0;
  }

  function isValidOcrWord(wordObj) {
    const raw = String((wordObj && wordObj.text) || '').trim();
    if (!raw) return false;
    if (Number(wordObj.confidence || 0) < 42) return false;
    // Saf sembol/çizgi çöplerini ele (=, |, ~, <, >, /, –, —)
    const stripped = raw.replace(GARBAGE_EDGE_RE, '');
    if (!stripped) return false;
    const letters = countLetters(stripped);
    const digits = (stripped.match(/[0-9]/g) || []).length;
    const nonWs = stripped.replace(/\s+/g, '').length;
    if (nonWs === 0) return false;
    if (letters === 0 && digits === 0) return false;
    // Çok fazla gürültü sembolü içeren kelimeleri ele
    if ((letters + digits) / nonWs < 0.6) return false;
    // Tek karakterli garip gürültüleri ele (I, a, A, O ve rakamlar hariç)
    if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped)) return false;
    return true;
  }

  function cleanOcrLine(line, imgW) {
    const rawWords = Array.isArray(line.words) && line.words.length > 0 ? line.words : null;
    let text = '';
    let x0 = line.bbox.x0;
    let y0 = line.bbox.y0;
    let x1 = line.bbox.x1;
    let y1 = line.bbox.y1;
    let conf = Number(line.confidence || 0);

    if (rawWords) {
      const goodWords = rawWords.filter(isValidOcrWord);
      if (goodWords.length === 0) return null;
      text = goodWords
        .map((w) => String(w.text || '').trim().replace(GARBAGE_EDGE_RE, ''))
        .filter(Boolean)
        .join(' ');
      // Sadece geçerli kelimelerin dar sınır kutusunu kullan (asfalt/duvar taşmasını kes!)
      x0 = Math.min(...goodWords.map((w) => (w.bbox ? w.bbox.x0 : x0)));
      y0 = Math.min(...goodWords.map((w) => (w.bbox ? w.bbox.y0 : y0)));
      x1 = Math.max(...goodWords.map((w) => (w.bbox ? w.bbox.x1 : x1)));
      y1 = Math.max(...goodWords.map((w) => (w.bbox ? w.bbox.y1 : y1)));
      conf = goodWords.reduce((sum, w) => sum + Number(w.confidence || 0), 0) / goodWords.length;
    } else {
      text = String(line.text || '').replace(/\s+/g, ' ').trim().replace(GARBAGE_EDGE_RE, '');
    }

    text = text.replace(/\s+/g, ' ').trim();
    if (!text || conf < 58) return null;

    const rawNonWs = String(line.text || '').replace(/\s+/g, '').length;
    const rawLetters = countLetters(line.text || '');
    if (rawNonWs > 0 && !rawWords && rawLetters / rawNonWs < 0.5) return null;

    const nonWs = text.replace(/\s+/g, '').length;
    const letters = countLetters(text);
    const letterRatio = nonWs > 0 ? letters / nonWs : 0;
    if (letterRatio < 0.62) return null;

    // En az 2 harfli gerçek bir kelime içermeli
    const tokens = text.split(' ').filter(Boolean);
    const realWords = tokens.filter((t) => countLetters(t) >= 2);
    if (realWords.length === 0) return null;
    if (tokens.length === 1 && nonWs <= 2 && conf < 82) return null;

    // Çoğunluğu tek harfli rastgele token olan sahte satırları ele ("LACE WHI < T IH K 3 2 =")
    const singleCharTokens = tokens.filter((t) => t.replace(/[^a-zA-Z0-9]/g, '').length <= 1);
    if (tokens.length >= 3 && singleCharTokens.length / tokens.length > 0.5) return null;

    // Aşırı geniş / metin uzunluğuna uymayan sahte kutuları ele
    const boxW = Math.max(1, x1 - x0);
    const boxH = Math.max(1, y1 - y0);
    if (imgW > 0 && text.length <= 6 && boxW > imgW * 0.42) return null;
    if (boxH > 0 && boxW / boxH > 22 && text.length < 18) return null;

    return { text, x0, y0, x1, y1, confidence: conf };
  }

  /**
   * Gri tonlama + hafif kontrast artırma: konuşma balonu/metin kutularındaki yazıyı keskinleştirip
   * asfalt, ağaç, duvar gibi düşük kontrastlı arka plan gürültülerini baskılar.
   */
  async function preprocessImageForOcr(dataUrl) {
    try {
      let srcW = 0;
      let srcH = 0;
      let drawFn = null;
      let makeCanvas = null;

      if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
        const im = await new Promise((resolve) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => resolve(null);
          el.src = dataUrl;
        });
        if (!im) return { ocrDataUrl: dataUrl, width: 0, height: 0 };
        srcW = im.naturalWidth || im.width || 0;
        srcH = im.naturalHeight || im.height || 0;
        drawFn = (ctx, tw, th) => ctx.drawImage(im, 0, 0, tw, th);
        makeCanvas = (tw, th) => {
          const c = document.createElement('canvas');
          c.width = tw;
          c.height = th;
          return c;
        };
      } else if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        srcW = bmp.width || 0;
        srcH = bmp.height || 0;
        drawFn = (ctx, tw, th) => {
          ctx.drawImage(bmp, 0, 0, tw, th);
          bmp.close();
        };
        makeCanvas = (tw, th) => new OffscreenCanvas(tw, th);
      }

      if (!srcW || !srcH || !drawFn || !makeCanvas) {
        return { ocrDataUrl: dataUrl, width: srcW, height: srcH };
      }

      const maxSide = Math.max(srcW, srcH);
      let scale = 1;
      if (maxSide > 1800) scale = 1800 / maxSide;
      else if (maxSide < 780 && maxSide > 40) scale = Math.min(2.2, 1200 / maxSide);

      const tw = Math.max(1, Math.round(srcW * scale));
      const th = Math.max(1, Math.round(srcH * scale));
      const canvas = makeCanvas(tw, th);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return { ocrDataUrl: dataUrl, width: srcW, height: srcH };
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      drawFn(ctx, tw, th);

      // Gri tonlama + dengeli kontrast artırma (yuvarlak harfleri bozmadan okunabilirliği artırır)
      const imgData = ctx.getImageData(0, 0, tw, th);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const stretched = Math.max(0, Math.min(255, Math.round((g - 128) * 1.18 + 128)));
        d[i] = stretched;
        d[i + 1] = stretched;
        d[i + 2] = stretched;
      }
      ctx.putImageData(imgData, 0, 0);

      let outUrl = dataUrl;
      if (typeof canvas.toDataURL === 'function') {
        outUrl = canvas.toDataURL('image/png');
      } else if (typeof canvas.convertToBlob === 'function') {
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        const buf = new Uint8Array(await blob.arrayBuffer());
        let bin = '';
        for (let i = 0; i < buf.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        }
        outUrl = 'data:image/png;base64,' + btoa(bin);
      }

      return { ocrDataUrl: outUrl, width: tw, height: th };
    } catch (_) {
      return { ocrDataUrl: dataUrl, width: 0, height: 0 };
    }
  }

  function clusterOcrLines(lines, imgW, imgH) {
    if (!Array.isArray(lines) || lines.length === 0) return [];
    const safeW = imgW > 0 ? imgW : Math.max(...lines.map((l) => l.x1)) * 1.05;
    const safeH = imgH > 0 ? imgH : Math.max(...lines.map((l) => l.y1)) * 1.05;

    const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const clusters = [];

    for (const line of sorted) {
      const lineH = Math.max(8, line.y1 - line.y0);
      const lineW = Math.max(8, line.x1 - line.x0);
      const lineCx = (line.x0 + line.x1) / 2;

      let bestCluster = null;
      for (const group of clusters) {
        const last = group[group.length - 1];
        const gx0 = Math.min(...group.map((g) => g.x0));
        const gx1 = Math.max(...group.map((g) => g.x1));
        const gW = Math.max(8, gx1 - gx0);
        const gCx = (gx0 + gx1) / 2;
        const lastH = Math.max(8, last.y1 - last.y0);
        const avgH = (lineH + lastH) / 2;

        const vGap = line.y0 - last.y1;
        const overlapX = Math.min(line.x1, gx1) - Math.max(line.x0, gx0);
        const overlapRatio = overlapX / Math.max(1, Math.min(lineW, gW));
        const heightRatio = Math.max(lineH, lastH) / Math.min(lineH, lastH);
        const centerAligned = Math.abs(lineCx - gCx) <= Math.min(gW, lineW) * 0.35;

        if (
          vGap >= -avgH * 0.25 &&
          vGap <= avgH * 1.15 &&
          heightRatio <= 1.8 &&
          (overlapRatio >= 0.25 || (overlapX > 0 && centerAligned))
        ) {
          bestCluster = group;
          break;
        }
      }
      if (bestCluster) bestCluster.push(line);
      else clusters.push([line]);
    }

    const clamp = (v) => Math.max(0, Math.min(1000, Math.round(v)));
    return clusters.map((group) => {
      group.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
      const x0 = Math.min(...group.map((g) => g.x0));
      const y0 = Math.min(...group.map((g) => g.y0));
      const x1 = Math.max(...group.map((g) => g.x1));
      const y1 = Math.max(...group.map((g) => g.y1));
      const joined = group
        .map((g) => g.text)
        .join(' ')
        .replace(/-\s+/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      return {
        original: joined,
        box: [
          clamp((y0 / safeH) * 1000),
          clamp((x0 / safeW) * 1000),
          clamp((y1 / safeH) * 1000),
          clamp((x1 / safeW) * 1000),
        ],
        bgColor: '#ffffff',
        textColor: '#111827',
        // isBubble: false — yalnızca gerçek piksel analizi kapalı beyaz/siyah balon bulursa genişlesin
        isBubble: false,
      };
    });
  }

  async function getLocalWorker(ocrLang) {
    const lang = sanitizeOcrLang(ocrLang);
    if (!root.Tesseract || typeof root.Tesseract.createWorker !== 'function') {
      throw new Error('Yerel OCR motoru (Tesseract.js) yüklenemedi. Uzantı dosyalarını yeniden indirip yükleyin.');
    }
    if (activeWorkerPromise && activeWorkerLang === lang) {
      return activeWorkerPromise;
    }
    if (activeWorkerPromise) {
      const oldPromise = activeWorkerPromise;
      activeWorkerPromise = null;
      oldPromise.then((w) => w && w.terminate && w.terminate()).catch(() => {});
    }

    const workerPath = browser.runtime.getURL('vendor/tesseract/worker.min.js');
    const corePath = browser.runtime.getURL('vendor/tesseract/tesseract-core-simd-lstm.wasm.js');
    activeWorkerLang = lang;

    // 1 = OEM.LSTM_ONLY; workerBlobURL: false MV3 CSP ile uyumlu yerel yükleme sağlar
    activeWorkerPromise = root.Tesseract.createWorker(lang, 1, {
      workerPath,
      corePath,
      workerBlobURL: false,
      cacheMethod: 'write',
    })
      .then(async (worker) => {
        // PSM 11 (SPARSE_TEXT): çizgi roman balonları ve ekran görüntülerinde arka plan gürültüsünü azaltır
        if (worker && typeof worker.setParameters === 'function') {
          await worker.setParameters({
            tessedit_pageseg_mode: '11',
            preserve_interword_spaces: '1',
          }).catch(() => {});
        }
        return worker;
      })
      .catch((err) => {
        activeWorkerPromise = null;
        activeWorkerLang = '';
        throw new Error(
          'Yerel OCR dil modeli indirilemedi veya başlatılamadı. İlk kullanımda internet bağlantısı gerekir. (' +
            (err && err.message ? err.message : String(err)) +
            ')'
        );
      });

    return activeWorkerPromise;
  }

  async function runDirectOcr(dataUrl, ocrLang) {
    const lang = sanitizeOcrLang(ocrLang);
    const job = ocrQueue.then(async () => {
      const [worker, prep] = await Promise.all([
        getLocalWorker(lang),
        preprocessImageForOcr(dataUrl),
      ]);
      const { data } = await worker.recognize(prep.ocrDataUrl, {}, { blocks: true, text: true });
      const lines = [];

      if (data && Array.isArray(data.blocks)) {
        for (const block of data.blocks) {
          for (const para of block.paragraphs || []) {
            for (const line of para.lines || []) {
              if (!line || !line.bbox || line.bbox.x1 <= line.bbox.x0 || line.bbox.y1 <= line.bbox.y0) {
                continue;
              }
              const cleaned = cleanOcrLine(line, prep.width);
              if (cleaned) lines.push(cleaned);
            }
          }
        }
      }

      const blocks = clusterOcrLines(lines, prep.width, prep.height);
      const extractedText = blocks.map((b) => b.original).filter(Boolean).join('\n');

      return {
        detectedLangCode: ocrLangToLibreHint(lang),
        detectedLangName: ocrLangToNameTr(lang),
        extractedText,
        blocks,
      };
    });

    ocrQueue = job.catch(() => {});
    return job;
  }

  async function ensureChromeOffscreenDocument() {
    if (typeof chrome === 'undefined' || !chrome.offscreen) {
      throw new Error('Bu tarayıcı ortamında arka plan yerel OCR desteklenmiyor. Görsel Çevirisi sekmesinden deneyin.');
    }
    if (chrome.offscreen.hasDocument) {
      const exists = await chrome.offscreen.hasDocument();
      if (exists) return;
    }
    if (!offscreenCreating) {
      offscreenCreating = chrome.offscreen
        .createDocument({
          url: 'offscreen.html',
          reasons: ['WORKERS'],
          justification: 'Yerel Tesseract.js OCR ile görsellerden ücretsiz metin çıkarma',
        })
        .catch((err) => {
          if (!/single offscreen document/i.test(String(err && err.message))) {
            throw err;
          }
        })
        .finally(() => {
          offscreenCreating = null;
        });
    }
    await offscreenCreating;
  }

  async function recognizeBlocks(dataUrl, ocrLang) {
    const lang = sanitizeOcrLang(ocrLang);
    if (typeof Worker === 'function' && root.Tesseract) {
      return runDirectOcr(dataUrl, lang);
    }
    await ensureChromeOffscreenDocument();
    const resp = await browser.runtime.sendMessage({
      type: 'LINGUA_OFFSCREEN_OCR',
      dataUrl,
      lang,
    });
    if (!resp || !resp.ok) {
      throw new Error((resp && resp.error) || 'Yerel OCR işlemi başarısız oldu.');
    }
    return resp.result;
  }

  async function recognizeBubbleCrop(cropDataUrl, ocrLang) {
    const lang = sanitizeOcrLang(ocrLang);
    if (typeof Worker === 'function' && root.Tesseract) {
      const job = ocrQueue.then(async () => {
        const worker = await getLocalWorker(lang);
        if (worker && typeof worker.setParameters === 'function') {
          await worker.setParameters({
            tessedit_pageseg_mode: '6',
            preserve_interword_spaces: '1',
          }).catch(() => {});
        }
        try {
          const { data } = await worker.recognize(cropDataUrl, {}, { blocks: true, text: true });
          const isValidBubbleWord = (w) => {
            const raw = String((w && w.text) || '').trim().replace(/\|/g, 'I').replace(GARBAGE_EDGE_RE, '');
            if (!raw) return '';
            const conf = Number((w && w.confidence) || 0);
            const letters = countLetters(raw);
            const digits = (raw.match(/[0-9]/g) || []).length;
            const alphaOnly = raw.replace(/[^a-zA-Z\u00C0-\u024F]/g, '');
            const hasVowel = /[aeiouyAEIOUY\u00C0-\u024F]/.test(alphaOnly);
            if (letters === 0 && digits === 0) return '';
            if ((letters + digits) / raw.length < 0.55) return '';
            // Kenar kıvrımlarından kaynaklanan düşük güvenli gürültü kelimelerini ele ("Te", "tt", "od", "1s", "bh", "7\"", "Fn")
            if (conf < 36) return '';
            if (conf < 58 && alphaOnly.length <= 2 && !hasVowel) return '';
            if (conf < 68 && digits > 0 && letters > 0) return '';
            if (conf < 72 && /^[0-9]+$/.test(raw) && raw.length <= 2) return '';
            if (raw.length === 1 && !/^[aAiIoO0-9]$/.test(raw) && conf < 72) return '';
            return raw;
          };

          const rawParts = [];
          if (data && Array.isArray(data.blocks)) {
            for (const block of data.blocks) {
              for (const para of block.paragraphs || []) {
                for (const line of para.lines || []) {
                  const lineConf = Number((line && line.confidence) || 0);
                  const words = Array.isArray(line.words) ? line.words : [];
                  if (words.length > 0) {
                    const kept = words.map(isValidBubbleWord).filter(Boolean);
                    if (kept.length > 0) {
                      const avgConf =
                        words.reduce((s, w) => s + Number((w && w.confidence) || 0), 0) / words.length;
                      if (avgConf >= 34 || kept.some((k) => countLetters(k) >= 3)) {
                        rawParts.push(kept.join(' '));
                      }
                    }
                  } else if (line.text && lineConf >= 38) {
                    const t = String(line.text).replace(/\|/g, 'I').replace(GARBAGE_EDGE_RE, '').trim();
                    if (t && countLetters(t) >= 2) rawParts.push(t);
                  }
                }
              }
            }
          }
          const hasBlocks = data && Array.isArray(data.blocks) && data.blocks.length > 0;
          const joined =
            rawParts.length > 0
              ? rawParts.join(' ')
              : hasBlocks
                ? ''
                : String((data && data.text) || '').replace(/\|/g, 'I');
          return {
            text: root.LinguaBubbleEngine
              ? root.LinguaBubbleEngine.cleanComicOcrText(joined)
              : joined.replace(/\s+/g, ' ').trim(),
          };
        } finally {
          if (worker && typeof worker.setParameters === 'function') {
            await worker.setParameters({
              tessedit_pageseg_mode: '11',
              preserve_interword_spaces: '1',
            }).catch(() => {});
          }
        }
      });
      ocrQueue = job.catch(() => {});
      return job;
    }
    const fallback = await recognizeBlocks(cropDataUrl, lang);
    return {
      text: root.LinguaBubbleEngine
        ? root.LinguaBubbleEngine.cleanComicOcrText(fallback.extractedText || '')
        : String(fallback.extractedText || '').trim(),
    };
  }

  root.LinguaOcr = {
    recognizeBlocks,
    recognizeBubbleCrop,
    runDirectOcr,
    clusterOcrLines,
    ocrLangToLibreHint,
    ocrLangToNameTr,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
