/**
 * LINGUA AI — Popup Mantığı
 */
(async function () {
  'use strict';

  const sourceLangEl = document.getElementById('source-lang');
  const targetLangEl = document.getElementById('target-lang');
  const sourceTextEl = document.getElementById('source-text');
  const styleSelectEl = document.getElementById('style-select');
  const translateBtn = document.getElementById('btn-translate');
  const statusEl = document.getElementById('status-msg');
  const resultBox = document.getElementById('result-box');
  const detectedLangEl = document.getElementById('detected-lang');
  const resultTextEl = document.getElementById('result-text');
  const historyListEl = document.getElementById('history-list');
  const historySearchEl = document.getElementById('history-search');
  const favoritesListEl = document.getElementById('favorites-list');
  const favBtn = document.getElementById('btn-fav');

  let lastResultItem = null;

  function populateLanguages() {
    LinguaTranslator.LANGUAGES.forEach((lang) => {
      const o1 = document.createElement('option');
      o1.value = lang.code;
      o1.textContent = lang.name;
      sourceLangEl.appendChild(o1);

      if (lang.code !== 'auto') {
        const o2 = document.createElement('option');
        o2.value = lang.code;
        o2.textContent = lang.name;
        targetLangEl.appendChild(o2);
      }
    });
    sourceLangEl.value = 'auto';
    targetLangEl.value = 'tr';
  }

  function showError(msg) {
    statusEl.textContent = msg;
    statusEl.hidden = false;
  }

  function clearError() {
    statusEl.hidden = true;
    statusEl.textContent = '';
  }

  async function applyTheme(theme) {
    document.body.classList.toggle('light', theme === 'light');
  }

  populateLanguages();

  const config = await LinguaLibre.getConfig();
  targetLangEl.value = config.targetLang || 'tr';
  styleSelectEl.value = config.style || 'dogal';
  applyTheme(config.theme || 'dark');

  document.getElementById('btn-theme').addEventListener('click', async () => {
    const next = document.body.classList.contains('light') ? 'dark' : 'light';
    applyTheme(next);
    const data = await browser.storage.local.get(['linguaSettings']);
    await browser.storage.local.set({
      linguaSettings: { ...(data.linguaSettings || {}), theme: next },
    });
  });

  document.getElementById('btn-open-dashboard').addEventListener('click', () => {
    browser.tabs.create({ url: browser.runtime.getURL('options.html') });
  });

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const target = document.getElementById('tab-' + btn.dataset.tab);
      if (target) target.classList.add('active');
      if (btn.dataset.tab === 'history') renderHistory();
      if (btn.dataset.tab === 'favorites') renderFavorites();
    });
  });

  document.getElementById('btn-swap').addEventListener('click', () => {
    if (sourceLangEl.value === 'auto') return;
    const prev = sourceLangEl.value;
    sourceLangEl.value = targetLangEl.value;
    targetLangEl.value = prev;
  });

  translateBtn.addEventListener('click', async () => {
    const text = sourceTextEl.value.trim();
    if (!text) {
      showError('Lütfen çevrilecek bir metin girin.');
      return;
    }
    clearError();
    translateBtn.disabled = true;
    translateBtn.textContent = 'Çevriliyor...';
    try {
      const res = await browser.runtime.sendMessage({
        type: 'LINGUA_TRANSLATE_TEXT',
        text,
        sourceLang: sourceLangEl.value,
        targetLang: targetLangEl.value,
        style: styleSelectEl.value,
        detailed: false,
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Çeviri yapılamadı.');
      const r = res.result;
      lastResultItem = {
        id: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        sourceText: r.sourceText,
        translation: r.translation,
        detectedLangName: r.detectedLangName,
        targetLang: r.targetLang,
        style: r.style,
        favorite: false,
      };
      detectedLangEl.textContent = `${r.detectedLangName} → ${LinguaTranslator.getLanguageName(r.targetLang)}${r.engine ? ' · ' + r.engine : ''}`;
      resultTextEl.textContent = r.translation;
      favBtn.textContent = '☆';
      resultBox.hidden = false;
    } catch (err) {
      showError(err.message || 'Bağlantı hatası.');
    } finally {
      translateBtn.disabled = false;
      translateBtn.textContent = 'Çevir';
    }
  });

  document.getElementById('btn-copy').addEventListener('click', async (e) => {
    if (!resultTextEl.textContent) return;
    await navigator.clipboard.writeText(resultTextEl.textContent);
    e.target.textContent = 'Kopyalandı';
    setTimeout(() => (e.target.textContent = 'Kopyala'), 1200);
  });

  document.getElementById('btn-speak').addEventListener('click', () => {
    if (!resultTextEl.textContent) return;
    try {
      LinguaTranslator.speakText(resultTextEl.textContent, targetLangEl.value);
    } catch (err) {
      showError(err.message);
    }
  });

  favBtn.addEventListener('click', async () => {
    if (!lastResultItem) return;
    const res = await browser.runtime.sendMessage({
      type: 'LINGUA_TOGGLE_FAVORITE',
      item: lastResultItem,
    });
    if (res && res.ok) {
      lastResultItem.favorite = res.favorite;
      favBtn.textContent = res.favorite ? '★' : '☆';
    }
  });

  document.getElementById('tool-screenshot').addEventListener('click', async () => {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs[0]) {
      await browser.tabs.sendMessage(tabs[0].id, { type: 'LINGUA_START_SCREENSHOT_SELECT' }).catch(() => {});
      window.close();
    }
  });
  document.getElementById('tool-image').addEventListener('click', () => {
    browser.tabs.create({ url: browser.runtime.getURL('options.html#gorsel') });
  });
  const batchImageBtn = document.getElementById('tool-batch-image');
  if (batchImageBtn) {
    batchImageBtn.addEventListener('click', () => {
      browser.tabs.create({ url: browser.runtime.getURL('options.html#toplu-gorsel') });
    });
  }
  document.getElementById('tool-page').addEventListener('click', async () => {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs[0]) {
      await browser.tabs.sendMessage(tabs[0].id, { type: 'LINGUA_TOGGLE_PAGE_TRANSLATE' }).catch(() => {});
      window.close();
    }
  });
  document.getElementById('tool-pdf').addEventListener('click', () => {
    browser.tabs.create({ url: browser.runtime.getURL('options.html#pdf') });
  });
  document.getElementById('tool-settings').addEventListener('click', () => {
    browser.tabs.create({ url: browser.runtime.getURL('options.html#ayarlar') });
  });

  function renderRecordList(container, items, isFavList) {
    container.innerHTML = '';
    if (!items || items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = isFavList
        ? 'Henüz favori çeviri kaydedilmedi.'
        : 'Henüz çeviri geçmişi bulunmuyor.';
      container.appendChild(empty);
      return;
    }
    items.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'record-item';

      const meta = document.createElement('div');
      meta.className = 'record-meta';
      const pair = document.createElement('span');
      pair.textContent = `${item.detectedLangName || 'Oto'} → ${LinguaTranslator.getLanguageName(item.targetLang || 'tr')}`;
      const date = document.createElement('span');
      date.textContent = item.createdAt
        ? new Date(item.createdAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
        : '';
      meta.appendChild(pair);
      meta.appendChild(date);

      const src = document.createElement('div');
      src.className = 'record-src';
      src.textContent = item.sourceText || '';

      const tgt = document.createElement('div');
      tgt.className = 'record-tgt';
      tgt.textContent = item.translation || '';

      const actions = document.createElement('div');
      actions.className = 'record-actions';

      const copyBtn = document.createElement('button');
      copyBtn.className = 'mini-btn';
      copyBtn.type = 'button';
      copyBtn.textContent = 'Kopyala';
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(item.translation || '');
        copyBtn.textContent = 'Kopyalandı';
        setTimeout(() => (copyBtn.textContent = 'Kopyala'), 1000);
      });

      const favToggle = document.createElement('button');
      favToggle.className = 'mini-btn';
      favToggle.type = 'button';
      favToggle.textContent = item.favorite ? 'Favoriden Çıkar' : 'Favorile';
      favToggle.addEventListener('click', async () => {
        await browser.runtime.sendMessage({ type: 'LINGUA_TOGGLE_FAVORITE', item });
        renderHistory();
        renderFavorites();
      });

      actions.appendChild(copyBtn);
      actions.appendChild(favToggle);

      card.appendChild(meta);
      card.appendChild(src);
      card.appendChild(tgt);
      card.appendChild(actions);
      container.appendChild(card);
    });
  }

  async function renderHistory() {
    const data = await browser.storage.local.get(['linguaHistory']);
    const query = (historySearchEl.value || '').trim().toLowerCase();
    const list = (Array.isArray(data.linguaHistory) ? data.linguaHistory : []).filter(
      (item) =>
        !query ||
        String(item.sourceText || '').toLowerCase().includes(query) ||
        String(item.translation || '').toLowerCase().includes(query)
    );
    renderRecordList(historyListEl, list, false);
  }

  async function renderFavorites() {
    const data = await browser.storage.local.get(['linguaFavorites']);
    renderRecordList(favoritesListEl, Array.isArray(data.linguaFavorites) ? data.linguaFavorites : [], true);
  }

  historySearchEl.addEventListener('input', renderHistory);

  document.getElementById('btn-clear-history').addEventListener('click', async () => {
    await browser.storage.local.set({ linguaHistory: [] });
    renderHistory();
  });
})();
