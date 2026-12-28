import { useState } from 'react';
import { Copy, Download, Search, Star, Trash2, Volume2 } from 'lucide-react';
import { HistoryItem, getLanguageName, speakText } from '../lib/languages';

interface HistorySectionProps {
  mode: 'history' | 'favorites';
  items: HistoryItem[];
  onToggleFavorite: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

const TYPE_LABELS: Record<HistoryItem['type'], string> = {
  text: 'Metin',
  image: 'Görsel',
  batch_image: 'Toplu Görsel',
  screenshot: 'Ekran Görüntüsü',
  webpage: 'Web Sayfası',
  pdf: 'PDF',
};

export function HistorySection({
  mode,
  items,
  onToggleFavorite,
  onDelete,
  onClearAll,
}: HistorySectionProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | HistoryItem['type']>('all');

  const scoped = mode === 'favorites' ? items.filter((i) => i.favorite) : items;
  const filtered = scoped.filter((item) => {
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.sourceText.toLowerCase().includes(q) ||
      item.translation.toLowerCase().includes(q) ||
      item.detectedLangName.toLowerCase().includes(q)
    );
  });

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lingua-ai-${mode === 'favorites' ? 'favoriler' : 'gecmis'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            {mode === 'favorites' ? 'Favoriler' : 'Çeviri Geçmişi'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {mode === 'favorites'
              ? 'Yıldızlayarak kaydettiğiniz çeviriler ve ifadeler.'
              : 'Yaptığınız tüm çeviriler cihazınızda yerel olarak saklanır ve aranabilir.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              JSON İndir
            </button>
          )}
          {mode === 'history' && items.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Tümünü Temizle
            </button>
          )}
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kaynak metin veya çeviri içinde ara..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0D14] p-1">
          {(['all', 'text', 'image', 'screenshot', 'webpage', 'pdf'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                typeFilter === t
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t === 'all' ? 'Tümü' : TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          {mode === 'favorites'
            ? 'Henüz favori çeviri eklenmedi.'
            : 'Eşleşen çeviri kaydı bulunamadı.'}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522]">
          {filtered.map((item) => (
            <div key={item.id} className="p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {TYPE_LABELS[item.type]} · {item.detectedLangName} → {getLanguageName(item.targetLang)} ·{' '}
                  <span className="tabular-nums">
                    {new Date(item.createdAt).toLocaleString('tr-TR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(item.translation)}
                    title="Çeviriyi kopyala"
                    className="rounded-md p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => speakText(item.translation, item.targetLang)}
                    title="Seslendir"
                    className="rounded-md p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(item.id)}
                    title={item.favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                    className="rounded-md p-1.5 text-slate-500 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Star className={`h-3.5 w-3.5 ${item.favorite ? 'fill-amber-500 text-amber-500' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    title="Sil"
                    className="rounded-md p-1.5 text-slate-500 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">
                {item.sourceText}
              </div>
              <div className="text-[15px] font-medium text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                {item.translation}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
