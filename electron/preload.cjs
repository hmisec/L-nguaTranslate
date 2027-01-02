const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('linguaDesktop', {
  isDesktop: true,
  platform: process.platform,
  version: process.env.npm_package_version || '1.0.0',
  getPort: () => ipcRenderer.invoke('lingua:get-port'),
  chooseFolder: (defaultPath) => ipcRenderer.invoke('lingua:choose-folder', defaultPath),
  getDefaultOutputDir: () => ipcRenderer.invoke('lingua:get-default-output-dir'),
  saveFiles: (payload) => ipcRenderer.invoke('lingua:save-files', payload),
  openFolder: (folderPath) => ipcRenderer.invoke('lingua:open-folder', folderPath),
});
