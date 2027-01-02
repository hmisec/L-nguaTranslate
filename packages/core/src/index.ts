import type {
  AppSettings,
  HistoryItem,
  RuntimeApiConfig,
  TranslationStyle,
} from '../../types/src/index.ts';

export const DEFAULT_LOCAL_LIBRE_URL = 'http://127.0.0.1:5000';
export const API_CONFIG_STORAGE_KEY = 'lingua_ai_api_config_v1';

export const DEFAULT_APP_SETTINGS: AppSettings = {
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

/**
 * Türkçe ve tüm Unicode karakterleri korurken yalnızca işletim sisteminin
 * yasakladığı dosya adı karakterlerini ve yol geçişlerini temizler.
 */
export function sanitizeUnicodeFilename(raw: string, fallback = 'dosya'): string {
  const base = String(raw || '')
    .split(/[\\/]/)
    .pop() || '';
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\.+$/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned;
}

export function encodeRuntimeConfigHeader(cfg: RuntimeApiConfig): Record<string, string> {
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

export function mergeHistoryLists(
  remote: HistoryItem[],
  local: HistoryItem[],
  maxItems = 120
): HistoryItem[] {
  const byId = new Map<string, HistoryItem>();
  for (const item of [...remote, ...local]) {
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      byId.set(item.id, {
        ...prev,
        ...item,
        favorite: Boolean(prev.favorite || item.favorite),
      });
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, maxItems);
}

export function normalizeTurkishSentenceCase(text: string, targetLang = 'tr'): string {
  const isTr = targetLang.toLowerCase().startsWith('tr');
  const toUp = (ch: string) => (isTr ? ch.toLocaleUpperCase('tr-TR') : ch.toUpperCase());
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const cleaned = line
        .replace(/[ \t\f\v]+/g, ' ')
        .replace(/\s+([.,!?;:…])/g, '$1')
        .replace(/\.{3,}/g, '…')
        .trim();
      if (!cleaned) return '';
      return cleaned.replace(
        /(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f])/gu,
        (_, pre: string, ch: string) => pre + toUp(ch)
      );
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
