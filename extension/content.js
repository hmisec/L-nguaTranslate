/**
 * LINGUA AI — İçerik Betiği (Content Script)
 * - Seçili metin için hızlı çeviri balonu
 * - Görsel üzerinde doğrudan yerinde (in-place) çeviri katmanı (otomatik font küçültmeli!)
 * - Tüm web sayfası DOM çevirisi & orijinal/çeviri geçişi + MutationObserver
 * - Ekran görüntüsü bölge seçim arayüzü
 */
(function () {
  'use strict';

  if (window.__linguaAiLoaded) return;
  window.__linguaAiLoaded = true;

  let fabEl = null;
  let popoverEl = null;
  let pagePillEl = null;
  let cropOverlay = null;
  let hoverImgBtn = null;
  let hoverTargetImg = null;
  let lastContextImg = null;
  let pageTranslated = false;
  let originalNodesMap = new WeakMap();
  let translatedNodes = [];
  let mutationObserver = null;
  const activeOverlays = new Map();
  const inFlightImages = new Set();
  let settings = {
    showFloatingButton: true,
    showImageOverlayButton: true,
    targetLang: 'tr',
  };

  browser.storage.local
    .get(['linguaSettings'])
    .then((res) => {
      if (res && res.linguaSettings) {
        settings = { ...settings, ...res.linguaSettings };
      }
      if (settings.showFloatingButton) ensurePagePill();
    })
    .catch(() => {});

  if (browser.storage && browser.storage.onChanged) {
    browser.storage.onChanged.addListener((changes) => {
      if (changes.linguaSettings && changes.linguaSettings.newValue) {
        settings = { ...settings, ...changes.linguaSettings.newValue };
        if (!settings.showFloatingButton && pagePillEl) {
          pagePillEl.remove();
          pagePillEl = null;
        } else if (settings.showFloatingButton) {
          ensurePagePill();
        }
        if (!settings.showImageOverlayButton) hideHoverImgBtn();
      }
    });
  }

  // Sağ tıklanan görseli güvenle kaydet
  document.addEventListener(
    'contextmenu',
    (e) => {
      const target = e.target;
      if (target && target.tagName === 'IMG') {
        lastContextImg = target;
      }
    },
    true
  );

  function extractCanvasDataUrl(img) {
    try {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return null;
      const scale = Math.min(1, 1280 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * scale));
      c.height = Math.max(1, Math.round(h * scale));
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86);
    } catch (_) {
      return null;
    }
  }

  function requestInlineImageTranslation(img) {
    if (!img) return;
    const srcUrl = img.currentSrc || img.src;
    if (!srcUrl || inFlightImages.has(img)) return;
    lastContextImg = img;
    hideHoverImgBtn();
    const dataUrl = extractCanvasDataUrl(img);
    inFlightImages.add(img);
    browser.runtime
      .sendMessage({
        type: 'LINGUA_TRANSLATE_IMAGE_INLINE',
        srcUrl,
        dataUrl,
      })
      .catch((err) => {
        inFlightImages.delete(img);
        renderImageOverlayError(srcUrl, (err && err.message) || 'Uzantı ile iletişim kurulamadı.');
      });
  }

  // Görsel üzerine gelindiğinde hızlı "Görseli Çevir" düğmesi
  document.addEventListener('mouseover', (e) => {
    if (!settings.showImageOverlayButton) return;
    const t = e.target;
    if (
      t &&
      (t.id === 'lingua-ai-img-hover-btn' ||
        (t.closest && t.closest('.lingua-img-overlay-layer')))
    ) {
      return;
    }
    if (!t || t.tagName !== 'IMG') return;
    const rect = t.getBoundingClientRect();
    if (rect.width < 150 || rect.height < 100) return;
    if (activeOverlays.has(t)) return;

    hoverTargetImg = t;
    if (!hoverImgBtn) {
      hoverImgBtn = document.createElement('button');
      hoverImgBtn.id = 'lingua-ai-img-hover-btn';
      hoverImgBtn.type = 'button';
      hoverImgBtn.textContent = 'Görseli Çevir';
      hoverImgBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        requestInlineImageTranslation(hoverTargetImg);
      });
      document.body.appendChild(hoverImgBtn);
    }
    hoverImgBtn.style.left = Math.min(window.innerWidth - 110, Math.max(8, rect.left + 8)) + 'px';
    hoverImgBtn.style.top = Math.min(window.innerHeight - 36, Math.max(8, rect.top + 8)) + 'px';
    hoverImgBtn.style.display = 'block';
  });

  document.addEventListener('mouseout', (e) => {
    const rel = e.relatedTarget;
    if (rel && (rel.id === 'lingua-ai-img-hover-btn' || rel === hoverTargetImg)) return;
    if (e.target === hoverTargetImg) hideHoverImgBtn();
  });

  function hideHoverImgBtn() {
    if (hoverImgBtn) hoverImgBtn.style.display = 'none';
  }

  function findTargetImage(srcUrl) {
    if (lastContextImg && document.contains(lastContextImg)) {
      const s = lastContextImg.currentSrc || lastContextImg.src;
      if (!srcUrl || s === srcUrl || lastContextImg.src === srcUrl) {
        return lastContextImg;
      }
    }
    if (srcUrl) {
      const imgs = Array.from(document.querySelectorAll('img'));
      const exact = imgs.find((i) => i.currentSrc === srcUrl || i.src === srcUrl);
      if (exact) return exact;
    }
    return lastContextImg;
  }

  function removeImageOverlay(imgEl) {
    const rec = activeOverlays.get(imgEl);
    if (!rec) return;
    if (rec.cleanup) rec.cleanup();
    if (rec.layer && rec.layer.parentNode) rec.layer.remove();
    activeOverlays.delete(imgEl);
    inFlightImages.delete(imgEl);
  }

  /**
   * Katman ve araç çubuğu konumunu hem görsel sınırlarına hem tarayıcı görünür alanına (viewport) göre kilitler.
   */
  function syncOverlayRect(imgEl, layer, toolbar) {
    const rect = imgEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) {
      layer.style.display = 'none';
      return;
    }
    layer.style.display = 'block';
    layer.style.left = window.scrollX + rect.left + 'px';
    layer.style.top = window.scrollY + rect.top + 'px';
    layer.style.width = rect.width + 'px';
    layer.style.height = rect.height + 'px';

    if (toolbar) {
      const overflowRight = Math.max(0, rect.right - window.innerWidth + 10);
      const overflowTop = Math.max(0, -rect.top + 8);
      toolbar.style.right = 8 + overflowRight + 'px';
      toolbar.style.top = 8 + overflowTop + 'px';
    }
  }

  function clampNum(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function rgbToHex(r, g, b) {
    const to = (n) => clampNum(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
  }

  function colorDist(r1, g1, b1, r2, g2, b2) {
    return Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
  }

  function createBubbleDetector(imgSource) {
    try {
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
        const ix = clampNum(Math.round(x), 0, sw - 1);
        const iy = clampNum(Math.round(y), 0, sh - 1);
        const idx = (iy * sw + ix) * 4;
        return [data[idx], data[idx + 1], data[idx + 2]];
      }

      function analyzeBox(rawBox, hintBubble) {
        if (!Array.isArray(rawBox) || rawBox.length !== 4) return null;
        const [rawY1, rawX1, rawY2, rawX2] = rawBox;
        const padOrig = 10;
        const coverFallback = [
          clampNum(rawY1 - padOrig, 0, 1000),
          clampNum(rawX1 - padOrig, 0, 1000),
          clampNum(rawY2 + padOrig, 0, 1000),
          clampNum(rawX2 + padOrig, 0, 1000),
        ];

        const x1 = clampNum(Math.floor((rawX1 / 1000) * sw), 0, sw - 1);
        const y1 = clampNum(Math.floor((rawY1 / 1000) * sh), 0, sh - 1);
        const x2 = clampNum(Math.ceil((rawX2 / 1000) * sw), x1 + 1, sw - 1);
        const y2 = clampNum(Math.ceil((rawY2 / 1000) * sh), y1 + 1, sh - 1);
        const bw = x2 - x1;
        const bh = y2 - y1;
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;

        // Kutu içindeki baskın arka plan rengini bul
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
        const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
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

        const tol = 46;
        // Sadece tek harf çizgisini atla (maks 3px); ince siyah kutu/balon kenarını ASLA atlama!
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
              return { x: nx, y: ny, hitEdge: true };
            }
            if (isBg(nx, ny)) {
              lastGoodX = nx;
              lastGoodY = ny;
              continue;
            }
            // Arka arkaya 2+ arka plan dışı piksel varsa bu gerçek kenarlık/çizgidir -> HEMEN DUR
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
          return { x: lastGoodX, y: lastGoodY, hitEdge: !hitBorder };
        }

        let seedX = cx;
        let seedY = cy;
        if (!isBg(seedX, seedY)) {
          outer: for (let r = 1; r <= Math.max(bw, bh) * 0.35; r += 2) {
            const pts = [
              [cx + r, cy], [cx - r, cy], [cx, cy + r], [cx, cy - r],
            ];
            for (const [tx, ty] of pts) {
              if (isBg(tx, ty)) {
                seedX = tx;
                seedY = ty;
                break outer;
              }
            }
          }
        }

        // Genişlemeyi kutu boyutunun en fazla ~1.4x - 1.6x katıyla sınırla (tüm ekrana taşmayı engelle)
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

        const bL = hL.hitEdge ? Math.max(x1 - 4, 0) : hL.x;
        const bR = hR.hitEdge ? Math.min(x2 + 4, sw - 1) : hR.x;
        const bT = vU.hitEdge ? Math.max(y1 - 4, 0) : vU.y;
        const bB = vD.hitEdge ? Math.min(y2 + 4, sh - 1) : vD.y;
        const bW = bR - bL;
        const bH = bB - bT;

        if (bW < Math.max(16, bw * 0.8) || bH < Math.max(14, bh * 0.8) || bW > bw * 1.9 || bH > bh * 2.1) {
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
        const cornerInsetX = Math.max(2, bW * 0.1);
        const cornerInsetY = Math.max(2, bH * 0.12);
        const cornersBg =
          (isBg(bL + cornerInsetX, bT + cornerInsetY) ? 1 : 0) +
          (isBg(bR - cornerInsetX, bT + cornerInsetY) ? 1 : 0) +
          (isBg(bL + cornerInsetX, bB - cornerInsetY) ? 1 : 0) +
          (isBg(bR - cornerInsetX, bB - cornerInsetY) ? 1 : 0);
        const isActuallyOval = cornersBg <= 2;

        const padX = isActuallyOval ? bW * 0.09 : bW * 0.04;
        const padY = isActuallyOval ? bH * 0.12 : bH * 0.06;
        const safeL = bL + padX;
        const safeR = bR - padX;
        const safeT = bT + padY;
        const safeB = bB - padY;

        const textBox = [
          clampNum((safeT / sh) * 1000, 0, 1000),
          clampNum((safeL / sw) * 1000, 0, 1000),
          clampNum((safeB / sh) * 1000, 0, 1000),
          clampNum((safeR / sw) * 1000, 0, 1000),
        ];

        const coverBox = [
          clampNum(Math.min(coverFallback[0], (bT / sh) * 1000 + 2), 0, 1000),
          clampNum(Math.min(coverFallback[1], (bL / sw) * 1000 + 2), 0, 1000),
          clampNum(Math.max(coverFallback[2], (bB / sh) * 1000 - 2), 0, 1000),
          clampNum(Math.max(coverFallback[3], (bR / sw) * 1000 - 2), 0, 1000),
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

  function loadImageElement(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve(null);
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = dataUrl;
    });
  }

  /**
   * Kelime ortasından ASLA bölmeden (overflow-wrap: normal) metni kutuya binary-search ile sığdırır.
   * Sadece tek bir kelime 6.5px'de bile sığmıyorsa son çare olarak satır bölme açar.
   */
  function lineHeightForDomFont(size) {
    if (size < 9.5) return '1.09';
    if (size < 11.5) return '1.14';
    if (size < 16) return '1.2';
    if (size < 26) return '1.18';
    return '1.14';
  }

  function fitTextToBox(boxEl, textEl, isBubble) {
    const boxW = boxEl.clientWidth;
    const boxH = boxEl.clientHeight;
    if (boxW < 10 || boxH < 10) return 0;

    const padX = isBubble ? Math.max(3, boxW * 0.04) : Math.max(2, boxW * 0.03);
    const padY = isBubble ? Math.max(2, boxH * 0.04) : Math.max(2, boxH * 0.03);
    boxEl.style.padding = `${padY.toFixed(1)}px ${padX.toFixed(1)}px`;

    const maxW = Math.max(8, boxW - padX * 2);
    const maxH = Math.max(8, boxH - padY * 2);

    // Kelime ortasından bölünmeyi kesinlikle kapat ki scrollWidth gerçek kelime taşmasını yakalasın
    textEl.style.wordBreak = 'normal';
    textEl.style.overflowWrap = 'normal';

    const textLen = (textEl.textContent || '').length;
    const heuristicMax = textLen > 90 ? 17 : textLen > 50 ? 21 : textLen > 24 ? 26 : textLen > 10 ? 32 : 40;
    let hi = Math.min(heuristicMax, Math.max(9, Math.floor(maxH * 0.58)));
    let lo = 6.5;
    let best = null;

    for (let i = 0; i < 13; i++) {
      const mid = (lo + hi) / 2;
      textEl.style.fontSize = mid.toFixed(2) + 'px';
      textEl.style.lineHeight = lineHeightForDomFont(mid);
      const fitsH = textEl.scrollHeight <= maxH + 0.6;
      const fitsW = textEl.scrollWidth <= maxW + 0.6;
      if (fitsH && fitsW) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
      if (hi - lo < 0.2) break;
    }

    if (best !== null) {
      textEl.style.fontSize = best.toFixed(2) + 'px';
      textEl.style.lineHeight = lineHeightForDomFont(best);
      return best;
    }
    // Son çare: çok uzun tek bir kelime varsa 6.5px'de kırılmaya izin ver
    textEl.style.fontSize = '6.5px';
    textEl.style.lineHeight = '1.12';
    textEl.style.overflowWrap = 'break-word';
    return 6.5;
  }

  function normalizeSiblingFonts(fittedItems, fontScale) {
    if (!Array.isArray(fittedItems) || fittedItems.length === 0) return;
    const scale = typeof fontScale === 'number' && fontScale > 0 ? fontScale : 1;
    const bubbleSizes = [];
    const results = fittedItems.map(({ boxEl, textEl, isBubble }) => {
      const size = fitTextToBox(boxEl, textEl, isBubble);
      if (isBubble && size > 0) bubbleSizes.push(size);
      return size;
    });
    const median =
      bubbleSizes.length >= 3
        ? [...bubbleSizes].sort((a, b) => a - b)[Math.floor(bubbleSizes.length / 2)]
        : 0;
    const cap = median > 0 ? Math.max(15, median * 1.55) : 999;
    fittedItems.forEach(({ textEl, isBubble }, idx) => {
      let target = results[idx];
      if (!target || target <= 0) return;
      if (isBubble && target > cap) target = cap;
      if (Math.abs(scale - 1) > 0.01) {
        target = Math.max(6.5, Math.min(44, target * scale));
      }
      textEl.style.fontSize = target.toFixed(2) + 'px';
      textEl.style.lineHeight = lineHeightForDomFont(target);
    });
  }

  function createOrResetOverlay(imgEl) {
    removeImageOverlay(imgEl);
    const layer = document.createElement('div');
    layer.className = 'lingua-img-overlay-layer';
    document.body.appendChild(layer);

    const state = { layer, toolbar: null, fittedItems: [] };
    syncOverlayRect(imgEl, layer, null);

    let rafId = null;
    const onReflow = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!document.contains(imgEl)) {
          removeImageOverlay(imgEl);
          return;
        }
        syncOverlayRect(imgEl, layer, state.toolbar);
        normalizeSiblingFonts(state.fittedItems);
      });
    };

    window.addEventListener('scroll', onReflow, { passive: true, capture: true });
    window.addEventListener('resize', onReflow, { passive: true });
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onReflow);
      ro.observe(imgEl);
    }

    state.cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onReflow, { capture: true });
      window.removeEventListener('resize', onReflow);
      if (ro) ro.disconnect();
    };

    activeOverlays.set(imgEl, state);
    return state;
  }

  function populateBlocksIntoLayer(container, fittedItems, blocks, detector) {
    container.innerHTML = '';
    fittedItems.length = 0;

    blocks.forEach((b) => {
      const geo = detector ? detector.analyzeBox(b.box, Boolean(b.isBubble)) : null;
      const [rawY1, rawX1, rawY2, rawX2] = b.box;
      const padPct = 0.9;
      const fallbackBox = [
        Math.max(0, rawY1 - padPct * 10),
        Math.max(0, rawX1 - padPct * 10),
        Math.min(1000, rawY2 + padPct * 10),
        Math.min(1000, rawX2 + padPct * 10),
      ];

      const coverBox = (geo && geo.coverBox) || fallbackBox;
      const textBox = (geo && geo.textBox) || fallbackBox;
      const isBubble = Boolean(geo ? geo.isBubble : b.isBubble);
      const hasSolidBg = Boolean(geo && (geo.detected || geo.bgColor));
      const isPhotoMode = !hasSolidBg;
      const bgColor = isPhotoMode
        ? 'rgba(15, 23, 42, 0.74)'
        : (geo && geo.bgColor) || b.bgColor || '#ffffff';
      const textColor = isPhotoMode
        ? '#f8fafc'
        : (geo && geo.textColor) || b.textColor || '#111827';

      // 1. Arka plan yaması: balonda/kutuda yumuşak kenar harmanlama, fotoğrafta cam efektli rozet
      const coverEl = document.createElement('div');
      coverEl.className =
        'lingua-img-cover ' +
        (isPhotoMode
          ? 'lingua-img-cover-photo'
          : isBubble
          ? 'lingua-img-cover-bubble'
          : 'lingua-img-cover-flat');
      coverEl.style.top = (coverBox[0] / 10).toFixed(2) + '%';
      coverEl.style.left = (coverBox[1] / 10).toFixed(2) + '%';
      coverEl.style.width = Math.max(2, (coverBox[3] - coverBox[1]) / 10).toFixed(2) + '%';
      coverEl.style.height = Math.max(2, (coverBox[2] - coverBox[0]) / 10).toFixed(2) + '%';
      coverEl.style.backgroundColor = bgColor;
      if (!isPhotoMode) {
        coverEl.style.boxShadow = `0 0 3px 1.5px ${bgColor}`;
      }
      container.appendChild(coverEl);

      // 2. Çeviriyi optik ortalı ve kelime bölmeden yerleştir
      const boxEl = document.createElement('div');
      boxEl.className =
        'lingua-img-block ' +
        (isPhotoMode
          ? 'lingua-img-block-photo'
          : isBubble
          ? 'lingua-img-block-bubble'
          : 'lingua-img-block-flat');
      boxEl.style.top = (textBox[0] / 10).toFixed(2) + '%';
      boxEl.style.left = (textBox[1] / 10).toFixed(2) + '%';
      boxEl.style.width = Math.max(3, (textBox[3] - textBox[1]) / 10).toFixed(2) + '%';
      boxEl.style.height = Math.max(3, (textBox[2] - textBox[0]) / 10).toFixed(2) + '%';
      boxEl.style.backgroundColor = 'transparent';
      boxEl.style.color = textColor;
      boxEl.title = `Orijinal: ${b.original || ''}`;

      const textEl = document.createElement('span');
      textEl.className = 'lingua-img-block-text';
      textEl.textContent = String(b.translated || b.original || '').trim();
      boxEl.appendChild(textEl);

      container.appendChild(boxEl);
      fittedItems.push({ boxEl, textEl, isBubble });
    });

    requestAnimationFrame(() => {
      normalizeSiblingFonts(fittedItems, 1);
      setTimeout(() => {
        if (document.contains(container)) normalizeSiblingFonts(fittedItems, 1);
      }, 90);
    });
  }

  function renderImageOverlayLoading(srcUrl, targetLangName) {
    const imgEl = findTargetImage(srcUrl);
    if (!imgEl) return;
    hideHoverImgBtn();
    const state = createOrResetOverlay(imgEl);
    const scrim = document.createElement('div');
    scrim.className = 'lingua-img-loading-scrim';
    const spin = document.createElement('span');
    spin.className = 'lingua-img-spinner';
    const label = document.createElement('span');
    label.textContent = `${targetLangName || 'Hedef dil'} çevirisi hazırlanıyor...`;
    scrim.append(spin, label);
    state.layer.appendChild(scrim);
  }

  function renderImageOverlayError(srcUrl, message) {
    const imgEl = findTargetImage(srcUrl);
    if (!imgEl) {
      renderPopover({ title: 'LINGUA AI — Görsel Çevirisi', body: message, isError: true });
      return;
    }
    inFlightImages.delete(imgEl);
    const state = createOrResetOverlay(imgEl);
    const scrim = document.createElement('div');
    scrim.className = 'lingua-img-error-scrim';

    const msg = document.createElement('div');
    msg.textContent = message || 'Görsel çevrilemedi.';

    const btns = document.createElement('div');
    btns.className = 'lingua-pop-actions';

    const retryBtn = document.createElement('button');
    retryBtn.className = 'lingua-pop-btn';
    retryBtn.type = 'button';
    retryBtn.textContent = 'Tekrar Dene';
    retryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeImageOverlay(imgEl);
      requestInlineImageTranslation(imgEl);
    });

    const closeBtn = document.createElement('button');
    closeBtn.className = 'lingua-pop-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = 'Kapat';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeImageOverlay(imgEl);
    });

    btns.append(retryBtn, closeBtn);
    scrim.append(msg, btns);
    state.layer.appendChild(scrim);
  }

  async function renderImageOverlayResult(srcUrl, result, targetLangName, sourceDataUrl) {
    const imgEl = findTargetImage(srcUrl);
    if (!imgEl) return;
    inFlightImages.delete(imgEl);
    const state = createOrResetOverlay(imgEl);
    const blocks = (result && Array.isArray(result.blocks) ? result.blocks : []).filter(
      (b) => b && Array.isArray(b.box) && b.box.length === 4 && (b.translated || b.original)
    );

    const blocksContainer = document.createElement('div');
    blocksContainer.style.position = 'absolute';
    blocksContainer.style.inset = '0';
    blocksContainer.style.pointerEvents = 'none';
    state.layer.appendChild(blocksContainer);

    // Önce doğrudan imgEl üzerinden piksel analizi dene; CORS engellerse sourceDataUrl kullan
    let detector = createBubbleDetector(imgEl);
    if (!detector && sourceDataUrl) {
      const cleanImg = await loadImageElement(sourceDataUrl);
      if (cleanImg) detector = createBubbleDetector(cleanImg);
    }

    if (!document.contains(state.layer)) return;
    populateBlocksIntoLayer(blocksContainer, state.fittedItems, blocks, detector);

    const toolbar = document.createElement('div');
    toolbar.className = 'lingua-img-toolbar';
    state.toolbar = toolbar;

    let showingTranslated = true;
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'lingua-img-tool-btn';
    toggleBtn.type = 'button';
    toggleBtn.textContent = 'Orijinal';
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showingTranslated = !showingTranslated;
      blocksContainer.style.opacity = showingTranslated ? '1' : '0';
      blocksContainer.style.pointerEvents = 'none';
      toggleBtn.textContent = showingTranslated ? 'Orijinal' : targetLangName || 'Çeviri';
    });

    let fontScale = 1;
    const decBtn = document.createElement('button');
    decBtn.className = 'lingua-img-tool-btn';
    decBtn.type = 'button';
    decBtn.textContent = 'A−';
    decBtn.title = 'Yazı boyutunu küçült';
    decBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fontScale = Math.max(0.65, Number((fontScale - 0.12).toFixed(2)));
      normalizeSiblingFonts(state.fittedItems, fontScale);
    });

    const incBtn = document.createElement('button');
    incBtn.className = 'lingua-img-tool-btn';
    incBtn.type = 'button';
    incBtn.textContent = 'A+';
    incBtn.title = 'Yazı boyutunu büyüt';
    incBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fontScale = Math.min(1.6, Number((fontScale + 0.12).toFixed(2)));
      normalizeSiblingFonts(state.fittedItems, fontScale);
    });

    const copyBtn = document.createElement('button');
    copyBtn.className = 'lingua-img-tool-btn';
    copyBtn.type = 'button';
    copyBtn.textContent = 'Kopyala';
    copyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const txt = (result && (result.translatedText || result.extractedText)) || '';
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        copyBtn.textContent = 'Kopyalandı';
        setTimeout(() => (copyBtn.textContent = 'Kopyala'), 1200);
      } catch (_) {}
    });

    const closeBtn = document.createElement('button');
    closeBtn.className = 'lingua-img-tool-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.title = 'Çeviri katmanını kapat';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeImageOverlay(imgEl);
    });

    toolbar.append(toggleBtn, decBtn, incBtn, copyBtn, closeBtn);
    state.layer.appendChild(toolbar);
    syncOverlayRect(imgEl, state.layer, toolbar);

    if (blocks.length === 0 && result && (result.translatedText || result.extractedText)) {
      renderPopover({
        title: `LINGUA AI — Görsel (${result.detectedLangName || 'Oto'} → ${targetLangName || 'TR'})`,
        body: result.translatedText || result.extractedText,
        targetLang: settings.targetLang,
      });
    }
  }

  function removeFab() {
    if (fabEl) {
      fabEl.remove();
      fabEl = null;
    }
  }

  function removePopover() {
    if (popoverEl) {
      popoverEl.remove();
      popoverEl = null;
    }
  }

  function ensurePagePill() {
    if (pagePillEl || !document.body) return;
    pagePillEl = document.createElement('button');
    pagePillEl.id = 'lingua-ai-page-pill';
    pagePillEl.type = 'button';
    pagePillEl.textContent = pageTranslated ? 'Orijinale Dön' : 'Sayfayı Çevir';
    pagePillEl.title = 'LINGUA AI — Tüm web sayfasını çevir (Alt+P)';
    pagePillEl.addEventListener('click', togglePageTranslation);
    document.body.appendChild(pagePillEl);
  }

  function positionNear(el, x, y) {
    const pad = 12;
    const left = Math.min(window.innerWidth - 380, Math.max(pad, x));
    const top = Math.min(window.innerHeight - 240, Math.max(pad, y));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function renderPopover({ title, meta, body, isError, targetLang }) {
    removePopover();
    popoverEl = document.createElement('div');
    popoverEl.id = 'lingua-ai-popover';

    const head = document.createElement('div');
    head.className = 'lingua-pop-head';
    const titleEl = document.createElement('span');
    titleEl.className = 'lingua-pop-title';
    titleEl.textContent = title || 'LINGUA AI';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'lingua-pop-close';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', removePopover);
    head.appendChild(titleEl);
    head.appendChild(closeBtn);
    popoverEl.appendChild(head);

    if (meta) {
      const metaEl = document.createElement('div');
      metaEl.className = 'lingua-pop-meta';
      metaEl.textContent = meta;
      popoverEl.appendChild(metaEl);
    }

    const bodyEl = document.createElement('div');
    bodyEl.className = isError ? 'lingua-pop-error' : 'lingua-pop-body';
    bodyEl.textContent = body;
    popoverEl.appendChild(bodyEl);

    if (!isError && body && body !== 'Çevriliyor...') {
      const actions = document.createElement('div');
      actions.className = 'lingua-pop-actions';

      const copyBtn = document.createElement('button');
      copyBtn.className = 'lingua-pop-btn';
      copyBtn.type = 'button';
      copyBtn.textContent = 'Kopyala';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(body);
          copyBtn.textContent = 'Kopyalandı';
          setTimeout(() => (copyBtn.textContent = 'Kopyala'), 1500);
        } catch (_) {}
      });

      const speakBtn = document.createElement('button');
      speakBtn.className = 'lingua-pop-btn';
      speakBtn.type = 'button';
      speakBtn.textContent = 'Seslendir';
      speakBtn.addEventListener('click', () => {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(body);
          u.lang = targetLang || settings.targetLang || 'tr';
          window.speechSynthesis.speak(u);
        }
      });

      actions.appendChild(copyBtn);
      actions.appendChild(speakBtn);
      popoverEl.appendChild(actions);
    }

    positionNear(popoverEl, window.innerWidth - 384, 24);
    document.body.appendChild(popoverEl);
  }

  document.addEventListener('mouseup', (e) => {
    if (!settings.showFloatingButton) return;
    if (
      e.target &&
      e.target.closest &&
      (e.target.closest('#lingua-ai-popover') ||
        e.target.closest('#lingua-ai-fab') ||
        e.target.closest('#lingua-ai-page-pill') ||
        e.target.closest('.lingua-img-overlay-layer') ||
        e.target.closest('#lingua-ai-img-hover-btn'))
    ) {
      return;
    }
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || text.length < 2) {
      removeFab();
      return;
    }
    removeFab();
    fabEl = document.createElement('button');
    fabEl.id = 'lingua-ai-fab';
    fabEl.type = 'button';
    fabEl.textContent = 'Çevir';
    fabEl.style.left = Math.min(window.innerWidth - 96, Math.max(8, e.clientX + 8)) + 'px';
    fabEl.style.top = Math.min(window.innerHeight - 40, Math.max(8, e.clientY + 10)) + 'px';
    fabEl.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    fabEl.addEventListener('click', async () => {
      removeFab();
      renderPopover({ title: 'LINGUA AI', meta: 'Dil algılanıyor...', body: 'Çevriliyor...' });
      try {
        const res = await browser.runtime.sendMessage({
          type: 'LINGUA_TRANSLATE_TEXT',
          text,
          detailed: false,
        });
        if (!res || !res.ok) throw new Error((res && res.error) || 'Çeviri başarısız.');
        renderPopover({
          title: 'LINGUA AI',
          meta: `${res.result.detectedLangName} → ${settings.targetLang.toUpperCase()}`,
          body: res.result.translation,
          targetLang: res.result.targetLang,
        });
      } catch (err) {
        renderPopover({
          title: 'LINGUA AI',
          body: err.message || 'Bağlantı hatası.',
          isError: true,
        });
      }
    });
    document.body.appendChild(fabEl);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      removeFab();
      removePopover();
      cancelCrop();
      hideHoverImgBtn();
      document.querySelectorAll('.lingua-screen-overlay-layer').forEach((el) => el.remove());
    }
  });

  function collectTranslatableNodes(rootNode) {
    const nodes = [];
    const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SVG']);
    const walker = document.createTreeWalker(rootNode || document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || skip.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (
          parent.closest &&
          (parent.closest('#lingua-ai-popover') ||
            parent.closest('#lingua-ai-page-pill') ||
            parent.closest('#lingua-ai-fab') ||
            parent.closest('.lingua-img-overlay-layer'))
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        const val = node.nodeValue ? node.nodeValue.trim() : '';
        if (val.length < 3) return NodeFilter.FILTER_REJECT;
        if (/^[\d\s.,:/\-+()%€$£₺]+$/.test(val)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let current;
    while ((current = walker.nextNode())) {
      nodes.push(current);
      if (nodes.length >= 160) break;
    }
    return nodes;
  }

  async function translateNodeList(nodes) {
    const batchSize = 25;
    for (let i = 0; i < nodes.length; i += batchSize) {
      const slice = nodes.slice(i, i + batchSize);
      const originals = slice.map((n) => {
        if (!originalNodesMap.has(n)) originalNodesMap.set(n, n.nodeValue);
        return n.nodeValue.trim();
      });
      const res = await browser.runtime.sendMessage({
        type: 'LINGUA_TRANSLATE_BATCH',
        items: originals,
        targetLang: settings.targetLang || 'tr',
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Sayfa çevirisi başarısız.');
      slice.forEach((n, idx) => {
        if (res.translations[idx]) {
          n.nodeValue = res.translations[idx];
          translatedNodes.push(n);
        }
      });
    }
  }

  async function togglePageTranslation() {
    if (pageTranslated) {
      if (mutationObserver) {
        mutationObserver.disconnect();
        mutationObserver = null;
      }
      translatedNodes.forEach((n) => {
        const orig = originalNodesMap.get(n);
        if (typeof orig === 'string') n.nodeValue = orig;
      });
      translatedNodes = [];
      pageTranslated = false;
      if (pagePillEl) pagePillEl.textContent = 'Sayfayı Çevir';
      return;
    }

    if (pagePillEl) pagePillEl.textContent = 'Çevriliyor...';
    try {
      const nodes = collectTranslatableNodes(document.body);
      await translateNodeList(nodes);
      pageTranslated = true;
      if (pagePillEl) pagePillEl.textContent = 'Orijinale Dön';

      mutationObserver = new MutationObserver((mutations) => {
        const fresh = [];
        mutations.forEach((m) => {
          m.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              fresh.push(...collectTranslatableNodes(node));
            }
          });
        });
        if (fresh.length > 0 && fresh.length <= 40) {
          translateNodeList(fresh).catch(() => {});
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    } catch (err) {
      if (pagePillEl) pagePillEl.textContent = 'Sayfayı Çevir';
      renderPopover({
        title: 'LINGUA AI — Sayfa Çevirisi',
        body: err.message || 'Sayfa çevrilemedi.',
        isError: true,
      });
    }
  }

  function cancelCrop() {
    if (cropOverlay) {
      cropOverlay.remove();
      cropOverlay = null;
    }
  }

  function startScreenshotSelect() {
    cancelCrop();
    cropOverlay = document.createElement('div');
    cropOverlay.id = 'lingua-ai-crop-overlay';

    const hint = document.createElement('div');
    hint.id = 'lingua-ai-crop-hint';
    hint.textContent = 'Çevrilecek ekran bölgesini sürükleyerek seçin (İptal: ESC)';
    cropOverlay.appendChild(hint);

    const box = document.createElement('div');
    box.id = 'lingua-ai-crop-box';
    box.style.display = 'none';
    cropOverlay.appendChild(box);

    let startX = 0;
    let startY = 0;
    let dragging = false;

    cropOverlay.addEventListener('mousedown', (e) => {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.display = 'block';
      box.style.left = startX + 'px';
      box.style.top = startY + 'px';
      box.style.width = '0px';
      box.style.height = '0px';
    });

    let dragRaf = null;
    let lastMoveX = 0;
    let lastMoveY = 0;
    cropOverlay.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;
      if (dragRaf) return;
      dragRaf = requestAnimationFrame(() => {
        dragRaf = null;
        const x = Math.min(startX, lastMoveX);
        const y = Math.min(startY, lastMoveY);
        const w = Math.abs(lastMoveX - startX);
        const h = Math.abs(lastMoveY - startY);
        box.style.left = x + 'px';
        box.style.top = y + 'px';
        box.style.width = w + 'px';
        box.style.height = h + 'px';
      });
    });

  function removeScreenOverlays() {
    document.querySelectorAll('.lingua-screen-overlay-layer').forEach((el) => el.remove());
  }

  function renderScreenRegionInline(rect, canvas, croppedDataUrl) {
    removeScreenOverlays();
    const layer = document.createElement('div');
    layer.className = 'lingua-img-overlay-layer lingua-screen-overlay-layer';
    layer.style.left = window.scrollX + rect.x + 'px';
    layer.style.top = window.scrollY + rect.y + 'px';
    layer.style.width = rect.width + 'px';
    layer.style.height = rect.height + 'px';
    layer.style.outline = '2px solid rgba(56, 189, 248, 0.75)';
    layer.style.borderRadius = '6px';

    const scrim = document.createElement('div');
    scrim.className = 'lingua-img-loading-scrim';
    const spin = document.createElement('span');
    spin.className = 'lingua-img-spinner';
    const label = document.createElement('span');
    label.textContent = 'Seçili alan çevriliyor...';
    scrim.append(spin, label);
    layer.appendChild(scrim);
    document.body.appendChild(layer);

    browser.runtime
      .sendMessage({
        type: 'LINGUA_TRANSLATE_SCREEN_INLINE',
        dataUrl: croppedDataUrl,
      })
      .then((res) => {
        if (!res || !res.ok) throw new Error((res && res.error) || 'Ekran alanı çevrilemedi.');
        if (!document.contains(layer)) return;
        scrim.remove();
        layer.style.outline = '1px solid rgba(56, 189, 248, 0.4)';

        const result = res.result || {};
        const blocks = (Array.isArray(result.blocks) ? result.blocks : []).filter(
          (b) => b && Array.isArray(b.box) && b.box.length === 4 && (b.translated || b.original)
        );
        const blocksContainer = document.createElement('div');
        blocksContainer.style.position = 'absolute';
        blocksContainer.style.inset = '0';
        blocksContainer.style.pointerEvents = 'none';
        layer.appendChild(blocksContainer);

        const fittedItems = [];
        const detector = createBubbleDetector(canvas);
        populateBlocksIntoLayer(blocksContainer, fittedItems, blocks, detector);

        const toolbar = document.createElement('div');
        toolbar.className = 'lingua-img-toolbar';
        const overflowRight = Math.max(0, rect.x + rect.width - window.innerWidth + 10);
        const overflowTop = Math.max(0, -rect.y + 8);
        toolbar.style.right = 8 + overflowRight + 'px';
        toolbar.style.top = (rect.y > 42 ? -36 : 8 + overflowTop) + 'px';

        let showingTranslated = true;
        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'lingua-img-tool-btn';
        toggleBtn.type = 'button';
        toggleBtn.textContent = 'Orijinal';
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          showingTranslated = !showingTranslated;
          blocksContainer.style.opacity = showingTranslated ? '1' : '0';
          toggleBtn.textContent = showingTranslated ? 'Orijinal' : res.targetLangName || 'Çeviri';
        });

        const copyBtn = document.createElement('button');
        copyBtn.className = 'lingua-img-tool-btn';
        copyBtn.type = 'button';
        copyBtn.textContent = 'Kopyala';
        copyBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const txt = result.translatedText || result.extractedText || '';
          if (!txt) return;
          try {
            await navigator.clipboard.writeText(txt);
            copyBtn.textContent = 'Kopyalandı';
            setTimeout(() => (copyBtn.textContent = 'Kopyala'), 1200);
          } catch (_) {}
        });

        const panelBtn = document.createElement('button');
        panelBtn.className = 'lingua-img-tool-btn';
        panelBtn.type = 'button';
        panelBtn.textContent = 'Panelde Aç';
        panelBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          browser.runtime.sendMessage({
            type: 'LINGUA_OPEN_IMAGE_WITH_DATA',
            dataUrl: croppedDataUrl,
            section: 'ekran',
          });
        });

        const closeBtn = document.createElement('button');
        closeBtn.className = 'lingua-img-tool-btn';
        closeBtn.type = 'button';
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          layer.remove();
        });

        toolbar.append(toggleBtn, copyBtn, panelBtn, closeBtn);
        layer.appendChild(toolbar);

        if (blocks.length === 0 && (result.translatedText || result.extractedText)) {
          renderPopover({
            title: `LINGUA AI — Ekran (${result.detectedLangName || 'Oto'} → ${res.targetLangName || 'TR'})`,
            body: result.translatedText || result.extractedText,
            targetLang: res.targetLang,
          });
        }
      })
      .catch((err) => {
        if (document.contains(layer)) layer.remove();
        renderPopover({
          title: 'LINGUA AI — Ekran Görüntüsü',
          body: (err && err.message) || 'Ekran bölgesi çevrilemedi.',
          isError: true,
        });
      });
  }

    cropOverlay.addEventListener('mouseup', async (e) => {
      if (!dragging) return;
      dragging = false;
      const rect = {
        x: Math.min(startX, e.clientX),
        y: Math.min(startY, e.clientY),
        width: Math.abs(e.clientX - startX),
        height: Math.abs(e.clientY - startY),
        devicePixelRatio: window.devicePixelRatio || 1,
      };
      cancelCrop();
      if (rect.width < 12 || rect.height < 12) return;

      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));
      try {
        const cap = await browser.runtime.sendMessage({ type: 'LINGUA_CAPTURE_TAB' });
        if (!cap || !cap.ok) throw new Error((cap && cap.error) || 'Ekran yakalanamadı.');
        const img = new Image();
        img.onload = () => {
          const dpr = rect.devicePixelRatio;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(10, Math.round(rect.width * dpr));
          canvas.height = Math.max(10, Math.round(rect.height * dpr));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(
            img,
            Math.round(rect.x * dpr),
            Math.round(rect.y * dpr),
            canvas.width,
            canvas.height,
            0,
            0,
            canvas.width,
            canvas.height
          );
          const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.86);
          renderScreenRegionInline(rect, canvas, croppedDataUrl);
        };
        img.src = cap.dataUrl;
      } catch (err) {
        renderPopover({
          title: 'LINGUA AI — Ekran Görüntüsü',
          body: err.message || 'Ekran bölgesi işlenemedi.',
          isError: true,
        });
      }
    });

    document.body.appendChild(cropOverlay);
  }

  if (browser.runtime && browser.runtime.onMessage) {
    browser.runtime.onMessage.addListener((message) => {
      if (!message) return;
      if (message.type === 'LINGUA_SHOW_INLINE_LOADING') {
        renderPopover({ title: 'LINGUA AI', meta: 'Dil algılanıyor...', body: 'Çevriliyor...' });
      } else if (message.type === 'LINGUA_SHOW_INLINE_RESULT' && message.result) {
        renderPopover({
          title: 'LINGUA AI',
          meta: `${message.result.detectedLangName} → ${String(message.result.targetLang).toUpperCase()}`,
          body: message.result.translation,
          targetLang: message.result.targetLang,
        });
      } else if (message.type === 'LINGUA_SHOW_INLINE_ERROR') {
        renderPopover({
          title: 'LINGUA AI',
          body: message.message || 'Bir hata oluştu.',
          isError: true,
        });
      } else if (message.type === 'LINGUA_IMAGE_OVERLAY_LOADING') {
        renderImageOverlayLoading(message.srcUrl, message.targetLangName);
      } else if (message.type === 'LINGUA_IMAGE_OVERLAY_RESULT') {
        renderImageOverlayResult(
          message.srcUrl,
          message.result,
          message.targetLangName,
          message.sourceDataUrl
        );
      } else if (message.type === 'LINGUA_IMAGE_OVERLAY_ERROR') {
        renderImageOverlayError(message.srcUrl, message.message);
      } else if (message.type === 'LINGUA_TOGGLE_PAGE_TRANSLATE') {
        togglePageTranslation();
      } else if (message.type === 'LINGUA_START_SCREENSHOT_SELECT') {
        startScreenshotSelect();
      }
    });
  }
})();
