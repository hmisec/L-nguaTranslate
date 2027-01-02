/**
 * LINGUA AI — Chrome MV3 Service Worker Giriş Noktası
 * Tüm background mantığını Firefox ile paylaşır.
 */
importScripts(
  'browser-polyfill.js',
  'libre-service.js',
  'deepl-service.js',
  'mymemory-service.js',
  'google-service.js',
  'openai-service.js',
  'gemini-service.js',
  'router-service.js',
  'ocr-service.js',
  'translation.js',
  'bubble-engine.js',
  'image-translation.js',
  'background.js'
);
