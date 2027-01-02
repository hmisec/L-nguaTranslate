import type {
  DynamicLibreLanguage,
  HistoryItem,
  ImageTranslateResponse,
  LibreStatusReport,
  RuntimeApiConfig,
  SyncBootstrapResponse,
  SyncedSettingsPayload,
  TranslateResponse,
  TranslationStyle,
} from '../../types/src/index.ts';
import { buildAuthHeaders } from '../../auth/src/index.ts';
import { encodeRuntimeConfigHeader } from '../../core/src/index.ts';

export interface LinguaApiClientOptions {
  baseUrl?: string;
  getIdToken?: () => Promise<string | null>;
  getRuntimeConfig?: () => RuntimeApiConfig;
}

export class LinguaApiClient {
  private readonly baseUrl: string;
  private readonly getIdToken?: () => Promise<string | null>;
  private readonly getRuntimeConfig?: () => RuntimeApiConfig;

  constructor(options: LinguaApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl || '').replace(/\/+$/, '');
    this.getIdToken = options.getIdToken;
    this.getRuntimeConfig = options.getRuntimeConfig;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    options: { requireAuth?: boolean; includeRuntimeConfig?: boolean } = {}
  ): Promise<T> {
    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      ...(options.includeRuntimeConfig !== false && this.getRuntimeConfig
        ? encodeRuntimeConfigHeader(this.getRuntimeConfig())
        : {}),
    };
    const headers = options.requireAuth
      ? await buildAuthHeaders(this.getIdToken, {
          ...baseHeaders,
          ...(init.headers ? Object.fromEntries(new Headers(init.headers).entries()) : {}),
        })
      : new Headers({
          ...baseHeaders,
          ...(init.headers ? Object.fromEntries(new Headers(init.headers).entries()) : {}),
        });

    const res = await fetch(this.url(path), { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        typeof data?.error === 'string' && data.error.trim()
          ? data.error
          : `İstek başarısız oldu (${res.status}).`;
      throw new Error(msg);
    }
    return data as T;
  }

  getLibreStatus(): Promise<LibreStatusReport> {
    return this.request<LibreStatusReport>('/api/libre/status', { method: 'GET' });
  }

  getLibreLanguages(refresh = false): Promise<{
    ok: boolean;
    baseUrl: string;
    languages: DynamicLibreLanguage[];
    count: number;
  }> {
    return this.request(`/api/libre/languages${refresh ? '?refresh=1' : ''}`, { method: 'GET' });
  }

  translateText(payload: {
    text: string;
    sourceLang?: string;
    targetLang: string;
    style?: TranslationStyle;
    detailed?: boolean;
  }): Promise<TranslateResponse> {
    return this.request<TranslateResponse>('/api/gemini/translate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  translateImage(payload: {
    imageDataUrl: string;
    targetLang: string;
    style?: TranslationStyle;
    ocrLang?: string;
    useAiVision?: boolean;
    skipWatermarks?: boolean;
    bubbles?: unknown[];
  }): Promise<ImageTranslateResponse> {
    return this.request<ImageTranslateResponse>('/api/gemini/image-translate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  syncBootstrap(localHistory: HistoryItem[] = []): Promise<SyncBootstrapResponse> {
    return this.request<SyncBootstrapResponse>(
      '/api/sync/bootstrap',
      {
        method: 'POST',
        body: JSON.stringify({ localHistory }),
      },
      { requireAuth: true, includeRuntimeConfig: false }
    );
  }

  saveSyncedSettings(settings: SyncedSettingsPayload): Promise<{ settings: SyncedSettingsPayload }> {
    return this.request(
      '/api/settings',
      {
        method: 'PUT',
        body: JSON.stringify(settings),
      },
      { requireAuth: true, includeRuntimeConfig: false }
    );
  }

  upsertHistoryItem(item: HistoryItem): Promise<{ item: HistoryItem }> {
    return this.request(
      '/api/history',
      {
        method: 'POST',
        body: JSON.stringify(item),
      },
      { requireAuth: true, includeRuntimeConfig: false }
    );
  }

  toggleHistoryFavorite(clientId: string): Promise<{ item: HistoryItem }> {
    return this.request(
      `/api/history/${encodeURIComponent(clientId)}/favorite`,
      { method: 'PATCH' },
      { requireAuth: true, includeRuntimeConfig: false }
    );
  }

  deleteHistoryItem(clientId: string): Promise<{ ok: boolean }> {
    return this.request(
      `/api/history/${encodeURIComponent(clientId)}`,
      { method: 'DELETE' },
      { requireAuth: true, includeRuntimeConfig: false }
    );
  }

  clearHistory(): Promise<{ ok: boolean }> {
    return this.request(
      '/api/history',
      { method: 'DELETE' },
      { requireAuth: true, includeRuntimeConfig: false }
    );
  }
}
