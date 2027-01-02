import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import { sanitizeUnicodeFilename } from '../../../packages/core/src/index.ts';
import type { DesktopSaveFileInput } from '../../../packages/types/src/index.ts';

interface ElectronAppModule {
  app: {
    requestSingleInstanceLock: () => boolean;
    quit: () => void;
    on: (event: string, listener: (...args: unknown[]) => void) => void;
    whenReady: () => Promise<void>;
    getPath: (name: string) => string;
    isPackaged: boolean;
  };
  BrowserWindow: new (options: Record<string, unknown>) => {
    loadURL: (url: string) => Promise<void>;
    show: () => void;
    focus: () => void;
    restore: () => void;
    isMinimized: () => boolean;
    hide: () => void;
    on: (event: string, listener: (event: { preventDefault: () => void }) => void) => void;
    webContents: {
      on: (event: string, listener: (event: { preventDefault: () => void }, url: string) => void) => void;
      setWindowOpenHandler: (handler: (details: { url: string }) => { action: 'deny' }) => void;
    };
  };
  dialog: {
    showOpenDialog: (
      win: unknown,
      options: Record<string, unknown>
    ) => Promise<{ canceled: boolean; filePaths: string[] }>;
  };
  ipcMain: {
    handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => Promise<unknown> | unknown) => void;
  };
  shell: {
    openExternal: (url: string) => Promise<void>;
    openPath: (targetPath: string) => Promise<string>;
  };
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron') as ElectronAppModule;

let mainWindow: InstanceType<ElectronAppModule['BrowserWindow']> | null = null;
let serverProc: ChildProcess | null = null;
let isQuitting = false;
let activeOrigin = 'http://127.0.0.1:3000';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

function findFreePort(preferred: number): Promise<number> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const randomServer = net.createServer();
      randomServer.once('error', () => resolve(preferred));
      randomServer.listen(0, '127.0.0.1', () => {
        const addr = randomServer.address();
        const port = typeof addr === 'object' && addr ? addr.port : preferred;
        randomServer.close(() => resolve(port));
      });
    });
    tester.once('listening', () => tester.close(() => resolve(preferred)));
    tester.listen(preferred, '127.0.0.1');
  });
}

function waitForHealth(port: number, timeoutMs = 25000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - started >= timeoutMs) {
        reject(new Error('Yerel backend sunucusu zamanında başlatılamadı.'));
        return;
      }
      setTimeout(ping, 250);
    };
    ping();
  });
}

function startLocalBackend(port: number): void {
  const rootDir = path.resolve(__dirname, '../../..');
  const bundledPath = path.join(rootDir, 'dist-server', 'server.cjs');
  const exportsDir = path.join(app.getPath('documents'), 'LINGUA-AI-Ciktilar');
  fs.mkdirSync(exportsDir, { recursive: true });

  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'production',
    LINGUA_EXPORTS_DIR: exportsDir,
    LINGUA_ROOT_DIR: rootDir,
    ELECTRON_RUN_AS_NODE: '1',
  };

  if (fs.existsSync(bundledPath)) {
    serverProc = spawn(process.execPath, [bundledPath], {
      cwd: rootDir,
      env,
      stdio: 'ignore',
      windowsHide: true,
    });
  }
}

function stopLocalBackend(): void {
  if (!serverProc || serverProc.killed) return;
  const pid = serverProc.pid;
  serverProc = null;
  if (!pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // ignore
  }
}

function registerSafeIpcHandlers(): void {
  ipcMain.handle('lingua:get-default-output-dir', () => {
    const dir = path.join(app.getPath('documents'), 'LINGUA-AI-Ciktilar');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  });

  ipcMain.handle('lingua:choose-folder', async (_event, defaultPath: unknown) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Çeviri çıktı klasörünü seçin',
      defaultPath: typeof defaultPath === 'string' && defaultPath ? defaultPath : undefined,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('lingua:save-files', async (_event, payload: unknown) => {
    const body = (payload || {}) as { folderPath?: string; files?: DesktopSaveFileInput[] };
    const rawFolder = typeof body.folderPath === 'string' ? body.folderPath.trim() : '';
    const files = Array.isArray(body.files) ? body.files.slice(0, 1000) : [];
    if (!rawFolder) {
      return { ok: false, savedCount: 0, folderPath: '', errors: ['Çıktı klasörü seçilmedi.'] };
    }

    const baseDir = path.resolve(rawFolder);
    fs.mkdirSync(baseDir, { recursive: true });
    let savedCount = 0;
    const errors: string[] = [];

    for (const file of files) {
      try {
        const safeName = sanitizeUnicodeFilename(file.filename, 'dosya.png');
        const targetPath = path.resolve(baseDir, safeName);
        if (!targetPath.startsWith(baseDir + path.sep)) {
          errors.push(`Geçersiz dosya yolu: ${safeName}`);
          continue;
        }
        if (typeof file.dataUrl === 'string') {
          const match = /^data:[^;]+;base64,(.+)$/.exec(file.dataUrl);
          if (!match) {
            errors.push(`Geçersiz görsel verisi: ${safeName}`);
            continue;
          }
          fs.writeFileSync(targetPath, Buffer.from(match[1], 'base64'));
          savedCount++;
        } else if (typeof file.textContent === 'string') {
          fs.writeFileSync(targetPath, file.textContent, 'utf8');
          savedCount++;
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Dosya yazılamadı.');
      }
    }

    return {
      ok: errors.length === 0,
      savedCount,
      folderPath: baseDir,
      errors: errors.length > 0 ? errors : undefined,
    };
  });

  ipcMain.handle('lingua:open-folder', async (_event, rawPath: unknown) => {
    if (typeof rawPath !== 'string' || !rawPath.trim()) return false;
    const resolved = path.resolve(rawPath.trim());
    if (!fs.existsSync(resolved)) return false;
    const err = await shell.openPath(resolved);
    return !err;
  });
}

async function createMainWindow(url: string): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0B0D14',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Dış navigasyonları engelle ve sadece güvenli HTTP(S) adreslerini sistem tarayıcısında aç
  mainWindow.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
    if (/^https?:\/\//i.test(nextUrl)) {
      void shell.openExternal(nextUrl);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, nextUrl) => {
    if (!nextUrl.startsWith(activeOrigin)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(nextUrl)) {
        void shell.openExternal(nextUrl);
      }
    }
  });

  mainWindow.on('close', () => {
    isQuitting = true;
  });

  await mainWindow.loadURL(url);
}

app.on('before-quit', () => {
  isQuitting = true;
  stopLocalBackend();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isQuitting) {
    stopLocalBackend();
    app.quit();
  }
});

void app.whenReady().then(async () => {
  registerSafeIpcHandlers();
  const port = await findFreePort(Number(process.env.PORT) || 3000);
  activeOrigin = `http://127.0.0.1:${port}`;
  startLocalBackend(port);
  await waitForHealth(port).catch(() => undefined);
  await createMainWindow(activeOrigin);
});
