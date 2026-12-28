/**
 * LINGUA AI — MyMemory Translation API Servis Katmanı (Firefox & Chrome Uzantısı)
 * - 2. öncelikli çeviri motoru olarak çalışır (1. DeepL -> 2. MyMemory -> 3. LibreTranslate).
 * - İsteğe bağlı API anahtarı (`key`) veya e-posta (`de` — günlük limiti 5K'dan 50K karaktere çıkarır)
 *   Web Crypto API (AES-GCM 256-bit) ile şifrelenerek yalnızca cihazda saklanır.
 * - 500 baytlık GET sınırını aşmamak için uzun metinleri otomatik olarak cümlelerden böler.
 */
(function (root) {
  'use strict';

  const API_BASE = 'https://api.mymemory.translated.net/get';
  const VAULT_KEY = 'linguaEncryptedMyMemoryKey';
  const DEVICE_KEY_NAME = 'linguaVaultDeviceKey';
  const REQUEST_TIMEOUT_MS = 16000;
  const MAX_CHUNK_BYTES = 440;

  function parseEntryList(raw) {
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

  function isEmailEntry(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || '').trim());
  }

  function mapLangCode(code) {
    const c = String(code || '').trim().toLowerCase();
    if (!c || c === 'auto') return 'autodetect';
    if (c === 'zh-tw' || c === 'zh-hant' || c === 'zt') return 'zh-TW';
    if (c === 'zh-cn' || c === 'zh-hans' || c === 'zh') return 'zh-CN';
    return c.split('-')[0];
  }

  function utf8Len(str) {
    return new TextEncoder().encode(String(str || '')).length;
  }

  function chunkTextByBytes(text, maxBytes = MAX_CHUNK_BYTES) {
    const clean = String(text || '').trim();
    if (!clean) return [];
    if (utf8Len(clean) <= maxBytes) return [clean];

    const sentences = clean.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+/g) || [clean];
    const chunks = [];
    let current = '';

    for (const partRaw of sentences) {
      const part = partRaw.trim();
      if (!part) continue;
      const candidate = current ? current + ' ' + part : part;
      if (utf8Len(candidate) <= maxBytes) {
        current = candidate;
        continue;
      }
      if (current) {
        chunks.push(current);
        current = '';
      }
      if (utf8Len(part) <= maxBytes) {
        current = part;
        continue;
      }
      // Tek bir cümle bile 440 bayttan uzunsa kelimelerden böl
      const words = part.split(/\s+/);
      for (const word of words) {
        const wCand = current ? current + ' ' + word : word;
        if (utf8Len(wCand) <= maxBytes) {
          current = wCand;
        } else {
          if (current) chunks.push(current);
          current = word;
        }
      }
    }
    if (current) chunks.push(current);
    return chunks;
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

  async function saveEncryptedEntries(rawInput) {
    const list = parseEntryList(rawInput);
    if (list.length === 0) {
      await browser.storage.local.remove([VAULT_KEY]);
      return { saved: false, count: 0 };
    }
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(salt);
    crypto.getRandomValues(iv);
    const aesKey = await deriveAesKey(salt);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      new TextEncoder().encode(list.join('\n'))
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

  async function getEncryptedMeta() {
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

  async function getDecryptedEntries() {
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
      return parseEntryList(new TextDecoder().decode(plainBuf));
    } catch (_) {
      return [];
    }
  }

  async function clearEncryptedEntries() {
    await browser.storage.local.remove([VAULT_KEY]);
  }

  function normCaps(text) {
    if (root.LinguaLibre && typeof root.LinguaLibre.normalizeAllCapsForTranslation === 'function') {
      return root.LinguaLibre.normalizeAllCapsForTranslation(text);
    }
    return String(text || '').trim();
  }

  function polish(text, targetLang) {
    if (root.LinguaLibre && typeof root.LinguaLibre.polishTranslatedText === 'function') {
      return root.LinguaLibre.polishTranslatedText(text, targetLang);
    }
    return String(text || '').trim();
  }

  async function fetchWithTimeout(url, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { method: 'GET', signal: controller.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const e = new Error('MyMemory isteği zaman aşımına uğradı.');
        e.status = 504;
        throw e;
      }
      const e = new Error('MyMemory sunucusuna bağlanılamadı.');
      e.status = 0;
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function requestChunk(chunk, srcCode, tgtCode, credential) {
    const params = new URLSearchParams({
      q: normCaps(chunk),
      langpair: `${srcCode}|${tgtCode}`,
    });
    const cred = String(credential || '').trim();
    if (cred) {
      if (isEmailEntry(cred)) {
        params.set('de', cred);
      } else {
        params.set('key', cred);
      }
    }

    const res = await fetchWithTimeout(`${API_BASE}?${params.toString()}`);
    const rawText = await res.text();
    if (!res.ok) {
      const err = new Error(
        res.status === 429
          ? 'MyMemory günlük kota/hız sınırı doldu (429). Sıradaki motora geçiliyor.'
          : 'MyMemory sunucu hatası (' + res.status + ').'
      );
      err.status = res.status;
      err.isQuotaError = res.status === 429;
      throw err;
    }

    let data;
    try {
      data = JSON.parse(rawText);
    } catch (_) {
      throw new Error('MyMemory yanıtı okunamadı.');
    }

    const respStatus = Number(data && data.responseStatus);
    const quotaFinished = Boolean(data && data.quotaFinished);
    const translated = String((data && data.responseData && data.responseData.translatedText) || '');
    const details = String((data && data.responseDetails) || '');

    if (
      quotaFinished ||
      respStatus === 429 ||
      /YOU USED ALL AVAILABLE FREE TRANSLATIONS|QUOTA|DAILY LIMIT/i.test(translated + ' ' + details)
    ) {
      const err = new Error('MyMemory günlük çeviri kotası doldu. Sıradaki motora geçiliyor.');
      err.status = 429;
      err.isQuotaError = true;
      throw err;
    }
    if (respStatus === 403 || /INVALID.*KEY/i.test(details + ' ' + translated)) {
      const err = new Error('MyMemory API anahtarı geçersiz (403).');
      err.status = 403;
      err.isAuthError = true;
      throw err;
    }
    if (respStatus && respStatus !== 200) {
      const err = new Error(details ? 'MyMemory Hatası: ' + details : 'MyMemory hatası (' + respStatus + ').');
      err.status = respStatus;
      throw err;
    }

    const detected = String((data && data.responseData && data.responseData.detectedLanguage) || '').toLowerCase();
    return {
      translatedText: translated,
      detectedLangCode: detected || (srcCode === 'autodetect' ? 'auto' : srcCode),
    };
  }

  async function translate(text, sourceLang = 'auto', targetLang = 'tr', credentialOverride) {
    const clean = String(text || '').trim();
    if (!clean) throw new Error('Çevrilecek metin boş olamaz.');
    const srcCode = mapLangCode(sourceLang);
    const tgtCode = mapLangCode(targetLang);
    const cred =
      credentialOverride !== undefined
        ? String(credentialOverride || '').trim()
        : (await getDecryptedEntries())[0] || '';

    const chunks = chunkTextByBytes(clean, MAX_CHUNK_BYTES);
    const outParts = [];
    let detected = srcCode === 'autodetect' ? 'auto' : srcCode;

    for (const chunk of chunks) {
      const res = await requestChunk(chunk, srcCode, tgtCode, cred);
      if (detected === 'auto' && res.detectedLangCode && res.detectedLangCode !== 'auto') {
        detected = res.detectedLangCode;
      }
      outParts.push(res.translatedText || chunk);
    }

    return {
      translatedText: polish(outParts.join(' '), targetLang),
      detectedLangCode: detected,
      alternatives: [],
    };
  }

  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto', credentialOverride) {
    if (!Array.isArray(items) || items.length === 0) {
      return { translations: [], detectedLangCode: sourceLang || 'auto' };
    }
    const translations = new Array(items.length).fill('');
    let detected = sourceLang || 'auto';
    const concurrency = 2;

    for (let i = 0; i < items.length; i += concurrency) {
      const slice = items.slice(i, i + concurrency);
      const resList = await Promise.all(
        slice.map((item) => {
          const clean = String(item || '').trim();
          if (!clean) return Promise.resolve({ translatedText: '', detectedLangCode: detected });
          return translate(clean, sourceLang, targetLang, credentialOverride);
        })
      );
      resList.forEach((r, idx) => {
        translations[i + idx] = r.translatedText || items[i + idx];
        if (detected === 'auto' && r.detectedLangCode && r.detectedLangCode !== 'auto') {
          detected = r.detectedLangCode;
        }
      });
    }

    return { translations, detectedLangCode: detected };
  }

  async function testConnection(rawInput) {
    const entries = rawInput ? parseEntryList(rawInput) : await getDecryptedEntries();
    const targets = entries.length > 0 ? entries : [''];
    const results = [];
    for (let i = 0; i < targets.length; i++) {
      const cred = targets[i];
      const mode = !cred
        ? 'Anonim (5K/gün)'
        : isEmailEntry(cred)
          ? 'E-posta (50K/gün)'
          : 'API Anahtarı';
      try {
        const res = await translate('Hello', 'en', 'tr', cred);
        results.push({
          index: i + 1,
          ok: true,
          mode,
          sample: res.translatedText,
        });
      } catch (err) {
        results.push({
          index: i + 1,
          ok: false,
          mode,
          error: (err && err.message) || String(err),
        });
      }
    }
    return results;
  }

  root.LinguaMyMemory = {
    parseEntryList,
    isEmailEntry,
    saveEncryptedEntries,
    getEncryptedMeta,
    getDecryptedEntries,
    clearEncryptedEntries,
    translate,
    translateBatch,
    testConnection,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
