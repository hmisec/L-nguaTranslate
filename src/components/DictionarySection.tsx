import { useState } from 'react';
import { Loader2, Search, Volume2 } from 'lucide-react';
import { LANGUAGES, speakText } from '../lib/languages';

interface DictResult {
  word: string;
  detectedLangName: string;
  pronunciation?: string;
  partOfSpeech?: string;
  meanings: Array<{
    definition: string;
    example?: string;
    exampleTranslation?: string;
  }>;
  synonyms?: string[];
  antonyms?: string[];
  idioms?: Array<{ phrase: string; meaning: string }>;
  usageNote?: string;
}

export function DictionarySection({ defaultTargetLang }: { defaultTargetLang: string }) {
  const [word, setWord] = useState('serendipity');
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DictResult | null>(null);

  async function handleLookup(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const clean = word.trim();
    if (!clean) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/gemini/dictionary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: clean, targetLang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sözlük sorgusu başarısız.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bağlantı hatası.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Kelime Sözlüğü</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Kelime anlamları, telaffuz, eş ve zıt anlamlılar, deyimler ve örnek cümleler.
        </p>
      </div>

      <form
        onSubmit={handleLookup}
        className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder="Bir kelime veya deyim yazın..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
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
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-5 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {loading ? 'Aranıyor...' : 'Sorgula'}
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="font-display text-3xl font-semibold text-slate-900 dark:text-white">
                  {result.word}
                </h2>
                <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {result.detectedLangName}
                  {result.partOfSpeech ? ` · ${result.partOfSpeech}` : ''}
                  {result.pronunciation ? ` · ${result.pronunciation}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => speakText(result.word, 'en')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
                Telaffuzu Dinle
              </button>
            </div>

            <div className="space-y-4">
              {result.meanings.map((m, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="text-[15px] font-medium text-slate-900 dark:text-white">
                    {idx + 1}. {m.definition}
                  </div>
                  {m.example && (
                    <div className="text-sm text-slate-600 dark:text-slate-300 pl-4">
                      {m.example}
                    </div>
                  )}
                  {m.exampleTranslation && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 pl-4">
                      {m.exampleTranslation}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {result.usageNote && (
              <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D14] p-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800">
                <span className="font-semibold text-slate-900 dark:text-white">Kullanım notu: </span>
                {result.usageNote}
              </div>
            )}
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {result.synonyms && result.synonyms.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Eş Anlamlılar
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {result.synonyms.join(' · ')}
                </p>
              </div>
            )}
            {result.antonyms && result.antonyms.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Zıt Anlamlılar
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {result.antonyms.join(' · ')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
