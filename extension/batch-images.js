/**
 * LINGUA AI — Eklenti İçi Toplu Fotoğraf Çevirisi (100+)
 * Orijinal Türkçe/Unicode dosya adlarını korur, tek tek veya offline ZIP olarak indirir.
 */
(function () {
  'use strict';

  const fileInput = document.getElementById('batch-img-input');
  const folderInput = document.getElementById('batch-folder-input');
  const tgtLangEl = document.getElementById('batch-tgt-lang');
  const styleEl = document.getElementById('batch-style');
  const formatEl = document.getElementById('batch-format');
  const keepNameEl = document.getElementById('batch-keep-name');
  const smartBubbleEl = document.getElementById('batch-smart-bubble');
  const skipWatermarksEl = document.getElementById('batch-skip-watermarks');
  const contextCorrEl = document.getElementById('batch-context-correction');
  const aiToneEl = document.getElementById('batch-ai-tone');

  const startBtn = document.getElementById('batch-start-btn');
  const pauseBtn = document.getElementById('batch-pause-btn');
  const cancelBtn = document.getElementById('batch-cancel-btn');
  const zipBtn = document.getElementById('batch-zip-btn');
  const dlEachBtn = document.getElementById('batch-dl-each-btn');
  const clearBtn = document.getElementById('batch-clear-btn');

  const kpiTotal = document.getElementById('batch-kpi-total');
  const kpiDone = document.getElementById('batch-kpi-done');
  const kpiErr = document.getElementById('batch-kpi-err');
  const statusEl = document.getElementById('batch-status');
  const progressBar = document.getElementById('batch-progress-bar');
  const listEl = document.getElementById('batch-list');

  if (!fileInput || !tgtLangEl || !startBtn || !listEl) return;

  /** @type {Array<{id:string, file:File, origName:string, status:string, info:string, engine:string, outBlob:Blob|null, outName:string, previewUrl:string, outPreviewUrl:string|null}>} */
  let items = [];
  let isRunning = false;
  let isPaused = false;
  let isCancelled = false;

  const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;

  function fillLanguages() {
    if (!window.LinguaTranslator || !Array.isArray(window.LinguaTranslator.LANGUAGES)) return;
    tgtLangEl.textContent = '';
    window.LinguaTranslator.LANGUAGES.forEach((lang) => {
      if (lang.code === 'auto') return;
      const opt = document.createElement('option');
      opt.value = lang.code;
      opt.textContent = lang.name;
      tgtLangEl.appendChild(opt);
    });
    if (window.LinguaLibre && typeof window.LinguaLibre.getConfig === 'function') {
      window.LinguaLibre.getConfig()
        .then((cfg) => {
          tgtLangEl.value = (cfg && cfg.targetLang) || 'tr';
          if (styleEl && cfg && cfg.style) styleEl.value = cfg.style;
        })
        .catch(() => {
          tgtLangEl.value = 'tr';
        });
    } else {
      tgtLangEl.value = 'tr';
    }
    if (window.LinguaGemini && typeof window.LinguaGemini.getConfig === 'function') {
      window.LinguaGemini.getConfig()
        .then((gcfg) => {
          if (contextCorrEl) contextCorrEl.checked = Boolean(gcfg && gcfg.contextCorrection);
          if (aiToneEl && gcfg && gcfg.aiTone) aiToneEl.value = gcfg.aiTone;
        })
        .catch(() => {});
    }
  }

  function sanitizeFilename(name) {
    // Türkçe karakterleri (ç, ğ, ı, İ, ö, ş, ü) koruyarak yalnızca geçersiz Windows dosya karakterlerini temizle
    return String(name || 'gorsel.png').replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').trim() || 'gorsel.png';
  }

  function resolveOutputSpec(file, formatChoice, keepName, targetLang, index) {
    const rawBase = String(file.name || `gorsel-${index + 1}.png`);
    const dotIdx = rawBase.lastIndexOf('.');
    const origStem = dotIdx > 0 ? rawBase.slice(0, dotIdx) : rawBase;
    const origExt = dotIdx > 0 ? rawBase.slice(dotIdx + 1).toLowerCase() : 'png';

    let ext = origExt;
    let mime = file.type || 'image/png';
    if (formatChoice === 'png') {
      ext = 'png';
      mime = 'image/png';
    } else if (formatChoice === 'jpeg') {
      ext = 'jpg';
      mime = 'image/jpeg';
    } else if (formatChoice === 'webp') {
      ext = 'webp';
      mime = 'image/webp';
    } else {
      if (origExt === 'jpg' || origExt === 'jpeg') mime = 'image/jpeg';
      else if (origExt === 'webp') mime = 'image/webp';
      else {
        ext = 'png';
        mime = 'image/png';
      }
    }

    const stem = keepName ? origStem : `${origStem}-${targetLang}`;
    return { name: sanitizeFilename(`${stem}.${ext}`), mime };
  }

  function ensureUniqueName(name, used) {
    if (!used.has(name.toLowerCase())) {
      used.add(name.toLowerCase());
      return name;
    }
    const dotIdx = name.lastIndexOf('.');
    const stem = dotIdx > 0 ? name.slice(0, dotIdx) : name;
    const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
    let n = 2;
    while (used.has(`${stem} (${n})${ext}`.toLowerCase())) n++;
    const unique = `${stem} (${n})${ext}`;
    used.add(unique.toLowerCase());
    return unique;
  }

  function loadImageEl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
      img.src = dataUrl;
    });
  }

  function canvasToBlob(canvas, mime) {
    return new Promise((resolve, reject) => {
      const quality = mime === 'image/png' ? undefined : 0.92;
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Görsel dışa aktarılamadı.'));
        },
        mime,
        quality
      );
    });
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function revokeItemUrls(item) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    if (item.outPreviewUrl) URL.revokeObjectURL(item.outPreviewUrl);
  }

  function updateSummary() {
    const total = items.length;
    const done = items.filter((i) => i.status === 'done').length;
    const err = items.filter((i) => i.status === 'error').length;
    const processed = done + err;
    const pct = total > 0 ? Math.round((processed / total) * 100) : 0;

    kpiTotal.textContent = String(total);
    kpiDone.textContent = String(done);
    kpiErr.textContent = String(err);
    progressBar.style.width = `${pct}%`;

    startBtn.disabled = isRunning || total === 0;
    pauseBtn.disabled = !isRunning;
    pauseBtn.textContent = isPaused ? 'Devam Et' : 'Duraklat';
    cancelBtn.disabled = !isRunning;
    zipBtn.disabled = isRunning || done === 0;
    dlEachBtn.disabled = isRunning || done === 0;
    clearBtn.disabled = isRunning || total === 0;
    fileInput.disabled = isRunning;
    folderInput.disabled = isRunning;
  }

  function statusLabel(st) {
    if (st === 'running') return 'Çevriliyor...';
    if (st === 'done') return 'Hazır';
    if (st === 'error') return 'Hata';
    if (st === 'cancelled') return 'İptal';
    return 'Bekliyor';
  }

  function renderItemCard(item) {
    let card = listEl.querySelector(`[data-id="${item.id}"]`);
    if (!card) {
      card = document.createElement('div');
      card.className = 'batch-item';
      card.dataset.id = item.id;

      const wrap = document.createElement('div');
      wrap.className = 'batch-thumb-wrap';

      const img = document.createElement('img');
      img.className = 'batch-thumb';
      img.alt = item.origName;
      wrap.appendChild(img);

      const badge = document.createElement('span');
      badge.className = 'batch-badge';
      wrap.appendChild(badge);

      const body = document.createElement('div');
      body.className = 'batch-body';

      const nameEl = document.createElement('div');
      nameEl.className = 'batch-name';
      nameEl.title = item.origName;
      nameEl.textContent = item.origName;

      const infoEl = document.createElement('div');
      infoEl.className = 'batch-info';

      const actions = document.createElement('div');
      actions.className = 'batch-actions';

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'secondary-btn batch-dl-btn';
      dlBtn.textContent = 'İndir';
      dlBtn.addEventListener('click', () => {
        if (item.outBlob) triggerBlobDownload(item.outBlob, item.outName || item.origName);
      });

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'secondary-btn batch-rm-btn';
      rmBtn.textContent = 'Kaldır';
      rmBtn.addEventListener('click', () => {
        if (isRunning) return;
        revokeItemUrls(item);
        items = items.filter((x) => x.id !== item.id);
        card.remove();
        updateSummary();
      });

      actions.append(dlBtn, rmBtn);
      body.append(nameEl, infoEl, actions);
      card.append(wrap, body);
      listEl.appendChild(card);
    }

    const img = card.querySelector('.batch-thumb');
    const desiredSrc = item.outPreviewUrl || item.previewUrl;
    if (img && img.src !== desiredSrc) img.src = desiredSrc;

    const badge = card.querySelector('.batch-badge');
    if (badge) {
      badge.className = `batch-badge ${item.status}`;
      badge.textContent = statusLabel(item.status);
    }

    const infoEl = card.querySelector('.batch-info');
    if (infoEl) {
      infoEl.textContent = item.info || (item.engine ? `Motor: ${item.engine}` : '');
    }

    const dlBtn = card.querySelector('.batch-dl-btn');
    if (dlBtn) dlBtn.disabled = !item.outBlob;

    const rmBtn = card.querySelector('.batch-rm-btn');
    if (rmBtn) rmBtn.disabled = isRunning;
  }

  function renderAll() {
    listEl.textContent = '';
    items.forEach(renderItemCard);
    updateSummary();
  }

  function addFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => {
      if (f.type && f.type.startsWith('image/')) return true;
      return IMAGE_EXT_RE.test(f.name || '');
    });
    if (incoming.length === 0) {
      statusEl.textContent = 'Seçilen dosyalar arasında desteklenen görsel bulunamadı.';
      return;
    }

    incoming.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true, sensitivity: 'base' }));

    incoming.forEach((file) => {
      const id = 'bi-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      const item = {
        id,
        file,
        origName: file.name,
        status: 'pending',
        info: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        engine: '',
        outBlob: null,
        outName: file.name,
        previewUrl: URL.createObjectURL(file),
        outPreviewUrl: null,
      };
      items.push(item);
      renderItemCard(item);
    });

    statusEl.textContent = `${items.length} fotoğraf hazır. "Toplu Çeviriyi Başlat" düğmesine tıklayın.`;
    updateSummary();
  }

  async function waitWhilePaused() {
    while (isPaused && !isCancelled) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  async function runBatch() {
    if (isRunning || items.length === 0) return;
    if (!window.LinguaImageTranslator) {
      statusEl.textContent = 'Görsel çeviri modülü yüklenemedi.';
      return;
    }

    isRunning = true;
    isPaused = false;
    isCancelled = false;
    const targetLang = tgtLangEl.value || 'tr';
    const style = styleEl.value || 'dogal';
    const formatChoice = formatEl.value || 'original';
    const keepName = Boolean(keepNameEl.checked);
    const usedNames = new Set();

    updateSummary();
    renderAll();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.status === 'done' && item.outBlob) {
        usedNames.add(item.outName.toLowerCase());
        continue;
      }

      await waitWhilePaused();
      if (isCancelled) {
        item.status = 'cancelled';
        item.info = 'İptal edildi';
        renderItemCard(item);
        continue;
      }

      item.status = 'running';
      item.info = 'OCR ve çeviri yapılıyor...';
      statusEl.textContent = `İşleniyor (${i + 1}/${items.length}): ${item.origName}`;
      renderItemCard(item);

      try {
        const spec = resolveOutputSpec(item.file, formatChoice, keepName, targetLang, i);
        item.outName = ensureUniqueName(spec.name, usedNames);

        const dataUrl = await window.LinguaImageTranslator.fileToDataUrl(item.file);
        const result = await window.LinguaImageTranslator.translateImageDataUrl(
          dataUrl,
          targetLang,
          style,
          {
            smartBubbleDetect: smartBubbleEl ? Boolean(smartBubbleEl.checked) : true,
            skipWatermarks: skipWatermarksEl ? Boolean(skipWatermarksEl.checked) : true,
            contextCorrection: contextCorrEl ? Boolean(contextCorrEl.checked) : false,
            aiTone: aiToneEl ? aiToneEl.value : 'cizgi-roman-konusma',
          }
        );
        const imgEl = await loadImageEl(dataUrl);

        const canvas = document.createElement('canvas');
        canvas.width = imgEl.naturalWidth || imgEl.width;
        canvas.height = imgEl.naturalHeight || imgEl.height;

        if (result.blocks && result.blocks.length > 0) {
          window.LinguaImageTranslator.renderTranslatedCanvas(imgEl, result.blocks, canvas);
        } else {
          const ctx = canvas.getContext('2d');
          ctx.drawImage(imgEl, 0, 0);
        }

        const blob = await canvasToBlob(canvas, spec.mime);
        if (item.outPreviewUrl) URL.revokeObjectURL(item.outPreviewUrl);
        item.outBlob = blob;
        item.outPreviewUrl = URL.createObjectURL(blob);
        item.engine = result.engine || '';
        item.status = 'done';
        item.info =
          result.blocks && result.blocks.length > 0
            ? `${result.blocks.length} metin bloğu · ${result.engine || 'ok'}`
            : 'Metin bulunamadı (orijinal korundu)';
      } catch (err) {
        item.status = 'error';
        item.info = (err && err.message) || 'Çeviri sırasında hata oluştu.';
      }

      renderItemCard(item);
      updateSummary();
    }

    isRunning = false;
    isPaused = false;
    const done = items.filter((x) => x.status === 'done').length;
    const err = items.filter((x) => x.status === 'error').length;

    if (isCancelled) {
      statusEl.textContent = `İşlem durduruldu. ${done} görsel hazır, ${err} hatalı.`;
    } else {
      statusEl.textContent = `Tamamlandı! ${done} görsel çevrildi${err > 0 ? `, ${err} hatalı` : ''}. "Tümünü ZIP İndir" ile hepsini kaydedebilirsiniz.`;
    }
    updateSummary();
    renderAll();
  }

  async function downloadAllAsZip() {
    const doneItems = items.filter((x) => x.status === 'done' && x.outBlob);
    if (doneItems.length === 0) return;

    if (!window.JSZip) {
      statusEl.textContent = 'ZIP modülü bulunamadı; dosyalar tek tek indiriliyor...';
      await downloadIndividually();
      return;
    }

    zipBtn.disabled = true;
    const origText = zipBtn.textContent;
    zipBtn.textContent = 'ZIP hazırlanıyor...';
    statusEl.textContent = `${doneItems.length} görsel ZIP dosyasına paketleniyor...`;

    try {
      const zip = new window.JSZip();
      for (const item of doneItems) {
        zip.file(item.outName || item.origName, item.outBlob);
      }
      const zipBlob = await zip.generateAsync(
        { type: 'blob', compression: 'STORE' },
        (meta) => {
          statusEl.textContent = `ZIP hazırlanıyor... %${Math.round(meta.percent)}`;
        }
      );
      const stamp = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(zipBlob, `lingua-ai-toplu-ceviri-${stamp}.zip`);
      statusEl.textContent = `${doneItems.length} görsel tek ZIP dosyası olarak indirildi.`;
    } catch (err) {
      statusEl.textContent = 'ZIP oluşturulamadı: ' + ((err && err.message) || String(err));
    } finally {
      zipBtn.textContent = origText;
      updateSummary();
    }
  }

  async function downloadIndividually() {
    const doneItems = items.filter((x) => x.status === 'done' && x.outBlob);
    if (doneItems.length === 0) return;
    statusEl.textContent = `${doneItems.length} dosya sırayla indiriliyor...`;
    for (let i = 0; i < doneItems.length; i++) {
      const item = doneItems[i];
      triggerBlobDownload(item.outBlob, item.outName || item.origName);
      await new Promise((r) => setTimeout(r, 180));
    }
    statusEl.textContent = `${doneItems.length} dosya indirme kuyruğuna eklendi.`;
  }

  fileInput.addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });

  if (folderInput) {
    folderInput.addEventListener('change', (e) => {
      addFiles(e.target.files);
      e.target.value = '';
    });
  }

  startBtn.addEventListener('click', runBatch);

  pauseBtn.addEventListener('click', () => {
    if (!isRunning) return;
    isPaused = !isPaused;
    statusEl.textContent = isPaused ? 'Duraklatıldı. Devam etmek için tıklayın.' : 'Devam ediliyor...';
    updateSummary();
  });

  cancelBtn.addEventListener('click', () => {
    if (!isRunning) return;
    isCancelled = true;
    isPaused = false;
    statusEl.textContent = 'İptal ediliyor...';
  });

  zipBtn.addEventListener('click', downloadAllAsZip);
  dlEachBtn.addEventListener('click', downloadIndividually);

  clearBtn.addEventListener('click', () => {
    if (isRunning) return;
    items.forEach(revokeItemUrls);
    items = [];
    listEl.textContent = '';
    progressBar.style.width = '0%';
    statusEl.textContent = 'Liste temizlendi. Yeni fotoğraflar seçebilirsiniz.';
    updateSummary();
  });

  fillLanguages();
  updateSummary();
})();
