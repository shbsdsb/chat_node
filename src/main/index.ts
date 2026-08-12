import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { getDataDir } from './config'
import { createStorage } from './services/storage'
import { registerIpcHandlers } from './ipc'
import { initLogger } from './services/logger'

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1000,
    height: 720,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

app.whenReady().then(() => {
  const dataDir = getDataDir()
  // 日志双写:启动终端实时可见 + userData/data/logs/main.log 落盘
  initLogger(dataDir)
  console.log(`[startup] dataDir = ${dataDir}`)
  const storage = createStorage(dataDir)
  registerIpcHandlers(storage)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
