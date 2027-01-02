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
}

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

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => clampNum(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function createWebBubbleDetector(img: HTMLImageElement) {
  try {
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (nw < 24 || nh < 24) return null;

    const scale = Math.min(1, 420 / Math.max(nw, nh));
    const sw = Math.max(16, Math.round(nw * scale));
    const sh = Math.max(16, Math.round(nh * scale));
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    const pixelAt = (x: number, y: number): [number, number, number] => {
      const ix = clampNum(Math.round(x), 0, sw - 1);
      const iy = clampNum(Math.round(y), 0, sh - 1);
      const idx = (iy * sw + ix) * 4;
      return [data[idx], data[idx + 1], data[idx + 2]];
    };

    const dist = (a: [number, number, number], br: number, bg: number, bb: number) =>
      Math.abs(a[0] - br) + Math.abs(a[1] - bg) + Math.abs(a[2] - bb);

    return (rawBox: [number, number, number, number], hintBubble: boolean) => {
      const [rawY1, rawX1, rawY2, rawX2] = rawBox;
      const padOrig = 10;
      const coverFallback: [number, number, number, number] = [
        clampNum(rawY1 - padOrig, 0, 1000),
        clampNum(rawX1 - padOrig, 0, 1000),
        clampNum(rawY2 + padOrig, 0, 1000),
        clampNum(rawX2 + padOrig, 0, 1000),
      ];
      const x1 = clampNum(Math.floor((rawX1 / 1000) * sw), 0, sw - 1);
      const y1 = clampNum(Math.floor((rawY1 / 1000) * sh), 0, sh - 1);
      const x2 = clampNum(Math.ceil((rawX2 / 1000) * sw), x1 + 1, sw - 1);
      const y2 = clampNum(Math.ceil((rawY2 / 1000) * sh), y1 + 1, sh - 1);
      const bw = x2 - x1;
      const bh = y2 - y1;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;

      const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
      const sx = Math.max(1, Math.floor(bw / 20));
      const sy = Math.max(1, Math.floor(bh / 20));
      let total = 0;
      for (let y = y1; y <= y2; y += sy) {
        for (let x = x1; x <= x2; x += sx) {
          const [r, g, b] = pixelAt(x, y);
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
          const entry = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
          entry.count++;
          entry.r += r;
          entry.g += g;
          entry.b += b;
          buckets.set(key, entry);
          total++;
        }
      }
      let best: { count: number; r: number; g: number; b: number } | null = null;
      for (const entry of buckets.values()) {
        if (!best || entry.count > best.count) best = entry;
      }
      if (!best || total === 0) return null;

      const bgR = best.r / best.count;
      const bgG = best.g / best.count;
      const bgB = best.b / best.count;
      const bgRatio = best.count / total;
      const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
      const bgHex = rgbToHex(bgR, bgG, bgB);
      const textHex = bgLum > 148 ? '#111827' : '#f8fafc';

      const looksBubble = hintBubble || (bgRatio >= 0.48 && (bgLum > 205 || bgLum < 45));
      if (!looksBubble) {
        return {
          isBubble: hintBubble,
          coverBox: coverFallback,
          textBox: coverFallback,
          bgColor: bgRatio >= 0.36 ? bgHex : undefined,
          textColor: bgRatio >= 0.36 ? textHex : undefined,
        };
      }

      const tol = 58;
      const maxBridge = Math.max(4, Math.round(Math.min(sw, sh) * 0.032));
      const isBg = (x: number, y: number) =>
        x >= 0 && x < sw && y >= 0 && y < sh && dist(pixelAt(x, y), bgR, bgG, bgB) <= tol;

      const scanRay = (px: number, py: number, dx: number, dy: number, maxDist: number) => {
        let lastX = px;
        let lastY = py;
        let hitBorder = false;
        for (let d = 1; d <= maxDist; d++) {
          const nx = Math.round(px + dx * d);
          const ny = Math.round(py + dy * d);
          if (nx <= 0 || nx >= sw - 1 || ny <= 0 || ny >= sh - 1) {
            return { x: nx, y: ny, hitEdge: true };
          }
          if (isBg(nx, ny)) {
            lastX = nx;
            lastY = ny;
            continue;
          }
          let bridged = false;
          for (let g = 1; g <= maxBridge; g++) {
            const bx = Math.round(px + dx * (d + g));
            const by = Math.round(py + dy * (d + g));
            if (bx <= 0 || bx >= sw - 1 || by <= 0 || by >= sh - 1) break;
            if (isBg(bx, by) && isBg(bx + dx, by + dy) && isBg(bx + dx * 2, by + dy * 2)) {
              d += g;
              lastX = bx;
              lastY = by;
              bridged = true;
              break;
            }
          }
          if (!bridged) {
            hitBorder = true;
            break;
          }
        }
        return { x: lastX, y: lastY, hitEdge: !hitBorder };
      };

      const maxScanX = Math.min(Math.round(sw * 0.44), Math.max(Math.round(bw * 2.4), 115));
      const maxScanY = Math.min(Math.round(sh * 0.4), Math.max(Math.round(bh * 1.7), 90));

      const h1L = scanRay(cx, cy, -1, 0, maxScanX);
      const h1R = scanRay(cx, cy, 1, 0, maxScanX);
      const midX = h1L.hitEdge || h1R.hitEdge ? cx : (h1L.x + h1R.x) / 2;
      const v1U = scanRay(midX, cy, 0, -1, maxScanY);
      const v1D = scanRay(midX, cy, 0, 1, maxScanY);
      const midY = v1U.hitEdge || v1D.hitEdge ? cy : (v1U.y + v1D.y) / 2;

      const hL = scanRay(midX, midY, -1, 0, maxScanX);
      const hR = scanRay(midX, midY, 1, 0, maxScanX);
      const vU = scanRay(midX, midY, 0, -1, maxScanY);
      const vD = scanRay(midX, midY, 0, 1, maxScanY);

      if ((hL.hitEdge && hR.hitEdge) || (vU.hitEdge && vD.hitEdge)) {
        return {
          isBubble: hintBubble,
          coverBox: coverFallback,
          textBox: coverFallback,
          bgColor: bgHex,
          textColor: textHex,
        };
      }

      const bL = hL.hitEdge ? Math.max(x1 - bw * 0.25, 0) : hL.x;
      const bR = hR.hitEdge ? Math.min(x2 + bw * 0.25, sw - 1) : hR.x;
      const bT = vU.hitEdge ? Math.max(y1 - bh * 0.2, 0) : vU.y;
      const bB = vD.hitEdge ? Math.min(y2 + bh * 0.2, sh - 1) : vD.y;
      const bW = bR - bL;
      const bH = bB - bT;

      if (bW < Math.max(20, bw * 0.7) || bH < Math.max(16, bh * 0.7)) {
        return {
          isBubble: hintBubble,
          coverBox: coverFallback,
          textBox: coverFallback,
          bgColor: bgHex,
          textColor: textHex,
        };
      }

      const band = bH * 0.24;
      const upL = scanRay(midX, clampNum(midY - band, 1, sh - 2), -1, 0, maxScanX);
      const upR = scanRay(midX, clampNum(midY - band, 1, sh - 2), 1, 0, maxScanX);
      const dnL = scanRay(midX, clampNum(midY + band, 1, sh - 2), -1, 0, maxScanX);
      const dnR = scanRay(midX, clampNum(midY + band, 1, sh - 2), 1, 0, maxScanX);

      let safeL = Math.max(bL + bW * 0.09, Math.max(upL.x, dnL.x) + bW * 0.04);
      let safeR = Math.min(bR - bW * 0.09, Math.min(upR.x, dnR.x) - bW * 0.04);
      let safeT = bT + bH * 0.14;
      let safeB = bB - bH * 0.14;

      if (safeR - safeL < bW * 0.56) {
        safeL = bL + bW * 0.14;
        safeR = bR - bW * 0.14;
      }
      if (safeB - safeT < bH * 0.52) {
        safeT = bT + bH * 0.16;
        safeB = bB - bH * 0.16;
      }

      const textBox: [number, number, number, number] = [
        clampNum((safeT / sh) * 1000, 0, 1000),
        clampNum((safeL / sw) * 1000, 0, 1000),
        clampNum((safeB / sh) * 1000, 0, 1000),
        clampNum((safeR / sw) * 1000, 0, 1000),
      ];
      const coverBox: [number, number, number, number] = [
        clampNum(Math.min(coverFallback[0], textBox[0]), (bT / sh) * 1000 + 4, 1000),
        clampNum(Math.min(coverFallback[1], textBox[1]), (bL / sw) * 1000 + 4, 1000),
        clampNum(Math.max(coverFallback[2], textBox[2]), 0, (bB / sh) * 1000 - 4),
        clampNum(Math.max(coverFallback[3], textBox[3]), 0, (bR / sw) * 1000 - 4),
      ];
      return { isBubble: true, coverBox, textBox, bgColor: bgHex, textColor: textHex };
    };
  } catch {
    return null;
  }
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  allowBreakWord: boolean
): string[] | null {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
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

function lineHeightForWebFont(size: number): number {
  if (size < 9.5) return 1.09;
  if (size < 11.5) return 1.14;
  if (size < 16) return 1.2;
  if (size < 26) return 1.18;
  return 1.14;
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
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.drawImage(img, 0, 0, w, h);
  const analyzeBox = createWebBubbleDetector(img);

  interface PreparedBlock {
    coverBox: [number, number, number, number];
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

  const prepared: PreparedBlock[] = [];

  blocks.forEach((b) => {
    if (!b || !Array.isArray(b.box) || b.box.length !== 4) return;
    const geo = analyzeBox ? analyzeBox(b.box, Boolean(b.isBubble)) : null;
    const coverBox = geo?.coverBox || b.box;
    const textBox = geo?.textBox || b.box;
    const isBubble = Boolean(geo?.isBubble || b.isBubble);
    const bgColor = geo?.bgColor || b.bgColor || '#ffffff';
    const textColor = geo?.textColor || b.textColor || '#111827';

    const tx = Math.max(0, (textBox[1] / 1000) * w);
    const ty = Math.max(0, (textBox[0] / 1000) * h);
    const tw = Math.min(w - tx, Math.max(24, ((textBox[3] - textBox[1]) / 1000) * w));
    const th = Math.min(h - ty, Math.max(18, ((textBox[2] - textBox[0]) / 1000) * h));

    const padX = isBubble ? Math.max(3, tw * 0.04) : Math.max(2, tw * 0.03);
    const padY = isBubble ? Math.max(2, th * 0.04) : Math.max(2, th * 0.03);
    const innerW = Math.max(12, tw - padX * 2);
    const innerH = Math.max(12, th - padY * 2);

    const text = String(b.translated || b.original || '').trim();
    const maxFont = Math.min(44, Math.max(10, Math.round(h * 0.085), Math.floor(th * 0.48)));
    const minFont = 6.5;

    let bestSize: number | null = null;
    let bestLines: string[] | null = null;
    let lo = minFont;
    let hi = maxFont;

    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      ctx.font = `600 ${mid.toFixed(2)}px "Plus Jakarta Sans", system-ui, sans-serif`;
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
      ctx.font = `600 ${bestSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      bestLines = wrapCanvasLines(ctx, text, innerW, true) || [text];
    }

    prepared.push({
      coverBox,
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

  // Normalize outlier giant dialogue bubbles across siblings
  const bubbleSizes = prepared.filter((p) => p.isBubble).map((p) => p.bestSize).sort((a, b) => a - b);
  if (bubbleSizes.length >= 3) {
    const median = bubbleSizes[Math.floor(bubbleSizes.length / 2)];
    const cap = Math.max(16, median * 1.55);
    prepared.forEach((p) => {
      if (p.isBubble && p.bestSize > cap) {
        p.bestSize = cap;
        ctx.font = `600 ${cap.toFixed(2)}px "Plus Jakarta Sans", system-ui, sans-serif`;
        p.bestLines = wrapCanvasLines(ctx, p.text, p.innerW, false) || p.bestLines;
      }
    });
  }

  prepared.forEach((p) => {
    const cx = Math.max(0, (p.coverBox[1] / 1000) * w);
    const cy = Math.max(0, (p.coverBox[0] / 1000) * h);
    const cw = Math.min(w - cx, Math.max(24, ((p.coverBox[3] - p.coverBox[1]) / 1000) * w));
    const ch = Math.min(h - cy, Math.max(18, ((p.coverBox[2] - p.coverBox[0]) / 1000) * h));

    ctx.save();
    ctx.fillStyle = p.bgColor;
    ctx.globalAlpha = 0.98;
    const r = p.isBubble ? Math.min(cw, ch) * 0.42 : Math.min(8, ch / 4);
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, r);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = p.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${p.bestSize.toFixed(2)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const lineH = p.bestSize * lineHeightForWebFont(p.bestSize);
    const startY = p.ty + p.th / 2 - ((p.bestLines.length - 1) * lineH) / 2;
    p.bestLines.forEach((line, idx) => {
      ctx.fillText(line, p.tx + p.tw / 2, startY + idx * lineH, p.innerW);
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

