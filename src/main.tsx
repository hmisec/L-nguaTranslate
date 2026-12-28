import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { getApiConfigHeaders } from './lib/languages';

// Tüm /api/ isteklerine kullanıcının ayarladığı API anahtarlarını ve motor önceliğini otomatik ekle
const originalFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('/api/')) {
    const cfgHeaders = getApiConfigHeaders();
    const mergedHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    Object.entries(cfgHeaders).forEach(([k, v]) => {
      if (!mergedHeaders.has(k)) mergedHeaders.set(k, v);
    });
    return originalFetch(input, { ...init, headers: mergedHeaders });
  }
  return originalFetch(input, init);
};

// PWA Service Worker kaydı
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
