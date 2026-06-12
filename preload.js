const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('catAPI', {
  onMouseUpdate: (cb) => ipcRenderer.on('mouse-update', (e, data) => cb(data)),
  onKeyPress: (cb) => ipcRenderer.on('key-press', (e, data) => cb(data)),
  onSettingsUpdate: (cb) => ipcRenderer.on('settings-update', (e, data) => cb(data)),
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  saveSettings: (s) => ipcRenderer.send('save-settings', s),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  openSettings: () => ipcRenderer.send('open-settings'),
  moveWindow: (dx, dy) => ipcRenderer.send('move-window', dx, dy),
  quit: () => ipcRenderer.send('quit-app'),
  completeOnboarding: () => ipcRenderer.send('complete-onboarding'),
  getDesktopIcons: () => ipcRenderer.invoke('get-desktop-icons'),
  getWindowScreenPos: () => ipcRenderer.invoke('get-window-screen-pos'),
  setWindowScreenPos: (x, y) => ipcRenderer.send('set-window-screen-pos', x, y),
});
