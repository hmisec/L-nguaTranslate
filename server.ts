import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import fs from 'fs';
import path from 'path';
import { ZipArchive } from 'archiver';
import { GoogleGenAI } from '@google/genai';
import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const EXT_DIR = path.resolve(ROOT_DIR, 'extension');
const GEMINI_FALLBACK_MODEL = 'gemini-helium';
const DEFAULT_LIBRE_URL = 'https://libretranslate.com';
const LIBRE_TIMEOUT_MS = 20000;
const MAX_TEXT_CACHE = 500;

const geminiClients = String(process.env.GEMINI_API_KEY || '')
  .split(/[\r\n,;]+/)
  .map((k) => k.trim())
  .filter(Boolean)
  .map((apiKey) => ({
    keyId: `gemini:${apiKey.slice(0, 6)}_${apiKey.slice(-4)}`,
    client: new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
  }));

const geminiAi = geminiClients[0]?.client || null;

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);

const EXTENSION_FILES = [
  'manifest.json',
  'manifest.chrome.json',
  '_locales/tr/messages.json',
  'browser-polyfill.js',
  'libre-service.js',
  'deepl-service.js',
  'mymemory-service.js',
  'router-service.js',
  'ocr-service.js',
  'offscreen.html',
  'offscreen.js',
  'vendor/tesseract/tesseract.min.js',
  'vendor/tesseract/worker.min.js',
  'vendor/tesseract/tesseract-core-simd-lstm.wasm.js',
  'service-worker.js',
  'background.js',
  'content.js',
  'content.css',
  'gemini-service.js',
  'translation.js',
  'image-translation.js',
  'screenshot.js',
  'pdf-translation.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'options.html',
  'options.css',
  'options.js',
  'README.md',
  'icons/icon-16.png',
  'icons/icon-48.png',
  'icons/icon-128.png',
];

const LANG_NAMES_TR: Record<string, string> = {
  auto: 'Otomatik',
  tr: 'Türkçe',
  en: 'İngilizce',
  de: 'Almanca',
  fr: 'Fransızca',
  es: 'İspanyolca',
  it: 'İtalyanca',
  pt: 'Portekizce',
  ru: 'Rusça',
  ja: 'Japonca',
  ko: 'Korece',
  zh: 'Çince',
  zt: 'Çince (Geleneksel)',
  'zh-TW': 'Çince (Geleneksel)',
  ar: 'Arapça',
  fa: 'Farsça',
  hi: 'Hintçe',
  nl: 'Felemenkçe',
  pl: 'Lehçe',
  sv: 'İsveççe',
  no: 'Norveççe',
  da: 'Danca',
  fi: 'Fince',
  el: 'Yunanca',
  cs: 'Çekçe',
  sk: 'Slovakça',
  hu: 'Macarca',
  ro: 'Rumence',
  bg: 'Bulgarca',
  uk: 'Ukraynaca',
  he: 'İbranice',
  id: 'Endonezce',
  ms: 'Malayca',
  th: 'Tayca',
  vi: 'Vietnamca',
  az: 'Azerbaycanca',
  ca: 'Katalanca',
  sq: 'Arnavutça',
  eo: 'Esperanto',
  et: 'Estonca',
  ga: 'İrlandaca',
  lv: 'Letonca',
  lt: 'Litvanca',
  sl: 'Slovence',
  tl: 'Tagalogca',
  ur: 'Urduca',
  bn: 'Bengalce',
};

function getLangNameTr(code: string): string {
  const norm = String(code || 'auto').trim();
  return LANG_NAMES_TR[norm] || LANG_NAMES_TR[norm.toLowerCase()] || norm.toUpperCase();
}

function normalizeLibreLang(code: string): string {
  const c = String(code || 'auto').trim();
  if (!c || c === 'auto') return 'auto';
  if (c === 'zh-TW' || c === 'zh-Hant') return 'zt';
  if (c === 'zh-CN' || c === 'zh-Hans') return 'zh';
  return c.split('-')[0].toLowerCase();
}

function getLibreConfig(): { baseUrl: string; apiKey: string } {
  const rawUrl = String(process.env.LIBRETRANSLATE_URL || DEFAULT_LIBRE_URL).trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('LIBRETRANSLATE_URL geçerli bir http/https adresi değil.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('LIBRETRANSLATE_URL yalnızca http veya https protokolünü destekler.');
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const baseUrl = `${parsed.origin}${cleanPath}`;
  const apiKey = String(process.env.LIBRETRANSLATE_API_KEY || '').trim();
  return { baseUrl, apiKey };
}

class LibreApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const textCache = new Map<string, { translatedText: string; detectedLangCode: string; alternatives: string[] }>();

function cacheGet(key: string) {
  const val = textCache.get(key);
  if (!val) return null;
  textCache.delete(key);
  textCache.set(key, val);
  return val;
}

function cacheSet(key: string, value: { translatedText: string; detectedLangCode: string; alternatives: string[] }) {
  if (textCache.size >= MAX_TEXT_CACHE) {
    const oldest = textCache.keys().next().value;
    if (oldest) textCache.delete(oldest);
  }
  textCache.set(key, value);
}

function sanitizeString(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function mapLibreError(status: number, rawMessage: string): LibreApiError {
  if (/api key|portal\.libretranslate/i.test(rawMessage) || status === 403) {
    return new LibreApiError(
      403,
      'LibreTranslate API anahtarı gerekiyor. Ayarlar > Secrets panelinden LIBRETRANSLATE_API_KEY ekleyin veya anahtarsız çalışan yerel sunucunuzu LIBRETRANSLATE_URL (ör. http://127.0.0.1:5000) olarak tanımlayın.'
    );
  }
  if (status === 429) {
    return new LibreApiError(429, 'LibreTranslate hız sınırı aşıldı (429). Birkaç saniye sonra tekrar deneyin.');
  }
  if (status === 404) {
    return new LibreApiError(404, 'LibreTranslate uç noktası bulunamadı (404). LIBRETRANSLATE_URL adresini kontrol edin.');
  }
  if (status >= 500) {
    return new LibreApiError(502, `LibreTranslate sunucusunda geçici bir hata oluştu (${status}).`);
  }
  return new LibreApiError(status || 500, rawMessage ? `LibreTranslate Hatası: ${rawMessage}` : `Çeviri isteği başarısız oldu (${status}).`);
}

async function libreFetchJson(endpoint: string, payload: Record<string, unknown>, retries = 2): Promise<Record<string, unknown>> {
  const { baseUrl, apiKey } = getLibreConfig();
  const url = `${baseUrl}${endpoint}`;
  const body = apiKey ? { ...payload, api_key: apiKey } : payload;

  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIBRE_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);

      let data: Record<string, unknown> = {};
      const text = await response.text();
      if (text) {
        try {
          data = JSON.parse(text) as Record<string, unknown>;
        } catch {
          data = { error: text.slice(0, 240) };
        }
      }

      if (response.ok) return data;

      const serverMsg = String(data.error || data.message || '');
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      throw mapLibreError(response.status, serverMsg);
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof LibreApiError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (attempt < retries) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      if (isAbort) {
        throw new LibreApiError(504, 'LibreTranslate isteği zaman aşımına uğradı.');
      }
      const msg = err instanceof Error ? err.message : String(err);
      throw new LibreApiError(502, `LibreTranslate sunucusuna bağlanılamadı. LIBRETRANSLATE_URL ayarını kontrol edin. (${msg})`);
    }
  }
  throw lastErr instanceof Error ? lastErr : new LibreApiError(500, 'LibreTranslate isteği başarısız.');
}

function normalizeAllCapsForTranslation(text: string): string {
  const s = String(text || '').trim();
  const letters = s.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF]/g);
  if (!letters || letters.length < 4) return s;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  if (upperCount / letters.length < 0.85) return s;
  const lower = s.toLowerCase();
  return lower.replace(/(^|[.!?]\s+)([a-z\u00e0-\u024f\u0430-\u044f])/g, (_, pre: string, ch: string) => pre + ch.toUpperCase());
}

function polishTranslatedText(text: string, targetLang: string): string {
  let s = String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:…])/g, '$1')
    .replace(/\.{3,}/g, '…')
    .replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, '$1 $2')
    .trim();
  if (!s) return s;
  const isTr = String(targetLang || '').toLowerCase().startsWith('tr');
  const up = (ch: string) => (isTr ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());
  s = s.replace(/(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu, (_, pre: string, ch: string) => pre + up(ch));
  return s;
}

async function libreTranslateOne(
  text: string,
  sourceLang = 'auto',
  targetLang = 'tr',
  alternatives = 0
): Promise<{ translatedText: string; detectedLangCode: string; alternatives: string[] }> {
  const cleanText = String(text || '').trim();
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  if (!cleanText) return { translatedText: '', detectedLangCode: src, alternatives: [] };

  const cacheKey = `${src}|${tgt}|${alternatives}|${cleanText}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const payload: Record<string, unknown> = {
    q: normalizeAllCapsForTranslation(cleanText),
    source: src,
    target: tgt,
    format: 'text',
  };
  if (alternatives > 0) payload.alternatives = alternatives;

  const data = await libreFetchJson('/translate', payload);
  const detectedObj = data.detectedLanguage as { language?: string } | undefined;
  const detectedLangCode = String(detectedObj?.language || (src === 'auto' ? 'auto' : src));
  const translatedText = polishTranslatedText(String(data.translatedText || ''), tgt);
  const alts = Array.isArray(data.alternatives)
    ? data.alternatives
        .map((a) => polishTranslatedText(String(a || '').trim(), tgt))
        .filter(Boolean)
    : [];

  const result = { translatedText, detectedLangCode, alternatives: alts };
  cacheSet(cacheKey, result);
  return result;
}

async function libreTranslateBatch(
  items: string[],
  targetLang = 'tr',
  sourceLang = 'auto'
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  const results = new Array<string>(items.length).fill('');
  const uniqueMap = new Map<string, number[]>();
  let detectedLangCode = src === 'auto' ? 'auto' : src;

  items.forEach((raw, idx) => {
    const clean = String(raw || '').trim();
    if (!clean) {
      results[idx] = '';
      return;
    }
    const cached = cacheGet(`${src}|${tgt}|0|${clean}`);
    if (cached) {
      results[idx] = cached.translatedText;
      if (detectedLangCode === 'auto' && cached.detectedLangCode && cached.detectedLangCode !== 'auto') {
        detectedLangCode = cached.detectedLangCode;
      }
      return;
    }
    const idxs = uniqueMap.get(clean);
    if (idxs) idxs.push(idx);
    else uniqueMap.set(clean, [idx]);
  });

  const uniqueTexts = Array.from(uniqueMap.keys());
  if (uniqueTexts.length === 0) return { translations: results, detectedLangCode };

  try {
    const data = await libreFetchJson('/translate', {
      q: uniqueTexts.map(normalizeAllCapsForTranslation),
      source: src,
      target: tgt,
      format: 'text',
    });
    const outArr = Array.isArray(data.translatedText) ? data.translatedText : null;
    if (!outArr || outArr.length !== uniqueTexts.length) {
      throw new Error('Batch yanıt dizisi eşleşmedi');
    }
    const detectedObj = data.detectedLanguage as { language?: string } | Array<{ language?: string }> | undefined;
    if (Array.isArray(detectedObj) && detectedObj[0]?.language) {
      detectedLangCode = String(detectedObj[0].language);
    } else if (detectedObj && !Array.isArray(detectedObj) && detectedObj.language) {
      detectedLangCode = String(detectedObj.language);
    }

    uniqueTexts.forEach((orig, uIdx) => {
      const tr = polishTranslatedText(String(outArr[uIdx] ?? orig), tgt);
      cacheSet(`${src}|${tgt}|0|${orig}`, { translatedText: tr, detectedLangCode, alternatives: [] });
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = tr;
      }
    });
    return { translations: results, detectedLangCode };
  } catch (batchErr) {
    // API anahtarı / erişim hatasını doğrudan bildir; tekil denemeyle zaman kaybetme
    if (batchErr instanceof LibreApiError && (batchErr.status === 403 || batchErr.status === 404)) {
      throw batchErr;
    }
    // Bazı LibreTranslate sürümleri dizi `q` desteklemez; en fazla 4 paralel tekil istekle tamamla
    const concurrency = 4;
    let cursor = 0;
    const worker = async () => {
      while (cursor < uniqueTexts.length) {
        const current = cursor++;
        const orig = uniqueTexts[current];
        const single = await libreTranslateOne(orig, src, tgt, 0);
        if (detectedLangCode === 'auto' && single.detectedLangCode && single.detectedLangCode !== 'auto') {
          detectedLangCode = single.detectedLangCode;
        }
        for (const targetIdx of uniqueMap.get(orig) || []) {
          results[targetIdx] = single.translatedText || orig;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, uniqueTexts.length) }, () => worker()));
    return { translations: results, detectedLangCode };
  }
}

// --- Çoklu API Öncelik ve Otomatik Yedekleme Yönlendiricisi (DeepL -> Gemini -> LibreTranslate) ---
const providerCooldowns = new Map<string, { until: number; reason: string }>();

function parseEnvKeyList(raw: string | undefined): string[] {
  const seen = new Set<string>();
  return String(raw || '')
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => {
      if (!s || seen.has(s)) return false;
      seen.add(s);
      return true;
    });
}

function getDeepLKeys(): string[] {
  return parseEnvKeyList(process.env.DEEPL_API_KEY);
}

function isSlotCoolingDown(slotId: string): boolean {
  const rec = providerCooldowns.get(slotId);
  if (!rec) return false;
  if (Date.now() >= rec.until) {
    providerCooldowns.delete(slotId);
    return false;
  }
  return true;
}

function markSlotCooldown(slotId: string, err: unknown): void {
  const status = Number((err as { status?: number })?.status || 0);
  const msg = String((err as Error)?.message || err || '');
  let durationMs = 45 * 1000;
  let reason = 'Geçici hata';
  if (status === 456 || /456|quota/i.test(msg)) {
    durationMs = 6 * 60 * 60 * 1000;
    reason = 'Aylık kota doldu (456)';
  } else if (status === 401 || status === 403 || /403|api key/i.test(msg)) {
    durationMs = 30 * 60 * 1000;
    reason = 'Anahtar hatası (403)';
  } else if (status === 429 || /429|resource_exhausted|rate/i.test(msg)) {
    durationMs = /day|daily/i.test(msg) ? 20 * 60 * 1000 : 2 * 60 * 1000;
    reason = 'Kota/hız sınırı (429)';
  }
  providerCooldowns.set(slotId, { until: Date.now() + durationMs, reason });
}

const DEEPL_SUPPORTED_TARGETS = new Set([
  'AR', 'BG', 'CS', 'DA', 'DE', 'EL', 'EN', 'EN-GB', 'EN-US', 'ES', 'ET',
  'FI', 'FR', 'HU', 'ID', 'IT', 'JA', 'KO', 'LT', 'LV', 'NB', 'NL', 'PL',
  'PT', 'PT-BR', 'PT-PT', 'RO', 'RU', 'SK', 'SL', 'SV', 'TR', 'UK',
  'ZH', 'ZH-HANS', 'ZH-HANT',
]);

function mapDeepLLang(code: string, isTarget: boolean): string | null {
  const c = String(code || '').trim().toLowerCase();
  if (!c || c === 'auto') return isTarget ? 'TR' : null;
  if (c === 'zh-tw' || c === 'zh-hant' || c === 'zt') return isTarget ? 'ZH-HANT' : 'ZH';
  if (c === 'zh-cn' || c === 'zh-hans' || c === 'zh') return isTarget ? 'ZH-HANS' : 'ZH';
  if (c === 'en') return isTarget ? 'EN-US' : 'EN';
  if (c === 'pt') return isTarget ? 'PT-PT' : 'PT';
  if (c === 'no' || c === 'nb' || c === 'nn') return 'NB';
  return c.split('-')[0].toUpperCase();
}

async function deeplTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  apiKey: string
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const targetCode = mapDeepLLang(targetLang, true) || 'TR';
  if (!DEEPL_SUPPORTED_TARGETS.has(targetCode)) {
    throw new LibreApiError(400, `DeepL hedef dili desteklemiyor: ${targetLang}`);
  }
  const baseUrl = apiKey.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const payload: Record<string, unknown> = {
    text: items.map(normalizeAllCapsForTranslation),
    target_lang: targetCode,
  };
  const srcCode = mapDeepLLang(sourceLang, false);
  if (srcCode && DEEPL_SUPPORTED_TARGETS.has(srcCode)) {
    payload.source_lang = srcCode;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIBRE_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/v2/translate`, {
      method: 'POST',
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new LibreApiError(res.status, `DeepL hatası (${res.status}): ${raw.slice(0, 180)}`);
    }
    const data = JSON.parse(raw) as {
      translations?: Array<{ text?: string; detected_source_language?: string }>;
    };
    const arr = Array.isArray(data.translations) ? data.translations : [];
    const translations = items.map((orig, idx) =>
      polishTranslatedText(String(arr[idx]?.text ?? orig), targetLang)
    );
    const detectedLangCode = String(arr[0]?.detected_source_language || sourceLang || 'auto').toLowerCase();
    return { translations, detectedLangCode };
  } finally {
    clearTimeout(timer);
  }
}

async function geminiTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  style: string,
  client: GoogleGenAI
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== 'auto' ? getLangNameTr(sourceLang) : 'otomatik algılanan dil';
  const prompt = `Aşağıdaki JSON dizisindeki her metni ${srcLabel} dilinden ${tgtLabel} diline çevir (üslup: ${style || 'doğal'}).
Çizgi roman/diyalog ifadelerini doğal ve deyimlerine uygun çevir; açıklama ekleme.
Sadece şu JSON formatında yanıt ver:
{"detectedLangCode":"en","translations":["çeviri 1"]}

Girdi:
${JSON.stringify(items.map(normalizeAllCapsForTranslation))}`;

  const interaction = await client.interactions.create({
    model: GEMINI_FALLBACK_MODEL,
    system_instruction: 'Profesyonel çevirmensin. Yalnızca geçerli JSON döndür.',
    input: prompt,
    store: false,
  });
  const raw = String(interaction.output_text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(raw) as { detectedLangCode?: string; translations?: string[] };
  if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
    throw new Error('Gemini toplu çeviri dizi uzunluğu eşleşmedi.');
  }
  return {
    detectedLangCode: String(parsed.detectedLangCode || sourceLang || 'auto').toLowerCase(),
    translations: parsed.translations.map((t) => polishTranslatedText(String(t || ''), targetLang)),
  };
}

async function routedTranslateBatch(
  items: string[],
  targetLang = 'tr',
  sourceLang = 'auto',
  style = 'dogal'
): Promise<{ translations: string[]; detectedLangCode: string; engine: string }> {
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  const results = new Array<string>(items.length).fill('');
  const uniqueMap = new Map<string, number[]>();
  let detectedLangCode = src === 'auto' ? 'auto' : src;

  items.forEach((raw, idx) => {
    const clean = String(raw || '').trim();
    if (!clean) {
      results[idx] = '';
      return;
    }
    const cached = cacheGet(`${src}|${tgt}|${style}|${clean}`);
    if (cached) {
      results[idx] = cached.translatedText;
      if (detectedLangCode === 'auto' && cached.detectedLangCode && cached.detectedLangCode !== 'auto') {
        detectedLangCode = cached.detectedLangCode;
      }
      return;
    }
    const idxs = uniqueMap.get(clean);
    if (idxs) idxs.push(idx);
    else uniqueMap.set(clean, [idx]);
  });

  const uniqueTexts = Array.from(uniqueMap.keys());
  if (uniqueTexts.length === 0) return { translations: results, detectedLangCode, engine: 'cache' };

  const storeResult = (outList: string[], detected: string) => {
    uniqueTexts.forEach((orig, uIdx) => {
      const tr = outList[uIdx] || orig;
      cacheSet(`${src}|${tgt}|${style}|${orig}`, {
        translatedText: tr,
        detectedLangCode: detected || src,
        alternatives: [],
      });
      for (const targetIdx of uniqueMap.get(orig) || []) results[targetIdx] = tr;
    });
  };

  const errors: string[] = [];

  // 1. DeepL (tüm kayıtlı anahtarlar sırayla)
  const deeplKeys = getDeepLKeys();
  const targetDeepL = mapDeepLLang(targetLang, true) || 'TR';
  if (DEEPL_SUPPORTED_TARGETS.has(targetDeepL)) {
    for (let i = 0; i < deeplKeys.length; i++) {
      const key = deeplKeys[i];
      const slotId = `deepl:${key.slice(0, 6)}_${key.slice(-4)}`;
      if (isSlotCoolingDown(slotId)) continue;
      try {
        const res = await deeplTranslateBatch(uniqueTexts, targetLang, src, key);
        storeResult(res.translations, res.detectedLangCode);
        return {
          translations: results,
          detectedLangCode: res.detectedLangCode || detectedLangCode,
          engine: deeplKeys.length > 1 ? `deepl-#${i + 1}` : 'deepl',
        };
      } catch (err) {
        errors.push(`DeepL #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
        markSlotCooldown(slotId, err);
      }
    }
  }

  // 2. MyMemory (tüm kayıtlı API anahtarı / e-postalar sırayla)
  const mymemoryEntries = getMyMemoryEntries();
  for (let i = 0; i < mymemoryEntries.length; i++) {
    const cred = mymemoryEntries[i];
    const slotId = `mymemory:${cred.slice(0, 6)}_${cred.slice(-4)}`;
    if (isSlotCoolingDown(slotId)) continue;
    try {
      const res = await mymemoryTranslateBatch(uniqueTexts, targetLang, src, cred);
      storeResult(res.translations, res.detectedLangCode);
      return {
        translations: results,
        detectedLangCode: res.detectedLangCode || detectedLangCode,
        engine: mymemoryEntries.length > 1 ? `mymemory-#${i + 1}` : 'mymemory',
      };
    } catch (err) {
      errors.push(`MyMemory #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
      markSlotCooldown(slotId, err);
    }
  }

  // 3. Gemini (isteğe bağlı yedek)
  for (let i = 0; i < geminiClients.length; i++) {
    const entry = geminiClients[i];
    if (isSlotCoolingDown(entry.keyId)) continue;
    try {
      const res = await geminiTranslateBatch(uniqueTexts, targetLang, src, style, entry.client);
      storeResult(res.translations, res.detectedLangCode);
      return {
        translations: results,
        detectedLangCode: res.detectedLangCode || detectedLangCode,
        engine: geminiClients.length > 1 ? `gemini-#${i + 1}` : 'gemini',
      };
    } catch (err) {
      errors.push(`Gemini #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
      markSlotCooldown(entry.keyId, err);
    }
  }

  // 4. LibreTranslate (son yedek)
  try {
    const res = await libreTranslateBatch(uniqueTexts, targetLang, src);
    storeResult(res.translations, res.detectedLangCode);
    return {
      translations: results,
      detectedLangCode: res.detectedLangCode || detectedLangCode,
      engine: 'libretranslate',
    };
  } catch (err) {
    errors.push(`LibreTranslate: ${err instanceof Error ? err.message : String(err)}`);
    throw new LibreApiError(502, `Tüm çeviri motorları başarısız oldu: ${errors.join(' | ')}`);
  }
}

function getMyMemoryEntries(): string[] {
  return parseEnvKeyList(process.env.MYMEMORY_API_KEY);
}

function isEmailCredential(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function chunkTextForMyMemory(text: string, maxBytes = 440): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (Buffer.byteLength(clean, 'utf8') <= maxBytes) return [clean];
  const sentences = clean.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+/g) || [clean];
  const chunks: string[] = [];
  let cur = '';
  for (const rawPart of sentences) {
    const part = rawPart.trim();
    if (!part) continue;
    const cand = cur ? `${cur} ${part}` : part;
    if (Buffer.byteLength(cand, 'utf8') <= maxBytes) {
      cur = cand;
      continue;
    }
    if (cur) {
      chunks.push(cur);
      cur = '';
    }
    if (Buffer.byteLength(part, 'utf8') <= maxBytes) {
      cur = part;
      continue;
    }
    for (const word of part.split(/\s+/)) {
      const wCand = cur ? `${cur} ${word}` : word;
      if (Buffer.byteLength(wCand, 'utf8') <= maxBytes) cur = wCand;
      else {
        if (cur) chunks.push(cur);
        cur = word;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function mymemoryTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  credential: string
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const src = sourceLang && sourceLang !== 'auto' ? normalizeLibreLang(sourceLang) : 'autodetect';
  const tgt = normalizeLibreLang(targetLang);
  const translations: string[] = [];
  let detected = src === 'autodetect' ? 'auto' : src;

  for (const orig of items) {
    const chunks = chunkTextForMyMemory(orig, 440);
    const outParts: string[] = [];
    for (const chunk of chunks) {
      const params = new URLSearchParams({
        q: normalizeAllCapsForTranslation(chunk),
        langpair: `${src}|${tgt}`,
      });
      if (credential) {
        if (isEmailCredential(credential)) params.set('de', credential);
        else params.set('key', credential);
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), LIBRE_TIMEOUT_MS);
      try {
        const res = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
          signal: controller.signal,
        });
        const raw = await res.text();
        if (!res.ok) throw new LibreApiError(res.status, `MyMemory hatası (${res.status})`);
        const data = JSON.parse(raw) as {
          responseStatus?: number;
          quotaFinished?: boolean;
          responseDetails?: string;
          responseData?: { translatedText?: string; detectedLanguage?: string };
        };
        const trText = String(data.responseData?.translatedText || '');
        const details = String(data.responseDetails || '');
        if (
          data.quotaFinished ||
          Number(data.responseStatus) === 429 ||
          /YOU USED ALL AVAILABLE FREE TRANSLATIONS|QUOTA|DAILY LIMIT/i.test(trText + ' ' + details)
        ) {
          throw new LibreApiError(429, 'MyMemory günlük kotası doldu (429).');
        }
        if (Number(data.responseStatus) === 403) {
          throw new LibreApiError(403, 'MyMemory API anahtarı geçersiz (403).');
        }
        if (Number(data.responseStatus) && Number(data.responseStatus) !== 200) {
          throw new LibreApiError(Number(data.responseStatus), details || 'MyMemory hatası.');
        }
        if (detected === 'auto' && data.responseData?.detectedLanguage) {
          detected = String(data.responseData.detectedLanguage).toLowerCase();
        }
        outParts.push(trText || chunk);
      } finally {
        clearTimeout(timer);
      }
    }
    translations.push(polishTranslatedText(outParts.join(' '), targetLang));
  }
  return { translations, detectedLangCode: detected };
}

async function routedTranslateOne(
  text: string,
  sourceLang = 'auto',
  targetLang = 'tr',
  style = 'dogal',
  detailed = false
): Promise<{ translatedText: string; detectedLangCode: string; alternatives: string[]; engine: string }> {
  if (detailed && getDeepLKeys().length === 0 && geminiClients.length === 0) {
    const libre = await libreTranslateOne(text, sourceLang, targetLang, 3);
    return { ...libre, engine: 'libretranslate' };
  }
  const routed = await routedTranslateBatch([text], targetLang, sourceLang, style);
  return {
    translatedText: routed.translations[0] || '',
    detectedLangCode: routed.detectedLangCode || sourceLang,
    alternatives: [],
    engine: routed.engine,
  };
}

function splitSentences(text: string): string[] {
  const matches = String(text || '').match(/[^.!?\n]+[.!?]+|[^.!?\n]+/g);
  if (!matches) return [];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0).slice(0, 20);
}

// Görsel boyutu okuma (PNG, JPEG, GIF, WebP) — ek paket gerekmez
function getImageDimensions(buf: Buffer): { width: number; height: number } {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      const len = buf.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      offset += 2 + len;
    }
  }
  return { width: 0, height: 0 };
}

// Yerel kotasız tesseract.js OCR işçisi (lazy singleton)
let ocrWorkerPromise: Promise<TesseractWorker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

function getOcrWorker(): Promise<TesseractWorker> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker('eng')
      .then(async (worker) => {
        await worker
          .setParameters({
            tessedit_pageseg_mode: '11' as never,
            preserve_interword_spaces: '1',
          })
          .catch(() => {});
        return worker;
      })
      .catch((err) => {
        ocrWorkerPromise = null;
        throw err;
      });
  }
  return ocrWorkerPromise;
}

interface RawOcrLine {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence: number;
}

const OCR_WORD_LETTER_RE = /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g;
const OCR_EDGE_GARBAGE_RE = /^[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF"'([\])]+|[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF.!?,:;"')\]%]+$/g;

function countOcrLetters(str: string): number {
  const m = String(str || '').match(OCR_WORD_LETTER_RE);
  return m ? m.length : 0;
}

async function runLocalOcr(imageBuffer: Buffer, imgW = 0): Promise<{ lines: RawOcrLine[]; fullText: string }> {
  const job = ocrQueue.then(async () => {
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(imageBuffer, {}, { blocks: true, text: true });
    const lines: RawOcrLine[] = [];

    if (Array.isArray(data.blocks)) {
      for (const block of data.blocks) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            if (!line.bbox || line.bbox.x1 <= line.bbox.x0 || line.bbox.y1 <= line.bbox.y0) continue;
            const rawWords = Array.isArray(line.words) ? line.words : [];
            const goodWords = rawWords.filter((w) => {
              const stripped = String(w.text || '').trim().replace(OCR_EDGE_GARBAGE_RE, '');
              if (!stripped || Number(w.confidence || 0) < 42) return false;
              const letters = countOcrLetters(stripped);
              const digits = (stripped.match(/[0-9]/g) || []).length;
              if (letters === 0 && digits === 0) return false;
              if ((letters + digits) / stripped.length < 0.6) return false;
              if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped)) return false;
              return true;
            });
            if (rawWords.length > 0 && goodWords.length === 0) continue;

            const text =
              goodWords.length > 0
                ? goodWords.map((w) => String(w.text || '').trim().replace(OCR_EDGE_GARBAGE_RE, '')).filter(Boolean).join(' ')
                : String(line.text || '').replace(/\s+/g, ' ').trim().replace(OCR_EDGE_GARBAGE_RE, '');
            const conf =
              goodWords.length > 0
                ? goodWords.reduce((sum, w) => sum + Number(w.confidence || 0), 0) / goodWords.length
                : Number(line.confidence || 0);
            const x0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.x0)) : line.bbox.x0;
            const y0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.y0)) : line.bbox.y0;
            const x1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.x1)) : line.bbox.x1;
            const y1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.y1)) : line.bbox.y1;

            if (!text || conf < 58) continue;
            const rawNonWs = String(line.text || '').replace(/\s+/g, '').length;
            if (rawNonWs > 0 && rawWords.length === 0 && countOcrLetters(line.text || '') / rawNonWs < 0.5) continue;
            const nonWs = text.replace(/\s+/g, '').length;
            if (nonWs === 0 || countOcrLetters(text) / nonWs < 0.62) continue;
            const tokens = text.split(' ').filter(Boolean);
            if (!tokens.some((t) => countOcrLetters(t) >= 2)) continue;
            if (tokens.length === 1 && nonWs <= 2 && conf < 82) continue;
            const singleCharCount = tokens.filter((t) => t.replace(/[^a-zA-Z0-9]/g, '').length <= 1).length;
            if (tokens.length >= 3 && singleCharCount / tokens.length > 0.5) continue;
            if (imgW > 0 && text.length <= 6 && x1 - x0 > imgW * 0.42) continue;

            lines.push({ text, x0, y0, x1, y1, confidence: conf });
          }
        }
      }
    }

    return { lines, fullText: lines.map((l) => l.text).join('\n') };
  });
  ocrQueue = job.catch(() => {});
  return job;
}

interface ClusteredBlock {
  original: string;
  box: [number, number, number, number];
  bgColor: string;
  textColor: string;
  isBubble: boolean;
}

/**
 * Yakın OCR satırlarını tek konuşma balonu/paragraf bloğu olarak gruplar.
 * Böylece çeviri hem doğal bütünlükte olur hem de balon içinde ortalanır.
 */
function clusterOcrLines(lines: RawOcrLine[], imgW: number, imgH: number): ClusteredBlock[] {
  if (lines.length === 0) return [];
  const safeW = imgW > 0 ? imgW : Math.max(...lines.map((l) => l.x1)) * 1.05;
  const safeH = imgH > 0 ? imgH : Math.max(...lines.map((l) => l.y1)) * 1.05;

  const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const clusters: RawOcrLine[][] = [];

  for (const line of sorted) {
    const lineH = Math.max(8, line.y1 - line.y0);
    const lineW = Math.max(8, line.x1 - line.x0);
    const lineCx = (line.x0 + line.x1) / 2;

    let bestCluster: RawOcrLine[] | null = null;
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

    const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
    const box: [number, number, number, number] = [
      clamp((y0 / safeH) * 1000),
      clamp((x0 / safeW) * 1000),
      clamp((y1 / safeH) * 1000),
      clamp((x1 / safeW) * 1000),
    ];

    return {
      original: joined,
      box,
      bgColor: '#ffffff',
      textColor: '#111827',
      isBubble: false,
    };
  });
}

function getRouteError(err: unknown): { status: number; message: string } {
  if (err instanceof LibreApiError) {
    return { status: err.status, message: err.message };
  }
  const msg = err instanceof Error ? err.message : String(err);
  return { status: 500, message: msg || 'İşlem sırasında beklenmeyen bir sunucu hatası oluştu.' };
}

const app = express();
app.use(express.json({ limit: '18mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  let libreUrl = DEFAULT_LIBRE_URL;
  let libreKeyConfigured = false;
  try {
    const cfg = getLibreConfig();
    libreUrl = cfg.baseUrl;
    libreKeyConfigured = Boolean(cfg.apiKey);
  } catch {
    // env misconfigured
  }
  const deeplKeys = getDeepLKeys();
  const mymemoryKeys = getMyMemoryEntries();
  res.json({
    ok: true,
    engine: 'multi-fallback',
    chain: ['deepl', 'mymemory', 'libretranslate'],
    deeplKeyCount: deeplKeys.length,
    mymemoryKeyCount: mymemoryKeys.length,
    geminiKeyCount: geminiClients.length,
    ocr: 'tesseract.js',
    libreUrl,
    libreKeyConfigured,
    geminiFallbackConfigured: geminiClients.length > 0,
  });
});

// 1. Metin Çevirisi (LibreTranslate + yerel cümle karşılaştırması)
app.post('/api/gemini/translate', async (req, res) => {
  try {
    const text = sanitizeString(req.body?.text, 12000);
    const sourceLang = sanitizeString(req.body?.sourceLang || 'auto', 16);
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const style = sanitizeString(req.body?.style || 'dogal', 20);
    const detailed = req.body?.detailed !== false;

    if (!text) {
      res.status(400).json({ error: 'Çevrilecek metin boş olamaz.' });
      return;
    }

    const result = await routedTranslateOne(text, sourceLang, targetLang, style, detailed);
    let sentences: Array<{ original: string; translated: string }> = [];

    if (detailed) {
      const parts = splitSentences(text);
      if (parts.length > 1) {
        try {
          const batch = await routedTranslateBatch(parts, targetLang, result.detectedLangCode || sourceLang, style);
          sentences = parts.map((orig, i) => ({
            original: orig,
            translated: batch.translations[i] || orig,
          }));
        } catch {
          sentences = [{ original: text, translated: result.translatedText }];
        }
      } else {
        sentences = [{ original: text, translated: result.translatedText }];
      }
    }

    res.json({
      sourceText: text,
      sourceLang: result.detectedLangCode || sourceLang,
      detectedLangName: getLangNameTr(result.detectedLangCode || sourceLang),
      targetLang,
      style,
      translation: result.translatedText,
      alternatives: result.alternatives,
      sentences,
      grammarNotes: '',
      difficultWords: [],
      idioms: [],
      examples: [],
      engine: result.engine,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 2. Metin Araçları (Özetle/Sadeleştir: LibreTranslate | Dilbilgisi/Deyimler: isteğe bağlı Gemini)
app.post('/api/gemini/tool', async (req, res) => {
  try {
    const text = sanitizeString(req.body?.text, 12000);
    const tool = sanitizeString(req.body?.tool || 'summarize', 24);
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);

    if (!text) {
      res.status(400).json({ error: 'Analiz edilecek metin boş olamaz.' });
      return;
    }

    if (tool === 'summarize' || tool === 'simplify') {
      const parts = splitSentences(text);
      const picked = tool === 'summarize' ? parts.slice(0, Math.min(4, Math.max(2, parts.length))) : parts;
      const sourceText = picked.length > 0 ? picked.join('\n') : text;
      const tr = await libreTranslateOne(sourceText, 'auto', targetLang, 0);
      const output =
        tool === 'summarize'
          ? tr.translatedText
              .split(/\n+/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => `• ${line}`)
              .join('\n')
          : tr.translatedText;
      res.json({ output, engine: 'libretranslate' });
      return;
    }

    if (!geminiAi) {
      res.status(400).json({
        error: 'Dilbilgisi ve deyim analizi için sunucuda isteğe bağlı GEMINI_API_KEY tanımlı olmalıdır. Standart çeviriler LibreTranslate üzerinden kotasız çalışır.',
      });
      return;
    }

    const prompts: Record<string, string> = {
      grammar: 'Aşağıdaki metindeki yazım ve dilbilgisi hatalarını tespit et. Önce düzeltilmiş metni, ardından Türkçe olarak kısa hata açıklamalarını ver.',
      idioms: 'Aşağıdaki metindeki deyimleri, mecazları, kalıplaşmış ifadeleri ve kültürel kullanımları Türkçe olarak açıkla.',
    };

    const interaction = await geminiAi.interactions.create({
      model: GEMINI_FALLBACK_MODEL,
      system_instruction: 'Sen LINGUA AI dil uzmanısın. Açık, yapılandırılmış ve doğal Türkçe yanıt ver.',
      input: `${prompts[tool] || prompts.grammar}\n\nMetin:\n"""\n${text}\n"""`,
      store: false,
    });

    res.json({ output: interaction.output_text || '', engine: 'gemini-optional' });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 3. Gelişmiş Görsel / Ekran Görüntüsü (Yerel tesseract.js OCR + LibreTranslate Toplu Çeviri)
app.post('/api/gemini/image-translate', async (req, res) => {
  try {
    const rawDataUrl = String(req.body?.imageDataUrl || '');
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);

    const match = /^data:([^;]+);base64,(.+)$/.exec(rawDataUrl);
    if (!match) {
      res.status(400).json({ error: 'Geçersiz görsel veri biçimi. PNG, JPEG veya WebP görsel yükleyin.' });
      return;
    }
    const mimeType = match[1].toLowerCase();
    const base64Data = match[2];
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      res.status(400).json({ error: 'Desteklenmeyen görsel türü.' });
      return;
    }

    const imageBuffer = Buffer.from(base64Data, 'base64');
    const dims = getImageDimensions(imageBuffer);
    const { lines, fullText } = await runLocalOcr(imageBuffer, dims.width);

    if (lines.length === 0 && !fullText) {
      res.json({
        detectedLangCode: 'auto',
        detectedLangName: 'Metin Bulunamadı',
        extractedText: '',
        translatedText: '',
        blocks: [],
        engine: 'tesseract.js',
      });
      return;
    }

    const clustered = clusterOcrLines(lines, dims.width, dims.height);
    const originals = clustered.length > 0 ? clustered.map((b) => b.original) : [fullText];
    const batch = await routedTranslateBatch(originals, targetLang, 'auto', 'dogal');

    const blocks = clustered.map((b, i) => ({
      ...b,
      translated: batch.translations[i] || b.original,
    }));

    const detectedLangCode = batch.detectedLangCode || 'auto';
    res.json({
      detectedLangCode,
      detectedLangName: getLangNameTr(detectedLangCode),
      extractedText: originals.filter(Boolean).join('\n'),
      translatedText: batch.translations.filter(Boolean).join('\n'),
      blocks,
      engine: `tesseract.js+${batch.engine}`,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 4. Web Sayfası Toplu Çeviri (DeepL -> Gemini -> LibreTranslate)
app.post('/api/gemini/batch-translate', async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items)
      ? req.body.items.slice(0, 60).map((x: unknown) => sanitizeString(x, 1200))
      : [];
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);

    if (items.length === 0) {
      res.status(400).json({ error: 'Çevrilecek metin bloğu bulunamadı.' });
      return;
    }

    const batch = await routedTranslateBatch(items, targetLang, 'auto', 'dogal');
    res.json({
      detectedLangName: getLangNameTr(batch.detectedLangCode || 'auto'),
      translations: items.map((orig: string, idx: number) =>
        batch.translations[idx] && batch.translations[idx].trim() ? batch.translations[idx] : orig
      ),
      engine: batch.engine,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 5. Kelime Sözlüğü (LibreTranslate + alternatif anlamlar)
app.post('/api/gemini/dictionary', async (req, res) => {
  try {
    const word = sanitizeString(req.body?.word, 120);
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    if (!word) {
      res.status(400).json({ error: 'Sorgulanacak kelime boş olamaz.' });
      return;
    }

    const result = await libreTranslateOne(word, 'auto', targetLang, 5);
    const defs = [result.translatedText, ...result.alternatives]
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s, idx, arr) => arr.indexOf(s) === idx);

    res.json({
      word,
      detectedLangName: getLangNameTr(result.detectedLangCode || 'auto'),
      pronunciation: '',
      partOfSpeech: '',
      meanings: defs.map((def) => ({ definition: def })),
      synonyms: result.alternatives.slice(0, 6),
      antonyms: [],
      idioms: [],
      usageNote: 'LibreTranslate API üzerinden hızlı çeviri ve alternatif anlamlar getirildi.',
      engine: 'libretranslate',
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 6. Uzantı Dosya Listesi (Eklenti Kaynak Görüntüleyici)
app.get('/api/extension/files', (_req, res) => {
  const files = EXTENSION_FILES.map((name) => {
    const full = path.resolve(EXT_DIR, name);
    const exists = full.startsWith(EXT_DIR + path.sep) && fs.existsSync(full);
    const size = exists ? fs.statSync(full).size : 0;
    const isBinary = name.endsWith('.png');
    return { name, size, exists, isBinary };
  }).filter((f) => f.exists);
  res.json({ files });
});

// 7. Uzantı Tekil Dosya İçeriği (Güvenli yol sınırı kontrolü)
app.get('/api/extension/file', (req, res) => {
  const requested = String(req.query.name || '');
  if (!EXTENSION_FILES.includes(requested) || requested.endsWith('.png')) {
    res.status(404).json({ error: 'Dosya bulunamadı.' });
    return;
  }
  const full = path.resolve(EXT_DIR, requested);
  if (!full.startsWith(EXT_DIR + path.sep) || !fs.existsSync(full)) {
    res.status(404).json({ error: 'Dosya erişilemiyor.' });
    return;
  }
  const content = fs.readFileSync(full, 'utf8');
  res.json({ name: requested, content });
});

// 8. İndirilebilir Firefox & Chrome ZIP Paketi
app.get('/api/extension/download', (req, res) => {
  const target = req.query.target === 'chrome' ? 'chrome' : 'firefox';
  const zipName = target === 'chrome' ? 'lingua-ai-chrome.zip' : 'lingua-ai-firefox.zip';

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'ZIP oluşturulamadı: ' + err.message });
    } else {
      res.end();
    }
  });
  archive.pipe(res);

  for (const relName of EXTENSION_FILES) {
    if (relName === 'manifest.chrome.json') continue;
    if (target === 'chrome' && relName === 'manifest.json') {
      const chromeManifestPath = path.resolve(EXT_DIR, 'manifest.chrome.json');
      if (fs.existsSync(chromeManifestPath)) {
        archive.file(chromeManifestPath, { name: 'manifest.json' });
      }
      continue;
    }
    const full = path.resolve(EXT_DIR, relName);
    if (full.startsWith(EXT_DIR + path.sep) && fs.existsSync(full)) {
      archive.file(full, { name: relName });
    }
  }

  archive.finalize();
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || (fs.existsSync(path.resolve(ROOT_DIR, 'dist/index.html')) && process.env.DISABLE_HMR === undefined && process.argv.includes('--prod'));
  if (!isProd && process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Serve a clean WebSocket-free /@vite/client module while keeping CSS injection intact.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LINGUA AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
