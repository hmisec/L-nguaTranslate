import { LinguaApiClient } from '../../../packages/api/src/index.ts';
import type { TranslationStyle } from '../../../packages/types/src/index.ts';

interface ExtensionStorage {
  backendUrl: string;
  targetLang: string;
  style: TranslationStyle;
}

const DEFAULT_EXT_SETTINGS: ExtensionStorage = {
  backendUrl: 'http://127.0.0.1:3000',
  targetLang: 'tr',
  style: 'dogal',
};

interface WebExtGlobal {
  runtime: {
    onInstalled: { addListener: (cb: () => void) => void };
    onMessage: {
      addListener: (
        cb: (msg: Record<string, unknown>, sender: unknown, sendResponse: (res: unknown) => void) => boolean | void
      ) => void;
    };
  };
  storage: {
    local: {
      get: (defaults: ExtensionStorage) => Promise<ExtensionStorage>;
      set: (values: Partial<ExtensionStorage>) => Promise<void>;
    };
  };
  contextMenus: {
    create: (props: Record<string, unknown>) => void;
    onClicked: { addListener: (cb: (info: { menuItemId: string; selectionText?: string }, tab?: { id?: number }) => void) => void };
  };
  tabs: {
    sendMessage: (tabId: number, msg: unknown) => Promise<unknown>;
  };
}

const extApi = ((globalThis as unknown as { browser?: WebExtGlobal; chrome?: WebExtGlobal }).browser ||
  (globalThis as unknown as { chrome?: WebExtGlobal }).chrome)!;

async function getClient(): Promise<{ client: LinguaApiClient; settings: ExtensionStorage }> {
  const settings = await extApi.storage.local.get(DEFAULT_EXT_SETTINGS);
  const safeBase = /^https?:\/\//i.test(settings.backendUrl || '')
    ? settings.backendUrl
    : DEFAULT_EXT_SETTINGS.backendUrl;
  return {
    settings: { ...DEFAULT_EXT_SETTINGS, ...settings, backendUrl: safeBase },
    client: new LinguaApiClient({ baseUrl: safeBase }),
  };
}

extApi.runtime.onInstalled.addListener(() => {
  extApi.contextMenus.create({
    id: 'lingua-translate-selection',
    title: 'LINGUA AI ile Çevir',
    contexts: ['selection'],
  });
});

extApi.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'lingua-translate-selection' || !info.selectionText) return;
  void (async () => {
    const { client, settings } = await getClient();
    try {
      const result = await client.translateText({
        text: info.selectionText || '',
        sourceLang: 'auto',
        targetLang: settings.targetLang,
        style: settings.style,
        detailed: false,
      });
      if (tab?.id) {
        await extApi.tabs.sendMessage(tab.id, {
          type: 'LINGUA_SHOW_RESULT',
          original: info.selectionText,
          translation: result.translation,
          engine: result.engine,
        });
      }
    } catch (err) {
      if (tab?.id) {
        await extApi.tabs.sendMessage(tab.id, {
          type: 'LINGUA_SHOW_ERROR',
          error: err instanceof Error ? err.message : 'Çeviri yapılamadı.',
        });
      }
    }
  })();
});

extApi.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'LINGUA_TRANSLATE_TEXT') {
    void (async () => {
      try {
        const { client, settings } = await getClient();
        const result = await client.translateText({
          text: String(msg.text || ''),
          sourceLang: typeof msg.sourceLang === 'string' ? msg.sourceLang : 'auto',
          targetLang: typeof msg.targetLang === 'string' ? msg.targetLang : settings.targetLang,
          style: settings.style,
          detailed: false,
        });
        sendResponse({ ok: true, result });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Sunucuya bağlanılamadı.',
        });
      }
    })();
    return true;
  }

  if (msg?.type === 'LINGUA_CHECK_STATUS') {
    void (async () => {
      try {
        const { client } = await getClient();
        const status = await client.getLibreStatus();
        sendResponse({ ok: true, status });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Durum alınamadı.',
        });
      }
    })();
    return true;
  }

  return false;
});
