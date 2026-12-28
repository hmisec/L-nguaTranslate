/**
 * LINGUA AI — PDF Belge Çevirici (Metin Çıkarma + Taranmış PDF OCR + Sayfa Bazlı Çeviri)
 */
(function (root) {
  'use strict';

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async function translatePdfFile(file, targetLang = 'tr', style = 'dogal') {
    if (!file) throw new Error('Lütfen geçerli bir PDF dosyası seçin.');
    if (file.size > 12 * 1024 * 1024) {
      throw new Error('PDF dosyası çok büyük (maksimum 12 MB). Lütfen daha küçük bir dosya seçin.');
    }
    const buffer = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const tgtName = root.LinguaTranslator
      ? root.LinguaTranslator.getLanguageName(targetLang)
      : targetLang;

    const raw = await root.LinguaGemini.generate({
      systemInstruction:
        'Sen taranmış ve dijital PDF belgelerini sayfa bazlı analiz edip çeviren LINGUA AI belge motorusun. Sadece geçerli JSON döndür.',
      parts: [
        { inlineData: { mimeType: 'application/pdf', data: base64 } },
        {
          text: `Bu PDF belgesindeki tüm metinleri (gerekirse OCR uygulayarak) sayfa sayfa çıkar ve ${tgtName} diline "${style}" üslubuyla çevir.
JSON şeması:
{
  "detectedLangName": "İngilizce",
  "pageCount": 1,
  "pages": [
    {
      "pageNumber": 1,
      "original": "Sayfa orijinal metni",
      "translated": "Sayfa çevrilmiş metni"
    }
  ]
}`,
        },
      ],
      responseMimeType: 'application/json',
    });

    const parsed = root.LinguaGemini.safeParseJson(raw);
    return {
      fileName: file.name,
      detectedLangName: parsed.detectedLangName || 'Otomatik',
      pageCount: parsed.pageCount || (Array.isArray(parsed.pages) ? parsed.pages.length : 1),
      pages: Array.isArray(parsed.pages) ? parsed.pages : [],
    };
  }

  function downloadTranslatedText(pdfResult, format = 'txt') {
    const pages = pdfResult.pages || [];
    let content = '';
    let mime = 'text/plain;charset=utf-8';
    let ext = 'txt';

    if (format === 'html') {
      mime = 'text/html;charset=utf-8';
      ext = 'html';
      const esc = (s) =>
        String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const sections = pages
        .map(
          (p) =>
            `<section style="margin-bottom:28px;border-bottom:1px solid #ddd;padding-bottom:16px"><h2>Sayfa ${p.pageNumber}</h2><div style="white-space:pre-wrap;line-height:1.65">${esc(p.translated)}</div></section>`
        )
        .join('\n');
      content = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(pdfResult.fileName)} — LINGUA AI Çeviri</title></head><body style="font-family:system-ui,sans-serif;max-width:860px;margin:40px auto;padding:0 20px">${sections}</body></html>`;
    } else {
      content = pages
        .map((p) => `--- Sayfa ${p.pageNumber} ---\n\n${p.translated || ''}`)
        .join('\n\n\n');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (pdfResult.fileName || 'belge').replace(/\.pdf$/i, '') + `.lingua.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  root.LinguaPdfTranslator = {
    translatePdfFile,
    downloadTranslatedText,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
