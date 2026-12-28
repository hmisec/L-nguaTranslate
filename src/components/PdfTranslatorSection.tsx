import { useRef, useState } from 'react';
import { Download, FileText, Loader2, Upload } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { HistoryItem, LANGUAGES, TranslationStyle, getLanguageName } from '../lib/languages';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

interface PdfPageItem {
  pageNumber: number;
  original: string;
  translated: string;
  usedOcr: boolean;
}

interface PdfTranslatorSectionProps {
  defaultTargetLang: string;
  defaultStyle: TranslationStyle;
  onAddHistory: (entry: Omit<HistoryItem, 'id' | 'createdAt' | 'favorite'>) => void;
}

export function PdfTranslatorSection({
  defaultTargetLang,
  defaultStyle,
  onAddHistory,
}: PdfTranslatorSectionProps) {
  const [targetLang, setTargetLang] = useState(defaultTargetLang);
  const [fileName, setFileName] = useState<string | null>(null);
  const [pages, setPages] = useState<PdfPageItem[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function processPdfFile(file: File) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Lütfen geçerli bir PDF dosyası seçin.');
      return;
    }
    setError(null);
    setPages([]);
    setFileName(file.name);
    setLoading(true);
    setProgress('PDF belgesi açılıyor...');

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const total = Math.min(pdf.numPages, 10);
      const outputPages: PdfPageItem[] = [];

      for (let p = 1; p <= total; p++) {
        setProgress(`Sayfa ${p} / ${total} işleniyor...`);
        const page = await pdf.getPage(p);
        const textContent = await page.getTextContent();
        const extracted = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (extracted.length >= 25) {
          const res = await fetch('/api/gemini/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: extracted,
              sourceLang: 'auto',
              targetLang,
              style: defaultStyle,
              detailed: false,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `Sayfa ${p} çevrilemedi.`);
          outputPages.push({
            pageNumber: p,
            original: extracted,
            translated: data.translation || '',
            usedOcr: false,
          });
        } else {
          // Taranmış PDF sayfası -> Canvas görüntüsü alıp yerel OCR + LibreTranslate ile çevir
          setProgress(`Sayfa ${p} / ${total} taranmış görünüyor, OCR uygulanıyor...`);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
            const res = await fetch('/api/gemini/image-translate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                imageDataUrl: dataUrl,
                targetLang,
                style: defaultStyle,
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || `Sayfa ${p} OCR çevirisi başarısız.`);
            outputPages.push({
              pageNumber: p,
              original: data.extractedText || '(Metin tespit edilemedi)',
              translated: data.translatedText || '',
              usedOcr: true,
            });
          }
        }
        setPages([...outputPages]);
      }

      if (outputPages.length > 0) {
        onAddHistory({
          type: 'pdf',
          sourceText: `[PDF: ${file.name}] ${outputPages[0].original.slice(0, 200)}`,
          translation: outputPages[0].translated.slice(0, 250),
          sourceLang: 'auto',
          detectedLangName: `${outputPages.length} sayfa PDF`,
          targetLang,
          style: defaultStyle,
        });
      }
      setProgress(
        pdf.numPages > 10
          ? `İlk 10 sayfa çevrildi (Toplam ${pdf.numPages} sayfa).`
          : `${total} sayfa başarıyla çevrildi.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF işlenemedi.');
      setProgress(null);
    } finally {
      setLoading(false);
    }
  }

  function handleDownload(format: 'txt' | 'html') {
    if (!pages.length) return;
    const base = (fileName || 'belge').replace(/\.pdf$/i, '');
    let content = '';
    let mime = 'text/plain;charset=utf-8';

    if (format === 'html') {
      mime = 'text/html;charset=utf-8';
      const esc = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const body = pages
        .map(
          (p) =>
            `<section style="margin-bottom:28px;padding-bottom:18px;border-bottom:1px solid #ddd"><h2>Sayfa ${p.pageNumber}</h2><p style="white-space:pre-wrap;line-height:1.65">${esc(p.translated)}</p></section>`
        )
        .join('\n');
      content = `<!doctype html><html lang="${targetLang}"><head><meta charset="utf-8"><title>${esc(fileName || 'PDF')} — LINGUA AI</title></head><body style="font-family:system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 20px">${body}</body></html>`;
    } else {
      content = pages
        .map((p) => `--- Sayfa ${p.pageNumber} ---\n\n${p.translated}`)
        .join('\n\n\n');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.lingua.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">PDF Çevirisi</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Dijital PDF metinlerini doğrudan çıkarır, taranmış sayfalara otomatik OCR uygular ve sayfa sayfa karşılaştırmalı çeviri sunar.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processPdfFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {loading ? 'İşleniyor...' : 'PDF Dosyası Seç'}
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
        </div>

        {pages.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownload('txt')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              TXT İndir
            </button>
            <button
              type="button"
              onClick={() => handleDownload('html')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              HTML İndir
            </button>
          </div>
        )}
      </div>

      {progress && (
        <div className="text-xs text-slate-600 dark:text-slate-400">
          {fileName ? `${fileName} · ` : ''}
          {progress}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {pages.length === 0 && !loading ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) processPdfFile(f);
          }}
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111522] py-20 px-6 text-center"
        >
          <FileText className="h-8 w-8 text-indigo-500 mb-3" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            PDF belgesini buraya sürükleyin veya dosya seçin
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Metin tabanlı ve taranmış PDF sayfaları desteklenir (tek seferde en fazla 10 sayfa).
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pages.map((p) => (
            <div
              key={p.pageNumber}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111522] overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D14] px-5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                  Sayfa {p.pageNumber}
                </span>
                <span>
                  {p.usedOcr ? 'OCR ile çıkarıldı' : 'Doğrudan metin'} · Hedef: {getLanguageName(targetLang)}
                </span>
              </div>
              <div className="grid divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800 lg:grid-cols-2">
                <div className="p-5">
                  <div className="mb-2 text-xs text-slate-500">Orijinal</div>
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {p.original}
                  </div>
                </div>
                <div className="p-5">
                  <div className="mb-2 text-xs text-slate-500">Çeviri</div>
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                    {p.translated}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
