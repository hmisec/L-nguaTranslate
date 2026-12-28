import { useEffect, useRef, useState } from 'react';
import { Copy, Crop, Loader2, Monitor, Upload } from 'lucide-react';
import {
  HistoryItem,
  LANGUAGES,
  SAMPLE_IMAGES,
  TranslationStyle,
  getLanguageName,
  urlToDataUrl,
} from '../lib/languages';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ScreenshotTranslatorSectionProps {
  defaultTargetLang: string;
  defaultStyle: TranslationStyle;
  onAddHistory: (entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>) => void;
}

export function ScreenshotTranslatorSection({
  defaultTargetLang,
  defaultStyle,
  onAddHistory,
}: ScreenshotTranslatorSectionProps) {
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [croppedPreview, setCroppedPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    detectedLangName: string;
    extractedText: string;
    translatedText: string;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    urlToDataUrl(SAMPLE_IMAGES[2].src)
      .then((d) => setSourceImage(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = () => {
            setSourceImage(String(reader.result));
            setCrop(null);
            setCroppedPreview(null);
            setResult(null);
            setError(null);
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  async function handleCaptureScreen() {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setError('Bu tarayıcı sekme ekran yakalama özelliğini desteklemiyor. Görseli Ctrl+V ile yapıştırabilir veya dosya yükleyebilirsiniz.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      setSourceImage(canvas.toDataURL('image/png'));
      setCrop(null);
      setCroppedPreview(null);
      setResult(null);
    } catch {
      setError('Ekran yakalama iptal edildi veya izin verilmedi.');
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!stageRef.current || !imgRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setStartPt({ x, y });
    setCrop({ x, y, w: 0, h: 0 });
    setDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !startPt || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const cx = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const cy = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setCrop({
      x: Math.min(startPt.x, cx),
      y: Math.min(startPt.y, cy),
      w: Math.abs(cx - startPt.x),
      h: Math.abs(cy - startPt.y),
    });
  }

  function handlePointerUp() {
    setDragging(false);
    setStartPt(null);
  }

  async function handleTranslateSelection() {
    if (!sourceImage || !imgRef.current) return;
    setError(null);
    setLoading(true);
    try {
      let dataToSend = sourceImage;
      if (crop && crop.w > 16 && crop.h > 16 && stageRef.current) {
        const imgEl = imgRef.current;
        const dispRect = imgEl.getBoundingClientRect();
        const stageRect = stageRef.current.getBoundingClientRect();
        const offsetX = dispRect.left - stageRect.left;
        const offsetY = dispRect.top - stageRect.top;
        const scaleX = imgEl.naturalWidth / dispRect.width;
        const scaleY = imgEl.naturalHeight / dispRect.height;

        const sx = Math.max(0, (crop.x - offsetX) * scaleX);
        const sy = Math.max(0, (crop.y - offsetY) * scaleY);
        const sw = Math.min(imgEl.naturalWidth - sx, Math.max(12, crop.w * scaleX));
        const sh = Math.min(imgEl.naturalHeight - sy, Math.max(12, crop.h * scaleY));

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(sw);
        canvas.height = Math.round(sh);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(imgEl, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        dataToSend = canvas.toDataURL('image/png');
        setCroppedPreview(dataToSend);
      } else {
        setCroppedPreview(sourceImage);
      }

      const res = await fetch('/api/gemini/image-translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: dataToSend,
          targetLang,
          style: defaultStyle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bölge çevirisi başarısız.');
      setResult({
        detectedLangName: data.detectedLangName,
        extractedText: data.extractedText,
        translatedText: data.translatedText,
      });
      onAddHistory({
        type: 'screenshot',
        sourceText: data.extractedText,
        translation: data.translatedText,
        sourceLang: data.detectedLangCode,
        detectedLangName: data.detectedLangName,
        targetLang,
        style: defaultStyle,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
          Ekran Görüntüsü Çevirisi
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Ekranı yakalayın, Ctrl+V ile ekran görüntüsü yapıştırın veya görsel üzerinde fareyle bölge seçip çevirin.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4">
        <button
          type="button"
          onClick={handleCaptureScreen}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 cursor-pointer"
        >
          <Monitor className="h-4 w-4" />
          Ekran Yakala
        </button>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const r = new FileReader();
            r.onload = () => {
              setSourceImage(String(r.result));
              setCrop(null);
              setCroppedPreview(null);
              setResult(null);
            };
            r.readAsDataURL(f);
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
        >
          <Upload className="h-4 w-4" />
          Görsel Seç
        </button>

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
          onClick={handleTranslateSelection}
          disabled={loading || !sourceImage}
          className="inline-flex items-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crop className="h-4 w-4" />}
          {loading ? 'Çevriliyor...' : crop && crop.w > 16 ? 'Seçili Bölgeyi Çevir' : 'Tüm Görseli Çevir'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Bölge seçmek için görsel üzerinde sürükleyin (Ctrl+V ile yapıştırılabilir)</span>
            {crop && crop.w > 10 && (
              <button
                type="button"
                onClick={() => setCrop(null)}
                className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Seçimi Temizle
              </button>
            )}
          </div>
          {sourceImage && (
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="relative overflow-hidden rounded-lg bg-slate-100 dark:bg-[#0B0D14] select-none cursor-crosshair crop-grid"
            >
              <img
                ref={imgRef}
                src={sourceImage}
                alt="Ekran görüntüsü önizleme"
                draggable={false}
                className="block w-full h-auto max-h-[480px] object-contain mx-auto pointer-events-none"
              />
              {crop && crop.w > 2 && crop.h > 2 && (
                <div
                  style={{
                    left: `${crop.x}px`,
                    top: `${crop.y}px`,
                    width: `${crop.w}px`,
                    height: `${crop.h}px`,
                  }}
                  className="absolute border-2 border-cyan-400 bg-cyan-400/15 pointer-events-none"
                />
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Bölge Çeviri Sonucu
          </h3>
          {croppedPreview && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-2">
              <img
                src={croppedPreview}
                alt="Seçilen bölge"
                className="max-h-40 w-auto mx-auto rounded object-contain"
              />
            </div>
          )}
          {result ? (
            <div className="space-y-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {result.detectedLangName} → {getLanguageName(targetLang)}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                  <span>Çevrilen Metin</span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(result.translatedText)}
                    className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> Kopyala
                  </button>
                </div>
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100 rounded-lg bg-slate-50 dark:bg-[#0B0D14] p-3 border border-slate-200 dark:border-slate-800">
                  {result.translatedText}
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs text-slate-500">Algılanan Orijinal Metin</div>
                <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {result.extractedText}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-sm text-slate-400 py-8">
              Soldaki görsel üzerinde bir bölge seçin ve çeviri düğmesine tıklayın.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
