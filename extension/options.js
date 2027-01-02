/**
 * LINGUA AI — Tam Panel & Ayarlar Mantığı
 */
(async function () {
  'use strict';

  const sections = document.querySelectorAll('.page');
  const navBtns = document.querySelectorAll('.nav-btn');

  let currentImageDataUrl = null;
  let currentPdfResult = null;
  let currentScreenDataUrl = null;

  function showSection(name) {
    sections.forEach((s) => s.classList.toggle('active', s.id === 'sec-' + name));
    navBtns.forEach((b) => b.classList.toggle('active', b.dataset.section === name));
    if (name === 'gecmis') renderHistory();
    if (name === 'favoriler') renderFavorites();
    if (name === 'anasayfa') refreshKpis();
  }

  navBtns.forEach((b) => {
    b.addEventListener('click', () => {
      location.hash = b.dataset.section;
      showSection(b.dataset.section);
    });
  });

  document.querySelectorAll('[data-goto]').forEach((b) => {
    b.addEventListener('click', () => {
      location.hash = b.dataset.goto;
      showSection(b.dataset.goto);
    });
  });

  function fillLangSelect(el, includeAuto) {
    el.innerHTML = '';
    LinguaTranslator.LANGUAGES.forEach((lang) => {
      if (!includeAuto && lang.code === 'auto') return;
      const opt = document.createElement('option');
      opt.value = lang.code;
      opt.textContent = lang.name;
      el.appendChild(opt);
    });
  }

  const optSrcLang = document.getElementById('opt-src-lang');
  const optTgtLang = document.getElementById('opt-tgt-lang');
  const cfgTgtLang = document.getElementById('cfg-target-lang');
  fillLangSelect(optSrcLang, true);
  fillLangSelect(optTgtLang, false);
  fillLangSelect(cfgTgtLang, false);

  const libreCfg = await LinguaLibre.getConfig();
  const geminiCfg = await LinguaGemini.getConfig();
  document.body.classList.toggle('light', libreCfg.theme === 'light');
  optSrcLang.value = 'auto';
  optTgtLang.value = libreCfg.targetLang || 'tr';
  cfgTgtLang.value = libreCfg.targetLang || 'tr';
  const cfgOcrLang = document.getElementById('cfg-ocr-lang');
  if (cfgOcrLang) cfgOcrLang.value = libreCfg.ocrLang || 'eng';
  document.getElementById('opt-style').value = libreCfg.style || 'dogal';
  document.getElementById('cfg-style').value = libreCfg.style || 'dogal';
  document.getElementById('cfg-libre-url').value = libreCfg.libreUrl || LinguaLibre.DEFAULT_URL;
  const cfgModelEl = document.getElementById('cfg-model');
  if (cfgModelEl) cfgModelEl.value = geminiCfg.model || LinguaGemini.DEFAULT_MODEL;
  document.getElementById('cfg-floating').checked = libreCfg.showFloatingButton;
  document.getElementById('cfg-img-hover').checked = libreCfg.showImageOverlayButton;
  document.getElementById('cfg-history').checked = libreCfg.saveHistory;
  const cfgNovelModeEl = document.getElementById('cfg-novel-mode');
  const cfgContextCorrEl = document.getElementById('cfg-context-correction');
  const cfgAiToneEl = document.getElementById('cfg-ai-tone');
  const cfgCustomGlossaryEl = document.getElementById('cfg-custom-glossary');
  if (cfgNovelModeEl) cfgNovelModeEl.checked = geminiCfg.novelMode !== false;
  if (cfgContextCorrEl) cfgContextCorrEl.checked = Boolean(geminiCfg.contextCorrection);
  if (cfgAiToneEl) cfgAiToneEl.value = geminiCfg.aiTone || 'cizgi-roman-konusma';
  if (cfgCustomGlossaryEl) cfgCustomGlossaryEl.value = geminiCfg.customGlossaryPrompt || '';

  async function renderChainStatus() {
    const wrap = document.getElementById('cfg-chain-list');
    if (!wrap || !globalThis.LinguaRouter) return;
    wrap.innerHTML = '';
    const { rows } = await LinguaRouter.getActiveProviderStatus();
    rows.forEach((row) => {
      const el = document.createElement('div');
      el.className = 'chain-row';
      const left = document.createElement('div');
      left.className = 'chain-label';
      const num = document.createElement('span');
      num.className = 'chain-order';
      num.textContent = String(row.order);
      const name = document.createElement('span');
      name.textContent = row.label;
      left.append(num, name);
      const st = document.createElement('span');
      st.className = `chain-state ${row.state}`;
      st.textContent = row.text;
      el.append(left, st);
      wrap.appendChild(el);
    });
  }

  async function refreshVaultInfo() {
    const dInfoEl = document.getElementById('cfg-deepl-info');
    if (dInfoEl && globalThis.LinguaDeepL) {
      const dMeta = await LinguaDeepL.getEncryptedKeyMeta();
      dInfoEl.textContent = dMeta.exists
        ? `DeepL kasası: ${dMeta.count} anahtar şifreli kayıtlı (${dMeta.alg}).`
        : 'DeepL kasası: Boş (eklerseniz 1. öncelik olarak kullanılır).';
    }
    const mInfoEl = document.getElementById('cfg-mymemory-info');
    if (mInfoEl && globalThis.LinguaMyMemory) {
      const mMeta = await LinguaMyMemory.getEncryptedMeta();
      mInfoEl.textContent = mMeta.exists
        ? `MyMemory kasası: ${mMeta.count} kayıt şifreli kayıtlı (${mMeta.alg}).`
        : 'MyMemory kasası: Boş (API anahtarı veya e-posta eklerseniz 2. öncelik olarak kullanılır).';
    }
    const infoEl = document.getElementById('cfg-vault-info');
    if (infoEl) {
      const cfgNow = await LinguaLibre.getConfig();
      const meta = await LinguaLibre.getEncryptedKeyMeta();
      const activePrefix = `Aktif sunucu: ${cfgNow.libreUrl}`;
      if (!meta.exists) {
        infoEl.textContent = `${activePrefix} · Anahtar: Yok (yerel Docker için gerekmez).`;
      } else {
        const ts = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString('tr-TR') : '';
        infoEl.textContent = `${activePrefix} · Kasa: Şifreli kayıtlı (${meta.alg})${ts ? ' · ' + ts : ''}`;
      }
    }
    const novelInfoEl = document.getElementById('cfg-novel-info');
    if (novelInfoEl && globalThis.LinguaGemini) {
      const gMeta = await LinguaGemini.getEncryptedKeyMeta();
      novelInfoEl.textContent = gMeta.exists
        ? `Gemini anahtarı: Şifreli kayıtlı (${gMeta.alg}).`
        : 'Gemini anahtarı: Yok (eklerseniz AI Vision OCR ve AI Bağlam Düzeltme aktifleşir).';
    }
    await renderChainStatus();
  }
  await refreshVaultInfo();

  document.getElementById('btn-theme-opt').addEventListener('click', async () => {
    const next = document.body.classList.contains('light') ? 'dark' : 'light';
    document.body.classList.toggle('light', next === 'light');
    const data = await browser.storage.local.get(['linguaSettings']);
    await browser.storage.local.set({
      linguaSettings: { ...(data.linguaSettings || {}), theme: next },
    });
  });

  async function refreshKpis() {
    const data = await browser.storage.local.get(['linguaHistory', 'linguaFavorites']);
    document.getElementById('kpi-history').textContent = String(
      Array.isArray(data.linguaHistory) ? data.linguaHistory.length : 0
    );
    document.getElementById('kpi-favs').textContent = String(
      Array.isArray(data.linguaFavorites) ? data.linguaFavorites.length : 0
    );
  }

  // Metin Çevirisi
  document.getElementById('opt-btn-translate').addEventListener('click', async () => {
    const text = document.getElementById('opt-src-text').value.trim();
    const metaEl = document.getElementById('opt-text-meta');
    const outEl = document.getElementById('opt-text-result');
    const detailsEl = document.getElementById('opt-text-details');
    detailsEl.innerHTML = '';
    if (!text) return;
    metaEl.textContent = 'Çevriliyor ve analiz ediliyor...';
    try {
      const r = await LinguaTranslator.translateText({
        text,
        sourceLang: optSrcLang.value,
        targetLang: optTgtLang.value,
        style: document.getElementById('opt-style').value,
        detailed: true,
      });
      metaEl.textContent = `${r.detectedLangName} → ${LinguaTranslator.getLanguageName(r.targetLang)} · Motor: ${r.engine || 'auto'}`;
      outEl.textContent = r.translation;
      await browser.runtime.sendMessage({ type: 'LINGUA_SAVE_HISTORY', entry: { type: 'text', ...r } });

      if (r.grammarNotes) {
        const c = document.createElement('div');
        c.className = 'card';
        const h = document.createElement('div');
        h.className = 'meta';
        h.textContent = 'Dilbilgisi Notları';
        const b = document.createElement('div');
        b.textContent = r.grammarNotes;
        c.append(h, b);
        detailsEl.appendChild(c);
      }
      if (r.alternatives.length > 0) {
        const c = document.createElement('div');
        c.className = 'card';
        const h = document.createElement('div');
        h.className = 'meta';
        h.textContent = 'Alternatif Çeviriler';
        const b = document.createElement('div');
        b.textContent = r.alternatives.join('\n• ');
        c.append(h, b);
        detailsEl.appendChild(c);
      }
    } catch (err) {
      metaEl.textContent = 'Hata';
      outEl.textContent = err.message || String(err);
    }
  });

  ['summarize', 'simplify', 'grammar'].forEach((tool) => {
    document.getElementById('opt-btn-' + tool).addEventListener('click', async () => {
      const text = document.getElementById('opt-src-text').value.trim();
      if (!text) return;
      const metaEl = document.getElementById('opt-text-meta');
      const outEl = document.getElementById('opt-text-result');
      metaEl.textContent = 'Analiz ediliyor...';
      try {
        const res = await LinguaTranslator.runTextTool({ text, tool, targetLang: optTgtLang.value });
        metaEl.textContent = tool === 'summarize' ? 'Özet' : tool === 'simplify' ? 'Sadeleştirilmiş Metin' : 'Dilbilgisi Kontrolü';
        outEl.textContent = res;
      } catch (err) {
        metaEl.textContent = 'Hata';
        outEl.textContent = err.message || String(err);
      }
    });
  });

  document.getElementById('opt-btn-copy-text').addEventListener('click', async () => {
    const t = document.getElementById('opt-text-result').textContent;
    if (t) await navigator.clipboard.writeText(t);
  });

  document.getElementById('opt-btn-speak-text').addEventListener('click', () => {
    const t = document.getElementById('opt-text-result').textContent;
    if (t) LinguaTranslator.speakText(t, optTgtLang.value);
  });

  // Görsel Çevirisi
  async function loadImageToPreview(dataUrl) {
    currentImageDataUrl = dataUrl;
    const img = document.getElementById('opt-img-original');
    img.src = dataUrl;
    img.hidden = false;
  }

  document.getElementById('opt-img-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const dataUrl = await LinguaImageTranslator.fileToDataUrl(file);
    await loadImageToPreview(dataUrl);
  });

  document.getElementById('opt-img-translate').addEventListener('click', async () => {
    if (!currentImageDataUrl) return;
    const status = document.getElementById('opt-img-status');
    const out = document.getElementById('opt-img-text');
    const canvas = document.getElementById('opt-img-canvas');
    const img = document.getElementById('opt-img-original');
    status.textContent = 'Görsel OCR ve çeviri yapılıyor...';
    try {
      const r = await LinguaImageTranslator.translateImageDataUrl(
        currentImageDataUrl,
        optTgtLang.value,
        document.getElementById('opt-style').value
      );
      LinguaImageTranslator.renderTranslatedCanvas(img, r.blocks, canvas);
      canvas.hidden = false;
      status.textContent = `Algılanan dil: ${r.detectedLangName} · ${r.blocks.length} metin bölgesi · ${r.engine || ''}`;
      out.textContent = r.translatedText || r.extractedText;
      await browser.runtime.sendMessage({
        type: 'LINGUA_SAVE_HISTORY',
        entry: {
          type: 'image',
          sourceText: r.extractedText,
          translation: r.translatedText,
          detectedLangName: r.detectedLangName,
          targetLang: optTgtLang.value,
        },
      });
    } catch (err) {
      status.textContent = err.message || String(err);
    }
  });

  document.getElementById('opt-img-download').addEventListener('click', () => {
    const canvas = document.getElementById('opt-img-canvas');
    if (!canvas.hidden) LinguaImageTranslator.downloadCanvasPng(canvas);
  });

  document.getElementById('opt-img-copy').addEventListener('click', async () => {
    const txt = document.getElementById('opt-img-text').textContent;
    if (txt) await navigator.clipboard.writeText(txt);
  });

  // Ekran Görüntüsü
  document.getElementById('opt-screen-capture').addEventListener('click', () => {
    LinguaScreenshot.triggerRegionSelection().catch((err) => {
      document.getElementById('opt-screen-status').textContent = err.message;
    });
  });

  async function processScreenDataUrl(dataUrl) {
    currentScreenDataUrl = dataUrl;
    const img = document.getElementById('opt-screen-img');
    const out = document.getElementById('opt-screen-result');
    const status = document.getElementById('opt-screen-status');
    img.src = dataUrl;
    img.hidden = false;
    status.textContent = 'Ekran görüntüsü analiz ediliyor...';
    try {
      const r = await LinguaImageTranslator.translateImageDataUrl(dataUrl, optTgtLang.value);
      status.textContent = `Algılanan dil: ${r.detectedLangName}`;
      out.textContent = r.translatedText || r.extractedText;
    } catch (err) {
      status.textContent = err.message || String(err);
    }
  }

  document.getElementById('opt-screen-file').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    processScreenDataUrl(await LinguaImageTranslator.fileToDataUrl(f));
  });

  window.addEventListener('paste', async (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          const url = await LinguaImageTranslator.fileToDataUrl(blob);
          showSection('ekran');
          processScreenDataUrl(url);
          break;
        }
      }
    }
  });

  // Aktif sekmeyi çevir
  document.getElementById('opt-btn-translate-active-tab').addEventListener('click', async () => {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs[0]) {
      await browser.tabs.sendMessage(tabs[0].id, { type: 'LINGUA_TOGGLE_PAGE_TRANSLATE' }).catch(() => {});
    }
  });

  // PDF Çevirisi
  document.getElementById('opt-pdf-translate').addEventListener('click', async () => {
    const file = document.getElementById('opt-pdf-input').files[0];
    const status = document.getElementById('opt-pdf-status');
    const wrap = document.getElementById('opt-pdf-pages');
    if (!file) {
      status.textContent = 'Lütfen bir PDF dosyası seçin.';
      return;
    }
    status.textContent = 'PDF analiz ediliyor ve çevriliyor...';
    wrap.innerHTML = '';
    try {
      currentPdfResult = await LinguaPdfTranslator.translatePdfFile(file, optTgtLang.value);
      status.textContent = `${currentPdfResult.detectedLangName} · ${currentPdfResult.pageCount} sayfa çevrildi`;
      currentPdfResult.pages.forEach((p) => {
        const card = document.createElement('div');
        card.className = 'card split';
        const left = document.createElement('div');
        const lh = document.createElement('div');
        lh.className = 'meta';
        lh.textContent = `Sayfa ${p.pageNumber} — Orijinal`;
        const lb = document.createElement('div');
        lb.className = 'output';
        lb.textContent = p.original || '';
        left.append(lh, lb);

        const right = document.createElement('div');
        const rh = document.createElement('div');
        rh.className = 'meta';
        rh.textContent = `Sayfa ${p.pageNumber} — Çeviri`;
        const rb = document.createElement('div');
        rb.className = 'output';
        rb.textContent = p.translated || '';
        right.append(rh, rb);
        card.append(left, right);
        wrap.appendChild(card);
      });
    } catch (err) {
      status.textContent = err.message || String(err);
    }
  });

  document.getElementById('opt-pdf-dl-txt').addEventListener('click', () => {
    if (currentPdfResult) LinguaPdfTranslator.downloadTranslatedText(currentPdfResult, 'txt');
  });
  document.getElementById('opt-pdf-dl-html').addEventListener('click', () => {
    if (currentPdfResult) LinguaPdfTranslator.downloadTranslatedText(currentPdfResult, 'html');
  });

  // Sözlük
  document.getElementById('opt-dict-btn').addEventListener('click', async () => {
    const word = document.getElementById('opt-dict-input').value.trim();
    const out = document.getElementById('opt-dict-result');
    if (!word) return;
    out.textContent = 'Sorgulanıyor...';
    try {
      const d = await LinguaTranslator.lookupWord({ word, targetLang: optTgtLang.value });
      const lines = [
        `${d.word} (${d.detectedLangName || ''}) ${d.pronunciation ? '· ' + d.pronunciation : ''}`,
        d.partOfSpeech ? `Tür: ${d.partOfSpeech}` : '',
        '',
        ...(d.meanings || []).map((m, i) => `${i + 1}. ${m.definition}\n   Örnek: ${m.example || ''}\n   Çeviri: ${m.exampleTranslation || ''}`),
        '',
        d.synonyms && d.synonyms.length ? `Eş Anlamlılar: ${d.synonyms.join(', ')}` : '',
        d.antonyms && d.antonyms.length ? `Zıt Anlamlılar: ${d.antonyms.join(', ')}` : '',
        d.usageNote ? `\nNot: ${d.usageNote}` : '',
      ].filter((x) => x !== '');
      out.textContent = lines.join('\n');
    } catch (err) {
      out.textContent = err.message || String(err);
    }
  });

  // Geçmiş ve Favoriler
  function renderList(el, list) {
    el.innerHTML = '';
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'card meta';
      empty.textContent = 'Kayıt bulunamadı.';
      el.appendChild(empty);
      return;
    }
    list.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'card';
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${item.detectedLangName || 'Oto'} → ${LinguaTranslator.getLanguageName(item.targetLang || 'tr')} · ${new Date(item.createdAt).toLocaleString('tr-TR')}`;
      const src = document.createElement('div');
      src.className = 'meta';
      src.textContent = item.sourceText || '';
      const tgt = document.createElement('div');
      tgt.textContent = item.translation || '';
      const btns = document.createElement('div');
      btns.className = 'btn-row';
      const copy = document.createElement('button');
      copy.className = 'secondary-btn';
      copy.textContent = 'Kopyala';
      copy.addEventListener('click', () => navigator.clipboard.writeText(item.translation || ''));
      const fav = document.createElement('button');
      fav.className = 'secondary-btn';
      fav.textContent = item.favorite ? 'Favoriden Çıkar' : 'Favorile';
      fav.addEventListener('click', async () => {
        await browser.runtime.sendMessage({ type: 'LINGUA_TOGGLE_FAVORITE', item });
        renderHistory();
        renderFavorites();
      });
      btns.append(copy, fav);
      card.append(meta, src, tgt, btns);
      el.appendChild(card);
    });
  }

  async function renderHistory() {
    const data = await browser.storage.local.get(['linguaHistory']);
    const q = (document.getElementById('opt-history-search').value || '').toLowerCase();
    const list = (Array.isArray(data.linguaHistory) ? data.linguaHistory : []).filter(
      (i) =>
        !q ||
        String(i.sourceText || '').toLowerCase().includes(q) ||
        String(i.translation || '').toLowerCase().includes(q)
    );
    renderList(document.getElementById('opt-history-list'), list);
  }

  async function renderFavorites() {
    const data = await browser.storage.local.get(['linguaFavorites']);
    renderList(
      document.getElementById('opt-favs-list'),
      Array.isArray(data.linguaFavorites) ? data.linguaFavorites : []
    );
  }

  document.getElementById('opt-history-search').addEventListener('input', renderHistory);
  document.getElementById('opt-history-clear').addEventListener('click', async () => {
    await browser.storage.local.set({ linguaHistory: [] });
    renderHistory();
    refreshKpis();
  });

  // Ayarlar & Şifreli LibreTranslate API Kasası
  document.getElementById('cfg-save').addEventListener('click', async () => {
    const status = document.getElementById('cfg-status');
    try {
      const normalizedUrl = LinguaLibre.normalizeBaseUrlStrict(
        document.getElementById('cfg-libre-url').value.trim()
      );
      const enteredLibreKey = document.getElementById('cfg-libre-key').value.trim();
      if (enteredLibreKey) {
        await LinguaLibre.saveEncryptedApiKey(enteredLibreKey);
        document.getElementById('cfg-libre-key').value = '';
      }
      const stored = await browser.storage.local.get(['linguaSettings']);
      const next = {
        ...(stored.linguaSettings || {}),
        libreUrl: normalizedUrl,
        model: cfgModelEl ? (cfgModelEl.value.trim() || LinguaGemini.DEFAULT_MODEL) : LinguaGemini.DEFAULT_MODEL,
        targetLang: cfgTgtLang.value,
        ocrLang: document.getElementById('cfg-ocr-lang')
          ? document.getElementById('cfg-ocr-lang').value
          : 'eng',
        style: document.getElementById('cfg-style').value,
        showFloatingButton: document.getElementById('cfg-floating').checked,
        showImageOverlayButton: document.getElementById('cfg-img-hover').checked,
        saveHistory: document.getElementById('cfg-history').checked,
        theme: document.body.classList.contains('light') ? 'light' : 'dark',
      };
      await browser.storage.local.set({ linguaSettings: next });
      document.getElementById('cfg-libre-url').value = next.libreUrl;
      optTgtLang.value = next.targetLang;
      await refreshVaultInfo();
      status.textContent = enteredLibreKey
        ? `Kaydedildi: ${next.libreUrl} (anahtar AES-GCM 256-bit ile şifrelendi).`
        : `Kaydedildi: ${next.libreUrl}`;
    } catch (err) {
      status.textContent = err.message || String(err);
    }
  });

  const saveNovelBtn = document.getElementById('cfg-save-novel');
  if (saveNovelBtn) {
    saveNovelBtn.addEventListener('click', async () => {
      const info = document.getElementById('cfg-novel-info');
      try {
        const keyInput = document.getElementById('cfg-gemini-keys');
        const rawKey = keyInput ? keyInput.value.trim() : '';
        if (rawKey && globalThis.LinguaGemini) {
          await LinguaGemini.saveEncryptedApiKey(rawKey);
          keyInput.value = '';
        }
        const stored = await browser.storage.local.get(['linguaSettings']);
        const next = {
          ...(stored.linguaSettings || {}),
          novelMode: cfgNovelModeEl ? cfgNovelModeEl.checked : true,
          contextCorrection: cfgContextCorrEl ? cfgContextCorrEl.checked : false,
          aiTone: cfgAiToneEl ? cfgAiToneEl.value : 'cizgi-roman-konusma',
          customGlossaryPrompt: cfgCustomGlossaryEl ? cfgCustomGlossaryEl.value.trim().slice(0, 600) : '',
        };
        await browser.storage.local.set({ linguaSettings: next });
        if (globalThis.LinguaRouter) await LinguaRouter.resetCooldowns();
        await refreshVaultInfo();
        if (info) {
          info.textContent = rawKey
            ? 'Roman & diyalog tonu kaydedildi ve Gemini anahtarı AES-GCM 256-bit ile şifrelendi.'
            : 'Roman & diyalog tonu ayarları kaydedildi.';
        }
      } catch (err) {
        if (info) info.textContent = err.message || String(err);
      }
    });
  }

  const clearGeminiBtn = document.getElementById('cfg-clear-gemini');
  if (clearGeminiBtn) {
    clearGeminiBtn.addEventListener('click', async () => {
      if (globalThis.LinguaGemini) await LinguaGemini.clearEncryptedApiKey();
      const keyInput = document.getElementById('cfg-gemini-keys');
      if (keyInput) keyInput.value = '';
      await refreshVaultInfo();
      const info = document.getElementById('cfg-novel-info');
      if (info) info.textContent = 'Gemini anahtarı kasadan silindi.';
    });
  }

  const presetLocalBtn = document.getElementById('cfg-preset-local');
  if (presetLocalBtn) {
    presetLocalBtn.addEventListener('click', async () => {
      const urlInput = document.getElementById('cfg-libre-url');
      urlInput.value = 'http://127.0.0.1:5000';
      document.getElementById('cfg-libre-key').value = '';
      const stored = await browser.storage.local.get(['linguaSettings']);
      const next = { ...(stored.linguaSettings || {}), libreUrl: 'http://127.0.0.1:5000' };
      await browser.storage.local.set({ linguaSettings: next });
      await refreshVaultInfo();
      document.getElementById('cfg-status').textContent =
        'Yerel Docker adresi (http://127.0.0.1:5000) kaydedildi. Şimdi "LibreTranslate Test Et" düğmesine basın.';
    });
  }

  document.getElementById('cfg-clear-key').addEventListener('click', async () => {
    await LinguaLibre.clearEncryptedApiKey();
    document.getElementById('cfg-libre-key').value = '';
    await refreshVaultInfo();
    document.getElementById('cfg-status').textContent = 'LibreTranslate API anahtarı kasadan silindi.';
  });

  document.getElementById('cfg-test').addEventListener('click', async () => {
    const status = document.getElementById('cfg-status');
    status.textContent = 'LibreTranslate bağlantısı test ediliyor...';
    try {
      const res = await LinguaLibre.testConnection(
        document.getElementById('cfg-libre-url').value.trim(),
        document.getElementById('cfg-libre-key').value.trim()
      );
      status.textContent = `Bağlantı başarılı (${res.url}) · Örnek: "Hello" → "${res.sample}"`;
    } catch (err) {
      status.textContent = err.message || String(err);
    }
  });

  // Canlı zincir yenile / bekleme sıfırla
  const chainRefreshBtn = document.getElementById('cfg-chain-refresh');
  if (chainRefreshBtn) chainRefreshBtn.addEventListener('click', refreshVaultInfo);
  const chainResetBtn = document.getElementById('cfg-chain-reset');
  if (chainResetBtn) {
    chainResetBtn.addEventListener('click', async () => {
      if (globalThis.LinguaRouter) await LinguaRouter.resetCooldowns();
      await refreshVaultInfo();
    });
  }

  // 1. Öncelik: DeepL çoklu anahtar yönetimi
  const saveDeepLBtn = document.getElementById('cfg-save-deepl');
  if (saveDeepLBtn) {
    saveDeepLBtn.addEventListener('click', async () => {
      const info = document.getElementById('cfg-deepl-info');
      try {
        const raw = document.getElementById('cfg-deepl-keys').value.trim();
        const saved = await LinguaDeepL.saveEncryptedApiKeys(raw);
        document.getElementById('cfg-deepl-keys').value = '';
        if (globalThis.LinguaRouter) await LinguaRouter.resetCooldowns();
        await refreshVaultInfo();
        info.textContent = saved.saved
          ? `${saved.count} DeepL anahtarı AES-GCM 256-bit ile şifrelenip kaydedildi.`
          : 'DeepL anahtarı girilmedi (mevcut kasa temizlendi).';
      } catch (err) {
        info.textContent = err.message || String(err);
      }
    });
  }

  const testDeepLBtn = document.getElementById('cfg-test-deepl');
  if (testDeepLBtn) {
    testDeepLBtn.addEventListener('click', async () => {
      const info = document.getElementById('cfg-deepl-info');
      info.textContent = 'DeepL kota ve bağlantı kontrol ediliyor...';
      try {
        const raw = document.getElementById('cfg-deepl-keys').value.trim();
        const results = await LinguaDeepL.checkUsage(raw || undefined);
        info.textContent = results
          .map((r) =>
            r.ok
              ? `#${r.index} (${r.tier}): ${r.used.toLocaleString('tr-TR')} / ${r.limit.toLocaleString('tr-TR')} karakter kullanıldı (Kalan: ${r.remaining.toLocaleString('tr-TR')})`
              : `#${r.index}: Hata — ${r.error}`
          )
          .join(' · ');
      } catch (err) {
        info.textContent = err.message || String(err);
      }
    });
  }

  const clearDeepLBtn = document.getElementById('cfg-clear-deepl');
  if (clearDeepLBtn) {
    clearDeepLBtn.addEventListener('click', async () => {
      await LinguaDeepL.clearEncryptedApiKeys();
      document.getElementById('cfg-deepl-keys').value = '';
      await refreshVaultInfo();
      document.getElementById('cfg-deepl-info').textContent = 'DeepL anahtarları kasadan silindi.';
    });
  }

  // 2. Öncelik: MyMemory API / E-posta (5K -> 50K günlük) yönetimi
  const saveMyMemoryBtn = document.getElementById('cfg-save-mymemory');
  if (saveMyMemoryBtn) {
    saveMyMemoryBtn.addEventListener('click', async () => {
      const info = document.getElementById('cfg-mymemory-info');
      try {
        const raw = document.getElementById('cfg-mymemory-keys').value.trim();
        const saved = await LinguaMyMemory.saveEncryptedEntries(raw);
        document.getElementById('cfg-mymemory-keys').value = '';
        if (globalThis.LinguaRouter) await LinguaRouter.resetCooldowns();
        await refreshVaultInfo();
        info.textContent = saved.saved
          ? `${saved.count} MyMemory kaydı AES-GCM 256-bit ile şifrelenip kaydedildi.`
          : 'MyMemory kaydı girilmedi (mevcut kasa temizlendi).';
      } catch (err) {
        info.textContent = err.message || String(err);
      }
    });
  }

  const testMyMemoryBtn = document.getElementById('cfg-test-mymemory');
  if (testMyMemoryBtn) {
    testMyMemoryBtn.addEventListener('click', async () => {
      const info = document.getElementById('cfg-mymemory-info');
      info.textContent = 'MyMemory bağlantısı test ediliyor...';
      try {
        const raw = document.getElementById('cfg-mymemory-keys').value.trim();
        const results = await LinguaMyMemory.testConnection(raw || undefined);
        info.textContent = results
          .map((r) =>
            r.ok
              ? `#${r.index} (${r.mode}): "Hello" → "${r.sample}"`
              : `#${r.index} (${r.mode}): Hata — ${r.error}`
          )
          .join(' · ');
      } catch (err) {
        info.textContent = err.message || String(err);
      }
    });
  }

  const clearMyMemoryBtn = document.getElementById('cfg-clear-mymemory');
  if (clearMyMemoryBtn) {
    clearMyMemoryBtn.addEventListener('click', async () => {
      await LinguaMyMemory.clearEncryptedEntries();
      document.getElementById('cfg-mymemory-keys').value = '';
      await refreshVaultInfo();
      document.getElementById('cfg-mymemory-info').textContent = 'MyMemory kayıtları kasadan silindi.';
    });
  }

  // Bekleyen sağ-tık görselini veya ekran görüntüsünü aç
  const pending = await browser.storage.local.get(['linguaPendingImage']);
  if (pending && pending.linguaPendingImage && pending.linguaPendingImage.dataUrl) {
    const dataUrl = pending.linguaPendingImage.dataUrl;
    await browser.storage.local.remove(['linguaPendingImage']);
    if (location.hash === '#ekran') {
      showSection('ekran');
      processScreenDataUrl(dataUrl);
    } else {
      showSection('gorsel');
      await loadImageToPreview(dataUrl);
    }
  } else if (location.hash) {
    const target = location.hash.replace('#', '');
    if (document.getElementById('sec-' + target)) showSection(target);
  }

  refreshKpis();
  void currentScreenDataUrl;
})();
