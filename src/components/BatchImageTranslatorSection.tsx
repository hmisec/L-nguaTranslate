import { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FolderCheck,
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
  AI_TONE_OPTIONS,
  AiTone,
  HistoryItem,
  ImageBlock,
  LANGUAGES,
  OCR_LANGUAGES,
  STYLE_OPTIONS,
  TranslationStyle,
  fileToDataUrl,
  getApiConfigHeaders,
  getLanguageName,
  loadApiConfig,
  renderTranslatedImageToBlob,
  saveApiConfig,
} from '../lib/languages';
import { detectSpeechBubblesForOcr, type PreCropBubble } from '../lib/bubble-engine';

async function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Görsel belleğe yüklenemedi.'));
  });
  return img;
}

type ItemStatus = 'pending' | 'processing' | 'done' | 'error';
type OutputFormatOption = 'original' | 'png' | 'jpeg' | 'webp';

const MAX_BATCH_FILES = 1000;
const OUTPUT_DIR_STORAGE_KEY = 'lingua_ai_output_dir_v1';

interface BatchPhotoItem {
  id: string;
  file: File;
  name: string;
  outputName: string;
  originalUrl: string;
  status: ItemStatus;
  savedToFolder?: boolean;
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

function sanitizeKeepUnicodeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\.+$/g, '')
    .trim();
  return cleaned || 'gorsel';
}

function detectRenderFormat(file: File, chosen: OutputFormatOption): 'png' | 'jpeg' | 'webp' {
  if (chosen !== 'original') return chosen;
  const mime = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (mime === 'image/jpeg' || ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (mime === 'image/webp' || ext === 'webp') return 'webp';
  return 'png';
}

function computeOutputName(
  originalName: string,
  index: number,
  targetLang: string,
  formatOption: OutputFormatOption,
  keepOriginalName: boolean,
  usedNames: Set<string>
): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const rawExt = dotIdx > 0 ? originalName.slice(dotIdx + 1).toLowerCase() : 'png';

  const safeBase = sanitizeKeepUnicodeFilename(rawBase);
  const ext =
    formatOption === 'original'
      ? ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt)
        ? rawExt
        : 'png'
      : formatOption === 'jpeg'
        ? 'jpg'
        : formatOption;

  let candidate = keepOriginalName
    ? `${safeBase}.${ext}`
    : `${String(index + 1).padStart(3, '0')}_${safeBase}_${targetLang}.${ext}`;

  // Aynı isimli birden fazla dosya varsa çakışmayı önle
  const lowerKey = candidate.toLocaleLowerCase('tr-TR');
  if (usedNames.has(lowerKey)) {
    let counter = 2;
    const baseWithoutExt = candidate.slice(0, -(ext.length + 1));
    while (usedNames.has(`${baseWithoutExt} (${counter}).${ext}`.toLocaleLowerCase('tr-TR'))) {
      counter++;
    }
    candidate = `${baseWithoutExt} (${counter}).${ext}`;
  }
  usedNames.add(candidate.toLocaleLowerCase('tr-TR'));
  return candidate;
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
  const [outputFormat, setOutputFormat] = useState<OutputFormatOption>('original');
  const [keepOriginalName, setKeepOriginalName] = useState(true);
  const [autoSaveOnDone, setAutoSaveOnDone] = useState(false);
  const [createReportFile, setCreateReportFile] = useState(true);
  const [useAiVision, setUseAiVision] = useState(false);
  const [contextCorrection, setContextCorrection] = useState<boolean>(() =>
    Boolean(loadApiConfig().contextCorrection)
  );
  const [aiTone, setAiTone] = useState<AiTone>(
    () => (loadApiConfig().aiTone as AiTone) || 'cizgi-roman-konusma'
  );
  const [smartBubbleDetect, setSmartBubbleDetect] = useState(true);
  const [skipWatermarks, setSkipWatermarks] = useState(true);
  const [retranslatingBlockIdx, setRetranslatingBlockIdx] = useState<number | null>(null);
  const [refiningModal, setRefiningModal] = useState(false);
  const dataUrlCacheRef = useRef<Map<string, string>>(new Map());

  const [desktopOutputDir, setDesktopOutputDir] = useState<string>(() => {
    try {
      return localStorage.getItem(OUTPUT_DIR_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [pickedDirName, setPickedDirName] = useState<string>('');
  const pickedDirHandleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const lastSavedFolderPathRef = useRef<string>('');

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
  const autoSaveRef = useRef(false);

  const isElectronDesktop = Boolean(window.linguaDesktop?.isDesktop && window.linguaDesktop?.chooseFolder);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    autoSaveRef.current = autoSaveOnDone;
  }, [autoSaveOnDone]);

  // Masaüstü uygulamasında varsayılan Belgeler\LINGUA-AI-Ciktilar klasörünü al
  useEffect(() => {
    if (isElectronDesktop && !desktopOutputDir && window.linguaDesktop?.getDefaultOutputDir) {
      window.linguaDesktop
        .getDefaultOutputDir()
        .then((dir) => {
          if (dir) setDesktopOutputDir(dir);
        })
        .catch(() => {});
    }
  }, [isElectronDesktop, desktopOutputDir]);

  // Kullanıcı dosya adı veya format seçeneğini değiştirdiğinde çıktı adlarını güncelle
  const resolvedOutputNames = useMemo(() => {
    const used = new Set<string>();
    const map = new Map<string, string>();
    items.forEach((it, idx) => {
      map.set(
        it.id,
        computeOutputName(it.name, idx, targetLang, outputFormat, keepOriginalName, used)
      );
    });
    return map;
  }, [items, targetLang, outputFormat, keepOriginalName]);

  const stats = useMemo(() => {
    let done = 0;
    let error = 0;
    let processing = 0;
    let pending = 0;
    let saved = 0;
    for (const it of items) {
      if (it.status === 'done') done++;
      else if (it.status === 'error') error++;
      else if (it.status === 'processing') processing++;
      else pending++;
      if (it.savedToFolder) saved++;
    }
    return { total: items.length, done, error, processing, pending, saved };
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
    const incoming = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name)
    );
    if (incoming.length === 0) {
      setErrorBanner('Seçilen dosyalar arasında geçerli görsel (PNG, JPEG, WebP) bulunamadı.');
      return;
    }

    const mapped: BatchPhotoItem[] = incoming.slice(0, MAX_BATCH_FILES).map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      name: file.name,
      outputName: file.name,
      originalUrl: URL.createObjectURL(file),
      status: 'pending',
    }));

    setItems((prev) => [...prev, ...mapped].slice(0, MAX_BATCH_FILES));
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

  async function handleChooseOutputFolder() {
    setErrorBanner(null);
    setSaveMessage(null);

    if (isElectronDesktop && window.linguaDesktop?.chooseFolder) {
      const res = await window.linguaDesktop.chooseFolder(desktopOutputDir || undefined);
      if (!res.canceled && res.folderPath) {
        setDesktopOutputDir(res.folderPath);
        lastSavedFolderPathRef.current = res.folderPath;
        try {
          localStorage.setItem(OUTPUT_DIR_STORAGE_KEY, res.folderPath);
        } catch {
          // ignore
        }
        setAutoSaveOnDone(true);
        setSaveMessage(`Çıktı klasörü ayarlandı: ${res.folderPath}`);
      }
      return;
    }

    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (typeof picker !== 'function') {
      setErrorBanner(
        'Tarayıcınız doğrudan klasör seçmeyi desteklemiyor. Chrome, Edge veya LINGUA AI Windows masaüstü uygulamasını kullanın; aksi halde ZIP ile tek tıkla indirebilirsiniz.'
      );
      return;
    }

    try {
      const handle = await picker({ mode: 'readwrite' });
      pickedDirHandleRef.current = handle;
      setPickedDirName(handle.name);
      setAutoSaveOnDone(true);
      setSaveMessage(`Çıktı klasörü seçildi: ${handle.name} (Çevrilen dosyalar doğrudan orijinal adlarıyla kaydedilecek).`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : 'Klasör seçilemedi.');
      }
    }
  }

  async function writeSingleBlobToActiveFolder(filename: string, blob: Blob): Promise<boolean> {
    if (isElectronDesktop && window.linguaDesktop?.saveFiles && desktopOutputDir) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const res = await window.linguaDesktop.saveFiles({
        folderPath: desktopOutputDir,
        files: [{ filename, buffer: buf }],
      });
      if (res.ok && res.folderPath) lastSavedFolderPathRef.current = res.folderPath;
      return Boolean(res.ok);
    }

    if (pickedDirHandleRef.current) {
      const fileHandle = await pickedDirHandleRef.current.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    }

    return false;
  }

  async function processSingleItem(item: BatchPhotoItem, outName: string): Promise<void> {
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, status: 'processing', error: undefined } : it))
    );

    try {
      const dataUrl = await fileToDataUrl(item.file);
      let bubbles: PreCropBubble[] = [];
      if (smartBubbleDetect && !useAiVision) {
        try {
          const imgEl = await loadImageElement(dataUrl);
          const isRtl = ocrLang === 'jpn';
          bubbles = detectSpeechBubblesForOcr(imgEl, { maxBubbles: 24, rtl: isRtl });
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
          imageDataUrl: dataUrl,
          targetLang,
          style,
          ocrLang,
          useAiVision,
          skipWatermarks,
          bubbles,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Görsel çevirisi başarısız.');
      }

      const blocks: ImageBlock[] = Array.isArray(data.blocks) ? data.blocks : [];
      const renderFmt = detectRenderFormat(item.file, outputFormat);
      const rendered = await renderTranslatedImageToBlob(dataUrl, blocks, renderFmt, 0.94);

      let savedToFolder = false;
      if (autoSaveRef.current && ((isElectronDesktop && desktopOutputDir) || pickedDirHandleRef.current)) {
        try {
          savedToFolder = await writeSingleBlobToActiveFolder(outName, rendered.blob);
        } catch {
          savedToFolder = false;
        }
      }

      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: 'done',
                outputName: outName,
                savedToFolder,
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
        const currentItem = queue[idx];
        const outName = resolvedOutputNames.get(currentItem.id) || currentItem.name;
        await processSingleItem(currentItem, outName);
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
    setIsRunning(false);

    if (!cancelledRef.current) {
      onAddHistory({
        type: 'batch_image',
        sourceText: `${queue.length} adet toplu fotoğraf`,
        translation: `${getLanguageName(targetLang)} diline çevrildi (${keepOriginalName ? 'orijinal dosya adlarıyla' : 'numaralı adlarla'}).`,
        sourceLang: ocrLang,
        detectedLangName: 'Toplu Görsel',
        targetLang,
        style,
      });
    }
  }

  async function applyUpdatedBlocks(item: BatchPhotoItem, updatedBlocks: ImageBlock[]) {
    let dataUrl = dataUrlCacheRef.current.get(item.id);
    if (!dataUrl) {
      dataUrl = await fileToDataUrl(item.file);
      dataUrlCacheRef.current.set(item.id, dataUrl);
    }
    const renderFmt = detectRenderFormat(item.file, outputFormat);
    const rendered = await renderTranslatedImageToBlob(dataUrl, updatedBlocks, renderFmt, 0.94);

    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? {
              ...it,
              blocks: updatedBlocks,
              extractedText: updatedBlocks.map((b) => b.original).join('\n'),
              translatedText: updatedBlocks.map((b) => b.translated).join('\n'),
              editedDataUrl: rendered.dataUrl,
              editedBlob: rendered.blob,
              savedToFolder: false,
            }
          : it
      )
    );
  }

  async function handleBlockPatch(item: BatchPhotoItem, blockIdx: number, patch: Partial<ImageBlock>) {
    if (!item.blocks) return;
    const updatedBlocks = item.blocks.map((b, i) => (i === blockIdx ? { ...b, ...patch } : b));
    await applyUpdatedBlocks(item, updatedBlocks);
  }

  async function handleDeleteBlock(item: BatchPhotoItem, blockIdx: number) {
    if (!item.blocks) return;
    const updatedBlocks = item.blocks.filter((_, i) => i !== blockIdx);
    await applyUpdatedBlocks(item, updatedBlocks);
  }

  async function handleRetranslateBlock(item: BatchPhotoItem, blockIdx: number) {
    if (!item.blocks || !item.blocks[blockIdx]) return;
    const srcText = String(item.blocks[blockIdx].original || '').trim();
    if (!srcText) return;
    setRetranslatingBlockIdx(blockIdx);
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
          style,
          detailed: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Yeniden çeviri başarısız.');
      await handleBlockPatch(item, blockIdx, { translated: data.translation || srcText });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Yeniden çeviri başarısız.');
    } finally {
      setRetranslatingBlockIdx(null);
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

  async function handleRefineModalItem(item: BatchPhotoItem) {
    if (!item.blocks || item.blocks.length === 0) return;
    setRefiningModal(true);
    setErrorBanner(null);
    try {
      const cfg = { ...loadApiConfig(), aiTone, contextCorrection: true };
      const res = await fetch('/api/ai/refine-dialogue', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...getApiConfigHeaders(),
        },
        body: JSON.stringify({
          originals: item.blocks.map((b) => b.original),
          draftTranslations: item.blocks.map((b) => b.translated),
          targetLang,
          sourceLang: 'auto',
          style,
          apiConfig: cfg,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI düzeltme başarısız.');
      const nextTranslations: string[] = Array.isArray(data.translations) ? data.translations : [];
      const updatedBlocks = item.blocks.map((b, i) => ({
        ...b,
        translated: nextTranslations[i] && nextTranslations[i].trim() ? nextTranslations[i] : b.translated,
      }));
      await applyUpdatedBlocks(item, updatedBlocks);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'AI düzeltme başarısız.');
    } finally {
      setRefiningModal(false);
    }
  }

  function buildReportText(doneItems: BatchPhotoItem[]): string {
    const lines = [
      'LINGUA AI — Toplu Fotoğraf Çeviri Raporu',
      `Tarih: ${new Date().toLocaleString('tr-TR')}`,
      `Hedef Dil: ${getLanguageName(targetLang)} (${targetLang})`,
      `Dosya Adlandırma: ${keepOriginalName ? 'Orijinal dosya adı korundu' : 'Numaralı + dil kodu'}`,
      `Toplam Çevrilen Fotoğraf: ${doneItems.length}`,
      '='.repeat(60),
      '',
    ];
    doneItems.forEach((it, idx) => {
      const outName = resolvedOutputNames.get(it.id) || it.name;
      lines.push(`[${idx + 1}] ${it.name} -> ${outName}`);
      lines.push(`Algılanan Dil: ${it.detectedLangName || '-'} | Motor: ${it.engine || '-'}`);
      lines.push(`Orijinal Metin:\n${it.extractedText || '(Metin algılanmadı)'}`);
      lines.push(`Çevrilen Metin:\n${it.translatedText || '(Metin algılanmadı)'}`);
      lines.push('-'.repeat(40));
    });
    return lines.join('\n');
  }

  async function handleDownloadSingle(item: BatchPhotoItem) {
    if (!item.editedBlob) return;
    const outName = resolvedOutputNames.get(item.id) || item.name;
    const url = URL.createObjectURL(item.editedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // Seçenek 1: Tek ZIP olarak indir (Orijinal dosya adları korunarak)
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
      for (const it of doneItems) {
        if (it.editedBlob) {
          const outName = resolvedOutputNames.get(it.id) || it.name;
          zip.file(outName, it.editedBlob);
        }
      }

      if (createReportFile) {
        zip.file('ceviri-raporu.txt', buildReportText(doneItems));
        zip.file(
          'ceviri-raporu.json',
          JSON.stringify(
            doneItems.map((it, idx) => ({
              index: idx + 1,
              originalFile: it.name,
              outputFile: resolvedOutputNames.get(it.id) || it.name,
              detectedLang: it.detectedLangName,
              engine: it.engine,
              extractedText: it.extractedText,
              translatedText: it.translatedText,
            })),
            null,
            2
          )
        );
      }

      const content = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      a.href = url;
      a.download = `lingua-ai-toplu-ceviri-${targetLang}-${stamp}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setSaveMessage(
        `${doneItems.length} fotoğraf ${keepOriginalName ? 'orijinal dosya adlarıyla' : 'numaralı adlarla'} ZIP dosyası olarak indirildi.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'ZIP oluşturulurken hata oluştu.');
    } finally {
      setSavingStatus(null);
    }
  }

  // Seçenek 2: Seçilen klasöre doğrudan kaydet (Electron native klasör veya Tarayıcı File System Access API)
  async function handleSaveToChosenFolder() {
    const doneItems = items.filter((it) => it.status === 'done' && it.editedBlob);
    if (doneItems.length === 0) {
      setErrorBanner('Kaydedilecek tamamlanmış fotoğraf bulunmuyor.');
      return;
    }

    setErrorBanner(null);
    setSaveMessage(null);

    // Electron masaüstü modu
    if (isElectronDesktop && window.linguaDesktop?.saveFiles) {
      let targetDir = desktopOutputDir;
      if (!targetDir && window.linguaDesktop.chooseFolder) {
        const picked = await window.linguaDesktop.chooseFolder();
        if (picked.canceled || !picked.folderPath) return;
        targetDir = picked.folderPath;
        setDesktopOutputDir(targetDir);
        try {
          localStorage.setItem(OUTPUT_DIR_STORAGE_KEY, targetDir);
        } catch {
          // ignore
        }
      }
      if (!targetDir) return;

      setSavingStatus('Seçilen klasöre kaydediliyor...');
      try {
        const payloadFiles: Array<{ filename: string; buffer?: Uint8Array; textContent?: string }> = [];
        for (const it of doneItems) {
          if (!it.editedBlob) continue;
          const outName = resolvedOutputNames.get(it.id) || it.name;
          payloadFiles.push({
            filename: outName,
            buffer: new Uint8Array(await it.editedBlob.arrayBuffer()),
          });
        }
        if (createReportFile) {
          payloadFiles.push({
            filename: 'ceviri-raporu.txt',
            textContent: buildReportText(doneItems),
          });
        }
        const res = await window.linguaDesktop.saveFiles({
          folderPath: targetDir,
          files: payloadFiles,
        });
        if (!res.ok) throw new Error(res.error || 'Klasöre yazılamadı.');
        lastSavedFolderPathRef.current = res.folderPath || targetDir;
        setItems((prev) =>
          prev.map((it) => (it.status === 'done' ? { ...it, savedToFolder: true } : it))
        );
        setSaveMessage(
          `${res.savedCount} dosya orijinal adlarıyla kaydedildi: ${res.folderPath || targetDir}`
        );
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Klasöre kaydetme başarısız.');
      } finally {
        setSavingStatus(null);
      }
      return;
    }

    // Tarayıcı File System Access API
    let rootHandle = pickedDirHandleRef.current;
    if (!rootHandle) {
      const picker = (
        window as unknown as {
          showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      if (typeof picker !== 'function') {
        await handleDownloadZip();
        return;
      }
      try {
        rootHandle = await picker({ mode: 'readwrite' });
        pickedDirHandleRef.current = rootHandle;
        setPickedDirName(rootHandle.name);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setErrorBanner(err instanceof Error ? err.message : 'Klasör seçilemedi.');
        }
        return;
      }
    }

    setSavingStatus(`"${rootHandle.name}" klasörüne kaydediliyor...`);
    try {
      for (const it of doneItems) {
        if (!it.editedBlob) continue;
        const outName = resolvedOutputNames.get(it.id) || it.name;
        const fileHandle = await rootHandle.getFileHandle(outName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(it.editedBlob);
        await writable.close();
      }
      if (createReportFile) {
        const reportHandle = await rootHandle.getFileHandle('ceviri-raporu.txt', { create: true });
        const reportWritable = await reportHandle.createWritable();
        await reportWritable.write(buildReportText(doneItems));
        await reportWritable.close();
      }
      setItems((prev) =>
        prev.map((it) => (it.status === 'done' ? { ...it, savedToFolder: true } : it))
      );
      setSaveMessage(
        `${doneItems.length} fotoğraf doğrudan "${rootHandle.name}" klasörüne ${keepOriginalName ? 'orijinal dosya adlarıyla' : 'numaralı adlarla'} kaydedildi.`
      );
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
      const filesToSend: Array<{ filename: string; dataUrl?: string; textContent?: string }> = doneItems.map(
        (it) => ({
          filename: resolvedOutputNames.get(it.id) || it.name,
          dataUrl: it.editedDataUrl,
        })
      );
      if (createReportFile) {
        filesToSend.push({
          filename: 'ceviri-raporu.txt',
          textContent: buildReportText(doneItems),
        });
      }

      const res = await fetch('/api/batch/save-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          folderName,
          createSubfolder: true,
          files: filesToSend,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sunucu klasörüne kaydedilemedi.');
      lastSavedFolderPathRef.current = data.folderPath;
      setItems((prev) =>
        prev.map((it) => (it.status === 'done' ? { ...it, savedToFolder: true } : it))
      );
      setSaveMessage(`${data.savedCount} dosya kaydedildi: ${data.folderPath}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Kayıt sırasında hata oluştu.');
    } finally {
      setSavingStatus(null);
    }
  }

  const activeOutputLabel = isElectronDesktop
    ? desktopOutputDir || 'Belgeler\\LINGUA-AI-Ciktilar'
    : pickedDirName || 'Henüz klasör seçilmedi (ZIP indirilebilir veya klasör seçebilirsiniz)';

  const progressPct = stats.total > 0 ? Math.round(((stats.done + stats.error) / stats.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Images className="h-6 w-6 text-indigo-500" />
            Toplu Fotoğraf Çevirisi (100+ Görsel)
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            100’den fazla fotoğraf veya klasör ekleyin; yerel LibreTranslate + OCR ile çevirip orijinal dosya adlarıyla seçtiğiniz klasöre veya ZIP dosyasına toplu kaydedin.
          </p>
        </div>
      </div>

      {/* Output Folder & Naming Bar */}
      <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 dark:bg-[#111522] p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <FolderCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Çıktı Klasörü (Kaydedilecek Konum)
            </div>
            <div
              className="mt-0.5 truncate text-xs font-mono text-slate-600 dark:text-slate-300"
              title={activeOutputLabel}
            >
              {activeOutputLabel}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleChooseOutputFolder}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
          >
            <FolderOutput className="h-3.5 w-3.5" />
            Çıktı Klasörü Seç
          </button>

          {isElectronDesktop && lastSavedFolderPathRef.current && window.linguaDesktop?.openFolder && (
            <button
              type="button"
              onClick={() => void window.linguaDesktop?.openFolder?.(lastSavedFolderPathRef.current)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Klasörü Aç
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0D14] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={keepOriginalName}
              onChange={(e) => setKeepOriginalName(e.target.checked)}
              className="accent-indigo-600"
            />
            Orijinal dosya adıyla kaydet
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0D14] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSaveOnDone}
              onChange={(e) => setAutoSaveOnDone(e.target.checked)}
              disabled={!isElectronDesktop && !pickedDirName}
              className="accent-indigo-600"
            />
            Çevrilince otomatik kaydet
          </label>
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
            onChange={(e) => setOutputFormat(e.target.value as OutputFormatOption)}
            aria-label="Çıktı formatı"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="original">Format: Orijinaliyle Aynı</option>
            <option value="png">Format: PNG (Kayıpsız)</option>
            <option value="jpeg">Format: JPEG (Hafif)</option>
            <option value="webp">Format: WebP</option>
          </select>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={smartBubbleDetect}
              onChange={(e) => setSmartBubbleDetect(e.target.checked)}
              className="accent-indigo-600"
            />
            Akıllı balon algılama
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={skipWatermarks}
              onChange={(e) => setSkipWatermarks(e.target.checked)}
              className="accent-indigo-600"
            />
            Filigran / logo atla
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={createReportFile}
              onChange={(e) => setCreateReportFile(e.target.checked)}
              className="accent-indigo-600"
            />
            Çeviri raporu ekle
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={useAiVision}
              onChange={(e) => setUseAiVision(e.target.checked)}
              className="accent-indigo-600"
            />
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            AI Vision OCR (İsteğe bağlı)
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={contextCorrection}
              onChange={(e) => handleToggleContextCorrection(e.target.checked)}
              className="accent-indigo-600"
            />
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            AI Bağlam &amp; OCR Düzeltme
          </label>

          <select
            value={aiTone}
            onChange={(e) => handleChangeAiTone(e.target.value as AiTone)}
            aria-label="Diyalog tonu"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            {AI_TONE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Ton: {opt.label}
              </option>
            ))}
          </select>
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
                onClick={handleSaveToChosenFolder}
                disabled={Boolean(savingStatus)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <FolderOutput className="h-3.5 w-3.5" />
                Seçili Klasöre Kaydet ({stats.done})
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={Boolean(savingStatus)}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Toplu ZIP İndir ({stats.done})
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
                İlerleme:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {stats.done + stats.error} / {stats.total}
                </strong>{' '}
                ({progressPct}%)
                {stats.processing > 0 ? ` · ${stats.processing} görsel işleniyor...` : ''}
                {savingStatus ? ` · ${savingStatus}` : ''}
              </span>
              <span className="flex items-center gap-3">
                <span className="text-emerald-600 dark:text-emerald-400">Tamamlanan: {stats.done}</span>
                {stats.saved > 0 && <span className="text-indigo-500">Kaydedilen: {stats.saved}</span>}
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
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{saveMessage}</span>
          </div>
          {isElectronDesktop && lastSavedFolderPathRef.current && window.linguaDesktop?.openFolder && (
            <button
              type="button"
              onClick={() => void window.linguaDesktop?.openFolder?.(lastSavedFolderPathRef.current)}
              className="rounded-md border border-emerald-500/40 px-2.5 py-1 text-xs font-semibold hover:bg-emerald-500/15 cursor-pointer"
            >
              Klasörü Aç
            </button>
          )}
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
            Her fotoğraf kendi orijinal dosya adıyla (ör. <code className="font-mono">sayfa_01.jpg → sayfa_01.jpg</code>) çevrilip seçtiğiniz klasöre veya tek bir ZIP dosyasına kaydedilir.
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
            {filteredItems.map((it) => {
              const outName = resolvedOutputNames.get(it.id) || it.name;
              return (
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
                    <div className="absolute top-2 left-2 flex items-center gap-1">
                      {it.status === 'done' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          {it.savedToFolder ? 'Kaydedildi' : `Hazır (${it.blocks?.length || 0})`}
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
                      <div className="mt-0.5 truncate text-[10px] font-mono text-indigo-600 dark:text-indigo-400" title={`Çıktı adı: ${outName}`}>
                        Çıktı: {outName}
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
                      <div className="grid grid-cols-[1fr_auto] gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewId(it.id);
                            setShowOriginalInModal(false);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          İncele
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSingle(it)}
                          title={`"${outName}" olarak indir`}
                          aria-label={`"${outName}" olarak indir`}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-600 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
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
                  {previewItem.name}{' '}
                  <span className="text-xs font-mono font-normal text-indigo-500">
                    → {resolvedOutputNames.get(previewItem.id) || previewItem.name}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {previewItem.detectedLangName} → {getLanguageName(targetLang)} · Motor: {previewItem.engine}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadSingle(previewItem)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  İndir
                </button>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Algılanan Konuşma Kutucukları ({previewItem.blocks?.length || 0}) — Anında Düzenleyin
                  </div>
                  {(previewItem.blocks?.length || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleRefineModalItem(previewItem)}
                      disabled={refiningModal}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
                    >
                      {refiningModal ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                      {refiningModal ? 'Düzeltiliyor...' : 'AI ile Düzelt'}
                    </button>
                  )}
                </div>
                {(previewItem.blocks || []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500 dark:text-slate-400">
                    Görsel üzerinde aktif konuşma kutucuğu kalmadı.
                  </div>
                ) : (
                  (previewItem.blocks || []).map((b, idx) => {
                    const fontScale = Number((b.fontScale ?? 1).toFixed(2));
                    const maskPad = b.maskPadding ?? 0;
                    const bgOv = b.bgOverride || 'auto';
                    return (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                            Kutucuk #{idx + 1} {b.isBubble ? '· Balon' : '· Metin'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRetranslateBlock(previewItem, idx)}
                              disabled={retranslatingBlockIdx === idx}
                              title="Orijinal metinden yeniden çevir"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 disabled:opacity-50 cursor-pointer"
                            >
                              {retranslatingBlockIdx === idx ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              Yeniden Çevir
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteBlock(previewItem, idx)}
                              title="Bu kutucuğu kaldır (ör. filigran/logo)"
                              className="inline-flex items-center rounded border border-rose-500/30 px-1.5 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={b.original}
                          onChange={(e) =>
                            void handleBlockPatch(previewItem, idx, { original: e.target.value })
                          }
                          aria-label={`Kutucuk ${idx + 1} orijinal metin`}
                          placeholder="Orijinal metin (düzeltip Yeniden Çevir'e basabilirsiniz)"
                          className="w-full rounded-md border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-[#111522]/70 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                        />

                        <textarea
                          rows={2}
                          value={b.translated}
                          onChange={(e) =>
                            void handleBlockPatch(previewItem, idx, { translated: e.target.value })
                          }
                          aria-label={`Kutucuk ${idx + 1} çeviri metni`}
                          className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-300">
                          <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                void handleBlockPatch(previewItem, idx, {
                                  fontScale: Math.max(0.55, Number((fontScale - 0.1).toFixed(2))),
                                })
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
                                void handleBlockPatch(previewItem, idx, {
                                  fontScale: Math.min(1.75, Number((fontScale + 0.1).toFixed(2))),
                                })
                              }
                              className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              A+
                            </button>
                          </div>

                          <div className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                            <button
                              type="button"
                              title="Temizleme alanını daralt"
                              onClick={() =>
                                void handleBlockPatch(previewItem, idx, {
                                  maskPadding: Math.max(-2, maskPad - 1),
                                })
                              }
                              className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              -
                            </button>
                            <span className="px-1.5 py-0.5 border-x border-slate-200 dark:border-slate-700">
                              Temizle {maskPad >= 0 ? `+${maskPad}` : maskPad}
                            </span>
                            <button
                              type="button"
                              title="Temizleme alanını genişlet"
                              onClick={() =>
                                void handleBlockPatch(previewItem, idx, {
                                  maskPadding: Math.min(8, maskPad + 1),
                                })
                              }
                              className="px-1.5 py-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              +
                            </button>
                          </div>

                          <select
                            value={bgOv}
                            onChange={(e) =>
                              void handleBlockPatch(previewItem, idx, {
                                bgOverride: e.target.value as 'auto' | '#ffffff' | '#111827',
                              })
                            }
                            aria-label="Balon arka plan rengi"
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111522] px-1.5 py-0.5 text-[10px]"
                          >
                            <option value="auto">Renk: Oto</option>
                            <option value="#ffffff">Renk: Beyaz</option>
                            <option value="#111827">Renk: Siyah</option>
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              void handleBlockPatch(previewItem, idx, {
                                forceRect: !b.forceRect,
                              })
                            }
                            className="rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 hover:border-indigo-500 cursor-pointer"
                          >
                            {b.forceRect ? 'Şekil: Kutu' : 'Şekil: Balon'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
