const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { exec } = require('child_process');
const fs = require('fs');
const Store = require('electron-store');

const store = new Store({
  defaults: {
    catColor: '#f4a261',
    patternColor: '#e76f51',
    patternType: 'stripes',
    eyeColor: '#2ecc71',
    catName: '',
    userName: '',
    position: null,
    pomodoroWork: 25,
    pomodoroBreak: 5,
    stretchInterval: 45,
    stretchEnabled: true,
    pinnedMessage: '',
    sensitivity: 1.0,
    soundEnabled: true,
  }
});

let catWindow;
let settingsWindow;
let tray;
let mouseInterval;

// Global state shared with renderer
let lastMousePos = { x: 0, y: 0 };
let lastMouseTime = Date.now();
let mouseSpeed = 0;

// Try to load uiohook for global keyboard/mouse events
let uiohook = null;
try {
  const { UiohookKey, uIOhook } = require('uiohook-napi');
  uiohook = uIOhook;
} catch (e) {
  console.log('uiohook not available, keyboard detection limited:', e.message);
}

function createCatWindow() {
  const saved = store.get('position');
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;

  const winW = 350;
  const winH = 350;

  const x = saved ? saved.x : sw - winW - 20;
  const y = saved ? saved.y : sh - winH - 20;

  catWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x, y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  catWindow.setIgnoreMouseEvents(true, { forward: true });
  catWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  catWindow.on('moved', () => {
    const [wx, wy] = catWindow.getPosition();
    store.set('position', { x: wx, y: wy });
  });

  // Poll global mouse position every 50ms and send to renderer
  mouseInterval = setInterval(() => {
    if (!catWindow || catWindow.isDestroyed()) return;
    const pt = screen.getCursorScreenPoint();
    const now = Date.now();
    const dt = now - lastMouseTime;
    if (dt > 0) {
      const dx = pt.x - lastMousePos.x;
      const dy = pt.y - lastMousePos.y;
      mouseSpeed = Math.sqrt(dx * dx + dy * dy) / dt * 1000; // px/s
    }
    lastMousePos = pt;
    lastMouseTime = now;

    if (!catWindow.isDestroyed()) {
      const [wx, wy] = catWindow.getPosition();
      catWindow.webContents.send('mouse-update', {
        x: pt.x - wx,
        y: pt.y - wy,
        speed: mouseSpeed,
        global: pt,
      });
    }
  }, 50);

  // Setup uiohook for keyboard events
  if (uiohook) {
    let keyCount = 0;
    let keyTimer = null;

    uiohook.on('keydown', () => {
      keyCount++;
      if (keyTimer) clearTimeout(keyTimer);
      keyTimer = setTimeout(() => { keyCount = 0; }, 2000);

      if (!catWindow || catWindow.isDestroyed()) return;
      catWindow.webContents.send('key-press', { keyCount });
    });

    try {
      uiohook.start();
    } catch (e) {
      console.log('uiohook.start() failed (Accessibility permission may be needed):', e.message);
      uiohook = null;
    }
  }

  catWindow.webContents.on('did-finish-load', () => {
    catWindow.webContents.send('settings-update', store.store);
  });
}

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 480,
    height: 680,
    title: 'Pixel Cat Settings',
    resizable: false,
    frame: true,
    alwaysOnTop: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  settingsWindow.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWindow.webContents.on('did-finish-load', () => {
    settingsWindow.webContents.send('settings-update', store.store);
  });
  settingsWindow.on('closed', () => { settingsWindow = null; });
}

function createTray() {
  // Create a tiny 16x16 tray icon programmatically
  const icon = nativeImage.createEmpty();
  tray = new Tray(icon);

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Pixel Cat Companion', enabled: false },
    { type: 'separator' },
    { label: 'Settings', click: createSettingsWindow },
    { label: 'Show/Hide Cat', click: () => {
      if (catWindow && !catWindow.isDestroyed()) {
        catWindow.isVisible() ? catWindow.hide() : catWindow.show();
      }
    }},
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);

  tray.setToolTip('Pixel Cat Companion');
  tray.setContextMenu(contextMenu);
  tray.on('double-click', createSettingsWindow);
}

// IPC handlers
ipcMain.on('set-ignore-mouse', (e, ignore) => {
  if (catWindow && !catWindow.isDestroyed()) {
    catWindow.setIgnoreMouseEvents(ignore, { forward: true });
  }
});

ipcMain.on('save-settings', (e, newSettings) => {
  Object.entries(newSettings).forEach(([k, v]) => store.set(k, v));
  if (catWindow && !catWindow.isDestroyed()) {
    catWindow.webContents.send('settings-update', store.store);
  }
});

ipcMain.handle('get-settings', () => store.store);

ipcMain.on('open-settings', () => createSettingsWindow());

ipcMain.on('move-window', (e, dx, dy) => {
  if (catWindow && !catWindow.isDestroyed()) {
    const [x, y] = catWindow.getPosition();
    const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
    const [ww, wh] = catWindow.getSize();
    const nx = Math.max(0, Math.min(sw - ww, x + dx));
    const ny = Math.max(0, Math.min(sh - wh, y + dy));
    catWindow.setPosition(Math.round(nx), Math.round(ny));
    store.set('position', { x: Math.round(nx), y: Math.round(ny) });
  }
});

ipcMain.on('quit-app', () => app.quit());

// ─── Desktop icon positions via Finder/AppleScript ───────────────────────────
ipcMain.handle('get-desktop-icons', async () => {
  return new Promise((resolve) => {
    const script = [
      'tell application "Finder"',
      '  set output to ""',
      '  set itemList to every item of desktop',
      '  repeat with f in itemList',
      '    try',
      '      set n to name of f',
      '      set p to position of f',
      '      set x to item 1 of p',
      '      set y to item 2 of p',
      '      set k to kind of f',
      '      set output to output & n & "|" & x & "|" & y & "|" & k & "\n"',
      '    end try',
      '  end repeat',
      '  return output',
      'end tell',
    ].join('\n');

    const tmpFile = path.join(app.getPath('temp'), 'pixelcat_icons.applescript');
    fs.writeFileSync(tmpFile, script);
    exec(`osascript "${tmpFile}"`, { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout.trim()) { resolve([]); return; }
      const icons = stdout.trim().split('\n').filter(Boolean).map(line => {
        const parts = line.split('|');
        return {
          name: parts[0] || '',
          x: parseInt(parts[1]) || 0,
          y: parseInt(parts[2]) || 0,
          kind: parts[3] || '',
        };
      }).filter(ic => ic.name && !isNaN(ic.x));
      resolve(icons);
    });
  });
});

ipcMain.handle('get-window-screen-pos', () => {
  if (catWindow && !catWindow.isDestroyed()) return catWindow.getPosition();
  return [0, 0];
});

ipcMain.on('set-window-screen-pos', (e, x, y) => {
  if (!catWindow || catWindow.isDestroyed()) return;
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const [ww, wh] = catWindow.getSize();
  const nx = Math.max(0, Math.min(sw - ww, Math.round(x)));
  const ny = Math.max(0, Math.min(sh - wh, Math.round(y)));
  catWindow.setPosition(nx, ny);
  store.set('position', { x: nx, y: ny });
});

// ─── Onboarding window ───────────────────────────────────────────────────────
let onboardingWindow = null;

function createOnboardingWindow() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  onboardingWindow = new BrowserWindow({
    width: 480,
    height: 640,
    x: Math.round((sw - 480) / 2),
    y: Math.round((sh - 640) / 2),
    resizable: false,
    frame: false,
    titleBarStyle: 'hidden',
    alwaysOnTop: true,
    roundedCorners: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  onboardingWindow.loadFile(path.join(__dirname, 'renderer', 'onboarding.html'));
  onboardingWindow.on('closed', () => { onboardingWindow = null; });
}

ipcMain.on('complete-onboarding', () => {
  if (onboardingWindow && !onboardingWindow.isDestroyed()) onboardingWindow.close();
  createCatWindow();
  createTray();
});

app.whenReady().then(() => {
  const done = store.get('onboardingComplete');
  if (done) {
    createCatWindow();
    createTray();
  } else {
    createOnboardingWindow();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      if (store.get('onboardingComplete')) createCatWindow();
      else createOnboardingWindow();
    }
  });
});

app.on('window-all-closed', () => {
  // Keep running (tray app)
});

app.on('before-quit', () => {
  if (uiohook) {
    try { uiohook.stop(); } catch (e) {}
  }
  if (mouseInterval) clearInterval(mouseInterval);
});
