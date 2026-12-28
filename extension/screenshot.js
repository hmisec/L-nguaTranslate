/**
 * LINGUA AI — Akıllı Ekran Görüntüsü Bölge Kırpma & Çeviri Modülü
 */
(function (root) {
  'use strict';

  function cropDataUrl(fullDataUrl, rect) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const dpr = rect.devicePixelRatio || 1;
        const sx = Math.max(0, Math.round(rect.x * dpr));
        const sy = Math.max(0, Math.round(rect.y * dpr));
        const sw = Math.min(img.width - sx, Math.max(10, Math.round(rect.width * dpr)));
        const sh = Math.min(img.height - sy, Math.max(10, Math.round(rect.height * dpr)));

        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Ekran görüntüsü işlenemedi.'));
      img.src = fullDataUrl;
    });
  }

  async function triggerRegionSelection() {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tabs || !tabs[0]) throw new Error('Etkin sekme bulunamadı.');
    await browser.tabs.sendMessage(tabs[0].id, { type: 'LINGUA_START_SCREENSHOT_SELECT' });
  }

  async function captureAndTranslate(rect, targetLang = 'tr') {
    const fullDataUrl = await browser.tabs.captureVisibleTab(null, { format: 'png' });
    const cropped = await cropDataUrl(fullDataUrl, rect);
    const result = await root.LinguaImageTranslator.translateImageDataUrl(cropped, targetLang);
    return { imageDataUrl: cropped, ...result };
  }

  root.LinguaScreenshot = {
    cropDataUrl,
    triggerRegionSelection,
    captureAndTranslate,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
