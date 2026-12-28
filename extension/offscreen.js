/**
 * LINGUA AI — Chrome MV3 Offscreen OCR Dinleyicisi
 * Service worker içinde Web Worker olmadığı için yerel Tesseract.js OCR burada çalışır.
 */
(function () {
  'use strict';
  if (!browser.runtime || !browser.runtime.onMessage) return;

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'LINGUA_OFFSCREEN_OCR') return false;
    LinguaOcr.runDirectOcr(message.dataUrl, message.lang || 'eng')
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: (err && err.message) || String(err) }));
    return true;
  });
})();
