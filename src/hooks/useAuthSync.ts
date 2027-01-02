import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase';
import { LinguaApiClient } from '../../packages/api/src/index';
import { mergeHistoryLists } from '../../packages/core/src/index';
import type {
  AppSettings,
  AuthUserProfile,
  HistoryItem,
  SyncedSettingsPayload,
} from '../../packages/types/src/index';

function toProfile(user: User | null): AuthUserProfile | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    photoUrl: user.photoURL || '',
  };
}

export function useAuthSync(options: {
  settings: AppSettings;
  history: HistoryItem[];
  onApplySyncedState: (settings: AppSettings | null, history: HistoryItem[]) => void;
}) {
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const bootstrappedUidRef = useRef<string | null>(null);
  const latestHistoryRef = useRef(options.history);
  const latestSettingsRef = useRef(options.settings);
  latestHistoryRef.current = options.history;
  latestSettingsRef.current = options.settings;

  const api = useMemo(
    () =>
      new LinguaApiClient({
        getIdToken: async () => {
          await auth.authStateReady();
          return auth.currentUser ? auth.currentUser.getIdToken() : null;
        },
      }),
    []
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      const profile = toProfile(fbUser);
      setUser(profile);
      setLoading(false);

      if (!profile) {
        bootstrappedUidRef.current = null;
        return;
      }
      if (bootstrappedUidRef.current === profile.uid) return;
      bootstrappedUidRef.current = profile.uid;

      setSyncing(true);
      setAuthError(null);
      try {
        const res = await api.syncBootstrap(latestHistoryRef.current.slice(0, 60));
        const merged = mergeHistoryLists(res.history || [], latestHistoryRef.current, 200);
        const remoteSettings: AppSettings | null = res.settings
          ? {
              theme: res.settings.theme === 'light' ? 'light' : 'dark',
              targetLang: res.settings.targetLang || 'tr',
              style: res.settings.style || 'dogal',
              saveHistory:
                typeof res.settings.saveHistory === 'boolean' ? res.settings.saveHistory : true,
              showFloatingButton:
                typeof res.settings.showFloatingButton === 'boolean'
                  ? res.settings.showFloatingButton
                  : true,
              confirmBeforeUpload:
                typeof res.settings.confirmBeforeUpload === 'boolean'
                  ? res.settings.confirmBeforeUpload
                  : false,
            }
          : null;
        options.onApplySyncedState(remoteSettings, merged);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Hesap eşitlemesi yapılamadı.');
      } finally {
        setSyncing(false);
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Giriş yapılamadı.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Google ile giriş tamamlanamadı. Tekrar deneyin.');
      }
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    await logOut();
  }, []);

  const pushSettings = useCallback(
    async (next: SyncedSettingsPayload) => {
      if (!auth.currentUser) return;
      try {
        await api.saveSyncedSettings(next);
      } catch {
        // Offline / transient — keep local settings intact
      }
    },
    [api]
  );

  const pushHistoryItem = useCallback(
    async (item: HistoryItem) => {
      if (!auth.currentUser) return;
      try {
        await api.upsertHistoryItem(item);
      } catch {
        // Keep local item intact
      }
    },
    [api]
  );

  const pushToggleFavorite = useCallback(
    async (clientId: string) => {
      if (!auth.currentUser) return;
      try {
        await api.toggleHistoryFavorite(clientId);
      } catch {
        // Keep local toggle intact
      }
    },
    [api]
  );

  const pushDeleteHistory = useCallback(
    async (clientId: string) => {
      if (!auth.currentUser) return;
      try {
        await api.deleteHistoryItem(clientId);
      } catch {
        // Keep local delete intact
      }
    },
    [api]
  );

  const pushClearHistory = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await api.clearHistory();
    } catch {
      // Keep local clear intact
    }
  }, [api]);

  return {
    user,
    loading,
    syncing,
    authError,
    signIn: handleSignIn,
    signOut: handleSignOut,
    pushSettings,
    pushHistoryItem,
    pushToggleFavorite,
    pushDeleteHistory,
    pushClearHistory,
  };
}
