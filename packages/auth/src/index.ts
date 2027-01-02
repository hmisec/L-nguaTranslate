import type { AuthUserProfile } from '../../types/src/index.ts';

export interface AuthSessionAdapter {
  getIdToken: () => Promise<string | null>;
  getCurrentProfile: () => AuthUserProfile | null;
  signIn: () => Promise<AuthUserProfile>;
  signOut: () => Promise<void>;
  subscribe: (listener: (user: AuthUserProfile | null) => void) => () => void;
}

/**
 * Platformdan bağımsız kimlik doğrulama başlığı üretir.
 * Kısa ömürlü token'lar bellekte/SDK üzerinden alınır, localStorage'da saklanmaz.
 */
export async function buildAuthHeaders(
  getIdToken: (() => Promise<string | null>) | undefined,
  extraHeaders?: HeadersInit
): Promise<Headers> {
  const headers = new Headers(extraHeaders);
  if (getIdToken) {
    const token = await getIdToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return headers;
}
