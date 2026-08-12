import { app, BrowserWindow, shell } from 'electron'
import { spawn } from 'child_process'
import { promises as fs } from 'fs'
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

// dev 模式(存在 ELECTRON_RENDERER_URL):打开一个独立终端窗口实时显示主进程日志。
// Windows 上 Electron 是 GUI 子系统进程,从非控制台环境启动时 stdout 不可见,
// 因此用 cmd start 开新窗口运行 PowerShell 实时 tail 日志文件。
function openDevLogWindow(logFile: string): void {
  if (process.platform !== 'win32') return
  const ps = `powershell -NoExit -Command "Get-Content -Wait -Encoding UTF8 '${logFile}'"`
  const child = spawn('cmd', ['/c', 'start', 'cmd', '/k', ps], { detached: true, stdio: 'ignore' })
  child.unref()
}

app.whenReady().then(() => {
  const dataDir = getDataDir()
  initLogger(dataDir)
  const storage = createStorage(dataDir)
  registerIpcHandlers(storage)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    const logFile = join(dataDir, 'logs', 'main.log')
    // 先确保日志文件存在,否则 Get-Content -Wait 会报错
    void fs
      .mkdir(join(dataDir, 'logs'), { recursive: true })
      .then(() => fs.writeFile(logFile, '', { flag: 'a' }))
      .then(() => openDevLogWindow(logFile))
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
