import { useState } from 'react';
import { Download, Globe, Loader2 } from 'lucide-react';
import { HistoryItem, LANGUAGES, TranslationStyle, getLanguageName } from '../lib/languages';

interface PageBlock {
  tag: 'h1' | 'h2' | 'p' | 'li';
  original: string;
  translated?: string;
}

const SAMPLE_PAGE_BLOCKS: PageBlock[] = [
  {
    tag: 'h1',
    original: 'Designing Calm Interfaces for Multilingual Teams',
  },
  {
    tag: 'p',
    original:
      'Modern web applications serve readers across dozens of languages and cultural contexts. Rather than duplicating entire websites, instant semantic translation keeps documentation, support articles, and research accessible to everyone.',
  },
  {
    tag: 'h2',
    original: 'Three Principles of Structural Translation',
  },
  {
    tag: 'li',
    original: 'Preserve headings, lists, links, and media elements without shifting layout.',
  },
  {
    tag: 'li',
    original: 'Allow instant toggling between the original wording and the translated version.',
  },
  {
    tag: 'li',
    original: 'Observe dynamically loaded sections so live comments and menus stay translated.',
  },
];

interface WebpageTranslatorSectionProps {
  defaultTargetLang: string;
  defaultStyle: TranslationStyle;
  onAddHistory: (entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>) => void;
}

export function WebpageTranslatorSection({
  defaultTargetLang,
  defaultStyle,
  onAddHistory,
}: WebpageTranslatorSectionProps) {
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [blocks, setBlocks] = useState<PageBlock[]>(SAMPLE_PAGE_BLOCKS);
  const [customInput, setCustomInput] = useState('');
  const [showTranslated, setShowTranslated] = useState(false);
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function loadCustomText() {
    const lines = customInput
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;
    const parsed: PageBlock[] = lines.map((line, i) => ({
      tag: i === 0 ? 'h1' : line.startsWith('- ') || line.startsWith('• ') ? 'li' : 'p',
      original: line.replace(/^[-•]\s*/, ''),
    }));
    setBlocks(parsed);
    setShowTranslated(false);
    setDetectedLang(null);
  }

  async function handleTranslatePage() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/gemini/batch-translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: blocks.map((b) => b.original),
          targetLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Web sayfası çevirisi başarısız.');
      const next = blocks.map((b, idx) => ({
        ...b,
        translated: data.translations[idx] || b.original,
      }));
      setBlocks(next);
      setDetectedLang(data.detectedLangName || 'Otomatik');
      setShowTranslated(true);
      onAddHistory({
        type: 'webpage',
        sourceText: blocks.map((b) => b.original).join(' '),
        translation: next.map((b) => b.translated || b.original).join(' '),
        sourceLang: 'auto',
        detectedLangName: data.detectedLangName || 'Otomatik',
        targetLang,
        style: defaultStyle,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  }

  function handleDownloadHtml() {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = blocks
      .map((b) => `<${b.tag}>${esc(b.translated || b.original)}</${b.tag}>`)
      .join('\n');
    const doc = `<!doctype html><html lang="${targetLang}"><head><meta charset="utf-8"><title>LINGUA AI Web Sayfası Çevirisi</title></head><body style="font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;line-height:1.65;padding:0 20px">${body}</body></html>`;
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lingua-ai-sayfa.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hasTranslation = blocks.some((b) => Boolean(b.translated));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
          Web Sayfası Çevirisi
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Firefox uzantısında <strong>Alt+P</strong> veya sağ alttaki yüzen düğme ile açık sekmeyi sayfa yapısını koruyarak çevirir. Burada canlı olarak yapı-korumalı çeviriyi test edebilirsiniz.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            aria-label="Hedef dil"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            {LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleTranslatePage}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
            {loading ? 'Sayfa Çevriliyor...' : 'Tüm Sayfayı Çevir'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {hasTranslation && (
            <>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0D14] p-1">
                <button
                  type="button"
                  onClick={() => setShowTranslated(false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    !showTranslated
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Orijinal
                </button>
                <button
                  type="button"
                  onClick={() => setShowTranslated(true)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    showTranslated
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Çevrilmiş ({getLanguageName(targetLang)})
                </button>
              </div>
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                HTML İndir
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Interactive Simulated Browser Page */}
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522]">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono">https://ornek-dokuman.org/arayuz-rehberi</span>
          <span>
            {detectedLang && showTranslated
              ? `${detectedLang} → ${getLanguageName(targetLang)}`
              : 'Orijinal görünüm'}
          </span>
        </div>
        <article className="p-7 md:p-9 max-w-3xl space-y-4">
          {blocks.map((block, idx) => {
            const text = showTranslated && block.translated ? block.translated : block.original;
            if (block.tag === 'h1') {
              return (
                <h2 key={idx} className="text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
                  {text}
                </h2>
              );
            }
            if (block.tag === 'h2') {
              return (
                <h3 key={idx} className="pt-2 text-lg font-semibold text-slate-900 dark:text-white">
                  {text}
                </h3>
              );
            }
            if (block.tag === 'li') {
              return (
                <div key={idx} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300 pl-2">
                  <span className="mt-2 h-1.5 w-1.5 rounded-full bg-indigo-500 shrink-0" />
                  <span>{text}</span>
                </div>
              );
            }
            return (
              <p key={idx} className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
                {text}
              </p>
            );
          })}
        </article>
      </div>

      {/* Custom content input */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-3">
        <div className="text-sm font-semibold text-slate-900 dark:text-white">
          Kendi Web Sayfası Metninizi Yapıştırın
        </div>
        <textarea
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          rows={4}
          placeholder="Başlık ve paragrafları satır satır yapıştırın (liste maddelerini '-' ile başlatabilirsiniz)..."
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="button"
          onClick={loadCustomText}
          className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
        >
          Önizlemeye Yükle
        </button>
      </div>
    </div>
  );
}
