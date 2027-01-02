import { GoogleGenAI } from '@google/genai';

export interface RuntimeApiConfig {
  deeplKeys?: string[];
  openaiKey?: string;
  openaiBaseUrl?: string;
  openaiModel?: string;
  geminiKeys?: string[];
  azureKey?: string;
  azureRegion?: string;
  googleCloudKey?: string;
  mymemoryKeys?: string[];
  libreUrl?: string;
  libreKey?: string;
  lingvaUrl?: string;
  preferredEngine?: string;
  providerOrder?: string[];
  allowCloudFallback?: boolean;
  novelMode?: boolean;
  aiTone?: string;
  contextCorrection?: boolean;
  customGlossaryPrompt?: string;
}

export const AI_TONE_INSTRUCTIONS: Record<string, { label: string; prompt: string }> = {
  'cizgi-roman-konusma': {
    label: 'Çizgi Roman Konuşma Dili',
    prompt:
      'Çizgi roman ve görsel roman diyaloglarına uygun, kısa, akıcı, canlı ve doğal günlük konuşma dili kullan. Balon içinde rahat okunan doğal cümleler kur; kelimesi kelimesine robotik çeviri yapma.',
  },
  'edebi-roman': {
    label: 'Edebi Roman',
    prompt:
      'Profesyonel edebi roman çevirmeni gibi yaz. Zengin ama doğal bir Türkçe, doğru devrik/kurallı cümle ritmi, deyimlerin kültürel karşılıkları ve kusursuz noktalama kullan.',
  },
  'gergin-aksiyon': {
    label: 'Gergin / Aksiyon',
    prompt:
      'Aciliyet, gerilim ve korku/heyecan hissini koruyan kısa, vurucu, nefes nefese doğal replikler yaz. Gereksiz uzatmalardan kaçın.',
  },
  'romantik-duygusal': {
    label: 'Romantik / Duygusal',
    prompt:
      'Sıcak, duygusal derinliği olan, yapay durmayan akıcı ve samimi replikler oluştur.',
  },
  'mizahi-samimi': {
    label: 'Mizahi / Samimi',
    prompt:
      'Esprili, doğal ve günlük konuşmaya yakın; şakaların ve iğnelemelerin ruhunu hedef dile uyarlayan samimi bir üslup kullan.',
  },
  'dogal-diyalog': {
    label: 'Doğal Diyalog',
    prompt:
      'Sade, modern ve gerçek insanların konuşacağı gibi akıcı diyalog dili kullan. Kalıp çeviri kokusunu tamamen temizle.',
  },
};

export function buildNovelStylePrompt(
  style = 'dogal',
  apiConfig?: RuntimeApiConfig
): string {
  const toneKey = String(apiConfig?.aiTone || (apiConfig?.novelMode ? 'cizgi-roman-konusma' : '')).trim();
  const tone = AI_TONE_INSTRUCTIONS[toneKey];
  const parts: string[] = [];
  if (apiConfig?.novelMode) {
    parts.push('Roman ve çizgi roman diyalog modu AÇIK: deyimleri, duygu tonunu ve konuşmacı doğallığını koru.');
  }
  if (tone) {
    parts.push(`Ton (${tone.label}): ${tone.prompt}`);
  } else if (style) {
    parts.push(`Üslup: ${style}.`);
  }
  const glossary = String(apiConfig?.customGlossaryPrompt || '').trim().slice(0, 600);
  if (glossary) {
    parts.push(`Özel karakter/terim/üslup notu: ${glossary}`);
  }
  return parts.join('\n');
}

export class ProviderApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const LANG_NAMES_TR: Record<string, string> = {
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

export function getLangNameTr(code: string): string {
  const norm = String(code || 'auto').trim();
  return LANG_NAMES_TR[norm] || LANG_NAMES_TR[norm.toLowerCase()] || norm.toUpperCase();
}

export function normalizeLangCode(code: string): string {
  const c = String(code || 'auto').trim();
  if (!c || c === 'auto') return 'auto';
  if (c === 'zh-TW' || c === 'zh-Hant') return 'zt';
  if (c === 'zh-CN' || c === 'zh-Hans') return 'zh';
  return c.split('-')[0].toLowerCase();
}

export function parseKeyList(raw: string | string[] | undefined): string[] {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\r\n,;]+/);
  const seen = new Set<string>();
  return arr
    .map((s) => String(s || '').trim())
    .filter((s) => {
      if (!s || seen.has(s)) return false;
      seen.add(s);
      return true;
    });
}

export function normalizeAllCapsForTranslation(text: string): string {
  const s = String(text || '').trim();
  const letters = s.match(/[A-Za-zÇĞİÖŞÜçğıöşü\u00C0-\u024F\u0400-\u04FF]/g);
  if (!letters || letters.length < 4) return s;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  if (upperCount / letters.length < 0.85) return s;
  const isTr = /[ÇĞİÖŞÜ]/.test(s);
  const lower = isTr ? s.toLocaleLowerCase('tr-TR') : s.toLowerCase();
  const up = (ch: string) => (isTr ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());
  return lower.replace(
    /(^|[.!?]\s+|\n)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
    (_, pre: string, ch: string) => pre + up(ch)
  );
}

export function polishTranslatedText(text: string, targetLang: string): string {
  const isTr = String(targetLang || '').toLowerCase().startsWith('tr');
  const up = (ch: string) => (isTr ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const s = line
        .replace(/[ \t\f\v]+/g, ' ')
        .replace(/\s+([.,!?;:…])/g, '$1')
        .replace(/\.{3,}/g, '…')
        .replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, '$1 $2')
        .trim();
      if (!s) return '';
      return s.replace(
        /(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
        (_, pre: string, ch: string) => pre + up(ch)
      );
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const MAX_TEXT_CACHE = 1500;
const textCache = new Map<string, { translatedText: string; detectedLangCode: string; alternatives: string[]; engine?: string }>();

export function cacheGet(key: string) {
  const val = textCache.get(key);
  if (!val) return null;
  textCache.delete(key);
  textCache.set(key, val);
  return val;
}

export function cacheSet(
  key: string,
  value: { translatedText: string; detectedLangCode: string; alternatives: string[]; engine?: string }
) {
  if (textCache.size >= MAX_TEXT_CACHE) {
    const oldest = textCache.keys().next().value;
    if (oldest) textCache.delete(oldest);
  }
  textCache.set(key, value);
}

export const providerCooldowns = new Map<string, { until: number; reason: string }>();

export function isSlotCoolingDown(slotId: string): boolean {
  const rec = providerCooldowns.get(slotId);
  if (!rec) return false;
  if (Date.now() >= rec.until) {
    providerCooldowns.delete(slotId);
    return false;
  }
  return true;
}

export function markSlotCooldown(slotId: string, err: unknown): void {
  const status = Number((err as { status?: number })?.status || 0);
  const msg = String((err as Error)?.message || err || '');
  let durationMs = 45 * 1000;
  let reason = 'Geçici hata';
  if (status === 456 || /456|quota/i.test(msg)) {
    durationMs = 6 * 60 * 60 * 1000;
    reason = 'Aylık kota doldu (456)';
  } else if (status === 401 || status === 403 || /401|403|api key|unauthorized/i.test(msg)) {
    durationMs = 30 * 60 * 1000;
    reason = 'Anahtar hatası (401/403)';
  } else if (status === 429 || /429|resource_exhausted|rate/i.test(msg)) {
    durationMs = /day|daily/i.test(msg) ? 20 * 60 * 1000 : 90 * 1000;
    reason = 'Kota/hız sınırı (429)';
  }
  providerCooldowns.set(slotId, { until: Date.now() + durationMs, reason });
}

const TIMEOUT_MS = 22000;

// --- 1. DeepL ---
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

export async function deeplTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  apiKey: string,
  style = 'dogal'
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const targetCode = mapDeepLLang(targetLang, true) || 'TR';
  if (!DEEPL_SUPPORTED_TARGETS.has(targetCode)) {
    throw new ProviderApiError(400, `DeepL hedef dili desteklemiyor: ${targetLang}`);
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
  if (style === 'resmi') payload.formality = 'prefer_more';
  else if (style === 'gunluk') payload.formality = 'prefer_less';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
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
      throw new ProviderApiError(res.status, `DeepL hatası (${res.status}): ${raw.slice(0, 180)}`);
    }
    const data = JSON.parse(raw) as {
      translations?: Array<{ text?: string; detected_source_language?: string }>;
    };
    const arr = Array.isArray(data.translations) ? data.translations : [];
    return {
      translations: items.map((orig, idx) => polishTranslatedText(String(arr[idx]?.text ?? orig), targetLang)),
      detectedLangCode: String(arr[0]?.detected_source_language || sourceLang || 'auto').toLowerCase(),
    };
  } finally {
    clearTimeout(timer);
  }
}

// --- 2. OpenAI / OpenAI-Compatible (GPT-4o-mini / Groq / OpenRouter) ---
export async function openaiTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  style: string,
  apiKey: string,
  baseUrl = 'https://api.openai.com/v1',
  model = 'gpt-4o-mini'
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== 'auto' ? getLangNameTr(sourceLang) : 'otomatik algılanan dil';
  const cleanBase = baseUrl.replace(/\/+$/, '');

  const prompt = `Aşağıdaki JSON dizisindeki her metni ${srcLabel} dilinden ${tgtLabel} diline çevir (üslup: ${style || 'doğal'}).
Çizgi roman, tabela, menü ve diyalog ifadelerini bağlamına ve deyimlerine uygun, akıcı şekilde çevir; açıklama ekleme.
Yalnızca şu JSON formatında yanıt ver:
{"detectedLangCode":"en","translations":["çeviri 1"]}

Girdi (${items.length} öğe):
${JSON.stringify(items.map(normalizeAllCapsForTranslation))}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Profesyonel çevirmensin. Yalnızca geçerli JSON döndür.' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `OpenAI/LLM hatası (${res.status}): ${raw.slice(0, 180)}`);
    }
    const json = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> };
    const content = String(json.choices?.[0]?.message?.content || '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(content) as { detectedLangCode?: string; translations?: string[] };
    if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
      throw new Error('OpenAI toplu çeviri dizi uzunluğu eşleşmedi.');
    }
    return {
      detectedLangCode: String(parsed.detectedLangCode || sourceLang || 'auto').toLowerCase(),
      translations: parsed.translations.map((t) => polishTranslatedText(String(t || ''), targetLang)),
    };
  } finally {
    clearTimeout(timer);
  }
}

// --- 3. Google Gemini (Text + Vision OCR + Novel Context Refinement) ---
const GEMINI_TEXT_MODEL = 'gemini-helium';
const GEMINI_FALLBACK_MODEL = 'gemini-helium';

export async function geminiTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  style: string,
  apiKey: string,
  apiConfig?: RuntimeApiConfig
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== 'auto' ? getLangNameTr(sourceLang) : 'otomatik algılanan dil';
  const novelGuide = buildNovelStylePrompt(style, apiConfig);
  const prompt = `Aşağıdaki JSON dizisindeki tüm replikleri/paragrafları bir SAHNE BÜTÜNÜ olarak değerlendirerek ${srcLabel} dilinden ${tgtLabel} diline çevir.
${novelGuide}
Konuşmacılar arası tutarlılığı, özel isimlerin doğru büyük harf kullanımını ve doğal Türkçe karakterleri (ç, ğ, ı, İ, ö, ş, ü) koru.
Yalnızca geçerli JSON döndür:
{"detectedLangCode":"en","translations":["çeviri 1"]}

Girdi (dizi uzunluğu: ${items.length}):
${JSON.stringify(items.map(normalizeAllCapsForTranslation))}`;

  const schema = {
    type: 'object',
    properties: {
      detectedLangCode: { type: 'string' },
      translations: { type: 'array', items: { type: 'string' } },
    },
    required: ['detectedLangCode', 'translations'],
  };

  const interaction = await client.interactions.create({
    model: GEMINI_TEXT_MODEL,
    system_instruction: 'Profesyonel roman, çizgi roman ve diyalog çevirmenisin. Yalnızca geçerli JSON döndür.',
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const clean = String(interaction.output_text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(clean) as { detectedLangCode?: string; translations?: string[] };
  if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
    throw new Error('Gemini toplu çeviri dizi uzunluğu eşleşmedi.');
  }
  return {
    detectedLangCode: String(parsed.detectedLangCode || sourceLang || 'auto').toLowerCase(),
    translations: parsed.translations.map((t) => polishTranslatedText(String(t || ''), targetLang)),
  };
}

export async function geminiRefineNovelBatch(
  originals: string[],
  draftTranslations: string[],
  targetLang: string,
  sourceLang: string,
  style: string,
  apiKey: string,
  apiConfig?: RuntimeApiConfig
): Promise<string[]> {
  if (originals.length === 0) return [];
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== 'auto' ? getLangNameTr(sourceLang) : 'İngilizce / kaynak dil';
  const novelGuide = buildNovelStylePrompt(style, apiConfig);

  const sceneRows = originals.map((orig, i) => ({
    index: i,
    ocrSource: normalizeAllCapsForTranslation(orig),
    draftTranslation: draftTranslations[i] || '',
  }));

  const prompt = `Sen ödüllü bir çizgi roman ve roman yerelleştirme editörüsün.
Aşağıdaki aynı sayfadan / sahneden alınan bloklar yerel OCR ile okunmuş ve taslak makine çevirisinden geçirilmiştir.

GÖREVİN:
1. Yerel OCR kaynaklı gürültü ve kenar artıklarını (ör. baştaki/sondaki anlamsız "Rd", "Ee id", "1", "ha \"", "T"->"I", yanlış okunmuş "hip"->"ship", "tay"->"sit" gibi bağlama uymayan bozuk kelimeleri) sahne bütünlüğünden faydalanarak sessizce ONAR.
2. Robotik/acemi taslak çeviriyi ${srcLabel} bağlamını koruyarak kusursuz, doğal, akıcı ${tgtLabel} diyaloglarına dönüştür.
3. Özel isimleri doğru büyük harfle yaz (ör. "victoria" -> "Victoria"). Türkçe karakterleri (ç, ğ, ı, İ, ö, ş, ü) doğru kullan.
4. Dizi uzunluğunu ve sırasını KESİNLİKLE değiştirme (tam olarak ${originals.length} öğe döndür). Açıklama veya not ekleme.

${novelGuide}

Sahne Blokları:
${JSON.stringify(sceneRows)}`;

  const schema = {
    type: 'object',
    properties: {
      refined: { type: 'array', items: { type: 'string' } },
    },
    required: ['refined'],
  };

  const interaction = await client.interactions.create({
    model: GEMINI_FALLBACK_MODEL,
    system_instruction:
      'Profesyonel roman/çizgi roman editörü ve OCR düzeltme uzmanısın. Yalnızca istenen JSON şemasıyla yanıt ver.',
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const clean = String(interaction.output_text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(clean) as { refined?: string[] };
  if (!Array.isArray(parsed.refined) || parsed.refined.length !== originals.length) {
    throw new Error('AI bağlam düzeltme dizi uzunluğu eşleşmedi.');
  }
  return parsed.refined.map((t, idx) =>
    polishTranslatedText(String(t || draftTranslations[idx] || originals[idx] || ''), targetLang)
  );
}

export interface VisionBlock {
  original: string;
  translated: string;
  box: [number, number, number, number];
  bgColor: string;
  textColor: string;
  isBubble: boolean;
}

export async function geminiVisionOcrTranslate(
  base64Data: string,
  mimeType: string,
  targetLang: string,
  style: string,
  apiKey: string,
  apiConfig?: RuntimeApiConfig
): Promise<{
  detectedLangCode: string;
  blocks: VisionBlock[];
  extractedText: string;
  translatedText: string;
}> {
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const tgtLabel = getLangNameTr(targetLang);
  const novelGuide = buildNovelStylePrompt(style, apiConfig);
  const prompt = `Bu bir çizgi roman, görsel roman (visual novel) veya fotoğraflı metin olabilir.
Görseldeki konuşma balonları, düşünce balonları, bağırma balonları, anlatım kutuları, tabelalar ve etiketleri tespit et; tüm sahneyi konuşmacılar arası bağlamı gözeterek ${tgtLabel} diline çevir.

${novelGuide}

Önemli kurallar:
1. Her konuşma/düşünce balonunun içindeki TÜM satırları (kenarlara yakın kısa kelimeler dahil) tek bir "original" bloğunda eksiksiz birleştir; aynı balonu iki ayrı kutuya bölme.
2. "box" koordinatları 0-1000 ölçeğinde [ymin, xmin, ymax, xmax] olarak balonun iç metin alanını ve kenardaki tüm harfleri eksiksiz kapsasın.
3. Köşe filigranlarını, site adreslerini (.com/.net, Patreon, SubscribeStar, Fanbox, Gumroad), yayıncı/çizer logolarını ve imza metinlerini ATLAMA (bunları blocks dizisine ekleme).
4. Büyük harfle yazılmış diyalogları doğal konuşma Türkçesi/hedef dili büyük-küçük harf kuralıyla çevir; özel isimleri doğru yaz.
5. Arka plan rengini (#hex), yazı rengini (#hex) ve konuşma/düşünce balonu olup olmadığını (isBubble) doğru belirt.

Yalnızca şu JSON formatında yanıt ver:
{
  "detectedLangCode": "en",
  "blocks": [
    {
      "original": "orijinal metin",
      "translated": "çevrilmiş metin",
      "box": [100, 120, 220, 480],
      "bgColor": "#ffffff",
      "textColor": "#111827",
      "isBubble": true
    }
  ]
}`;

  const schema = {
    type: 'object',
    properties: {
      detectedLangCode: { type: 'string' },
      blocks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            original: { type: 'string' },
            translated: { type: 'string' },
            box: { type: 'array', items: { type: 'number' } },
            bgColor: { type: 'string' },
            textColor: { type: 'string' },
            isBubble: { type: 'boolean' },
          },
          required: ['original', 'translated', 'box'],
        },
      },
    },
    required: ['detectedLangCode', 'blocks'],
  };

  const interaction = await client.interactions.create({
    model: GEMINI_TEXT_MODEL,
    system_instruction:
      'Profesyonel çizgi roman ve görsel roman yerelleştirme uzmanısın. Yalnızca istenen JSON şemasıyla yanıt ver.',
    input: [
      { type: 'image', data: base64Data, mime_type: mimeType },
      { type: 'text', text: prompt },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const clean = String(interaction.output_text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(clean) as {
    detectedLangCode?: string;
    blocks?: Array<{
      original?: string;
      translated?: string;
      box?: number[];
      bgColor?: string;
      textColor?: string;
      isBubble?: boolean;
    }>;
  };

  const blocks: VisionBlock[] = (Array.isArray(parsed.blocks) ? parsed.blocks : [])
    .filter((b) => Array.isArray(b.box) && b.box.length === 4 && (b.original || b.translated))
    .map((b) => ({
      original: String(b.original || '').trim(),
      translated: polishTranslatedText(String(b.translated || b.original || ''), targetLang),
      box: [
        Math.max(0, Math.min(1000, Math.round(Number(b.box![0])))),
        Math.max(0, Math.min(1000, Math.round(Number(b.box![1])))),
        Math.max(0, Math.min(1000, Math.round(Number(b.box![2])))),
        Math.max(0, Math.min(1000, Math.round(Number(b.box![3])))),
      ],
      bgColor: /^#[0-9a-fA-F]{6}$/.test(String(b.bgColor || '')) ? String(b.bgColor) : '#ffffff',
      textColor: /^#[0-9a-fA-F]{6}$/.test(String(b.textColor || '')) ? String(b.textColor) : '#111827',
      isBubble: Boolean(b.isBubble),
    }));

  return {
    detectedLangCode: String(parsed.detectedLangCode || 'auto').toLowerCase(),
    blocks,
    extractedText: blocks.map((b) => b.original).filter(Boolean).join('\n'),
    translatedText: blocks.map((b) => b.translated).filter(Boolean).join('\n'),
  };
}

// --- 4. Microsoft Azure Translator ---
export async function azureTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  apiKey: string,
  region = 'global'
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const tgt = targetLang === 'zt' || targetLang === 'zh-TW' ? 'zh-Hant' : targetLang === 'zh' ? 'zh-Hans' : normalizeLangCode(targetLang);
  const src = sourceLang && sourceLang !== 'auto' ? normalizeLangCode(sourceLang) : '';
  const url = new URL('https://api.cognitive.microsofttranslator.com/translate');
  url.searchParams.set('api-version', '3.0');
  url.searchParams.set('to', tgt);
  if (src) url.searchParams.set('from', src);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      'Ocp-Apim-Subscription-Key': apiKey,
      'Content-Type': 'application/json',
    };
    if (region && region !== 'global') {
      headers['Ocp-Apim-Subscription-Region'] = region;
    }
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify(items.map((t) => ({ Text: normalizeAllCapsForTranslation(t) }))),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `Azure Translator hatası (${res.status}): ${raw.slice(0, 180)}`);
    }
    const data = JSON.parse(raw) as Array<{
      detectedLanguage?: { language?: string };
      translations?: Array<{ text?: string }>;
    }>;
    const detectedLangCode = String(data[0]?.detectedLanguage?.language || sourceLang || 'auto').toLowerCase();
    const translations = items.map((orig, idx) =>
      polishTranslatedText(String(data[idx]?.translations?.[0]?.text ?? orig), targetLang)
    );
    return { translations, detectedLangCode };
  } finally {
    clearTimeout(timer);
  }
}

// --- 5. Google Cloud Translation API v2 ---
export async function googleCloudTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang: string,
  apiKey: string
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const tgt = targetLang === 'zt' ? 'zh-TW' : targetLang;
  const body: Record<string, unknown> = {
    q: items.map(normalizeAllCapsForTranslation),
    target: tgt,
    format: 'text',
  };
  if (sourceLang && sourceLang !== 'auto') {
    body.source = sourceLang;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `Google Cloud Translate hatası (${res.status}): ${raw.slice(0, 180)}`);
    }
    const json = JSON.parse(raw) as {
      data?: { translations?: Array<{ translatedText?: string; detectedSourceLanguage?: string }> };
    };
    const arr = json.data?.translations || [];
    const detectedLangCode = String(arr[0]?.detectedSourceLanguage || sourceLang || 'auto').toLowerCase();
    const translations = items.map((orig, idx) =>
      polishTranslatedText(String(arr[idx]?.translatedText ?? orig), targetLang)
    );
    return { translations, detectedLangCode };
  } finally {
    clearTimeout(timer);
  }
}

// --- 6. Google Translate Free (GTX Endpoint — Sıfır API Anahtarı) ---
function mapGoogleFreeLang(code: string): string {
  const c = String(code || 'auto').trim();
  if (!c || c === 'auto') return 'auto';
  if (c === 'zt' || c === 'zh-TW' || c === 'zh-Hant') return 'zh-TW';
  if (c === 'zh' || c === 'zh-CN' || c === 'zh-Hans') return 'zh-CN';
  return c.split('-')[0].toLowerCase();
}

export async function googleFreeTranslateOne(
  text: string,
  targetLang: string,
  sourceLang = 'auto'
): Promise<{ translatedText: string; detectedLangCode: string; alternatives: string[] }> {
  const sl = mapGoogleFreeLang(sourceLang);
  const tl = mapGoogleFreeLang(targetLang);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=at&q=${encodeURIComponent(normalizeAllCapsForTranslation(text))}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new ProviderApiError(res.status, `Google Translate GTX hatası (${res.status})`);
    }
    const data = (await res.json()) as unknown[];
    const segments = Array.isArray(data[0]) ? (data[0] as Array<[string, ...unknown[]]>) : [];
    const translated = segments.map((seg) => String(seg[0] || '')).join('');
    const detected = typeof data[2] === 'string' ? data[2].toLowerCase() : sl;
    const altList: string[] = [];
    if (Array.isArray(data[5])) {
      for (const entry of data[5] as unknown[]) {
        if (Array.isArray(entry) && Array.isArray(entry[2])) {
          for (const candidate of entry[2] as Array<[string, ...unknown[]]>) {
            if (candidate && candidate[0]) altList.push(String(candidate[0]));
          }
        }
      }
    }
    return {
      translatedText: polishTranslatedText(translated || text, targetLang),
      detectedLangCode: detected || 'auto',
      alternatives: Array.from(new Set(altList)).slice(0, 5),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function googleFreeTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang = 'auto'
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const results = new Array<string>(items.length).fill('');
  let detectedLangCode = sourceLang === 'auto' ? 'auto' : sourceLang;
  const concurrency = 4;
  let cursor = 0;

  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const orig = items[idx];
      if (!orig.trim()) {
        results[idx] = '';
        continue;
      }
      const res = await googleFreeTranslateOne(orig, targetLang, sourceLang);
      results[idx] = res.translatedText;
      if (detectedLangCode === 'auto' && res.detectedLangCode && res.detectedLangCode !== 'auto') {
        detectedLangCode = res.detectedLangCode;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return { translations: results, detectedLangCode };
}

// --- 7. Lingva Translate (Open-Source Google Translate Proxy) ---
export async function lingvaTranslateBatch(
  items: string[],
  targetLang: string,
  sourceLang = 'auto',
  baseUrl = 'https://lingva.ml'
): Promise<{ translations: string[]; detectedLangCode: string }> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const sl = mapGoogleFreeLang(sourceLang);
  const tl = mapGoogleFreeLang(targetLang);
  const results = new Array<string>(items.length).fill('');
  let detectedLangCode = sourceLang === 'auto' ? 'auto' : sourceLang;
  const concurrency = 3;
  let cursor = 0;

  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const orig = items[idx];
      if (!orig.trim()) {
        results[idx] = '';
        continue;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      try {
        const res = await fetch(
          `${cleanBase}/api/v1/${encodeURIComponent(sl)}/${encodeURIComponent(tl)}/${encodeURIComponent(normalizeAllCapsForTranslation(orig))}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new ProviderApiError(res.status, `Lingva hatası (${res.status})`);
        const data = (await res.json()) as { translation?: string; info?: { detectedSource?: string } };
        results[idx] = polishTranslatedText(String(data.translation || orig), targetLang);
        if (detectedLangCode === 'auto' && data.info?.detectedSource) {
          detectedLangCode = String(data.info.detectedSource).toLowerCase();
        }
      } finally {
        clearTimeout(timer);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return { translations: results, detectedLangCode };
}
