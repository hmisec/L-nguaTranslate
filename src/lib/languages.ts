import { buildBubbleCleanMask, type CleanedBubbleMask } from './bubble-engine';

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
}

export type TranslationStyle = 'dogal' | 'resmi' | 'gunluk' | 'akademik' | 'teknik';

export type SectionId =
  | 'anasayfa'
  | 'metin'
  | 'gorsel'
  | 'toplu-gorsel'
  | 'ekran'
  | 'sayfa'
  | 'pdf'
  | 'sozluk'
  | 'gecmis'
  | 'favoriler'
  | 'ayarlar';

export interface HistoryItem {
  id: string;
  createdAt: string;
  type: 'text' | 'image' | 'batch_image' | 'screenshot' | 'webpage' | 'pdf';
  sourceText: string;
  translation: string;
  sourceLang: string;
  detectedLangName: string;
  targetLang: string;
  style: TranslationStyle;
  favorite: boolean;
}

export interface ImageBlock {
  original: string;
  translated: string;
  box: [number, number, number, number];
  bgColor?: string;
  textColor?: string;
  isBubble?: boolean;
  /** Metin boyutu çarpanı (0.5 – 1.8) */
  fontScale?: number;
  /** Balon temizleme iç/dış ayarı (-2 .. +8 px) */
  maskPadding?: number;
  /** Zorla dikdörtgen arka plan kullan (otomatik şekil maskeleme yerine) */
  forceRect?: boolean;
  /** Kullanıcı özel arka plan seçimi ('auto' | '#ffffff' | '#111827') */
  bgOverride?: 'auto' | '#ffffff' | '#111827';
}

export interface RuntimeApiConfig {
  preferredEngine?: string;
  providerOrder?: string[];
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
  allowCloudFallback?: boolean;
  novelMode?: boolean;
  aiTone?: AiTone;
  contextCorrection?: boolean;
  customGlossaryPrompt?: string;
}

export type AiTone =
  | 'cizgi-roman-konusma'
  | 'edebi-roman'
  | 'gergin-aksiyon'
  | 'romantik-duygusal'
  | 'mizahi-samimi'
  | 'dogal-diyalog';

export const AI_TONE_OPTIONS: Array<{ id: AiTone; label: string; hint: string }> = [
  { id: 'cizgi-roman-konusma', label: 'Çizgi Roman Konuşma Dili', hint: 'Canlı, kısa ve balon uyumlu' },
  { id: 'edebi-roman', label: 'Edebi Roman', hint: 'Zengin, akıcı ve edebi üslup' },
  { id: 'gergin-aksiyon', label: 'Gergin / Aksiyon', hint: 'Kısa, tempolu ve vurucu' },
  { id: 'romantik-duygusal', label: 'Romantik / Duygusal', hint: 'Sıcak ve ince anlatım' },
  { id: 'mizahi-samimi', label: 'Mizahi / Samimi', hint: 'Esprili ve günlük konuşma' },
  { id: 'dogal-diyalog', label: 'Doğal Diyalog', hint: 'Sade ve modern Türkçe' },
];

export interface DynamicLibreLanguage {
  code: string;
  name: string;
  nameTr: string;
  targets: string[];
}

export const DEFAULT_LOCAL_LIBRE_URL = 'http://127.0.0.1:5000';
export const API_CONFIG_STORAGE_KEY = 'lingua_ai_api_config_v1';

export function loadApiConfig(): RuntimeApiConfig {
  try {
    const raw = localStorage.getItem(API_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RuntimeApiConfig;
      return {
        preferredEngine: parsed.preferredEngine || 'libretranslate',
        libreUrl: parsed.libreUrl || DEFAULT_LOCAL_LIBRE_URL,
        allowCloudFallback: typeof parsed.allowCloudFallback === 'boolean' ? parsed.allowCloudFallback : false,
        novelMode: typeof parsed.novelMode === 'boolean' ? parsed.novelMode : true,
        aiTone: parsed.aiTone || 'cizgi-roman-konusma',
        contextCorrection: typeof parsed.contextCorrection === 'boolean' ? parsed.contextCorrection : false,
        customGlossaryPrompt: parsed.customGlossaryPrompt || '',
        ...parsed,
      };
    }
  } catch {
    // ignore
  }
  return {
    preferredEngine: 'libretranslate',
    libreUrl: DEFAULT_LOCAL_LIBRE_URL,
    allowCloudFallback: false,
    novelMode: true,
    aiTone: 'cizgi-roman-konusma',
    contextCorrection: false,
    customGlossaryPrompt: '',
  };
}

export function saveApiConfig(cfg: RuntimeApiConfig): void {
  try {
    localStorage.setItem(API_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function getApiConfigHeaders(): Record<string, string> {
  const cfg = loadApiConfig();
  const hasAny = Object.entries(cfg).some(([k, v]) => {
    if (k === 'allowCloudFallback') return typeof v === 'boolean';
    return Array.isArray(v) ? v.length > 0 : Boolean(v);
  });
  if (!hasAny) return {};
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(cfg));
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return { 'x-lingua-config': btoa(bin) };
  } catch {
    return {};
  }
}

export function getEngineLabel(engine?: string): string {
  const key = String(engine || 'libretranslate').toLowerCase();
  if (key.includes('libretranslate')) return 'LibreTranslate (Yerel)';
  if (key.startsWith('deepl')) return 'DeepL API';
  if (key.startsWith('openai')) return 'OpenAI';
  if (key.startsWith('gemini')) return 'Google Gemini';
  if (key.startsWith('azure')) return 'Azure Translator';
  if (key.startsWith('google_cloud')) return 'Google Cloud';
  if (key.startsWith('google_translate') || key.startsWith('google_free')) return 'Google Translate';
  if (key.startsWith('lingva')) return 'Lingva';
  if (key.startsWith('mymemory')) return 'MyMemory';
  if (key === 'cache') return 'Önbellek (LibreTranslate)';
  return engine || 'LibreTranslate (Yerel)';
}

export const OCR_LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'eng', name: 'İngilizce (ENG)' },
  { code: 'eng+tur', name: 'İngilizce + Türkçe' },
  { code: 'tur', name: 'Türkçe (TUR)' },
  { code: 'jpn', name: 'Japonca / Manga (JPN)' },
  { code: 'kor', name: 'Korece / Webtoon (KOR)' },
  { code: 'chi_sim', name: 'Çince Basitleştirilmiş (CHI)' },
  { code: 'deu', name: 'Almanca (DEU)' },
  { code: 'fra', name: 'Fransızca (FRA)' },
  { code: 'spa', name: 'İspanyolca (SPA)' },
  { code: 'ita', name: 'İtalyanca (ITA)' },
  { code: 'rus', name: 'Rusça (RUS)' },
  { code: 'ara', name: 'Arapça (ARA)' },
];

export interface AppSettings {
  theme: 'dark' | 'light';
  targetLang: string;
  style: TranslationStyle;
  saveHistory: boolean;
  showFloatingButton: boolean;
  confirmBeforeUpload: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  targetLang: 'tr',
  style: 'dogal',
  saveHistory: true,
  showFloatingButton: true,
  confirmBeforeUpload: false,
};

export const STYLE_OPTIONS: Array<{ id: TranslationStyle; label: string; hint: string }> = [
  { id: 'dogal', label: 'Doğal', hint: 'Akıcı ve gündelik' },
  { id: 'resmi', label: 'Resmi', hint: 'Kurumsal ve kibar' },
  { id: 'gunluk', label: 'Günlük', hint: 'Samimi konuşma dili' },
  { id: 'akademik', label: 'Akademik', hint: 'Bilimsel terminoloji' },
  { id: 'teknik', label: 'Teknik', hint: 'Yazılım ve mühendislik' },
];

export const LANGUAGES: LanguageOption[] = [
  { code: 'auto', name: 'Otomatik Algıla', native: 'Auto' },
  { code: 'tr', name: 'Türkçe', native: 'Türkçe' },
  { code: 'en', name: 'İngilizce', native: 'English' },
  { code: 'de', name: 'Almanca', native: 'Deutsch' },
  { code: 'fr', name: 'Fransızca', native: 'Français' },
  { code: 'es', name: 'İspanyolca', native: 'Español' },
  { code: 'it', name: 'İtalyanca', native: 'Italiano' },
  { code: 'pt', name: 'Portekizce', native: 'Português' },
  { code: 'ru', name: 'Rusça', native: 'Русский' },
  { code: 'ar', name: 'Arapça', native: 'العربية' },
  { code: 'zh', name: 'Çince (Basitleştirilmiş)', native: '简体中文' },
  { code: 'zh-TW', name: 'Çince (Geleneksel)', native: '繁體中文' },
  { code: 'ja', name: 'Japonca', native: '日本語' },
  { code: 'ko', name: 'Korece', native: '한국어' },
  { code: 'nl', name: 'Hollandaca', native: 'Nederlands' },
  { code: 'pl', name: 'Lehçe', native: 'Polski' },
  { code: 'sv', name: 'İsveççe', native: 'Svenska' },
  { code: 'no', name: 'Norveççe', native: 'Norsk' },
  { code: 'da', name: 'Danca', native: 'Dansk' },
  { code: 'fi', name: 'Fince', native: 'Suomi' },
  { code: 'el', name: 'Yunanca', native: 'Ελληνικά' },
  { code: 'cs', name: 'Çekçe', native: 'Čeština' },
  { code: 'sk', name: 'Slovakça', native: 'Slovenčina' },
  { code: 'hu', name: 'Macarca', native: 'Magyar' },
  { code: 'ro', name: 'Romence', native: 'Română' },
  { code: 'bg', name: 'Bulgarca', native: 'Български' },
  { code: 'uk', name: 'Ukraynaca', native: 'Українська' },
  { code: 'hr', name: 'Hırvatça', native: 'Hrvatski' },
  { code: 'sr', name: 'Sırpça', native: 'Српски' },
  { code: 'sl', name: 'Slovence', native: 'Slovenščina' },
  { code: 'he', name: 'İbranice', native: 'עברית' },
  { code: 'fa', name: 'Farsça', native: 'فارسی' },
  { code: 'hi', name: 'Hintçe', native: 'हिन्दी' },
  { code: 'bn', name: 'Bengalce', native: 'বাংলা' },
  { code: 'ur', name: 'Urduca', native: 'اردو' },
  { code: 'th', name: 'Tayca', native: 'ไทย' },
  { code: 'vi', name: 'Vietnamca', native: 'Tiếng Việt' },
  { code: 'id', name: 'Endonezce', native: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Malayca', native: 'Bahasa Melayu' },
  { code: 'tl', name: 'Tagalogca', native: 'Tagalog' },
  { code: 'az', name: 'Azerbaycanca', native: 'Azərbaycan' },
  { code: 'kk', name: 'Kazakça', native: 'Қазақша' },
  { code: 'uz', name: 'Özbekçe', native: 'Oʻzbekcha' },
  { code: 'tk', name: 'Türkmence', native: 'Türkmençe' },
  { code: 'ka', name: 'Gürcüce', native: 'ქართული' },
  { code: 'hy', name: 'Ermenice', native: 'Հայերեն' },
  { code: 'ku', name: 'Kürtçe', native: 'Kurdî' },
  { code: 'ca', name: 'Katalanca', native: 'Català' },
  { code: 'et', name: 'Estonca', native: 'Eesti' },
  { code: 'lv', name: 'Letonca', native: 'Latviešu' },
  { code: 'lt', name: 'Litvanca', native: 'Lietuvių' },
  { code: 'is', name: 'İzlandaca', native: 'Íslenska' },
  { code: 'ga', name: 'İrlandaca', native: 'Gaeilge' },
  { code: 'sw', name: 'Svahili', native: 'Kiswahili' },
  { code: 'af', name: 'Afrikaanca', native: 'Afrikaans' },
  { code: 'la', name: 'Latince', native: 'Latina' },
];

export const SAMPLE_IMAGES = [
  {
    id: 'cafe-menu',
    title: 'Kafe Menüsü (İngilizce)',
    subtitle: 'Tebeşir tahtası fotoğrafı',
    src: '/src/assets/images/sample_cafe_menu_1797783173130.jpg',
  },
  {
    id: 'museum-sign',
    title: 'Müze Yönlendirme Tabelası',
    subtitle: 'Almanca ve İngilizce levha',
    src: '/src/assets/images/sample_street_sign_1797783172393.jpg',
  },
  {
    id: 'forum-poster',
    title: 'Tasarım Forumu Afişi',
    subtitle: 'Sergi posteri',
    src: '/src/assets/images/sample_conference_poster_1797783174483.jpg',
  },
];

export function getLanguageName(code: string): string {
  const found = LANGUAGES.find((l) => l.code === code);
  return found ? found.name : code.toUpperCase();
}

export function speakText(text: string, langCode = 'tr'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = langCode === 'auto' ? 'tr-TR' : langCode;
  utter.rate = 0.96;
  window.speechSynthesis.speak(utter);
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function parseHexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  allowBreakWord: boolean
): string[] | null {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!allowBreakWord && ctx.measureText(word).width > maxWidth + 0.5) {
      return null;
    }
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth + 0.5) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth + 0.5) {
        let part = '';
        for (const ch of word) {
          if (ctx.measureText(part + ch).width > maxWidth && part) {
            lines.push(part);
            part = ch;
          } else {
            part += ch;
          }
        }
        current = part;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Balon içinde satırların dengeli görünmesini sağlar (son satırda tek kısa kelime kalmasını önler).
 */
function balanceWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  baseLines: string[]
): string[] {
  if (baseLines.length < 2) return baseLines;
  const targetCount = baseLines.length;
  let lo = maxWidth * 0.62;
  let hi = maxWidth;
  let best = baseLines;
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2;
    const candidate = wrapCanvasLines(ctx, text, mid, false);
    if (candidate && candidate.length <= targetCount) {
      best = candidate;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

function lineHeightForWebFont(size: number): number {
  if (size < 10) return 1.12;
  if (size < 13) return 1.16;
  if (size < 18) return 1.2;
  if (size < 28) return 1.18;
  return 1.14;
}

function applyMaskPixelsToCanvas(
  imgData: ImageData,
  mask: CleanedBubbleMask,
  origW: number,
  origH: number
): void {
  const [br, bg, bb] = parseHexRgb(mask.bgColor);
  const data = imgData.data;
  const { roiX, roiY, roiW, roiH, alphaMask } = mask;

  for (let ly = 0; ly < roiH; ly++) {
    const py = roiY + ly;
    if (py < 0 || py >= origH) continue;
    for (let lx = 0; lx < roiW; lx++) {
      const a = alphaMask[ly * roiW + lx];
      if (a <= 4) continue;
      const px = roiX + lx;
      if (px < 0 || px >= origW) continue;
      const p = (py * origW + px) * 4;
      const t = a >= 245 ? 1 : a / 255;
      if (t >= 1) {
        data[p] = br;
        data[p + 1] = bg;
        data[p + 2] = bb;
        data[p + 3] = 255;
      } else {
        data[p] = Math.round(data[p] * (1 - t) + br * t);
        data[p + 1] = Math.round(data[p + 1] * (1 - t) + bg * t);
        data[p + 2] = Math.round(data[p + 2] * (1 - t) + bb * t);
        data[p + 3] = 255;
      }
    }
  }
}

export function drawTranslatedOverlay(
  img: HTMLImageElement,
  blocks: ImageBlock[],
  canvas: HTMLCanvasElement
): void {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.drawImage(img, 0, 0, w, h);
  if (!blocks || blocks.length === 0) return;

  // Orijinal piksel verisini tek seferde oku (balon temizleme maskeleri hep temiz kaynak üzerinde hesaplanır)
  const srcImgData = ctx.getImageData(0, 0, w, h);
  const srcCopy = new Uint8ClampedArray(srcImgData.data);
  const outImgData = ctx.createImageData(w, h);
  outImgData.data.set(srcCopy);

  interface PreparedBlock {
    block: ImageBlock;
    mask: CleanedBubbleMask;
    isBubble: boolean;
    bgColor: string;
    textColor: string;
    tx: number;
    ty: number;
    tw: number;
    th: number;
    innerW: number;
    text: string;
    bestSize: number;
    bestLines: string[];
  }

  const fontFamily = '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const prepared: PreparedBlock[] = [];

  blocks.forEach((b) => {
    if (!b || !Array.isArray(b.box) || b.box.length !== 4) return;
    const overrideBg =
      b.bgOverride === '#ffffff' || b.bgOverride === '#111827' ? b.bgOverride : undefined;
    const overrideTxt =
      overrideBg === '#ffffff'
        ? '#111827'
        : overrideBg === '#111827'
          ? '#f8fafc'
          : undefined;

    const mask = buildBubbleCleanMask(srcCopy, w, h, b.box, {
      hintBubble: Boolean(b.isBubble),
      maskPadding: b.maskPadding ?? 0,
      forceRect: Boolean(b.forceRect),
      overrideBgColor: overrideBg,
      overrideTextColor: overrideTxt,
    });

    const isBubble = Boolean(mask.isBubble || b.isBubble);
    const bgColor = mask.bgColor || b.bgColor || '#ffffff';
    const textColor = mask.textColor || b.textColor || '#111827';
    const textBox = mask.textBox;

    const tx = Math.max(0, (textBox[1] / 1000) * w);
    const ty = Math.max(0, (textBox[0] / 1000) * h);
    const tw = Math.min(w - tx, Math.max(24, ((textBox[3] - textBox[1]) / 1000) * w));
    const th = Math.min(h - ty, Math.max(18, ((textBox[2] - textBox[0]) / 1000) * h));

    const padX = isBubble ? Math.max(3, tw * 0.025) : Math.max(3, tw * 0.03);
    const padY = isBubble ? Math.max(3, th * 0.035) : Math.max(2, th * 0.03);
    const innerW = Math.max(18, tw - padX * 2);
    const innerH = Math.max(16, th - padY * 2);

    const text = String(b.translated || b.original || '').trim();
    const scaleFactor = clampNum(b.fontScale ?? 1, 0.5, 1.8);
    const baseMaxFont = Math.min(46, Math.max(11, Math.round(h * 0.068), Math.floor(th * 0.44)));
    const maxFont = Math.max(8, baseMaxFont);
    const minFont = 7;

    let bestSize: number | null = null;
    let bestLines: string[] | null = null;
    let lo = minFont;
    let hi = maxFont;

    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      ctx.font = `600 ${mid.toFixed(2)}px ${fontFamily}`;
      const lines = wrapCanvasLines(ctx, text, innerW, false);
      const lineH = mid * lineHeightForWebFont(mid);
      if (lines && lines.length * lineH <= innerH) {
        bestSize = mid;
        bestLines = lines;
        lo = mid;
      } else {
        hi = mid;
      }
      if (hi - lo < 0.3) break;
    }

    if (!bestLines || bestSize === null) {
      bestSize = minFont;
      ctx.font = `600 ${bestSize}px ${fontFamily}`;
      bestLines = wrapCanvasLines(ctx, text, innerW, true) || [text];
    } else {
      const scaled = clampNum(bestSize * scaleFactor, minFont, Math.min(60, maxFont * 1.45));
      ctx.font = `600 ${scaled.toFixed(2)}px ${fontFamily}`;
      const scaledLines = wrapCanvasLines(ctx, text, innerW, false);
      const scaledLineH = scaled * lineHeightForWebFont(scaled);
      if (scaledLines && scaledLines.length * scaledLineH <= innerH * 1.15) {
        bestSize = scaled;
        bestLines = scaledLines;
      }
      bestLines = balanceWrappedLines(ctx, text, innerW, bestLines);
    }

    prepared.push({
      block: b,
      mask,
      isBubble,
      bgColor,
      textColor,
      tx,
      ty,
      tw,
      th,
      innerW,
      text,
      bestSize,
      bestLines,
    });
  });

  // Komşu konuşma balonlarında tek kısa kelimelik balonların aşırı dev çıkmasını engelle
  const bubbleSizes = prepared
    .filter((p) => p.isBubble && (p.block.fontScale ?? 1) === 1)
    .map((p) => p.bestSize)
    .sort((a, b) => a - b);
  if (bubbleSizes.length >= 2) {
    const median = bubbleSizes[Math.floor(bubbleSizes.length / 2)];
    const cap = Math.max(18, median * 1.38);
    prepared.forEach((p) => {
      if (p.isBubble && (p.block.fontScale ?? 1) === 1 && p.bestSize > cap) {
        p.bestSize = cap;
        ctx.font = `600 ${cap.toFixed(2)}px ${fontFamily}`;
        const rewrapped = wrapCanvasLines(ctx, p.text, p.innerW, false) || p.bestLines;
        p.bestLines = balanceWrappedLines(ctx, p.text, p.innerW, rewrapped);
      }
    });
  }

  // 1. Geçiş: Balon içi piksel maskelerini uygula (orijinal harflerin TAMAMINI temizler!)
  prepared.forEach((p) => {
    if (p.isBubble && !p.block.forceRect) {
      applyMaskPixelsToCanvas(outImgData, p.mask, w, h);
    }
  });
  ctx.putImageData(outImgData, 0, 0);

  // 2. Geçiş: Balon olmayan / zorla dikdörtgen kutuları çiz + tüm çeviri metinlerini ortalayarak yerleştir
  prepared.forEach((p) => {
    ctx.save();
    if (!p.isBubble || p.block.forceRect) {
      const cx = Math.max(0, (p.mask.coverBox[1] / 1000) * w);
      const cy = Math.max(0, (p.mask.coverBox[0] / 1000) * h);
      const cw = Math.min(w - cx, Math.max(24, ((p.mask.coverBox[3] - p.mask.coverBox[1]) / 1000) * w));
      const ch = Math.min(h - cy, Math.max(18, ((p.mask.coverBox[2] - p.mask.coverBox[0]) / 1000) * h));
      ctx.fillStyle = p.bgColor;
      ctx.globalAlpha = 0.96;
      const r = Math.min(10, ch / 3.5);
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, ch, r);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = p.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${p.bestSize.toFixed(2)}px ${fontFamily}`;
    const lineH = p.bestSize * lineHeightForWebFont(p.bestSize);
    const startY = p.ty + p.th / 2 - ((p.bestLines.length - 1) * lineH) / 2;

    p.bestLines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      let centerX = p.tx + p.tw / 2;
      let maxRowW = p.innerW;
      if (p.isBubble && !p.block.forceRect) {
        const span = p.mask.getRowSpanAt(ly);
        if (span) {
          centerX = (span.left + span.right) / 2;
          maxRowW = Math.max(p.innerW * 0.75, span.right - span.left);
        }
      }
      ctx.fillText(line, centerX, ly, maxRowW);
    });
    ctx.restore();
  });
}

export async function urlToDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Örnek görsel yüklenemedi.');
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.readAsDataURL(blob);
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`${file.name} okunamadı.`));
    reader.readAsDataURL(file);
  });
}

export async function renderTranslatedImageToBlob(
  originalDataUrl: string,
  blocks: ImageBlock[],
  format: 'png' | 'jpeg' | 'webp' = 'png',
  quality = 0.94
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const img = new Image();
  img.src = originalDataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
  });

  const canvas = document.createElement('canvas');
  drawTranslatedOverlay(img, blocks, canvas);
  const mime =
    format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const dataUrl = canvas.toDataURL(mime, quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Görsel dosyası oluşturulamadı.'))),
      mime,
      quality
    );
  });
  return {
    blob,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
  };
}

