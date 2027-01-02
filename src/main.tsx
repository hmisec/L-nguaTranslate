import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { getApiConfigHeaders } from './lib/languages';

// Tüm /api/ isteklerine kullanıcının ayarladığı API anahtarlarını ve motor önceliğini otomatik ekle.
// Bazı tarayıcılarda/iframe ortamlarında window.fetch yalnızca getter olarak tanımlı olduğundan
// doğrudan atama yerine Object.defineProperty ile güvenli şekilde sarmalanır.
function installApiFetchInterceptor() {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;

  const originalFetch = window.fetch.bind(window);
  const wrappedFetch: typeof window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('/api/')) {
      const cfgHeaders = getApiConfigHeaders();
      const mergedHeaders = new Headers(
        init?.headers || (input instanceof Request ? input.headers : undefined)
      );
      Object.entries(cfgHeaders).forEach(([k, v]) => {
        if (!mergedHeaders.has(k)) mergedHeaders.set(k, v);
      });
      return originalFetch(input, { ...init, headers: mergedHeaders });
    }
    return originalFetch(input, init);
  };

  try {
    const descriptor =
      Object.getOwnPropertyDescriptor(window, 'fetch') ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), 'fetch');

    if (!descriptor || descriptor.writable) {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true,
      });
    } else if (descriptor.configurable) {
      Object.defineProperty(window, 'fetch', {
        get: () => wrappedFetch,
        configurable: true,
      });
    }
  } catch {
    // Ortam fetch override işlemine izin vermiyorsa uygulamanın açılışını engelleme
  }
}

installApiFetchInterceptor();

// PWA Service Worker kaydı
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
