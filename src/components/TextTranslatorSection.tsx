import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Star,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  type DynamicLibreLanguage,
  HistoryItem,
  LANGUAGES,
  STYLE_OPTIONS,
  TranslationStyle,
  getEngineLabel,
  getLanguageName,
  speakText,
} from '../lib/languages';
import type { LibreConnectionState } from '../hooks/useLibreStatus';

const MAX_TEXT_LENGTH = 12000;

interface TextResult {
  sourceText: string;
  sourceLang: string;
  detectedLangName: string;
  targetLang: string;
  style: TranslationStyle;
  translation: string;
  alternatives: string[];
  sentences: Array<{ original: string; translated: string }>;
  grammarNotes: string;
  difficultWords: Array<{ word: string; meaning: string; note?: string }>;
  idioms: Array<{ phrase: string; meaning: string }>;
  examples: Array<{ source: string; target: string }>;
  engine?: string;
}

interface TextTranslatorSectionProps {
  defaultTargetLang: string;
  defaultStyle: TranslationStyle;
  libreState?: LibreConnectionState;
  libreStatusLabel?: string;
  libreStatusMessage?: string;
  libreLanguages?: DynamicLibreLanguage[];
  libreLanguagesError?: string | null;
  onRefreshLibre?: () => void;
  onAddHistory: (entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>) => HistoryItem;
  onToggleFavorite: (id: string) => void;
}

function normalizePairCode(code: string): string {
  if (!code || code === 'auto') return 'auto';
  if (code === 'zh-TW' || code === 'zh-Hant') return 'zt';
  if (code === 'zh-CN' || code === 'zh-Hans') return 'zh';
  return code.split('-')[0].toLowerCase();
}

export function TextTranslatorSection({
  defaultTargetLang,
  defaultStyle,
  libreState = 'checking',
  libreStatusLabel = 'Kontrol ediliyor...',
  libreStatusMessage,
  libreLanguages = [],
  libreLanguagesError = null,
  onRefreshLibre,
  onAddHistory,
  onToggleFavorite,
}: TextTranslatorSectionProps) {
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState(defaultTargetLang || 'tr');
  const [style, setStyle] = useState<TranslationStyle>(defaultStyle);
  const [inputText, setInputText] = useState('Hello, how are you? I am learning English.');
  const [loading, setLoading] = useState(false);
  const [toolLoading, setToolLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TextResult | null>(null);
  const [toolOutput, setToolOutput] = useState<{ title: string; text: string } | null>(null);
  const [savedItemId, setSavedItemId] = useState<string | null>(null);
  const [isFav, setIsFav] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasDynamicLangs = libreLanguages.length > 0;

  const sourceOptions = useMemo(() => {
    const autoOpt = { code: 'auto', name: 'Otomatik Algıla' };
    if (hasDynamicLangs) {
      return [
        autoOpt,
        ...libreLanguages.map((l) => ({ code: l.code, name: l.nameTr || l.name })),
      ];
    }
    // Docker kapalıyken temel dilleri göster (İngilizce ve Türkçe öncelikli)
    const prioritized = ['en', 'tr'];
    const head = prioritized
      .map((code) => LANGUAGES.find((l) => l.code === code))
      .filter((x): x is (typeof LANGUAGES)[number] => Boolean(x))
      .map((l) => ({ code: l.code, name: l.name }));
    const rest = LANGUAGES.filter((l) => l.code !== 'auto' && !prioritized.includes(l.code)).map((l) => ({
      code: l.code,
      name: l.name,
    }));
    return [autoOpt, ...head, ...rest];
  }, [hasDynamicLangs, libreLanguages]);

  const targetOptions = useMemo(
    () => sourceOptions.filter((l) => l.code !== 'auto'),
    [sourceOptions]
  );

  const pairUnsupported = useMemo(() => {
    if (!hasDynamicLangs) return false;
    const src = normalizePairCode(sourceLang);
    const tgt = normalizePairCode(targetLang);
    const tgtObj = libreLanguages.find((l) => l.code === tgt);
    if (!tgtObj) return true;
    if (src === 'auto') return false;
    const srcObj = libreLanguages.find((l) => l.code === src);
    if (!srcObj) return true;
    if (srcObj.targets.length > 0 && !srcObj.targets.includes(tgt)) return true;
    return false;
  }, [hasDynamicLangs, libreLanguages, sourceLang, targetLang]);

  function resolveDisplayLangName(code: string): string {
    const foundDyn = libreLanguages.find((l) => l.code === code);
    if (foundDyn) return foundDyn.nameTr || foundDyn.name;
    return getLanguageName(code);
  }

  async function handleTranslate() {
    const clean = inputText.replace(/\r\n/g, '\n').trim();
    if (!clean) {
      setError('Lütfen çevrilecek bir metin girin.');
      return;
    }
    if (clean.length > MAX_TEXT_LENGTH) {
      setError(`Metin çok uzun (${clean.length} karakter). En fazla ${MAX_TEXT_LENGTH} karakter çevrilebilir.`);
      return;
    }
    if (pairUnsupported) {
      setError(
        `${resolveDisplayLangName(sourceLang)} → ${resolveDisplayLangName(targetLang)} dil çifti bu LibreTranslate sunucusunda desteklenmiyor.`
      );
      return;
    }

    setError(null);
    setToolOutput(null);
    setLoading(true);
    try {
      const res = await fetch('/api/gemini/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ text: clean, sourceLang, targetLang, style, detailed: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Çeviri sırasında bir hata oluştu.');
      setResult(data);
      const item = onAddHistory({
        type: 'text',
        sourceText: data.sourceText,
        translation: data.translation,
        sourceLang: data.sourceLang,
        detectedLangName: data.detectedLangName,
        targetLang: data.targetLang,
        style: data.style,
      });
      setSavedItemId(item.id);
      setIsFav(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  }

  async function handleTool(tool: 'summarize' | 'simplify' | 'grammar' | 'idioms', title: string) {
    const clean = inputText.trim();
    if (!clean) {
      setError('Lütfen önce bir metin girin.');
      return;
    }
    setError(null);
    setToolLoading(tool);
    try {
      const res = await fetch('/api/gemini/tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ text: clean, tool, targetLang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analiz başarısız.');
      setToolOutput({ title, text: data.output || '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setToolLoading(null);
    }
  }

  function handleSwap() {
    if (sourceLang === 'auto') return;
    const prev = sourceLang;
    setSourceLang(targetLang);
    setTargetLang(prev);
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  const activeStatusText = loading ? 'Çeviri yapılıyor...' : libreStatusLabel;
  const activeEngineText = result?.engine ? getEngineLabel(result.engine) : 'LibreTranslate (Yerel)';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Metin Çevirisi</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Yerel LibreTranslate ile gizlilik öncelikli İngilizce ↔ Türkçe ve desteklenen tüm dillerde çeviri.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            title={libreStatusMessage || activeStatusText}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium ${
              loading
                ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                : libreState === 'connected'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : libreState === 'checking'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <span
                className={`h-2 w-2 rounded-full ${
                  libreState === 'connected'
                    ? 'bg-emerald-500'
                    : libreState === 'checking'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-rose-500'
                }`}
              />
            )}
            {activeStatusText}
          </span>
          <span className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-2.5 py-1.5 font-medium text-slate-600 dark:text-slate-300">
            Motor: {activeEngineText}
          </span>
          {onRefreshLibre && (
            <button
              type="button"
              onClick={onRefreshLibre}
              title="Bağlantıyı ve dil listesini yenile"
              aria-label="Bağlantıyı ve dil listesini yenile"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] text-slate-600 dark:text-slate-300 hover:border-indigo-500 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${libreState === 'checking' ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            value={sourceLang}
            onChange={(e) => {
              setSourceLang(e.target.value);
              setError(null);
            }}
            aria-label="Kaynak dil"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {sourceOptions.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSwap}
            disabled={sourceLang === 'auto'}
            title="Dilleri değiştir"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:border-indigo-500 cursor-pointer"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          <select
            value={targetLang}
            onChange={(e) => {
              setTargetLang(e.target.value);
              setError(null);
            }}
            aria-label="Hedef dil"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {targetOptions.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={() => {
                setSourceLang('en');
                setTargetLang('tr');
                setError(null);
              }}
              className={`rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                sourceLang === 'en' && targetLang === 'tr'
                  ? 'border-indigo-500/60 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500'
              }`}
            >
              EN → TR
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceLang('tr');
                setTargetLang('en');
                setError(null);
              }}
              className={`rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                sourceLang === 'tr' && targetLang === 'en'
                  ? 'border-indigo-500/60 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500'
              }`}
            >
              TR → EN
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0D14] p-1">
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStyle(opt.id)}
              title={opt.hint}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                style === opt.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {libreLanguagesError && libreState !== 'connected' && libreState !== 'checking' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{libreLanguagesError}</span>
        </div>
      )}

      {pairUnsupported && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Seçilen dil çifti ({resolveDisplayLangName(sourceLang)} → {resolveDisplayLangName(targetLang)}) bu LibreTranslate sunucusunda desteklenmiyor.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Split Editor */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Orijinal Metin</span>
            <span className={`tabular-nums ${inputText.length > MAX_TEXT_LENGTH ? 'text-rose-500 font-semibold' : ''}`}>
              {inputText.length} / {MAX_TEXT_LENGTH} karakter
            </span>
          </div>
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            rows={7}
            placeholder="Çevirmek istediğiniz metni buraya yazın veya yapıştırın..."
            className="flex-1 w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleTool('summarize', 'Özet')}
                disabled={toolLoading !== null || !inputText.trim()}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 disabled:opacity-40 cursor-pointer"
              >
                {toolLoading === 'summarize' ? 'Özetleniyor...' : 'Özetle'}
              </button>
              <button
                type="button"
                onClick={() => handleTool('simplify', 'Sadeleştirilmiş Metin')}
                disabled={toolLoading !== null || !inputText.trim()}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 disabled:opacity-40 cursor-pointer"
              >
                {toolLoading === 'simplify' ? 'İşleniyor...' : 'Sadeleştir'}
              </button>
              <button
                type="button"
                onClick={() => handleTool('grammar', 'Yazım ve Dilbilgisi Kontrolü')}
                disabled={toolLoading !== null || !inputText.trim()}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 disabled:opacity-40 cursor-pointer"
              >
                {toolLoading === 'grammar' ? 'Kontrol...' : 'Dilbilgisi'}
              </button>
              <button
                type="button"
                onClick={() => handleTool('idioms', 'Deyim ve İfade Açıklamaları')}
                disabled={toolLoading !== null || !inputText.trim()}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 disabled:opacity-40 cursor-pointer"
              >
                {toolLoading === 'idioms' ? 'Aranıyor...' : 'Deyimler'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleTranslate}
              disabled={loading || !inputText.trim() || inputText.length > MAX_TEXT_LENGTH}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-5 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {loading ? 'Çeviri yapılıyor...' : 'Çevir'}
            </button>
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {result
                ? `${result.detectedLangName} → ${resolveDisplayLangName(result.targetLang)}`
                : 'Çeviri Sonucu'}
            </span>
            {result && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(result.translation)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Kopyalandı' : 'Kopyala'}
                </button>
                <button
                  type="button"
                  onClick={() => speakText(result.translation, result.targetLang)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Dinle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!savedItemId) return;
                    onToggleFavorite(savedItemId);
                    setIsFav((v) => !v);
                  }}
                  title="Favorilere ekle"
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium cursor-pointer ${
                    isFav
                      ? 'border-amber-500/50 text-amber-500'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-500'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-amber-500' : ''}`} />
                </button>
              </div>
            )}
          </div>
          <div className="flex-1 min-h-[175px] whitespace-pre-wrap text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
            {loading ? (
              <div className="space-y-3 pt-2 animate-pulse">
                <div className="h-4 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-4/6 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-3/6 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ) : result ? (
              result.translation
            ) : (
              <span className="text-slate-400">
                Çevirmek için sol alttaki Çevir düğmesine tıklayın.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Smart tool output */}
      {toolOutput && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
            <Wand2 className="h-4 w-4" />
            {toolOutput.title}
          </div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {toolOutput.text}
          </div>
        </div>
      )}

      {/* Detailed Analysis */}
      {result && (
        <div className="grid gap-5 lg:grid-cols-2">
          {result.sentences.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cümle Cümle Karşılaştırma
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {result.sentences.map((s, idx) => (
                  <div key={idx} className="py-2.5 space-y-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">{s.original}</div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {s.translated}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-5">
            {result.alternatives.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Alternatif Çeviriler
                </h3>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                  {result.alternatives.map((a, idx) => (
                    <li key={idx} className="border-b border-slate-100 dark:border-slate-800/80 pb-1.5 last:border-0">
                      {a}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.grammarNotes && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Dilbilgisi Açıklamaları
                </h3>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {result.grammarNotes}
                </p>
              </div>
            )}

            {result.difficultWords.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Önemli Kelimeler
                </h3>
                <div className="space-y-2">
                  {result.difficultWords.map((w, idx) => (
                    <div key={idx} className="text-sm">
                      <span className="font-semibold text-slate-900 dark:text-white">{w.word}</span>
                      <span className="text-slate-400"> — </span>
                      <span className="text-slate-700 dark:text-slate-300">{w.meaning}</span>
                      {w.note && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{w.note}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
