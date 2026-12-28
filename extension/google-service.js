/**
 * LINGUA AI — Google Translate (Ücretsiz GTX + Lingva Yedek) Servisi
 * Sıfır API anahtarı ile yüksek kaliteli anlık çeviri sağlar.
 */
(function (root) {
  'use strict';

  function mapLang(code) {
    const c = String(code || 'auto').trim();
    if (!c || c === 'auto') return 'auto';
    if (c === 'zt' || c === 'zh-TW' || c === 'zh-Hant') return 'zh-TW';
    if (c === 'zh' || c === 'zh-CN' || c === 'zh-Hans') return 'zh-CN';
    return c.split('-')[0].toLowerCase();
  }

  function polish(text, targetLang) {
    if (root.LinguaLibre && typeof root.LinguaLibre.polishTranslatedText === 'function') {
      return root.LinguaLibre.polishTranslatedText(text, targetLang);
    }
    return String(text || '').trim();
  }

  function normCaps(text) {
    if (root.LinguaLibre && typeof root.LinguaLibre.normalizeAllCapsForTranslation === 'function') {
      return root.LinguaLibre.normalizeAllCapsForTranslation(text);
    }
    return String(text || '').trim();
  }

  async function translateOne(text, targetLang = 'tr', sourceLang = 'auto') {
    const sl = mapLang(sourceLang);
    const tl = mapLang(targetLang);
    const q = normCaps(text);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(q)}`;

    const res = await fetch(url);
    if (!res.ok) {
      const err = new Error(`Google Translate hatası (${res.status})`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const segments = Array.isArray(data && data[0]) ? data[0] : [];
    const translated = segments.map((s) => String((s && s[0]) || '')).join('');
    const detected = typeof data[2] === 'string' ? data[2].toLowerCase() : sl;
    return {
      translatedText: polish(translated || text, targetLang),
      detectedLangCode: detected || 'auto',
    };
  }

  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto') {
    const results = new Array(items.length).fill('');
    let detected = sourceLang === 'auto' ? 'auto' : sourceLang;
    const concurrency = 4;
    let cursor = 0;

    const worker = async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        const orig = String(items[idx] || '').trim();
        if (!orig) {
          results[idx] = '';
          continue;
        }
        const single = await translateOne(orig, targetLang, sourceLang);
        results[idx] = single.translatedText;
        if (detected === 'auto' && single.detectedLangCode && single.detectedLangCode !== 'auto') {
          detected = single.detectedLangCode;
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
    return { translations: results, detectedLangCode: detected };
  }

  root.LinguaGoogle = {
    translateOne,
    translateBatch,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
