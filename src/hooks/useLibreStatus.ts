import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_LOCAL_LIBRE_URL, type DynamicLibreLanguage } from '../lib/languages';

export type LibreConnectionState =
  | 'checking'
  | 'connected'
  | 'disconnected'
  | 'timeout'
  | 'invalid_response'
  | 'error';

export interface LibreStatusData {
  connected: boolean;
  state: Exclude<LibreConnectionState, 'checking'>;
  code?: string;
  message: string;
  baseUrl: string;
  keyConfigured: boolean;
  languagesCount: number;
  enTrSupported: boolean;
  trEnSupported: boolean;
  checkedAt: string;
}

export function useLibreStatus() {
  const [state, setState] = useState<LibreConnectionState>('checking');
  const [report, setReport] = useState<LibreStatusData | null>(null);
  const [languages, setLanguages] = useState<DynamicLibreLanguage[]>([]);
  const [languagesError, setLanguagesError] = useState<string | null>(null);

  const refresh = useCallback(async (forceRefresh = true) => {
    setState('checking');
    try {
      const statusRes = await fetch('/api/libre/status', { cache: 'no-store' });
      const statusData = (await statusRes.json()) as LibreStatusData;
      setReport(statusData);
      setState(statusData.connected ? 'connected' : statusData.state || 'disconnected');

      if (statusData.connected) {
        const langRes = await fetch(`/api/libre/languages${forceRefresh ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        });
        const langData = (await langRes.json()) as {
          ok?: boolean;
          languages?: DynamicLibreLanguage[];
          error?: string;
        };
        if (langRes.ok && Array.isArray(langData.languages)) {
          setLanguages(langData.languages);
          setLanguagesError(null);
        } else {
          setLanguagesError(langData.error || 'LibreTranslate dil listesi alınamadı.');
        }
      } else {
        setLanguagesError(statusData.message || 'LibreTranslate bağlantısı kurulamadığı için dil listesi alınamadı.');
      }
    } catch {
      setState('disconnected');
      setReport({
        connected: false,
        state: 'disconnected',
        message: 'Uygulama arka uç servisine ulaşılamıyor. Lütfen uygulamanın açık olduğunu kontrol edin.',
        baseUrl: DEFAULT_LOCAL_LIBRE_URL,
        keyConfigured: false,
        languagesCount: 0,
        enTrSupported: false,
        trEnSupported: false,
        checkedAt: new Date().toISOString(),
      });
      setLanguagesError('Dil listesi alınamadı. Bağlantı kurulduktan sonra yenileyin.');
    }
  }, []);

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const statusLabel =
    state === 'checking'
      ? 'Kontrol ediliyor...'
      : state === 'connected'
        ? 'LibreTranslate bağlı'
        : 'LibreTranslate bağlantısı yok';

  return {
    state,
    statusLabel,
    report,
    languages,
    languagesError,
    refresh,
  };
}
