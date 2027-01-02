import { useEffect, useState } from 'react';
import {
  AppWindow,
  BookOpen,
  Crop,
  Download,
  FileText,
  Globe,
  History,
  Home,
  Image as ImageIcon,
  Images,
  Languages,
  Menu,
  Moon,
  Settings,
  Star,
  Sun,
  X,
} from 'lucide-react';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  HistoryItem,
  SectionId,
} from './lib/languages';
import { OverviewSection } from './components/OverviewSection';
import { TextTranslatorSection } from './components/TextTranslatorSection';
import { ImageTranslatorSection } from './components/ImageTranslatorSection';
import { BatchImageTranslatorSection } from './components/BatchImageTranslatorSection';
import { ScreenshotTranslatorSection } from './components/ScreenshotTranslatorSection';
import { WebpageTranslatorSection } from './components/WebpageTranslatorSection';
import { PdfTranslatorSection } from './components/PdfTranslatorSection';
import { DictionarySection } from './components/DictionarySection';
import { HistorySection } from './components/HistorySection';
import { SettingsSection } from './components/SettingsSection';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useLibreStatus } from './hooks/useLibreStatus';
import { useAuthSync } from './hooks/useAuthSync';
import { AccountControl } from '../packages/ui/src/index';

const HISTORY_STORAGE_KEY = 'lingua_ai_history_v1';
const SETTINGS_STORAGE_KEY = 'lingua_ai_settings_v1';

const NAV_ITEMS: Array<{ id: SectionId; label: string; icon: typeof Home }> = [
  { id: 'anasayfa', label: 'Ana Sayfa', icon: Home },
  { id: 'metin', label: 'Metin Çevirisi', icon: Languages },
  { id: 'gorsel', label: 'Görsel Çevirisi', icon: ImageIcon },
  { id: 'toplu-gorsel', label: 'Toplu Fotoğraf (100+)', icon: Images },
  { id: 'ekran', label: 'Ekran Görüntüsü', icon: Crop },
  { id: 'sayfa', label: 'Web Sayfası', icon: Globe },
  { id: 'pdf', label: 'PDF Çevirisi', icon: FileText },
  { id: 'sozluk', label: 'Kelime Sözlüğü', icon: BookOpen },
  { id: 'gecmis', label: 'Çeviri Geçmişi', icon: History },
  { id: 'favoriler', label: 'Favoriler', icon: Star },
  { id: 'ayarlar', label: 'Ayarlar', icon: Settings },
];

export default function App() {
  const [section, setSection] = useState<SectionId>(() => {
    try {
      const requested = new URLSearchParams(window.location.search).get('section') as SectionId | null;
      if (requested && NAV_ITEMS.some((n) => n.id === requested)) return requested;
    } catch {
      // ignore
    }
    return 'anasayfa';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingSampleSrc, setPendingSampleSrc] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const { isInstalled, isOnline, install } = usePwaInstall();
  const libre = useLibreStatus();

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // ignore
    }
  }, [history]);

  async function handleInstallApp() {
    const result = await install();
    if (result === 'unavailable') {
      setSection('ayarlar');
      setInstallNotice(
        'Edge veya Chrome adres çubuğundaki "Yükle" simgesine tıklayın ya da Ayarlar bölümünden Windows masaüstü paketini (.ZIP) indirin.'
      );
      setTimeout(() => setInstallNotice(null), 6500);
    }
  }

  const authSync = useAuthSync({
    settings,
    history,
    onApplySyncedState: (remoteSettings, mergedHistory) => {
      if (remoteSettings) setSettings(remoteSettings);
      setHistory(mergedHistory);
    },
  });

  function updateSettings(patch: Partial<AppSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void authSync.pushSettings(next);
      return next;
    });
  }

  function addHistory(entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>): HistoryItem {
    const item: HistoryItem = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      favorite: false,
    };
    if (settings.saveHistory) {
      setHistory((prev) => [item, ...prev].slice(0, 200));
      void authSync.pushHistoryItem(item);
    }
    return item;
  }

  function toggleFavorite(id: string) {
    setHistory((prev) => prev.map((i) => (i.id === id ? { ...i, favorite: !i.favorite } : i)));
    void authSync.pushToggleFavorite(id);
  }

  function deleteHistory(id: string) {
    setHistory((prev) => prev.filter((i) => i.id !== id));
    void authSync.pushDeleteHistory(id);
  }

  function clearHistory() {
    setHistory([]);
    void authSync.pushClearHistory();
  }

  function navigateTo(next: SectionId) {
    setSection(next);
    setMobileMenuOpen(false);
  }

  function handleSelectSampleImage(src: string) {
    setPendingSampleSrc(src);
    setSection('gorsel');
    setMobileMenuOpen(false);
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === section);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0D14] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:flex-col lg:shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0F121D] sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-cyan-500 text-white font-display font-bold text-sm">
            L
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            LINGUA AI
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 dark:border-slate-800/80 p-3 space-y-2">
          {!isInstalled && (
            <button
              type="button"
              onClick={handleInstallApp}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap cursor-pointer"
            >
              <AppWindow className="h-3.5 w-3.5" />
              Uygulama Olarak Yükle
            </button>
          )}
          <a
            href="/api/desktop/download"
            download="lingua-ai-windows-desktop.zip"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Windows Uygulaması (.ZIP)
          </a>
          <a
            href="/api/extension/download?target=firefox"
            download="lingua-ai-firefox.zip"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Tarayıcı Uzantısı (ZIP)
          </a>
          <button
            type="button"
            onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 whitespace-nowrap cursor-pointer"
          >
            {settings.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {settings.theme === 'dark' ? 'Açık Tema' : 'Koyu Tema'}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-white dark:bg-[#0F121D] border-r border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-lg font-bold tracking-tight">LINGUA AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Menüyü kapat"
                className="rounded-lg p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-3 flex-1 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      section === item.id
                        ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 glass-surface px-5 md:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menüyü aç"
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate whitespace-nowrap">
              LINGUA AI <span className="mx-1.5">/</span>{' '}
              <span className="font-medium text-slate-900 dark:text-white">
                {currentNav?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void libre.refresh(true)}
              title={libre.report?.message || 'LibreTranslate bağlantısını yeniden kontrol et'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                libre.state === 'connected'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : libre.state === 'checking'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  libre.state === 'connected'
                    ? 'bg-emerald-500'
                    : libre.state === 'checking'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-rose-500'
                }`}
              />
              <span className="hidden sm:inline">{libre.statusLabel}</span>
            </button>

            {!isInstalled && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 whitespace-nowrap cursor-pointer"
              >
                <AppWindow className="h-3.5 w-3.5" />
                Uygulamayı Kur
              </button>
            )}

            <AccountControl
              user={authSync.user}
              loading={authSync.loading}
              syncing={authSync.syncing}
              onSignIn={() => void authSync.signIn()}
              onSignOut={() => void authSync.signOut()}
            />

            <a
              href="/api/desktop/download"
              download="lingua-ai-windows-desktop.zip"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-white px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Windows (.ZIP)
            </a>
          </div>
        </header>

        <main className="flex-1 px-5 py-7 md:px-8 md:py-9 max-w-[1220px] w-full mx-auto">
          {section === 'anasayfa' && (
            <OverviewSection
              history={history}
              onNavigate={navigateTo}
              onSelectSampleImage={handleSelectSampleImage}
            />
          )}
          {section === 'metin' && (
            <TextTranslatorSection
              defaultTargetLang={settings.targetLang}
              defaultStyle={settings.style}
              libreState={libre.state}
              libreStatusLabel={libre.statusLabel}
              libreStatusMessage={libre.report?.message}
              libreLanguages={libre.languages}
              libreLanguagesError={libre.languagesError}
              onRefreshLibre={() => void libre.refresh(true)}
              onAddHistory={addHistory}
              onToggleFavorite={toggleFavorite}
            />
          )}
          {section === 'gorsel' && (
            <ImageTranslatorSection
              defaultTargetLang={settings.targetLang}
              defaultStyle={settings.style}
              initialImageSrc={pendingSampleSrc}
              onClearInitialImage={() => setPendingSampleSrc(null)}
              onAddHistory={addHistory}
            />
          )}
          {section === 'toplu-gorsel' && (
            <BatchImageTranslatorSection
              defaultTargetLang={settings.targetLang}
              defaultStyle={settings.style}
              onAddHistory={addHistory}
            />
          )}
          {section === 'ekran' && (
            <ScreenshotTranslatorSection
              defaultTargetLang={settings.targetLang}
              defaultStyle={settings.style}
              onAddHistory={addHistory}
            />
          )}
          {section === 'sayfa' && (
            <WebpageTranslatorSection
              defaultTargetLang={settings.targetLang}
              defaultStyle={settings.style}
              onAddHistory={addHistory}
            />
          )}
          {section === 'pdf' && (
            <PdfTranslatorSection
              defaultTargetLang={settings.targetLang}
              defaultStyle={settings.style}
              onAddHistory={addHistory}
            />
          )}
          {section === 'sozluk' && (
            <DictionarySection defaultTargetLang={settings.targetLang} />
          )}
          {section === 'gecmis' && (
            <HistorySection
              mode="history"
              items={history}
              onToggleFavorite={toggleFavorite}
              onDelete={deleteHistory}
              onClearAll={clearHistory}
            />
          )}
          {section === 'favoriler' && (
            <HistorySection
              mode="favorites"
              items={history}
              onToggleFavorite={toggleFavorite}
              onDelete={deleteHistory}
              onClearAll={clearHistory}
            />
          )}
          {section === 'ayarlar' && (
            <SettingsSection
              settings={settings}
              onUpdateSettings={updateSettings}
              libreStatus={libre.report}
              libreState={libre.state}
              onRefreshLibre={() => void libre.refresh(true)}
            />
          )}
        </main>
      </div>

      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-lg">
          <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
          Çevrimdışı mod — önbellek kullanılıyor
        </div>
      )}

      {libre.autoReconnectNotice && (
        <div className="fixed bottom-4 left-4 z-50 max-w-sm rounded-lg border border-emerald-500/40 bg-emerald-600 px-4 py-3 text-xs font-medium text-white shadow-xl">
          <div className="flex items-start gap-2.5">
            <span className="h-2 w-2 rounded-full bg-white mt-1 shrink-0" />
            <span>{libre.autoReconnectNotice}</span>
            <button
              type="button"
              onClick={libre.dismissNotice}
              aria-label="Kapat"
              className="text-emerald-100 hover:text-white shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {installNotice && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border border-indigo-500/30 bg-slate-900 px-4 py-3 text-xs leading-relaxed text-slate-100 shadow-xl">
          <div className="flex items-start gap-2.5">
            <AppWindow className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>{installNotice}</span>
            <button
              type="button"
              onClick={() => setInstallNotice(null)}
              aria-label="Kapat"
              className="text-slate-400 hover:text-white shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
