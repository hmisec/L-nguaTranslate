const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('linguaDesktop', {
  isDesktop: true,
  platform: process.platform,
  version: process.env.npm_package_version || '1.0.0',
  getPort: () => ipcRenderer.invoke('lingua:get-port'),
});
