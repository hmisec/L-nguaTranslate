import { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FolderOpen,
  FolderOutput,
  HardDrive,
  Images,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  HistoryItem,
  ImageBlock,
  LANGUAGES,
  OCR_LANGUAGES,
  STYLE_OPTIONS,
  TranslationStyle,
  fileToDataUrl,
  getApiConfigHeaders,
  getLanguageName,
  renderTranslatedImageToBlob,
} from '../lib/languages';

type ItemStatus = 'pending' | 'processing' | 'done' | 'error';

interface BatchPhotoItem {
  id: string;
  file: File;
  name: string;
  originalUrl: string;
  status: ItemStatus;
  error?: string;
  detectedLangName?: string;
  extractedText?: string;
  translatedText?: string;
  engine?: string;
  blocks?: ImageBlock[];
  editedDataUrl?: string;
  editedBlob?: Blob;
}

interface BatchImageTranslatorSectionProps {
  defaultTargetLang: string;
  defaultStyle: TranslationStyle;
  onAddHistory: (entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>) => void;
}

function buildOutputFilename(originalName: string, index: number, targetLang: string, format: 'png' | 'jpeg'): string {
  const pad = String(index + 1).padStart(3, '0');
  const base = originalName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-\u00C0-\u024F]/g, '_').slice(0, 48) || 'gorsel';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  return `${pad}_${base}_${targetLang}.${ext}`;
}

export function BatchImageTranslatorSection({
  defaultTargetLang,
  defaultStyle,
  onAddHistory,
}: BatchImageTranslatorSectionProps) {
  const [items, setItems] = useState<BatchPhotoItem[]>([]);
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [ocrLang, setOcrLang] = useState('eng');
  const [style, setStyle] = useState<TranslationStyle>(defaultStyle);
  const [outputFormat, setOutputFormat] = useState<'png' | 'jpeg'>('png');
  const [useAiVision, setUseAiVision] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [filter, setFilter] = useState<'all' | 'done' | 'error' | 'pending'>('all');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [showOriginalInModal, setShowOriginalInModal] = useState(false);
  const [savingStatus, setSavingStatus] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  const stats = useMemo(() => {
    let done = 0;
    let error = 0;
    let processing = 0;
    let pending = 0;
    for (const it of items) {
      if (it.status === 'done') done++;
      else if (it.status === 'error') error++;
      else if (it.status === 'processing') processing++;
      else pending++;
    }
    return { total: items.length, done, error, processing, pending };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((it) => it.status === filter);
  }, [items, filter]);

  const previewItem = useMemo(
    () => items.find((it) => it.id === previewId) || null,
    [items, previewId]
  );

  function addFiles(fileList: FileList | File[]) {
    setErrorBanner(null);
    setSaveMessage(null);
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      setErrorBanner('Seçilen dosyalar arasında geçerli görsel (PNG, JPEG, WebP) bulunamadı.');
      return;
    }

    const mapped: BatchPhotoItem[] = incoming.slice(0, 250).map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      name: file.name,
      originalUrl: URL.createObjectURL(file),
      status: 'pending',
    }));

    setItems((prev) => [...prev, ...mapped].slice(0, 250));
  }

  function removeItem(id: string) {
    setItems((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target?.originalUrl) URL.revokeObjectURL(target.originalUrl);
      return prev.filter((x) => x.id !== id);
    });
    if (previewId === id) setPreviewId(null);
  }

  function clearAll() {
    cancelledRef.current = true;
    setIsRunning(false);
    setIsPaused(false);
    setItems((prev) => {
      prev.forEach((it) => {
        if (it.originalUrl) URL.revokeObjectURL(it.originalUrl);
      });
      return [];
    });
    setPreviewId(null);
    setSaveMessage(null);
    setErrorBanner(null);
  }

  async function processSingleItem(item: BatchPhotoItem): Promise<void> {
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, status: 'processing', error: undefined } : it))
    );

    try {
      const dataUrl = await fileToDataUrl(item.file);
      const res = await fetch('/api/gemini/image-translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getApiConfigHeaders(),
        },
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          targetLang,
          style,
          ocrLang,
          useAiVision,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Görsel çevirisi başarısız.');
      }

      const blocks: ImageBlock[] = Array.isArray(data.blocks) ? data.blocks : [];
      const rendered = await renderTranslatedImageToBlob(dataUrl, blocks, outputFormat, 0.94);

      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: 'done',
                detectedLangName: data.detectedLangName,
                extractedText: data.extractedText || '',
                translatedText: data.translatedText || '',
                engine: data.engine || '',
                blocks,
                editedDataUrl: rendered.dataUrl,
                editedBlob: rendered.blob,
              }
            : it
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bilinmeyen hata';
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'error', error: msg } : it))
      );
    }
  }

  async function startBatch(onlyFailed = false) {
    const queue = items.filter((it) => (onlyFailed ? it.status === 'error' : it.status === 'pending'));
    if (queue.length === 0) return;

    cancelledRef.current = false;
    pausedRef.current = false;
    setIsPaused(false);
    setIsRunning(true);
    setErrorBanner(null);
    setSaveMessage(null);

    let cursor = 0;
    const concurrency = 2;

    const worker = async () => {
      while (cursor < queue.length && !cancelledRef.current) {
        while (pausedRef.current && !cancelledRef.current) {
          await new Promise((r) => setTimeout(r, 250));
        }
        if (cancelledRef.current) break;
        const idx = cursor++;
        if (idx >= queue.length) break;
        await processSingleItem(queue[idx]);
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
    setIsRunning(false);

    if (!cancelledRef.current) {
      onAddHistory({
        type: 'batch_image',
        sourceText: `${queue.length} adet toplu fotoğraf`,
        translation: `${getLanguageName(targetLang)} diline otomatik çevrildi ve düzenlendi.`,
        sourceLang: ocrLang,
        detectedLangName: 'Toplu Görsel',
        targetLang,
        style,
      });
    }
  }

  async function handleBlockTextEdit(item: BatchPhotoItem, blockIdx: number, nextTranslated: string) {
    if (!item.blocks) return;
    const updatedBlocks = item.blocks.map((b, i) => (i === blockIdx ? { ...b, translated: nextTranslated } : b));
    const dataUrl = await fileToDataUrl(item.file);
    const rendered = await renderTranslatedImageToBlob(dataUrl, updatedBlocks, outputFormat, 0.94);

    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? {
              ...it,
              blocks: updatedBlocks,
              translatedText: updatedBlocks.map((b) => b.translated).join('\n'),
              editedDataUrl: rendered.dataUrl,
              editedBlob: rendered.blob,
            }
          : it
      )
    );
  }

  function buildReportText(doneItems: BatchPhotoItem[]): string {
    const lines = [
      `LINGUA AI — Toplu Fotoğraf Çeviri Raporu`,
      `Tarih: ${new Date().toLocaleString('tr-TR')}`,
      `Hedef Dil: ${getLanguageName(targetLang)} (${targetLang})`,
      `Toplam Çevrilen Fotoğraf: ${doneItems.length}`,
      '='.repeat(60),
      '',
    ];
    doneItems.forEach((it, idx) => {
      const outName = buildOutputFilename(it.name, idx, targetLang, outputFormat);
      lines.push(`[${idx + 1}] ${it.name} -> ${outName}`);
      lines.push(`Algılanan Dil: ${it.detectedLangName || '-'} | Motor: ${it.engine || '-'}`);
      lines.push(`Orijinal Metin:\n${it.extractedText || '(Metin algılanmadı)'}`);
      lines.push(`Çevrilen Metin:\n${it.translatedText || '(Metin algılanmadı)'}`);
      lines.push('-'.repeat(40));
    });
    return lines.join('\n');
  }

  // Seçenek 1: Tek bir ayrı ZIP dosyası olarak indir
  async function handleDownloadZip() {
    const doneItems = items.filter((it) => it.status === 'done' && it.editedBlob);
    if (doneItems.length === 0) {
      setErrorBanner('Kaydedilecek tamamlanmış fotoğraf bulunmuyor.');
      return;
    }

    setSavingStatus('ZIP dosyası hazırlanıyor...');
    setErrorBanner(null);
    setSaveMessage(null);
    try {
      const zip = new JSZip();
      const folderName = `cevrilen-fotograflar-${targetLang}`;
      const folder = zip.folder(folderName);
      if (!folder) throw new Error('ZIP klasörü oluşturulamadı.');

      doneItems.forEach((it, idx) => {
        if (it.editedBlob) {
          folder.file(buildOutputFilename(it.name, idx, targetLang, outputFormat), it.editedBlob);
        }
      });

      folder.file('ceviri-raporu.txt', buildReportText(doneItems));
      folder.file(
        'ceviri-raporu.json',
        JSON.stringify(
          doneItems.map((it, idx) => ({
            index: idx + 1,
            originalFile: it.name,
            outputFile: buildOutputFilename(it.name, idx, targetLang, outputFormat),
            detectedLang: it.detectedLangName,
            engine: it.engine,
            extractedText: it.extractedText,
            translatedText: it.translatedText,
          })),
          null,
          2
        )
      );

      const content = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      a.href = url;
      a.download = `lingua-ai-toplu-ceviri-${targetLang}-${stamp}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setSaveMessage(`${doneItems.length} fotoğraf tek bir ayrı ZIP dosyası içinde başarıyla indirildi.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'ZIP oluşturulurken hata oluştu.');
    } finally {
      setSavingStatus(null);
    }
  }

  // Seçenek 2: Bilgisayarda ayrı bir klasöre doğrudan kaydet (File System Access API)
  async function handleSaveToPickedDirectory() {
    const doneItems = items.filter((it) => it.status === 'done' && it.editedBlob);
    if (doneItems.length === 0) {
      setErrorBanner('Kaydedilecek tamamlanmış fotoğraf bulunmuyor.');
      return;
    }

    const picker = (window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      // Tarayıcı desteklemiyorsa otomatik olarak ZIP indirmeye yönlendir
      await handleDownloadZip();
      return;
    }

    setSavingStatus('Klasöre kaydediliyor...');
    setErrorBanner(null);
    setSaveMessage(null);
    try {
      const rootHandle = await picker({ mode: 'readwrite' });
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      const subFolderName = `LINGUA_AI_Ceviri_${targetLang.toUpperCase()}_${stamp}`;
      const subDir = await rootHandle.getDirectoryHandle(subFolderName, { create: true });

      for (let idx = 0; idx < doneItems.length; idx++) {
        const it = doneItems[idx];
        if (!it.editedBlob) continue;
        const fname = buildOutputFilename(it.name, idx, targetLang, outputFormat);
        const fileHandle = await subDir.getFileHandle(fname, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(it.editedBlob);
        await writable.close();
      }

      const reportHandle = await subDir.getFileHandle('ceviri-raporu.txt', { create: true });
      const reportWritable = await reportHandle.createWritable();
      await reportWritable.write(buildReportText(doneItems));
      await reportWritable.close();

      setSaveMessage(`${doneItems.length} fotoğraf seçtiğiniz konumda "${subFolderName}" adlı ayrı klasöre kaydedildi.`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : 'Klasöre kaydetme başarısız.');
      }
    } finally {
      setSavingStatus(null);
    }
  }

  // Seçenek 3: Uygulama / Yerel Sunucu Exports Klasörüne Kaydet
  async function handleSaveToServerFolder() {
    const doneItems = items.filter((it) => it.status === 'done' && it.editedDataUrl);
    if (doneItems.length === 0) {
      setErrorBanner('Kaydedilecek tamamlanmış fotoğraf bulunmuyor.');
      return;
    }

    setSavingStatus('Uygulama çıktı klasörüne kaydediliyor...');
    setErrorBanner(null);
    setSaveMessage(null);
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      const folderName = `toplu-ceviri-${targetLang}-${stamp}`;
      const payloadFiles = doneItems.map((it, idx) => ({
        filename: buildOutputFilename(it.name, idx, targetLang, outputFormat),
        dataUrl: it.editedDataUrl,
      }));
      payloadFiles.push({
        filename: 'ceviri-raporu.txt',
        dataUrl: undefined as unknown as string,
      });

      const res = await fetch('/api/batch/save-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folderName,
          files: [
            ...doneItems.map((it, idx) => ({
              filename: buildOutputFilename(it.name, idx, targetLang, outputFormat),
              dataUrl: it.editedDataUrl,
            })),
            {
              filename: 'ceviri-raporu.txt',
              textContent: buildReportText(doneItems),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sunucu klasörüne kaydedilemedi.');
      setSaveMessage(`${data.savedCount} dosya ayrı klasöre kaydedildi: ${data.folderPath}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Kayıt sırasında hata oluştu.');
    } finally {
      setSavingStatus(null);
    }
  }

  const progressPct = stats.total > 0 ? Math.round(((stats.done + stats.error) / stats.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Images className="h-6 w-6 text-indigo-500" />
            Toplu Fotoğraf Çevirisi ve Otomatik Düzenleme (100+ Görsel)
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Aynı anda 100’den fazla fotoğraf veya klasör yükleyin; tüm yazıları seçtiğiniz dile çevirip görsel üzerine otomatik yerleştirsin ve hepsini tek bir ayrı dosyada veya klasörde kaydetsin.
          </p>
        </div>
      </div>

      {/* Controls & Settings */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            accept="image/*"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
          >
            <Upload className="h-4 w-4 text-indigo-500" />
            Çoklu Fotoğraf Seç (100+)
          </button>

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
          >
            <FolderOpen className="h-4 w-4 text-cyan-500" />
            Klasör Yükle
          </button>

          <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

          <select
            value={ocrLang}
            onChange={(e) => setOcrLang(e.target.value)}
            aria-label="Görseldeki dil (OCR)"
            title="Görseldeki metnin dili (OCR)"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            {OCR_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                OCR: {l.name}
              </option>
            ))}
          </select>

          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            aria-label="Hedef dil"
            title="Çevrilecek hedef dil"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            {LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
              <option key={l.code} value={l.code}>
                Hedef: {l.name}
              </option>
            ))}
          </select>

          <select
            value={style}
            onChange={(e) => setStyle(e.target.value as TranslationStyle)}
            aria-label="Üslup"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            {STYLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Üslup: {opt.label}
              </option>
            ))}
          </select>

          <select
            value={outputFormat}
            onChange={(e) => setOutputFormat(e.target.value as 'png' | 'jpeg')}
            aria-label="Çıktı formatı"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="png">Kayıt: PNG (Kayıpsız)</option>
            <option value="jpeg">Kayıt: JPEG (Hafif)</option>
          </select>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={useAiVision}
              onChange={(e) => setUseAiVision(e.target.checked)}
              className="accent-indigo-600"
            />
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            AI Vision OCR (Gemini)
          </label>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {!isRunning ? (
              <button
                type="button"
                onClick={() => startBatch(false)}
                disabled={stats.pending === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-4 w-4" />
                Tümünü Çevir ve Düzenle ({stats.pending})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 cursor-pointer"
              >
                {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                {isPaused ? 'Devam Et' : 'Duraklat'}
              </button>
            )}

            {stats.error > 0 && !isRunning && (
              <button
                type="button"
                onClick={() => startBatch(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Hatalıları Yeniden Dene ({stats.error})
              </button>
            )}

            {items.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Listeyi Temizle
              </button>
            )}
          </div>

          {/* Save All Buttons */}
          {stats.done > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={Boolean(savingStatus)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Hepsini Tek ZIP Dosyasında Kaydet ({stats.done})
              </button>
              <button
                type="button"
                onClick={handleSaveToPickedDirectory}
                disabled={Boolean(savingStatus)}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                <FolderOutput className="h-3.5 w-3.5" />
                Ayrı Klasöre Kaydet (Cihaz)
              </button>
              <button
                type="button"
                onClick={handleSaveToServerFolder}
                disabled={Boolean(savingStatus)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                <HardDrive className="h-3.5 w-3.5" />
                Uygulama Klasörüne Kaydet
              </button>
            </div>
          )}
        </div>

        {/* Progress Bar */}
        {items.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                İlerleme: <strong className="text-slate-900 dark:text-white">{stats.done + stats.error} / {stats.total}</strong> ({progressPct}%)
                {stats.processing > 0 ? ` · ${stats.processing} görsel işleniyor...` : ''}
                {savingStatus ? ` · ${savingStatus}` : ''}
              </span>
              <span className="flex items-center gap-3">
                <span className="text-emerald-600 dark:text-emerald-400">Tamamlanan: {stats.done}</span>
                {stats.error > 0 && <span className="text-rose-500">Hatalı: {stats.error}</span>}
                <span>Bekleyen: {stats.pending}</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {errorBanner}
        </div>
      )}

      {saveMessage && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Dropzone or Grid */}
      {items.length === 0 ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111522] py-20 px-6 text-center cursor-pointer hover:border-indigo-500 transition-colors"
        >
          <Images className="h-10 w-10 text-indigo-500 mb-3" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            100+ fotoğrafı buraya sürükleyip bırakın veya tıklayıp seçin
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-lg">
            Tüm fotoğraflar sırayla OCR ile taranır, seçtiğiniz dile çevrilir, yazılar görsel üzerine otomatik yerleştirilir ve tek tıkla ayrı bir ZIP dosyasına veya klasöre kaydedilir.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Tümü (${stats.total})` },
                { id: 'done', label: `Tamamlananlar (${stats.done})` },
                { id: 'pending', label: `Bekleyenler (${stats.pending})` },
                { id: 'error', label: `Hatalılar (${stats.error})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  filter === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-[#111522] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filteredItems.map((it) => (
              <div
                key={it.id}
                className="group relative flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522]"
              >
                <div className="relative aspect-[4/3] bg-slate-100 dark:bg-[#0B0D14] overflow-hidden">
                  <img
                    src={it.editedDataUrl || it.originalUrl}
                    alt={it.name}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                  {it.status === 'processing' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 text-white text-xs font-medium gap-1.5">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Çevriliyor...
                    </div>
                  )}
                  <div className="absolute top-2 left-2">
                    {it.status === 'done' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <CheckCircle2 className="h-3 w-3" />
                        Hazır ({it.blocks?.length || 0})
                      </span>
                    )}
                    {it.status === 'error' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <AlertCircle className="h-3 w-3" />
                        Hata
                      </span>
                    )}
                    {it.status === 'pending' && (
                      <span className="inline-flex items-center rounded-full bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-200">
                        Bekliyor
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(it.id)}
                    aria-label="Görseli kaldır"
                    className="absolute top-2 right-2 rounded-full bg-slate-950/60 p-1 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-rose-600 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-white" title={it.name}>
                      {it.name}
                    </div>
                    {it.error ? (
                      <div className="mt-1 text-[11px] text-rose-500 line-clamp-2">{it.error}</div>
                    ) : it.translatedText ? (
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {it.translatedText}
                      </div>
                    ) : (
                      <div className="mt-1 text-[11px] text-slate-400">
                        {Math.round(it.file.size / 1024)} KB
                      </div>
                    )}
                  </div>

                  {it.status === 'done' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewId(it.id);
                        setShowOriginalInModal(false);
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      İncele & Düzenle
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Preview & Edit Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="max-h-[92vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {previewItem.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {previewItem.detectedLangName} → {getLanguageName(targetLang)} · Motor: {previewItem.engine}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOriginalInModal((v) => !v)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {showOriginalInModal ? 'Düzenlenen Çeviriyi Göster' : 'Orijinali Göster'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewId(null)}
                  aria-label="Kapat"
                  className="rounded-lg p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="grid md:grid-cols-[1.3fr_1fr] overflow-y-auto p-5 gap-5">
              <div className="rounded-xl bg-slate-100 dark:bg-[#0B0D14] p-2 flex items-center justify-center">
                <img
                  src={showOriginalInModal ? previewItem.originalUrl : previewItem.editedDataUrl || previewItem.originalUrl}
                  alt={previewItem.name}
                  className="max-h-[68vh] w-auto object-contain rounded-lg"
                />
              </div>

              <div className="space-y-3 overflow-y-auto max-h-[68vh] pr-1">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Algılanan Metin Blokları ({previewItem.blocks?.length || 0}) — Düzenleyebilirsiniz
                </div>
                {(previewItem.blocks || []).map((b, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-3 space-y-1.5"
                  >
                    <div className="text-[11px] text-slate-400">Orijinal: {b.original}</div>
                    <textarea
                      rows={2}
                      value={b.translated}
                      onChange={(e) => handleBlockTextEdit(previewItem, idx, e.target.value)}
                      className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
