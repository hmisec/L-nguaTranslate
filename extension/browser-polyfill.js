/**
 * LINGUA AI — Firefox & Chrome WebExtension API Uyumluluk Katmanı
 * Firefox native browser.* promise API'sini korur, Chrome'da chrome.* callback API'sini sarar.
 */
(function (root) {
  'use strict';

  if (typeof root.browser !== 'undefined' && root.browser.runtime && root.browser.storage) {
    root.LinguaBrowser = root.browser;
    return;
  }

  const c = typeof root.chrome !== 'undefined' ? root.chrome : null;
  if (!c) {
    root.LinguaBrowser = null;
    return;
  }

  function promisify(obj, method) {
    if (!obj || typeof obj[method] !== 'function') return undefined;
    return function (...args) {
      return new Promise((resolve, reject) => {
        try {
          obj[method](...args, (result) => {
            const err = c.runtime && c.runtime.lastError;
            if (err) {
              reject(new Error(err.message || String(err)));
            } else {
              resolve(result);
            }
          });
        } catch (e) {
          reject(e);
        }
      });
    };
  }

  const wrapped = {
    runtime: {
      id: c.runtime && c.runtime.id,
      get lastError() {
        return c.runtime && c.runtime.lastError;
      },
      getURL: (p) => c.runtime.getURL(p),
      sendMessage: promisify(c.runtime, 'sendMessage'),
      openOptionsPage: promisify(c.runtime, 'openOptionsPage'),
      onMessage: c.runtime && c.runtime.onMessage,
      onInstalled: c.runtime && c.runtime.onInstalled,
      onStartup: c.runtime && c.runtime.onStartup,
    },
    storage: {
      local: {
        get: promisify(c.storage && c.storage.local, 'get'),
        set: promisify(c.storage && c.storage.local, 'set'),
        remove: promisify(c.storage && c.storage.local, 'remove'),
        clear: promisify(c.storage && c.storage.local, 'clear'),
      },
      onChanged: c.storage && c.storage.onChanged,
    },
    tabs: {
      query: promisify(c.tabs, 'query'),
      create: promisify(c.tabs, 'create'),
      get: promisify(c.tabs, 'get'),
      sendMessage: promisify(c.tabs, 'sendMessage'),
      captureVisibleTab: promisify(c.tabs, 'captureVisibleTab'),
    },
    contextMenus: c.contextMenus,
    commands: c.commands,
    action: c.action,
    scripting: c.scripting,
  };

  root.browser = wrapped;
  root.LinguaBrowser = wrapped;
})(typeof globalThis !== 'undefined' ? globalThis : self);
