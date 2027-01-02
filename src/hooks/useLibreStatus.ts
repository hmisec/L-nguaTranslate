import { useCallback, useEffect, useRef, useState } from 'react';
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

const POLL_WHEN_OFFLINE_MS = 3500;
const POLL_WHEN_ONLINE_MS = 15000;

export function useLibreStatus() {
  const [state, setState] = useState<LibreConnectionState>('checking');
  const [report, setReport] = useState<LibreStatusData | null>(null);
  const [languages, setLanguages] = useState<DynamicLibreLanguage[]>([]);
  const [languagesError, setLanguagesError] = useState<string | null>(null);
  const [autoReconnectNotice, setAutoReconnectNotice] = useState<string | null>(null);

  const prevConnectedRef = useRef<boolean | null>(null);
  const inFlightRef = useRef(false);
  const stateRef = useRef<LibreConnectionState>('checking');
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const refresh = useCallback(async (forceRefresh = true, silent = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setState('checking');

    try {
      const statusRes = await fetch('/api/libre/status', { cache: 'no-store' });
      const statusData = (await statusRes.json()) as LibreStatusData;
      const nowConnected = Boolean(statusData.connected);
      const wasConnected = prevConnectedRef.current;

      setReport(statusData);
      setState(nowConnected ? 'connected' : statusData.state || 'disconnected');
      prevConnectedRef.current = nowConnected;

      if (nowConnected) {
        // Yeni bağlandıysa veya kullanıcı manuel yenilediyse dil listesini tazele
        if (forceRefresh || wasConnected !== true || languages.length === 0) {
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
        }

        // Docker sonradan açıldıysa kullanıcıya otomatik bağlandığını bildir
        if (wasConnected === false) {
          setAutoReconnectNotice(
            `Docker LibreTranslate algılandı ve otomatik bağlandı (${statusData.languagesCount} dil hazır).`
          );
          if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
          noticeTimerRef.current = window.setTimeout(() => setAutoReconnectNotice(null), 5000);
        }
      } else {
        setLanguagesError(
          statusData.message || 'LibreTranslate bağlantısı kurulamadığı için dil listesi alınamadı.'
        );
      }
    } catch {
      prevConnectedRef.current = false;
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
      setLanguagesError('Dil listesi alınamadı. Docker başlatıldığında otomatik bağlanılacaktır.');
    } finally {
      inFlightRef.current = false;
    }
  }, [languages.length]);

  useEffect(() => {
    void refresh(false, false);

    let timer: number | null = null;
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      const delay = stateRef.current === 'connected' ? POLL_WHEN_ONLINE_MS : POLL_WHEN_OFFLINE_MS;
      timer = window.setTimeout(async () => {
        if (cancelled) return;
        await refresh(stateRef.current !== 'connected', true);
        scheduleNext();
      }, delay);
    };

    scheduleNext();

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        void refresh(stateRef.current !== 'connected', true);
      }
    };

    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [refresh]);

  const statusLabel =
    state === 'checking'
      ? 'Kontrol ediliyor...'
      : state === 'connected'
        ? 'LibreTranslate bağlı'
        : 'Docker bekleniyor...';

  return {
    state,
    statusLabel,
    report,
    languages,
    languagesError,
    autoReconnectNotice,
    dismissNotice: () => setAutoReconnectNotice(null),
    refresh: (force = true) => refresh(force, false),
  };
}
