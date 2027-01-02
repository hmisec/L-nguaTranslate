import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import fs from 'fs';
import path from 'path';
import { ZipArchive } from 'archiver';
import { GoogleGenAI } from '@google/genai';
import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';
import { syncRouter } from './server/index.ts';
import {
  azureTranslateBatch,
  cacheGet,
  cacheSet,
  deeplTranslateBatch,
  geminiTranslateBatch,
  geminiVisionOcrTranslate,
  getLangNameTr,
  googleCloudTranslateBatch,
  googleFreeTranslateBatch,
  googleFreeTranslateOne,
  geminiRefineNovelBatch,
  isSlotCoolingDown,
  lingvaTranslateBatch,
  markSlotCooldown,
  normalizeAllCapsForTranslation,
  normalizeLangCode,
  openaiTranslateBatch,
  parseKeyList,
  polishTranslatedText,
  ProviderApiError,
  type RuntimeApiConfig,
} from './server-providers.ts';
import {
  DEFAULT_LIBRE_URL,
  LIBRE_MAX_TEXT_LENGTH,
  LIBRE_TRANSLATE_TIMEOUT_MS,
  LibreTranslateError,
  checkLibreStatus,
  fetchLibreLanguages,
  resolveLibreConfig,
  translateBatchWithLibre,
  translateTextWithLibre,
} from './libre-translate.ts';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.env.LINGUA_ROOT_DIR ? path.resolve(process.env.LINGUA_ROOT_DIR) : process.cwd();
const EXT_DIR = path.resolve(ROOT_DIR, 'extension');
const EXPORTS_DIR = process.env.LINGUA_EXPORTS_DIR
  ? path.resolve(process.env.LINGUA_EXPORTS_DIR)
  : path.resolve(ROOT_DIR, 'exports');
const GEMINI_FALLBACK_MODEL = 'gemini-helium';
const LIBRE_TIMEOUT_MS = LIBRE_TRANSLATE_TIMEOUT_MS;
const ALLOW_CLOUD_FALLBACK_DEFAULT = String(process.env.ALLOW_CLOUD_FALLBACK || 'false').toLowerCase() === 'true';

const geminiClients = parseKeyList(process.env.GEMINI_API_KEY).map((apiKey) => ({
  keyId: `gemini:${apiKey.slice(0, 6)}_${apiKey.slice(-4)}`,
  apiKey,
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
  'google-service.js',
  'openai-service.js',
  'router-service.js',
  'ocr-service.js',
  'offscreen.html',
  'offscreen.js',
  'vendor/tesseract/tesseract.min.js',
  'vendor/tesseract/worker.min.js',
  'vendor/tesseract/tesseract-core-simd-lstm.wasm.js',
  'vendor/jszip.min.js',
  'service-worker.js',
  'background.js',
  'content.js',
  'content.css',
  'gemini-service.js',
  'translation.js',
  'bubble-engine.js',
  'image-translation.js',
  'batch-images.js',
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

function normalizeLibreLang(code: string): string {
  return normalizeLangCode(code);
}

function getLibreConfig(apiConfig?: RuntimeApiConfig): { baseUrl: string; apiKey: string } {
  const cfg = resolveLibreConfig(apiConfig);
  return { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey };
}

class LibreApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

async function libreTranslateOne(
  text: string,
  sourceLang = 'auto',
  targetLang = 'tr',
  alternatives = 0,
  apiConfig?: RuntimeApiConfig
): Promise<{ translatedText: string; detectedLangCode: string; alternatives: string[] }> {
  return translateTextWithLibre(text, sourceLang, targetLang, alternatives, apiConfig);
}

async function libreTranslateBatch(
  items: string[],
  targetLang = 'tr',
  sourceLang = 'auto',
  apiConfig?: RuntimeApiConfig
): Promise<{ translations: string[]; detectedLangCode: string }> {
  return translateBatchWithLibre(items, targetLang, sourceLang, apiConfig);
}

function getDeepLKeys(apiConfig?: RuntimeApiConfig): string[] {
  const custom = parseKeyList(apiConfig?.deeplKeys);
  const env = parseKeyList(process.env.DEEPL_API_KEY);
  return parseKeyList([...custom, ...env]);
}

function getGeminiKeys(apiConfig?: RuntimeApiConfig): string[] {
  const custom = parseKeyList(apiConfig?.geminiKeys);
  const env = geminiClients.map((g) => g.apiKey);
  return parseKeyList([...custom, ...env]);
}

function getMyMemoryEntries(apiConfig?: RuntimeApiConfig): string[] {
  const custom = parseKeyList(apiConfig?.mymemoryKeys);
  const env = parseKeyList(process.env.MYMEMORY_API_KEY);
  return parseKeyList([...custom, ...env]);
}

const DEFAULT_ENGINE_ORDER = [
  'libretranslate',
  'deepl',
  'openai',
  'gemini',
  'azure',
  'google_cloud',
  'google_free',
  'lingva',
  'mymemory',
];

function isCloudFallbackAllowed(apiConfig?: RuntimeApiConfig): boolean {
  if (typeof apiConfig?.allowCloudFallback === 'boolean') return apiConfig.allowCloudFallback;
  const preferred = String(apiConfig?.preferredEngine || '').trim();
  if (preferred && preferred !== 'auto' && preferred !== 'libretranslate') return true;
  return ALLOW_CLOUD_FALLBACK_DEFAULT;
}

async function routedTranslateBatch(
  items: string[],
  targetLang = 'tr',
  sourceLang = 'auto',
  style = 'dogal',
  apiConfig?: RuntimeApiConfig
): Promise<{ translations: string[]; detectedLangCode: string; engine: string }> {
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  const allowCloud = isCloudFallbackAllowed(apiConfig);
  const preferred = String(apiConfig?.preferredEngine || 'libretranslate').trim();

  // Varsayılan gizlilik öncelikli mod: yalnızca yerel LibreTranslate kullanılır.
  if (!allowCloud || preferred === 'libretranslate') {
    if (!allowCloud) {
      const localRes = await libreTranslateBatch(items, tgt, src, apiConfig);
      return {
        translations: localRes.translations,
        detectedLangCode: localRes.detectedLangCode,
        engine: 'libretranslate',
      };
    }
  }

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

  const storeResult = (outList: string[], detected: string, engine: string) => {
    uniqueTexts.forEach((orig, uIdx) => {
      const tr = outList[uIdx] || orig;
      cacheSet(`${src}|${tgt}|${style}|${orig}`, {
        translatedText: tr,
        detectedLangCode: detected || src,
        alternatives: [],
        engine,
      });
      for (const targetIdx of uniqueMap.get(orig) || []) results[targetIdx] = tr;
    });
  };

  let order = Array.isArray(apiConfig?.providerOrder) && apiConfig.providerOrder.length > 0
    ? apiConfig.providerOrder.filter((p) => DEFAULT_ENGINE_ORDER.includes(p))
    : [...DEFAULT_ENGINE_ORDER];
  for (const p of DEFAULT_ENGINE_ORDER) {
    if (!order.includes(p)) order.push(p);
  }
  if (preferred && preferred !== 'auto' && DEFAULT_ENGINE_ORDER.includes(preferred)) {
    order = [preferred, ...order.filter((p) => p !== preferred)];
  }
  if (!allowCloud) {
    order = ['libretranslate'];
  }

  const errors: string[] = [];

  for (const provider of order) {
    if (provider === 'deepl') {
      const deeplKeys = getDeepLKeys(apiConfig);
      for (let i = 0; i < deeplKeys.length; i++) {
        const key = deeplKeys[i];
        const slotId = `deepl:${key.slice(0, 6)}_${key.slice(-4)}`;
        if (isSlotCoolingDown(slotId)) continue;
        try {
          const res = await deeplTranslateBatch(uniqueTexts, targetLang, src, key, style);
          const eng = deeplKeys.length > 1 ? `deepl-#${i + 1}` : 'deepl';
          storeResult(res.translations, res.detectedLangCode, eng);
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: eng };
        } catch (err) {
          errors.push(`DeepL #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
          if (!(err instanceof ProviderApiError && err.status === 400)) markSlotCooldown(slotId, err);
        }
      }
    }

    if (provider === 'openai') {
      const openaiKey = String(apiConfig?.openaiKey || process.env.OPENAI_API_KEY || '').trim();
      if (openaiKey) {
        const slotId = `openai:${openaiKey.slice(0, 6)}_${openaiKey.slice(-4)}`;
        if (!isSlotCoolingDown(slotId)) {
          try {
            const baseUrl = String(apiConfig?.openaiBaseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').trim();
            const model = String(apiConfig?.openaiModel || process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
            const res = await openaiTranslateBatch(uniqueTexts, targetLang, src, style, openaiKey, baseUrl, model);
            storeResult(res.translations, res.detectedLangCode, 'openai');
            return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: `openai (${model})` };
          } catch (err) {
            errors.push(`OpenAI: ${err instanceof Error ? err.message : String(err)}`);
            markSlotCooldown(slotId, err);
          }
        }
      }
    }

    if (provider === 'gemini') {
      const gKeys = getGeminiKeys(apiConfig);
      for (let i = 0; i < gKeys.length; i++) {
        const key = gKeys[i];
        const slotId = `gemini:${key.slice(0, 6)}_${key.slice(-4)}`;
        if (isSlotCoolingDown(slotId)) continue;
        try {
          const res = await geminiTranslateBatch(uniqueTexts, targetLang, src, style, key, apiConfig);
          const eng = gKeys.length > 1 ? `gemini-#${i + 1}` : 'gemini';
          storeResult(res.translations, res.detectedLangCode, eng);
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: eng };
        } catch (err) {
          errors.push(`Gemini #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }

    if (provider === 'azure') {
      const azureKey = String(apiConfig?.azureKey || process.env.AZURE_TRANSLATOR_KEY || '').trim();
      if (azureKey) {
        const slotId = `azure:${azureKey.slice(0, 6)}_${azureKey.slice(-4)}`;
        if (!isSlotCoolingDown(slotId)) {
          try {
            const region = String(apiConfig?.azureRegion || process.env.AZURE_TRANSLATOR_REGION || 'global').trim();
            const res = await azureTranslateBatch(uniqueTexts, targetLang, src, azureKey, region);
            storeResult(res.translations, res.detectedLangCode, 'azure');
            return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: 'azure' };
          } catch (err) {
            errors.push(`Azure: ${err instanceof Error ? err.message : String(err)}`);
            markSlotCooldown(slotId, err);
          }
        }
      }
    }

    if (provider === 'google_cloud') {
      const gKey = String(apiConfig?.googleCloudKey || process.env.GOOGLE_TRANSLATE_API_KEY || '').trim();
      if (gKey) {
        const slotId = `gcloud:${gKey.slice(0, 6)}_${gKey.slice(-4)}`;
        if (!isSlotCoolingDown(slotId)) {
          try {
            const res = await googleCloudTranslateBatch(uniqueTexts, targetLang, src, gKey);
            storeResult(res.translations, res.detectedLangCode, 'google_cloud');
            return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: 'google_cloud' };
          } catch (err) {
            errors.push(`Google Cloud: ${err instanceof Error ? err.message : String(err)}`);
            markSlotCooldown(slotId, err);
          }
        }
      }
    }

    if (provider === 'google_free') {
      const slotId = 'google_free:gtx';
      if (!isSlotCoolingDown(slotId)) {
        try {
          const res = await googleFreeTranslateBatch(uniqueTexts, targetLang, src);
          storeResult(res.translations, res.detectedLangCode, 'google_free');
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: 'google_translate' };
        } catch (err) {
          errors.push(`Google Free: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }

    if (provider === 'lingva') {
      const lingvaUrl = String(apiConfig?.lingvaUrl || process.env.LINGVA_URL || 'https://lingva.ml').trim();
      const slotId = `lingva:${lingvaUrl}`;
      if (!isSlotCoolingDown(slotId)) {
        try {
          const res = await lingvaTranslateBatch(uniqueTexts, targetLang, src, lingvaUrl);
          storeResult(res.translations, res.detectedLangCode, 'lingva');
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: 'lingva' };
        } catch (err) {
          errors.push(`Lingva: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }

    if (provider === 'mymemory') {
      const mymemoryEntries = getMyMemoryEntries(apiConfig);
      const list = mymemoryEntries.length > 0 ? mymemoryEntries : [''];
      for (let i = 0; i < list.length; i++) {
        const cred = list[i];
        const slotId = cred ? `mymemory:${cred.slice(0, 6)}_${cred.slice(-4)}` : 'mymemory:anon';
        if (isSlotCoolingDown(slotId)) continue;
        try {
          const res = await mymemoryTranslateBatch(uniqueTexts, targetLang, src, cred);
          const eng = list.length > 1 ? `mymemory-#${i + 1}` : 'mymemory';
          storeResult(res.translations, res.detectedLangCode, eng);
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: eng };
        } catch (err) {
          errors.push(`MyMemory: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }

    if (provider === 'libretranslate') {
      try {
        const res = await libreTranslateBatch(uniqueTexts, targetLang, src, apiConfig);
        storeResult(res.translations, res.detectedLangCode, 'libretranslate');
        return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: 'libretranslate' };
      } catch (err) {
        errors.push(`LibreTranslate: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  throw new LibreApiError(502, `Tüm çeviri motorları başarısız oldu: ${errors.join(' | ')}`);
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
  detailed = false,
  apiConfig?: RuntimeApiConfig
): Promise<{ translatedText: string; detectedLangCode: string; alternatives: string[]; engine: string }> {
  const allowCloud = isCloudFallbackAllowed(apiConfig);
  const preferred = String(apiConfig?.preferredEngine || 'libretranslate').trim();

  if (!allowCloud || preferred === 'libretranslate') {
    try {
      const local = await translateTextWithLibre(text, sourceLang, targetLang, detailed ? 3 : 0, apiConfig);
      return {
        translatedText: local.translatedText,
        detectedLangCode: local.detectedLangCode,
        alternatives: local.alternatives,
        engine: 'libretranslate',
      };
    } catch (err) {
      if (!allowCloud) throw err;
    }
  }

  const routed = await routedTranslateBatch([text], targetLang, sourceLang, style, apiConfig);
  let alternatives: string[] = [];
  if (detailed && allowCloud) {
    try {
      const g = await googleFreeTranslateOne(text, targetLang, sourceLang);
      alternatives = g.alternatives;
    } catch {
      // optional
    }
  }
  return {
    translatedText: routed.translations[0] || '',
    detectedLangCode: routed.detectedLangCode || sourceLang,
    alternatives,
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

// Yerel kotasız tesseract.js OCR işçisi (dil bazlı önbellekli)
const ocrWorkerPromises = new Map<string, Promise<TesseractWorker>>();
let ocrQueue: Promise<unknown> = Promise.resolve();

function sanitizeOcrLang(raw?: string): string {
  const clean = String(raw || 'eng')
    .trim()
    .replace(/[^a-zA-Z_+]/g, '');
  return clean || 'eng';
}

function getOcrWorker(ocrLang = 'eng'): Promise<TesseractWorker> {
  const lang = sanitizeOcrLang(ocrLang);
  let p = ocrWorkerPromises.get(lang);
  if (!p) {
    p = createWorker(lang)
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
        ocrWorkerPromises.delete(lang);
        throw err;
      });
    ocrWorkerPromises.set(lang, p);
  }
  return p;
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

async function runLocalOcr(
  imageBuffer: Buffer,
  imgW = 0,
  ocrLang = 'eng',
  options?: { psm?: '6' | '11'; isBubbleCrop?: boolean }
): Promise<{ lines: RawOcrLine[]; fullText: string }> {
  const psm = options?.psm || '11';
  const isBubbleCrop = Boolean(options?.isBubbleCrop);

  const job = ocrQueue.then(async () => {
    const worker = await getOcrWorker(ocrLang);
    await worker
      .setParameters({
        tessedit_pageseg_mode: psm as never,
        preserve_interword_spaces: '1',
      })
      .catch(() => {});

    const { data } = await worker.recognize(imageBuffer, {}, { blocks: true, text: true });
    const lines: RawOcrLine[] = [];

    const minWordConf = isBubbleCrop ? 36 : 42;
    const minLineConf = isBubbleCrop ? 36 : 58;

    if (Array.isArray(data.blocks)) {
      for (const block of data.blocks) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            if (!line.bbox || line.bbox.x1 <= line.bbox.x0 || line.bbox.y1 <= line.bbox.y0) continue;
            const rawWords = Array.isArray(line.words) ? line.words : [];
            const goodWords = rawWords.filter((w) => {
              const rawW = String(w.text || '').trim().replace(/\|/g, 'I');
              const stripped = rawW.replace(OCR_EDGE_GARBAGE_RE, '');
              if (!stripped) return false;
              const conf = Number(w.confidence || 0);
              if (conf < minWordConf) return false;
              const letters = countOcrLetters(stripped);
              const digits = (stripped.match(/[0-9]/g) || []).length;
              if (letters === 0 && digits === 0) return false;
              if ((letters + digits) / stripped.length < (isBubbleCrop ? 0.55 : 0.6)) return false;
              if (isBubbleCrop) {
                const alphaOnly = stripped.replace(/[^a-zA-Z\u00C0-\u024F]/g, '');
                const hasVowel = /[aeiouyAEIOUY\u00C0-\u024F]/.test(alphaOnly);
                if (conf < 58 && alphaOnly.length <= 2 && !hasVowel) return false;
                if (conf < 68 && digits > 0 && letters > 0) return false;
                if (conf < 72 && /^[0-9]+$/.test(stripped) && stripped.length <= 2) return false;
                if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped) && conf < 72) return false;
              } else if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped)) {
                return false;
              }
              return true;
            });
            if (rawWords.length > 0 && goodWords.length === 0) continue;

            const text =
              goodWords.length > 0
                ? goodWords
                    .map((w) => String(w.text || '').trim().replace(/\|/g, 'I').replace(OCR_EDGE_GARBAGE_RE, ''))
                    .filter(Boolean)
                    .join(' ')
                : String(line.text || '')
                    .replace(/\|/g, 'I')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .replace(OCR_EDGE_GARBAGE_RE, '');
            const conf =
              goodWords.length > 0
                ? goodWords.reduce((sum, w) => sum + Number(w.confidence || 0), 0) / goodWords.length
                : Number(line.confidence || 0);
            const x0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.x0)) : line.bbox.x0;
            const y0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.y0)) : line.bbox.y0;
            const x1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.x1)) : line.bbox.x1;
            const y1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.y1)) : line.bbox.y1;

            if (!text || conf < minLineConf) continue;
            const rawNonWs = String(line.text || '').replace(/\s+/g, '').length;
            if (rawNonWs > 0 && rawWords.length === 0 && countOcrLetters(line.text || '') / rawNonWs < 0.45) continue;
            const nonWs = text.replace(/\s+/g, '').length;
            if (nonWs === 0 || countOcrLetters(text) / nonWs < (isBubbleCrop ? 0.5 : 0.62)) continue;
            const tokens = text.split(' ').filter(Boolean);
            if (!isBubbleCrop && !tokens.some((t) => countOcrLetters(t) >= 2)) continue;
            if (!isBubbleCrop && tokens.length === 1 && nonWs <= 2 && conf < 82) continue;
            const singleCharCount = tokens.filter((t) => t.replace(/[^a-zA-Z0-9]/g, '').length <= 1).length;
            if (!isBubbleCrop && tokens.length >= 3 && singleCharCount / tokens.length > 0.5) continue;
            if (!isBubbleCrop && imgW > 0 && text.length <= 6 && x1 - x0 > imgW * 0.42) continue;

            lines.push({ text, x0, y0, x1, y1, confidence: conf });
          }
        }
      }
    }

    const hasBlocks = Array.isArray(data.blocks) && data.blocks.length > 0;
    const joined = isBubbleCrop
      ? cleanComicOcrText(
          lines.length > 0
            ? lines.map((l) => l.text).join(' ')
            : hasBlocks
              ? ''
              : String(data.text || '').replace(/\|/g, 'I')
        )
      : lines.map((l) => l.text).join('\n');

    return { lines, fullText: joined };
  });
  ocrQueue = job.catch(() => {});
  return job;
}

function cleanComicOcrText(raw: string): string {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\|/g, 'I')
    .replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, '$1$2')
    .replace(/([a-zA-Z])-\s+([a-zA-Z])/g, (match, a: string, b: string) =>
      match.includes(' - ') ? match : `${a}${b}`
    )
    .replace(/\n+/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\bl'm\b/gi, "I'm")
    .replace(/\bl'll\b/gi, "I'll")
    .replace(/\bI'II\b/g, "I'll")
    .replace(/\bl've\b/gi, "I've")
    .replace(/\b1'm\b/gi, "I'm")
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\.{2,}/g, '…')
    .trim();
}

const WATERMARK_BRAND_RE =
  /\b(subscribes?tar|patreon|fanbox|gumroad|boosty|ko-?fi|discord|twitter|x\.com|instagram|comics?|adult|yetişkin|watermark|copyright|all rights reserved|ps[- ]?cal|pegasussmith|pegasus)\b|cs\.com|\.(com|net|org|io|tv|me|gg|adult)\b|[@©®™]/i;

function isLikelyWatermarkOrLogo(text: string, box: [number, number, number, number]): boolean {
  const clean = String(text || '').trim();
  if (!clean) return true;
  const [ymin, xmin, ymax, xmax] = box;
  const boxW = Math.max(0, xmax - xmin);
  const boxH = Math.max(0, ymax - ymin);
  const inCornerY = ymin >= 820 || ymax <= 150;
  const inCornerX = xmin <= 180 || xmax >= 820;
  const inEdgeCorner = inCornerY && inCornerX;

  if (WATERMARK_BRAND_RE.test(clean) && (inCornerY || boxH < 95)) {
    return true;
  }
  if (inEdgeCorner && boxW < 280 && boxH < 130) {
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 2 && clean.length <= 18) return true;
    if (/^[A-Z0-9._:/-]+$/.test(clean)) return true;
  }
  return false;
}

function boxOverlapRatio(a: [number, number, number, number], b: [number, number, number, number]): number {
  const iy0 = Math.max(a[0], b[0]);
  const ix0 = Math.max(a[1], b[1]);
  const iy1 = Math.min(a[2], b[2]);
  const ix1 = Math.min(a[3], b[3]);
  if (iy1 <= iy0 || ix1 <= ix0) return 0;
  const inter = (iy1 - iy0) * (ix1 - ix0);
  const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
  return inter / Math.min(areaA, areaB);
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

function getRouteError(err: unknown): { status: number; message: string; code?: string } {
  if (err instanceof LibreTranslateError) {
    return { status: err.status, message: err.message, code: err.code };
  }
  if (err instanceof LibreApiError) {
    return { status: err.status, message: err.message };
  }
  const msg = err instanceof Error ? err.message : String(err);
  return { status: 500, message: msg || 'İşlem sırasında beklenmeyen bir sunucu hatası oluştu.' };
}

function extractRuntimeConfig(req: express.Request): RuntimeApiConfig | undefined {
  const fromBody = req.body && typeof req.body.apiConfig === 'object' ? req.body.apiConfig : null;
  const rawHeader = req.headers['x-lingua-config'];
  let fromHeader: RuntimeApiConfig | null = null;
  if (typeof rawHeader === 'string' && rawHeader.trim()) {
    try {
      fromHeader = JSON.parse(Buffer.from(rawHeader, 'base64').toString('utf8')) as RuntimeApiConfig;
    } catch {
      try {
        fromHeader = JSON.parse(rawHeader) as RuntimeApiConfig;
      } catch {
        // ignore invalid header
      }
    }
  }
  const merged = { ...(fromHeader || {}), ...(fromBody || {}) };
  return Object.keys(merged).length > 0 ? merged : undefined;
}

const app = express();
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '').trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  const isAllowedExtensionOrLocal =
    /^chrome-extension:\/\/[a-p]{32}$/.test(origin) ||
    /^moz-extension:\/\/[0-9a-f-]{36}$/i.test(origin) ||
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) ||
    (host && origin === `https://${host}`) ||
    (host && origin === `http://${host}`);

  if (origin && isAllowedExtensionOrLocal) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Lingua-Config, X-Requested-With'
    );
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '32mb' }));
app.use(syncRouter);

// Health check
app.get('/api/health', (req, res) => {
  const runtimeCfg = extractRuntimeConfig(req);
  let libreUrl = DEFAULT_LIBRE_URL;
  let libreKeyConfigured = false;
  try {
    const cfg = getLibreConfig(runtimeCfg);
    libreUrl = cfg.baseUrl;
    libreKeyConfigured = Boolean(cfg.apiKey);
  } catch {
    // env misconfigured
  }
  const deeplKeys = getDeepLKeys();
  const mymemoryKeys = getMyMemoryEntries();
  const gKeys = getGeminiKeys();
  const openaiConfigured = Boolean(String(process.env.OPENAI_API_KEY || '').trim());
  const azureConfigured = Boolean(String(process.env.AZURE_TRANSLATOR_KEY || '').trim());
  const googleCloudConfigured = Boolean(String(process.env.GOOGLE_TRANSLATE_API_KEY || '').trim());

  res.json({
    ok: true,
    engine: 'libretranslate',
    primaryEngine: 'libretranslate',
    defaultLibreUrl: DEFAULT_LIBRE_URL,
    allowCloudFallbackDefault: ALLOW_CLOUD_FALLBACK_DEFAULT,
    maxTextLength: LIBRE_MAX_TEXT_LENGTH,
    chain: DEFAULT_ENGINE_ORDER,
    deeplKeyCount: deeplKeys.length,
    mymemoryKeyCount: mymemoryKeys.length,
    geminiKeyCount: gKeys.length,
    openaiConfigured,
    azureConfigured,
    googleCloudConfigured,
    googleFreeReady: true,
    lingvaReady: true,
    ocr: 'tesseract.js+ai-vision',
    libreUrl,
    libreKeyConfigured,
    geminiFallbackConfigured: gKeys.length > 0,
  });
});

// 0a. Yerel LibreTranslate Canlı Bağlantı Kontrolü
app.get('/api/libre/status', async (req, res) => {
  const runtimeCfg = extractRuntimeConfig(req);
  const report = await checkLibreStatus(runtimeCfg);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.json(report);
});

// 0b. LibreTranslate Dinamik Dil Listesi (/languages)
app.get('/api/libre/languages', async (req, res) => {
  try {
    const runtimeCfg = extractRuntimeConfig(req);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await fetchLibreLanguages(runtimeCfg, { forceRefresh });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json({
      ok: true,
      baseUrl: data.baseUrl,
      languages: data.languages,
      count: data.languages.length,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ ok: false, error: info.message, code: info.code });
  }
});

// 1. Metin Çevirisi (Varsayılan: Yerel LibreTranslate + Cümle Karşılaştırması)
app.post('/api/gemini/translate', async (req, res) => {
  try {
    const rawText = String(req.body?.text ?? '').replace(/\r\n/g, '\n').trim();
    const sourceLang = sanitizeString(req.body?.sourceLang || 'auto', 16);
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const style = sanitizeString(req.body?.style || 'dogal', 20);
    const detailed = req.body?.detailed !== false;
    const apiConfig = extractRuntimeConfig(req);

    if (!rawText) {
      res.status(400).json({ error: 'Çevrilecek metin boş olamaz.', code: 'EMPTY_TEXT' });
      return;
    }
    if (rawText.length > LIBRE_MAX_TEXT_LENGTH) {
      res.status(413).json({
        error: `Metin çok uzun (en fazla ${LIBRE_MAX_TEXT_LENGTH} karakter). Lütfen metni bölerek çevirin.`,
        code: 'TEXT_TOO_LONG',
      });
      return;
    }

    const result = await routedTranslateOne(rawText, sourceLang, targetLang, style, detailed, apiConfig);
    let finalTranslation = result.translatedText;
    let engineLabel = result.engine;
    const gKeys = getGeminiKeys(apiConfig);

    if (
      Boolean(apiConfig?.contextCorrection) &&
      gKeys.length > 0 &&
      !String(result.engine || '').toLowerCase().startsWith('gemini')
    ) {
      try {
        const refined = await geminiRefineNovelBatch(
          [rawText],
          [result.translatedText],
          targetLang,
          result.detectedLangCode || sourceLang,
          style,
          gKeys[0],
          apiConfig
        );
        if (refined[0] && refined[0].trim()) {
          finalTranslation = refined[0];
          engineLabel += `+ai-duzelt(${apiConfig?.aiTone || 'diyalog'})`;
        }
      } catch {
        // AI düzeltme geçici olarak başarısız olursa taslak çeviriyi koru
      }
    }

    let sentences: Array<{ original: string; translated: string }> = [];

    if (detailed) {
      const parts = splitSentences(rawText);
      if (parts.length > 1) {
        try {
          const batch = await routedTranslateBatch(parts, targetLang, result.detectedLangCode || sourceLang, style, apiConfig);
          let sentenceTranslations = batch.translations;
          if (
            Boolean(apiConfig?.contextCorrection) &&
            gKeys.length > 0 &&
            !String(batch.engine || '').toLowerCase().startsWith('gemini')
          ) {
            try {
              sentenceTranslations = await geminiRefineNovelBatch(
                parts,
                batch.translations,
                targetLang,
                result.detectedLangCode || sourceLang,
                style,
                gKeys[0],
                apiConfig
              );
            } catch {
              // ignore refinement fallback error
            }
          }
          sentences = parts.map((orig, i) => ({
            original: orig,
            translated: sentenceTranslations[i] || orig,
          }));
        } catch {
          sentences = [{ original: rawText, translated: finalTranslation }];
        }
      } else {
        sentences = [{ original: rawText, translated: finalTranslation }];
      }
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json({
      sourceText: rawText,
      sourceLang: result.detectedLangCode || sourceLang,
      detectedLangName: getLangNameTr(result.detectedLangCode || sourceLang),
      targetLang,
      style,
      translation: finalTranslation,
      alternatives: result.alternatives,
      sentences,
      grammarNotes: '',
      difficultWords: [],
      idioms: [],
      examples: [],
      engine: engineLabel,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});

// 2. Metin Araçları (Özetle/Sadeleştir + Dilbilgisi/Deyimler)
app.post('/api/gemini/tool', async (req, res) => {
  try {
    const text = sanitizeString(req.body?.text, 12000);
    const tool = sanitizeString(req.body?.tool || 'summarize', 24);
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const apiConfig = extractRuntimeConfig(req);

    if (!text) {
      res.status(400).json({ error: 'Analiz edilecek metin boş olamaz.' });
      return;
    }

    if (tool === 'summarize' || tool === 'simplify') {
      const parts = splitSentences(text);
      const picked = tool === 'summarize' ? parts.slice(0, Math.min(4, Math.max(2, parts.length))) : parts;
      const sourceText = picked.length > 0 ? picked.join('\n') : text;
      const tr = await routedTranslateOne(sourceText, 'auto', targetLang, 'dogal', false, apiConfig);
      const output =
        tool === 'summarize'
          ? tr.translatedText
              .split(/\n+/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => `• ${line}`)
              .join('\n')
          : tr.translatedText;
      res.json({ output, engine: tr.engine });
      return;
    }

    const gKeys = getGeminiKeys(apiConfig);
    if (gKeys.length === 0) {
      res.status(400).json({
        error: 'Dilbilgisi ve deyim analizi için GEMINI_API_KEY tanımlı olmalıdır.',
      });
      return;
    }

    const prompts: Record<string, string> = {
      grammar: 'Aşağıdaki metindeki yazım ve dilbilgisi hatalarını tespit et. Önce düzeltilmiş metni, ardından Türkçe olarak kısa hata açıklamalarını ver.',
      idioms: 'Aşağıdaki metindeki deyimleri, mecazları, kalıplaşmış ifadeleri ve kültürel kullanımları Türkçe olarak açıkla.',
    };

    const client = new GoogleGenAI({ apiKey: gKeys[0], httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
    const interaction = await client.interactions.create({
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

// 3. Gelişmiş Görsel / Ekran Görüntüsü (AI Vision OCR veya Çok Dilli Tesseract.js + Çoklu Çeviri Motoru)
app.post('/api/gemini/image-translate', async (req, res) => {
  try {
    const rawDataUrl = String(req.body?.imageDataUrl || '');
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const style = sanitizeString(req.body?.style || 'dogal', 20);
    const ocrLang = sanitizeOcrLang(req.body?.ocrLang || 'eng');
    const useAiVision = Boolean(req.body?.useAiVision);
    const skipWatermarks = req.body?.skipWatermarks !== false;
    const detectExtraText = Boolean(req.body?.detectExtraText);
    const rawBubbles = Array.isArray(req.body?.bubbles) ? req.body.bubbles.slice(0, 28) : [];
    const apiConfig = extractRuntimeConfig(req);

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

    const gKeys = getGeminiKeys(apiConfig);
    if (useAiVision && gKeys.length > 0) {
      try {
        const vision = await geminiVisionOcrTranslate(base64Data, mimeType, targetLang, style, gKeys[0], apiConfig);
        const filteredVision = skipWatermarks
          ? vision.blocks.filter((b) => !isLikelyWatermarkOrLogo(b.original, b.box))
          : vision.blocks;
        if (filteredVision.length > 0) {
          res.json({
            detectedLangCode: vision.detectedLangCode,
            detectedLangName: getLangNameTr(vision.detectedLangCode),
            extractedText: filteredVision.map((b) => b.original).filter(Boolean).join('\n'),
            translatedText: filteredVision.map((b) => b.translated).filter(Boolean).join('\n'),
            blocks: filteredVision,
            engine: `gemini-vision${apiConfig?.aiTone ? `(${apiConfig.aiTone})` : ''}`,
          });
          return;
        }
      } catch {
        // Vision başarısız olursa yerel Tesseract OCR + çoklu API zincirine düş
      }
    }

    const extractedBlocks: ClusteredBlock[] = [];

    // 1. Aşama: İstemcinin piksel analiziyle ayırdığı, yüksek kontrastlı ve büyütülmüş konuşma balonlarını
    //    Tesseract PSM 6 (tek düzgün metin bloğu) ile yüksek doğrulukla oku.
    if (rawBubbles.length > 0) {
      for (const rb of rawBubbles) {
        if (!rb || typeof rb !== 'object') continue;
        const box = Array.isArray(rb.box) && rb.box.length === 4 ? rb.box.map((n: unknown) => Math.max(0, Math.min(1000, Math.round(Number(n))))) as [number, number, number, number] : null;
        const cropUrl = String(rb.cropDataUrl || '');
        const cropMatch = /^data:([^;]+);base64,(.+)$/.exec(cropUrl);
        if (!box || !cropMatch) continue;

        const cropBuf = Buffer.from(cropMatch[2], 'base64');
        const cropDims = getImageDimensions(cropBuf);
        const ocrRes = await runLocalOcr(cropBuf, cropDims.width, ocrLang, {
          psm: '6',
          isBubbleCrop: true,
        });
        const text = cleanComicOcrText(ocrRes.fullText);
        if (!text || countOcrLetters(text) < 2) continue;
        if (skipWatermarks && isLikelyWatermarkOrLogo(text, box)) continue;

        extractedBlocks.push({
          original: text,
          box,
          bgColor: /^#[0-9a-fA-F]{6}$/.test(String(rb.bgColor || '')) ? String(rb.bgColor) : '#ffffff',
          textColor: /^#[0-9a-fA-F]{6}$/.test(String(rb.textColor || '')) ? String(rb.textColor) : '#111827',
          isBubble: rb.isBubble !== false,
        });
      }
    }

    // 2. Aşama: Balon bulunamadıysa (tabela/menü/koyu kutu) veya kullanıcı ek metin taramasını açtıysa tam görsel OCR (PSM 11)
    const shouldRunFullScan = extractedBlocks.length === 0 || detectExtraText;
    if (shouldRunFullScan) {
      const imageBuffer = Buffer.from(base64Data, 'base64');
      const dims = getImageDimensions(imageBuffer);
      const { lines, fullText } = await runLocalOcr(imageBuffer, dims.width, ocrLang, {
        psm: '11',
        isBubbleCrop: false,
      });

      if (lines.length > 0) {
        const clustered = clusterOcrLines(lines, dims.width, dims.height);
        for (const cb of clustered) {
          const cleaned = cleanComicOcrText(cb.original);
          if (!cleaned || countOcrLetters(cleaned) < 2) continue;
          if (skipWatermarks && isLikelyWatermarkOrLogo(cleaned, cb.box)) continue;
          const overlapsBubble = extractedBlocks.some((eb) => boxOverlapRatio(eb.box, cb.box) >= 0.25);
          if (!overlapsBubble) {
            extractedBlocks.push({
              ...cb,
              original: cleaned,
            });
          }
        }
      } else if (extractedBlocks.length === 0 && fullText) {
        const cleaned = cleanComicOcrText(fullText);
        if (cleaned) {
          extractedBlocks.push({
            original: cleaned,
            box: [100, 100, 900, 900],
            bgColor: '#ffffff',
            textColor: '#111827',
            isBubble: false,
          });
        }
      }
    }

    if (extractedBlocks.length === 0) {
      res.json({
        detectedLangCode: 'auto',
        detectedLangName: 'Metin Bulunamadı',
        extractedText: '',
        translatedText: '',
        blocks: [],
        engine: `tesseract.js(${ocrLang})`,
      });
      return;
    }

    const originals = extractedBlocks.map((b) => b.original);
    const batch = await routedTranslateBatch(originals, targetLang, 'auto', style, apiConfig);

    let finalTranslations = batch.translations;
    let engineLabel =
      rawBubbles.length > 0 && extractedBlocks.some((b) => b.isBubble)
        ? `balon-ocr(${ocrLang})+${batch.engine}`
        : `tesseract.js(${ocrLang})+${batch.engine}`;

    // İsteğe bağlı AI Bağlam & OCR Düzeltme (tüm sahneyi birlikte görerek robotik çeviriyi ve OCR hatalarını onarır)
    const shouldRefine = Boolean(apiConfig?.contextCorrection);
    if (shouldRefine && gKeys.length > 0 && originals.length > 0) {
      try {
        finalTranslations = await geminiRefineNovelBatch(
          originals,
          batch.translations,
          targetLang,
          batch.detectedLangCode || 'auto',
          style,
          gKeys[0],
          apiConfig
        );
        engineLabel += `+ai-duzelt(${apiConfig?.aiTone || 'diyalog'})`;
      } catch {
        // AI düzeltme geçici olarak başarısız olursa taslak çeviriyi koru
      }
    }

    const blocks = extractedBlocks.map((b, i) => ({
      ...b,
      translated: finalTranslations[i] || b.original,
    }));

    const detectedLangCode = batch.detectedLangCode || 'auto';
    res.json({
      detectedLangCode,
      detectedLangName: getLangNameTr(detectedLangCode),
      extractedText: originals.filter(Boolean).join('\n'),
      translatedText: finalTranslations.filter(Boolean).join('\n'),
      blocks,
      engine: engineLabel,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 3b. Tek Tıkla AI Bağlam & Diyalog Tonu Düzeltme (OCR tekrarlamadan mevcut balonları/metinleri profesyonelce yeniden yazar)
app.post('/api/ai/refine-dialogue', async (req, res) => {
  try {
    const originals = Array.isArray(req.body?.originals)
      ? req.body.originals.map((s: unknown) => sanitizeString(s, 4000))
      : [];
    const draftTranslations = Array.isArray(req.body?.draftTranslations)
      ? req.body.draftTranslations.map((s: unknown) => sanitizeString(s, 4000))
      : [];
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const sourceLang = sanitizeString(req.body?.sourceLang || 'auto', 16);
    const style = sanitizeString(req.body?.style || 'dogal', 20);
    const apiConfig = extractRuntimeConfig(req);

    if (originals.length === 0) {
      res.status(400).json({ error: 'Düzeltilecek metin veya balon bulunamadı.' });
      return;
    }
    if (originals.length > 60) {
      res.status(400).json({ error: 'Tek seferde en fazla 60 blok düzeltilebilir.' });
      return;
    }

    const gKeys = getGeminiKeys(apiConfig);
    if (gKeys.length === 0) {
      res.status(400).json({
        error: 'AI bağlam ve ton düzeltme için GEMINI_API_KEY tanımlı olmalıdır.',
      });
      return;
    }

    const refined = await geminiRefineNovelBatch(
      originals,
      draftTranslations,
      targetLang,
      sourceLang,
      style,
      gKeys[0],
      apiConfig
    );

    res.json({
      ok: true,
      translations: refined,
      engine: `ai-baglam(${apiConfig?.aiTone || 'cizgi-roman-konusma'})`,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 4. Web Sayfası Toplu Çeviri
app.post('/api/gemini/batch-translate', async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items)
      ? req.body.items.slice(0, 80).map((x: unknown) => sanitizeString(x, 1200))
      : [];
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const style = sanitizeString(req.body?.style || 'dogal', 20);
    const apiConfig = extractRuntimeConfig(req);

    if (items.length === 0) {
      res.status(400).json({ error: 'Çevrilecek metin bloğu bulunamadı.' });
      return;
    }

    const batch = await routedTranslateBatch(items, targetLang, 'auto', style, apiConfig);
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

// 5. Kelime Sözlüğü (Google Free + Çoklu API Alternatif Anlamlar)
app.post('/api/gemini/dictionary', async (req, res) => {
  try {
    const word = sanitizeString(req.body?.word, 120);
    const targetLang = sanitizeString(req.body?.targetLang || 'tr', 16);
    const apiConfig = extractRuntimeConfig(req);
    if (!word) {
      res.status(400).json({ error: 'Sorgulanacak kelime boş olamaz.' });
      return;
    }

    const result = await routedTranslateOne(word, 'auto', targetLang, 'dogal', true, apiConfig);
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
      usageNote: `${result.engine} üzerinden hızlı çeviri ve alternatif anlamlar getirildi.`,
      engine: result.engine,
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});

function sanitizeExportFilename(rawName: unknown, fallback: string): string {
  const base = path.basename(String(rawName || fallback));
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\.+$/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned.slice(0, 180);
}

// 5b. Toplu Çevrilen Fotoğrafları Sunucuda Klasöre Kaydetme (Orijinal Dosya Adı Korumalı)
app.post('/api/batch/save-folder', (req, res) => {
  try {
    const createSubfolder = req.body?.createSubfolder !== false;
    const rawFolder = sanitizeString(req.body?.folderName || `toplu-ceviri-${Date.now()}`, 80)
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
      .replace(/\.+$/g, '')
      .trim();
    const folderName = rawFolder || `toplu-ceviri-${Date.now()}`;
    const targetDir = createSubfolder ? path.resolve(EXPORTS_DIR, folderName) : EXPORTS_DIR;
    if (createSubfolder && !targetDir.startsWith(EXPORTS_DIR + path.sep)) {
      res.status(400).json({ error: 'Geçersiz klasör adı.' });
      return;
    }

    const files = Array.isArray(req.body?.files) ? req.body.files : [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Kaydedilecek dosya bulunamadı.' });
      return;
    }

    fs.mkdirSync(targetDir, { recursive: true });
    let savedCount = 0;

    for (const item of files.slice(0, 1000)) {
      const safeName = sanitizeExportFilename(item?.filename, `gorsel_${savedCount + 1}.png`);
      const fullPath = path.resolve(targetDir, safeName);
      if (!fullPath.startsWith(targetDir + path.sep)) continue;

      const dataUrl = String(item?.dataUrl || '');
      const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
      if (match) {
        fs.writeFileSync(fullPath, Buffer.from(match[2], 'base64'));
        savedCount++;
      } else if (typeof item?.textContent === 'string') {
        fs.writeFileSync(fullPath, item.textContent, 'utf8');
        savedCount++;
      }
    }

    res.json({
      ok: true,
      savedCount,
      folderPath: targetDir,
      folderName: createSubfolder ? folderName : path.basename(targetDir),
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

// 8b. İndirilebilir Windows Masaüstü Uygulama Paketi (.ZIP)
app.get('/api/desktop/download', (_req, res) => {
  const zipName = 'lingua-ai-windows-desktop.zip';
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Windows paketi oluşturulamadı: ' + err.message });
    } else {
      res.end();
    }
  });
  archive.pipe(res);

  const singleFiles = [
    'package.json',
    'package-lock.json',
    'pnpm-workspace.yaml',
    'tsconfig.base.json',
    'firebase-applet-config.json',
    'electron-builder.json',
    'index.html',
    'vite.config.ts',
    'tsconfig.json',
    'server.ts',
    'libre-translate.ts',
    'server-providers.ts',
    'metadata.json',
    '.env.example',
    '.gitignore',
    '.github/workflows/build-windows.yml',
  ];

  for (const rel of singleFiles) {
    const full = path.resolve(ROOT_DIR, rel);
    if (full.startsWith(ROOT_DIR + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      archive.file(full, { name: rel });
    }
  }

  const isSkippedEntry = (entry: { name?: string }) => {
    if (!entry || !entry.name) return true;
    const normalized = entry.name.replace(/\\/g, '/');
    return (
      normalized.includes('node_modules/') ||
      normalized.includes('.git/') ||
      normalized.includes('assets/aistudio/') ||
      normalized.startsWith('.env') ||
      normalized.endsWith('.env')
    );
  };

  const dirs = ['electron', 'src', 'packages', 'server', 'apps', 'extension', 'public'];
  for (const dirName of dirs) {
    const fullDir = path.resolve(ROOT_DIR, dirName);
    if (fullDir.startsWith(ROOT_DIR + path.sep) && fs.existsSync(fullDir)) {
      archive.directory(fullDir, dirName, (entry) => (isSkippedEntry(entry) ? false : entry));
    }
  }

  // Include pre-built frontend/server bundles if available for faster first launch
  for (const builtDir of ['dist', 'dist-server']) {
    const fullBuilt = path.resolve(ROOT_DIR, builtDir);
    if (fullBuilt.startsWith(ROOT_DIR + path.sep) && fs.existsSync(fullBuilt)) {
      archive.directory(fullBuilt, builtDir, (entry) => (isSkippedEntry(entry) ? false : entry));
    }
  }

  // Root-level easy launchers & quick Turkish guide so users don't have to dig inside subfolders
  const rootStartBat = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'if not exist "electron\\LINGUA-AI-Baslat.bat" (',
    '  echo [HATA] Lutfen once ZIP dosyasina sag tiklayip "Tumunu Ayikla" diyerek bir klasore cikarin!',
    '  pause',
    '  exit /b 1',
    ')',
    'call "electron\\LINGUA-AI-Baslat.bat"',
    '',
  ].join('\r\n');

  const rootExeBat = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'if not exist "electron\\LINGUA-AI-EXE-Olustur.bat" (',
    '  echo [HATA] Lutfen once ZIP dosyasina sag tiklayip "Tumunu Ayikla" diyerek bir klasore cikarin!',
    '  pause',
    '  exit /b 1',
    ')',
    'call "electron\\LINGUA-AI-EXE-Olustur.bat"',
    '',
  ].join('\r\n');

  const quickGuide = [
    'LINGUA AI — WINDOWS HIZLI KURULUM REHBERI',
    '==========================================',
    '',
    'ONEMLI: Dosyalari ZIP penceresinin ICINDE cift tiklamayin!',
    '',
    'ADIM 1: Indirdiginiz ZIP dosyasina sag tiklayin -> "Tumunu Ayikla..." (Extract All) secin',
    '        ve ornegin Masaustu\\LINGUA-AI klasorune cikarin.',
    '',
    'ADIM 2: Bilgisayarinizda Node.js LTS kurulu olsun (ucretsiz):',
    '        https://nodejs.org',
    '',
    'ADIM 3: Cikardiginiz klasordeki su dosyalardan birine cift tiklayin:',
    '        - BASLAT-LINGUA-AI.bat  -> Hemen uygulama penceresinde acar (kurulumsuz .exe gerekmez)',
    '        - EXE-OLUSTUR.bat       -> release\\ klasorunde gercek Windows .exe kurulum dosyasi uretir',
    '',
    'IPUCU (ZIP OLMADAN EN KOLAY YOL):',
    'Microsoft Edge veya Google Chrome ile LINGUA AI web adresini acin,',
    'adres cubugunun sagindaki "Uygulama olarak yukle" simgesine tiklayin.',
    'Bu yontem Node.js veya ZIP gerektirmez.',
    '',
    'TARAYICI EKLENTISI KURULUMU:',
    'Chrome / Edge: chrome://extensions (veya edge://extensions) -> Gelistirici modunu ac',
    '               -> "Paketlenmemis oge yukle" -> cikardiginiz "extension" klasorunu secin.',
    'Firefox:       about:debugging#/runtime/this-firefox -> "Gecici Eklenti Yukle"',
    '               -> extension\\manifest.json dosyasini secin.',
    '',
  ].join('\r\n');

  archive.append(rootStartBat, { name: 'BASLAT-LINGUA-AI.bat' });
  archive.append(rootExeBat, { name: 'EXE-OLUSTUR.bat' });
  archive.append(quickGuide, { name: 'KURULUM-REHBERI.txt' });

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
