import {
  cacheGet,
  cacheSet,
  getLangNameTr,
  normalizeLangCode,
  type RuntimeApiConfig,
} from './server-providers.ts';

export const DEFAULT_LIBRE_URL = 'http://127.0.0.1:5000';
export const LIBRE_STATUS_TIMEOUT_MS = 4500;
export const LIBRE_TRANSLATE_TIMEOUT_MS = 25000;
export const LIBRE_MAX_TEXT_LENGTH = 12000;
export const LIBRE_PARAGRAPH_CHUNK_CHARS = 1800;

export type LibreErrorCode =
  | 'DOCKER_OFFLINE'
  | 'UNREACHABLE'
  | 'TIMEOUT'
  | 'UNSUPPORTED_PAIR'
  | 'INVALID_RESPONSE'
  | 'EMPTY_TEXT'
  | 'TEXT_TOO_LONG'
  | 'AUTH_REQUIRED'
  | 'RATE_LIMIT'
  | 'ENDPOINT_NOT_FOUND'
  | 'SERVER_ERROR'
  | 'TRANSLATION_FAILED'
  | 'INVALID_URL';

export interface LibreLanguage {
  code: string;
  name: string;
  nameTr: string;
  targets: string[];
}

export interface LibreStatusReport {
  connected: boolean;
  state: 'connected' | 'disconnected' | 'timeout' | 'invalid_response' | 'error';
  code?: LibreErrorCode;
  message: string;
  baseUrl: string;
  keyConfigured: boolean;
  languagesCount: number;
  enTrSupported: boolean;
  trEnSupported: boolean;
  checkedAt: string;
}

export class LibreTranslateError extends Error {
  status: number;
  code: LibreErrorCode;

  constructor(status: number, code: LibreErrorCode, message: string) {
    super(message);
    this.name = 'LibreTranslateError';
    this.status = status;
    this.code = code;
  }
}

export interface ResolvedLibreConfig {
  baseUrl: string;
  apiKey: string;
  isLocalhost: boolean;
}

export function resolveLibreConfig(apiConfig?: RuntimeApiConfig): ResolvedLibreConfig {
  const rawUrl = String(
    apiConfig?.libreUrl || process.env.LIBRETRANSLATE_URL || DEFAULT_LIBRE_URL
  ).trim();

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new LibreTranslateError(
      400,
      'INVALID_URL',
      'LibreTranslate adresi geçerli değil. Örnek: http://127.0.0.1:5000'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new LibreTranslateError(
      400,
      'INVALID_URL',
      'LibreTranslate adresi yalnızca http:// veya https:// ile başlayabilir.'
    );
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const baseUrl = `${parsed.origin}${cleanPath}`;
  const isLocalhost = /^(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)$/i.test(parsed.hostname);

  const customKey = String(apiConfig?.libreKey || '').trim();
  const envKey = String(process.env.LIBRETRANSLATE_API_KEY || '').trim();
  // Yerel Docker için yalnızca kullanıcı veya env açıkça anahtar tanımladıysa gönder.
  const apiKey = customKey || envKey;

  return { baseUrl, apiKey, isLocalhost };
}

function classifyNetworkError(err: unknown, cfg: ResolvedLibreConfig): LibreTranslateError {
  if (err instanceof LibreTranslateError) return err;

  const errObj = err as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  const causeCode = String(errObj?.cause?.code || '');
  const msg = String(errObj?.message || '');
  const causeMsg = String(errObj?.cause?.message || '');
  const combined = `${causeCode} ${msg} ${causeMsg}`;

  if (errObj?.name === 'AbortError' || /abort|timeout|ETIMEDOUT/i.test(combined)) {
    return new LibreTranslateError(
      504,
      'TIMEOUT',
      'LibreTranslate yanıt vermedi (zaman aşımı). Docker konteyneri yoğun olabilir veya başlatılıyor olabilir.'
    );
  }

  if (/ECONNREFUSED|connection refused/i.test(combined)) {
    return new LibreTranslateError(
      503,
      'DOCKER_OFFLINE',
      cfg.isLocalhost
        ? `Yerel LibreTranslate servisine bağlanılamadı (${cfg.baseUrl}). Docker Desktop ve "lingua-libretranslate" konteynerinin çalıştığını kontrol edin.`
        : `LibreTranslate sunucusu bağlantıyı reddetti (${cfg.baseUrl}). Sunucunun açık olduğunu kontrol edin.`
    );
  }

  if (/ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|fetch failed/i.test(combined)) {
    return new LibreTranslateError(
      503,
      'UNREACHABLE',
      cfg.isLocalhost
        ? `LibreTranslate servisine ulaşılamıyor (${cfg.baseUrl}). Docker konteynerinin çalıştığından ve port ayarının (5000) doğru olduğundan emin olun.`
        : `LibreTranslate adresine ulaşılamıyor (${cfg.baseUrl}). İnternet bağlantısını veya sunucu adresini kontrol edin.`
    );
  }

  return new LibreTranslateError(
    502,
    'UNREACHABLE',
    `LibreTranslate servisine bağlanılamadı (${cfg.baseUrl}). Docker konteynerini kontrol edip tekrar deneyin.`
  );
}

function mapHttpError(status: number, rawError: string, cfg: ResolvedLibreConfig): LibreTranslateError {
  if (/not supported|language pair|is not supported/i.test(rawError)) {
    return new LibreTranslateError(
      400,
      'UNSUPPORTED_PAIR',
      'Seçilen dil çifti bu LibreTranslate sunucusunda desteklenmiyor. Farklı bir dil çifti seçin.'
    );
  }
  if (/api key|portal\.libretranslate/i.test(rawError) || status === 401 || status === 403) {
    return new LibreTranslateError(
      403,
      'AUTH_REQUIRED',
      cfg.isLocalhost
        ? 'LibreTranslate sunucusu API anahtarı istiyor. Ayarlar bölümünden anahtarı girin veya Docker üzerinde anahtarsız çalıştırın.'
        : 'Bu LibreTranslate sunucusu API anahtarı gerektiriyor. Yerel Docker adresini (http://127.0.0.1:5000) kullanın veya API anahtarı ekleyin.'
    );
  }
  if (status === 404) {
    return new LibreTranslateError(
      404,
      'ENDPOINT_NOT_FOUND',
      `LibreTranslate adresi doğru görünmüyor (${cfg.baseUrl}). /translate ve /languages uç noktaları bulunamadı.`
    );
  }
  if (status === 413) {
    return new LibreTranslateError(
      413,
      'TEXT_TOO_LONG',
      'Metin tek seferde çevrilemeyecek kadar uzun. Lütfen metni daha kısa parçalara bölerek deneyin.'
    );
  }
  if (status === 429) {
    return new LibreTranslateError(
      429,
      'RATE_LIMIT',
      'LibreTranslate istek sınırı aşıldı. Birkaç saniye bekleyip tekrar deneyin.'
    );
  }
  if (status >= 500) {
    return new LibreTranslateError(
      502,
      'SERVER_ERROR',
      'LibreTranslate sunucusunda geçici bir sorun oluştu. Birkaç saniye sonra tekrar deneyin.'
    );
  }
  return new LibreTranslateError(
    status || 500,
    'TRANSLATION_FAILED',
    rawError
      ? `Çeviri tamamlanamadı: ${rawError.slice(0, 180)}`
      : 'Çeviri işlemi tamamlanamadı. Lütfen tekrar deneyin.'
  );
}

function normalizeLibreCode(code: string): string {
  const norm = normalizeLangCode(code);
  if (!norm) return 'auto';
  return norm;
}

function normalizeUpperForLibre(text: string, sourceLang: string): string {
  const s = String(text || '');
  const letters = s.match(/[A-Za-zÇĞİÖŞÜçğıöşü\u00C0-\u024F\u0400-\u04FF]/g);
  if (!letters || letters.length < 4) return s;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  if (upperCount / letters.length < 0.85) return s;

  const isTrSource = sourceLang === 'tr' || /[ÇĞİÖŞÜ]/.test(s);
  const lower = isTrSource ? s.toLocaleLowerCase('tr-TR') : s.toLowerCase();
  const toUp = (ch: string) => (isTrSource ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());
  return lower.replace(
    /(^|[.!?]\s+|\n)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
    (_, pre: string, ch: string) => pre + toUp(ch)
  );
}

function polishPreservingParagraphs(text: string, targetLang: string): string {
  const isTr = String(targetLang || '').toLowerCase().startsWith('tr');
  const toUp = (ch: string) => (isTr ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());

  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const cleaned = line
        .replace(/[ \t\f\v]+/g, ' ')
        .replace(/\s+([.,!?;:…])/g, '$1')
        .replace(/\.{3,}/g, '…')
        .replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, '$1 $2')
        .trim();
      if (!cleaned) return '';
      return cleaned.replace(
        /(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
        (_, pre: string, ch: string) => pre + toUp(ch)
      );
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const LANG_CACHE_TTL_MS = 30_000;
const langCache = new Map<string, { fetchedAt: number; languages: LibreLanguage[] }>();

function sortLanguagesWithPriority(list: LibreLanguage[]): LibreLanguage[] {
  const rank = (code: string) => {
    if (code === 'en') return 0;
    if (code === 'tr') return 1;
    return 2;
  };
  return [...list].sort((a, b) => {
    const ra = rank(a.code);
    const rb = rank(b.code);
    if (ra !== rb) return ra - rb;
    return a.nameTr.localeCompare(b.nameTr, 'tr');
  });
}

export async function fetchLibreLanguages(
  apiConfig?: RuntimeApiConfig,
  options?: { forceRefresh?: boolean; timeoutMs?: number }
): Promise<{ baseUrl: string; languages: LibreLanguage[] }> {
  const cfg = resolveLibreConfig(apiConfig);
  const cached = langCache.get(cfg.baseUrl);
  if (!options?.forceRefresh && cached && Date.now() - cached.fetchedAt < LANG_CACHE_TTL_MS) {
    return { baseUrl: cfg.baseUrl, languages: cached.languages };
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? LIBRE_STATUS_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${cfg.baseUrl}/languages`, {
      method: 'GET',
      headers: { Accept: 'application/json; charset=utf-8' },
      signal: controller.signal,
    });
    const rawText = await response.text();
    if (!response.ok) {
      let errMsg = '';
      try {
        const errJson = JSON.parse(rawText) as { error?: string; message?: string };
        errMsg = String(errJson.error || errJson.message || '');
      } catch {
        errMsg = rawText.slice(0, 200);
      }
      throw mapHttpError(response.status, errMsg, cfg);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new LibreTranslateError(
        502,
        'INVALID_RESPONSE',
        'LibreTranslate dil listesi için geçersiz bir yanıt döndürdü.'
      );
    }

    if (!Array.isArray(parsed)) {
      throw new LibreTranslateError(
        502,
        'INVALID_RESPONSE',
        'LibreTranslate dil listesi beklenen biçimde değil.'
      );
    }

    const mapped: LibreLanguage[] = parsed
      .filter(
        (item): item is { code: string; name?: string; targets?: string[] } =>
          Boolean(item && typeof item === 'object' && typeof (item as { code?: unknown }).code === 'string')
      )
      .map((item) => {
        const code = String(item.code).trim();
        const name = String(item.name || code.toUpperCase()).trim();
        const nameTr = getLangNameTr(code) !== code.toUpperCase() ? getLangNameTr(code) : name;
        const targets = Array.isArray(item.targets)
          ? item.targets.map((t) => String(t).trim()).filter(Boolean)
          : [];
        return { code, name, nameTr, targets };
      });

    if (mapped.length === 0) {
      throw new LibreTranslateError(
        502,
        'INVALID_RESPONSE',
        'LibreTranslate sunucusunda kullanılabilir dil bulunamadı.'
      );
    }

    const sorted = sortLanguagesWithPriority(mapped);
    langCache.set(cfg.baseUrl, { fetchedAt: Date.now(), languages: sorted });
    return { baseUrl: cfg.baseUrl, languages: sorted };
  } catch (err) {
    throw classifyNetworkError(err, cfg);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkLibreStatus(apiConfig?: RuntimeApiConfig): Promise<LibreStatusReport> {
  const checkedAt = new Date().toISOString();
  let cfg: ResolvedLibreConfig;
  try {
    cfg = resolveLibreConfig(apiConfig);
  } catch (err) {
    const e = err instanceof LibreTranslateError ? err : new LibreTranslateError(400, 'INVALID_URL', 'Geçersiz adres.');
    return {
      connected: false,
      state: 'error',
      code: e.code,
      message: e.message,
      baseUrl: String(apiConfig?.libreUrl || process.env.LIBRETRANSLATE_URL || DEFAULT_LIBRE_URL),
      keyConfigured: false,
      languagesCount: 0,
      enTrSupported: false,
      trEnSupported: false,
      checkedAt,
    };
  }

  try {
    const { languages } = await fetchLibreLanguages(apiConfig, {
      forceRefresh: true,
      timeoutMs: LIBRE_STATUS_TIMEOUT_MS,
    });
    const enLang = languages.find((l) => l.code === 'en');
    const trLang = languages.find((l) => l.code === 'tr');
    const enTrSupported = Boolean(enLang && trLang && (enLang.targets.length === 0 || enLang.targets.includes('tr')));
    const trEnSupported = Boolean(trLang && enLang && (trLang.targets.length === 0 || trLang.targets.includes('en')));

    return {
      connected: true,
      state: 'connected',
      message: 'LibreTranslate bağlı ve çeviriye hazır.',
      baseUrl: cfg.baseUrl,
      keyConfigured: Boolean(cfg.apiKey),
      languagesCount: languages.length,
      enTrSupported,
      trEnSupported,
      checkedAt,
    };
  } catch (err) {
    const e = classifyNetworkError(err, cfg);
    let state: LibreStatusReport['state'] = 'disconnected';
    if (e.code === 'TIMEOUT') state = 'timeout';
    else if (e.code === 'INVALID_RESPONSE') state = 'invalid_response';
    else if (e.code === 'AUTH_REQUIRED' || e.code === 'ENDPOINT_NOT_FOUND' || e.code === 'SERVER_ERROR') state = 'error';

    return {
      connected: false,
      state,
      code: e.code,
      message: e.message,
      baseUrl: cfg.baseUrl,
      keyConfigured: Boolean(cfg.apiKey),
      languagesCount: 0,
      enTrSupported: false,
      trEnSupported: false,
      checkedAt,
    };
  }
}

export function isLanguagePairSupported(
  languages: LibreLanguage[],
  sourceCode: string,
  targetCode: string
): boolean {
  const src = normalizeLibreCode(sourceCode);
  const tgt = normalizeLibreCode(targetCode);
  if (!tgt || tgt === 'auto') return false;

  const tgtInfo = languages.find((l) => l.code === tgt);
  if (!tgtInfo) return false;

  if (src === 'auto') return true;
  const srcInfo = languages.find((l) => l.code === src);
  if (!srcInfo) return false;
  if (srcInfo.targets.length > 0) {
    return srcInfo.targets.includes(tgt);
  }
  return true;
}

async function ensureLanguagePairSupported(
  cfg: ResolvedLibreConfig,
  sourceCode: string,
  targetCode: string,
  apiConfig?: RuntimeApiConfig
): Promise<void> {
  const cached = langCache.get(cfg.baseUrl);
  let languages = cached?.languages;
  if (!languages) {
    try {
      const loaded = await fetchLibreLanguages(apiConfig, { timeoutMs: LIBRE_STATUS_TIMEOUT_MS });
      languages = loaded.languages;
    } catch {
      // Bağlantı hatası doğrudan /translate çağrısında daha net bildirilir
      return;
    }
  }
  if (!languages || languages.length === 0) return;

  if (!isLanguagePairSupported(languages, sourceCode, targetCode)) {
    const srcLabel = getLangNameTr(sourceCode);
    const tgtLabel = getLangNameTr(targetCode);
    throw new LibreTranslateError(
      400,
      'UNSUPPORTED_PAIR',
      `${srcLabel} → ${tgtLabel} dil çifti bu LibreTranslate sunucusunda desteklenmiyor.`
    );
  }
}

async function postLibreTranslate(
  payload: Record<string, unknown>,
  cfg: ResolvedLibreConfig,
  retries = 1
): Promise<Record<string, unknown>> {
  const body = cfg.apiKey ? { ...payload, api_key: cfg.apiKey } : payload;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIBRE_TRANSLATE_TIMEOUT_MS);
    try {
      const response = await fetch(`${cfg.baseUrl}/translate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Accept: 'application/json; charset=utf-8',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const rawText = await response.text();
      if (!response.ok) {
        let errMsg = '';
        try {
          const errJson = JSON.parse(rawText) as { error?: string; message?: string };
          errMsg = String(errJson.error || errJson.message || '');
        } catch {
          errMsg = rawText.slice(0, 240);
        }
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        throw mapHttpError(response.status, errMsg, cfg);
      }

      if (!rawText.trim()) {
        throw new LibreTranslateError(
          502,
          'INVALID_RESPONSE',
          'LibreTranslate boş yanıt döndürdü.'
        );
      }

      let data: unknown;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new LibreTranslateError(
          502,
          'INVALID_RESPONSE',
          'LibreTranslate geçersiz JSON yanıtı döndürdü.'
        );
      }

      if (!data || typeof data !== 'object' || !('translatedText' in data)) {
        throw new LibreTranslateError(
          502,
          'INVALID_RESPONSE',
          'LibreTranslate yanıtında çeviri metni bulunamadı.'
        );
      }

      return data as Record<string, unknown>;
    } catch (err) {
      const mapped = classifyNetworkError(err, cfg);
      lastErr = mapped;
      // Docker kapalıysa/bağlantı reddedildiyse veya dil çifti hatalıysa bekleyip tekrar deneme
      if (
        mapped.code === 'DOCKER_OFFLINE' ||
        mapped.code === 'UNSUPPORTED_PAIR' ||
        mapped.code === 'AUTH_REQUIRED' ||
        mapped.code === 'ENDPOINT_NOT_FOUND' ||
        mapped.code === 'INVALID_URL' ||
        mapped.code === 'TEXT_TOO_LONG' ||
        mapped.code === 'INVALID_RESPONSE'
      ) {
        throw mapped;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw mapped;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr instanceof LibreTranslateError
    ? lastErr
    : new LibreTranslateError(500, 'TRANSLATION_FAILED', 'Çeviri işlemi başarısız oldu.');
}

function splitLongParagraph(paragraph: string, maxChars = LIBRE_PARAGRAPH_CHUNK_CHARS): string[] {
  const clean = paragraph.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.match(/[^.!?…]+[.!?…]+|[^.!?…]+/g) || [clean];
  const chunks: string[] = [];
  let current = '';

  for (const part of sentences) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const candidate = current ? `${current} ${trimmed}` : trimmed;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
    if (trimmed.length <= maxChars) {
      current = trimmed;
      continue;
    }
    for (const word of trimmed.split(/\s+/)) {
      const wCand = current ? `${current} ${word}` : word;
      if (wCand.length <= maxChars) current = wCand;
      else {
        if (current) chunks.push(current);
        current = word;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export async function translateTextWithLibre(
  rawText: string,
  sourceLang = 'auto',
  targetLang = 'tr',
  alternatives = 0,
  apiConfig?: RuntimeApiConfig
): Promise<{
  translatedText: string;
  detectedLangCode: string;
  alternatives: string[];
  engine: 'libretranslate';
}> {
  const text = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) {
    throw new LibreTranslateError(400, 'EMPTY_TEXT', 'Çevrilecek metin boş olamaz.');
  }
  if (text.length > LIBRE_MAX_TEXT_LENGTH) {
    throw new LibreTranslateError(
      413,
      'TEXT_TOO_LONG',
      `Metin çok uzun (en fazla ${LIBRE_MAX_TEXT_LENGTH} karakter). Lütfen metni bölerek çevirin.`
    );
  }

  const cfg = resolveLibreConfig(apiConfig);
  const src = normalizeLibreCode(sourceLang);
  const tgt = normalizeLibreCode(targetLang);

  if (!tgt || tgt === 'auto') {
    throw new LibreTranslateError(400, 'UNSUPPORTED_PAIR', 'Lütfen geçerli bir hedef dil seçin.');
  }

  await ensureLanguagePairSupported(cfg, src, tgt, apiConfig);

  if (src !== 'auto' && src === tgt) {
    return {
      translatedText: text,
      detectedLangCode: src,
      alternatives: [],
      engine: 'libretranslate',
    };
  }

  const cacheKey = `libre:${cfg.baseUrl}|${src}|${tgt}|${alternatives}|${text}`;
  const cached = cacheGet(cacheKey);
  if (cached) {
    return {
      translatedText: cached.translatedText,
      detectedLangCode: cached.detectedLangCode,
      alternatives: cached.alternatives,
      engine: 'libretranslate',
    };
  }

  // Paragraf/satır yapısını koruyarak çevir
  const lines = text.split('\n');
  const isSingleBlock = lines.length === 1 && text.length <= LIBRE_PARAGRAPH_CHUNK_CHARS;

  let detectedLangCode = src === 'auto' ? 'auto' : src;
  let translatedText = '';
  let altList: string[] = [];

  if (isSingleBlock) {
    const payload: Record<string, unknown> = {
      q: normalizeUpperForLibre(text, src),
      source: src,
      target: tgt,
      format: 'text',
    };
    if (alternatives > 0) payload.alternatives = alternatives;

    const data = await postLibreTranslate(payload, cfg, 1);
    const detectedObj = data.detectedLanguage as { language?: string } | undefined;
    detectedLangCode = String(detectedObj?.language || detectedLangCode);
    translatedText = polishPreservingParagraphs(String(data.translatedText ?? ''), tgt);
    altList = Array.isArray(data.alternatives)
      ? data.alternatives
          .map((a) => polishPreservingParagraphs(String(a ?? ''), tgt))
          .filter(Boolean)
      : [];
  } else {
    const outLines: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        outLines.push('');
        continue;
      }
      const chunks = splitLongParagraph(trimmed, LIBRE_PARAGRAPH_CHUNK_CHARS);
      const translatedChunks: string[] = [];
      for (const chunk of chunks) {
        const data = await postLibreTranslate(
          {
            q: normalizeUpperForLibre(chunk, detectedLangCode === 'auto' ? src : detectedLangCode),
            source: src,
            target: tgt,
            format: 'text',
          },
          cfg,
          1
        );
        const detectedObj = data.detectedLanguage as { language?: string } | undefined;
        if (detectedLangCode === 'auto' && detectedObj?.language) {
          detectedLangCode = String(detectedObj.language);
        }
        translatedChunks.push(polishPreservingParagraphs(String(data.translatedText ?? ''), tgt));
      }
      outLines.push(translatedChunks.join(' '));
    }
    translatedText = outLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const result = {
    translatedText,
    detectedLangCode,
    alternatives: altList,
    engine: 'libretranslate' as const,
  };
  cacheSet(cacheKey, result);
  return result;
}

export async function translateBatchWithLibre(
  items: string[],
  targetLang = 'tr',
  sourceLang = 'auto',
  apiConfig?: RuntimeApiConfig
): Promise<{ translations: string[]; detectedLangCode: string; engine: 'libretranslate' }> {
  const cfg = resolveLibreConfig(apiConfig);
  const src = normalizeLibreCode(sourceLang);
  const tgt = normalizeLibreCode(targetLang);
  const results = new Array<string>(items.length).fill('');
  const uniqueMap = new Map<string, number[]>();
  let detectedLangCode = src === 'auto' ? 'auto' : src;

  items.forEach((raw, idx) => {
    const clean = String(raw || '').trim();
    if (!clean) {
      results[idx] = '';
      return;
    }
    const cached = cacheGet(`libre:${cfg.baseUrl}|${src}|${tgt}|0|${clean}`);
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
  if (uniqueTexts.length === 0) {
    return { translations: results, detectedLangCode, engine: 'libretranslate' };
  }

  await ensureLanguagePairSupported(cfg, src, tgt, apiConfig);

  if (src !== 'auto' && src === tgt) {
    uniqueTexts.forEach((orig) => {
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = orig;
      }
    });
    return { translations: results, detectedLangCode: src, engine: 'libretranslate' };
  }

  try {
    const data = await postLibreTranslate(
      {
        q: uniqueTexts.map((t) => normalizeUpperForLibre(t, src)),
        source: src,
        target: tgt,
        format: 'text',
      },
      cfg,
      1
    );
    const outArr = Array.isArray(data.translatedText) ? data.translatedText : null;
    if (!outArr || outArr.length !== uniqueTexts.length) {
      throw new LibreTranslateError(502, 'INVALID_RESPONSE', 'Toplu çeviri yanıtı eşleşmedi.');
    }

    const detectedObj = data.detectedLanguage as { language?: string } | Array<{ language?: string }> | undefined;
    if (Array.isArray(detectedObj) && detectedObj[0]?.language) {
      detectedLangCode = String(detectedObj[0].language);
    } else if (detectedObj && !Array.isArray(detectedObj) && detectedObj.language) {
      detectedLangCode = String(detectedObj.language);
    }

    uniqueTexts.forEach((orig, uIdx) => {
      const tr = polishPreservingParagraphs(String(outArr[uIdx] ?? orig), tgt);
      cacheSet(`libre:${cfg.baseUrl}|${src}|${tgt}|0|${orig}`, {
        translatedText: tr,
        detectedLangCode,
        alternatives: [],
        engine: 'libretranslate',
      });
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = tr;
      }
    });
    return { translations: results, detectedLangCode, engine: 'libretranslate' };
  } catch (batchErr) {
    if (
      batchErr instanceof LibreTranslateError &&
      (batchErr.code === 'DOCKER_OFFLINE' ||
        batchErr.code === 'UNREACHABLE' ||
        batchErr.code === 'TIMEOUT' ||
        batchErr.code === 'UNSUPPORTED_PAIR' ||
        batchErr.code === 'AUTH_REQUIRED' ||
        batchErr.code === 'ENDPOINT_NOT_FOUND' ||
        batchErr.code === 'INVALID_URL')
    ) {
      throw batchErr;
    }

    // Batch desteklenmezse tek tek çevirerek devam et
    for (const orig of uniqueTexts) {
      const single = await translateTextWithLibre(orig, src, tgt, 0, apiConfig);
      if (detectedLangCode === 'auto' && single.detectedLangCode && single.detectedLangCode !== 'auto') {
        detectedLangCode = single.detectedLangCode;
      }
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = single.translatedText || orig;
      }
    }
    return { translations: results, detectedLangCode, engine: 'libretranslate' };
  }
}
