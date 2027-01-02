import type { DesktopBridge, DesktopSaveFileInput } from '../../../packages/types/src/index.ts';

// Electron preload — yalnızca dar, tiplenmiş IPC yüzeyi açılır (Node erişimi kapalıdır).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require('electron') as {
  contextBridge: { exposeInMainWorld: (key: string, api: unknown) => void };
  ipcRenderer: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> };
};

const bridge: DesktopBridge = {
  isDesktop: true,
  platform: process.platform,
  getDefaultOutputDir: () => ipcRenderer.invoke('lingua:get-default-output-dir') as Promise<string>,
  chooseFolder: (defaultPath?: string) =>
    ipcRenderer.invoke('lingua:choose-folder', defaultPath) as Promise<string | null>,
  saveFiles: (payload: { folderPath: string; files: DesktopSaveFileInput[] }) =>
    ipcRenderer.invoke('lingua:save-files', payload) as Promise<{
      ok: boolean;
      savedCount: number;
      folderPath: string;
      errors?: string[];
    }>,
  openFolder: (folderPath: string) =>
    ipcRenderer.invoke('lingua:open-folder', folderPath) as Promise<boolean>,
};

contextBridge.exposeInMainWorld('linguaDesktop', bridge);
