/**
 * LINGUA AI — Akıllı Çoklu API Öncelik ve Yedekleme Yönlendiricisi
 * Varsayılan sıra:
 *   1. DeepL API (tüm kayıtlı anahtarlar sırayla — en doğal Türkçe)
 *   2. MyMemory API (tüm kayıtlı anahtar/e-postalar sırayla — ücretsiz yedek)
 *   3. LibreTranslate (yerel Docker veya bulut — kotasız son yedek)
 *
 * Bir anahtar kota/429/456/403 hatası verdiğinde otomatik olarak soğuma süresine alınır
 * ve istek hiç kesilmeden sıradaki anahtar/sağlayıcı ile devam eder.
 */
(function (root) {
  'use strict';

  const COOLDOWN_STORAGE_KEY = 'linguaProviderCooldowns';
  const MAX_CACHE = 500;
  const textCache = new Map();
  let cooldownCache = null;

  const STYLE_DESCRIPTIONS = {
    dogal: 'Doğal, akıcı ve gündelik Türkçe/hedef dil',
    resmi: 'Resmi, kurumsal ve kibar üslup',
    gunluk: 'Samimi, rahat ve konuşma dili',
    akademik: 'Akademik, bilimsel ve terminolojik',
    teknik: 'Teknik, kesin ve yazılım/mühendislik odaklı',
  };

  function cacheGet(key) {
    const val = textCache.get(key);
    if (!val) return null;
    textCache.delete(key);
    textCache.set(key, val);
    return val;
  }

  function cacheSet(key, val) {
    if (textCache.size >= MAX_CACHE) {
      const oldest = textCache.keys().next().value;
      if (oldest) textCache.delete(oldest);
    }
    textCache.set(key, val);
  }

  async function loadCooldowns() {
    if (cooldownCache) return cooldownCache;
    try {
      const data = await browser.storage.local.get([COOLDOWN_STORAGE_KEY]);
      cooldownCache = (data && data[COOLDOWN_STORAGE_KEY]) || {};
    } catch (_) {
      cooldownCache = {};
    }
    return cooldownCache;
  }

  async function saveCooldowns() {
    try {
      await browser.storage.local.set({ [COOLDOWN_STORAGE_KEY]: cooldownCache || {} });
    } catch (_) {
      // ignore storage errors
    }
  }

  function keyFingerprint(key) {
    const s = String(key || '').trim();
    if (!s) return 'empty';
    return s.slice(0, 6) + '_' + s.slice(-4);
  }

  async function isCoolingDown(slotId) {
    const map = await loadCooldowns();
    const rec = map[slotId];
    if (!rec || !rec.until) return false;
    if (Date.now() >= rec.until) {
      delete map[slotId];
      await saveCooldowns();
      return false;
    }
    return true;
  }

  async function markCooldown(slotId, err) {
    const map = await loadCooldowns();
    const status = Number((err && err.status) || 0);
    const msg = String((err && err.message) || '');
    let durationMs = 45 * 1000;
    let reason = 'Geçici hata';

    if (status === 456 || /456|karakter kotası/i.test(msg)) {
      durationMs = 6 * 60 * 60 * 1000; // 6 saat
      reason = 'Aylık kota doldu (456)';
    } else if (status === 401 || status === 403 || /403|yetkisiz|geçersiz/i.test(msg)) {
      durationMs = 30 * 60 * 1000; // 30 dakika
      reason = 'Anahtar hatası (403)';
    } else if (status === 429 || /429|kota|hız sınırı|resource_exhausted/i.test(msg)) {
      const isDaily = /day|daily|limit:\s*0/i.test(msg);
      durationMs = isDaily ? 20 * 60 * 1000 : 2 * 60 * 1000;
      reason = isDaily ? 'Günlük kota doldu (429)' : 'Hız sınırı (429)';
    } else if (status === 504 || status === 0 || /bağlanılamadı|zaman aşımı/i.test(msg)) {
      durationMs = 30 * 1000;
      reason = 'Bağlantı hatası';
    }

    map[slotId] = {
      until: Date.now() + durationMs,
      reason,
      status,
    };
    await saveCooldowns();
  }

  async function resetCooldowns() {
    cooldownCache = {};
    try {
      await browser.storage.local.remove([COOLDOWN_STORAGE_KEY]);
    } catch (_) {
      // ignore
    }
  }

  async function getRoutingConfig() {
    const data = await browser.storage.local.get(['linguaSettings']);
    const s = (data && data.linguaSettings) || {};
    const valid = ['deepl', 'openai', 'gemini', 'google', 'mymemory', 'libre'];
    const rawOrder = Array.isArray(s.providerOrder) ? s.providerOrder : valid;
    const order = [];
    rawOrder.forEach((p) => {
      if (valid.includes(p) && !order.includes(p)) order.push(p);
    });
    valid.forEach((p) => {
      if (!order.includes(p)) order.push(p);
    });
    return {
      order,
      targetLang: s.targetLang || 'tr',
      style: s.style || 'dogal',
      libreUrl: s.libreUrl || (root.LinguaLibre ? root.LinguaLibre.DEFAULT_URL : 'http://127.0.0.1:5000'),
      openaiKey: s.openaiKey || '',
      openaiBaseUrl: s.openaiBaseUrl || 'https://api.openai.com/v1',
      openaiModel: s.openaiModel || 'gpt-4o-mini',
    };
  }

  function langDisplayName(code) {
    if (root.LinguaTranslator && typeof root.LinguaTranslator.getLanguageName === 'function') {
      return root.LinguaTranslator.getLanguageName(code);
    }
    return code;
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

  async function translateBatchWithGemini(uniqueTexts, targetLang, sourceLang, style, apiKey) {
    const tgtLabel = langDisplayName(targetLang);
    const srcLabel = sourceLang && sourceLang !== 'auto' ? langDisplayName(sourceLang) : 'otomatik algılanan dil';
    const styleDesc = STYLE_DESCRIPTIONS[style] || STYLE_DESCRIPTIONS.dogal;
    const itemsForPrompt = uniqueTexts.map((t) => normCaps(t));

    const prompt = `Aşağıdaki JSON dizisindeki her metni ${srcLabel} dilinden ${tgtLabel} diline çevir.
Üslup: ${styleDesc}.
Çizgi roman/diyalog ifadelerini doğal, akıcı ve deyimlerine uygun çevir; anlam bozma veya açıklama ekleme.
Girdi sayısı: ${itemsForPrompt.length}. Sadece aşağıdaki JSON biçiminde döndür:
{
  "detectedLangCode": "en",
  "translations": ["çeviri 1", "çeviri 2"]
}

Girdi:
${JSON.stringify(itemsForPrompt)}`;

    const raw = await root.LinguaGemini.generate({
      systemInstruction: 'Profesyonel bir çevirmensin. Yalnızca istenen JSON yapısını eksiksiz döndür.',
      parts: [{ text: prompt }],
      responseMimeType: 'application/json',
      fastMode: true,
      apiKeyOverride: apiKey,
      noRetryOnQuota: true,
    });

    const parsed = root.LinguaGemini.safeParseJson(raw);
    const arr = Array.isArray(parsed && parsed.translations) ? parsed.translations : null;
    if (!arr || arr.length !== uniqueTexts.length) {
      throw new Error('Gemini toplu çeviri dizi uzunluğu eşleşmedi.');
    }
    return {
      detectedLangCode: String((parsed && parsed.detectedLangCode) || sourceLang || 'auto').toLowerCase(),
      translations: arr.map((t) => polish(String(t || ''), targetLang)),
    };
  }

  async function translateOneWithGemini(text, targetLang, sourceLang, style, apiKey) {
    const tgtLabel = langDisplayName(targetLang);
    const srcLabel = sourceLang && sourceLang !== 'auto' ? langDisplayName(sourceLang) : 'otomatik algılanan dil';
    const styleDesc = STYLE_DESCRIPTIONS[style] || STYLE_DESCRIPTIONS.dogal;

    const prompt = `Aşağıdaki metni ${srcLabel} dilinden ${tgtLabel} diline çevir.
Üslup: ${styleDesc}.
Sadece çevrilmiş metni yaz; tırnak, giriş cümlesi veya açıklama ekleme.

Metin:
${normCaps(text)}`;

    const raw = await root.LinguaGemini.generate({
      systemInstruction: 'Profesyonel ve doğal çeviri yapan bir dil uzmanısın. Yalnızca çeviriyi döndür.',
      parts: [{ text: prompt }],
      fastMode: true,
      apiKeyOverride: apiKey,
      noRetryOnQuota: true,
    });

    return {
      translatedText: polish(raw, targetLang),
      detectedLangCode: sourceLang || 'auto',
      alternatives: [],
    };
  }

  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto', style = 'dogal') {
    if (!Array.isArray(items) || items.length === 0) {
      return { translations: [], detectedLangCode: sourceLang || 'auto', engine: 'cache' };
    }
    const src = String(sourceLang || 'auto').trim().toLowerCase();
    const tgt = String(targetLang || 'tr').trim().toLowerCase();
    const output = new Array(items.length).fill('');
    const missingMap = new Map();
    let detectedLangCode = src;

    for (let i = 0; i < items.length; i++) {
      const clean = String(items[i] || '').trim();
      if (!clean) {
        output[i] = '';
        continue;
      }
      const cKey = `${src}|${tgt}|${style}|${clean}`;
      const cached = cacheGet(cKey);
      if (cached && cached.translatedText) {
        output[i] = cached.translatedText;
        if (detectedLangCode === 'auto' && cached.detectedLangCode && cached.detectedLangCode !== 'auto') {
          detectedLangCode = cached.detectedLangCode;
        }
        continue;
      }
      if (!missingMap.has(clean)) missingMap.set(clean, []);
      missingMap.get(clean).push(i);
    }

    const uniqueTexts = Array.from(missingMap.keys());
    if (uniqueTexts.length === 0) {
      return { translations: output, detectedLangCode, engine: 'cache' };
    }

    const cfg = await getRoutingConfig();
    const errors = [];

    for (const provider of cfg.order) {
      if (provider === 'deepl' && root.LinguaDeepL) {
        if (!root.LinguaDeepL.isTargetSupported(tgt)) continue;
        const keys = await root.LinguaDeepL.getDecryptedApiKeys();
        for (let i = 0; i < keys.length; i++) {
          const slotId = `deepl:${keyFingerprint(keys[i])}`;
          if (await isCoolingDown(slotId)) continue;
          try {
            const res = await root.LinguaDeepL.translateBatch(uniqueTexts, tgt, src, keys[i]);
            uniqueTexts.forEach((orig, idx) => {
              const tr = res.translations[idx] || orig;
              cacheSet(`${src}|${tgt}|${style}|${orig}`, {
                translatedText: tr,
                detectedLangCode: res.detectedLangCode || src,
                alternatives: [],
                engine: 'deepl',
              });
              missingMap.get(orig).forEach((pos) => (output[pos] = tr));
            });
            return {
              translations: output,
              detectedLangCode: res.detectedLangCode || detectedLangCode,
              engine: `deepl${keys.length > 1 ? `-#${i + 1}` : ''}`,
            };
          } catch (err) {
            errors.push(`DeepL #${i + 1}: ${err.message || err}`);
            if (!(err && err.skipProvider)) {
              await markCooldown(slotId, err);
            }
          }
        }
      }

      if (provider === 'openai' && root.LinguaOpenAI && cfg.openaiKey) {
        const slotId = `openai:${keyFingerprint(cfg.openaiKey)}`;
        if (!(await isCoolingDown(slotId))) {
          try {
            const res = await root.LinguaOpenAI.translateBatch(uniqueTexts, tgt, src, style, {
              apiKey: cfg.openaiKey,
              baseUrl: cfg.openaiBaseUrl,
              model: cfg.openaiModel,
            });
            uniqueTexts.forEach((orig, idx) => {
              const tr = res.translations[idx] || orig;
              cacheSet(`${src}|${tgt}|${style}|${orig}`, {
                translatedText: tr,
                detectedLangCode: res.detectedLangCode || src,
                alternatives: [],
                engine: 'openai',
              });
              missingMap.get(orig).forEach((pos) => (output[pos] = tr));
            });
            return {
              translations: output,
              detectedLangCode: res.detectedLangCode || detectedLangCode,
              engine: `openai (${cfg.openaiModel})`,
            };
          } catch (err) {
            errors.push(`OpenAI: ${err.message || err}`);
            await markCooldown(slotId, err);
          }
        }
      }

      if (provider === 'gemini' && root.LinguaGemini) {
        const gKeys = await root.LinguaGemini.getDecryptedApiKeys();
        for (let i = 0; i < gKeys.length; i++) {
          const slotId = `gemini:${keyFingerprint(gKeys[i])}`;
          if (await isCoolingDown(slotId)) continue;
          try {
            const res = await translateBatchWithGemini(uniqueTexts, tgt, src, style, gKeys[i]);
            uniqueTexts.forEach((orig, idx) => {
              const tr = res.translations[idx] || orig;
              cacheSet(`${src}|${tgt}|${style}|${orig}`, {
                translatedText: tr,
                detectedLangCode: res.detectedLangCode || src,
                alternatives: [],
                engine: 'gemini',
              });
              missingMap.get(orig).forEach((pos) => (output[pos] = tr));
            });
            return {
              translations: output,
              detectedLangCode: res.detectedLangCode || detectedLangCode,
              engine: `gemini${gKeys.length > 1 ? `-#${i + 1}` : ''}`,
            };
          } catch (err) {
            errors.push(`Gemini #${i + 1}: ${err.message || err}`);
            await markCooldown(slotId, err);
          }
        }
      }

      if (provider === 'google' && root.LinguaGoogle) {
        const slotId = 'google:gtx';
        if (!(await isCoolingDown(slotId))) {
          try {
            const res = await root.LinguaGoogle.translateBatch(uniqueTexts, tgt, src);
            uniqueTexts.forEach((orig, idx) => {
              const tr = res.translations[idx] || orig;
              cacheSet(`${src}|${tgt}|${style}|${orig}`, {
                translatedText: tr,
                detectedLangCode: res.detectedLangCode || src,
                alternatives: [],
                engine: 'google',
              });
              missingMap.get(orig).forEach((pos) => (output[pos] = tr));
            });
            return {
              translations: output,
              detectedLangCode: res.detectedLangCode || detectedLangCode,
              engine: 'google_translate',
            };
          } catch (err) {
            errors.push(`Google Translate: ${err.message || err}`);
            await markCooldown(slotId, err);
          }
        }
      }

      if (provider === 'mymemory' && root.LinguaMyMemory) {
        const entries = await root.LinguaMyMemory.getDecryptedEntries();
        // Kayıtlı anahtar/e-posta yoksa MyMemory anonim (5K/gün) kotasını yalnızca kullanıcı hiç anahtar eklemediyse atla
        if (entries.length > 0) {
          for (let i = 0; i < entries.length; i++) {
            const slotId = `mymemory:${keyFingerprint(entries[i])}`;
            if (await isCoolingDown(slotId)) continue;
            try {
              const res = await root.LinguaMyMemory.translateBatch(uniqueTexts, tgt, src, entries[i]);
              uniqueTexts.forEach((orig, idx) => {
                const tr = res.translations[idx] || orig;
                cacheSet(`${src}|${tgt}|${style}|${orig}`, {
                  translatedText: tr,
                  detectedLangCode: res.detectedLangCode || src,
                  alternatives: [],
                  engine: 'mymemory',
                });
                missingMap.get(orig).forEach((pos) => (output[pos] = tr));
              });
              return {
                translations: output,
                detectedLangCode: res.detectedLangCode || detectedLangCode,
                engine: `mymemory${entries.length > 1 ? `-#${i + 1}` : ''}`,
              };
            } catch (err) {
              errors.push(`MyMemory #${i + 1}: ${err.message || err}`);
              await markCooldown(slotId, err);
            }
          }
        }
      }

      if (provider === 'libre' && root.LinguaLibre) {
        const slotId = `libre:${cfg.libreUrl}`;
        if (await isCoolingDown(slotId)) {
          // Eğer sırada başka kullanılabilir sağlayıcı kalmadıysa yine de bir kez LibreTranslate'i dene
          const isLast = provider === cfg.order[cfg.order.length - 1];
          if (!isLast) continue;
        }
        try {
          const translations = await root.LinguaLibre.translateBatch(uniqueTexts, tgt, src);
          uniqueTexts.forEach((orig, idx) => {
            const tr = translations[idx] || orig;
            cacheSet(`${src}|${tgt}|${style}|${orig}`, {
              translatedText: tr,
              detectedLangCode: src,
              alternatives: [],
              engine: 'libretranslate',
            });
            missingMap.get(orig).forEach((pos) => (output[pos] = tr));
          });
          return {
            translations: output,
            detectedLangCode: detectedLangCode || src,
            engine: 'libretranslate',
          };
        } catch (err) {
          errors.push(`LibreTranslate: ${err.message || err}`);
          await markCooldown(slotId, err);
        }
      }
    }

    throw new Error(
      errors.length > 0
        ? 'Tüm çeviri motorları başarısız oldu:\n' + errors.join('\n')
        : 'Kullanılabilir çeviri motoru bulunamadı. Ayarlar bölümünden en az bir API anahtarı veya yerel LibreTranslate sunucusu yapılandırın.'
    );
  }

  async function translate(text, sourceLang = 'auto', targetLang = 'tr', style = 'dogal', alternatives = 0) {
    const clean = String(text || '').trim();
    if (!clean) throw new Error('Çevrilecek metin boş olamaz.');
    const src = String(sourceLang || 'auto').trim().toLowerCase();
    const tgt = String(targetLang || 'tr').trim().toLowerCase();

    const cKey = `${src}|${tgt}|${style}|${clean}`;
    const cached = cacheGet(cKey);
    if (cached && cached.translatedText) return cached;

    const batch = await translateBatch([clean], tgt, src, style);
    const out = {
      translatedText: batch.translations[0] || '',
      detectedLangCode: batch.detectedLangCode || src,
      alternatives: [],
      engine: batch.engine || 'unknown',
    };
    void alternatives;
    cacheSet(cKey, out);
    return out;
  }

  async function getActiveGeminiOcrKey() {
    if (!root.LinguaGemini) return null;
    const keys = await root.LinguaGemini.getDecryptedApiKeys();
    for (let i = 0; i < keys.length; i++) {
      const slotId = `gemini:${keyFingerprint(keys[i])}`;
      if (!(await isCoolingDown(slotId))) {
        return { key: keys[i], slotId, index: i + 1, total: keys.length };
      }
    }
    return null;
  }

  async function getAvailableGeminiOcrKeys() {
    if (!root.LinguaGemini) return [];
    const keys = await root.LinguaGemini.getDecryptedApiKeys();
    const available = [];
    for (let i = 0; i < keys.length; i++) {
      const slotId = `gemini:${keyFingerprint(keys[i])}`;
      if (!(await isCoolingDown(slotId))) {
        available.push({ key: keys[i], slotId, index: i + 1, total: keys.length });
      }
    }
    return available;
  }

  async function getActiveProviderStatus() {
    const cfg = await getRoutingConfig();
    const map = await loadCooldowns();
    const now = Date.now();
    const rows = [];

    const fmtStatus = (slotId) => {
      const rec = map[slotId];
      if (!rec || now >= rec.until) return { state: 'ready', text: 'Hazır' };
      const secs = Math.ceil((rec.until - now) / 1000);
      const timeLabel = secs >= 60 ? `${Math.ceil(secs / 60)} dk` : `${secs} sn`;
      return { state: 'cooldown', text: `${rec.reason} · ${timeLabel} beklemede` };
    };

    const deeplKeys = root.LinguaDeepL ? await root.LinguaDeepL.getDecryptedApiKeys() : [];
    const mymemoryEntries = root.LinguaMyMemory ? await root.LinguaMyMemory.getDecryptedEntries() : [];

    cfg.order.forEach((provider, orderIdx) => {
      if (provider === 'deepl') {
        if (deeplKeys.length === 0) {
          rows.push({ order: orderIdx + 1, provider: 'DeepL', label: 'DeepL API', state: 'empty', text: 'Anahtar eklenmedi (atlanıyor)' });
        } else {
          deeplKeys.forEach((k, i) => {
            const st = fmtStatus(`deepl:${keyFingerprint(k)}`);
            rows.push({
              order: orderIdx + 1,
              provider: 'DeepL',
              label: `DeepL #${i + 1} (${k.endsWith(':fx') ? 'Free' : 'Pro'})`,
              state: st.state,
              text: st.text,
            });
          });
        }
      }
      if (provider === 'mymemory') {
        if (mymemoryEntries.length === 0) {
          rows.push({ order: orderIdx + 1, provider: 'MyMemory', label: 'MyMemory API', state: 'empty', text: 'Anahtar/e-posta eklenmedi (atlanıyor)' });
        } else {
          mymemoryEntries.forEach((k, i) => {
            const st = fmtStatus(`mymemory:${keyFingerprint(k)}`);
            const kind = root.LinguaMyMemory && root.LinguaMyMemory.isEmailEntry(k) ? 'E-posta 50K/gün' : 'API Key';
            rows.push({
              order: orderIdx + 1,
              provider: 'MyMemory',
              label: `MyMemory #${i + 1} (${kind})`,
              state: st.state,
              text: st.text,
            });
          });
        }
      }
      if (provider === 'libre') {
        const st = fmtStatus(`libre:${cfg.libreUrl}`);
        rows.push({
          order: orderIdx + 1,
          provider: 'LibreTranslate',
          label: `LibreTranslate (${cfg.libreUrl})`,
          state: st.state,
          text: st.text,
        });
      }
    });

    return { order: cfg.order, rows };
  }

  root.LinguaRouter = {
    getRoutingConfig,
    translate,
    translateBatch,
    getActiveGeminiOcrKey,
    getAvailableGeminiOcrKeys,
    markCooldown,
    resetCooldowns,
    getActiveProviderStatus,
    keyFingerprint,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
