const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');

let mainWindow = null;
let tray = null;
let serverProc = null;
let activePort = Number(process.env.PORT) || 3000;
let isQuitting = false;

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

function getAppIconPath() {
  const icoPath = path.resolve(__dirname, 'icon.ico');
  const png256Path = path.resolve(__dirname, '../public/icons/icon-256.png');
  const png128Path = path.resolve(__dirname, '../public/icons/icon-128.png');
  if (process.platform === 'win32' && fs.existsSync(icoPath)) return icoPath;
  if (fs.existsSync(png256Path)) return png256Path;
  return png128Path;
}

function getRootDir() {
  return path.resolve(__dirname, '..');
}

function findAvailablePort(startPort) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const randomServer = net.createServer();
      randomServer.once('error', () => resolve(startPort));
      randomServer.listen(0, '127.0.0.1', () => {
        const addr = randomServer.address();
        const freePort = typeof addr === 'object' && addr ? addr.port : startPort;
        randomServer.close(() => resolve(freePort));
      });
    });
    tester.once('listening', () => {
      tester.close(() => resolve(startPort));
    });
    tester.listen(startPort, '127.0.0.1');
  });
}

function waitForServer(port, timeoutMs = 25000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve(true);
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
        reject(new Error('Yerel sunucu zamanında başlatılamadı.'));
        return;
      }
      setTimeout(check, 250);
    };

    check();
  });
}

function resolveServerEntry() {
  const rootDir = getRootDir();
  const unpackedDir = rootDir.includes('app.asar')
    ? rootDir.replace('app.asar', 'app.asar.unpacked')
    : rootDir;

  const builtCandidates = [
    path.join(unpackedDir, 'dist-server', 'server.cjs'),
    path.join(rootDir, 'dist-server', 'server.cjs'),
  ];
  for (const candidate of builtCandidates) {
    if (fs.existsSync(candidate)) {
      return { mode: 'bundled', file: candidate, cwd: fs.existsSync(unpackedDir) ? unpackedDir : rootDir };
    }
  }

  return {
    mode: 'dev',
    file: path.join(rootDir, 'server.ts'),
    cwd: rootDir,
  };
}

function startBackend(port) {
  const entry = resolveServerEntry();
  const exportsDir = path.join(app.getPath('documents'), 'LINGUA-AI-Ciktilar');
  try {
    fs.mkdirSync(exportsDir, { recursive: true });
  } catch {
    // ignore
  }

  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'production',
    LINGUA_EXPORTS_DIR: exportsDir,
    LINGUA_ROOT_DIR: entry.cwd,
  };

  if (entry.mode === 'bundled') {
    serverProc = spawn(process.execPath, [entry.file], {
      cwd: entry.cwd,
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: 'pipe',
      windowsHide: true,
    });
  } else {
    const nodeCmd = process.platform === 'win32' ? 'node.exe' : 'node';
    serverProc = spawn(nodeCmd, ['--import', 'tsx', entry.file], {
      cwd: entry.cwd,
      env,
      stdio: 'pipe',
      windowsHide: true,
    });
  }

  if (serverProc.stdout) {
    serverProc.stdout.on('data', (chunk) => {
      if (!app.isPackaged) process.stdout.write(chunk);
    });
  }
  if (serverProc.stderr) {
    serverProc.stderr.on('data', (chunk) => {
      if (!app.isPackaged) process.stderr.write(chunk);
    });
  }
  serverProc.on('error', (err) => {
    console.error('Backend start error:', err);
  });
}

function stopBackend() {
  if (!serverProc || serverProc.killed) return;
  const pid = serverProc.pid;
  serverProc = null;
  if (!pid) return;

  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
      return;
    } catch {
      // fallback below
    }
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // ignore
  }
}

function getSplashHtml() {
  return `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    background: #0B0D14;
    color: #f1f5f9;
    height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    user-select: none;
  }
  .logo {
    width: 68px;
    height: 68px;
    border-radius: 18px;
    background: linear-gradient(135deg, #4f46e5, #2563eb 55%, #06b6d4);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 32px;
    font-weight: 800;
    color: #fff;
    box-shadow: 0 12px 35px rgba(79, 70, 229, 0.35);
  }
  h1 { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
  p { font-size: 13px; color: #94a3b8; }
  .bar {
    width: 180px;
    height: 3px;
    background: #1e293b;
    border-radius: 99px;
    overflow: hidden;
  }
  .bar::after {
    content: '';
    display: block;
    width: 45%;
    height: 100%;
    background: linear-gradient(90deg, #4f46e5, #06b6d4);
    border-radius: 99px;
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(260%); }
  }
</style>
</head>
<body>
  <div class="logo">L</div>
  <h1>LINGUA AI</h1>
  <p>Masaüstü çeviri motoru başlatılıyor...</p>
  <div class="bar"></div>
</body>
</html>`)}`;
}

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(getAppIconPath());
    tray.setToolTip('LINGUA AI — Çeviri Uygulaması');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: "LINGUA AI'yı Aç",
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Tarayıcıda Aç',
        click: () => shell.openExternal(`http://127.0.0.1:${activePort}`),
      },
      { type: 'separator' },
      {
        label: 'Çıkış',
        click: () => {
          isQuitting = true;
          stopBackend();
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch {
    // Tray icon optional if platform restricts it
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0B0D14',
    title: 'LINGUA AI — Yapay Zeka Çeviri Uygulaması',
    icon: getAppIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.resolve(__dirname, 'preload.cjs'),
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://127.0.0.1:${activePort}`)) {
      return { action: 'allow' };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.loadURL(getSplashHtml());

  mainWindow.on('close', (event) => {
    if (!isQuitting && process.platform === 'win32' && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function sanitizeDesktopFilename(rawName, fallback) {
  const base = path.basename(String(rawName || fallback || 'dosya.png'));
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\.+$/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback || 'dosya.png';
  }
  return cleaned.slice(0, 180);
}

ipcMain.handle('lingua:get-port', () => activePort);

ipcMain.handle('lingua:get-default-output-dir', () => {
  const defaultDir = path.join(app.getPath('documents'), 'LINGUA-AI-Ciktilar');
  try {
    fs.mkdirSync(defaultDir, { recursive: true });
  } catch {
    // ignore
  }
  return defaultDir;
});

ipcMain.handle('lingua:choose-folder', async (_event, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: 'Çıktı Klasörünü Seçin',
    defaultPath: typeof defaultPath === 'string' && defaultPath ? defaultPath : app.getPath('documents'),
    properties: ['openDirectory', 'createDirectory'],
    buttonLabel: 'Bu Klasörü Kullan',
  });
  if (result.canceled || !Array.isArray(result.filePaths) || !result.filePaths[0]) {
    return { canceled: true, folderPath: null };
  }
  return { canceled: false, folderPath: result.filePaths[0] };
});

ipcMain.handle('lingua:save-files', async (_event, payload) => {
  const targetDir =
    payload && typeof payload.folderPath === 'string' && payload.folderPath.trim()
      ? path.resolve(payload.folderPath.trim())
      : path.join(app.getPath('documents'), 'LINGUA-AI-Ciktilar');

  const files = payload && Array.isArray(payload.files) ? payload.files : [];
  if (files.length === 0) {
    return { ok: false, error: 'Kaydedilecek dosya bulunamadı.' };
  }

  try {
    fs.mkdirSync(targetDir, { recursive: true });
    let savedCount = 0;

    for (const item of files.slice(0, 1000)) {
      const safeName = sanitizeDesktopFilename(item?.filename, `dosya_${savedCount + 1}.png`);
      const fullPath = path.resolve(targetDir, safeName);
      if (!fullPath.startsWith(targetDir + path.sep)) continue;

      if (item?.buffer && (item.buffer instanceof Uint8Array || Buffer.isBuffer(item.buffer))) {
        fs.writeFileSync(fullPath, Buffer.from(item.buffer));
        savedCount++;
      } else if (typeof item?.dataUrl === 'string') {
        const match = /^data:([^;]+);base64,(.+)$/.exec(item.dataUrl);
        if (match) {
          fs.writeFileSync(fullPath, Buffer.from(match[2], 'base64'));
          savedCount++;
        }
      } else if (typeof item?.textContent === 'string') {
        fs.writeFileSync(fullPath, item.textContent, 'utf8');
        savedCount++;
      }
    }

    return { ok: true, savedCount, folderPath: targetDir };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Dosyalar klasöre yazılamadı.' };
  }
});

ipcMain.handle('lingua:open-folder', async (_event, folderPath) => {
  if (typeof folderPath !== 'string' || !folderPath.trim()) return { ok: false };
  const resolved = path.resolve(folderPath.trim());
  const errMsg = await shell.openPath(resolved);
  return { ok: !errMsg, error: errMsg || undefined };
});

app.whenReady().then(async () => {
  app.setAppUserModelId('com.linguaai.desktop');
  activePort = await findAvailablePort(Number(process.env.PORT) || 3000);
  createWindow();
  createTray();
  startBackend(activePort);

  try {
    await waitForServer(activePort, 30000);
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${activePort}`);
    }
  } catch (err) {
    dialog.showErrorBox(
      'LINGUA AI Başlatma Hatası',
      `Yerel çeviri sunucusu başlatılamadı:\n${err && err.message ? err.message : err}\n\nLütfen Node.js kurulu olduğundan veya uygulamanın EXE paketiyle çalıştığından emin olun.`
    );
    isQuitting = true;
    stopBackend();
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  stopBackend();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    stopBackend();
    app.quit();
  }
});
