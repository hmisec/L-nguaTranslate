import {
  ArrowRight,
  BookOpen,
  Crop,
  Download,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Languages,
} from 'lucide-react';
import { HistoryItem, SAMPLE_IMAGES, SectionId, getLanguageName } from '../lib/languages';

interface OverviewSectionProps {
  history: HistoryItem[];
  onNavigate: (section: SectionId) => void;
  onSelectSampleImage: (src: string) => void;
}

export function OverviewSection({
  history,
  onNavigate,
  onSelectSampleImage,
}: OverviewSectionProps) {
  const favoritesCount = history.filter((h) => h.favorite).length;
  const recent = history.slice(0, 4);

  const tools: Array<{
    id: SectionId;
    title: string;
    desc: string;
    icon: typeof Languages;
  }> = [
    {
      id: 'metin',
      title: 'Metin Çevirisi',
      desc: '55+ dilde otomatik algılama, stil seçimi, dilbilgisi ve özetleme',
      icon: Languages,
    },
    {
      id: 'gorsel',
      title: 'Görsel Çevirisi (OCR)',
      desc: 'Fotoğraflardaki yazıları tespit edip düzeni koruyarak çevirin',
      icon: ImageIcon,
    },
    {
      id: 'ekran',
      title: 'Ekran Görüntüsü Çevirisi',
      desc: 'Ekrandan bölge yakalayın veya Ctrl+V ile yapıştırıp çevirin',
      icon: Crop,
    },
    {
      id: 'sayfa',
      title: 'Web Sayfası Çevirisi',
      desc: 'HTML yapısını ve görselleri bozmadan tam sayfa çeviri',
      icon: Globe,
    },
    {
      id: 'pdf',
      title: 'PDF Çevirisi',
      desc: 'Dijital ve taranmış PDF belgeleri sayfa sayfa çevirin',
      icon: FileText,
    },
    {
      id: 'sozluk',
      title: 'Kelime Sözlüğü',
      desc: 'Anlamlar, eş anlamlılar, deyimler ve telaffuz rehberi',
      icon: BookOpen,
    },
  ];

  return (
    <div className="space-y-10">
      {/* Hero / Download block */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-7 md:p-9">
        <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div className="space-y-5">
            <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              Metinleri, görselleri ve tüm sayfaları tek tıkla çevirin.
            </h1>
            <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              LINGUA AI, hem Mozilla Firefox hem de Google Chrome için hazır Manifest V3 tarayıcı uzantısıdır. Sağ tık menüsü, OCR görsel çevirisi, ekran bölgesi kırpma ve PDF desteği ile çalışır; tüm özellikleri burada canlı deneyebilir ve paketleri doğrudan indirebilirsiniz.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="/api/extension/download?target=firefox"
                download="lingua-ai-firefox.zip"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Firefox Uzantısını İndir (.zip)
              </a>
              <a
                href="/api/extension/download?target=chrome"
                download="lingua-ai-chrome.zip"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-5 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:border-indigo-500 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Chrome Paketini İndir (.zip)
              </a>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Firefox MV3 uyumlu · about:debugging ile hemen yüklenebilir · Chrome Geliştirici Modu destekli · 55+ dil
            </p>
          </div>

          {/* Metrics panel */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#0B0D14] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Toplam Çeviri</div>
              <div className="mt-2 font-display text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {history.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#0B0D14] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Favori Kayıt</div>
              <div className="mt-2 font-display text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {favoritesCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#0B0D14] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Desteklenen Dil</div>
              <div className="mt-2 font-display text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                56
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#0B0D14] p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Uzantı Dosyası</div>
              <div className="mt-2 font-display text-3xl font-semibold text-slate-900 dark:text-white tabular-nums">
                21
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tool Grid */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Hızlı Başlat</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate(tool.id)}
                className="group flex flex-col items-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 text-left hover:border-indigo-500/70 transition-colors cursor-pointer"
              >
                <div className="flex w-full items-center justify-between mb-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
                </div>
                <div className="font-semibold text-[15px] text-slate-900 dark:text-white">
                  {tool.title}
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {tool.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sample Image OCR Tests */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Örnek Fotoğrafla OCR Testi
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aşağıdaki fotoğraflardan birine tıklayarak düzeni koruyan görsel çeviriyi anında deneyin.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('gorsel')}
            className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tümünü Aç
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {SAMPLE_IMAGES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelectSampleImage(sample.src)}
              className="group overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] text-left hover:border-indigo-500/70 transition-colors cursor-pointer"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
                <img
                  src={sample.src}
                  alt={sample.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>
              <div className="p-4">
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  {sample.title}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {sample.subtitle}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent History */}
      {recent.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="h-4.5 w-4.5 text-slate-400" />
              Son Çeviriler
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('gecmis')}
              className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Geçmişe Git
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522]">
            {recent.map((item) => (
              <div key={item.id} className="p-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 pr-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {item.detectedLangName} → {getLanguageName(item.targetLang)} ·{' '}
                    <span className="tabular-nums">
                      {new Date(item.createdAt).toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-sm font-medium text-slate-900 dark:text-white">
                    {item.translation}
                  </div>
                </div>
                <div className="text-xs text-slate-400 truncate max-w-[260px]">
                  {item.sourceText}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
