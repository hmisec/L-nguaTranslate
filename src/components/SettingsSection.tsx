import { useEffect, useState } from 'react';
import { AppWindow, Check, Copy, Cpu, Download, FileCode2, Loader2, Monitor, RefreshCw, Save, ShieldCheck, Sparkles } from 'lucide-react';
import {
  AI_TONE_OPTIONS,
  AiTone,
  AppSettings,
  DEFAULT_LOCAL_LIBRE_URL,
  LANGUAGES,
  RuntimeApiConfig,
  STYLE_OPTIONS,
  TranslationStyle,
  loadApiConfig,
  saveApiConfig,
} from '../lib/languages';
import { usePwaInstall } from '../hooks/usePwaInstall';
import type { LibreConnectionState, LibreStatusData } from '../hooks/useLibreStatus';

interface ExtFileMeta {
  name: string;
  size: number;
  isBinary: boolean;
}

interface HealthInfo {
  chain?: string[];
  deeplKeyCount?: number;
  geminiKeyCount?: number;
  openaiConfigured?: boolean;
  azureConfigured?: boolean;
  googleCloudConfigured?: boolean;
  googleFreeReady?: boolean;
  lingvaReady?: boolean;
  mymemoryKeyCount?: number;
  libreUrl?: string;
}

interface SettingsSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  libreStatus?: LibreStatusData | null;
  libreState?: LibreConnectionState;
  onRefreshLibre?: () => void;
}

export function SettingsSection({
  settings,
  onUpdateSettings,
  libreStatus,
  libreState = 'checking',
  onRefreshLibre,
}: SettingsSectionProps) {
  const [files, setFiles] = useState<ExtFileMeta[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('manifest.json');
  const [fileContent, setFileContent] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [apiConfig, setApiConfig] = useState<RuntimeApiConfig>(() => loadApiConfig());
  const [apiSaved, setApiSaved] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [testingLibre, setTestingLibre] = useState(false);
  const [testResult, setTestResult] = useState<LibreStatusData | null>(null);
  const [pwaTip, setPwaTip] = useState(false);
  const { isInstallable, isInstalled, isDesktopApp, install } = usePwaInstall();

  useEffect(() => {
    fetch('/api/extension/files')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.files)) setFiles(d.files);
      })
      .catch(() => {});
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => {});
  }, []);

  function updateApiConfig(patch: Partial<RuntimeApiConfig>) {
    setApiConfig((prev) => {
      const next = { ...prev, ...patch };
      saveApiConfig(next);
      return next;
    });
  }

  function handleSaveApiConfig() {
    saveApiConfig(apiConfig);
    setApiSaved(true);
    setTimeout(() => setApiSaved(false), 1800);
    onRefreshLibre?.();
  }

  async function handleTestLibre() {
    saveApiConfig(apiConfig);
    setTestingLibre(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/libre/status', { cache: 'no-store' });
      const data = (await res.json()) as LibreStatusData;
      setTestResult(data);
      onRefreshLibre?.();
    } catch {
      setTestResult({
        connected: false,
        state: 'disconnected',
        message: 'Arka uç bağlantı testi sırasında hata oluştu.',
        baseUrl: apiConfig.libreUrl || DEFAULT_LOCAL_LIBRE_URL,
        keyConfigured: Boolean(apiConfig.libreKey),
        languagesCount: 0,
        enTrSupported: false,
        trEnSupported: false,
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setTestingLibre(false);
    }
  }

  useEffect(() => {
    if (!selectedFile) return;
    setLoadingFile(true);
    fetch(`/api/extension/file?name=${encodeURIComponent(selectedFile)}`)
      .then((r) => r.json())
      .then((d) => setFileContent(d.content || ''))
      .catch(() => setFileContent('Dosya içeriği okunamadı.'))
      .finally(() => setLoadingFile(false));
  }, [selectedFile]);

  async function handleCopyCode() {
    await navigator.clipboard.writeText(fileContent);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1400);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
          Ayarlar ve Uzantı Paketi
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Çeviri tercihlerinizi yönetin, Firefox veya Chrome ZIP paketini indirin ve kaynak dosyalarını inceleyin.
        </p>
      </div>

      {/* Download & Install Instructions */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Kurulabilir Tarayıcı Uzantısı Paketleri
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              İki tarayıcı için de doğrulanmış Manifest V3 yapısında tek tıkla indirilebilir arşiv.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/api/extension/download?target=firefox"
              download="lingua-ai-firefox.zip"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Firefox ZIP İndir
            </a>
            <a
              href="/api/extension/download?target=chrome"
              download="lingua-ai-chrome.zip"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-900 dark:text-white hover:border-indigo-500 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Chrome ZIP İndir
            </a>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2 border-t border-slate-100 dark:border-slate-800 pt-5">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Mozilla Firefox Kurulumu
            </h3>
            <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <li><code className="font-mono text-xs">lingua-ai-firefox.zip</code> dosyasını bir klasöre çıkartın.</li>
              <li>Firefox adres çubuğuna <code className="font-mono text-xs">about:debugging#/runtime/this-firefox</code> yazın.</li>
              <li><strong>Geçici Eklenti Yükle...</strong> düğmesine tıklayın ve klasördeki <code className="font-mono text-xs">manifest.json</code> dosyasını seçin.</li>
              <li>Uzantı içindeki <strong>Ayarlar</strong> sekmesinden LibreTranslate sunucu adresinizi (ör. <code className="font-mono text-xs">http://127.0.0.1:5000</code> veya <code className="font-mono text-xs">https://libretranslate.com</code>) tanımlayın.</li>
            </ol>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Google Chrome / Edge / Brave Kurulumu
            </h3>
            <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <li><code className="font-mono text-xs">lingua-ai-chrome.zip</code> dosyasını bir klasöre çıkartın.</li>
              <li>Adres çubuğuna <code className="font-mono text-xs">chrome://extensions</code> yazın.</li>
              <li>Sağ üstteki <strong>Geliştirici modu</strong> anahtarını açın.</li>
              <li><strong>Paketlenmemiş öğe yükle</strong> düğmesiyle klasörü seçin.</li>
            </ol>
          </div>
        </div>
      </div>

      {/* Multi-Provider Automatic Fallback Chain Guide */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Otomatik Çoklu API Geçiş Zinciri (DeepL → MyMemory → LibreTranslate)
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              LINGUA AI her zaman en kaliteli çeviri motorundan başlar. Bir anahtarın kotası dolduğunda (456/429/403) otomatik olarak sıradaki anahtara veya motora geçer. Tüm anahtarlarınız cihazınızda <strong>AES-GCM 256-bit</strong> ile şifrelenir.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-4 border-t border-slate-100 dark:border-slate-800 pt-5">
          <div className="space-y-1.5">
            <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400">01. En İyi Çeviri</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">DeepL API (Free/Pro)</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              İlk sırada denenir; ücretsiz planda aylık 500.000 karakter verir. Birden fazla anahtar eklerseniz biri bitince otomatik diğerine geçer.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400">02. Ücretsiz Yedek</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">MyMemory API</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              DeepL anahtarı yoksa veya kotası dolduysa devreye girer. API anahtarı veya e-posta adresiyle günlük 50.000 karaktere kadar çalışır.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400">03. Kotasız Son Yedek</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">LibreTranslate + Tesseract</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Tüm kotalar bittiğinde yerel Docker LibreTranslate (<code className="font-mono">http://127.0.0.1:5000</code>) ve gömülü Tesseract.js OCR kesintisiz devam eder.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400">04. Şifreli Kasa</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">AES-GCM 256-bit</div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Rastgele 16B salt + 12B IV ve <strong>PBKDF2 (100.000 tur)</strong> ile şifrelenerek yalnızca cihazınızdaki <code>browser.storage.local</code> alanında saklanır.
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-[#0B0D14] border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs font-mono text-slate-600 dark:text-slate-300 overflow-x-auto">
          1. DeepL → 2. OpenAI (GPT-4o) → 3. Gemini → 4. Azure → 5. Google Cloud → 6. Google Translate (Ücretsiz) → 7. Lingva → 8. MyMemory → 9. LibreTranslate
        </div>
      </div>

      {/* Interactive Translation API & Engine Configuration */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Yerel LibreTranslate ve İsteğe Bağlı API Ayarları
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Varsayılan motor yerel Docker <strong>LibreTranslate</strong> (<code className="font-mono text-xs">{DEFAULT_LOCAL_LIBRE_URL}</code>) servisidir. Bulut yedeği kapalıyken çeviri metinleriniz üçüncü taraf servislere gönderilmez.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestLibre}
              disabled={testingLibre}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:border-indigo-500 disabled:opacity-50 cursor-pointer"
            >
              {testingLibre ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Bağlantıyı Test Et
            </button>
            <button
              type="button"
              onClick={handleSaveApiConfig}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              {apiSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {apiSaved ? 'Kaydedildi' : 'Ayarları Kaydet'}
            </button>
          </div>
        </div>

        {(testResult || libreStatus) && (
          <div
            className={`rounded-lg border px-4 py-3 text-xs leading-relaxed ${
              (testResult || libreStatus)?.connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div className="font-semibold">
              {libreState === 'checking' && !testResult
                ? 'LibreTranslate bağlantısı kontrol ediliyor...'
                : (testResult || libreStatus)?.message}
            </div>
            {(testResult || libreStatus)?.connected && (
              <div className="mt-1 opacity-85">
                Adres: <code className="font-mono">{(testResult || libreStatus)?.baseUrl}</code> ·{' '}
                {(testResult || libreStatus)?.languagesCount} dil · EN→TR:{' '}
                {(testResult || libreStatus)?.enTrSupported ? 'Hazır' : 'Bulunamadı'} · TR→EN:{' '}
                {(testResult || libreStatus)?.trEnSupported ? 'Hazır' : 'Bulunamadı'}
              </div>
            )}
          </div>
        )}

        <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] px-4 py-3 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(apiConfig.allowCloudFallback)}
            onChange={(e) => setApiConfig({ ...apiConfig, allowCloudFallback: e.target.checked })}
            className="mt-0.5 accent-indigo-600"
          />
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              İsteğe bağlı bulut yedek motorlarına izin ver (Varsayılan: Kapalı)
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Kapalıyken tüm çeviri istekleri yalnızca yerel LibreTranslate adresine gider; üçüncü taraf API kullanılmaz.
            </div>
          </div>
        </label>

        {/* Roman & Diyalog Yapay Zeka Tonu ve Bağlam Düzeltme */}
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 dark:bg-[#0B0D14] p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Roman &amp; Diyalog Yapay Zeka Tonu ve Bağlam Düzeltme
                </h3>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Çizgi roman, webtoon ve romanlardaki konuşma balonlarını ham makine çevirisi yerine sahne bağlamına göre doğal, akıcı ve doğru karakter tonuyla yeniden yazar; bozuk OCR harflerini onarır.
                  {health?.geminiKeyCount
                    ? ` (Sunucu AI anahtarı hazır: ${health.geminiKeyCount})`
                    : ' (Kullanmak için aşağıda Gemini API anahtarı tanımlayın)'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={apiConfig.novelMode !== false}
                onChange={(e) => updateApiConfig({ novelMode: e.target.checked })}
                className="mt-0.5 accent-indigo-600"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Roman ve çizgi roman diyalog modu
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Özel isimleri korur, konuşma balonlarını kısa ve doğal tutar.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-indigo-500/30 bg-white dark:bg-[#111522] px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(apiConfig.contextCorrection)}
                onChange={(e) => updateApiConfig({ contextCorrection: e.target.checked })}
                className="mt-0.5 accent-indigo-600"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  AI Bağlam &amp; OCR Düzeltme (Otomatik Son-Edit)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Kapalıyken yalnızca yerel LibreTranslate çalışır. Açıkken taslak çeviri ve OCR hataları sahne bağlamında düzeltilir.
                </div>
              </div>
            </label>
          </div>

          <div className="grid gap-3 md:grid-cols-[260px_1fr]">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Özel Yapay Zeka Tonu
              </label>
              <select
                value={apiConfig.aiTone || 'cizgi-roman-konusma'}
                onChange={(e) => updateApiConfig({ aiTone: e.target.value as AiTone })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {AI_TONE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.hint}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Karakter / Terim / Üslup Notu (İsteğe bağlı)
              </label>
              <textarea
                rows={2}
                maxLength={600}
                placeholder="Örn: Victoria resmi konuşsun, Marty samimi. Karakter isimlerini ve özel terimleri çevirme."
                value={apiConfig.customGlossaryPrompt || ''}
                onChange={(e) => updateApiConfig({ customGlossaryPrompt: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 border-t border-slate-100 dark:border-slate-800 pt-5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Öncelikli Çeviri Motoru
            </label>
            <select
              value={apiConfig.preferredEngine || 'libretranslate'}
              onChange={(e) => setApiConfig({ ...apiConfig, preferredEngine: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="libretranslate">LibreTranslate — Yerel Docker (Varsayılan)</option>
              <option value="auto">Otomatik Zincir (Bulut izni gerekir)</option>
              <option value="deepl">DeepL API</option>
              <option value="openai">OpenAI / Groq / OpenRouter</option>
              <option value="gemini">Google Gemini</option>
              <option value="azure">Microsoft Azure Translator</option>
              <option value="google_cloud">Google Cloud Translation</option>
              <option value="google_free">Google Translate (Anahtarsız)</option>
              <option value="lingva">Lingva Translate (Anahtarsız)</option>
              <option value="mymemory">MyMemory API</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              DeepL API Anahtarları {health?.deeplKeyCount ? `(Sunucu: ${health.deeplKeyCount})` : ''}
            </label>
            <input
              type="password"
              placeholder="Virgülle birden fazla anahtar..."
              value={(apiConfig.deeplKeys || []).join(', ')}
              onChange={(e) =>
                setApiConfig({
                  ...apiConfig,
                  deeplKeys: e.target.value.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Gemini API Anahtarı (Metin + AI Vision OCR) {health?.geminiKeyCount ? `(Sunucu: ${health.geminiKeyCount})` : ''}
            </label>
            <input
              type="password"
              placeholder="AIza..."
              value={(apiConfig.geminiKeys || []).join(', ')}
              onChange={(e) =>
                setApiConfig({
                  ...apiConfig,
                  geminiKeys: e.target.value.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              OpenAI / Groq / OpenRouter API Anahtarı
            </label>
            <input
              type="password"
              placeholder="sk-..."
              value={apiConfig.openaiKey || ''}
              onChange={(e) => setApiConfig({ ...apiConfig, openaiKey: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              OpenAI Base URL & Model
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="https://api.openai.com/v1"
                value={apiConfig.openaiBaseUrl || ''}
                onChange={(e) => setApiConfig({ ...apiConfig, openaiBaseUrl: e.target.value })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                placeholder="gpt-4o-mini"
                value={apiConfig.openaiModel || ''}
                onChange={(e) => setApiConfig({ ...apiConfig, openaiModel: e.target.value })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Microsoft Azure Translator (Key + Bölge)
            </label>
            <div className="grid grid-cols-[1.5fr_1fr] gap-2">
              <input
                type="password"
                placeholder="Azure Key"
                value={apiConfig.azureKey || ''}
                onChange={(e) => setApiConfig({ ...apiConfig, azureKey: e.target.value })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                placeholder="global / westeurope"
                value={apiConfig.azureRegion || ''}
                onChange={(e) => setApiConfig({ ...apiConfig, azureRegion: e.target.value })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Google Cloud Translation Key
            </label>
            <input
              type="password"
              placeholder="İsteğe bağlı Cloud API Key"
              value={apiConfig.googleCloudKey || ''}
              onChange={(e) => setApiConfig({ ...apiConfig, googleCloudKey: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              MyMemory (API Key veya E-posta)
            </label>
            <input
              type="text"
              placeholder="ornek@mail.com"
              value={(apiConfig.mymemoryKeys || []).join(', ')}
              onChange={(e) =>
                setApiConfig({
                  ...apiConfig,
                  mymemoryKeys: e.target.value.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              LibreTranslate Sunucu URL (Yerel Docker)
            </label>
            <input
              type="text"
              placeholder={health?.libreUrl || DEFAULT_LOCAL_LIBRE_URL}
              value={apiConfig.libreUrl || ''}
              onChange={(e) => setApiConfig({ ...apiConfig, libreUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              LibreTranslate API Anahtarı (İsteğe bağlı)
            </label>
            <input
              type="password"
              placeholder="Yerel Docker için boş bırakın"
              value={apiConfig.libreKey || ''}
              onChange={(e) => setApiConfig({ ...apiConfig, libreKey: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Preferences & Privacy */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Genel Tercihler
          </h2>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Görünüm Teması
            </label>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0D14] p-1 w-fit">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer ${
                  settings.theme === 'dark'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                Koyu Tema
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer ${
                  settings.theme === 'light'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                Açık Tema
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Varsayılan Hedef Dil
            </label>
            <select
              value={settings.targetLang}
              onChange={(e) => onUpdateSettings({ targetLang: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Varsayılan Çeviri Üslubu
            </label>
            <select
              value={settings.style}
              onChange={(e) => onUpdateSettings({ style: e.target.value as TranslationStyle })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} — {opt.hint}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-emerald-500" />
            Gizlilik ve Kısayollar
          </h2>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.saveHistory}
              onChange={(e) => onUpdateSettings({ saveHistory: e.target.checked })}
              className="mt-1 accent-indigo-600"
            />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Çeviri geçmişini yerel olarak kaydet
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Yalnızca kendi tarayıcınızda tutulur; sunucuya kaydedilmez.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showFloatingButton}
              onChange={(e) => onUpdateSettings({ showFloatingButton: e.target.checked })}
              className="mt-1 accent-indigo-600"
            />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Metin seçiminde yüzen çeviri düğmesi
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Tarayıcı uzantısında seçili kelimelerin yanında hızlı çeviri düğmesi gösterir.
              </div>
            </div>
          </label>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-white">Uzantı Klavye Kısayolları</div>
            <div className="flex justify-between">
              <span>Hızlı Çeviri Panelini Aç</span>
              <code className="font-mono text-slate-500 dark:text-slate-400">Alt+T</code>
            </div>
            <div className="flex justify-between">
              <span>Ekran Bölgesi Seç ve Çevir</span>
              <code className="font-mono text-slate-500 dark:text-slate-400">Alt+S</code>
            </div>
            <div className="flex justify-between">
              <span>Tüm Sayfayı Çevir / Geri Al</span>
              <code className="font-mono text-slate-500 dark:text-slate-400">Alt+P</code>
            </div>
          </div>
        </div>
      </div>

      {/* Windows Desktop App Card */}
      <div className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#111522] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-cyan-500 text-white shrink-0">
              <Monitor className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Windows Masaüstü Uygulaması (Ekstra)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Tarayıcı uzantısına ek olarak LINGUA AI’yı Windows 10/11’de bağımsız uygulama penceresi, Başlat Menüsü ve Görev Çubuğu simgesiyle kullanın.
              </p>
            </div>
          </div>
          {isInstalled && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              {isDesktopApp ? 'Masaüstü Modunda Açık' : 'Uygulama Olarak Kurulu'}
            </span>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                1. Hızlı Kurulum (Edge / Chrome)
              </div>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Ekstra dosya veya Node.js gerekmeden saniyeler içinde Windows Başlat Menüsü ve Görev Çubuğuna ekler.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={async () => {
                  const res = await install();
                  if (res === 'unavailable') setPwaTip(true);
                }}
                disabled={isInstalled}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer disabled:cursor-default"
              >
                <AppWindow className="h-3.5 w-3.5" />
                {isInstalled ? 'Zaten Kurulu' : isInstallable ? "Windows'a Şimdi Yükle" : 'Kurulum Adımlarını Göster'}
              </button>
              {pwaTip && !isInstalled && (
                <p className="mt-2.5 text-[11px] leading-relaxed text-indigo-700 dark:text-indigo-300">
                  Edge veya Chrome adres çubuğunun sağındaki <strong>“Yükle”</strong> simgesine tıklayın (ya da <strong>Menü → Uygulamalar → Bu siteyi uygulama olarak yükle</strong>).
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                2. Bağımsız Windows Paketi (.BAT &amp; .EXE)
              </div>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Tek tıkla açılan <strong>LINGUA-AI-Baslat.bat</strong>, gerçek kurulum/taşınabilir dosya üreten <strong>LINGUA-AI-EXE-Olustur.bat</strong> ve sistem tepsili Electron yapısını içerir.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/desktop/download"
                download="lingua-ai-windows-desktop.zip"
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                Windows Paketini İndir (.ZIP)
              </a>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Çıktılar: Belgeler\LINGUA-AI-Ciktilar
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Extension Source Code Inspector */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <FileCode2 className="h-4 w-4 text-indigo-500" />
            Uzantı Kaynak Dosyaları (extension/)
          </div>
          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCode ? 'Kopyalandı' : 'Kodu Kopyala'}
          </button>
        </div>

        <div className="grid md:grid-cols-[240px_1fr]">
          <div className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-2 max-h-[420px] overflow-y-auto">
            {files
              .filter((f) => !f.isBinary)
              .map((f) => (
                <button
                  key={f.name}
                  type="button"
                  onClick={() => setSelectedFile(f.name)}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-xs font-mono cursor-pointer ${
                    selectedFile === f.name
                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="truncate">{f.name}</span>
                  <span className="ml-2 text-[10px] opacity-60 tabular-nums shrink-0">
                    {Math.max(1, Math.round(f.size / 1024))}KB
                  </span>
                </button>
              ))}
          </div>

          <pre className="p-4 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-auto max-h-[420px] bg-white dark:bg-[#0E111B]">
            {loadingFile ? 'Yükleniyor...' : fileContent}
          </pre>
        </div>
      </div>
    </div>
  );
}
