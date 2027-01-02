import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Loader2, RefreshCw, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  AI_TONE_OPTIONS,
  AiTone,
  HistoryItem,
  ImageBlock,
  LANGUAGES,
  SAMPLE_IMAGES,
  TranslationStyle,
  drawTranslatedOverlay,
  getApiConfigHeaders,
  getLanguageName,
  loadApiConfig,
  saveApiConfig,
  urlToDataUrl,
} from '../lib/languages';
import { detectSpeechBubblesForOcr, type PreCropBubble } from '../lib/bubble-engine';

interface ImageResult {
  detectedLangCode: string;
  detectedLangName: string;
  extractedText: string;
  translatedText: string;
  blocks: ImageBlock[];
}

interface ImageTranslatorSectionProps {
  defaultTargetLang: string;
  defaultStyle: TranslationStyle;
  initialImageSrc?: string | null;
  onClearInitialImage: () => void;
  onAddHistory: (entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>) => void;
}

export function ImageTranslatorSection({
  defaultTargetLang,
  defaultStyle,
  initialImageSrc,
  onClearInitialImage,
  onAddHistory,
}: ImageTranslatorSectionProps) {
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [viewMode, setViewMode] = useState<'overlay' | 'side'>('overlay');
  const [showOriginalOverlay, setShowOriginalOverlay] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImageResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [smartBubbleDetect, setSmartBubbleDetect] = useState(true);
  const [skipWatermarks, setSkipWatermarks] = useState(true);
  const [useAiVision, setUseAiVision] = useState(false);
  const [contextCorrection, setContextCorrection] = useState<boolean>(() =>
    Boolean(loadApiConfig().contextCorrection)
  );
  const [aiTone, setAiTone] = useState<AiTone>(
    () => (loadApiConfig().aiTone as AiTone) || 'cizgi-roman-konusma'
  );
  const [retranslatingIdx, setRetranslatingIdx] = useState<number | null>(null);
  const [refiningAll, setRefiningAll] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialImageSrc) {
      urlToDataUrl(initialImageSrc)
        .then((data) => {
          setImageDataUrl(data);
          setResult(null);
          setError(null);
        })
        .catch((err) => setError(err.message))
        .finally(() => onClearInitialImage());
    }
  }, [initialImageSrc, onClearInitialImage]);

  useEffect(() => {
    if (result && imgRef.current && canvasRef.current && imgRef.current.complete) {
      drawTranslatedOverlay(imgRef.current, result.blocks, canvasRef.current);
    }
  }, [result, viewMode, imageDataUrl]);

  async function handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      setError('Lütfen geçerli bir görsel dosyası (PNG, JPEG, WebP) seçin.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageDataUrl(String(reader.result));
      setResult(null);
      setError(null);
    };
    reader.readAsDataURL(file);
  }

  async function handleLoadSample(src: string) {
    setError(null);
    setResult(null);
    try {
      const dataUrl = await urlToDataUrl(src);
      setImageDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Görsel yüklenemedi.');
    }
  }

  async function handleTranslateImage() {
    if (!imageDataUrl) {
      setError('Lütfen önce bir görsel yükleyin veya örneklerden birini seçin.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      let bubbles: PreCropBubble[] = [];
      if (smartBubbleDetect && !useAiVision) {
        try {
          const img = new Image();
          img.src = imageDataUrl;
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Görsel okunamadı.'));
          });
          bubbles = detectSpeechBubblesForOcr(img, { maxBubbles: 24 });
        } catch {
          bubbles = [];
        }
      }

      const res = await fetch('/api/gemini/image-translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...getApiConfigHeaders(),
        },
        body: JSON.stringify({
          imageDataUrl,
          targetLang,
          style: defaultStyle,
          skipWatermarks,
          useAiVision,
          bubbles,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Görsel çevirisi başarısız.');
      setResult(data);
      onAddHistory({
        type: 'image',
        sourceText: data.extractedText,
        translation: data.translatedText,
        sourceLang: data.detectedLangCode,
        detectedLangName: data.detectedLangName,
        targetLang,
        style: defaultStyle,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  }

  function handleDownloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'lingua-ai-gorsel-ceviri.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  function updateBlock(idx: number, patch: Partial<ImageBlock>) {
    setResult((prev) => {
      if (!prev) return prev;
      const nextBlocks = prev.blocks.map((b, i) => (i === idx ? { ...b, ...patch } : b));
      return {
        ...prev,
        blocks: nextBlocks,
        extractedText: nextBlocks.map((b) => b.original).join('\n'),
        translatedText: nextBlocks.map((b) => b.translated).join('\n'),
      };
    });
  }

  function deleteBlock(idx: number) {
    setResult((prev) => {
      if (!prev) return prev;
      const nextBlocks = prev.blocks.filter((_, i) => i !== idx);
      return {
        ...prev,
        blocks: nextBlocks,
        extractedText: nextBlocks.map((b) => b.original).join('\n'),
        translatedText: nextBlocks.map((b) => b.translated).join('\n'),
      };
    });
  }

  async function retranslateBlock(idx: number) {
    const srcText = result?.blocks[idx]?.original?.trim();
    if (!srcText) return;
    setRetranslatingIdx(idx);
    try {
      const res = await fetch('/api/gemini/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...getApiConfigHeaders(),
        },
        body: JSON.stringify({
          text: srcText,
          sourceLang: 'auto',
          targetLang,
          style: defaultStyle,
          detailed: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Yeniden çeviri başarısız.');
      updateBlock(idx, { translated: data.translation || srcText });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yeniden çeviri başarısız.');
    } finally {
      setRetranslatingIdx(null);
    }
  }

  function handleToggleContextCorrection(checked: boolean) {
    setContextCorrection(checked);
    const current = loadApiConfig();
    saveApiConfig({ ...current, contextCorrection: checked });
  }

  function handleChangeAiTone(nextTone: AiTone) {
    setAiTone(nextTone);
    const current = loadApiConfig();
    saveApiConfig({ ...current, aiTone: nextTone });
  }

  async function handleRefineAllWithAi() {
    if (!result || result.blocks.length === 0) return;
    setRefiningAll(true);
    setError(null);
    try {
      const cfg = { ...loadApiConfig(), aiTone, contextCorrection: true };
      const res = await fetch('/api/ai/refine-dialogue', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...getApiConfigHeaders(),
        },
        body: JSON.stringify({
          originals: result.blocks.map((b) => b.original),
          draftTranslations: result.blocks.map((b) => b.translated),
          targetLang,
          sourceLang: result.detectedLangCode || 'auto',
          style: defaultStyle,
          apiConfig: cfg,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI düzeltme başarısız.');
      const nextTranslations: string[] = Array.isArray(data.translations) ? data.translations : [];
      setResult((prev) => {
        if (!prev) return prev;
        const nextBlocks = prev.blocks.map((b, i) => ({
          ...b,
          translated: nextTranslations[i] && nextTranslations[i].trim() ? nextTranslations[i] : b.translated,
        }));
        return {
          ...prev,
          blocks: nextBlocks,
          translatedText: nextBlocks.map((b) => b.translated).join('\n'),
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI düzeltme sırasında hata oluştu.');
    } finally {
      setRefiningAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
          Görsel Çevirisi (OCR)
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Fotoğraf veya belge üzerindeki yazıları algılar, düzeni koruyarak doğrudan görsel üzerine yerleştirir ve yan yana karşılaştırma sunar.
        </p>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Görsel Yükle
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

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={smartBubbleDetect}
              onChange={(e) => setSmartBubbleDetect(e.target.checked)}
              className="accent-indigo-600"
            />
            Akıllı balon
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={skipWatermarks}
              onChange={(e) => setSkipWatermarks(e.target.checked)}
              className="accent-indigo-600"
            />
            Filigran atla
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={useAiVision}
              onChange={(e) => setUseAiVision(e.target.checked)}
              className="accent-indigo-600"
            />
            AI Vision OCR
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={contextCorrection}
              onChange={(e) => handleToggleContextCorrection(e.target.checked)}
              className="accent-indigo-600"
            />
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            AI Bağlam Düzeltme
          </label>

          <select
            value={aiTone}
            onChange={(e) => handleChangeAiTone(e.target.value as AiTone)}
            aria-label="Diyalog tonu"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            {AI_TONE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Ton: {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleTranslateImage}
            disabled={loading || !imageDataUrl}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {loading ? 'Analiz Ediliyor...' : 'OCR ile Çevir'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0D14] p-1">
            <button
              type="button"
              onClick={() => setViewMode('overlay')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                viewMode === 'overlay'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Üzerinde Göster
            </button>
            <button
              type="button"
              onClick={() => setViewMode('side')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                viewMode === 'side'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Yan Yana
            </button>
          </div>
          {result && (
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              PNG İndir
            </button>
          )}
        </div>
      </div>

      {/* Quick samples */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Örnek görsel dene:</span>
        {SAMPLE_IMAGES.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => handleLoadSample(sample.src)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
          >
            {sample.title}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Workspace */}
      {!imageDataUrl ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111522] py-20 px-6 text-center"
        >
          <Upload className="h-8 w-8 text-indigo-500 mb-3" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Fotoğrafı buraya sürükleyip bırakın
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Menü, tabela, belge, ekran görüntüsü veya afiş (PNG, JPEG, WebP)
          </p>
        </div>
      ) : viewMode === 'overlay' ? (
        <div className="max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {result
                ? `Yerinde Çeviri · ${result.detectedLangName} → ${getLanguageName(targetLang)} (${result.blocks.length} bölge)`
                : 'Orijinal Görsel (Çeviri doğrudan kelimelerin üzerine yerleşir)'}
            </span>
            {result && (
              <button
                type="button"
                onClick={() => setShowOriginalOverlay((v) => !v)}
                className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
              >
                {showOriginalOverlay ? 'Çeviriyi Göster' : 'Orijinali Göster'}
              </button>
            )}
          </div>
          <div className="relative overflow-hidden rounded-lg bg-slate-100 dark:bg-[#0B0D14]">
            <img
              ref={imgRef}
              src={imageDataUrl}
              alt="Orijinal görsel"
              onLoad={() => {
                if (result && imgRef.current && canvasRef.current) {
                  drawTranslatedOverlay(imgRef.current, result.blocks, canvasRef.current);
                }
              }}
              className={`w-full h-auto object-contain max-h-[580px] ${
                result && !showOriginalOverlay ? 'hidden' : 'block'
              }`}
            />
            {result && (
              <canvas
                ref={canvasRef}
                className={`w-full h-auto object-contain max-h-[580px] ${
                  showOriginalOverlay ? 'hidden' : 'block'
                }`}
              />
            )}
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs text-sm font-semibold text-white">
                Görseldeki kelimeler algılanıp {getLanguageName(targetLang)} diline çevriliyor...
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4">
            <div className="mb-2 text-xs text-slate-500 dark:text-slate-400">Orijinal Görsel</div>
            <img
              ref={imgRef}
              src={imageDataUrl}
              alt="Orijinal görsel"
              onLoad={() => {
                if (result && imgRef.current && canvasRef.current) {
                  drawTranslatedOverlay(imgRef.current, result.blocks, canvasRef.current);
                }
              }}
              className="w-full h-auto rounded-lg object-contain max-h-[540px]"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                {result
                  ? `Düzeni Koruyan Çeviri · ${result.detectedLangName} → ${getLanguageName(targetLang)} (${result.blocks.length} bölge)`
                  : 'Çevrilen Görsel'}
              </span>
            </div>
            {result ? (
              <canvas
                ref={canvasRef}
                className="w-full h-auto rounded-lg object-contain max-h-[540px]"
              />
            ) : (
              <div className="flex min-h-[260px] items-center justify-center rounded-lg bg-slate-50 dark:bg-[#0B0D14] text-sm text-slate-400 px-6 text-center">
                {loading
                  ? 'Görseldeki metinler OCR ile algılanıyor ve çevriliyor...'
                  : 'Çeviriyi oluşturmak için "OCR ile Çevir" düğmesine tıklayın.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Per-Bubble Editor */}
      {result && result.blocks.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Konuşma Kutucukları ({result.blocks.length}) — Anında Düzenleyin
            </div>
            <button
              type="button"
              onClick={() => void handleRefineAllWithAi()}
              disabled={refiningAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {refiningAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {refiningAll ? 'Düzeltiliyor...' : 'AI ile Düzelt'}
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {result.blocks.map((b, idx) => {
              const fontScale = Number((b.fontScale ?? 1).toFixed(2));
              const maskPad = b.maskPadding ?? 0;
              const bgOv = b.bgOverride || 'auto';
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      Kutucuk #{idx + 1} {b.isBubble ? '· Balon' : '· Metin'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void retranslateBlock(idx)}
                        disabled={retranslatingIdx === idx}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 disabled:opacity-50 cursor-pointer"
                      >
                        {retranslatingIdx === idx ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        Yeniden Çevir
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBlock(idx)}
                        aria-label="Kutucuğu kaldır"
                        className="inline-flex items-center rounded border border-rose-500/30 px-1.5 py-0.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={b.original}
                    onChange={(e) => updateBlock(idx, { original: e.target.value })}
                    className="w-full rounded-md border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-[#111522]/70 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300"
                  />
                  <textarea
                    rows={2}
                    value={b.translated}
                    onChange={(e) => updateBlock(idx, { translated: e.target.value })}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(idx, { fontScale: Math.max(0.55, Number((fontScale - 0.1).toFixed(2))) })
                        }
                        className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        A-
                      </button>
                      <span className="px-1.5 py-0.5 border-x border-slate-200 dark:border-slate-700 font-mono">
                        {Math.round(fontScale * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(idx, { fontScale: Math.min(1.75, Number((fontScale + 0.1).toFixed(2))) })
                        }
                        className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        A+
                      </button>
                    </div>
                    <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateBlock(idx, { maskPadding: Math.max(-2, maskPad - 1) })}
                        className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-1.5 py-0.5 border-x border-slate-200 dark:border-slate-700">
                        Temizle {maskPad >= 0 ? `+${maskPad}` : maskPad}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateBlock(idx, { maskPadding: Math.min(8, maskPad + 1) })}
                        className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <select
                      value={bgOv}
                      onChange={(e) =>
                        updateBlock(idx, { bgOverride: e.target.value as 'auto' | '#ffffff' | '#111827' })
                      }
                      aria-label="Balon arka plan rengi"
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-1.5 py-0.5 text-[11px]"
                    >
                      <option value="auto">Renk: Oto</option>
                      <option value="#ffffff">Renk: Beyaz</option>
                      <option value="#111827">Renk: Siyah</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => updateBlock(idx, { forceRect: !b.forceRect })}
                      className="rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 hover:border-indigo-500 cursor-pointer"
                    >
                      {b.forceRect ? 'Şekil: Kutu' : 'Şekil: Balon'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Extracted & Translated Text */}
      {result && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Çıkarılan Orijinal Metin
              </h3>
              <button
                type="button"
                onClick={() => handleCopy(result.extractedText)}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Kopyala
              </button>
            </div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {result.extractedText}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Çevrilen Metin
              </h3>
              <button
                type="button"
                onClick={() => handleCopy(result.translatedText)}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Kopyala
              </button>
            </div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100">
              {result.translatedText}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
