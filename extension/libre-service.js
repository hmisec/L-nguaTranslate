/**
 * LINGUA AI — LibreTranslate API Servis Katmanı (Firefox & Chrome Uzantısı)
 * - Kota sorunu yaşamadan kendi LibreTranslate sunucunuz veya resmi API üzerinden çeviri yapar.
 * - İsteğe bağlı API anahtarı Web Crypto API (AES-GCM 256-bit) ile şifrelenerek saklanır.
 * - Dahili LRU önbellek (500 kayıt), zaman aşımı ve otomatik tekrar deneme içerir.
 */
(function (root) {
  'use strict';

  const DEFAULT_URL = 'https://libretranslate.com';
  const LIBRE_VAULT_KEY = 'linguaEncryptedLibreKey';
  const DEVICE_KEY_NAME = 'linguaVaultDeviceKey';
  const REQUEST_TIMEOUT_MS = 20000;
  const MAX_RETRIES = 2;
  const MAX_CACHE = 500;
  const textCache = new Map();

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isLocalHostUrl(rawUrl) {
    try {
      const h = new URL(rawUrl).hostname.toLowerCase();
      return (
        h === 'localhost' ||
        h === '127.0.0.1' ||
        h === '0.0.0.0' ||
        h === '::1' ||
        h === '[::1]' ||
        /^192\.168\.\d+\.\d+$/.test(h) ||
        /^10\.\d+\.\d+\.\d+$/.test(h)
      );
    } catch (_) {
      return false;
    }
  }

  function normalizeBaseUrlStrict(raw) {
    let trimmed = String(raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) return DEFAULT_URL;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
      const isLocalPrefix = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/i.test(trimmed);
      trimmed = (isLocalPrefix ? 'http://' : 'https://') + trimmed;
    }
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch (_) {
      throw new Error('Geçersiz sunucu adresi: "' + raw + '". Örnek: http://127.0.0.1:5000');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Sunucu adresi http:// veya https:// ile başlamalıdır. Örnek: http://127.0.0.1:5000');
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  }

  function normalizeBaseUrl(raw) {
    try {
      return normalizeBaseUrlStrict(raw);
    } catch (_) {
      return DEFAULT_URL;
    }
  }

  function normalizeLangCode(code) {
    const c = String(code || 'auto').trim();
    if (c === 'auto') return 'auto';
    if (c === 'zh-TW') return 'zt';
    return c.toLowerCase();
  }

  function denormalizeLangCode(code) {
    const c = String(code || 'auto').trim().toLowerCase();
    if (c === 'zt') return 'zh-TW';
    return c;
  }

  /**
   * Çizgi romanlardaki TAMAMI BÜYÜK HARF metinleri LibreTranslate/Argos'un
   * çevirmeden geri döndürmesini önlemek için cümle düzenine çevirir.
   */
  function normalizeAllCapsForTranslation(text) {
    const s = String(text || '').trim();
    const letters = s.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF]/g);
    if (!letters || letters.length < 4) return s;
    const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
    if (upperCount / letters.length < 0.85) return s;
    const lower = s.toLowerCase();
    return lower.replace(/(^|[.!?]\s+)([a-z\u00e0-\u024f\u0430-\u044f])/g, (_, pre, ch) => pre + ch.toUpperCase());
  }

  /**
   * Çeviri sonrası noktalama boşluklarını, üç noktayı ve Türkçe büyük/küçük harf
   * kurallarını (ör. i -> İ) profesyonel dizgi kalitesine göre düzeltir.
   */
  function polishTranslatedText(text, targetLang) {
    let s = String(text || '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,!?;:…])/g, '$1')
      .replace(/\.{3,}/g, '…')
      .replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, '$1 $2')
      .trim();
    if (!s) return s;
    const isTr = String(targetLang || '').toLowerCase().startsWith('tr');
    const up = (ch) => (isTr ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());
    s = s.replace(/(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu, (_, pre, ch) => pre + up(ch));
    return s;
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  async function getOrCreateDeviceSecret() {
    const stored = await browser.storage.local.get([DEVICE_KEY_NAME]);
    if (stored && stored[DEVICE_KEY_NAME]) {
      return base64ToBytes(stored[DEVICE_KEY_NAME]);
    }
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    await browser.storage.local.set({ [DEVICE_KEY_NAME]: bytesToBase64(raw) });
    return raw;
  }

  async function deriveAesKey(saltBytes) {
    const secret = await getOrCreateDeviceSecret();
    const baseKey = await crypto.subtle.importKey(
      'raw',
      secret,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function saveEncryptedApiKey(plainApiKey) {
    const clean = String(plainApiKey || '').trim();
    if (!clean) {
      await browser.storage.local.remove([LIBRE_VAULT_KEY]);
      return { saved: false };
    }
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(salt);
    crypto.getRandomValues(iv);
    const key = await deriveAesKey(salt);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(clean)
    );
    const record = {
      v: 1,
      alg: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA256-100K',
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      cipher: bytesToBase64(new Uint8Array(cipherBuf)),
      updatedAt: new Date().toISOString(),
    };
    await browser.storage.local.set({ [LIBRE_VAULT_KEY]: record });
    return { saved: true, updatedAt: record.updatedAt };
  }

  async function getEncryptedKeyMeta() {
    const data = await browser.storage.local.get([LIBRE_VAULT_KEY]);
    const vault = data && data[LIBRE_VAULT_KEY];
    if (vault && vault.cipher) {
      return {
        exists: true,
        alg: vault.alg || 'AES-GCM-256',
        kdf: vault.kdf || 'PBKDF2-SHA256-100K',
        updatedAt: vault.updatedAt || null,
        cipherPreview: String(vault.cipher).slice(0, 18) + '...',
      };
    }
    return { exists: false };
  }

  async function getDecryptedApiKey() {
    const data = await browser.storage.local.get([LIBRE_VAULT_KEY]);
    const vault = data && data[LIBRE_VAULT_KEY];
    if (!vault || !vault.cipher || !vault.salt || !vault.iv) return '';
    try {
      const aesKey = await deriveAesKey(base64ToBytes(vault.salt));
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(vault.iv) },
        aesKey,
        base64ToBytes(vault.cipher)
      );
      return new TextDecoder().decode(plainBuf).trim();
    } catch (_) {
      return '';
    }
  }

  async function clearEncryptedApiKey() {
    await browser.storage.local.remove([LIBRE_VAULT_KEY]);
  }

  async function getConfig() {
    const data = await browser.storage.local.get(['linguaSettings']);
    const s = data.linguaSettings || {};
    const apiKey = await getDecryptedApiKey();
    return {
      libreUrl: normalizeBaseUrl(s.libreUrl || DEFAULT_URL),
      libreApiKey: apiKey,
      targetLang: s.targetLang || 'tr',
      ocrLang: s.ocrLang || 'eng',
      style: s.style || 'dogal',
      saveHistory: s.saveHistory !== false,
      showFloatingButton: s.showFloatingButton !== false,
      showImageOverlayButton: s.showImageOverlayButton !== false,
      theme: s.theme || 'dark',
    };
  }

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

  async function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('LibreTranslate isteği zaman aşımına uğradı.');
      }
      throw new Error(
        'LibreTranslate sunucusuna bağlanılamadı. Ayarlar bölümünden sunucu adresini kontrol edin.'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  function mapLibreError(status, rawText) {
    let serverMsg = '';
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && parsed.error) serverMsg = String(parsed.error);
    } catch (_) {
      // ignore non-JSON
    }
    if (/api key|portal\.libretranslate/i.test(serverMsg) || status === 403) {
      return 'LibreTranslate API anahtarı gerekiyor. Ayarlar bölümüne anahtarınızı girin veya anahtarsız çalışan yerel LibreTranslate sunucunuzu (ör. http://127.0.0.1:5000) yazın.';
    }
    if (status === 429) {
      return 'LibreTranslate hız sınırı aşıldı (429). Birkaç saniye sonra tekrar deneyin.';
    }
    if (status === 404) {
      return 'LibreTranslate uç noktası bulunamadı (404). Sunucu adresini (ör. https://libretranslate.com) kontrol edin.';
    }
    if (status >= 500) {
      return 'LibreTranslate sunucusunda geçici bir hata oluştu (' + status + ').';
    }
    return serverMsg ? 'LibreTranslate Hatası: ' + serverMsg : 'Çeviri isteği başarısız oldu (' + status + ').';
  }

  async function postJson(endpoint, payload, overrideConfig) {
    const config = overrideConfig || (await getConfig());
    const baseUrl = normalizeBaseUrlStrict(config.libreUrl || DEFAULT_URL);
    const url = baseUrl + endpoint;
    const body = { ...payload };
    // Yerel Docker sunucularına (127.0.0.1 / localhost) eski bulut anahtarını yanlışlıkla gönderme
    if (config.libreApiKey && (!isLocalHostUrl(baseUrl) || config.forceSendKey)) {
      body.api_key = config.libreApiKey;
    }

    let lastErr = null;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const text = await res.text();
        if (!res.ok) {
          const msg = mapLibreError(res.status, text);
          const err = new Error(msg);
          err.status = res.status;
          err.url = baseUrl;
          // 403/404 veya hız sınırında (429) aynı isteği arka arkaya tekrarlayıp limiti daha da doldurma
          if (res.status >= 500 && attempt < MAX_RETRIES) {
            lastErr = err;
            await sleep(450 * Math.pow(2, attempt));
            continue;
          }
          throw err;
        }
        return JSON.parse(text);
      } catch (err) {
        lastErr = err;
        if (attempt < MAX_RETRIES && /zaman aşımı|bağlanılamadı/i.test(String(err))) {
          await sleep(450 * Math.pow(2, attempt));
          continue;
        }
        throw err;
      }
    }
    throw lastErr || new Error('LibreTranslate isteği başarısız.');
  }

  async function detectLanguage(text, overrideConfig) {
    const clean = String(text || '').trim();
    if (!clean) return { language: 'auto', confidence: 0 };
    try {
      const data = await postJson('/detect', { q: clean.slice(0, 600) }, overrideConfig);
      if (Array.isArray(data) && data[0] && data[0].language) {
        return {
          language: denormalizeLangCode(data[0].language),
          confidence: Number(data[0].confidence || 0),
        };
      }
    } catch (_) {
      // Sessizce auto'ya düş
    }
    return { language: 'auto', confidence: 0 };
  }

  async function translate(text, sourceLang = 'auto', targetLang = 'tr', alternatives = 2) {
    const clean = String(text || '').trim();
    if (!clean) throw new Error('Çevrilecek metin boş olamaz.');
    const src = normalizeLangCode(sourceLang);
    const tgt = normalizeLangCode(targetLang);

    const cacheKey = `${src}|${tgt}|${alternatives}|${clean}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    const payload = {
      q: normalizeAllCapsForTranslation(clean),
      source: src,
      target: tgt,
      format: 'text',
    };
    if (alternatives > 0) {
      payload.alternatives = alternatives;
    }

    const data = await postJson('/translate', payload);
    const detected =
      data && data.detectedLanguage && data.detectedLanguage.language
        ? denormalizeLangCode(data.detectedLanguage.language)
        : src;

    const result = {
      translatedText: polishTranslatedText(String((data && data.translatedText) || ''), tgt),
      detectedLangCode: detected,
      alternatives: Array.isArray(data && data.alternatives)
        ? data.alternatives
            .filter((x) => typeof x === 'string' && x.trim())
            .map((x) => polishTranslatedText(x, tgt))
        : [],
    };
    cacheSet(cacheKey, result);
    return result;
  }

  /**
   * Yinelenen metinleri tekilleştirip önbellek kullanarak tek toplu istekte çevirir.
   * Sunucu dizi biçimini desteklemiyorsa kontrollü paralel tekil isteklere düşer.
   */
  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto') {
    if (!Array.isArray(items) || items.length === 0) return [];
    const src = normalizeLangCode(sourceLang);
    const tgt = normalizeLangCode(targetLang);

    const output = new Array(items.length).fill('');
    const missingMap = new Map();

    for (let i = 0; i < items.length; i++) {
      const clean = String(items[i] || '').trim();
      if (!clean) {
        output[i] = '';
        continue;
      }
      const key = `${src}|${tgt}|0|${clean}`;
      const cached = cacheGet(key);
      if (cached && cached.translatedText) {
        output[i] = cached.translatedText;
        continue;
      }
      if (!missingMap.has(clean)) missingMap.set(clean, []);
      missingMap.get(clean).push(i);
    }

    const uniqueTexts = Array.from(missingMap.keys());
    if (uniqueTexts.length === 0) return output;

    try {
      const data = await postJson('/translate', {
        q: uniqueTexts.map(normalizeAllCapsForTranslation),
        source: src,
        target: tgt,
        format: 'text',
      });
      if (data && Array.isArray(data.translatedText)) {
        uniqueTexts.forEach((orig, idx) => {
          const tr = polishTranslatedText(String(data.translatedText[idx] || orig), tgt);
          cacheSet(`${src}|${tgt}|0|${orig}`, {
            translatedText: tr,
            detectedLangCode: src,
            alternatives: [],
          });
          missingMap.get(orig).forEach((pos) => (output[pos] = tr));
        });
        return output;
      }
    } catch (batchErr) {
      // API anahtarı / hız sınırı / uç nokta hatalarında paralel tekil isteklere düşme!
      const st = batchErr && batchErr.status;
      if (st === 403 || st === 404 || st === 429 || /hız sınırı|API anahtarı|bağlanılamadı/i.test(String(batchErr && batchErr.message))) {
        throw batchErr;
      }
      // Bazı eski LibreTranslate sürümleri dizi `q` kabul etmez; kontrollü tekil isteklere geç
    }

    const concurrency = 2;
    for (let i = 0; i < uniqueTexts.length; i += concurrency) {
      const slice = uniqueTexts.slice(i, i + concurrency);
      const results = await Promise.all(
        slice.map((txt) => translate(txt, sourceLang, targetLang, 0))
      );
      slice.forEach((orig, idx) => {
        const tr = results[idx].translatedText || orig;
        missingMap.get(orig).forEach((pos) => (output[pos] = tr));
      });
    }
    return output;
  }

  async function testConnection(customUrl, customKey) {
    const config = await getConfig();
    const targetUrl = normalizeBaseUrlStrict(customUrl || config.libreUrl || DEFAULT_URL);
    const hasExplicitKey = customKey !== undefined && String(customKey).trim() !== '';
    const override = {
      libreUrl: targetUrl,
      libreApiKey: hasExplicitKey ? String(customKey).trim() : isLocalHostUrl(targetUrl) ? '' : config.libreApiKey || '',
      forceSendKey: hasExplicitKey,
    };
    try {
      const res = await postJson(
        '/translate',
        { q: 'Hello', source: 'en', target: 'tr', format: 'text' },
        override
      );
      return {
        ok: true,
        url: override.libreUrl,
        sample: String((res && res.translatedText) || ''),
      };
    } catch (err) {
      const msg = (err && err.message) || String(err);
      throw new Error('[' + targetUrl + '] ' + msg);
    }
  }

  root.LinguaLibre = {
    DEFAULT_URL,
    isLocalHostUrl,
    normalizeBaseUrl,
    normalizeBaseUrlStrict,
    normalizeAllCapsForTranslation,
    polishTranslatedText,
    getConfig,
    saveEncryptedApiKey,
    getEncryptedKeyMeta,
    getDecryptedApiKey,
    clearEncryptedApiKey,
    detectLanguage,
    translate,
    translateBatch,
    testConnection,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
