import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { getDataDir } from './config'
import { registerAllIpc } from './registerAllIpc'
import { initLogger } from '@core/logger/logger.service'
import { createConversationService } from '@modules/conversations/main/services/conversation.service'
import { createTemplateService } from '@modules/templates/main/services/template.service'
import { createWorldBookService } from '@modules/world-books/main/services/worldBook.service'
import { createSettingsService } from '@modules/settings/main/services/settings.service'
import { streamChat } from '@modules/chat/main/services/ai.service'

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
  // 日志双写:启动终端实时可见 + user_data/logs/main.log 落盘
  initLogger(dataDir)
  console.log(`[startup] dataDir = ${dataDir}`)
  registerAllIpc({
    conversations: createConversationService(dataDir),
    templates: createTemplateService(dataDir),
    worldBooks: createWorldBookService(dataDir),
    settings: createSettingsService(dataDir),
    stream: streamChat
  })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
