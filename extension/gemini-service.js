/**
 * LINGUA AI — Gemini AI Servis Katmanı (Firefox & Chrome Uzantısı)
 * API anahtarı hiçbir zaman kaynak kodda bulunmaz.
 * Anahtar, Web Crypto API (AES-GCM 256-bit) ile şifrelenerek yalnızca
 * kullanıcının yerel browser.storage.local alanında saklanır.
 */
(function (root) {
  'use strict';

  const DEFAULT_MODEL = 'gemini-2.5-flash';
  const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
  const MAX_RETRIES = 2;
  const REQUEST_TIMEOUT_MS = 28000;
  const VAULT_KEY = 'linguaEncryptedApiKey';
  const DEVICE_KEY_NAME = 'linguaVaultDeviceKey';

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

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) {
      bin += String.fromCharCode(arr[i]);
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      arr[i] = bin.charCodeAt(i);
    }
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

  async function deriveAesKey(saltBytes, passphrase) {
    const enc = new TextEncoder();
    let keyMaterialBytes;
    if (passphrase && passphrase.trim()) {
      keyMaterialBytes = enc.encode(passphrase.trim());
    } else {
      keyMaterialBytes = await getOrCreateDeviceSecret();
    }
    const baseKey = await crypto.subtle.importKey(
      'raw',
      keyMaterialBytes,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: 100000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function saveEncryptedApiKey(plainApiKey, passphrase = '') {
    const clean = String(plainApiKey || '').trim();
    if (!clean) {
      await browser.storage.local.remove([VAULT_KEY]);
      return { saved: false, hasPassphrase: false };
    }
    const enc = new TextEncoder();
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(salt);
    crypto.getRandomValues(iv);

    const hasPassphrase = Boolean(passphrase && passphrase.trim());
    const aesKey = await deriveAesKey(salt, passphrase);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      enc.encode(clean)
    );

    const record = {
      v: 1,
      alg: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA256-100K',
      hasPassphrase,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      cipher: bytesToBase64(new Uint8Array(cipherBuf)),
      updatedAt: new Date().toISOString(),
    };

    await browser.storage.local.set({ [VAULT_KEY]: record });
    const data = await browser.storage.local.get(['linguaSettings']);
    if (data && data.linguaSettings && data.linguaSettings.apiKey) {
      const cleanedSettings = { ...data.linguaSettings };
      delete cleanedSettings.apiKey;
      await browser.storage.local.set({ linguaSettings: cleanedSettings });
    }
    return { saved: true, hasPassphrase, updatedAt: record.updatedAt };
  }

  async function getEncryptedKeyMeta() {
    const data = await browser.storage.local.get([VAULT_KEY, 'linguaSettings']);
    const vault = data && data[VAULT_KEY];
    if (vault && vault.cipher) {
      return {
        exists: true,
        alg: vault.alg || 'AES-GCM-256',
        kdf: vault.kdf || 'PBKDF2-SHA256-100K',
        hasPassphrase: Boolean(vault.hasPassphrase),
        updatedAt: vault.updatedAt || null,
        cipherPreview: String(vault.cipher).slice(0, 18) + '...',
      };
    }
    const legacy = data && data.linguaSettings && data.linguaSettings.apiKey;
    if (legacy) {
      return {
        exists: true,
        alg: 'Düz metin (taşınmayı bekliyor)',
        kdf: '-',
        hasPassphrase: false,
        updatedAt: null,
        cipherPreview: null,
      };
    }
    return { exists: false };
  }

  async function getDecryptedApiKey(passphrase = '') {
    const data = await browser.storage.local.get([VAULT_KEY, 'linguaSettings']);
    const vault = data && data[VAULT_KEY];
    if (vault && vault.cipher && vault.salt && vault.iv) {
      if (vault.hasPassphrase && !passphrase) {
        return '';
      }
      try {
        const salt = base64ToBytes(vault.salt);
        const iv = base64ToBytes(vault.iv);
        const cipher = base64ToBytes(vault.cipher);
        const aesKey = await deriveAesKey(salt, passphrase);
        const plainBuf = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv },
          aesKey,
          cipher
        );
        return new TextDecoder().decode(plainBuf).trim();
      } catch (_) {
        throw new Error('Şifreli API anahtarı çözülemedi. Parolanızı kontrol edin.');
      }
    }
    return String((data && data.linguaSettings && data.linguaSettings.apiKey) || '').trim();
  }

  async function getDecryptedApiKeys(passphrase = '') {
    try {
      const raw = await getDecryptedApiKey(passphrase);
      return parseKeyList(raw);
    } catch (_) {
      return [];
    }
  }

  async function clearEncryptedApiKey() {
    await browser.storage.local.remove([VAULT_KEY]);
    const data = await browser.storage.local.get(['linguaSettings']);
    if (data && data.linguaSettings && data.linguaSettings.apiKey) {
      const cleaned = { ...data.linguaSettings };
      delete cleaned.apiKey;
      await browser.storage.local.set({ linguaSettings: cleaned });
    }
  }

  async function getConfig() {
    const data = await browser.storage.local.get(['linguaSettings']);
    const s = data.linguaSettings || {};
    let apiKey = '';
    try {
      apiKey = await getDecryptedApiKey('');
    } catch (_) {
      apiKey = '';
    }
    return {
      apiKey,
      model: (s.model || DEFAULT_MODEL).trim(),
      proxyUrl: (s.proxyUrl || '').trim(),
      targetLang: s.targetLang || 'tr',
      style: s.style || 'dogal',
      novelMode: s.novelMode !== false,
      aiTone: s.aiTone || 'cizgi-roman-konusma',
      contextCorrection: Boolean(s.contextCorrection),
      customGlossaryPrompt: String(s.customGlossaryPrompt || '').slice(0, 600),
      saveHistory: s.saveHistory !== false,
      showFloatingButton: s.showFloatingButton !== false,
      showImageOverlayButton: s.showImageOverlayButton !== false,
      privacyLocalOnlyWarning: s.privacyLocalOnlyWarning !== false,
      theme: s.theme || 'dark',
    };
  }

  const AI_TONE_INSTRUCTIONS = {
    'cizgi-roman-konusma':
      'Canlı, doğal, akıcı çizgi roman ve webtoon konuşma dili kullan. Balonlara sığacak kadar öz ve vurucu yaz; kelimesi kelimesine çeviri kokusundan tamamen kaçın.',
    'edebi-roman':
      'Zengin, akıcı ve edebi roman üslubu kullan. Cümle ritmini, mecazları ve anlatım derinliğini doğal Türkçe ile koru.',
    'gergin-aksiyon':
      'Kısa, tempolu, gerilimli ve vurucu diyaloglar yaz. Panik, aciliyet ve çatışma duygusunu hissettir.',
    'romantik-duygusal':
      'Sıcak, duygusal ve incelikli bir anlatım kullan. Karakterler arası yakınlığı ve duygu tonunu doğal aktar.',
    'mizahi-samimi':
      'Esprili, sıcak ve samimi günlük konuşma dili kullan. Şakaları ve sataşmaları Türkçede gerçekten komik olacak şekilde yerelleştir.',
    'dogal-diyalog':
      'Sade, modern ve gerçek insanların gündelik hayatta kuracağı doğal cümleler kullan.',
  };

  function buildNovelStylePrompt(style, cfg) {
    const toneKey = (cfg && cfg.aiTone) || 'cizgi-roman-konusma';
    const toneHint = AI_TONE_INSTRUCTIONS[toneKey] || AI_TONE_INSTRUCTIONS['dogal-diyalog'];
    const parts = [
      `Hedef dil üslubu: ${style || 'dogal'}.`,
      `Diyalog / Roman Tonu: ${toneHint}`,
    ];
    if (!cfg || cfg.novelMode !== false) {
      parts.push(
        'Roman/Çizgi Roman Kuralları: Özel karakter isimlerini (ör. Marty, Victoria vb.) asla çevirme ve baş harflerini her zaman büyük yaz. Tek başına kalmış OCR artıklarını ("Rd", "1", "Ee id", "ha \\"", rastgele harfler) temizle.'
      );
    }
    const custom = cfg && cfg.customGlossaryPrompt ? String(cfg.customGlossaryPrompt).trim() : '';
    if (custom) {
      parts.push(`Kullanıcı Karakter / Terim Notu: ${custom.slice(0, 600)}`);
    }
    return parts.join('\n');
  }

  async function refineNovelBatch(originals, draftTranslations, targetLang, sourceLang, style, cfgOverride) {
    if (!Array.isArray(originals) || originals.length === 0) return originals;
    const cfg = cfgOverride || (await getConfig());
    const slots =
      root.LinguaRouter && typeof root.LinguaRouter.getAvailableGeminiOcrKeys === 'function'
        ? await root.LinguaRouter.getAvailableGeminiOcrKeys()
        : cfg.apiKey
          ? [{ key: cfg.apiKey, slotId: 'gemini:0', index: 1, total: 1 }]
          : [];
    if (slots.length === 0) return draftTranslations;

    const payload = originals.map((orig, i) => ({
      i,
      ocr: String(orig || '').trim(),
      taslak: String((draftTranslations && draftTranslations[i]) || '').trim(),
    }));

    const prompt = `Aşağıda aynı çizgi roman sayfasına veya romana ait konuşma balonları sırayla verilmiştir.
Kaynak dil ipucu: ${sourceLang || 'auto'}
Hedef dil: ${targetLang || 'tr'}
${buildNovelStylePrompt(style, cfg)}

GÖREVİN:
1. "ocr" alanındaki bozuk OCR hatalarını bağlamdan çöz ("tay"->"sit", "hip"->"ship", "T"->"I", baş/son çöpleri vb.).
2. Tüm balonları birlikte okuyarak "taslak" çevirideki robotik hataları tamamen düzelt ve karakterlerin doğal konuşma diline dönüştür.
3. Tam olarak ${originals.length} öğelik JSON döndür.

Girdi:
${JSON.stringify(payload, null, 2)}

Sadece geçerli JSON döndür:
{ "translations": ["...", "..."] }`;

    for (const slot of slots) {
      try {
        const raw = await generate({
          systemInstruction:
            'Sen profesyonel bir roman ve çizgi roman yerelleştirme editörüsün. Bozuk OCR ve ham makine çevirisini kusursuz, doğal hedef dil diyaloglarına dönüştürürsün. Yalnızca JSON döndür.',
          parts: [{ text: prompt }],
          responseMimeType: 'application/json',
          fastMode: true,
          apiKeyOverride: slot.key,
          noRetryOnQuota: true,
        });
        const parsed = safeParseJson(raw);
        if (Array.isArray(parsed.translations) && parsed.translations.length === originals.length) {
          return parsed.translations.map((t, i) => String(t || draftTranslations[i] || originals[i]).trim());
        }
      } catch (err) {
        if (root.LinguaRouter && typeof root.LinguaRouter.markCooldown === 'function') {
          await root.LinguaRouter.markCooldown(slot.slotId, err);
        }
      }
    }
    return draftTranslations;
  }

  function mapErrorMessage(status, rawText) {
    if (status === 400) {
      return 'Geçersiz istek veya API anahtarı (400). Lütfen Ayarlar sayfasından Gemini API anahtarınızı kontrol edin.';
    }
    if (status === 401 || status === 403) {
      return 'Yetkilendirme hatası (403). API anahtarınızın geçerli ve etkin olduğundan emin olun.';
    }
    if (status === 404) {
      return 'Seçili Gemini modeli bulunamadı (404). Ayarlar > Model bölümünden geçerli bir model seçin (ör. gemini-2.5-flash).';
    }
    if (status === 429) {
      return 'Kullanım kotası aşıldı (429). Lütfen kısa bir süre bekleyip tekrar deneyin.';
    }
    if (status >= 500) {
      return 'Gemini sunucusunda geçici bir sorun oluştu (' + status + '). Lütfen tekrar deneyin.';
    }
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && parsed.error && parsed.error.message) {
        return 'API Hatası: ' + parsed.error.message;
      }
    } catch (_) {
      // ignore JSON parse failure
    }
    return 'Beklenmeyen bağlantı hatası (' + (status || 'ağ') + '). İnternet bağlantınızı kontrol edin.';
  }

  async function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('İstek zaman aşımına uğradı. Lütfen tekrar deneyin.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function callProxy(proxyUrl, endpoint, payload) {
    const cleanBase = proxyUrl.replace(/\/+$/, '');
    const res = await fetchWithTimeout(cleanBase + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(mapErrorMessage(res.status, text));
    }
    return JSON.parse(text);
  }

  async function generate({ systemInstruction, parts, responseMimeType, modelOverride, fastMode, apiKeyOverride, noRetryOnQuota }) {
    const config = await getConfig();
    const activeKey = String(apiKeyOverride || '').trim() || (await getDecryptedApiKeys())[0] || '';
    if (!activeKey && !config.proxyUrl) {
      const e = new Error(
        'Gemini API anahtarı henüz kaydedilmemiş. Lütfen Ayarlar sayfasından API anahtarınızı güvenli şekilde kaydedin.'
      );
      e.status = 403;
      throw e;
    }

    let model = modelOverride || config.model || DEFAULT_MODEL;
    const retries = noRetryOnQuota ? 0 : MAX_RETRIES;

    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: {},
    };
    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }
    if (responseMimeType) {
      body.generationConfig.responseMimeType = responseMimeType;
    }
    if (fastMode) {
      body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    let lastErr = null;
    let triedFallbackModel = false;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
      try {
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': activeKey,
          },
          body: JSON.stringify(body),
        });
        const text = await res.text();
        if (!res.ok) {
          // Eğer seçilen model thinkingConfig parametresini desteklemiyorsa çıkarıp hemen yeniden dene
          if (res.status === 400 && body.generationConfig.thinkingConfig && /thinking/i.test(text)) {
            delete body.generationConfig.thinkingConfig;
            attempt--;
            continue;
          }
          // Kullanıcı özel model girip 404 aldıysa bir kez gemini-2.5-flash ile dene
          if (res.status === 404 && !triedFallbackModel && model !== 'gemini-2.5-flash') {
            triedFallbackModel = true;
            model = 'gemini-2.5-flash';
            attempt--;
            continue;
          }
          const msg = mapErrorMessage(res.status, text);
          const err = new Error(msg);
          err.status = res.status;
          err.isRateLimit = res.status === 429;
          err.isAuthError = res.status === 401 || res.status === 403;
          if ((res.status === 429 || res.status >= 500) && attempt < retries) {
            lastErr = err;
            await sleep(450 * Math.pow(2, attempt));
            continue;
          }
          throw err;
        }
        const data = JSON.parse(text);
        const outParts =
          (data &&
            data.candidates &&
            data.candidates[0] &&
            data.candidates[0].content &&
            data.candidates[0].content.parts) ||
          [];
        const output = outParts.map((p) => p.text || '').join('').trim();
        if (!output) {
          throw new Error('Modelden boş yanıt döndü. Lütfen içeriği kontrol edip tekrar deneyin.');
        }
        return output;
      } catch (err) {
        lastErr = err;
        if (attempt < retries && /Failed to fetch|NetworkError|zaman aşımı/i.test(String(err))) {
          await sleep(450 * Math.pow(2, attempt));
          continue;
        }
        throw err;
      }
    }
    throw lastErr || new Error('Gemini isteği başarısız oldu.');
  }

  function safeParseJson(text) {
    const cleaned = String(text || '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(cleaned.slice(start, end + 1));
      }
      throw new Error('Model yanıtı JSON olarak çözümlenemedi. Lütfen tekrar deneyin.');
    }
  }

  async function testConnection(customKey, customModel) {
    const config = await getConfig();
    const apiKey = (customKey || config.apiKey || '').trim();
    const model = (customModel || config.model || DEFAULT_MODEL).trim();
    if (!apiKey) {
      throw new Error('Lütfen önce bir Gemini API anahtarı girin.');
    }
    const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Sadece "OK" yaz.' }] }],
      }),
    }, 15000);
    const text = await res.text();
    if (!res.ok) {
      throw new Error(mapErrorMessage(res.status, text));
    }
    return { ok: true, model };
  }

  root.LinguaGemini = {
    DEFAULT_MODEL,
    AI_TONE_INSTRUCTIONS,
    parseKeyList,
    getConfig,
    buildNovelStylePrompt,
    refineNovelBatch,
    saveEncryptedApiKey,
    getEncryptedKeyMeta,
    getDecryptedApiKey,
    getDecryptedApiKeys,
    clearEncryptedApiKey,
    generate,
    callProxy,
    safeParseJson,
    testConnection,
    mapErrorMessage,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
