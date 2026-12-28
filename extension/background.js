/**
 * LINGUA AI — Arka Plan Betiği (Firefox MV3 & Chrome MV3 Service Worker uyumlu)
 * Sağ tık görsel çevirisinde yeni sayfa açmak yerine doğrudan sayfadaki görselin
 * üzerine hedef dilde çeviri katmanı yerleştirir.
 */
(function () {
  'use strict';

  const HISTORY_KEY = 'linguaHistory';
  const FAVORITES_KEY = 'linguaFavorites';
  const PENDING_IMAGE_KEY = 'linguaPendingImage';
  const MAX_HISTORY = 200;

  async function saveHistoryEntry(entry) {
    const config = await LinguaLibre.getConfig();
    if (!config.saveHistory) return null;
    const data = await browser.storage.local.get([HISTORY_KEY]);
    const list = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
    const item = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      createdAt: new Date().toISOString(),
      type: entry.type || 'text',
      sourceText: String(entry.sourceText || '').slice(0, 1200),
      translation: String(entry.translation || '').slice(0, 2000),
      sourceLang: entry.sourceLang || 'auto',
      detectedLangName: entry.detectedLangName || 'Otomatik',
      targetLang: entry.targetLang || 'tr',
      style: entry.style || 'dogal',
      favorite: false,
    };
    list.unshift(item);
    await browser.storage.local.set({ [HISTORY_KEY]: list.slice(0, MAX_HISTORY) });
    return item;
  }

  function setupContextMenus() {
    if (!browser.contextMenus) return;
    browser.contextMenus.removeAll(() => {
      browser.contextMenus.create({
        id: 'lingua-translate-selection',
        title: 'Seçili metni LINGUA AI ile çevir',
        contexts: ['selection'],
      });
      browser.contextMenus.create({
        id: 'lingua-translate-image',
        title: 'Görseli LINGUA AI ile Çevir (Üzerinde Göster)',
        contexts: ['image'],
      });
      browser.contextMenus.create({
        id: 'lingua-translate-page',
        title: 'Tüm Sayfayı LINGUA AI ile Çevir',
        contexts: ['page'],
      });
      browser.contextMenus.create({
        id: 'lingua-screenshot-translate',
        title: 'Ekran Bölgesi Seç ve Çevir',
        contexts: ['page'],
      });
    });
  }

  const inFlightImageKeys = new Set();
  const imageResultCache = new Map();
  const MAX_IMG_CACHE = 24;

  const rootThis = typeof globalThis !== 'undefined' ? globalThis : self;

  async function makeImageCacheKey(dataUrl, targetLang, style) {
    const dHash =
      rootThis && rootThis.LinguaImageTranslator && rootThis.LinguaImageTranslator.computeImageDHash
        ? await rootThis.LinguaImageTranslator.computeImageDHash(dataUrl)
        : '';
    if (dHash) return `${targetLang}|${style}|dhash:${dHash}`;
    const s = String(dataUrl || '');
    const head = s.slice(0, 64);
    const mid = s.slice(Math.floor(s.length / 2), Math.floor(s.length / 2) + 64);
    const tail = s.slice(-64);
    return `${targetLang}|${style}|${s.length}|${head}|${mid}|${tail}`;
  }

  function cacheImageResult(key, result) {
    if (imageResultCache.size >= MAX_IMG_CACHE) {
      const oldest = imageResultCache.keys().next().value;
      if (oldest) imageResultCache.delete(oldest);
    }
    imageResultCache.set(key, result);
  }

  async function fetchImageAsDataUrl(srcUrl) {
    if (/^data:image\//i.test(srcUrl)) return srcUrl;
    let res;
    try {
      res = await fetch(srcUrl, { credentials: 'omit' });
    } catch (_) {
      throw new Error('Bu site görselin doğrudan okunmasını engelliyor (CORS). Görsel üzerine gelip hızlı çeviri düğmesini deneyin veya ekran görüntüsü çevirisini (Alt+S) kullanın.');
    }
    if (!res.ok) throw new Error('Görsel indirilemedi (' + res.status + ').');
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Görsel verisi dönüştürülemedi.'));
      reader.readAsDataURL(blob);
    });
  }

  async function runInlineImageTranslation(tabId, srcUrl, dataUrlOverride) {
    const reqKey = `${tabId}::${srcUrl}`;
    if (inFlightImageKeys.has(reqKey)) return;
    inFlightImageKeys.add(reqKey);

    try {
      const config = await LinguaLibre.getConfig();
      const targetLang = config.targetLang || 'tr';
      const style = config.style || 'dogal';
      const targetLangName = LinguaTranslator.getLanguageName(targetLang);

      await browser.tabs.sendMessage(tabId, {
        type: 'LINGUA_IMAGE_OVERLAY_LOADING',
        srcUrl,
        targetLang,
        targetLangName,
      });

      const rawDataUrl = dataUrlOverride || (await fetchImageAsDataUrl(srcUrl));
      const optimizedDataUrl = await LinguaImageTranslator.optimizeImageDataUrl(rawDataUrl);
      const cacheKey = await makeImageCacheKey(optimizedDataUrl, targetLang, style);

      let result = imageResultCache.get(cacheKey);
      if (!result) {
        result = await LinguaImageTranslator.translateImageDataUrl(
          optimizedDataUrl,
          targetLang,
          style
        );
        cacheImageResult(cacheKey, result);
        await saveHistoryEntry({
          type: 'image',
          sourceText: result.extractedText,
          translation: result.translatedText,
          sourceLang: result.detectedLangCode,
          detectedLangName: result.detectedLangName,
          targetLang,
          style,
        });
      }

      await browser.tabs.sendMessage(tabId, {
        type: 'LINGUA_IMAGE_OVERLAY_RESULT',
        srcUrl,
        targetLang,
        targetLangName,
        sourceDataUrl: optimizedDataUrl,
        result,
      });
    } catch (err) {
      await browser.tabs
        .sendMessage(tabId, {
          type: 'LINGUA_IMAGE_OVERLAY_ERROR',
          srcUrl,
          message: err.message || String(err),
        })
        .catch(() => {});
    } finally {
      inFlightImageKeys.delete(reqKey);
    }
  }

  if (browser.runtime && browser.runtime.onInstalled) {
    browser.runtime.onInstalled.addListener(() => {
      setupContextMenus();
    });
  }
  if (browser.runtime && browser.runtime.onStartup) {
    browser.runtime.onStartup.addListener(() => {
      setupContextMenus();
    });
  }
  setupContextMenus();

  if (browser.contextMenus && browser.contextMenus.onClicked) {
    browser.contextMenus.onClicked.addListener(async (info, tab) => {
      try {
        if (info.menuItemId === 'lingua-translate-selection' && info.selectionText && tab) {
          const config = await LinguaLibre.getConfig();
          await browser.tabs.sendMessage(tab.id, {
            type: 'LINGUA_SHOW_INLINE_LOADING',
            text: info.selectionText,
          });
          const result = await LinguaTranslator.translateText({
            text: info.selectionText,
            targetLang: config.targetLang,
            style: config.style,
            detailed: false,
          });
          await saveHistoryEntry({ type: 'text', ...result });
          await browser.tabs.sendMessage(tab.id, {
            type: 'LINGUA_SHOW_INLINE_RESULT',
            result,
          });
        } else if (info.menuItemId === 'lingua-translate-image' && info.srcUrl && tab) {
          // Yeni sayfa açmak yerine doğrudan sayfadaki görselin üzerinde çeviri yap
          await runInlineImageTranslation(tab.id, info.srcUrl, null);
        } else if (info.menuItemId === 'lingua-translate-page' && tab) {
          await browser.tabs.sendMessage(tab.id, { type: 'LINGUA_TOGGLE_PAGE_TRANSLATE' });
        } else if (info.menuItemId === 'lingua-screenshot-translate' && tab) {
          await browser.tabs.sendMessage(tab.id, { type: 'LINGUA_START_SCREENSHOT_SELECT' });
        }
      } catch (err) {
        if (tab && tab.id) {
          browser.tabs
            .sendMessage(tab.id, {
              type: 'LINGUA_SHOW_INLINE_ERROR',
              message: err.message || String(err),
            })
            .catch(() => {});
        }
      }
    });
  }

  if (browser.commands && browser.commands.onCommand) {
    browser.commands.onCommand.addListener(async (command) => {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const tab = tabs && tabs[0];
      if (!tab) return;
      if (command === 'capture-screenshot') {
        browser.tabs.sendMessage(tab.id, { type: 'LINGUA_START_SCREENSHOT_SELECT' }).catch(() => {});
      } else if (command === 'translate-page') {
        browser.tabs.sendMessage(tab.id, { type: 'LINGUA_TOGGLE_PAGE_TRANSLATE' }).catch(() => {});
      } else if (command === 'quick-translate') {
        browser.tabs.create({ url: browser.runtime.getURL('options.html#metin') });
      }
    });
  }

  if (browser.runtime && browser.runtime.onMessage) {
    browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message && message.type === 'LINGUA_OFFSCREEN_OCR') return false;
      (async () => {
        try {
          if (message.type === 'LINGUA_TRANSLATE_TEXT') {
            const config = await LinguaLibre.getConfig();
            const result = await LinguaTranslator.translateText({
              text: message.text,
              sourceLang: message.sourceLang || 'auto',
              targetLang: message.targetLang || config.targetLang,
              style: message.style || config.style,
              detailed: message.detailed !== false,
            });
            await saveHistoryEntry({ type: 'text', ...result });
            return { ok: true, result };
          }
          if (message.type === 'LINGUA_TRANSLATE_BATCH') {
            const config = await LinguaLibre.getConfig();
            const translations = await LinguaTranslator.translateBatch(
              message.items || [],
              message.targetLang || config.targetLang,
              'auto',
              config.style || 'dogal'
            );
            return { ok: true, translations };
          }
          if (message.type === 'LINGUA_TRANSLATE_IMAGE_INLINE') {
            const tabId = sender && sender.tab ? sender.tab.id : null;
            if (!tabId) throw new Error('Aktif sekme bulunamadı.');
            await runInlineImageTranslation(tabId, message.srcUrl, message.dataUrl || null);
            return { ok: true };
          }
          if (message.type === 'LINGUA_TRANSLATE_SCREEN_INLINE') {
            const config = await LinguaLibre.getConfig();
            const targetLang = config.targetLang || 'tr';
            const style = config.style || 'dogal';
            const targetLangName = LinguaTranslator.getLanguageName(targetLang);
            const optimized = await LinguaImageTranslator.optimizeImageDataUrl(message.dataUrl);
            const cacheKey = await makeImageCacheKey(optimized, targetLang, style);
            let result = imageResultCache.get(cacheKey);
            if (!result) {
              result = await LinguaImageTranslator.translateImageDataUrl(optimized, targetLang, style);
              cacheImageResult(cacheKey, result);
              await saveHistoryEntry({
                type: 'screenshot',
                sourceText: result.extractedText,
                translation: result.translatedText,
                sourceLang: result.detectedLangCode,
                detectedLangName: result.detectedLangName,
                targetLang,
                style,
              });
            }
            return { ok: true, result, targetLang, targetLangName };
          }
          if (message.type === 'LINGUA_CAPTURE_TAB') {
            const winId = sender && sender.tab ? sender.tab.windowId : null;
            let dataUrl;
            try {
              dataUrl = await browser.tabs.captureVisibleTab(winId, { format: 'jpeg', quality: 86 });
            } catch (_) {
              dataUrl = await browser.tabs.captureVisibleTab(winId, { format: 'png' });
            }
            return { ok: true, dataUrl };
          }
          if (message.type === 'LINGUA_OPEN_IMAGE_WITH_DATA') {
            await browser.storage.local.set({
              [PENDING_IMAGE_KEY]: { dataUrl: message.dataUrl, createdAt: Date.now() },
            });
            const hash = message.section === 'ekran' ? '#ekran' : '#gorsel';
            await browser.tabs.create({
              url: browser.runtime.getURL('options.html' + hash),
            });
            return { ok: true };
          }
          if (message.type === 'LINGUA_SAVE_HISTORY') {
            const saved = await saveHistoryEntry(message.entry || {});
            return { ok: true, item: saved };
          }
          if (message.type === 'LINGUA_TOGGLE_FAVORITE') {
            const data = await browser.storage.local.get([HISTORY_KEY, FAVORITES_KEY]);
            const history = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
            const favs = Array.isArray(data[FAVORITES_KEY]) ? data[FAVORITES_KEY] : [];
            const idx = favs.findIndex((f) => f.id === message.item.id);
            if (idx >= 0) {
              favs.splice(idx, 1);
            } else {
              favs.unshift({ ...message.item, favorite: true });
            }
            const hIdx = history.findIndex((h) => h.id === message.item.id);
            if (hIdx >= 0) history[hIdx].favorite = idx < 0;
            await browser.storage.local.set({ [HISTORY_KEY]: history, [FAVORITES_KEY]: favs });
            return { ok: true, favorite: idx < 0 };
          }
          return { ok: false, error: 'Bilinmeyen mesaj tipi.' };
        } catch (err) {
          return { ok: false, error: err.message || String(err) };
        }
      })().then(sendResponse);
      return true;
    });
  }
})();
