import { ipcMain } from 'electron'
import type { WorldBook } from '../../shared/types'
import type { Storage } from '../services/storage'
import { validateWorldBook } from '../services/worldBookEngine'
import { ChatError } from '../services/ai'

export function registerWorldBooksIpc(storage: Storage): void {
  ipcMain.handle('worldbooks:list', () => storage.listWorldBooks())
  ipcMain.handle('worldbooks:get', (_e, id: string) => storage.getWorldBook(id))
  ipcMain.handle('worldbooks:create', () => storage.createWorldBook())

  ipcMain.handle('worldbooks:update', async (_e, worldBook: WorldBook) => {
    validateWorldBook(worldBook)
    await storage.updateWorldBook(worldBook)
  })

  ipcMain.handle('worldbooks:delete', async (_e, id: string) => {
    const config = await storage.loadConfig()
    if (config.activeWorldBookId === id) {
      await storage.saveConfig({ ...config, activeWorldBookId: null })
    }
    await storage.deleteWorldBook(id)
  })

  ipcMain.handle('worldbooks:setActive', async (_e, id: string | null) => {
    if (id !== null) {
      const wb = await storage.getWorldBook(id)
      if (!wb) throw new ChatError('ERR_NO_WORLD_BOOK', '世界书不存在')
    }
    const config = await storage.loadConfig()
    await storage.saveConfig({ ...config, activeWorldBookId: id })
  })

  ipcMain.handle('worldbooks:getActive', async () => {
    const config = await storage.loadConfig()
    return config.activeWorldBookId
  })
}
