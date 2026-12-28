/**
 * LINGUA AI — DeepL API Servis Katmanı (Firefox & Chrome Uzantısı)
 * - Doğal ve profesyonel çeviri kalitesi için 1. öncelikli çeviri motoru.
 * - ":fx" ile biten ücretsiz anahtarları otomatik olarak api-free.deepl.com adresine yönlendirir.
 * - Birden fazla API anahtarını (satır/virgül ile ayrılmış) tek şifreli kasada AES-GCM 256-bit ile saklar.
 */
(function (root) {
  'use strict';

  const FREE_BASE = 'https://api-free.deepl.com';
  const PRO_BASE = 'https://api.deepl.com';
  const VAULT_KEY = 'linguaEncryptedDeepLKey';
  const DEVICE_KEY_NAME = 'linguaVaultDeviceKey';
  const REQUEST_TIMEOUT_MS = 18000;

  const SUPPORTED_TARGETS = new Set([
    'AR', 'BG', 'CS', 'DA', 'DE', 'EL', 'EN', 'EN-GB', 'EN-US', 'ES', 'ET',
    'FI', 'FR', 'HU', 'ID', 'IT', 'JA', 'KO', 'LT', 'LV', 'NB', 'NL', 'PL',
    'PT', 'PT-BR', 'PT-PT', 'RO', 'RU', 'SK', 'SL', 'SV', 'TR', 'UK',
    'ZH', 'ZH-HANS', 'ZH-HANT',
  ]);

  function parseKeyList(raw) {
    const seen = new Set();
    return String(raw || '')
      .split(/[\r\n,;]+/)
      .map((s) => s.trim())
      .filter((s) => {
        if (!s || seen.has(s)) return false;
        seen.add(s);
        return true;
      });
  }

  function getBaseUrlForKey(apiKey) {
    return String(apiKey || '').trim().endsWith(':fx') ? FREE_BASE : PRO_BASE;
  }

  function mapLangCode(code, isTarget) {
    const c = String(code || '').trim().toLowerCase();
    if (!c || c === 'auto') return isTarget ? 'TR' : null;
    if (c === 'zh-tw' || c === 'zh-hant' || c === 'zt') return isTarget ? 'ZH-HANT' : 'ZH';
    if (c === 'zh-cn' || c === 'zh-hans' || c === 'zh') return isTarget ? 'ZH-HANS' : 'ZH';
    if (c === 'en') return isTarget ? 'EN-US' : 'EN';
    if (c === 'pt') return isTarget ? 'PT-PT' : 'PT';
    if (c === 'no' || c === 'nb' || c === 'nn') return 'NB';
    return c.split('-')[0].toUpperCase();
  }

  function isTargetSupported(targetLang) {
    const mapped = mapLangCode(targetLang, true);
    return SUPPORTED_TARGETS.has(mapped);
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

  async function saveEncryptedApiKeys(rawInput) {
    const list = parseKeyList(rawInput);
    if (list.length === 0) {
      await browser.storage.local.remove([VAULT_KEY]);
      return { saved: false, count: 0 };
    }
    const joined = list.join('\n');
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(salt);
    crypto.getRandomValues(iv);
    const aesKey = await deriveAesKey(salt);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      new TextEncoder().encode(joined)
    );
    const record = {
      v: 1,
      alg: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA256-100K',
      count: list.length,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      cipher: bytesToBase64(new Uint8Array(cipherBuf)),
      updatedAt: new Date().toISOString(),
    };
    await browser.storage.local.set({ [VAULT_KEY]: record });
    return { saved: true, count: list.length, updatedAt: record.updatedAt };
  }

  async function getEncryptedKeyMeta() {
    const data = await browser.storage.local.get([VAULT_KEY]);
    const vault = data && data[VAULT_KEY];
    if (vault && vault.cipher) {
      return {
        exists: true,
        count: Number(vault.count || 1),
        alg: vault.alg || 'AES-GCM-256',
        updatedAt: vault.updatedAt || null,
      };
    }
    return { exists: false, count: 0 };
  }

  async function getDecryptedApiKeys() {
    const data = await browser.storage.local.get([VAULT_KEY]);
    const vault = data && data[VAULT_KEY];
    if (!vault || !vault.cipher || !vault.salt || !vault.iv) return [];
    try {
      const aesKey = await deriveAesKey(base64ToBytes(vault.salt));
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(vault.iv) },
        aesKey,
        base64ToBytes(vault.cipher)
      );
      return parseKeyList(new TextDecoder().decode(plainBuf));
    } catch (_) {
      return [];
    }
  }

  async function clearEncryptedApiKeys() {
    await browser.storage.local.remove([VAULT_KEY]);
  }

  async function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const e = new Error('DeepL isteği zaman aşımına uğradı.');
        e.status = 504;
        throw e;
      }
      const e = new Error('DeepL sunucusuna bağlanılamadı.');
      e.status = 0;
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  function buildDeepLError(status, rawText) {
    let msg = '';
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && parsed.message) msg = String(parsed.message);
    } catch (_) {
      // ignore non-JSON
    }
    let userMsg;
    if (status === 456) {
      userMsg = 'DeepL karakter kotası doldu (456). Sıradaki motora geçiliyor.';
    } else if (status === 429) {
      userMsg = 'DeepL hız sınırı aşıldı (429). Sıradaki motora geçiliyor.';
    } else if (status === 403 || status === 401) {
      userMsg = 'DeepL API anahtarı geçersiz veya yetkisiz (403).';
    } else if (status === 400) {
      userMsg = msg ? 'DeepL istek hatası: ' + msg : 'DeepL bu isteği veya dili desteklemiyor (400).';
    } else {
      userMsg = msg ? 'DeepL Hatası: ' + msg : 'DeepL sunucu hatası (' + status + ').';
    }
    const err = new Error(userMsg);
    err.status = status;
    err.isQuotaError = status === 456;
    err.isRateLimit = status === 429;
    err.isAuthError = status === 401 || status === 403;
    return err;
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

  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto', apiKeyOverride) {
    if (!Array.isArray(items) || items.length === 0) {
      return { translations: [], detectedLangCode: sourceLang || 'auto' };
    }
    const apiKey = String(apiKeyOverride || '').trim() || (await getDecryptedApiKeys())[0] || '';
    if (!apiKey) {
      const e = new Error('DeepL API anahtarı tanımlı değil.');
      e.status = 403;
      e.isAuthError = true;
      throw e;
    }
    if (!isTargetSupported(targetLang)) {
      const e = new Error('DeepL bu hedef dili desteklemiyor: ' + targetLang);
      e.status = 400;
      e.skipProvider = true;
      throw e;
    }

    const baseUrl = getBaseUrlForKey(apiKey);
    const body = {
      text: items.map((x) => normCaps(String(x || ''))),
      target_lang: mapLangCode(targetLang, true),
    };
    const srcMapped = mapLangCode(sourceLang, false);
    if (srcMapped && SUPPORTED_TARGETS.has(srcMapped)) {
      body.source_lang = srcMapped;
    }

    const res = await fetchWithTimeout(`${baseUrl}/v2/translate`, {
      method: 'POST',
      headers: {
        Authorization: 'DeepL-Auth-Key ' + apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const rawText = await res.text();
    if (!res.ok) throw buildDeepLError(res.status, rawText);

    const data = JSON.parse(rawText);
    const list = Array.isArray(data && data.translations) ? data.translations : [];
    const translations = items.map((orig, idx) => {
      const entry = list[idx];
      return polish(entry && entry.text ? entry.text : orig, targetLang);
    });
    const firstDetected = list[0] && list[0].detected_source_language
      ? String(list[0].detected_source_language).toLowerCase()
      : sourceLang || 'auto';

    return {
      translations,
      detectedLangCode: firstDetected,
    };
  }

  async function translate(text, sourceLang = 'auto', targetLang = 'tr', apiKeyOverride) {
    const clean = String(text || '').trim();
    if (!clean) throw new Error('Çevrilecek metin boş olamaz.');
    const res = await translateBatch([clean], targetLang, sourceLang, apiKeyOverride);
    return {
      translatedText: res.translations[0] || '',
      detectedLangCode: res.detectedLangCode || sourceLang || 'auto',
      alternatives: [],
    };
  }

  async function checkUsage(apiKeyOverride) {
    const keys = apiKeyOverride
      ? parseKeyList(apiKeyOverride)
      : await getDecryptedApiKeys();
    if (keys.length === 0) {
      throw new Error('Test etmek için en az bir DeepL API anahtarı girin.');
    }
    const results = [];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const baseUrl = getBaseUrlForKey(key);
      try {
        const res = await fetchWithTimeout(`${baseUrl}/v2/usage`, {
          method: 'GET',
          headers: { Authorization: 'DeepL-Auth-Key ' + key },
        }, 12000);
        const text = await res.text();
        if (!res.ok) {
          throw buildDeepLError(res.status, text);
        }
        const data = JSON.parse(text);
        const used = Number(data.character_count || 0);
        const limit = Number(data.character_limit || 0);
        results.push({
          index: i + 1,
          ok: true,
          tier: key.endsWith(':fx') ? 'Free' : 'Pro',
          used,
          limit,
          remaining: Math.max(0, limit - used),
        });
      } catch (err) {
        results.push({
          index: i + 1,
          ok: false,
          error: (err && err.message) || String(err),
        });
      }
    }
    return results;
  }

  root.LinguaDeepL = {
    parseKeyList,
    getBaseUrlForKey,
    isTargetSupported,
    saveEncryptedApiKeys,
    getEncryptedKeyMeta,
    getDecryptedApiKeys,
    clearEncryptedApiKeys,
    translate,
    translateBatch,
    checkUsage,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
